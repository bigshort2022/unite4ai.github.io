import { createHash } from 'node:crypto';
import {
  closeSync, existsSync, fstatSync, fsyncSync, lstatSync, openSync, readFileSync, readSync, rmSync, writeFileSync,
} from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const hash = (text) => createHash('sha256').update(text).digest('hex');
const genesis = { json: 'null', root: hash('null'), events: 0, tip: null, generation: 1 };

function advance(head, event, reduce) {
  // Only serialized state crosses an acknowledgement boundary. A mutating reducer
  // can throw, or a caller can change its returned state, without changing the tip.
  const state = reduce(JSON.parse(head.json), JSON.parse(JSON.stringify(event)));
  const json = JSON.stringify(state);
  const root = hash(json);
  const events = head.events + 1;
  const line = JSON.stringify({ n: events, previous: head.tip, event, root });
  return { state, line, head: { ...head, json, root, events, tip: hash(line) } };
}

// Marks a takeover. It chains to the last event, so lines from the previous writer no longer fit.
function takeOver(head) {
  const generation = head.generation + 1;
  const line = JSON.stringify({ generation, previous: head.tip, root: head.root });
  return { line, head: { ...head, generation, tip: hash(line) } };
}

function footer({ events, root, tip }) {
  return JSON.stringify({ complete: true, events, root, tip });
}

function result({ json, root, events, generation }, bytes) {
  return { state: JSON.parse(json), root, events, bytes, generation };
}

const decode = (data) => new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(data);

function walk(lines, reduce, visit) {
  let head = genesis;
  visit?.(head);
  for (const line of lines) {
    const record = JSON.parse(line);
    const next = 'event' in record ? advance(head, record.event, reduce) : takeOver(head);
    if (next.line !== line) throw new Error(`Journal mismatch after event ${head.events}`);
    head = next.head;
    visit?.(head, record.event);
  }
  return head;
}

function verify(data, reduce, acknowledged) {
  const lines = decode(data).split('\n');
  if (lines.pop() !== '') throw new Error('Truncated journal line');
  // Only the live writer can supply a trusted end in place of a completion footer.
  const end = acknowledged ?? lines.pop();
  const head = walk(lines, reduce);
  if (footer(head) !== end) throw new Error('Missing or mismatched journal completion');
  return head;
}

export function replayJournal(path, reduce) {
  const data = readFileSync(path);
  return result(verify(data, reduce), data.length);
}

const fence = (filename) => `${filename}.fenced`;
const toPath = (path) => (path instanceof URL ? fileURLToPath(path) : path);

function syncDirectory(filename) {
  const dir = openSync(dirname(filename), 'r');
  try {
    fsyncSync(dir);
  } finally {
    closeSync(dir);
  }
}

/**
 * `replica` optionally keeps a second copy: `send(line)` starts sending, and `settle()` returns
 * true once every line sent is durable there, or false if the copy is lost. With one, `append`
 * returns only after both copies are durable, or after `replica()` reports 'lost'.
 */
export function openJournal(path, reduce, replica) {
  return createWriter(toPath(path), reduce, genesis, [], replica);
}

/**
 * The receiving side: durably store lines that extend this copy, without interpreting them.
 * Resuming from the copy fences it, which also stops the old writer: it gets no confirmation.
 */
export function followJournal(path) {
  const filename = toPath(path);
  const fd = openSync(filename, 'ax', 0o600);
  let closed = false;
  let events = 0;
  let tip = null;
  function close() {
    if (!closed) closeSync(fd);
    closed = true;
  }
  function check(ok, message) {
    if (!ok) throw new Error(message);
  }
  function accept(line) {
    check(!closed, 'Journal is closed');
    try {
      const record = JSON.parse(line);
      const isEvent = 'event' in record;
      check((record.complete ? record.tip : record.previous) === tip && (!isEvent || record.n === events + 1),
        'Line does not extend this journal');
      check(!existsSync(fence(filename)), 'Journal fenced: another writer has taken over');
      writeFileSync(fd, `${line}\n`);
      fsyncSync(fd);
      check(!existsSync(fence(filename)), 'Journal fenced: another writer has taken over');
      if (record.complete) return close();
      tip = hash(line);
      if (isEvent) events++;
    } catch (error) {
      close();
      throw error;
    }
  }
  try {
    syncDirectory(filename);
  } catch (error) {
    close();
    throw error;
  }
  return { accept, close, position: () => ({ events, tip }) };
}

