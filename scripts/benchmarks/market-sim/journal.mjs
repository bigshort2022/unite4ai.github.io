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

export function openJournal(path, reduce) {
  return createWriter(toPath(path), reduce, genesis, []);
}

/**
 * Continue an interrupted journal in a new file. `expected` is the last acknowledged
 * { events, tip }, recorded outside the source. The source itself is never written.
 *
 * A `.fenced` marker beside the source stops its old writer, but only on this file system.
 * For a copy made on another machine, confirm the old writer has stopped before resuming.
 */
export function resumeJournal(source, destination, reduce, expected) {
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
    return { ...createWriter(toPath(destination), reduce, next.head, [kept, `${next.line}\n`]), events };
  } catch (error) {
    rmSync(marker);
    throw error;
  }
}

function createWriter(filename, reduce, start, initial) {
  const fd = openSync(filename, 'ax+', 0o600);
  let closed = false;
  let head = start;
  let bytes = 0;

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
    for (const part of initial) {
      writeFileSync(fd, part);
      bytes += Buffer.byteLength(part);
    }
    fsyncSync(fd);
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
      writeFileSync(fd, line + '\n');
      fsyncSync(fd);
      checkFence();
      bytes += Buffer.byteLength(line) + 1;
    });
  }

  return {
    // Record this outside the journal; resuming needs it to detect lost history.
    position: () => ({ events: head.events, tip: head.tip }),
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
