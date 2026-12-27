import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, mkdir, readFile, realpath, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { installRecoveryService, uninstallRecoveryService } from '../src/eval/sandbox-service.mjs';

async function fixture(t) {
  const home = await mkdtemp(join(await realpath(tmpdir()), 'u4ai-service-'));
  t.after(() => rm(home, { recursive: true, force: true }));
  const calls = [];
  let loaded = false;
  let loadedPath = '';
  const run = (_command, args) => {
    calls.push(args);
    if (args[0] === 'print' && args[1] === 'gui/501') return { status: 0, stdout: 'domain', stderr: '' };
    if (args[0] === 'print') return loaded
      ? { status: 0, stdout: `path = ${loadedPath}\n`, stderr: '' }
      : { status: 113, stdout: '', stderr: 'Could not find service' };
    if (args[0] === 'bootstrap') { loaded = true; loadedPath = args[2]; return { status: 0, stdout: '', stderr: '' }; }
    if (args[0] === 'bootout') { loaded = false; return { status: 0, stdout: '', stderr: '' }; }
    throw new Error('unexpected launchctl invocation');
  };
  return { home, calls, options: { home, uid: 501, platform: 'darwin', run }, setLoadedPath: (path) => { loaded = true; loadedPath = path; } };
}

test('installs stable private files and a periodic user LaunchAgent, then removes only its own installation', async (t) => {
  const f = await fixture(t);
  const result = await installRecoveryService(f.options);
  const plist = await readFile(result.plistPath, 'utf8');
  assert.match(plist, /<key>RunAtLoad<\/key>\s*<true\/>/);
  assert.match(plist, /<key>StartInterval<\/key>\s*<integer>60<\/integer>/);
  assert.ok(plist.includes(result.reaperPath));
  assert.match(await readFile(result.reaperPath, 'utf8'), /sweepLeases/);
  assert.deepEqual(f.calls.at(-1), ['bootstrap', 'gui/501', result.plistPath]);
  await uninstallRecoveryService(f.options);
  assert.deepEqual(f.calls.at(-1), ['bootout', 'gui/501', result.plistPath]);
  await assert.rejects(readFile(result.plistPath), { code: 'ENOENT' });
  await assert.rejects(readFile(result.reaperPath), { code: 'ENOENT' });
});

test('does not overwrite an existing plist or a loaded job', async (t) => {
  const f = await fixture(t);
  const agents = join(f.home, 'Library', 'LaunchAgents');
  await mkdir(agents, { recursive: true });
  const plist = join(agents, 'org.unite4ai.sandbox-recovery.plist');
  await writeFile(plist, 'unrelated');
  await assert.rejects(installRecoveryService(f.options));
  assert.equal(await readFile(plist, 'utf8'), 'unrelated');
  await rm(plist);
  f.setLoadedPath('/somebody/else.plist');
  await assert.rejects(installRecoveryService(f.options));
  assert.equal(f.calls.some((args) => args[0] === 'bootstrap'), false);
});

test('rejects symlinked installation paths without writing through them', async (t) => {
  const f = await fixture(t);
  const elsewhere = await mkdtemp(join(tmpdir(), 'u4ai-other-'));
  t.after(() => rm(elsewhere, { recursive: true, force: true }));
  await symlink(elsewhere, join(f.home, 'Library'));
  await assert.rejects(installRecoveryService(f.options));
  await assert.rejects(readFile(join(elsewhere, 'LaunchAgents', 'org.unite4ai.sandbox-recovery.plist')), { code: 'ENOENT' });
});

test('uninstall refuses changed files and a job loaded from a different plist', async (t) => {
  const f = await fixture(t);
  const result = await installRecoveryService(f.options);
  f.setLoadedPath('/somebody/else.plist');
  await assert.rejects(uninstallRecoveryService(f.options));
  assert.equal(f.calls.some((args) => args[0] === 'bootout'), false);
  f.setLoadedPath(result.plistPath);
  await writeFile(result.reaperPath, 'unrelated');
  await assert.rejects(uninstallRecoveryService(f.options));
  assert.equal(await readFile(result.reaperPath, 'utf8'), 'unrelated');
  assert.equal(f.calls.some((args) => args[0] === 'bootout'), false);
});

test('rejects unsupported platforms and root users', async (t) => {
  const f = await fixture(t);
  await assert.rejects(installRecoveryService({ ...f.options, platform: 'win32' }));
  await assert.rejects(installRecoveryService({ ...f.options, uid: 0 }));
  assert.equal(f.calls.length, 0);
});

