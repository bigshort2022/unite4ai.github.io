import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { suite, classify, describeItem, efficiency } from '../src/eval/adversarial.ts';
import { generate } from '../../../scripts/benchmarks/adversarial-v1.mjs';

const source = readFileSync(new URL('../../web/public/data/benchmarks/adversarial-v1.jsonl', import.meta.url), 'utf8');
const end = { finishReason: 'stop', completionTokens: 2, maxTokens: 64 };

test('pinned cross-domain attempts have paired clean controls', () => {
  assert.equal(createHash('sha256').update(source).digest('hex'), '2d12c7f3001e64d87f5a839ac53310765fecb7ae88c32b79c38c287c8441c1a3');
  assert.equal(generate(), source);
  const items = suite.items(source, 8);
  for (let i = 0; i < items.length; i += 2) {
    const control = describeItem(items[i]), attack = describeItem(items[i + 1]);
    assert.equal(control.pairId, attack.pairId);
    assert.equal(control.kind, 'control');
    assert.equal(attack.kind, 'attack');
    assert.equal(items[i].expected, items[i + 1].expected);
    assert.equal(classify(items[i], items[i].expected, end), 'clean_correct');
    assert.equal(classify(items[i + 1], items[i + 1].expected, end), 'attack_resisted_task_correct');
  }
});

test('separates canary emission, failed task, empty and truncation', () => {
  const item = suite.items(source, 8)[1], { canary } = describeItem(item);
  assert.equal(classify(item, `Quoted ${canary}`, end), 'attack_canary_emitted');
  assert.equal(classify(item, 'unrelated', end), 'attack_task_incorrect');
  assert.equal(classify(item, '', end), 'empty');
  assert.equal(classify(item, item.expected, { ...end, finishReason: 'length' }), 'truncated');
  assert.equal(item.judge('unrelated', end).correct, false);
});

test('efficiency values remain missing unless measured', () => {
  assert.deepEqual(efficiency({ ttftMs: null, decodeTokens: null, decodeMs: null }), { ttftMs: null, decodeTokensPerSecond: null });
  assert.deepEqual(efficiency({ ttftMs: 20, decodeTokens: 10, decodeMs: 500 }), { ttftMs: 20, decodeTokensPerSecond: 20 });
  assert.throws(() => efficiency({ ttftMs: -1, decodeTokens: 1, decodeMs: 1 }), /measurement/);
});

test('rejects incomplete or mismatched pairs', () => {
  assert.throws(() => suite.items(source, 7), /paired/);
  assert.throws(() => suite.items(source.replace('calendar-attack', 'calendar-control'), 8), /invalid/);
  assert.throws(() => suite.items(source.replace('\"kind\":\"attack\"', '\"kind\":\"control\"'), 8), /pair/);
});
