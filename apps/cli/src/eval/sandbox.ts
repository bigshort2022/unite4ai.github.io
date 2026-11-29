import { spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';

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
}

const PYTHON = `import json,sys\np=json.load(sys.stdin)\ng={}\nexec(compile(p['code'],'<candidate>','exec'),g)\nresult=g[p['functionName']](*p['args'])\nprint(json.dumps(result,allow_nan=False,separators=(',',':')))\n`;
const OUTPUT_LIMIT = 64 * 1024;

async function dockerCommand(binary: string, args: string[], timeoutMs: number, input?: string) {
  return await new Promise<{ code: number | null; stdout: string; timedOut: boolean }>((resolve, reject) => {
    const child = spawn(binary, args, { stdio: ['pipe', 'pipe', 'pipe'] });
    const output: Buffer[] = [];
    let size = 0;
    let exceeded = false;
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; child.kill('SIGKILL'); }, timeoutMs);
    child.stdout.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > OUTPUT_LIMIT) { exceeded = true; child.kill('SIGKILL'); } else output.push(chunk);
    });
    child.stderr.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > OUTPUT_LIMIT) { exceeded = true; child.kill('SIGKILL'); }
    });
    child.stdin.on('error', () => {});
    child.on('error', (error) => { clearTimeout(timer); reject(new Error(`sandbox Docker error: ${error.message}`)); });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (exceeded) { reject(new Error('sandbox output limit exceeded')); return; }
      resolve({ code, stdout: Buffer.concat(output).toString('utf8'), timedOut });
    });
    child.stdin.end(input);
  });
}

/** Compare candidate JSON with benchmark-owned expected values outside the candidate container. */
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
  for (const test of options.tests) {
    if (!Array.isArray(test.args) || !Object.hasOwn(test, 'expected')) throw new Error('invalid sandbox test');
    const name = `u4ai-eval-${randomBytes(16).toString('hex')}`;
    const created = await dockerCommand(options.docker, [
      '--host', options.endpoint, 'create', '-i', '--name', name, '--pull=never', '--network=none', '--read-only',
      '--user=65534:65534', '--cap-drop=ALL', '--security-opt=no-new-privileges', '--pids-limit=32',
      '--memory=256m', '--cpus=1', '--tmpfs=/tmp:rw,noexec,nosuid,nodev,size=16m',
      '--entrypoint=python3', options.image, '-I', '-c', PYTHON,
    ], 30_000);
    const id = created.stdout.trim();
    if (created.code !== 0 || created.timedOut || !/^[a-f0-9]{64}$/.test(id)) {
      await dockerCommand(options.docker, ['--host', options.endpoint, 'rm', '-f', name], 30_000);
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
          || !('Image' in config) || !('User' in config) || !('Entrypoint' in config) || !('Cmd' in config)
          || !('NetworkMode' in host) || !('ReadonlyRootfs' in host) || !('Privileged' in host)
          || !('PidMode' in host) || !('IpcMode' in host) || !('Memory' in host) || !('NanoCpus' in host)
          || !('PidsLimit' in host) || !('CapDrop' in host) || !('SecurityOpt' in host) || !('Binds' in host) || !('Tmpfs' in host)
          || !Array.isArray(config.Entrypoint) || !Array.isArray(config.Cmd)
          || !Array.isArray(host.CapDrop) || !Array.isArray(host.SecurityOpt)
          || !(host.Binds === null || Array.isArray(host.Binds))
          || typeof host.Tmpfs !== 'object' || host.Tmpfs === null || Array.isArray(host.Tmpfs) || !('/tmp' in host.Tmpfs)) {
        throw new Error('invalid sandbox inspection');
      }
      if (info.Id !== id || config.Image !== options.image || config.User !== '65534:65534'
          || JSON.stringify(config.Entrypoint) !== JSON.stringify(['python3'])
          || JSON.stringify(config.Cmd) !== JSON.stringify(['-I', '-c', PYTHON])
          || host.NetworkMode !== 'none' || host.ReadonlyRootfs !== true || host.Privileged !== false
          || host.PidMode !== '' || typeof host.IpcMode !== 'string' || host.IpcMode === 'host'
          || host.Memory !== 256 * 1024 * 1024 || host.NanoCpus !== 1_000_000_000 || host.PidsLimit !== 32
          || !host.CapDrop.includes('ALL') || !host.SecurityOpt.includes('no-new-privileges')
          || info.Mounts.length !== 0 || (host.Binds !== null && host.Binds.length !== 0)
          || Object.keys(host.Tmpfs).length !== 1 || host.Tmpfs['/tmp'] !== 'rw,noexec,nosuid,nodev,size=16m') {
        throw new Error('sandbox isolation could not be verified');
      }
      const result = await dockerCommand(options.docker, ['--host', options.endpoint, 'start', '-a', '-i', id], options.timeoutMs,
        JSON.stringify({ code: options.code, functionName: options.functionName, args: test.args }));
      outputHash.update(JSON.stringify({ status: result.code, timedOut: result.timedOut, output: result.stdout }));
      if (result.timedOut) return { outcome: 'timeout', output_sha256: outputHash.digest('hex'), sandbox_image: options.image };
      let output: unknown;
      try { output = JSON.parse(result.stdout); } catch { return { outcome: 'fail', output_sha256: outputHash.digest('hex'), sandbox_image: options.image }; }
      if (result.code !== 0 || !isDeepStrictEqual(output, test.expected)) {
        return { outcome: 'fail', output_sha256: outputHash.digest('hex'), sandbox_image: options.image };
      }
    } finally {
      const removed = await dockerCommand(options.docker, ['--host', options.endpoint, 'rm', '-f', id], 30_000);
      if (removed.code !== 0 || removed.timedOut) throw new Error('sandbox cleanup failed; inspect Docker for a lingering container');
    }
  }
  return { outcome: 'pass', output_sha256: outputHash.digest('hex'), sandbox_image: options.image };
}
