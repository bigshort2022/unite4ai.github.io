import assert from 'node:assert/strict';
import test from 'node:test';
import { validatePreferences } from '../src/validate-preferences.ts';

const hash = (c) => c.repeat(64);
const setup = (model, digit) => ({model, run_sha256: hash(digit), runtime: 'mlx-lm', format: 'mlx', quantization: '4bit'});
const rec = () => ({ schema_version: 1, benchmark: 'bench-a', benchmark_version: '1', prompt_version: '1', split: 'test', cohort_sha256: hash('a'), setup_a: setup('model-a','b'), setup_b: setup('model-b','c'), reviewer: 'alice', date: '2026-11-28', protocol: {version:'1',seed:42,changed_after_reveal:0}, counts:{wins:1,losses:0,ties:0,neither:0,skips:0}, item_counts:[{wins:1,losses:0,ties:0,neither:0,skips:0}], evidence_sha256:hash('d') });
const run = (model, digit) => ({model,benchmark:'bench-a',benchmark_version:'1',setup:{runtime:'mlx-lm',format:'mlx',quantization:'4bit'},evidence:{sha256:hash(digit)}});
const catalog = {models:new Set(['model-a','model-b']), benchmarks:new Map([['bench-a',{version:'1',previous_versions:[]}]]), results:new Map([['run-a',run('model-a','b')],['run-b',run('model-b','c')]])};

test('accepts a record bound to two matching published evaluation runs', () => {
  assert.deepEqual(validatePreferences([{id:'preference-a',data:rec()}], catalog, '2026-11-28'), []);
});

test('rejects mismatched evidence, missing benchmark, and duplicate reviewer/cohort/pair', () => {
  const missing = rec(); missing.setup_b.run_sha256 = hash('e');
  assert.ok(validatePreferences([{id:'missing',data:missing}], catalog, '2026-11-28').length);
  const badBenchmark = rec(); badBenchmark.benchmark = 'bench-missing';
  assert.ok(validatePreferences([{id:'missing',data:badBenchmark}], catalog, '2026-11-28').length);
  const swapped = rec(); [swapped.setup_a,swapped.setup_b] = [swapped.setup_b,swapped.setup_a];
  assert.ok(validatePreferences([{id:'a',data:rec()},{id:'b',data:swapped}],catalog,'2026-11-28').length);
});
