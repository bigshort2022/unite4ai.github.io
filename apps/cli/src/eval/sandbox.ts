import { spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { createLease, retireLease } from './sandbox-recovery.mjs';

export interface CodeTest {
  args: unknown[];
  expected: unknown;
}

export interface SandboxOptions {
  docker: string;
  endpoint: string;
  image: string;
  functionName: string;
  code: string;
  tests: CodeTest[];
  timeoutMs: number;
  /** Override only for isolated fixture workspaces. */
  recoveryDir?: string;
}

/** Printed before any candidate code runs, so its absence proves the environment failed, not the model. */
const STARTED = 'u4ai-sandbox-started\n';
const PYTHON = `import json,sys\np=json.load(sys.stdin)\nprint('${STARTED.trim()}',flush=True)\ng={}\nexec(compile(p['code'],'<candidate>','exec'),g)\nresult=g[p['functionName']](*p['args'])\nprint(json.dumps(result,allow_nan=False,separators=(',',':')))\n`;
/** Bytes kept from each of stdout and stderr; a command that writes more is killed. */
const OUTPUT_LIMIT = 64 * 1024;

async function dockerCommand(binary: string, args: string[], timeoutMs: number, input?: string) {
  return await new Promise<{ code: number | null; stdout: string; stderr: string; timedOut: boolean; exceeded: boolean }>((resolve, reject) => {
    const child = spawn(binary, args, { stdio: ['pipe', 'pipe', 'pipe'] });
    const output: Buffer[] = [];
    const errors: Buffer[] = [];
    let exceeded = false;
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; child.kill('SIGKILL'); }, timeoutMs);
    const collect = (chunks: Buffer[]) => {
      let size = 0;
      return (chunk: Buffer) => {
        if (size < OUTPUT_LIMIT) chunks.push(chunk.subarray(0, OUTPUT_LIMIT - size));
        size += chunk.length;
        if (size > OUTPUT_LIMIT) { exceeded = true; child.kill('SIGKILL'); }
      };
    };
    child.stdout.on('data', collect(output));
    child.stderr.on('data', collect(errors));
    child.stdin.on('error', () => {});
    child.on('error', (error) => { clearTimeout(timer); reject(new Error(`sandbox Docker error: ${error.message}`)); });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ code, stdout: Buffer.concat(output).toString('utf8'), stderr: Buffer.concat(errors).toString('utf8'), timedOut, exceeded });
    });
    child.stdin.end(input);
  });
}

/** Keep a separate cleanup process alive if this supervisor is killed mid-create. */
async function cleanupGuard(leasePath: string) {
  const child = spawn(process.execPath, [fileURLToPath(new URL('./sandbox-guard.mjs', import.meta.url)), leasePath], { stdio: ['pipe', 'pipe', 'ignore'] });
  child.stdin.on('error', () => {});
  await new Promise<void>((resolve, reject) => {
    child.once('error', reject);
    child.once('exit', () => reject(new Error('sandbox cleanup guard exited before readiness')));
    child.stdout.once('data', (data: Buffer) => data.toString() === 'ready\n' ? resolve() : reject(new Error('invalid sandbox cleanup guard readiness')));
  });
  return (clean: boolean) => { child.stdin.end(clean ? 'done\n' : undefined); };
}

/**
 * Compare candidate JSON with benchmark-owned expected values outside the candidate container.
 * An outcome describes the candidate; a sandbox that never started it throws instead.
 */
