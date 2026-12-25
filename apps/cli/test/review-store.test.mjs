import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { chmodSync, mkdtempSync, mkdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { Database } from 'bun:sqlite';
import { validatePack } from '../src/review/validation.ts';
import { ReviewStore } from '../src/review/store.ts';

const hash = (value) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
function pack(count = 4) {
  return {
    schema_version: 1,
    benchmark: { id: 'bench', version: '1', source_sha256: 'a'.repeat(64), prompt_version: '1', split: 'test' },
    runs: [{ id: 'one', model: 'model-one', setup: { runtime: 'local' } }, { id: 'two', model: 'model-two', setup: { runtime: 'local' } }],
    items: Array.from({ length: count }, (_, i) => {
      const prompt = [{ role: 'user', content: `prompt ${i}` }];
      return { id: `item-${i}`, prompt, prompt_sha256: hash(prompt), replies: [`first ${i}`, `second ${i}`] };
    }),
  };
}
function temporary(t) {
  const dir = mkdtempSync(join(tmpdir(), 'review-store-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return join(dir, 'review.sqlite');
}

test('validates strict pack structure, identities, and prompt hashes', () => {
  const valid = pack();
  assert.deepEqual(validatePack(valid), valid);
  const customRole = structuredClone(valid);
  customRole.items[0].prompt[0].role = 'custom-role';
  customRole.items[0].prompt_sha256 = hash(customRole.items[0].prompt);
  assert.deepEqual(validatePack(customRole), customRole);
  const cases = [
    (p) => { p.schema_version = 2; },
    (p) => { p.extra = true; },
    (p) => { p.benchmark.source_sha256 = 'a'; },
    (p) => { p.runs[1].id = p.runs[0].id; },
    (p) => { p.runs.pop(); },
    (p) => { p.items[1].id = p.items[0].id; },
    (p) => { p.items[0].prompt_sha256 = '0'.repeat(64); },
    (p) => { p.items[0].prompt[0].role = ''; p.items[0].prompt_sha256 = hash(p.items[0].prompt); },
    (p) => { p.items[0].replies.pop(); },
    (p) => { p.items[0].unexpected = 'x'; },
    (p) => { p.items = []; },
  ];
  for (const mutate of cases) {
    const invalid = structuredClone(valid);
    mutate(invalid);
    assert.throws(() => validatePack(invalid));
  }
});

test('randomized blinded mapping is balanced, private, and stable across resume', (t) => {
  const path = temporary(t);
  const input = pack(7);
  const store = new ReviewStore(path, input, 'reviewer-1');
  const state = store.state();
  const privateData = store.privateData();
  assert.ok(Number.isInteger(privateData.seed) && privateData.seed >= 0 && privateData.seed <= 0xffffffff);
  assert.equal(state.reviewer, 'reviewer-1');
  assert.equal(state.items.length, 7);
  assert.equal(new Set(state.items.map((item) => item.id)).size, 7);
  assert.ok(Math.abs(privateData.items.filter((item) => item.swap).length - 3.5) <= 0.5);
  for (const item of state.items) {
    const source = input.items.find((candidate) => candidate.id === item.id);
    const mapping = privateData.items.find((candidate) => candidate.id === item.id);
    assert.deepEqual(item.replies, mapping.swap ? [source.replies[1], source.replies[0]] : source.replies);
    assert.equal(item.choice, null);
  }
  assert.equal(JSON.stringify(state).includes('model-one'), false);
  assert.equal(statSync(path).mode & 0o077, 0);
  store.close();
  const resumed = new ReviewStore(path, input, 'reviewer-1');
  assert.deepEqual(resumed.state(), state);
  assert.deepEqual(resumed.privateData(), privateData);
  resumed.close();
  assert.throws(() => new ReviewStore(path, input, 'another-reviewer'));
  const changed = structuredClone(input);
  changed.runs[0].model = 'changed';
  assert.throws(() => new ReviewStore(path, changed, 'reviewer-1'));
});

test('rejects symlinks and unsafe existing database files without modifying targets', (t) => {
  const path = temporary(t);
  const target = `${path}-target`;
  writeFileSync(target, 'unrelated', { mode: 0o644 });
  symlinkSync(target, path);
  assert.throws(() => new ReviewStore(path, pack(), 'reviewer'), /symlink|unsafe|loop/i);
  assert.equal(readFileSync(target, 'utf8'), 'unrelated');
  assert.equal(statSync(target).mode & 0o777, 0o644);
  rmSync(path);
  writeFileSync(path, '', { mode: 0o660 });
  chmodSync(path, 0o660);
  assert.throws(() => new ReviewStore(path, pack(), 'reviewer'), /unsafe|permissions/i);
  rmSync(path);
  mkdirSync(path);
  assert.throws(() => new ReviewStore(path, pack(), 'reviewer'), /unsafe|regular|directory/i);
});

test('votes and undo create revisions and retain only the latest choice in state', (t) => {
  const path = temporary(t);
  const store = new ReviewStore(path, pack(), 'reviewer');
  const id = store.state().items[0].id;
  for (const choice of ['A', 'B', 'tie', 'neither', 'skip']) {
    store.vote(id, choice);
    assert.equal(store.state().items.find((item) => item.id === id).choice, choice);
    assert.equal(store.privateData().items.find((item) => item.id === id).choice, choice);
  }
  for (const expected of ['neither', 'tie', 'B', 'A', null, null]) {
    assert.equal(store.vote(id, null), expected);
    assert.equal(store.state().items.find((item) => item.id === id).choice, expected);
    assert.equal(store.privateData().items.find((item) => item.id === id).choice, expected);
  }
  assert.throws(() => store.vote('missing', 'A'));
  assert.throws(() => store.vote(id, 'bad'));
  store.close();
  const db = new Database(path, { readonly: true });
  assert.equal(db.prepare('SELECT count(*) AS n FROM votes').get().n, 11);
  db.close();
  const reopened = new ReviewStore(path, pack(), 'reviewer');
  assert.equal(reopened.state().items.find((item) => item.id === id).choice, null);
  reopened.vote(id, 'tie');
  reopened.close();
  const again = new ReviewStore(path, pack(), 'reviewer');
  assert.equal(again.state().items.find((item) => item.id === id).choice, 'tie');
  again.delete();
  assert.throws(() => statSync(path));
});

test('votes cast, changed or undone after the reveal are marked, across a resume', (t) => {
  const path = temporary(t);
  let store = new ReviewStore(path, pack(), 'reviewer');
  const [blind, changed, undone, late] = store.state().items.map((item) => item.id);
  for (const id of [blind, changed, undone]) store.vote(id, 'A');
  const marked = () => store.privateData().items.filter((item) => item.afterReveal).map((item) => item.id);
  assert.deepEqual(marked(), []);
  store.reveal();
  assert.deepEqual(marked(), [], 'votes from before the reveal stay blind');
  store.vote(changed, 'B');
  store.vote(undone, null);
  store.close();
  store = new ReviewStore(path, pack(), 'reviewer');
  store.reveal();
  store.vote(late, 'tie');
  assert.deepEqual(marked(), [changed, undone, late], 'a second reveal does not move the first');
  store.close();
});
