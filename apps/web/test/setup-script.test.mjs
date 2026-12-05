import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { after } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const scratch = [];
after(() => scratch.forEach((dir) => rmSync(dir, { recursive: true, force: true })));

/** Runs the setup script in a copy of the two files it rewrites by name; returns the copy's directory. */
function configure(...args) {
  const dir = mkdtempSync(join(tmpdir(), 'u4ai-setup-'));
  scratch.push(dir);
  mkdirSync(join(dir, 'src/lib'), { recursive: true });
  mkdirSync(join(dir, 'public'));
  cpSync(join(ROOT, 'astro.config.mjs'), join(dir, 'astro.config.mjs'));
  cpSync(join(ROOT, 'src/lib/site.ts'), join(dir, 'src/lib/site.ts'));
  const run = spawnSync('bun', [join(ROOT, 'scripts/setup.mjs'), ...args], { cwd: dir, encoding: 'utf8' });
  assert.equal(run.status, 0, `${run.stdout}${run.stderr}`);
  return dir;
}

test('setup names the fork in lib/site.ts, the one place every link to the repository derives from', { timeout: 120_000 }, async () => {
  const dir = configure('octo-cat', 'my-fork');
  const site = readFileSync(join(dir, 'src/lib/site.ts'), 'utf8');
  assert.match(site, /^export const REPO_SLUG = 'octo-cat\/my-fork';$/m);
  // The link is still derived, and the rewritten module says what the pages will print.
  const { REPO, REPO_SLUG } = await import(pathToFileURL(join(dir, 'src/lib/site.ts')).href);
  assert.equal(REPO_SLUG, 'octo-cat/my-fork');
  assert.equal(REPO, 'https://github.com/octo-cat/my-fork');

  const config = readFileSync(join(dir, 'astro.config.mjs'), 'utf8');
  assert.match(config, /^const SITE = 'https:\/\/octo-cat\.github\.io';$/m);
  assert.match(config, /^const BASE = '\/my-fork';$/m);
});

test('setup names a user page repository in full', { timeout: 120_000 }, () => {
  const dir = configure('octo-cat', 'octo-cat.github.io');
  assert.match(readFileSync(join(dir, 'src/lib/site.ts'), 'utf8'), /^export const REPO_SLUG = 'octo-cat\/octo-cat\.github\.io';$/m);
  assert.match(readFileSync(join(dir, 'astro.config.mjs'), 'utf8'), /^const BASE = '\/';$/m);
});

test('setup removes the previous custom domain when returning to project hosting', { timeout: 120_000 }, () => {
  const dir = configure('octo-cat', 'my-fork', 'https://example.org');
  assert.equal(readFileSync(join(dir, 'public/CNAME'), 'utf8'), 'example.org\n');
  const unrelated = join(dir, 'src/unrelated.ts');
  writeFileSync(unrelated, "import '@unite4ai/schema';\n");
  const result = spawnSync('bun', [join(ROOT, 'scripts/setup.mjs'), 'octo-cat', 'my-fork'], { cwd: dir, encoding: 'utf8', timeout: 10_000 });
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.equal(existsSync(join(dir, 'public/CNAME')), false);
  assert.match(readFileSync(join(dir, 'astro.config.mjs'), 'utf8'), /^const BASE = '\/my-fork';$/m);
  assert.equal(readFileSync(unrelated, 'utf8'), "import '@unite4ai/schema';\n");
});

test('setup rejects source-literal injection before changing either configuration file', { timeout: 120_000 }, () => {
  const dir = configure('octo-cat', 'my-fork');
  const config = readFileSync(join(dir, 'astro.config.mjs'), 'utf8');
  const site = readFileSync(join(dir, 'src/lib/site.ts'), 'utf8');
  for (const args of [["bad'user", 'my-fork'], ['octo-cat', "bad'repo"], ['octo-cat', 'my-fork', "bad'domain"]]) {
    const result = spawnSync('bun', [join(ROOT, 'scripts/setup.mjs'), ...args], { cwd: dir, encoding: 'utf8', timeout: 10_000 });
    assert.equal(result.status, 1, result.stdout + result.stderr);
    assert.match(result.stderr, /Invalid /);
    assert.equal(readFileSync(join(dir, 'astro.config.mjs'), 'utf8'), config);
    assert.equal(readFileSync(join(dir, 'src/lib/site.ts'), 'utf8'), site);
  }
});
