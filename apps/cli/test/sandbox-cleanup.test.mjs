import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const waitFor = async (condition, ms = 8000) => {
  const deadline = Date.now() + ms;
  while (!condition()) {
    if (Date.now() >= deadline) throw new Error('timed out waiting for fixture');
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
};

for (const delay of [0, 500]) test(`supervisor death ${delay ? 'during' : 'after'} create leaves no container`, { timeout: 15000 }, async () => {
  const dir = mkdtempSync(join(realpathSync(tmpdir()), 'u4-prestart-'));
  const engine = join(dir, 'docker');
  const state = join(dir, 'state');
  writeFileSync(engine, `#!${process.execPath}
const fs = require('node:fs');
const args = process.argv.slice(2);
const state = args[1].slice('unix://'.length);
if (args[2] === 'info') console.log('fixture-daemon');
else if (args[2] === 'create') {
  fs.writeFileSync(state + '.metadata', JSON.stringify({name:args[args.indexOf('--name')+1], token:args[args.indexOf('--label')+1].split('=')[1]}));
  fs.writeFileSync(state + '.requested', 'requested');
  setTimeout(() => {
    fs.writeFileSync(state + '.created', 'created');
    setTimeout(() => console.log('a'.repeat(64)), 3000);
  }, ${delay});
} else if (args[2] === 'inspect') {
  if (!fs.existsSync(state + '.created')) process.exitCode = 1;
  else {
    const m = JSON.parse(fs.readFileSync(state + '.metadata'));
    console.log(JSON.stringify([{Id:'a'.repeat(64), Name:'/'+m.name, Config:{Labels:{'org.unite4ai.sandbox.owner':m.token}}}]));
  }
} else if (args[2] === 'rm') {
  if (fs.existsSync(state + '.created')) {
    fs.unlinkSync(state + '.created');
    fs.writeFileSync(state + '.removed', 'removed');
  } else process.exitCode = 1;
} else if (args[2] === 'start') fs.writeFileSync(state + '.started', 'unexpected');
`, { mode: 0o700 });
  const sandbox = fileURLToPath(new URL('../src/eval/sandbox.ts', import.meta.url));
  const options = { docker: engine, endpoint: 'unix://' + state, image: 'fixture@sha256:' + 'a'.repeat(64), functionName: 'f', code: 'pass', tests: [{ args: [], expected: 1 }], timeoutMs: 1000, recoveryDir: join(dir, 'recovery') };
  const source = `import {runIsolatedCode} from ${JSON.stringify(sandbox)}; await runIsolatedCode(${JSON.stringify(options)});`;
  const child = spawn(process.execPath, ['-e', source], { stdio: 'ignore' });
  try {
    await waitFor(() => existsSync(state + (delay ? '.requested' : '.created')));
    assert.equal(child.kill('SIGKILL'), true);
    await waitFor(() => existsSync(state + '.removed'));
    assert.equal(existsSync(state + '.created'), false);
    assert.equal(existsSync(state + '.started'), false);
  } finally {
    child.kill('SIGKILL');
    rmSync(dir, { recursive: true, force: true });
  }
});
