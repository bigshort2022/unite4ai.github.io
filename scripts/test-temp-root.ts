/**
 * Gives each `bun test` process its own temporary folder (bunfig.toml preloads this file).
 *
 * Bun lists every parent folder of a file it runs, so a fixture script inside a crowded system
 * temp folder can take 25x longer to start and push healthy tests past their time limit.
 * `.agent/` is ignored by git and on the workspace volume, which Astro's renames also need.
 */
import { afterAll } from 'bun:test';
import { mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';

const parent = resolve(import.meta.dirname, '../.agent/tmp');
mkdirSync(parent, { recursive: true });

function isRunning(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code !== 'ESRCH';
  }
}

// A killed run cannot clean up after itself, so the next run does it.
for (const name of readdirSync(parent)) {
  const pid = Number(/^(\d+)-/.exec(name)?.[1]);
  if (pid && !isRunning(pid)) rmSync(join(parent, name), { recursive: true, force: true });
}

const root = mkdtempSync(join(parent, `${process.pid}-`));
process.env.TMPDIR = root;
afterAll(() => rmSync(root, { recursive: true, force: true }));