export async function runIsolatedCode(options: SandboxOptions): Promise<{
  outcome: 'pass' | 'fail' | 'timeout'; output_sha256: string; sandbox_image: string;
}> {
  if (!/^.+@sha256:[a-f0-9]{64}$/.test(options.image)) throw new Error('sandbox image must be pinned by digest');
  if (!options.docker.startsWith('/') || !/^unix:\/\/\/.+/.test(options.endpoint)
      || !Number.isSafeInteger(options.timeoutMs) || options.timeoutMs < 1 || options.timeoutMs > 120_000
      || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(options.functionName) || !Array.isArray(options.tests) || !options.tests.length) {
    throw new Error('invalid sandbox configuration');
  }
  const outputHash = createHash('sha256');
  // The in-container watchdog also runs if the supervising CLI is killed. Its grace
  // period leaves ordinary timeout classification to the host-side deadline.
  const watchdogSeconds = Math.ceil(options.timeoutMs / 1000) + 5;
  for (const test of options.tests) {
    if (!Array.isArray(test.args) || !Object.hasOwn(test, 'expected')) throw new Error('invalid sandbox test');
    const token = randomBytes(16).toString('hex');
    const name = `u4ai-eval-${token}`;
    const lease = await createLease({ docker: options.docker, endpoint: options.endpoint, name, token, ownerPid: process.pid }, options.recoveryDir);
    let finishGuard: (clean: boolean) => void;
    try { finishGuard = await cleanupGuard(lease.path); }
    catch (error) { await retireLease(lease.path); throw error; }
    let cleaned = false;
    try {
    const created = await dockerCommand(options.docker, [
      '--host', options.endpoint, 'create', '-i', '--rm', '--name', name, '--label', `org.unite4ai.sandbox.owner=${token}`, '--pull=never', '--network=none', '--read-only',
      '--user=65534:65534', '--cap-drop=ALL', '--security-opt=no-new-privileges', '--pids-limit=32',
      '--memory=256m', '--cpus=1', '--tmpfs=/tmp:rw,noexec,nosuid,nodev,size=16m',
      '--entrypoint=/usr/bin/timeout', options.image, '--signal=KILL', `${watchdogSeconds}s`, 'python3', '-I', '-c', PYTHON,
    ], 30_000);
    const id = created.stdout.trim();
    if (created.code !== 0 || created.timedOut || !/^[a-f0-9]{64}$/.test(id)) {
      const removed = await dockerCommand(options.docker, ['--host', options.endpoint, 'rm', '-f', name], 30_000);
      cleaned = !removed.timedOut && removed.code === 0;
      throw new Error('sandbox container creation failed; cleanup requested');
    }
    try {
      const inspected = await dockerCommand(options.docker, ['--host', options.endpoint, 'inspect', id], 30_000);
      if (inspected.code !== 0 || inspected.timedOut) throw new Error('sandbox inspection failed');
      const parsed: unknown = JSON.parse(inspected.stdout);
      if (!Array.isArray(parsed) || parsed.length !== 1) throw new Error('invalid sandbox inspection');
      const info: unknown = parsed[0];
      if (typeof info !== 'object' || info === null || Array.isArray(info)
          || !('Id' in info) || !('HostConfig' in info) || !('Config' in info) || !('Mounts' in info)) throw new Error('invalid sandbox inspection');
      const host = info.HostConfig;
      const config = info.Config;
      if (typeof host !== 'object' || host === null || Array.isArray(host)
          || typeof config !== 'object' || config === null || Array.isArray(config) || !Array.isArray(info.Mounts)
          || !('Image' in config) || !('User' in config) || !('Entrypoint' in config) || !('Cmd' in config) || !('Labels' in config)
          || !('NetworkMode' in host) || !('ReadonlyRootfs' in host) || !('Privileged' in host)
          || !('PidMode' in host) || !('IpcMode' in host) || !('Memory' in host) || !('NanoCpus' in host)
          || !('PidsLimit' in host) || !('CapDrop' in host) || !('SecurityOpt' in host) || !('Binds' in host) || !('Tmpfs' in host) || !('AutoRemove' in host)
          || !Array.isArray(config.Entrypoint) || !Array.isArray(config.Cmd)
          || !Array.isArray(host.CapDrop) || !Array.isArray(host.SecurityOpt)
          || !(host.Binds === null || Array.isArray(host.Binds))
          || typeof host.Tmpfs !== 'object' || host.Tmpfs === null || Array.isArray(host.Tmpfs) || !('/tmp' in host.Tmpfs)) {
        throw new Error('invalid sandbox inspection');
      }
      if (typeof config.Labels !== 'object' || config.Labels === null || Array.isArray(config.Labels)
          || !('org.unite4ai.sandbox.owner' in config.Labels) || config.Labels['org.unite4ai.sandbox.owner'] !== token) {
        throw new Error('sandbox ownership could not be verified');
      }
      if (info.Id !== id || config.Image !== options.image || config.User !== '65534:65534'
          || JSON.stringify(config.Entrypoint) !== JSON.stringify(['/usr/bin/timeout'])
          || JSON.stringify(config.Cmd) !== JSON.stringify(['--signal=KILL', `${watchdogSeconds}s`, 'python3', '-I', '-c', PYTHON])
          || host.NetworkMode !== 'none' || host.ReadonlyRootfs !== true || host.Privileged !== false || host.AutoRemove !== true
          || host.PidMode !== '' || typeof host.IpcMode !== 'string' || host.IpcMode === 'host'
          || host.Memory !== 256 * 1024 * 1024 || host.NanoCpus !== 1_000_000_000 || host.PidsLimit !== 32
          || !host.CapDrop.includes('ALL') || !host.SecurityOpt.includes('no-new-privileges')
          || info.Mounts.length !== 0 || (host.Binds !== null && host.Binds.length !== 0)
          || Object.keys(host.Tmpfs).length !== 1 || host.Tmpfs['/tmp'] !== 'rw,noexec,nosuid,nodev,size=16m') {
        throw new Error('sandbox isolation could not be verified');
      }
      const result = await dockerCommand(options.docker, ['--host', options.endpoint, 'start', '-a', '-i', id], options.timeoutMs,
        JSON.stringify({ code: options.code, functionName: options.functionName, args: test.args }));
      if (!result.stdout.startsWith(STARTED)) {
        const detail = result.timedOut ? `no start within ${options.timeoutMs} ms` : result.stderr.trim().slice(0, 300) || `exit code ${result.code}`;
        throw new Error(`sandbox did not start the candidate: ${detail}`);
      }
      const candidateOutput = result.stdout.slice(STARTED.length);
      outputHash.update(JSON.stringify({ status: result.code, timedOut: result.timedOut, exceeded: result.exceeded, output: result.exceeded ? '' : candidateOutput }));
      if (result.timedOut) return { outcome: 'timeout', output_sha256: outputHash.digest('hex'), sandbox_image: options.image };
      let output: unknown;
      try { output = JSON.parse(candidateOutput); } catch { return { outcome: 'fail', output_sha256: outputHash.digest('hex'), sandbox_image: options.image }; }
      if (result.code !== 0 || !isDeepStrictEqual(output, test.expected)) {
        return { outcome: 'fail', output_sha256: outputHash.digest('hex'), sandbox_image: options.image };
      }
    } finally {
      const removed = await dockerCommand(options.docker, ['--host', options.endpoint, 'rm', '-f', id], 30_000);
      if (removed.timedOut || (removed.code !== 0 && !removed.stderr.includes(`No such container: ${id}`))) throw new Error('sandbox cleanup failed; inspect Docker for a lingering container');
      cleaned = true;
    }
    } finally {
      try { if (cleaned) await retireLease(lease.path); }
      finally { finishGuard(cleaned); }
    }
  }
  return { outcome: 'pass', output_sha256: outputHash.digest('hex'), sandbox_image: options.image };
}
