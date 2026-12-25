import { createHash } from 'node:crypto';
import {
  closeSync, fstatSync, fsyncSync, lstatSync, openSync, readFileSync, readSync, writeFileSync,
} from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const hash = (text) => createHash('sha256').update(text).digest('hex');
const genesis = { json: 'null', root: hash('null'), events: 0, tip: null };

function advance(head, event, reduce) {
  // Only serialized state crosses an acknowledgement boundary. A mutating reducer
  // can throw, or a caller can change its returned state, without changing the tip.
  const state = reduce(JSON.parse(head.json), JSON.parse(JSON.stringify(event)));
  const json = JSON.stringify(state);
  const root = hash(json);
  const events = head.events + 1;
  const line = JSON.stringify({ n: events, previous: head.tip, event, root });
  return { state, line, head: { json, root, events, tip: hash(line) } };
}

function footer({ events, root, tip }) {
  return JSON.stringify({ complete: true, events, root, tip });
}

function result({ json, root, events }, bytes) {
  return { state: JSON.parse(json), root, events, bytes };
}

function verify(data, reduce, acknowledged) {
  const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(data);
  const lines = text.split('\n');
  if (lines.pop() !== '') throw new Error('Truncated journal line');
  // Only the live writer can supply a trusted end in place of a completion footer.
  const end = acknowledged ?? lines.pop();
  let head = genesis;
  for (const line of lines) {
    const next = advance(head, JSON.parse(line).event, reduce);
    if (next.line !== line) throw new Error(`Journal mismatch at event ${next.head.events}`);
    head = next.head;
  }
  if (footer(head) !== end) throw new Error('Missing or mismatched journal completion');
  return head;
}

export function replayJournal(path, reduce) {
  const data = readFileSync(path);
  return result(verify(data, reduce), data.length);
}

export function openJournal(path, reduce) {
  const filename = path instanceof URL ? fileURLToPath(path) : path;
  const fd = openSync(filename, 'ax+', 0o600);
  let closed = false;
  let head = genesis;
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
    // Persist the new directory entry as well as syncing each subsequent write.
    const dir = openSync(dirname(filename), 'r');
    try {
      fsyncSync(dir);
    } finally {
      closeSync(dir);
    }
    return fstatSync(fd);
  });

  function checkFile() {
    const file = lstatSync(filename);
    if (file.dev !== identity.dev || file.ino !== identity.ino || file.size !== bytes) {
      throw new Error('Journal file replaced or resized');
    }
  }

  function persist(line) {
    onDisk(() => {
      checkFile();
      writeFileSync(fd, line + '\n');
      fsyncSync(fd);
      bytes += Buffer.byteLength(line) + 1;
    });
  }

  return {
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
