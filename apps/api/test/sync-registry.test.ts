import { Database } from 'bun:sqlite';
import { expect, test } from 'bun:test';
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const api = fileURLToPath(new URL('..', import.meta.url));
const model = {
  name: 'Fixture', summary: 'A model', maintainers: ['tester'], license: 'mit',
  openness: { weights: 'open', training_data: 'open', training_code: 'open', evaluation: 'open' },
  updated: '2026-11-01',
};
const dataset = {
  name: 'Fixture dataset', summary: 'A dataset', maintainers: ['tester'], license: 'mit',
  collection_method: 'Collected by volunteers', consent: 'Opt in', pii_review: true,
  bias_notes: 'Only volunteer contributions', updated: '2026-11-01',
};
const markdown = (data: unknown) => `---\n${JSON.stringify(data)}\n---\n`;

function fixture() {
  const root = mkdtempSync(join(tmpdir(), 'u4ai-sync-test-'));
  const scripts = join(root, 'apps/api/scripts');
  const content = join(root, 'apps/web/src/content');
  const snapshot = join(root, 'apps/api/src/generated/registry-snapshot.json');
  const args = join(root, 'args');
  const sql = join(root, 'registry.sql');
  mkdirSync(scripts, { recursive: true });
  mkdirSync(dirname(snapshot), { recursive: true });
  mkdirSync(join(content, 'models'), { recursive: true });
  mkdirSync(join(content, 'datasets'), { recursive: true });
  mkdirSync(join(root, 'bin'));
  for (const file of ['sync-registry.ts', 'registry-sql.ts']) copyFileSync(join(api, 'scripts', file), join(scripts, file));
  symlinkSync(join(api, 'node_modules'), join(root, 'apps/api/node_modules'), 'dir');
  // Only the external Wrangler boundary is replaced; the real script parses cards and generates SQL.
  writeFileSync(join(root, 'bin/bunx'), '#!/bin/sh\nprintf "%s\\n" "$@" > "$SYNC_ARGS"\nwhile [ "$#" -gt 0 ]; do\n  if [ "$1" = "--file" ]; then cp "$2" "$SYNC_SQL"; break; fi\n  shift\ndone\nexit "${SYNC_EXIT:-0}"\n', { mode: 0o755 });
  writeFileSync(snapshot, 'previous snapshot');
  const card = (path: string, data: unknown) => {
    mkdirSync(dirname(join(content, path)), { recursive: true });
    writeFileSync(join(content, path), markdown(data));
  };
  const run = (flags = ['--local'], exit = 0) => spawnSync(process.execPath, [join(scripts, 'sync-registry.ts'), ...flags], {
    encoding: 'utf8', timeout: 10_000,
    env: { ...process.env, PATH: `${join(root, 'bin')}:${process.env.PATH}`, SYNC_ARGS: args, SYNC_SQL: sql, SYNC_EXIT: String(exit) },
  });
  return { root, content, snapshot, args, sql, card, run, close: () => rmSync(root, { recursive: true, force: true }) };
}

test('sync fails closed before writing or pruning when a collection or card cannot be read', () => {
  for (const failure of ['missing', 'not-directory', 'frontmatter', 'schema']) {
    const f = fixture();
    try {
      f.card('models/model.md', model);
      f.card('datasets/data.md', dataset);
      if (failure === 'missing' || failure === 'not-directory') {
        rmSync(join(f.content, 'datasets'), { recursive: true });
        if (failure === 'not-directory') writeFileSync(join(f.content, 'datasets'), 'not a directory');
      } else if (failure === 'frontmatter') {
        writeFileSync(join(f.content, 'datasets/data.md'), 'Card without frontmatter');
      } else {
        f.card('datasets/data.md', { ...dataset, license: 'proprietary' });
      }
      const result = f.run();
      expect(result.status).not.toBe(0);
      expect(existsSync(f.args)).toBe(false);
      expect(readFileSync(f.snapshot, 'utf8')).toBe('previous snapshot');
    } finally { f.close(); }
  }
});

test('sync includes nested cards, preserves distinct ids, and permits an intentionally empty collection', () => {
  const f = fixture();
  const db = new Database(':memory:');
  try {
    f.card('models/model.md', model);
    f.card('models/group/model.mdx', { ...model, name: 'Nested model' });
    f.card('datasets/group/data.md', dataset);
    const result = f.run();
    expect(result.status).toBe(0);
    const snapshot = JSON.parse(readFileSync(f.snapshot, 'utf8'));
    expect(snapshot.models.map((row: { id: string }) => row.id)).toEqual(['group/model', 'model']);
    expect(snapshot.datasets.map((row: { id: string }) => row.id)).toEqual(['group/data']);
    db.exec(readFileSync(join(api, 'migrations/0001_init.sql'), 'utf8'));
    db.exec(readFileSync(f.sql, 'utf8'));
    expect(db.query('SELECT id FROM models ORDER BY id').all()).toEqual([{ id: 'group/model' }, { id: 'model' }]);
    expect(db.query('SELECT id FROM datasets').all()).toEqual([{ id: 'group/data' }]);
    rmSync(join(f.content, 'datasets/group'), { recursive: true });
    expect(f.run().status).toBe(0);
    db.exec(readFileSync(f.sql, 'utf8'));
    expect(db.query('SELECT id FROM datasets').all()).toEqual([]);
  } finally { db.close(); f.close(); }
});

test('sync rejects duplicate card ids instead of making D1 disagree with the snapshot', () => {
  const f = fixture();
  try {
    f.card('models/model.md', model);
    f.card('models/model.mdx', { ...model, name: 'Conflicting model' });
    expect(f.run().status).not.toBe(0);
    expect(existsSync(f.args)).toBe(false);
    expect(readFileSync(f.snapshot, 'utf8')).toBe('previous snapshot');
  } finally { f.close(); }
});

test('a failed Wrangler command fails sync and conflicting D1 targets never invoke it', () => {
  const f = fixture();
  try {
    f.card('models/model.md', model);
    expect(f.run(['--local', '--remote']).status).not.toBe(0);
    expect(existsSync(f.args)).toBe(false);
    const result = f.run(['--local'], 9);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('D1 sync failed');
    expect(result.stdout).not.toContain('Done.');
    expect(readFileSync(f.args, 'utf8')).toContain('--local\n');
  } finally { f.close(); }
});
