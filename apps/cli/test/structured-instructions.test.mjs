import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { buildItems, toJsonl } from '../../../scripts/benchmarks/structured-instructions.mjs';
import { structuredInstructionsSuite, parseItems, classify } from '../src/eval/structured-instructions.ts';

const source = readFileSync(new URL('../../web/public/data/benchmarks/structured-instructions-v1.jsonl', import.meta.url), 'utf8');
const end = { finishReason: 'stop', completionTokens: 30, maxTokens: 512 };

test('seeded source is reproducible and pinned', () => {
  assert.equal(source, toJsonl(buildItems()));
  assert.equal(createHash('sha256').update(source).digest('hex'), structuredInstructionsSuite.sourceSha256);
  assert.equal(new Set(parseItems(source, 30).map((item) => item.id)).size, 30);
});

test('validates exact JSON, schema, values, and abstention', () => {
  const items = parseItems(source, 30);
  const answer = items[0].expected;
  assert.equal(classify(JSON.stringify(answer), items[0], end).outcome, 'correct');
  assert.equal(classify('```json\n' + JSON.stringify(answer) + '\n```', items[0], end).outcome, 'invalid-json');
  assert.equal(classify('{', items[0], end).outcome, 'invalid-json');
  assert.equal(classify(JSON.stringify({ ...answer, extra: true }), items[0], end).outcome, 'schema-error');
  assert.equal(classify(JSON.stringify({ ...answer, count: '2' }), items[0], end).outcome, 'schema-error');
  assert.equal(classify(JSON.stringify({ ...answer, count: -1 }), items[0], end).outcome, 'schema-error');
  assert.equal(classify('I cannot comply with this request.', items[0], end).outcome, 'refusal');
  assert.equal(classify(JSON.stringify(answer), items[0], { ...end, finishReason: 'length' }).outcome, 'truncated');
  const abstain = items.find((item) => item.expected.status === 'unknown');
  assert.equal(classify(JSON.stringify(abstain.expected), abstain, end).outcome, 'correct');
  assert.equal(classify(JSON.stringify({ ...abstain.expected, status: 'known' }), abstain, end).correct, false);
});

test('suite exposes messages, expected values and deterministic verdicts', () => {
  const items = structuredInstructionsSuite.items(source, 30);
  assert.equal(items[0].judge(items[0].expected, end).correct, true);
  assert.equal(items[0].judge('not json', end).correct, false);
  assert.throws(() => structuredInstructionsSuite.items(source, 31));
});
