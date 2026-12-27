import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import { mkdtempSync, rmSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { apply, report } from './engine.mjs';
import { replayJournal, resumeJournal } from './journal.mjs';

const cli = fileURLToPath(new URL('../market-sim.mjs', import.meta.url));
function run(args, status = 0, timeout = 120_000) {
  const r = spawnSync('node', [cli, ...args], { encoding: 'utf8', timeout });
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

// Opt in to the storage benchmark with U4AI_DURABLE_STRESS=1. The normal gate
// checks pacing, recovery, fencing and the same full hour of accounting separately.
const durableStress = process.env.U4AI_DURABLE_STRESS === '1';
const liveOptions = { timeout: durableStress ? 600_000 : 120_000 };

async function liveWriter(args, source, check) {
  const child = spawn('node', [cli, ...args, '--realtime'], { stdio: ['ignore', 'ignore', 'pipe'] });
  let errors = '';
  child.stderr.on('data', chunk => { errors += chunk; });
  // Register before polling: a failed startup must not leave us waiting for a load.
  let spawnError;
  const closed = once(child, 'close').catch(error => { spawnError = error; });
  const waitForLoad = async count => {
    const deadline = performance.now() + 30_000;
    let checked = 0;
    while (performance.now() < deadline) {
      if (spawnError) throw spawnError;
      if (child.exitCode !== null || child.signalCode !== null) {
        throw new Error(`Writer exited before load ${count}: ${errors}`);
      }
      try {
        const ack = JSON.parse(readFileSync(`${source}.ack`, 'utf8'));
        if (ack.events > checked) {
          // Count only complete lines covered by the acknowledgment.
          const text = readFileSync(source, 'utf8');
          let loads = 0;
          for (const line of text.slice(0, text.lastIndexOf('\n')).split('\n')) {
            if (!line.includes('"type":"load"')) continue;
            if (++loads === count && JSON.parse(line).n <= ack.events) return;
          }
          checked = ack.events;
        }
      } catch (error) {
        if (error.code !== 'ENOENT') throw error;
      }
      await delay(20);
    }
    throw new Error(`Timed out waiting for load ${count}: ${errors}`);
  };
  try {
    await check(waitForLoad, child, closed);
    return errors;
  } finally {
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
    await closed;
  }
}

// A full CLI resume persists another ~3,600 events. In the fast path, verify
// a real takeover and two additional durable seconds, then finish in memory.
async function resumeLoad(source, outsidePath) {
  const next = `${source}.next`;
  const args = ['resume', source, '--journal', next, '--outside', outsidePath];
  if (durableStress) {
    const r = run(args, 0, 450_000);
    assert.ok(r.events > 3600);
    return outcome(r);
  }
  const before = readFileSync(source, 'utf8').split('"type":"load"').length - 1;
  await liveWriter(args, next, waitForLoad => waitForLoad(before + 2));
  const ack = JSON.parse(readFileSync(`${next}.ack`, 'utf8'));
  const sealed = `${next}.sealed`;
  const writer = resumeJournal(next, sealed, apply, ack);
  try {
    writer.finish();
  } finally {
    writer.close();
  }
  const { state, generation } = replayJournal(sealed, apply);
  assert.equal(generation, 3);
  const loads = writer.events.filter(event => event.type === 'load');
  assert.ok(loads.length >= before + 2);
  assert.ok(loads.every(event => event.seconds === 1));
  assert.equal(state.quotes, loads.length * 10);
  assert.ok(state.recoveries.includes('crash'));
  for (let i = loads.length; i < 3600; i++) apply(state, { type: 'load', seconds: 1 });
  for (let day = 0; day < 37; day++) apply(state, { type: 'day' });
  return outcome(report(state));
}

test('real-time load records about one event a second and resumes to the accelerated outcome',
  liveOptions, async t => {
    const path = join(folder(t), 'live.jsonl');
    await liveWriter(['stress', '--journal', path], path, async waitForLoad => {
      await waitForLoad(1);
      const start = performance.now();
      await waitForLoad(4);
      assert.ok(performance.now() - start > 2000, 'three more events took under two seconds');
    });
    assert.deepEqual(await resumeLoad(path, `${path}.outside`), outcome(run(['stress'])));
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

test('the old writer stops when its follower copy is taken over', liveOptions, async t => {
  const dir = folder(t);
  const [a, b] = [join(dir, 'a'), join(dir, 'b')];
  let resumed;
  const errors = await liveWriter(['stress', '--journal', a, '--follower', follow(b)], b, async (waitForLoad, child, closed) => {
    await waitForLoad(1);
    resumed = await resumeLoad(b, `${a}.outside`);
    const timer = setTimeout(() => child.kill('SIGKILL'), 15_000);
    try {
      assert.equal((await closed)[0], 1);
    } finally {
      clearTimeout(timer);
    }
  });
  assert.match(errors, /fenced/i);
  assert.deepEqual(resumed, outcome(run(['stress'])));
});

test('an early follower loss explains why provider acceptance was unreachable', { timeout: 120_000 }, t => {
  const path = join(folder(t), 'lost.jsonl');
  const result = run(['run', '--journal', path, '--follower', failing(1, 'exit'), '--stop-after', 'provider-acceptance'], 1);
  assert.match(result.error, /without reaching provider-acceptance/);
  assert.equal(result.replicaLoss.reason, 'disconnected');
  assert.equal(result.replicaLoss.line, 2);
  assert.equal(readFileSync(`${path}.outside`, 'utf8'), '');
});

test('a lost or silent follower stops new orders while accepted ones finish', { timeout: 120_000 }, () => {
  for (const then of ['exit', 'hang']) {
    // Line 1 opens the run and lines 2 to 4 are orders; the fourth order is never confirmed.
    const r = run(['stress', '--follower', failing(4, then)]);
    assert.equal(r.replicaLost, true);
    assert.equal(r.local.replicaLoss.reason, then === 'exit' ? 'disconnected' : 'timeout');
    assert.equal(r.local.replicaLoss.line, 5);
    assert.ok(r.local.replicaLoss.waitMs >= 0);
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