/**
 * Continue an interrupted journal in a new file. `expected` is the last acknowledged
 * { events, tip }, recorded outside the source. The source itself is never written.
 *
 * A `.fenced` marker beside the source stops its old writer on this file system, and a remote
 * writer that needs this copy's confirmation. For any other copy, or if that writer had already
 * lost this follower, confirm the old writer has stopped before resuming.
 */
export function resumeJournal(source, destination, reduce, expected, replica) {
  const from = toPath(source);
  const marker = fence(from);
  // Fence before reading: a write acknowledged earlier is visible below, and the old
  // writer rechecks the marker before acknowledging anything later.
  try {
    closeSync(openSync(marker, 'wx', 0o600));
  } catch (error) {
    throw error.code === 'EEXIST' ? new Error(`Journal already fenced: ${marker}`) : error;
  }
  try {
    syncDirectory(marker);
    const data = readFileSync(from);
    // Bytes after the last newline are a torn write, which was never acknowledged.
    const kept = data.subarray(0, data.lastIndexOf(10) + 1);
    const lines = decode(kept).split('\n').slice(0, -1);
    if (lines.length && JSON.parse(lines.at(-1)).complete) throw new Error('Journal is already complete');
    const events = [];
    let reached = false;
    const head = walk(lines, reduce, ({ events: count, tip }, event) => {
      if (event !== undefined) events.push(event);
      reached ||= count === expected.events && tip === expected.tip;
    });
    if (!reached) throw new Error('Journal does not contain the last acknowledged event');
    const next = takeOver(head);
    return { ...createWriter(toPath(destination), reduce, next.head, [...lines, next.line], replica), events };
  } catch (error) {
    rmSync(marker);
    throw error;
  }
}

function createWriter(filename, reduce, start, initial, replica) {
  const fd = openSync(filename, 'ax+', 0o600);
  let closed = false;
  let head = start;
  let bytes = 0;
  let lost = false;

  function close() {
    if (closed) return;
    closed = true;
    closeSync(fd);
  }

  function requireOpen() {
    if (closed) throw new Error('Journal is closed');
  }

  // After an I/O or integrity failure the prefix may be ambiguous. Never seal it.
  function onDisk(operation) {
    try {
      return operation();
    } catch (error) {
      close();
      throw error;
    }
  }

  const identity = onDisk(() => {
    if (initial.length) {
      const text = initial.join('\n') + '\n';
      for (const line of initial) replica?.send(line);
      writeFileSync(fd, text);
      bytes = Buffer.byteLength(text);
    }
    fsyncSync(fd);
    if (replica && !replica.settle()) throw new Error('Follower lost before the journal was copied');
    // Persist the new directory entry as well as syncing each subsequent write.
    syncDirectory(filename);
    return fstatSync(fd);
  });

  function checkFence() {
    if (existsSync(fence(filename))) throw new Error('Journal fenced: another writer has taken over');
  }

  function checkFile() {
    const file = lstatSync(filename);
    if (file.dev !== identity.dev || file.ino !== identity.ino || file.size !== bytes) {
      throw new Error('Journal file replaced or resized');
    }
  }

  function persist(line) {
    onDisk(() => {
      checkFence();
      checkFile();
      if (!lost) replica?.send(line); // Both copies are written at once; neither counts alone.
      writeFileSync(fd, line + '\n');
      fsyncSync(fd);
      checkFence();
      bytes += Buffer.byteLength(line) + 1;
      if (replica && !lost) lost = !replica.settle();
    });
  }

  return {
    // Record this outside the journal; resuming needs it to detect lost history.
    position: () => ({ events: head.events, tip: head.tip }),
    replica: () => (replica ? (lost ? 'lost' : 'ok') : 'none'),
    append(event) {
      requireOpen();
      const next = advance(head, event, reduce);
      persist(next.line);
      head = next.head;
      return next.state;
    },
    recover() {
      requireOpen();
      head = onDisk(() => {
        checkFile();
        const data = Buffer.allocUnsafe(bytes);
        for (let offset = 0; offset < bytes;) {
          const n = readSync(fd, data, offset, bytes - offset, offset);
          if (!n) throw new Error('Truncated journal prefix');
          offset += n;
        }
        return verify(data, reduce, footer(head));
      });
      return JSON.parse(head.json);
    },
    finish() {
      requireOpen();
      persist(footer(head));
      close();
      return result(head, bytes);
    },
    close,
  };
}
