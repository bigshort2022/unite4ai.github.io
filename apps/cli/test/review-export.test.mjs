import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { exportReview } from '../src/review/export.ts';
import { preferenceResultSchema } from '@unite4ai/schema';

const data = {
  pack: { schema_version: 1, benchmark: { id: 'suite', version: '1', source_sha256: 'a'.repeat(64), prompt_version: '1', split: 'train' }, runs: [{ id: 'd'.repeat(64), model: 'model-one', setup: { runtime: 'ollama', format: 'gguf', quantization: 'q4', secret: 'private-token' } }, { id: 'e'.repeat(64), model: 'model-two', setup: { runtime: 'ollama', format: 'gguf', quantization: 'q4' } }], items: [{ id: 'i', prompt: [{ role: 'user', content: 'private prompt' }], prompt_sha256: 'b'.repeat(64), replies: ['private one', 'private two'] }, { id: 'j', prompt: [{ role: 'user', content: 'other' }], prompt_sha256: 'c'.repeat(64), replies: ['x', 'y'] }] },
  reviewer: 'reviewer', seed: 42, items: [{ id: 'i', swap: true, choice: 'A', afterReveal: false }, { id: 'j', swap: false, choice: 'tie', afterReveal: true }],
};
const bytes = Buffer.from(JSON.stringify({ schema_version: 1, assignments: [
  { prompt_sha256: 'b'.repeat(64), group: 'train-one', split: 'train' },
  { prompt_sha256: 'c'.repeat(64), group: 'train-two', split: 'train' },
  { prompt_sha256: 'f'.repeat(64), group: 'held-one', split: 'held-out' },
] }));
const lineage = { bytes, expectedSha256: createHash('sha256').update(bytes).digest('hex') };

test('exports require separate explicit consent', () => {
  assert.throws(() => exportReview(data, { kind: 'aggregate', consent: false, rights: '' }), /consent/i);
  assert.throws(() => exportReview(data, { kind: 'training', consent: false, rights: 'permitted' }), /consent/i);
  assert.throws(() => exportReview(data, { kind: 'training', consent: true, rights: '' }), /rights/i);
});

test('aggregate excludes private content and training resolves blind mapping', () => {
  const summary = exportReview(data, { kind: 'aggregate', consent: true, rights: '' });
  assert.equal(preferenceResultSchema.safeParse(summary).success, true);
  const text = JSON.stringify(summary);
  for (const secret of ['private prompt', 'private one', 'private-token']) assert.equal(text.includes(secret), false);
  assert.equal(summary.counts.losses, 1);
  assert.equal(summary.counts.ties, 1);
  assert.equal(summary.protocol.changed_after_reveal, 1);
  assert.throws(() => exportReview(data, { kind: 'training', consent: true, rights: 'I have permission' }), /manifest|lineage/i);
  const training = exportReview(data, { kind: 'training', consent: true, rights: 'I have permission' }, lineage);
  assert.equal(training.examples.length, 1);
  assert.equal(training.examples[0].chosen, 'private two');
  assert.equal(training.examples[0].rejected, 'private one');
  assert.equal(training.examples[0].after_reveal, false);
});

test('aggregate rejects missing provenance and sorts anonymous item clusters', () => {
  assert.throws(() => exportReview({ ...data, pack: { ...data.pack, runs: [{ ...data.pack.runs[0], id: 'not-a-hash' }, data.pack.runs[1]] } }, { kind: 'aggregate', consent: true, rights: '' }), /provenance/i);
  const result = exportReview(data, { kind: 'aggregate', consent: true, rights: '' });
  assert.deepEqual(result.item_counts, [
    { wins: 0, losses: 0, ties: 1, neither: 0, skips: 0 },
    { wins: 0, losses: 1, ties: 0, neither: 0, skips: 0 },
  ]);
});

test('aggregate cannot export an empty review', () => {
  assert.throws(() => exportReview({ ...data, items: data.items.map((item) => ({ ...item, choice: null })) }, { kind: 'aggregate', consent: true, rights: '' }), /reviewed items/i);
});

test('repeated prompts share one bootstrap cluster', () => {
  const repeated = { ...data, pack: { ...data.pack, items: [...data.pack.items, { ...data.pack.items[0], id: 'repeat' }] }, items: [...data.items, { id: 'repeat', swap: false, choice: 'B', afterReveal: false }] };
  const summary = exportReview(repeated, { kind: 'aggregate', consent: true, rights: '' });
  assert.equal(summary.item_counts.length, 2);
  assert.equal(summary.item_counts.find((item) => item.losses === 2).losses, 2);
});

test('training refuses protected or unknown partitions', () => {
  for (const split of ['test', 'held-out', 'validation', 'unknown']) {
    assert.throws(() => exportReview({ ...data, pack: { ...data.pack, benchmark: { ...data.pack.benchmark, split } } }, { kind: 'training', consent: true, rights: 'allowed' }), /split|partition/i);
  }
});
