import { spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { constants } from 'node:fs';
import { lstat, mkdir, open, readFile, readdir, realpath, link, unlink, rmdir } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const LABEL = 'org.unite4ai.sandbox-recovery';
const sourceDir = dirname(fileURLToPath(import.meta.url));
const digest = (value) => createHash('sha256').update(value).digest('hex');
const xml = (value) => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&apos;');

function configuration(options) {
  const home = resolve(options.home ?? homedir());
  const uid = options.uid ?? process.getuid?.();
  if ((options.platform ?? process.platform) !== 'darwin' || !Number.isSafeInteger(uid) || uid <= 0) {
    throw new Error('Sandbox recovery service requires a non-root macOS user');
  }
  const runtime = options.runtime ?? process.execPath;
  if (!isAbsolute(runtime)) throw new Error('Runtime path must be absolute');
  const library = join(home, 'Library');
  const appDir = join(library, 'Application Support', LABEL);
  const agents = join(library, 'LaunchAgents');
  const plistPath = join(agents, `${LABEL}.plist`);
  return { home, uid, runtime, library, appDir, agents, plistPath, reaperPath: join(appDir, 'sandbox-reaper.mjs'), domain: `gui/${uid}`, run: options.run ?? ((cmd, args) => spawnSync(cmd, args, { encoding: 'utf8' })) };
}

function plist(c) {
  return `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n<plist version="1.0"><dict>\n<key>Label</key><string>${LABEL}</string>\n<key>ProgramArguments</key><array><string>${xml(c.runtime)}</string><string>${xml(c.reaperPath)}</string></array>\n<key>EnvironmentVariables</key><dict><key>HOME</key><string>${xml(c.home)}</string></dict>\n<key>RunAtLoad</key><true/>\n<key>StartInterval</key><integer>60</integer>\n</dict></plist>\n`;
}

async function directory(path, create = false) {
  if (create) {
    try { await mkdir(path, { mode: 0o700 }); } catch (error) { if (error.code !== 'EEXIST') throw error; }
  }
  const stat = await lstat(path);
  if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error(`Unsafe directory: ${path}`);
}

async function parents(c, create) {
  // Reject symlinks even in ancestors, rather than writing through an alias.
  const parts = c.home.split('/').filter(Boolean);
  let current = '/';
  for (const part of parts) { current = join(current, part); await directory(current); }
  if (await realpath(c.home) !== c.home) throw new Error('Unsafe home directory');
  await directory(c.library, create);
  await directory(join(c.library, 'Application Support'), create);
  await directory(c.agents, create);
}

async function writeNew(path, data) {
  const tmp = join(dirname(path), `.u4ai-${randomBytes(16).toString('hex')}.tmp`);
  let file;
  let created = false;
  try {
    file = await open(tmp, constants.O_CREAT | constants.O_EXCL | constants.O_WRONLY | constants.O_NOFOLLOW, 0o600);
    created = true;
    await file.writeFile(data);
    await file.sync();
    await file.close();
    file = undefined;
    // Hard-link publication is atomic and refuses to replace any existing path.
    await link(tmp, path);
  } finally {
    if (file) await file.close();
    if (created) {
      try { await unlink(tmp); } catch (error) { if (error.code !== 'ENOENT') throw error; }
    }
  }
}
function command(c, args) {
  const result = c.run('/bin/launchctl', args);
  if (result.error) throw result.error;
  return result;
}
function requireSuccess(result, operation) {
  if (result.status !== 0) throw new Error(`launchctl ${operation} failed: ${result.stderr || result.status}`);
}
function job(c) {
  requireSuccess(command(c, ['print', c.domain]), 'print domain');
  const result = command(c, ['print', `${c.domain}/${LABEL}`]);
  if (result.status === 0) return result.stdout || '';
  if (Number.isInteger(result.status) && result.status !== 0 && /could not find service/i.test(result.stderr || '')) return null;
  throw new Error(`launchctl print job failed: ${result.stderr || result.status}`);
}
function isExpectedJob(output, c) {
  return output.split('\n').some((line) => line.trim() === `path = ${c.plistPath}`);
}
async function readRegular(path) {
  const handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    if (!(await handle.stat()).isFile()) throw new Error(`Not a regular file: ${path}`);
    return await handle.readFile();
  } finally { await handle.close(); }
}

