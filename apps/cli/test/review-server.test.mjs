import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, writeFile, rm, symlink, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { startReviewServer } from '../src/review/server.ts';

test('loopback server requires session token and same-origin mutations', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'review-test-'));
  const prompt = [{ role: 'user', content: '<script>alert(1)</script>' }];
  const pack = { schema_version: 1, benchmark: { id: 'suite', version: '1', source_sha256: 'a'.repeat(64), prompt_version: '1', split: 'train' }, runs: [{ id: 'b'.repeat(64), model: 'one', setup: { runtime: 'ollama', format: 'gguf', quantization: 'q4' } }, { id: 'c'.repeat(64), model: 'two', setup: { runtime: 'ollama', format: 'gguf', quantization: 'q4' } }], items: [{ id: 'i', prompt, prompt_sha256: createHash('sha256').update(JSON.stringify(prompt)).digest('hex'), replies: ['<img src=x onerror=alert(1)>', 'safe'] }] };
  const path = join(dir, 'pack.json');
  await writeFile(path, JSON.stringify(pack));
  const server = await startReviewServer({ packPath: path, reviewer: 'reviewer', root: dir });
  try {
    const url = new URL(server.url);
    assert.equal(url.hostname, '127.0.0.1');
    const token = new URLSearchParams(url.hash.slice(1)).get('token');
    const origin = url.origin;
    assert.equal((await fetch(origin + '/api/state')).status, 403);
    assert.equal((await fetch(origin + '/api/state', { headers: { 'x-review-token': token } })).status, 200);
    assert.equal((await fetch(origin + '/api/vote', { method: 'POST', headers: { 'x-review-token': token, 'content-type': 'application/json' }, body: '{}' })).status, 403);
    const vote = { method: 'POST', headers: { 'x-review-token': token, 'content-type': 'application/json', origin: 'https://evil.example' }, body: JSON.stringify({ itemId: 'i', choice: 'A' }) };
    assert.equal((await fetch(origin + '/api/vote', vote)).status, 403);
    vote.headers.origin = origin;
    assert.equal((await fetch(origin + '/api/vote', vote)).status, 200);
    assert.equal((await fetch(origin + '/api/state', { headers: { 'x-review-token': token } }).then(r => r.json())).items[0].choice, 'A');
    const oversized = await fetch(origin + '/api/vote', { method: 'POST', headers: { 'x-review-token': token, 'content-type': 'application/json', origin }, body: JSON.stringify({ itemId: 'i', choice: 'A', padding: 'x'.repeat(70000) }) });
    assert.equal(oversized.status, 413);
    assert.equal((await fetch(origin + '/', { headers: { host: 'evil.example' } })).status, 403);
    const page = await fetch(origin + '/');
    const deleted = await fetch(origin + '/api/delete', { method: 'POST', headers: { 'x-review-token': token, 'content-type': 'application/json', origin }, body: '{}' });
    assert.equal(deleted.status, 200);
    assert.equal((await fetch(origin + '/api/state', { headers: { 'x-review-token': token } })).status, 410);
    assert.match(page.headers.get('content-security-policy'), /default-src 'none'/);
    assert.equal(page.headers.get('cache-control'), 'no-store');
    assert.equal((await fetch(origin + '/../../pack.json')).status, 404);
  } finally { server.stop(); await rm(dir, { recursive: true, force: true }); }
});

test('rejects a symlinked evals directory without changing its target', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'review-link-'));
  try {
    const prompt = [{ role: 'user', content: 'hello' }];
    const pack = { schema_version: 1, benchmark: { id: 'suite', version: '1', source_sha256: 'a'.repeat(64), prompt_version: '1', split: 'train' }, runs: [{ id: 'one', model: 'one', setup: {} }, { id: 'two', model: 'two', setup: {} }], items: [{ id: 'i', prompt, prompt_sha256: createHash('sha256').update(JSON.stringify(prompt)).digest('hex'), replies: ['a', 'b'] }] };
    const packPath = join(dir, 'pack.json');
    await writeFile(packPath, JSON.stringify(pack));
    await mkdir(join(dir, '.agent'));
    const target = join(dir, 'target');
    await mkdir(target, { mode: 0o755 });
    const before = (await stat(target)).mode & 0o777;
    await symlink(target, join(dir, '.agent', 'evals'));
    await assert.rejects(startReviewServer({ packPath, reviewer: 'reviewer', root: dir }), /symlink|unsafe|directory/i);
    assert.equal((await stat(target)).mode & 0o777, before);
  } finally { await rm(dir, { recursive: true, force: true }); }
});
