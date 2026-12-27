import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { suite, prepareContext, requireFits, describeItem } from '../src/eval/long-context.ts';
import { generate } from '../../../scripts/benchmarks/long-context-v1.mjs';

const source = readFileSync(new URL('../../web/public/data/benchmarks/long-context-v1.jsonl', import.meta.url), 'utf8');
const end = { finishReason: 'stop', completionTokens: 1, maxTokens: 64 };

test('pinned seeded inputs are reproducible across lengths and positions', () => {
  assert.equal(createHash('sha256').update(source).digest('hex'), '16100b713e496aa224c2f9ae0c64828fb3935ced885cae83c3f3d359eced22d0');
  assert.equal(generate(), source);
  const a = suite.items(source, 6), b = suite.items(source, 6);
  assert.deepEqual(a.map(x => x.messages), b.map(x => x.messages));
  assert.deepEqual(a.map(x => describeItem(x).position), ['beginning', 'middle', 'end', 'beginning', 'middle', 'end']);
  assert.notEqual(a[0].messages[1].content, a[3].messages[1].content);
  for (const item of a) assert.equal(item.judge(item.expected, end).correct, true);
});

test('exact answers reject extra text and truncation', () => {
  const item = suite.items(source, 6)[0];
  assert.equal(item.judge(`Answer: ${item.expected}`, end).correct, false);
  assert.equal(item.judge(item.expected, { ...end, finishReason: 'length' }).correct, false);
});

test('tokenizer and capacity preflight are explicit and never guessed', () => {
  const item = suite.items(source, 6)[0];
  assert.deepEqual(prepareContext(item, 100, null), { inputTokens: null, capacity: 100, status: 'unknown' });
  assert.equal(prepareContext(item, 100, () => 99).status, 'fits');
  assert.throws(() => prepareContext(item, 100, () => 101), /capacity/);
  assert.throws(() => prepareContext(item, 0, () => 1), /capacity/);
  assert.throws(() => requireFits(item, 100, null), /unknown/);
  assert.equal(requireFits(item, 100, () => 99).inputTokens, 99);
  assert.throws(() => prepareContext(item, 100, () => -1), /token/);
});

test('malformed sources and unknown item metadata fail closed', () => {
  assert.throws(() => suite.items(source, 5), /needs/);
  assert.throws(() => suite.items(source.replace('"position":"beginning"', '"position":"elsewhere"'), 6), /invalid/);
  assert.throws(() => describeItem({}), /not a long-context item/);
});
