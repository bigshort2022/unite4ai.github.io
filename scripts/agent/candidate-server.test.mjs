import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdtemp, mkdir, rm, symlink, writeFile } from 'node:fs/promises';
import http from 'node:http';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { once } from 'node:events';
import test from 'node:test';

const script = resolve(import.meta.dirname, 'candidate-server.mjs');

function request(port, path, method = 'GET') {
  return new Promise((resolveRequest, reject) => {
    const req = http.request({ host: '127.0.0.1', port, path, method }, (res) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => resolveRequest({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks).toString() }));
    });
    req.on('error', reject);
    req.end();
  });
}

async function withServer(run) {
  const dir = await mkdtemp(join(tmpdir(), 'candidate-server-'));
  const staticDir = join(dir, 'dist');
  await mkdir(join(staticDir, 'assets'), { recursive: true });
  await mkdir(join(staticDir, 'evals'));
  await mkdir(join(staticDir, 'bad-index'));
  await writeFile(join(staticDir, 'evals', 'index.html'), '<h1>evals</h1>');
  await writeFile(join(staticDir, 'index.html'), '<h1>candidate</h1>');
  await writeFile(join(staticDir, 'assets', 'app.js'), 'export default 1;');
  await writeFile(join(dir, 'secret.txt'), 'not public');
  await writeFile(join(dir, 'index.html'), 'not public');
  await symlink(join(dir, 'secret.txt'), join(staticDir, 'leak.txt'));
  await symlink(dir, join(staticDir, 'outside'));
  await symlink(join(dir, 'index.html'), join(staticDir, 'bad-index', 'index.html'));
  const child = spawn('bun', [script, '--port', '0', '--static-dir', staticDir], { stdio: ['ignore', 'pipe', 'pipe'] });
  let stderr = '';
  child.stderr.on('data', (chunk) => { stderr += chunk; });
  try {
    const port = await new Promise((resolvePort, reject) => {
      let output = '';
      const timeout = setTimeout(() => reject(new Error(`server startup timed out: ${stderr}`)), 5000);
      child.once('error', reject);
      child.once('exit', (code) => reject(new Error(`server exited ${code}: ${stderr}`)));
      child.stdout.on('data', (chunk) => {
        output += chunk;
        const line = output.indexOf('\n');
        if (line !== -1) {
          clearTimeout(timeout);
          try {
            const ready = JSON.parse(output.slice(0, line));
            assert.equal(ready.host, '127.0.0.1');
            resolvePort(ready.port);
          } catch (error) { reject(error); }
        }
      });
    });
    await run({ port, staticDir, dir });
  } finally {
    if (child.exitCode === null && child.signalCode === null) {
      const exited = once(child, 'exit');
      child.kill();
      await exited;
    }
    await rm(dir, { recursive: true, force: true });
  }
}

test('serves built files on loopback with MIME types and HEAD support', async () => {
  await withServer(async ({ port }) => {
    assert.ok(port > 0);
    const index = await request(port, '/');
    assert.equal(index.status, 200);
    assert.match(index.headers['content-type'], /^text\/html\b/);
    assert.equal(index.body, '<h1>candidate</h1>');
    const asset = await request(port, '/assets/app.js');
    assert.equal(asset.status, 200);
    assert.match(asset.headers['content-type'], /javascript/);
    assert.equal(asset.body, 'export default 1;');
    const head = await request(port, '/assets/app.js', 'HEAD');
    assert.equal(head.status, 200);
    assert.equal(head.body, '');
    assert.equal(head.headers['content-type'], asset.headers['content-type']);
    assert.equal((await request(port, '/missing')).status, 404);
    assert.equal((await request(port, '/assets/')).status, 404);
    assert.equal((await request(port, '/', 'POST')).status, 405);
  });
});

test('serves Astro directory indexes with and without a trailing slash', async () => {
  await withServer(async ({ port }) => {
    for (const path of ['/evals', '/evals/']) {
      const response = await request(port, path);
      assert.equal(response.status, 200);
      assert.match(response.headers['content-type'], /^text\/html\b/);
      assert.equal(response.body, '<h1>evals</h1>');
      const head = await request(port, path, 'HEAD');
      assert.equal(head.status, 200);
      assert.match(head.headers['content-type'], /^text\/html\b/);
      assert.equal(head.body, '');
    }
  });
});

test('health is exact and reflects the readable contained index', async () => {
  await withServer(async ({ port, staticDir, dir }) => {
    assert.equal((await request(port, '/healthz')).status, 200);
    const head = await request(port, '/healthz', 'HEAD');
    assert.equal(head.status, 200);
    assert.equal(head.body, '');
    assert.equal((await request(port, '/healthz/')).status, 404);
    await rm(join(staticDir, 'index.html'));
    assert.equal((await request(port, '/healthz')).status, 503);
    const unavailableHead = await request(port, '/healthz', 'HEAD');
    assert.equal(unavailableHead.status, 503);
    assert.equal(unavailableHead.body, '');
    await symlink(join(dir, 'secret.txt'), join(staticDir, 'index.html'));
    assert.equal((await request(port, '/healthz')).status, 503);
  });
});

test('does not expose files outside the static directory', async () => {
  await withServer(async ({ port }) => {
    for (const path of ['/leak.txt', '/outside', '/outside/', '/outside/secret.txt', '/bad-index/', '/%2e%2e%2fsecret.txt', '/..%2fsecret.txt', '/%00']) {
      const response = await request(port, path);
      assert.equal(response.status, 404, path);
      assert.doesNotMatch(response.body, /not public/);
    }
  });
});

test('requires explicit valid port and static directory without host options', () => {
  for (const args of [[], ['--port', 'abc', '--static-dir', '.'], ['--port', '65536', '--static-dir', '.'], ['--port', '0'], ['--port', '0', '--static-dir', '.', '--host', '0.0.0.0']]) {
    const result = spawnSync('bun', [script, ...args], { encoding: 'utf8', timeout: 5000 });
    assert.equal(result.status, 2, `${args.join(' ')}: ${result.stderr}`);
  }
});
