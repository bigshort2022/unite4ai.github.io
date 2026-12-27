import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { validateSplitManifest } from '../src/review/lineage.ts';

const a = 'a'.repeat(64);
const b = 'b'.repeat(64);
const c = 'c'.repeat(64);
const pack = { benchmark: { split: 'train' }, items: [{ prompt_sha256: a }] };
const manifest = () => ({ schema_version: 1, assignments: [
  { prompt_sha256: a, group: 'training-group', split: 'train' },
  { prompt_sha256: b, group: 'held-out-group', split: 'held-out' },
] });
const bytes = (value) => Buffer.from(JSON.stringify(value));
const pin = (value) => createHash('sha256').update(value).digest('hex');
const check = (value, inputPack = pack) => {
  const data = bytes(value);
  return validateSplitManifest(data, pin(data), inputPack);
};

test('pins exact manifest bytes and returns validated declared lineage', () => {
  const value = manifest();
  value.assignments.push({ prompt_sha256: c, group: 'training-group', split: 'train' });
  const data = bytes(value);
  assert.deepEqual(validateSplitManifest(data, pin(data), pack), { sha256: pin(data), assignments: value.assignments });
  assert.throws(() => validateSplitManifest(data, '0'.repeat(64), pack));
  assert.throws(() => validateSplitManifest(data, pin(data).toUpperCase(), pack));
});

test('rejects overlapping groups, duplicate hashes, absent items and empty partitions', () => {
  const cases = [
    (m) => { m.assignments[1].group = m.assignments[0].group; },
    (m) => { m.assignments[1].prompt_sha256 = a; },
    (m) => { m.assignments[0].prompt_sha256 = c; },
    (m) => { m.assignments[1].split = 'train'; },
    (m) => { m.assignments[1].split = 'validation'; },
    (m) => { m.assignments[0].split = 'test'; },
    (m) => { m.assignments[0].group = ''; },
    (m) => { m.assignments[0].unexpected = true; },
    (m) => { m.assignments[0].prompt_sha256 = a.toUpperCase(); },
  ];
  for (const mutate of cases) {
    const value = manifest();
    mutate(value);
    assert.throws(() => check(value));
  }
  assert.throws(() => check(manifest(), { ...pack, benchmark: { split: 'test' } }));
  assert.throws(() => check(manifest(), { ...pack, benchmark: { split: 'training' } }));
  const training = manifest();
  training.assignments[0].split = 'training';
  assert.doesNotThrow(() => check(training, { ...pack, benchmark: { split: 'training' } }));
});

test('rejects malformed UTF-8 and invalid manifest structures', () => {
  const bad = Uint8Array.from([0xff]);
  assert.throws(() => validateSplitManifest(bad, pin(bad), pack));
  for (const value of [null, {}, { ...manifest(), extra: true }, { schema_version: 2, assignments: [] }]) {
    assert.throws(() => check(value));
  }
});
