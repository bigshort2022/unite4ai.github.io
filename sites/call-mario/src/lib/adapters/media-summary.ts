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

export interface MediaSummaryAdapter {
  summarize(input: { jobId: string; photos: Uint8Array[]; videoFrames: Uint8Array[] }): Promise<MediaSummary>;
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
