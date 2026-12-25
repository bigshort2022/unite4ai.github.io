import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { openJournal, replayJournal } from './journal.mjs';

function add(state, event) {
  state ??= { total: 0 };
  state.total += event.amount;
  if (event.reject) throw new Error('Rejected input');
  return state;
}

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'market-journal-'));
  const path = join(dir, 'run.jsonl');
  const writer = openJournal(path, add);
  t.after(() => {
    writer.close();
    rmSync(dir, { recursive: true, force: true });
  });
  return { path, writer };
}

test('recover rebuilds acknowledged state and continues the same private journal', (t) => {
  const { path, writer } = fixture(t);
  assert.equal(statSync(path).mode & 0o777, 0o600);
  writer.append({ amount: 4, label: 'crédit' }).total = 99;
  assert.throws(() => openJournal(path, add), { code: 'EEXIST' });
  assert.throws(() => replayJournal(path, add));
  assert.deepEqual(writer.recover(), { total: 4 });
  assert.deepEqual(writer.append({ amount: 5 }), { total: 9 });
  const result = writer.finish();
  assert.equal(result.events, 2);
  assert.equal(result.bytes, statSync(path).size);
  assert.deepEqual(result.state, { total: 9 });
  const before = readFileSync(path);
  assert.deepEqual(replayJournal(path, add), result);
  assert.deepEqual(readFileSync(path), before);
  assert.throws(() => writer.append({ amount: 1 }), /closed/);
});

test('a rejected mutation cannot leak into the next acknowledged state', (t) => {
  const { path, writer } = fixture(t);
  writer.append({ amount: 4 });
  assert.throws(() => writer.append({ amount: 9, reject: true }), /Rejected input/);
  assert.deepEqual(writer.append({ amount: 1 }), { total: 5 });
  const result = writer.finish();
  assert.equal(result.events, 2);
  assert.deepEqual(replayJournal(path, add), result);
});

test('recovery refuses rollback and an equally long valid prefix with the same state', (t) => {
  for (const rollback of [true, false]) {
    const { path, writer } = fixture(t);
    writer.append({ amount: 1, note: 'A' });
    const other = fixture(t);
    other.writer.append({ amount: 1, note: 'B' });
    writeFileSync(path, rollback ? '' : readFileSync(other.path));
    assert.throws(() => writer.recover());
    assert.throws(() => writer.finish());
  }
});

test('aborting never publishes a completed replay, even for an empty run', (t) => {
  const { path, writer } = fixture(t);
  writer.close();
  assert.throws(() => writer.finish(), /closed/);
  assert.throws(() => replayJournal(path, add));
});

test('replay checks intermediate roots, input history and the exact completion boundary', (t) => {
  const { path, writer } = fixture(t);
  writer.append({ amount: 2, note: 'A' });
  writer.append({ amount: 2, note: 'B' });
  writer.finish();
  // This reducer converges to the same final state but disagrees after input one.
  assert.throws(() => replayJournal(path, (_, event) => ({ total: event.note === 'A' ? 1 : 4 })));

  const [first, second, end] = readFileSync(path, 'utf8').trimEnd().split('\n');
  for (const lines of [
    [first, second],
    [second, first, end],
    [first.replace('"A"', '"Z"'), second, end],
    [first, second, JSON.stringify({ ...JSON.parse(end), events: 1 })],
    [first, second, end, end],
    [first, second, end.slice(0, -1)],
  ]) {
    writeFileSync(path, lines.join('\n') + '\n');
    assert.throws(() => replayJournal(path, add));
  }
  writeFileSync(path, [first, second, end].join('\n'));
  assert.throws(() => replayJournal(path, add));
});
