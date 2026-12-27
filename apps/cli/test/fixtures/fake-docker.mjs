import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

/** What the in-container harness prints before it runs the candidate. */
export const STARTED = 'u4ai-sandbox-started';

/** `start` body that runs the real harness on the host. Only for code literals written in a test. */
export const HOST_PYTHON = `
const created = JSON.parse(fs.readFileSync(state + '.args', 'utf8'));
const run = require('node:child_process').spawnSync('python3', ['-I', '-c', created.at(-1)], { input, stdio: ['pipe', 'inherit', 'inherit'] });
process.exitCode = run.status ?? 1;`;

/**
 * Writes a stand-in for the Docker CLI and returns the sandbox options that use it. `start` is
 * the script body run by `docker start`, with the harness request in \`input\`. The files
 * `state.events`, `state.inputs` and `state.args` record what was asked of it, and creating
 * `state.unsafe` makes `inspect` report host networking.
 */
export function fakeDocker(dir, start) {
  const docker = join(dir, 'engine');
  const state = join(dir, 'state');
  writeFileSync(docker, `#!${process.execPath}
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
  const entry = created.indexOf('--entrypoint=/usr/bin/timeout');
  console.log(JSON.stringify([{ Id: id, Config: { Image: created[entry + 1], User: '65534:65534', Entrypoint: ['/usr/bin/timeout'], Cmd: created.slice(entry + 2), Labels: {'org.unite4ai.sandbox.owner':created[created.indexOf('--label')+1].split('=')[1]} }, HostConfig: { AutoRemove:created.includes('--rm'), NetworkMode:fs.existsSync(state + '.unsafe') ? 'host' : 'none', ReadonlyRootfs:true, Privileged:false, PidMode:'', IpcMode:'private', Memory:268435456, NanoCpus:1000000000, PidsLimit:32, CapDrop:['ALL'], SecurityOpt:['no-new-privileges'], Binds:null, Tmpfs:{'/tmp':'rw,noexec,nosuid,nodev,size=16m'} }, Mounts:[] }]));
} else if (op === 'start') {
  let input = ''; process.stdin.on('data', c => input += c); process.stdin.on('end', () => {
    fs.appendFileSync(state + '.inputs', input + '\\n');
    ${start}
  });
} else if (op === 'rm') fs.appendFileSync(state + '.events', 'rm\\n');
else process.exitCode = 1;
`, { mode: 0o700 });
  return { docker, endpoint: `unix://${state}`, image: `fixture@sha256:${'a'.repeat(64)}`, timeoutMs: 5000, recoveryDir: join(dir, 'recovery') };
}