async function linuxFixture(t) {
  const home = await mkdtemp(join(await realpath(tmpdir()), 'u4ai-linux-service-'));
  t.after(() => rm(home, { recursive: true, force: true }));
  const calls = [];
  const paths = new Map();
  const run = (command, args) => {
    assert.equal(command, 'systemctl');
    calls.push(args);
    if (args[1] === 'show') {
      const path = paths.get(args[2]);
      return { status: 0, stdout: path ? `LoadState=loaded\nFragmentPath=${path}\n` : 'LoadState=not-found\nFragmentPath=\n', stderr: '' };
    }
    return { status: 0, stdout: '', stderr: '' };
  };
  return { home, calls, paths, options: { home, uid: 501, platform: 'linux', runtime: '/usr/bin/node', run } };
}

test('installs and removes a bounded Linux user timer and its private one-shot service', async (t) => {
  const f = await linuxFixture(t);
  const result = await installRecoveryService(f.options);
  const service = await readFile(result.servicePath, 'utf8');
  const timer = await readFile(result.timerPath, 'utf8');
  assert.match(service, /Type=oneshot/);
  assert.match(service, /TimeoutStartSec=5min/);
  assert.ok(service.includes('"/usr/bin/node"'));
  assert.ok(service.includes(result.reaperPath));
  assert.match(timer, /OnBootSec=1s/);
  assert.match(timer, /OnUnitActiveSec=5min/);
  assert.deepEqual(f.calls.at(-1), ['--user', 'enable', '--now', 'org.unite4ai.sandbox-recovery.timer']);
  f.paths.set('org.unite4ai.sandbox-recovery.service', result.servicePath);
  f.paths.set('org.unite4ai.sandbox-recovery.timer', result.timerPath);
  await uninstallRecoveryService(f.options);
  assert.ok(f.calls.some((args) => args.join(' ') === '--user disable --now org.unite4ai.sandbox-recovery.timer'));
  await assert.rejects(readFile(result.timerPath), { code: 'ENOENT' });
  await assert.rejects(readFile(result.servicePath), { code: 'ENOENT' });
  await assert.rejects(readFile(result.reaperPath), { code: 'ENOENT' });
});

test('Linux install refuses existing units, loaded jobs, and symlinked directories', async (t) => {
  const f = await linuxFixture(t);
  const units = join(f.home, '.config', 'systemd', 'user');
  await mkdir(units, { recursive: true });
  const timer = join(units, 'org.unite4ai.sandbox-recovery.timer');
  await writeFile(timer, 'unrelated');
  await assert.rejects(installRecoveryService(f.options));
  assert.equal(await readFile(timer, 'utf8'), 'unrelated');
  await rm(timer);
  f.paths.set('org.unite4ai.sandbox-recovery.service', '/elsewhere/foreign.service');
  await assert.rejects(installRecoveryService(f.options));
  f.paths.clear();
  await rm(join(f.home, '.config'), { recursive: true });
  await symlink('/tmp', join(f.home, '.config'));
  await assert.rejects(installRecoveryService(f.options));
});

test('Linux uninstall refuses modified files and foreign loaded units without disabling them', async (t) => {
  const f = await linuxFixture(t);
  const result = await installRecoveryService(f.options);
  f.paths.set('org.unite4ai.sandbox-recovery.timer', '/elsewhere/foreign.timer');
  await assert.rejects(uninstallRecoveryService(f.options));
  assert.equal(f.calls.some((args) => args[1] === 'disable'), false);
  f.paths.set('org.unite4ai.sandbox-recovery.timer', result.timerPath);
  await writeFile(result.servicePath, 'unrelated');
  await assert.rejects(uninstallRecoveryService(f.options));
  assert.equal(await readFile(result.servicePath, 'utf8'), 'unrelated');
  assert.equal(f.calls.some((args) => args[1] === 'disable'), false);
});

test('Linux units escape systemd expansion and reject relative runtimes', async (t) => {
  const f = await linuxFixture(t);
  await assert.rejects(installRecoveryService({ ...f.options, runtime: 'node' }), /absolute/);
  const result = await installRecoveryService({ ...f.options, runtime: '/opt/$runtime/node%test' });
  const service = await readFile(result.servicePath, 'utf8');
  assert.ok(service.includes('"/opt/$$runtime/node%%test"'));
  await uninstallRecoveryService(f.options);
});

test('reaper invokes the sweep exactly once and forwards an explicit state directory', async (t) => {
  const f = await fixture(t);
  const source = await readFile(new URL('../src/eval/sandbox-reaper.mjs', import.meta.url));
  await writeFile(join(f.home, 'sandbox-reaper.mjs'), source);
  await writeFile(join(f.home, 'sandbox-recovery.mjs'), "import { appendFile } from 'node:fs/promises'; export async function sweepLeases(dir) { await appendFile(process.env.RESULT, dir + '\\n'); }\n");
  const resultPath = join(f.home, 'result');
  const result = spawnSync(process.execPath, [join(f.home, 'sandbox-reaper.mjs'), '/isolated/state'], { env: { ...process.env, RESULT: resultPath }, encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(await readFile(resultPath, 'utf8'), '/isolated/state\n');
});
