import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const WEB = fileURLToPath(new URL('..', import.meta.url));

function fixture(t, script) {
  const dir = mkdtempSync(join(tmpdir(), 'u4ai-content-script-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  mkdirSync(join(dir, 'scripts'));
  cpSync(join(WEB, 'scripts', script), join(dir, 'scripts', script));
  return dir;
}

function run(dir, script, ...args) {
  return spawnSync('bun', [join(dir, 'scripts', script), ...args], {
    cwd: dir, encoding: 'utf8', timeout: 10_000,
  });
}

for (const kind of ['model', 'dataset']) {
  test(`${kind} scaffolding preserves existing Markdown and MDX cards`, { timeout: 120_000 }, (t) => {
    const script = `new-${kind}.ts`;
    const dir = fixture(t, script);
    const cards = join(dir, 'src/content', `${kind}s`);
    mkdirSync(cards, { recursive: true });
    mkdirSync(join(dir, 'node_modules/@unite4ai'), { recursive: true });
    symlinkSync(resolve(WEB, '../../packages/schema'), join(dir, 'node_modules/@unite4ai/schema'));
    for (const ext of ['md', 'mdx']) {
      const slug = `existing-${ext}`;
      const path = join(cards, `${slug}.${ext}`);
      writeFileSync(path, 'Original curated card.\n');
      const result = run(dir, script, slug);
      assert.equal(result.status, 1, result.stdout + result.stderr);
      assert.match(result.stderr, /already exists/);
      assert.equal(readFileSync(path, 'utf8'), 'Original curated card.\n');
      if (ext === 'mdx') assert.equal(existsSync(join(cards, `${slug}.md`)), false);
    }
    const result = run(dir, script, 'null');
    assert.equal(result.status, 0, result.stdout + result.stderr);
    const head = readFileSync(join(cards, 'null.md'), 'utf8').split('---')[1];
    const parsed = spawnSync('bun', ['-e', 'console.log(JSON.stringify(Bun.YAML.parse(await Bun.stdin.text())))'], {
      input: head, encoding: 'utf8', timeout: 10_000,
    });
    assert.equal(parsed.status, 0, parsed.stdout + parsed.stderr);
    assert.equal(JSON.parse(parsed.stdout).name, 'Null');
    const invalid = run(dir, script, '../escape');
    assert.equal(invalid.status, 1, invalid.stdout + invalid.stderr);
    assert.equal(existsSync(join(dir, 'src/content/escape.md')), false);
  });
}

function checksumFixture(t, head) {
  const dir = fixture(t, 'verify-artifacts.ts');
  const nested = join(dir, 'src/content/models/nested');
  mkdirSync(nested, { recursive: true });
  writeFileSync(join(nested, 'model.mdx'), `---\n${head}\n---\n# Model\n`);
  return dir;
}

const bytes = 'artifact bytes';
const url = `data:text/plain,${encodeURIComponent(bytes)}`;
const hash = createHash('sha256').update(bytes).digest('hex');

test('checksum verification covers nested MDX, flow-style artifacts and eval bundles', { timeout: 120_000 }, (t) => {
  const dir = checksumFixture(t, `artifacts: [{sha256: "${hash}", url: "${url}", kind: weights}]\neval_bundle: {url: "${url}", sha256: "${hash}"}`);
  const result = run(dir, 'verify-artifacts.ts');
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.match(result.stdout, /Verified 2 artifact checksum/);
});

test('checksum mismatch fails verification for an eval bundle', { timeout: 120_000 }, (t) => {
  const dir = checksumFixture(t, `eval_bundle: {url: "${url}", sha256: "${'0'.repeat(64)}"}`);
  const result = run(dir, 'verify-artifacts.ts');
  assert.equal(result.status, 1, result.stdout + result.stderr);
  assert.match(result.stderr, /sha256 mismatch/);
});

for (const checksum of ['1'.repeat(64), 'null', '"not-a-checksum"']) {
  test(`declared checksum ${checksum.slice(0, 20)} cannot silently skip verification`, { timeout: 120_000 }, (t) => {
    const dir = checksumFixture(t, `artifacts:\n  - kind: weights\n    url: "${url}"\n    sha256: ${checksum}`);
    const result = run(dir, 'verify-artifacts.ts');
    assert.equal(result.status, 1, result.stdout + result.stderr);
    assert.match(result.stderr, /invalid sha256/);
    assert.match(result.stderr, /nested\/model.mdx/);
  });
}

test('a checksum without its artifact URL fails verification', { timeout: 120_000 }, (t) => {
  const dir = checksumFixture(t, `artifacts: [{kind: weights, sha256: "${hash}"}]`);
  const result = run(dir, 'verify-artifacts.ts');
  assert.equal(result.status, 1, result.stdout + result.stderr);
  assert.match(result.stderr, /missing or invalid artifact URL/);
});
