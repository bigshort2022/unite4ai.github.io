import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

const cli = fileURLToPath(new URL('../market-sim.mjs', import.meta.url));
function run(args, status = 0) {
  const r = spawnSync('node', [cli, ...args], { encoding: 'utf8', timeout: 120_000 });
  assert.equal(r.status, status, `${r.error ?? ''} ${r.stderr} ${r.stdout}`);
  // A follower shares stderr, so its own error may come first.
  return JSON.parse((status ? r.stderr : r.stdout).trim().split('\n').at(-1));
}
function folder(t) {
  const dir = mkdtempSync(join(tmpdir(), 'market-lab-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test('one-hour and monthly delivery survive lost responses; sealed replay is portable', { timeout: 120_000 }, t => {
  const path = join(folder(t), 'lab.jsonl');
  const r = run(['run', '--journal', path]);
  assert.equal(r.delivered, 2);
  assert.equal(r.refundedPayments, 3);
  assert.equal(r.received, r.refunded + r.earned);
  assert.equal(r.allocations, 3);
  assert.equal(r.cleaned, 3);
  assert.equal(r.unresolved, 0);
  assert.equal(r.missedDeadlines, 1);
  assert.deepEqual(r.recoveries, ['acknowledgment', 'provider-acceptance', 'refund-broadcast']);
  assert.equal(r.net, 3600000 - 4000000 - 50000);
  assert.equal(run(['replay', path]).root, r.root);
  run(['run', '--journal', path], 1);
  assert.equal(run([]).root, r.root);
});

test('stress sustains both products and settles every booked amount once', { timeout: 120_000 }, () => {
  const r = run(['stress']);
  assert.equal(r.quotes, 36000);
  assert.deepEqual(r.peakActive, { gpu: 10, storage: 10 });
  assert.equal(r.available, 36000);
  assert.equal(r.earned, 36000000);
  assert.equal(r.net, 5800000);
  assert.equal(r.outstanding, 0);
  assert.equal(r.delivered, 20);
  assert.equal(r.cleaned, 20);
  assert.equal(r.missedDeadlines, 0);
});

test('zero capital, unknown fields and attempts to enable live settlement fail closed', { timeout: 120_000 }, t => {
  const path = join(folder(t), 'zero.json');
  const inputs = JSON.parse(readFileSync(new URL('lab.json', import.meta.url)));
  inputs.cash.base = inputs.cash.solana = inputs.providers.gpu.credit = inputs.providers.storage.credit = 0;
  writeFileSync(path, JSON.stringify(inputs));
  const r = run(['run', '--inputs', path]);
  assert.equal(r.halted, true);
  assert.equal(r.received, 0);
  assert.equal(r.spent, 0);
  assert.equal(r.purchases, 0);
  assert.ok(r.rejected.halted > 0);
  writeFileSync(path, JSON.stringify({ ...inputs, key: 'not-a-key' }));
  run(['run', '--inputs', path], 1);
  run(['run', '--live'], 2);
});

function killed(args) {
  const r = spawnSync('node', [cli, ...args], { encoding: 'utf8', timeout: 120_000 });
  assert.equal(r.signal, 'SIGKILL', r.stderr);
  assert.equal(r.stdout, '');
}
const outcome = ({ root, events, journalBytes, generation, recoveries, local, ...rest }) => rest;
const outside = path => readFileSync(`${path}.outside`, 'utf8').trimEnd().split('\n').sort();

test('a killed run resumes to the same outcome at every stop, without repeating external effects',
  { timeout: 120_000 }, t => {
    const dir = folder(t);
    const whole = join(dir, 'whole.jsonl');
    const expected = run(['run', '--journal', whole]);
    assert.equal(new Set(outside(whole)).size, outside(whole).length);
    for (const stop of ['acknowledgment', 'provider-acceptance', 'refund-broadcast']) {
      const source = join(dir, `${stop}.jsonl`);
      const next = join(dir, `${stop}-2.jsonl`);
      killed(['run', '--journal', source, '--stop-after', stop]);
      run(['replay', source], 1);
      const r = run(['resume', source, '--journal', next]);
      assert.deepEqual(outcome(r), outcome(expected), stop);
      assert.deepEqual(outside(source), outside(whole), stop);
      assert.equal(r.generation, 2);
      assert.ok(r.recoveries.includes('crash'));
      assert.equal(run(['replay', next]).root, r.root);
      run(['resume', source, '--journal', `${next}x`], 1);
    }
  });

test('a resumed run can crash again and still finish once', { timeout: 120_000 }, t => {
  const dir = folder(t);
  const path = n => join(dir, `${n}.jsonl`);
  const expected = run(['stress']);
  killed(['stress', '--journal', path(1), '--stop-after', 'acknowledgment']);
  killed(['resume', path(1), '--journal', path(2), '--stop-after', 'provider-acceptance']);
  // Without the original record of effects, resuming would repeat them.
  run(['resume', path(2), '--journal', path(3)], 1);
  const r = run(['resume', path(2), '--journal', path(3), '--outside', `${path(1)}.outside`]);
  assert.deepEqual(outcome(r), outcome(expected));
  assert.equal(r.generation, 3);
});

test('resume needs the recorded position; unreachable or unjournaled stops are refused', { timeout: 120_000 }, t => {
  const dir = folder(t);
  const path = join(dir, 'a.jsonl');
  killed(['run', '--journal', path, '--stop-after', 'acknowledgment']);
  rmSync(`${path}.ack`);
  run(['resume', path, '--journal', join(dir, 'b.jsonl')], 1);
  run(['run', '--stop-after', 'acknowledgment'], 2);
  run(['run', '--journal', join(dir, 'c.jsonl'), '--stop-after', 'nowhere'], 2);
  run(['stress', '--journal', join(dir, 'd.jsonl'), '--stop-after', 'refund-broadcast'], 1);
});

test('capacity matches the published storage figures under both loss rules', { timeout: 120_000 }, () => {
  const r = run(['capacity', '--capital', '1000']);
  assert.deepEqual(r.storage.holdFullCost, { first30Days: 19, later30Days: 19, contribution: 3_610_000 });
  assert.deepEqual(r.storage.releaseAsDelivered, { first30Days: 49, later30Days: 37, contribution: 7_030_000 });
  assert.deepEqual(r.gpu.holdFullCost, r.gpu.releaseAsDelivered);
  assert.equal(run(['capacity', '--capital', '20']).gpu.holdFullCost.first30Days, 0);
  run(['capacity'], 2);
  run(['capacity', '--capital', '1.5'], 2);
  run(['capacity', '--capital', '2001'], 2);
});

test('real-time load records about one event a second and resumes to the accelerated outcome',
  { timeout: 120_000 }, async t => {
    const path = join(folder(t), 'live.jsonl');
    const child = spawn('node', [cli, 'stress', '--realtime', '--journal', path], { stdio: 'ignore' });
    t.after(() => child.kill('SIGKILL'));
    const seconds = () => {
      try {
        return readFileSync(path, 'utf8').split('"type":"load"').length - 1;
      } catch {
        return 0;
      }
    };
    while (seconds() < 1) await new Promise(r => setTimeout(r, 20));
    const start = performance.now();
    while (seconds() < 4) await new Promise(r => setTimeout(r, 20));
    assert.ok(performance.now() - start > 2000, 'three more events took under two seconds');
    child.kill('SIGKILL');
    await once(child, 'exit');
    const r = run(['resume', path, '--journal', `${path}.next`]);
    assert.deepEqual(outcome(r), outcome(run(['stress'])));
    assert.ok(r.events > 3600);
    run(['run', '--realtime'], 2);
  });

const quoted = text => `'${text}'`; // Temporary paths here never contain quotes.
const follow = path => `${quoted(process.execPath.includes('bun') ? 'node' : process.execPath)} ${quoted(cli)} follow ${quoted(path)}`;
// Confirms a fixed number of lines, then exits or goes silent.
const failing = (lines, then) => `node -e ${quoted(`
  const { createHash } = require("crypto"); let n = 0;
  console.log("ready");
  require("readline").createInterface({ input: process.stdin }).on("line", line => {
    if (n++ < ${lines}) console.log("ok " + createHash("sha256").update(line).digest("hex"));
    else if ("${then}" === "exit") process.exit(0);
  });`)}`;

test('every acknowledged event survives losing the writer and its files', { timeout: 120_000 }, t => {
  const dir = folder(t);
  const expected = run(['run']);
  for (const stop of ['acknowledgment', 'provider-acceptance', 'refund-broadcast']) {
    const [a, b] = [join(dir, `${stop}-a`), join(dir, `${stop}-b`)];
    killed(['run', '--journal', a, '--follower', follow(b), '--stop-after', stop]);
    assert.equal(readFileSync(`${b}.ack`, 'utf8'), readFileSync(`${a}.ack`, 'utf8'));
    rmSync(a);
    const r = run(['resume', b, '--journal', `${b}2`, '--outside', `${a}.outside`]);
    assert.deepEqual(outcome(r), outcome(expected), stop);
  }
});

test('the old writer stops when its follower copy is taken over', { timeout: 120_000 }, async t => {
  const dir = folder(t);
  const [a, b] = [join(dir, 'a'), join(dir, 'b')];
  const child = spawn('node', [cli, 'stress', '--realtime', '--journal', a, '--follower', follow(b)]);
  t.after(() => child.kill('SIGKILL'));
  let errors = '';
  child.stderr.on('data', chunk => { errors += chunk; });
  const loaded = () => {
    try {
      return readFileSync(b, 'utf8').includes('"type":"load"');
    } catch {
      return false;
    }
  };
  const exit = once(child, 'exit');
  while (!loaded()) await new Promise(r => setTimeout(r, 20));
  const r = run(['resume', b, '--journal', `${b}2`, '--outside', `${a}.outside`]);
  assert.equal((await exit)[0], 1);
  assert.match(errors, /fenced/i);
  assert.deepEqual(outcome(r), outcome(run(['stress'])));
});

test('a lost or silent follower stops new orders while accepted ones finish', { timeout: 120_000 }, () => {
  for (const then of ['exit', 'hang']) {
    // Line 1 opens the run and lines 2 to 4 are orders; the fourth order is never confirmed.
    const r = run(['stress', '--follower', failing(4, then)]);
    assert.equal(r.replicaLost, true);
    assert.equal(r.delivered, 3);
    assert.equal(r.purchases, 4);
    assert.equal(r.rejected.replica, 16);
    assert.equal(r.available, 0);
    assert.equal(r.outstanding + r.unresolved, 0);
  }
});

test('losing the follower at any stage of the failure scenario still settles every payment', { timeout: 120_000 }, () => {
  for (const lines of [1, 5, 6, 8, 15, 20, 24, 30, 45]) {
    const r = run(['run', '--follower', failing(lines, 'exit')]);
    assert.equal(r.replicaLost, true, `after ${lines}`);
    assert.equal(r.outstanding + r.unresolved, 0, `after ${lines}`);
    assert.equal(r.cleaned, r.allocations, `after ${lines}`);
  }
});

test('a degraded run can resume with a new follower', { timeout: 120_000 }, t => {
  const dir = folder(t);
  const a = join(dir, 'a');
  killed(['stress', '--journal', a, '--follower', failing(4, 'exit'), '--stop-after', 'acknowledgment']);
  const r = run(['resume', a, '--journal', `${a}2`, '--follower', follow(`${a}3`)]);
  assert.equal(r.replicaLost, false);
  assert.ok(r.available > 0);
  assert.equal(run(['replay', `${a}3`]).root, r.root);
});

test('a run does not start without a working follower', { timeout: 120_000 }, t => {
  const path = join(folder(t), 'a');
  assert.match(run(['run', '--journal', path, '--follower', 'exit 3'], 1).error, /follower/i);
  assert.throws(() => readFileSync(path), { code: 'ENOENT' });
  writeFileSync(path, 'existing');
  run(['run', '--follower', follow(path)], 1);
});
