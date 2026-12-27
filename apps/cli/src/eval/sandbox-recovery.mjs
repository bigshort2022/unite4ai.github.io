import { execFile } from 'node:child_process';
import { constants } from 'node:fs';
import { lstat, mkdir, open, readdir, unlink } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, dirname, isAbsolute, join, parse, resolve } from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const defaultDirectory = join(homedir(), '.local/state/unite4ai/sandbox-recovery');
const label = 'org.unite4ai.sandbox.owner';
const tokenPattern = /^[0-9a-f]{32}$/;
const idPattern = /^[0-9a-f]{64}$/;
const noFollow = constants.O_NOFOLLOW || 0;

function validRecord(record) {
  return record && typeof record === 'object' && record.version === 1 &&
    typeof record.docker === 'string' && isAbsolute(record.docker) && !record.docker.includes('\0') &&
    typeof record.endpoint === 'string' && record.endpoint.startsWith('unix://') &&
    isAbsolute(record.endpoint.slice(7)) && !record.endpoint.includes('\0') &&
    typeof record.token === 'string' && tokenPattern.test(record.token) &&
    record.name === `u4ai-eval-${record.token}` &&
    Number.isSafeInteger(record.ownerPid) && record.ownerPid > 0 &&
    typeof record.daemonId === 'string' && record.daemonId.length > 0 && record.daemonId.length <= 256 &&
    !/[\s\0]/.test(record.daemonId);
}

async function privateDirectory(directory, create = false) {
  const path = resolve(directory);
  const root = parse(path).root;
  let current = root;
  for (const part of path.slice(root.length).split('/').filter(Boolean)) {
    current = join(current, part);
    let stat;
    try {
      stat = await lstat(current);
    } catch (error) {
      if (!create || error.code !== 'ENOENT') throw error;
      try {
        await mkdir(current, { mode: 0o700 });
        await syncDirectory(dirname(current));
      } catch (e) { if (e.code !== 'EEXIST') throw e; }
      stat = await lstat(current);
    }
    if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error('Unsafe recovery directory');
  }
  const stat = await lstat(path);
  if ((typeof process.getuid === 'function' && stat.uid !== process.getuid()) || (stat.mode & 0o077) !== 0) {
    throw new Error('Recovery directory must be private and owned by the current user');
  }
  return path;
}

async function syncDirectory(path) {
  const handle = await open(path, constants.O_RDONLY | noFollow);
  try { await handle.sync(); } finally { await handle.close(); }
}

async function docker(record, ...args) {
  const { stdout } = await execFileAsync(record.docker, ['--host', record.endpoint, ...args], {
    timeout: 10000, maxBuffer: 1024 * 1024, encoding: 'utf8', windowsHide: true,
  });
  return stdout;
}

async function daemonId(record) {
  const output = (await docker(record, 'info', '--format', '{{.ID}}')).trim();
  if (!output || output.length > 256 || /[\s\0]/.test(output)) throw new Error('Invalid Docker daemon identity');
  return output;
}

// Fail closed if the endpoint is unavailable or now names a different daemon.
export async function matchesDockerDaemon({ docker: binary, endpoint, daemonId: expected }) {
  const record = { version: 1, docker: binary, endpoint, daemonId: expected,
    name: `u4ai-eval-${'0'.repeat(32)}`, token: '0'.repeat(32), ownerPid: 1 };
  if (!validRecord(record)) return false;
  try { return await daemonId(record) === expected; } catch { return false; }
}

async function readRecord(path) {
  const handle = await open(path, constants.O_RDONLY | noFollow);
  try {
    const stat = await handle.stat();
    if (!stat.isFile() || stat.nlink !== 1 || stat.size > 16384 ||
      (typeof process.getuid === 'function' && stat.uid !== process.getuid()) || (stat.mode & 0o077) !== 0) {
      throw new Error('Unsafe recovery record');
    }
    const record = JSON.parse(await handle.readFile('utf8'));
    if (!validRecord(record) || basename(path) !== `${record.token}.json`) throw new Error('Invalid recovery record');
    return record;
  } finally { await handle.close(); }
}

function ownerIsDead(pid) {
  try { process.kill(pid, 0); return false; } catch (error) { return error.code === 'ESRCH'; }
}

export async function createLease({ docker: binary, endpoint, name, token, ownerPid }, directory = defaultDirectory) {
  const record = { version: 1, docker: binary, endpoint, daemonId: 'pending', name, token, ownerPid };
  if (!validRecord(record)) throw new Error('Invalid recovery lease');
  const dir = await privateDirectory(directory, true);
  try { record.daemonId = await daemonId(record); } catch { throw new Error('Unable to identify Docker daemon'); }
  const path = join(dir, `${token}.json`);
  const handle = await open(path, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | noFollow, 0o600);
  try {
    await handle.writeFile(JSON.stringify(record));
    await handle.sync();
  } finally { await handle.close(); }
  await syncDirectory(dir);
  return { path, daemonId: record.daemonId };
}

export async function retireLease(path) {
  if (typeof path !== 'string' || !isAbsolute(path)) throw new Error('Invalid recovery lease path');
  const dir = await privateDirectory(dirname(path));
  await readRecord(path);
  await unlink(path);
  await syncDirectory(dir);
}

export async function sweepLeases(directory = defaultDirectory) {
  const counts = { scanned: 0, active: 0, removed: 0, deferred: 0, invalid: 0 };
  let dir;
  try { dir = await privateDirectory(directory); } catch (error) {
    if (error.code === 'ENOENT') return counts;
    throw error;
  }
  for (const entry of await readdir(dir)) {
    if (!/^[0-9a-f]{32}\.json$/.test(entry)) continue;
    counts.scanned++;
    let record;
    try { record = await readRecord(join(dir, entry)); } catch { counts.invalid++; continue; }
    if (!ownerIsDead(record.ownerPid)) { counts.active++; continue; }
    try {
      if (await daemonId(record) !== record.daemonId) { counts.deferred++; continue; }
      const inspected = JSON.parse(await docker(record, 'inspect', record.name));
      const item = Array.isArray(inspected) && inspected.length === 1 ? inspected[0] : null;
      if (!item || item.Name !== `/${record.name}` || item.Config?.Labels?.[label] !== record.token ||
          typeof item.Id !== 'string' || !idPattern.test(item.Id)) { counts.deferred++; continue; }
      if (!ownerIsDead(record.ownerPid) || await daemonId(record) !== record.daemonId) { counts.deferred++; continue; }
      await docker(record, 'rm', '-f', item.Id);
      counts.removed++;
      // A successful removal resolves the single create request for this lease.
      // If retirement fails, leave any remaining record for a later sweep.
      try { await retireLease(join(dir, entry)); } catch {}
    } catch { counts.deferred++; }
  }
  return counts;
}
