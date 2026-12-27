import { createHash, randomInt } from 'node:crypto';
import { constants, closeSync, fstatSync, lstatSync, openSync, unlinkSync } from 'node:fs';
import { dirname } from 'node:path';
import { Database } from 'bun:sqlite';
import { validatePack, type ReviewPack, type ReviewPromptMessage } from './validation.ts';

export type ReviewChoice = 'A' | 'B' | 'tie' | 'neither' | 'skip' | null;
export type ReviewItem = { id: string; prompt: ReviewPromptMessage[]; replies: [string, string]; choice: ReviewChoice };
export type ReviewState = { benchmark: ReviewPack['benchmark']; items: ReviewItem[]; reviewer: string };
export type ReviewPrivateData = { pack: ReviewPack; reviewer: string; seed: number; items: { id: string; swap: boolean; choice: ReviewChoice; afterReveal: boolean }[] };

type ItemRow = { id: string; swap: number; choice: ReviewChoice; after_reveal: number };

// Key order is not part of pack identity, but array order and every JSON value are.
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record).sort().map((key) => `${JSON.stringify(key)}:${canonical(record[key])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

function shuffled<T>(values: T[], seed: number): T[] {
  let counter = 0;
  const result = values.slice();
  for (let i = result.length - 1; i > 0; i--) {
    // Rejection sampling avoids modulo bias in the Fisher-Yates shuffle.
    const range = i + 1;
    const limit = Math.floor(0x100000000 / range) * range;
    let n: number;
    do {
      n = createHash('sha256').update(`${seed}:${counter++}`).digest().readUInt32BE(0);
    } while (n >= limit);
    const j = n % range;
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

export class ReviewStore {
  private readonly db: Database;
  private readonly path: string;
  private readonly pack: ReviewPack;
  private readonly reviewer: string;
  private readonly seed: number;
  private closed = false;

  constructor(dbPath: string, pack: ReviewPack, reviewer: string) {
    const checked = validatePack(pack);
    if (typeof reviewer !== 'string' || !reviewer.trim()) throw new Error('reviewer must be a nonempty pseudonym');
    this.path = dbPath;
    // Verify the containing directory and open without following a pre-existing link.
    // The SQLite API takes a path, so check the inode again immediately before opening it.
    if (dbPath !== ':memory:') {
      const uid = process.getuid?.();
      const directory = lstatSync(dirname(dbPath));
      if (uid === undefined || !directory.isDirectory() || directory.isSymbolicLink() || directory.uid !== uid || (directory.mode & 0o022) !== 0) throw new Error('Unsafe review database directory');
      let fd: number;
      try {
        fd = openSync(dbPath, constants.O_RDWR | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o600);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
        const existing = lstatSync(dbPath);
        if (!existing.isFile() || existing.isSymbolicLink() || existing.uid !== uid || (existing.mode & 0o077) !== 0 || existing.nlink !== 1) throw new Error('Unsafe review database file or permissions');
        fd = openSync(dbPath, constants.O_RDWR | constants.O_NOFOLLOW | constants.O_NONBLOCK);
      }
      try {
        const opened = fstatSync(fd);
        const current = lstatSync(dbPath);
        if (!opened.isFile() || !current.isFile() || current.isSymbolicLink() || opened.uid !== uid || (opened.mode & 0o077) !== 0 || opened.nlink !== 1 || opened.dev !== current.dev || opened.ino !== current.ino) throw new Error('Unsafe review database file or permissions');
      } finally {
        closeSync(fd);
      }
    }
    const db = new Database(dbPath);
    this.db = db;
    try {
      db.exec('PRAGMA foreign_keys = ON; PRAGMA journal_mode = DELETE; BEGIN IMMEDIATE');
      try {
        db.exec(`CREATE TABLE IF NOT EXISTS review_meta (id INTEGER PRIMARY KEY CHECK (id = 1), pack TEXT NOT NULL, reviewer TEXT NOT NULL, seed INTEGER NOT NULL);
          CREATE TABLE IF NOT EXISTS review_items (id TEXT PRIMARY KEY, position INTEGER NOT NULL UNIQUE, swap INTEGER NOT NULL CHECK (swap IN (0, 1)));
          CREATE TABLE IF NOT EXISTS votes (revision INTEGER PRIMARY KEY AUTOINCREMENT, item_id TEXT NOT NULL REFERENCES review_items(id), action TEXT NOT NULL CHECK (action IN ('vote', 'undo')), choice TEXT CHECK (choice IS NULL OR choice IN ('A', 'B', 'tie', 'neither', 'skip')));
          CREATE TABLE IF NOT EXISTS reveal (id INTEGER PRIMARY KEY CHECK (id = 1), revision INTEGER NOT NULL);`);
        const existing = db.prepare('SELECT pack, reviewer, seed FROM review_meta WHERE id = 1').get() as { pack: string; reviewer: string; seed: number } | undefined;
        if (existing) {
          const stored = validatePack(JSON.parse(existing.pack));
          if (canonical(stored) !== canonical(checked) || existing.reviewer !== reviewer) throw new Error('review database belongs to a different pack or reviewer');
          this.pack = stored;
          this.reviewer = existing.reviewer;
          this.seed = existing.seed;
        } else {
          this.pack = JSON.parse(JSON.stringify(checked)) as ReviewPack;
          this.reviewer = reviewer;
          this.seed = randomInt(0x100000000);
          db.prepare('INSERT INTO review_meta (id, pack, reviewer, seed) VALUES (1, ?, ?, ?)').run(JSON.stringify(this.pack), reviewer, this.seed);
          const order = shuffled(this.pack.items.map((item) => item.id), this.seed);
          const swaps = shuffled(order.map((_, index) => index < Math.floor(order.length / 2) ? 1 : 0), this.seed + 1);
          const insert = db.prepare('INSERT INTO review_items (id, position, swap) VALUES (?, ?, ?)');
          order.forEach((id, position) => insert.run(id, position, swaps[position]));
        }
        db.exec('COMMIT');
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    } catch (error) {
      db.close();
      throw error;
    }
  }

  private rows(): ItemRow[] {
    return this.db.prepare(`SELECT i.id, i.swap, v.choice, COALESCE(v.revision > r.revision, 0) AS after_reveal
      FROM review_items i
      LEFT JOIN votes v ON v.revision = (SELECT MAX(revision) FROM votes WHERE item_id = i.id)
      LEFT JOIN reveal r ON r.id = 1
      ORDER BY i.position`).all() as ItemRow[];
  }

  state(): ReviewState {
    const byId = new Map(this.pack.items.map((item) => [item.id, item]));
    return {
      benchmark: { ...this.pack.benchmark },
      reviewer: this.reviewer,
      items: this.rows().map(({ id, swap, choice }) => {
        const item = byId.get(id);
        if (!item) throw new Error('review database contains an unknown item');
        return { id, prompt: item.prompt.map((message) => ({ ...message })), replies: swap ? [item.replies[1], item.replies[0]] : [...item.replies], choice };
      }),
    };
  }

  /** Records that model identities were shown; every later vote, change or undo is no longer blind. */
  reveal(): void {
    this.db.prepare('INSERT OR IGNORE INTO reveal (id, revision) SELECT 1, COALESCE(MAX(revision), 0) FROM votes').run();
  }

  /** Saves a vote, or undoes the last one when `choice` is null; returns the choice that now counts. */
  vote(itemId: string, choice: ReviewChoice): ReviewChoice {
    if (choice !== null && !['A', 'B', 'tie', 'neither', 'skip'].includes(choice)) throw new Error('invalid review choice');
    this.db.exec('BEGIN IMMEDIATE');
    try {
      let current = choice;
      if (choice === null) {
        const history = this.db.prepare('SELECT action, choice FROM votes WHERE item_id = ? ORDER BY revision').all(itemId) as { action: 'vote' | 'undo'; choice: ReviewChoice }[];
        const stack: ReviewChoice[] = [];
        for (const revision of history) {
          if (revision.action === 'undo') stack.pop();
          else stack.push(revision.choice);
        }
        stack.pop();
        current = stack.at(-1) ?? null;
      }
      const result = this.db.prepare('INSERT INTO votes (item_id, action, choice) SELECT id, ?, ? FROM review_items WHERE id = ?').run(choice === null ? 'undo' : 'vote', current, itemId);
      if (result.changes !== 1) throw new Error('unknown review item');
      this.db.exec('COMMIT');
      return current;
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  privateData(): ReviewPrivateData {
    return {
      pack: JSON.parse(JSON.stringify(this.pack)) as ReviewPack,
      reviewer: this.reviewer,
      seed: this.seed,
      items: this.rows().map(({ id, swap, choice, after_reveal }) => ({ id, swap: Boolean(swap), choice, afterReveal: Boolean(after_reveal) })),
    };
  }

  close(): void {
    if (!this.closed) {
      this.db.close();
      this.closed = true;
    }
  }

  delete(): void {
    this.close();
    if (this.path !== ':memory:') unlinkSync(this.path);
  }
}
