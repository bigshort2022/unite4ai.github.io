import assert from 'node:assert/strict';
import { appendFileSync, existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { followJournal, openJournal, replayJournal, resumeJournal } from './journal.mjs';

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

// Two acknowledged events; the writer is left open, as a crash would leave its file.
function crashed(t) {
  const { path, writer } = fixture(t);
  writer.append({ amount: 1 });
  const early = writer.position();
  writer.append({ amount: 2 });
  return { path, writer, early, position: writer.position(), next: `${path}.next` };
}

test('resume continues in a new file, leaves the source untouched and records a higher generation', (t) => {
  const { path, position, next } = crashed(t);
  const before = readFileSync(path);
  const resumed = resumeJournal(path, next, add, position);
  t.after(() => resumed.close());
  assert.deepEqual(resumed.events, [{ amount: 1 }, { amount: 2 }]);
  assert.deepEqual(resumed.append({ amount: 4 }), { total: 7 });
  assert.deepEqual(resumed.recover(), { total: 7 });
  const result = resumed.finish();
  assert.equal(result.generation, 2);
  assert.equal(result.events, 3);
  assert.deepEqual(replayJournal(next, add), result);
  assert.deepEqual(readFileSync(path), before);
  assert.equal(statSync(next).mode & 0o777, 0o600);
});

test('a torn final line is dropped, but durable events past the recorded position are kept', (t) => {
  const { path, early, next } = crashed(t);
  appendFileSync(path, '{"n":3,"previous":"');
  const resumed = resumeJournal(path, next, add, early);
  t.after(() => resumed.close());
  assert.deepEqual(resumed.append({ amount: 5 }), { total: 8 });
  assert.equal((resumed.finish(), replayJournal(next, add)).events, 3);
});

test('resume refuses missing, torn or different acknowledged history and leaves the source resumable', (t) => {
  const { path, position, next } = crashed(t);
  const whole = readFileSync(path, 'utf8');
  const [first] = whole.split('\n');
  for (const text of ['', first + '\n', whole.slice(0, -1), whole.replace('"amount":1', '"amount":3'), whole + '{}\n']) {
    writeFileSync(path, text);
    assert.throws(() => resumeJournal(path, next, add, position));
    assert.equal(existsSync(next), false);
  }
  writeFileSync(path, whole);
  assert.throws(() => resumeJournal(path, next, add, { ...position, tip: 'f'.repeat(64) }));
  assert.throws(() => resumeJournal(path, path, add, position));
  resumeJournal(path, next, add, position).close();
});

test('resume refuses a journal that already finished', (t) => {
  const { path, writer, position, next } = crashed(t);
  writer.finish();
  assert.throws(() => resumeJournal(path, next, add, position), /complete/i);
});

test('the old writer is fenced and its generation cannot extend the resumed journal', (t) => {
  const { path, writer, position, next } = crashed(t);
  const stale = fixture(t);
  stale.writer.append({ amount: 1 });
  stale.writer.append({ amount: 2 });
  stale.writer.append({ amount: 9 }); // The line the old writer would have written next.
  const oldLine = readFileSync(stale.path, 'utf8').split('\n')[2];

  const resumed = resumeJournal(path, next, add, position);
  assert.throws(() => writer.append({ amount: 9 }), /fenced/i);
  assert.throws(() => writer.finish(), /closed/);
  assert.throws(() => resumeJournal(path, `${next}2`, add, position), /fenced/i);
  resumed.finish();

  const lines = readFileSync(next, 'utf8').trimEnd().split('\n');
  writeFileSync(next, [...lines.slice(0, -1), oldLine, lines.at(-1)].join('\n') + '\n');
  assert.throws(() => replayJournal(next, add), /mismatch/i);
});

test('a second crash resumes at generation three; generations cannot be skipped or removed', (t) => {
  const { path, position, next } = crashed(t);
  const second = resumeJournal(path, next, add, position);
  t.after(() => second.close());
  second.append({ amount: 3 });
  const last = `${path}.last`;
  const third = resumeJournal(next, last, add, second.position());
  assert.equal(third.finish().generation, 3);
  const lines = readFileSync(last, 'utf8').trimEnd().split('\n');
  const marker = lines.findIndex(line => line.includes('"generation":2'));
  for (const edited of [lines.toSpliced(marker, 1), lines.with(marker, lines[marker].replace(':2', ':4'))]) {
    writeFileSync(last, edited.join('\n') + '\n');
    assert.throws(() => replayJournal(last, add));
  }
});

// Connect a writer to a real follower file without a second process.
function replicated(t) {
  const dir = mkdtempSync(join(tmpdir(), 'market-follow-'));
  const [path, copy] = [join(dir, 'a.jsonl'), join(dir, 'b.jsonl')];
  const follower = followJournal(copy);
  const link = { up: true, send: line => { if (link.up) follower.accept(line); }, settle: () => link.up };
  const writer = openJournal(path, add, link);
  t.after(() => {
    writer.close();
    follower.close();
    rmSync(dir, { recursive: true, force: true });
  });
  return { path, copy, follower, link, writer };
}

test('a follower holds every acknowledged line, including the completion', (t) => {
  const { path, copy, follower, writer } = replicated(t);
  writer.append({ amount: 1 });
  assert.deepEqual(follower.position(), writer.position());
  writer.append({ amount: 2 });
  const result = writer.finish();
  assert.deepEqual(readFileSync(copy), readFileSync(path));
  assert.deepEqual(replayJournal(copy, add), result);
  assert.equal(statSync(copy).mode & 0o777, 0o600);
});

test('taking over the follower copy stops the old writer from acknowledging anything', (t) => {
  const { copy, writer } = replicated(t);
  writer.append({ amount: 1 });
  const resumed = resumeJournal(copy, `${copy}.next`, add, writer.position());
  t.after(() => resumed.close());
  assert.throws(() => writer.append({ amount: 2 }), /fenced/i);
  assert.throws(() => writer.append({ amount: 2 }), /closed/);
  assert.deepEqual(resumed.append({ amount: 5 }), { total: 6 });
});

test('a resumed journal sends its whole history to a new follower', (t) => {
  const { path, position, next } = crashed(t);
  const follower = followJournal(`${next}.copy`);
  t.after(() => follower.close());
  resumeJournal(path, next, add, position, { send: follower.accept, settle: () => true }).finish();
  assert.deepEqual(readFileSync(`${next}.copy`), readFileSync(next));
});

test('losing the follower is reported and the local journal stays usable', (t) => {
  const { path, copy, link, writer } = replicated(t);
  writer.append({ amount: 1 });
  assert.equal(writer.replica(), 'ok');
  link.up = false;
  assert.deepEqual(writer.append({ amount: 2 }), { total: 3 });
  assert.equal(writer.replica(), 'lost');
  link.up = true; // A returning follower has a gap, so it must not be used again.
  writer.append({ amount: 3 });
  assert.equal((writer.finish(), replayJournal(path, add)).events, 3);
  assert.throws(() => replayJournal(copy, add));
});

test('a follower refuses lines that do not extend its own history', (t) => {
  const { path } = crashed(t);
  const [first, second] = readFileSync(path, 'utf8').split('\n');
  for (const bad of [[second], [first, first], ['{}'], ['nonsense'], [first, '{"complete":true,"tip":"x"}']]) {
    const copy = `${path}.${bad.length}${bad.at(-1).length}`;
    const follower = followJournal(copy);
    for (const line of bad.slice(0, -1)) follower.accept(line);
    assert.throws(() => follower.accept(bad.at(-1)));
    assert.throws(() => follower.accept(first), /closed/);
  }
});
