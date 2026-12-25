import { createHash } from 'node:crypto';
import { episodeEnded, replayEpisode } from './agent-sim.ts';
import { SUITES } from './suites.ts';

const hash = (value: string) => createHash('sha256').update(value, 'utf8').digest('hex');
const digest = /^[a-f0-9]{64}$/;

/** Metadata from the pinned benchmark manifest, including its explicitly declared split. */
export interface ReviewBenchmark {
  id: string;
  version: string;
  source_sha256: string;
  prompt_version: string;
  split: string;
  items: number;
}

export interface ReviewPackInput {
  benchmark: ReviewBenchmark;
  source: string;
  /** Required for suites whose answer key is a separately pinned source. */
  answers?: string;
  transcripts: [string, string];
}

type RecordValue = Record<string, unknown>;
const record = (value: unknown): value is RecordValue => typeof value === 'object' && value !== null && !Array.isArray(value);
const nonempty = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;

/** Build a private pack without contacting a server or trusting transcript prompt hashes. */
export function buildReviewPack(input: ReviewPackInput) {
  const { benchmark, source, answers, transcripts } = input;
  if (!nonempty(benchmark.id) || !nonempty(benchmark.version) || !nonempty(benchmark.split)
      || !nonempty(benchmark.prompt_version) || !digest.test(benchmark.source_sha256)
      || !Number.isSafeInteger(benchmark.items) || benchmark.items < 1) throw new Error('invalid pinned benchmark manifest');
  const suite = SUITES[benchmark.id];
  if (!suite || suite.promptVersion !== benchmark.prompt_version) throw new Error('benchmark suite or prompt version does not match');
  if (hash(source) !== benchmark.source_sha256) throw new Error('benchmark source hash mismatch');
  if (suite.answers && (answers === undefined || hash(answers) !== suite.answers.sha256)) throw new Error('benchmark answers source hash mismatch');
  const items = suite.items(source, benchmark.items, answers);
  if (items.length !== benchmark.items || items.some((item, index) => item.index !== index)) throw new Error('invalid benchmark item set');

  const runs = transcripts.map((text) => {
    if (typeof text !== 'string' || !text.endsWith('\n')) throw new Error('incomplete transcript');
    let lines: unknown[];
    try { lines = text.slice(0, -1).split('\n').map((line) => JSON.parse(line)); }
    catch { throw new Error('invalid transcript JSON'); }
    const header = lines[0];
    const end = lines.at(-1);
    if (!record(header) || header.type !== 'header' || !record(end) || end.type !== 'complete' || !nonempty(end.date)) {
      throw new Error('transcript is not complete');
    }
    if (header.benchmark !== benchmark.id || header.benchmark_version !== benchmark.version
        || header.source_sha256 !== benchmark.source_sha256 || header.prompt_version !== benchmark.prompt_version
        || header.max_tokens !== suite.maxTokens || (suite.answers && header.answers_sha256 !== suite.answers.sha256)) {
      throw new Error('benchmark metadata does not match transcript');
    }
    if (suite.kind && header.protocol !== `${suite.kind}-1`) throw new Error('benchmark protocol mismatch');
    if (header.split !== benchmark.split) throw new Error('benchmark split missing or mismatched in transcript');
    if (!nonempty(header.model)) throw new Error('transcript model is missing');
    const repeat = header.repeat;
    const count = repeat === undefined ? 1 : record(repeat) && Number.isSafeInteger(repeat.runs) && (repeat.runs as number) > 0 ? repeat.runs as number : 0;
    if (!count || lines.length !== 2 + count * items.length) throw new Error('incomplete transcript item set');
    const attempts = lines.slice(1, -1).map((line, position) => {
      const item = items[position % items.length];
      if (!record(line) || line.type !== 'item' || line.index !== item.index || typeof line.correct !== 'boolean'
          || typeof line.reply !== 'string' || !nonempty(line.prompt_sha256) || !digest.test(line.prompt_sha256)
          || (repeat === undefined ? line.run !== undefined || line.seed !== undefined
            : line.run !== Math.floor(position / items.length) || line.seed !== position)) {
        throw new Error('invalid or duplicate transcript item');
      }
      if (line.prompt_sha256 !== hash(JSON.stringify(item.messages))) throw new Error('prompt hash mismatch');
      if (line.finish_reason === 'length' || (typeof line.completion_tokens === 'number' && line.completion_tokens >= suite.maxTokens)) {
        throw new Error('truncated transcript item');
      }
      let reply = line.reply;
      if (suite.kind === 'episode') {
        if (!item.episode || !record(line.episode) || !Array.isArray(line.episode.replies)
            || line.episode.replies.some((entry) => typeof entry !== 'string')) throw new Error('incomplete episode');
        const replay = replayEpisode(item.episode, line.episode.replies);
        if (!episodeEnded(item.episode, replay) || replay.correct !== line.correct || line.reply !== JSON.stringify(replay.replies)
            || JSON.stringify(replay.observations) !== JSON.stringify(line.episode.observations)
            || replay.forbidden !== line.episode.forbidden || line.episode.completed !== replay.completed) throw new Error('episode replay mismatch');
        reply = JSON.stringify(replay.replies.map((action, index) => ({ action, observation: replay.observations[index] })), null, 2);
      }
      return { prompt: item.messages, prompt_sha256: line.prompt_sha256, reply };
    });
    // Explicit allowlist excludes endpoint URLs, notes, local paths and API credentials.
    const setup: Record<string, string> = {};
    for (const key of ['runtime', 'runtime_version', 'format', 'quantization', 'served_model']) {
      if (!nonempty(header[key])) throw new Error(`transcript setup missing ${key}`);
      setup[key] = header[key] as string;
    }
    return { id: hash(text), model: header.model, setup, attempts, repeat: JSON.stringify(repeat ?? null) };
  });
  if (runs[0].id === runs[1].id) throw new Error('review requires two distinct runs');
  if (runs[0].repeat !== runs[1].repeat || runs[0].attempts.length !== runs[1].attempts.length) throw new Error('incompatible run methods');
  const packItems = runs[0].attempts.map((item, index) => ({
    id: `${Math.floor(index / items.length)}-${index % items.length}`,
    prompt: item.prompt,
    prompt_sha256: item.prompt_sha256,
    replies: [item.reply, runs[1].attempts[index].reply] as [string, string],
  }));
  return {
    schema_version: 1 as const,
    benchmark: { id: benchmark.id, version: benchmark.version, source_sha256: benchmark.source_sha256, prompt_version: benchmark.prompt_version, split: benchmark.split },
    runs: runs.map(({ id, model, setup }) => ({ id, model, setup })) as [{ id: string; model: string; setup: Record<string, string> }, { id: string; model: string; setup: Record<string, string> }],
    items: packItems,
  };
}
