import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

/** Vision-model summary of a job's media. Every field is advisory; customer answers win and conflicts become flags. */
export interface MediaSummary {
  advisory: true;
  wallGuess: { material: string; confidence: number; evidence: string };
  outlets: string[];
  obstacles: string[];
  labelReadings: string[];
  summary: string;
}

export interface MediaImage {
  mediaType: 'image/jpeg' | 'image/png';
  bytes: Uint8Array;
}

export interface MediaSummaryAdapter {
  summarize(input: { jobId: string; photos: MediaImage[]; videoFrames: MediaImage[] }): Promise<MediaSummary>;
}

export const FIXTURE_PATH = join(import.meta.dirname, 'fixtures/media-summary.json');

/** Replays one recorded model answer, whatever the input; tests never call a model. */
export class RecordedMediaSummary implements MediaSummaryAdapter {
  readonly calls: string[] = [];

  readonly #fixturePath: string;

  constructor(fixturePath: string = FIXTURE_PATH) {
    this.#fixturePath = fixturePath;
  }

  async summarize(input: { jobId: string }): Promise<MediaSummary> {
    this.calls.push(input.jobId);
    return JSON.parse(await readFile(this.#fixturePath, 'utf8')) as MediaSummary;
  }
}

/** Fails on demand, for the "a failed summary never blocks booking" cases. */
export class FailingMediaSummary implements MediaSummaryAdapter {
  async summarize(): Promise<MediaSummary> {
    throw new Error('Model unavailable');
  }
}

export const DEFAULT_SUMMARY_MODEL = 'claude-opus-5-5';

const text = (v: unknown, max: number): string => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const list = (v: unknown, max: number, each: number): string[] => (Array.isArray(v) ? v.map((x) => text(x, each)).filter(Boolean).slice(0, max) : []);

/** Model output is untrusted: bad shapes throw (the summary then fails, advisory only) and every field is clamped. */
export function parseSummary(raw: unknown): MediaSummary {
  if (!raw || typeof raw !== 'object') throw new Error('Summary is not an object.');
  const r = raw as Record<string, any>;
  const guess = r.wallGuess;
  const confidence = Number(guess?.confidence);
  if (!guess || typeof guess !== 'object' || !text(guess.material, 80) || !Number.isFinite(confidence)) throw new Error('Summary has no wall guess.');
  return {
    advisory: true,
    wallGuess: { material: text(guess.material, 80), confidence: Math.min(1, Math.max(0, confidence)), evidence: text(guess.evidence, 400) },
    outlets: list(r.outlets, 10, 200),
    obstacles: list(r.obstacles, 10, 200),
    labelReadings: list(r.labelReadings, 10, 100),
    summary: text(r.summary, 800),
  };
}

const TOOL_NAME = 'record_media_summary';

const SCHEMA = {
  type: 'object',
  properties: {
    wallGuess: {
      type: 'object',
      properties: { material: { type: 'string' }, confidence: { type: 'number', minimum: 0, maximum: 1 }, evidence: { type: 'string' } },
      required: ['material', 'confidence', 'evidence'],
    },
    outlets: { type: 'array', items: { type: 'string' } },
    obstacles: { type: 'array', items: { type: 'string' } },
    labelReadings: { type: 'array', items: { type: 'string' } },
    summary: { type: 'string' },
  },
  required: ['wallGuess', 'outlets', 'obstacles', 'labelReadings', 'summary'],
} as const;

const PROMPT =
  'You help a TV-mounting technician prepare for a job. These are a customer\'s phone photos (and frames from a short video) of the wall, the room and an outlet. ' +
  'Report only what you can see. Guess the wall material (drywall, plaster, brick, concrete, tile or metal-stud) with a confidence from 0 to 1 and the visible evidence. ' +
  'List outlets, switches and obstacles near the planned spot and any text you can read on TV labels. Never say a wall has no wires or pipes. Your answer is advisory and a person will confirm it on site.';

/** Calls the Anthropic Messages API with a forced tool so the answer is structured. Needs an API key; the sandbox never builds it unless one is set. */
export class ClaudeMediaSummary implements MediaSummaryAdapter {
  readonly #apiKey: string;
  readonly #model: string;
  readonly #fetch: typeof fetch;

  constructor(options: { apiKey: string; model?: string; fetch?: typeof fetch }) {
    this.#apiKey = options.apiKey;
    this.#model = options.model ?? DEFAULT_SUMMARY_MODEL;
    this.#fetch = options.fetch ?? fetch;
  }

  async summarize(input: { jobId: string; photos: MediaImage[]; videoFrames: MediaImage[] }): Promise<MediaSummary> {
    const images = [...input.photos, ...input.videoFrames].map((image) => ({
      type: 'image',
      source: { type: 'base64', media_type: image.mediaType, data: Buffer.from(image.bytes).toString('base64') },
    }));
    if (images.length === 0) throw new Error('No images to summarize.');
    const response = await this.#fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': this.#apiKey, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({
        model: this.#model,
        max_tokens: 1024,
        tools: [{ name: TOOL_NAME, description: 'Record the structured summary of the customer media.', input_schema: SCHEMA }],
        tool_choice: { type: 'tool', name: TOOL_NAME },
        messages: [{ role: 'user', content: [...images, { type: 'text', text: PROMPT }] }],
      }),
    });
    if (!response.ok) throw new Error(`Model request failed with status ${response.status}.`);
    const body = (await response.json()) as { content?: Array<{ type: string; name?: string; input?: unknown }> };
    const block = body.content?.find((b) => b.type === 'tool_use' && b.name === TOOL_NAME);
    if (!block) throw new Error('Model answered without the structured summary.');
    return parseSummary(block.input);
  }
}
