import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, chmod, rm, symlink } from 'node:fs/promises';
import { realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createLease, retireLease, sweepLeases, matchesDockerDaemon } from '../src/eval/sandbox-recovery.mjs';

const token = 'a'.repeat(32);
const name = `u4ai-eval-${token}`;
const id = 'b'.repeat(64);
const deadPid = 2147483647;

async function fixture(t) {
  const root = await mkdtemp(join(realpathSync(tmpdir()), 'u4ai-recovery-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const docker = join(root, 'docker');
  const state = join(root, 'state.json');
  await writeFile(docker, `#!${process.execPath}\nconst fs = require('node:fs');\nconst p = ${JSON.stringify(state)};\nconst s = JSON.parse(fs.readFileSync(p));\nconst args = process.argv.slice(2);\ns.calls.push(args);\nfs.writeFileSync(p, JSON.stringify(s));\nif (s.outage) process.exit(1);\nif (args[2] === 'info') console.log(s.daemon);\nelse if (args[2] === 'inspect') { if (!s.container) process.exit(1); console.log(JSON.stringify([s.container])); }\nelse if (args[2] === 'rm') { s.container = null; fs.writeFileSync(p, JSON.stringify(s)); }\nelse process.exit(2);\n`);
  await chmod(docker, 0o700);
  const set = async (overrides = {}) => writeFile(state, JSON.stringify({ daemon: 'daemon-A', container: null, calls: [], ...overrides }));
  const get = async () => JSON.parse(await readFile(state, 'utf8'));
  await set();
  return { root, docker, directory: join(root, 'ledger'), set, get };
}

const container = (overrides = {}) => ({ Id: id, Name: `/${name}`, Config: { Labels: { 'org.unite4ai.sandbox.owner': token } }, ...overrides });
const input = (f, ownerPid = deadPid) => ({ docker: f.docker, endpoint: 'unix:///tmp/fake-docker.sock', name, token, ownerPid });

test('writes a private lease, uses explicit host and retires it', async t => {
  const f = await fixture(t);
  const lease = await createLease(input(f, process.pid), f.directory);
  assert.equal(lease.daemonId, 'daemon-A');
  assert.deepEqual(JSON.parse(await readFile(lease.path, 'utf8')), { version: 1, ...input(f, process.pid), daemonId: 'daemon-A' });
  assert.deepEqual((await f.get()).calls[0].slice(0, 3), ['--host', input(f).endpoint, 'info']);
  assert.equal((await sweepLeases(f.directory)).active, 1);
  await retireLease(lease.path);
  await assert.rejects(readFile(lease.path));
});

test('removes only a matching container by immutable ID and retires its lease', async t => {
  const f = await fixture(t);
  const lease = await createLease(input(f), f.directory);
  await f.set({ container: container() });
  assert.equal((await sweepLeases(f.directory)).removed, 1);
  assert.ok((await f.get()).calls.some(args => args[2] === 'rm' && args.at(-1) === id));
  await assert.rejects(readFile(lease.path), { code: 'ENOENT' });
});

test('defers mismatched daemon, name, label, outage and delayed creation', async t => {
  const f = await fixture(t);
  const lease = await createLease(input(f), f.directory);
  for (const state of [
    { daemon: 'other', container: container() },
    { container: container({ Name: '/unrelated' }) },
    { container: container({ Config: { Labels: { 'org.unite4ai.sandbox.owner': 'wrong' } } }) },
    { outage: true, container: container() },
    { container: null },
  ]) {
    await f.set(state);
    assert.equal((await sweepLeases(f.directory)).removed, 0);
    assert.ok(!(await f.get()).calls.some(args => args[2] === 'rm'));
    assert.ok(await readFile(lease.path));
  }
  await f.set({ container: container() });
  assert.equal((await sweepLeases(f.directory)).removed, 1);
  await assert.rejects(readFile(lease.path), { code: 'ENOENT' });
});

test('rejects unsafe leases and directories without running Docker', async t => {
  const f = await fixture(t);
  await assert.rejects(createLease({ ...input(f), token: 'bad' }, f.directory));
  await mkdir(f.directory, { mode: 0o777 });
  await chmod(f.directory, 0o777);
  await assert.rejects(createLease(input(f), f.directory));
  await chmod(f.directory, 0o700);
  const link = join(f.root, 'link');
  await symlink(f.directory, link);
  await assert.rejects(sweepLeases(link));
  assert.deepEqual((await f.get()).calls, []);
});

test('checks daemon identity without exposing Docker errors', async t => {
  const f = await fixture(t);
  const identity = { docker: f.docker, endpoint: input(f).endpoint, daemonId: 'daemon-A' };
  assert.equal(await matchesDockerDaemon(identity), true);
  await f.set({ daemon: 'other' });
  assert.equal(await matchesDockerDaemon(identity), false);
  await f.set({ outage: true });
  assert.equal(await matchesDockerDaemon(identity), false);
});

test('ignores malformed and symlinked lease files', async t => {
  const f = await fixture(t);
  await mkdir(f.directory, { mode: 0o700 });
  const path = join(f.directory, `${token}.json`);
  await writeFile(path, '{}', { mode: 0o600 });
  assert.equal((await sweepLeases(f.directory)).invalid, 1);
  await rm(path);
  await symlink(f.docker, path);
  assert.equal((await sweepLeases(f.directory)).invalid, 1);
  assert.deepEqual((await f.get()).calls, []);
});
