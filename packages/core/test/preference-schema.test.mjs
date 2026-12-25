import assert from 'node:assert/strict';
import test from 'node:test';
import { preferenceResultSchema } from '@unite4ai/schema';

const hash = (c) => c.repeat(64);
const record = () => ({
  schema_version: 1,
  benchmark: 'bench-a', benchmark_version: '1', prompt_version: '1', split: 'test', cohort_sha256: hash('a'),
  setup_a: { model: 'model-a', run_sha256: hash('b'), runtime: 'mlx-lm', format: 'mlx', quantization: '4bit' },
  setup_b: { model: 'model-b', run_sha256: hash('c'), runtime: 'mlx-lm', format: 'mlx', quantization: '4bit' },
  reviewer: 'alice', date: '2026-11-28', protocol: { version: '1', seed: 42, changed_after_reveal: 0 },
  counts: { wins: 1, losses: 0, ties: 1, neither: 0, skips: 0 },
  item_counts: [ { wins: 0, losses: 0, ties: 1, neither: 0, skips: 0 }, { wins: 1, losses: 0, ties: 0, neither: 0, skips: 0 } ],
  evidence_sha256: hash('d'),
});

test('preference evidence accepts consistent anonymous item counts without raw text', () => {
  assert.equal(preferenceResultSchema.safeParse(record()).success, true);
});

test('preference evidence rejects incorrect totals, duplicate setups, and private fields', () => {
  for (const change of [
    r => { r.counts.wins = 2; },
    r => { r.setup_b.run_sha256 = r.setup_a.run_sha256; },
    r => { r.item_counts.reverse(); },
    r => { r.item_counts.push({wins:0, losses:0, ties:0, neither:0, skips:0}); },
    r => { r.prompt = 'private prompt'; },
    r => { r.evidence_sha256 = 'bad'; },
    r => { r.item_counts[0].ties = -1; },
    r => { delete r.protocol.changed_after_reveal; },
  ]) {
    const r = record(); change(r);
    assert.equal(preferenceResultSchema.safeParse(r).success, false);
  }
});