/** Install a private per-user LaunchAgent. Existing installations are never overwritten. */
export async function installRecoveryService(options = {}) {
  const c = configuration(options);
  await parents(c, true);
  if (job(c) !== null) throw new Error('Recovery service label already loaded');
  // Exclusive directory creation establishes ownership; never adopt an existing directory.
  await mkdir(c.appDir, { mode: 0o700 });
  const written = [];
  let bootstrapAttempted = false;
  try {
    const reaper = await readRegular(join(sourceDir, 'sandbox-reaper.mjs'));
    const recovery = await readRegular(join(sourceDir, 'sandbox-recovery.mjs'));
    const manifest = JSON.stringify({ version: 1, runtime: c.runtime, reaper: digest(reaper), recovery: digest(recovery) }) + '\n';
    for (const [path, data] of [[c.reaperPath, reaper], [join(c.appDir, 'sandbox-recovery.mjs'), recovery], [join(c.appDir, 'manifest.json'), manifest], [c.plistPath, plist(c)]]) {
      await writeNew(path, data);
      written.push(path);
    }
    // The command can fail after launchd has accepted the job. Retain the
    // verified installation in that case so uninstall can inspect it safely.
    bootstrapAttempted = true;
    requireSuccess(command(c, ['bootstrap', c.domain, c.plistPath]), 'bootstrap');
    return { label: LABEL, plistPath: c.plistPath, reaperPath: c.reaperPath, appDir: c.appDir };
  } catch (error) {
    if (!bootstrapAttempted) {
      for (const path of written.reverse()) await unlink(path);
      await rmdir(c.appDir);
    }
    throw error;
  }
}

/** Uninstall only an unchanged installation and its matching loaded job. */
export async function uninstallRecoveryService(options = {}) {
  const c = configuration(options);
  await parents(c, false);
  await directory(c.appDir);
  const stat = await lstat(c.appDir);
  if ((stat.mode & 0o077) !== 0 || (process.getuid && stat.uid !== process.getuid())) throw new Error('Unsafe recovery application directory');
  const names = (await readdir(c.appDir)).sort();
  if (names.join('\n') !== ['manifest.json', 'sandbox-reaper.mjs', 'sandbox-recovery.mjs'].join('\n')) throw new Error('Unexpected recovery application files');
  const manifest = JSON.parse(await readRegular(join(c.appDir, 'manifest.json')));
  if (manifest.version !== 1 || typeof manifest.runtime !== 'string' || !isAbsolute(manifest.runtime) || !/^[a-f0-9]{64}$/.test(manifest.reaper) || !/^[a-f0-9]{64}$/.test(manifest.recovery)) throw new Error('Invalid recovery manifest');
  c.runtime = manifest.runtime;
  if (digest(await readRegular(c.reaperPath)) !== manifest.reaper || digest(await readRegular(join(c.appDir, 'sandbox-recovery.mjs'))) !== manifest.recovery || (await readRegular(c.plistPath)).toString() !== plist(c)) throw new Error('Recovery installation was modified');
  const output = job(c);
  if (output !== null) {
    if (!isExpectedJob(output, c)) throw new Error('Loaded recovery job does not match installation');
    requireSuccess(command(c, ['bootout', c.domain, c.plistPath]), 'bootout');
  }
  await unlink(c.plistPath);
  await unlink(c.reaperPath);
  await unlink(join(c.appDir, 'sandbox-recovery.mjs'));
  await unlink(join(c.appDir, 'manifest.json'));
  await rmdir(c.appDir);
}
