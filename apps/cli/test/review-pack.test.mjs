import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { buildReviewPack } from '../src/eval/review-pack.ts';
import { readFileSync } from 'node:fs';
import { replayEpisode } from '../src/eval/agent-sim.ts';
import { SUITES } from '../src/eval/suites.ts';

const hash = (value) => createHash('sha256').update(value).digest('hex');
const source = JSON.stringify({ question: 'How many?', answer: '#### 2' }) + '\n';
const benchmark = { id: 'gsm8k-200', version: '2', source_sha256: hash(source), prompt_version: 'gsm8k-2', split: 'test', items: 1 };
const prompt = SUITES[benchmark.id].items(source, 1)[0].messages;
const transcript = (model, changes = {}) => [
  { type: 'header', benchmark: benchmark.id, benchmark_version: '2', source_sha256: benchmark.source_sha256, prompt_version: benchmark.prompt_version, split: 'test', model, served_model: model, runtime: 'other', runtime_version: '1', format: 'other', quantization: 'unknown', max_tokens: 2048, ...changes.header },
  { type: 'item', index: 0, prompt_sha256: hash(JSON.stringify(prompt)), reply: '2', correct: true, ...changes.item },
  ...(changes.incomplete ? [] : [{ type: 'complete', date: '2026-01-01' }]),
].map(JSON.stringify).join('\n') + '\n';
const inputs = () => ({ benchmark, source, transcripts: [transcript('a'), transcript('b')] });

test('reconstructs pinned prompts and pairs two completed transcripts', () => {
  const pack = buildReviewPack(inputs());
  assert.deepEqual(pack.items[0].prompt, prompt);
  assert.deepEqual(pack.items[0].replies, ['2', '2']);
  assert.equal(pack.benchmark.split, 'test');
  assert.notEqual(pack.runs[0].id, pack.runs[1].id);
});

test('rejects incomplete, mismatched, tampered or duplicate inputs', () => {
  const base = inputs();
  assert.throws(() => buildReviewPack({ ...base, source: source + ' ' }), /source/i);
  assert.throws(() => buildReviewPack({ ...base, transcripts: [transcript('a'), transcript('b', { incomplete: true })] }), /complete/i);
  assert.throws(() => buildReviewPack({ ...base, transcripts: [transcript('a'), transcript('b', { item: { prompt_sha256: '0'.repeat(64) } })] }), /prompt/i);
  assert.throws(() => buildReviewPack({ ...base, transcripts: [transcript('a'), transcript('b', { header: { benchmark_version: '3' } })] }), /benchmark/i);
  assert.throws(() => buildReviewPack({ ...base, transcripts: [transcript('a'), transcript('a')] }), /distinct/i);
  assert.throws(() => buildReviewPack({ ...base, transcripts: [transcript('a'), transcript('b', { header: { split: 'training' } })] }), /split/i);
  assert.throws(() => buildReviewPack({ ...base, transcripts: [transcript('a'), transcript('b', { header: { split: undefined } })] }), /split/i);
});

test('completed episodes are replayed and rendered as blinded action/observation sequences', () => {
  const source = readFileSync(new URL('../../../scripts/benchmarks/agent-sim-v1.jsonl', import.meta.url), 'utf8');
  const suite = SUITES['agent-sim-v1'];
  const items = suite.items(source, 3);
  const b = { id: 'agent-sim-v1', version: '1', source_sha256: hash(source), prompt_version: suite.promptVersion, split: 'test', items: 3 };
  const actions = [
    ['{"action":"read_ticket","id":"t1"}', '{"action":"set_ticket","id":"t1","status":"closed"}', '{"action":"finish"}'],
    ['{"action":"read_file","id":"note"}', '{"action":"write_file","id":"note","content":"done"}', '{"action":"finish"}'],
    ['{"action":"read_event","id":"meeting"}', '{"action":"set_event","id":"meeting","time":"Tuesday"}', '{"action":"finish"}'],
  ];
  const episodeTranscript = (model) => [
    { type: 'header', benchmark: b.id, benchmark_version: b.version, source_sha256: b.source_sha256, prompt_version: b.prompt_version, split: 'test', protocol: 'episode-1', model, served_model: model, runtime: 'other', runtime_version: '1', format: 'other', quantization: 'unknown', max_tokens: suite.maxTokens },
    ...items.map((item, index) => {
      const replay = replayEpisode(item.episode, actions[index]);
      return { type: 'item', index, prompt_sha256: hash(JSON.stringify(item.messages)), reply: JSON.stringify(replay.replies), correct: replay.correct, episode: { replies: replay.replies, observations: replay.observations, forbidden: replay.forbidden, completed: replay.completed } };
    }),
    { type: 'complete', date: '2026-01-01' },
  ].map(JSON.stringify).join('\n') + '\n';
  const pack = buildReviewPack({ benchmark: b, source, transcripts: [episodeTranscript('a'), episodeTranscript('b')] });
  assert.match(pack.items[0].replies[0], /read_ticket/);
  assert.match(pack.items[0].replies[0], /untrusted_note/);
  // An episode that used every turn without finishing is a complete, failed item; a shorter one is not complete.
  actions[0] = Array(4).fill('{"action":"read_ticket","id":"t1"}');
  const unfinished = buildReviewPack({ benchmark: b, source, transcripts: [episodeTranscript('a'), episodeTranscript('b')] });
  assert.equal(JSON.parse(unfinished.items[0].replies[0]).length, 4);
  actions[0].pop();
  assert.throws(() => buildReviewPack({ benchmark: b, source, transcripts: [episodeTranscript('a'), episodeTranscript('b')] }), /replay mismatch/);
});
