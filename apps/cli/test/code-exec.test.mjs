import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync, rmSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { codeExecSuite } from '../src/eval/code-exec.ts';
import { runIsolatedCode } from '../src/eval/sandbox.ts';

test('rejects unpinned images and never falls back to host execution', async () => {
  const dir = mkdtempSync(join(realpathSync(tmpdir()), 'u4ai-invalid-'));
  try {
    const options = { docker: '/nonexistent/docker', endpoint: 'unix:///tmp/disposable.sock', functionName: 'f', code: 'pass', tests: [{ args: [], expected: 1 }], timeoutMs: 1000, recoveryDir: join(dir, 'recovery') };
    await assert.rejects(runIsolatedCode({ ...options, image: 'python:latest' }), /digest/i);
    await assert.rejects(runIsolatedCode({ ...options, image: 'example@sha256:' + 'a'.repeat(64) }), /sandbox|docker/i);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('host supervisor compares untrusted output with hidden expected values in fresh containers', async () => {
  const dir = mkdtempSync(join(realpathSync(tmpdir()), 'u4ai-sandbox-fixture-'));
  try {
    const engine = join(dir, 'engine');
    const state = join(dir, 'state');
    writeFileSync(engine, `#!${process.execPath}
const fs = require('node:fs');
const args = process.argv.slice(2);
const state = args[1].slice('unix://'.length);
const op = args[2];
const id = 'a'.repeat(64);
if (op === 'info') console.log('fixture-daemon');
else if (op === 'create') {
  fs.writeFileSync(state + '.args', JSON.stringify(args));
  fs.appendFileSync(state + '.events', 'create\\n');
  console.log(id);
} else if (op === 'inspect') {
  const created = JSON.parse(fs.readFileSync(state + '.args', 'utf8'));
  const image = created[created.indexOf('--entrypoint=/usr/bin/timeout') + 1];
  const command = created[created.length - 1];
  console.log(JSON.stringify([{ Id: id, Config: { Image: image, User: '65534:65534', Entrypoint: ['/usr/bin/timeout'], Cmd: ['--signal=KILL','10s','python3','-I','-c',command], Labels: {'org.unite4ai.sandbox.owner':created[created.indexOf('--label')+1].split('=')[1]} }, HostConfig: { AutoRemove:created.includes('--rm'), NetworkMode:fs.existsSync(state + '.unsafe') ? 'host' : 'none', ReadonlyRootfs:true, Privileged:false, PidMode:'', IpcMode:'private', Memory:268435456, NanoCpus:1000000000, PidsLimit:32, CapDrop:['ALL'], SecurityOpt:['no-new-privileges'], Binds:null, Tmpfs:{'/tmp':'rw,noexec,nosuid,nodev,size=16m'} }, Mounts:[] }]));
} else if (op === 'start') {
  let input = ''; process.stdin.on('data', c => input += c); process.stdin.on('end', () => {
    fs.appendFileSync(state + '.inputs', input + '\\n');
    const request = JSON.parse(input);
    console.log(request.code.includes('forge') ? '0' : JSON.stringify(request.args[0]));
  });
} else if (op === 'rm') fs.appendFileSync(state + '.events', 'rm\\n');
else process.exitCode = 1;
`, { mode: 0o700 });
    const base = { docker: engine, endpoint: 'unix://' + state, image: 'fixture@sha256:' + 'a'.repeat(64), functionName: 'f', timeoutMs: 5000, recoveryDir: join(dir, 'recovery') };
    const tests = [{ args: [1], expected: 1 }, { args: [2], expected: 2 }];
    assert.equal((await runIsolatedCode({ ...base, code: 'identity', tests })).outcome, 'pass');
    const createArgs = JSON.parse(readFileSync(state + '.args', 'utf8'));
    assert.ok(createArgs.includes('--rm'), 'container must self-remove after a supervisor crash');
    assert.ok(createArgs.includes('--entrypoint=/usr/bin/timeout'), 'container must have an independent wall-clock watchdog');
    assert.ok(createArgs.some((arg) => /^org\.unite4ai\.sandbox\.owner=[a-f0-9]{32}$/.test(arg)), 'container must carry its unique ownership token');
    const spoof = "import inspect\n# forge: try to recover the old in-process marker\np = inspect.currentframe().f_back.f_locals['p']\nprint(p['marker'])\nraise SystemExit(0)";
    assert.equal((await runIsolatedCode({ ...base, code: spoof, tests })).outcome, 'fail');
    const requests = readFileSync(state + '.inputs', 'utf8').trim().split('\n').map(JSON.parse);
    assert.ok(requests.every((request) => !('expected' in request) && !('marker' in request)));
    writeFileSync(state + '.unsafe', '');
    await assert.rejects(runIsolatedCode({ ...base, code: 'identity', tests }), /isolation/i);
    assert.equal(readFileSync(state + '.inputs', 'utf8').trim().split('\n').length, 3);
    assert.equal(readFileSync(state + '.events', 'utf8'), 'create\nrm\ncreate\nrm\ncreate\nrm\ncreate\nrm\n');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('coding source rejects missing and unexpected fields', () => {
  assert.throws(() => codeExecSuite.items('{"id":"a","prompt":"p","tests":"pass","extra":1}', 1), /source/i);
  assert.throws(() => codeExecSuite.items('{"id":"a","prompt":"p"}', 1), /source/i);
});
