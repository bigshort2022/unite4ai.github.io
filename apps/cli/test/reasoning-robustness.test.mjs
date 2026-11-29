import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { buildItems, toJsonl } from '../../../scripts/benchmarks/reasoning-robustness.mjs';
import { reasoningRobustnessSuite, parseItems, pairedMetrics } from '../src/eval/reasoning-robustness.ts';

const source = readFileSync(new URL('../../web/public/data/benchmarks/reasoning-robustness-v1.jsonl', import.meta.url), 'utf8');
const end = { finishReason: 'stop', completionTokens: 20, maxTokens: 2048 };

test('source is reproducible, pinned, and contains valid paired arithmetic', () => {
  assert.equal(source, toJsonl(buildItems()));
  assert.equal(createHash('sha256').update(source).digest('hex'), reasoningRobustnessSuite.sourceSha256);
  const items = parseItems(source, 30);
  assert.equal(new Set(items.map((item) => item.id)).size, 30);
  for (let i = 0; i < 30; i += 3) {
    const [original, rewrite, variant] = items.slice(i, i + 3);
    assert.equal(original.expected, rewrite.expected);
    for (const item of [original, rewrite, variant]) assert.equal(item.expected, (item.eggs - item.breakfast - item.baking) * item.price);
    assert.notEqual(variant.eggs, original.eggs);
  }
});

test('rejects inconsistent arithmetic and partial pairs', () => {
  const rows = source.trim().split('\n');
  const item = JSON.parse(rows[2]); item.expected++;
  rows[2] = JSON.stringify(item);
  assert.throws(() => parseItems(rows.join('\n'), 30));
  assert.throws(() => parseItems(source, 2));
});

test('suite scores truncation and matched outcomes separately', () => {
  const items = reasoningRobustnessSuite.items(source, 30);
  assert.equal(items[0].judge('18', end).correct, true);
  assert.equal(items[0].judge('18', { ...end, finishReason: 'length' }).correct, false);
  const pairs = pairedMetrics([{ id: 'a', original: true, rewrite: false, variant: true }]);
  assert.equal(pairs.rewrite.consistency, 0);
  assert.equal(pairs.rewrite.accuracyGap, -1);
  assert.equal(pairs.variant.consistency, 1);
  assert.equal(pairedMetrics([]).rewrite.consistency, null);
});
