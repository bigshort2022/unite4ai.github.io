import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync, rmSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { codeExecSuite } from '../src/eval/code-exec.ts';
import { runIsolatedCode } from '../src/eval/sandbox.ts';
import { fakeDocker, HOST_PYTHON, STARTED } from './fixtures/fake-docker.mjs';

const subprocess = { timeout: 120_000 };

test('rejects unpinned images and never falls back to host execution', subprocess, async () => {
  const dir = mkdtempSync(join(realpathSync(tmpdir()), 'u4ai-invalid-'));
  try {
    const options = { docker: '/nonexistent/docker', endpoint: 'unix:///tmp/disposable.sock', functionName: 'f', code: 'pass', tests: [{ args: [], expected: 1 }], timeoutMs: 1000, recoveryDir: join(dir, 'recovery') };
    await assert.rejects(runIsolatedCode({ ...options, image: 'python:latest' }), /digest/i);
    await assert.rejects(runIsolatedCode({ ...options, image: 'example@sha256:' + 'a'.repeat(64) }), /sandbox|docker/i);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('host supervisor compares untrusted output with hidden expected values in fresh containers', subprocess, async () => {
  const dir = mkdtempSync(join(realpathSync(tmpdir()), 'u4ai-sandbox-fixture-'));
  try {
    const state = join(dir, 'state');
    const base = { functionName: 'f', ...fakeDocker(dir, `
    const request = JSON.parse(input);
    console.log('${STARTED}');
    console.log(request.code.includes('forge') ? '0' : JSON.stringify(request.args[0]));`) };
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

const inSandbox = async (start, code, extra = {}) => {
  const dir = mkdtempSync(join(realpathSync(tmpdir()), 'u4ai-sandbox-outcome-'));
  try {
    return await runIsolatedCode({ ...fakeDocker(dir, start), functionName: 'f', tests: [{ args: [1], expected: 1 }], code, ...extra });
  } finally { rmSync(dir, { recursive: true, force: true }); }
};

test('a sandbox that never starts the candidate is an error, not a wrong answer', subprocess, async () => {
  const code = 'def f(x): return x';
  await assert.rejects(inSandbox("console.error('python3: not found'); process.exitCode = 127;", code), /did not start.*python3: not found/);
  await assert.rejects(inSandbox("console.error('Error response from daemon'); process.exitCode = 1;", code), /did not start.*daemon/);
  await assert.rejects(inSandbox('setInterval(() => {}, 1000);', code, { timeoutMs: 700 }), /did not start.*700 ms/);
});

for (const [description, code, expected] of [
  ['returns the expected value', 'def f(x): return x', 'pass'],
  ['returns a wrong value', 'def f(x): return x + 1', 'fail'],
  ['has invalid syntax', 'this is not python', 'fail'],
  ['exits with 127 after startup', 'raise SystemExit(127)', 'fail'],
  ['overflows stdout', "print('x' * 200000)\ndef f(x): return x", 'fail'],
  ['overflows stderr', "import sys\nsys.stderr.write('x' * 200000)\ndef f(x): return x", 'fail'],
]) {
  test(`sandbox classifies a candidate that ${description}`, subprocess, async () => {
    assert.equal((await inSandbox(HOST_PYTHON, code)).outcome, expected);
  });
}

test('sandbox classifies a hang after startup as a candidate timeout', subprocess, async () => {
  const hang = `console.log('${STARTED}'); setInterval(() => {}, 1000);`;
  assert.equal((await inSandbox(hang, 'while True: pass', { timeoutMs: 1500 })).outcome, 'timeout');
});
