#!/usr/bin/env node
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { isDeepStrictEqual, parseArgs } from 'node:util';
import { capacity } from './market-sim/capacity.mjs';
import { apply, report } from './market-sim/engine.mjs';
import { followJournal, openJournal, replayJournal, resumeJournal } from './market-sim/journal.mjs';
import { openOutside } from './market-sim/outside.mjs';
import { connectReplica } from './market-sim/replica.mjs';

const stops = ['acknowledgment', 'provider-acceptance', 'refund-broadcast'];

const help = `Offline simulation only. Synthetic balances in micro-USDC, no keys. It opens no network
connection itself; a --follower command you supply may.
  node scripts/benchmarks/market-sim.mjs [run|stress] [--inputs FILE] [--journal NEW_FILE [--stop-after POINT]]
  node scripts/benchmarks/market-sim.mjs stress --realtime [--inputs FILE] [--journal NEW_FILE]
  node scripts/benchmarks/market-sim.mjs resume FILE --journal NEW_FILE [--outside FILE] [--stop-after POINT] [--realtime]
  node scripts/benchmarks/market-sim.mjs follow NEW_FILE
  node scripts/benchmarks/market-sim.mjs replay FILE
  node scripts/benchmarks/market-sim.mjs capacity --capital 1..2000 [--inputs FILE]
run (default): delivery, late/extra payments, reversal and timeout with recovery.
stress: ten GPU leases, ten buckets and 36,000 quote probes over a virtual hour.
capacity: most sales the limits allow in 30 days at that whole-USDC capital, under both
  loss-budget rules.
Inputs default to market-sim/lab.json. Without --journal the private journal is temporary.
--realtime spends a real hour on the stress load, one journaled event per second, and reports
  the slowest event and the furthest it fell behind. Resume runs at full speed without it.
--follower COMMAND (run, stress, resume) acknowledges an event only after a second machine has
  stored it too. COMMAND is run by sh and must start "follow" there, for example:
  --follower 'ssh -T HOST node market-sim.mjs follow copy.jsonl'
  If it stops answering for two seconds, new orders stop and accepted ones finish.
--stop-after kills the process at ${stops.join(', ')}.
A journal keeps FILE.ack (last acknowledged position) and FILE.outside (supplier and chain
effects) beside it. Resume reads both. A follower keeps its own journal and FILE.ack. Resuming from
that copy stops the old writer; in any other case, confirm that it has stopped first.`;

/**
 * Drive one scenario. A resumed run repeats the same script: events already in the journal
 * are checked and skipped, and the first new one is written after them.
 */
function simulate({ journal, outside, acknowledge, first, stopAfter, realtime, timing }) {
  const stress = first.mode === 'stress';
  let s = null;
  const recorded = journal.events ?? [];
  let next = 0;
  let live = recorded.length === 0;
  const write = event => {
    const start = performance.now();
    s = journal.append(event);
    if (journal.replica() === 'lost' && !s.replicaLost) {
      s = journal.append({ type: 'replica-lost', unconfirmed: event.type === 'reserve' ? event.id : null });
    }
    acknowledge(journal.position());
    timing.eventMs.push(performance.now() - start);
  };
  const send = (type, fields) => {
    const event = { type, ...fields };
    if (!live) {
      // Markers from an earlier resume or a lost follower are not issued by this script.
      while (recorded[next]?.after === 'crash' || recorded[next]?.type.startsWith('replica-')) s = apply(s, recorded[next++]);
      if (next < recorded.length) {
        if (!isDeepStrictEqual(recorded[next], event)) throw new Error('Journal does not match this scenario');
        s = apply(s, recorded[next++]);
        return;
      }
      live = true;
      write({ type: 'recovered', after: 'crash' });
      if (s.replicaLost && journal.replica() === 'ok') write({ type: 'replica-restored' });
    }
    write(event);
  };
  const recover = after => {
    if (stopAfter === after && next === recorded.length) process.kill(process.pid, 'SIGKILL');
    if (live) s = journal.recover();
    send('recovered', { after });
  };
  const { type, ...init } = first;
  send(type, init);
  for (let i = 0; i < (stress ? 10 : 1); i++) {
    send('reserve', { id: `gpu-${i}`, payer: `buyer-${i}`, chain: 'solana', provider: 'gpu' });
    send('reserve', { id: `storage-${i}`, payer: `buyer-${i}`, chain: 'base', provider: 'storage' });
  }
  if (!stress) {
    send('reserve', { id: 'late', payer: 'late', chain: 'solana', provider: 'gpu' });
    send('reserve', { id: 'reorg', payer: 'reorg', chain: 'base', provider: 'gpu' });
    send('reserve', { id: 'timeout', payer: 'timeout', chain: 'solana', provider: 'storage' });
  }
  recover('acknowledgment');
  const transfers = Object.values(s.orders).filter(o => o.status === 'reserved').map(({ id, chain, intent }) => ({ id, tx: `${chain}:${id}:0`, intent }));
  if (!stress && transfers[0]?.id === 'gpu-0') {
    transfers.push({ id: 'gpu-0', tx: 'solana:extra:0', intent: s.orders['gpu-0'].intent });
  }
  send('tick', { now: 59 });
  for (const p of transfers) if (p.id !== 'late') send('observe', p);
  send('tick', { now: 60 });
  send('cutoff');
  for (const p of transfers) {
    if (p.id === 'late') send('observe', p);
    if (p.id === 'reorg') send('reverse', p);
  }

  let provisioned = 0;
  let refunds = 0;
  function provision(id) {
    send('dispatch', { id });
    if (id === 'timeout') return;
    outside.ensure(s.orders[id].operation);
    if (++provisioned === 1) recover('provider-acceptance');
    send('allocated', { id });
  }
  function refund(p) {
    send('broadcast', p);
    outside.ensure(s.payments[p.tx].operation);
    if (++refunds === 1) recover('refund-broadcast');
    send('confirmed', p);
  }
  function load() {
    let due = 0;
    for (let second = 0; second < 3600; second += first.step) {
      if (realtime && live) {
        due ||= performance.now();
        const wait = due - performance.now();
        if (wait > 0) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, wait);
      }
      send('load', { seconds: first.step });
      if (due) {
        timing.maxLagMs = Math.max(timing.maxLagMs, performance.now() - due);
        due += first.step * 1000;
      }
    }
  }
  // Inclusion precedes expiry on both rails. Finality delays are illustrative.
  // Stress aligns both finality observations so all 20 leases start together.
  for (const [chain, now] of [['solana', stress ? 1259 : 75], ['base', 1259]]) {
    send('tick', { now });
    for (const p of transfers) {
      if (s.orders[p.id].chain !== chain || p.id === 'reorg') continue;
      send('final', p);
      if (s.payments[p.tx].status === 'due') refund(p);
      else if (!stress) provision(p.id);
    }
    if (chain === 'solana' && s.orders.timeout?.tx) {
      send('tick', { now: now + 300 });
      refund(transfers.find(p => p.id === 'timeout'));
      // The delayed allocation was billable despite the full refund. Tear it down.
      outside.ensure(s.orders.timeout.operation);
      send('allocated', { id: 'timeout' });
      if (s.orders.timeout.claim) {
        outside.ensure('reimburse:timeout');
        send('supplier-refund', { id: 'timeout' });
      }
    }
  }
  if (stress) {
    for (const { id } of transfers) provision(id);
    if (first.step) load();
    else for (let minute = 0; minute < 60; minute++) send('load');
  } else {
    send('tick', { now: 3675 });
  }
  for (let day = 0; day < 37; day++) send('day');
  const summary = report(s);
  const leases = outside.count('provision');
  if (summary.unresolved || summary.outstanding || summary.pendingClaims || summary.cleaned !== leases ||
      summary.allocations !== leases || summary.refundedPayments !== outside.count('refund')) {
    throw new Error('Unresolved payment or resource at end of scenario');
  }
  if (stopAfter) throw new Error(`Scenario finished without reaching ${stopAfter}`);
  return journal.finish();
}

function loadInputs(options) {
  return JSON.parse(readFileSync(options.inputs ?? new URL('./market-sim/lab.json', import.meta.url), 'utf8'));
}

// Replace atomically: a kill between the two calls leaves the previous position.
function savePosition(path, position) {
  writeFileSync(`${path}.ack.tmp`, JSON.stringify(position), { mode: 0o600 });
  renameSync(`${path}.ack.tmp`, `${path}.ack`);
}

/** Store lines from stdin and confirm each on stdout once it is durable. */
async function follow(path) {
  const follower = followJournal(path);
  savePosition(path, follower.position());
  console.log('ready');
  for await (const line of createInterface({ input: process.stdin })) {
    try {
      follower.accept(line);
    } catch (error) {
      console.log('refused');
      throw error;
    }
    savePosition(path, follower.position());
    console.log(`ok ${createHash('sha256').update(line).digest('hex')}`);
  }
}

function run(mode, options, source) {
  // The step is journaled, so a resumed run repeats the same events at any speed.
  const start = source ? null
    : { type: 'init', mode, inputs: loadInputs(options), ...(options.realtime && { step: 1 }) };
  const timing = { eventMs: [], maxLagMs: 0 };
  const temp = options.journal ? null : mkdtempSync(join(tmpdir(), 'market-sim-'));
  const path = options.journal ?? join(temp, 'session.jsonl');
  let journal, replica;
  try {
    replica = options.follower && connectReplica(options.follower);
    // Open this first, so a missing record cannot leave the source fenced.
    const outside = openOutside(options.outside ?? `${source ?? path}.outside`, Boolean(source));
    journal = source
      ? resumeJournal(source, path, apply, JSON.parse(readFileSync(`${source}.ack`, 'utf8')), replica)
      : openJournal(path, apply, replica);
    const acknowledge = position => savePosition(path, position);
    acknowledge(journal.position());
    const done = simulate({ journal, outside, acknowledge, first: start ?? journal.events[0],
      stopAfter: options['stop-after'], realtime: options.realtime, timing });
    const sorted = timing.eventMs.sort((a, b) => a - b);
    const at = fraction => Math.round(sorted[Math.floor((sorted.length - 1) * fraction)] * 10) / 10;
    return { ...done, timing: { medianEventMs: at(0.5), p99EventMs: at(0.99), slowestEventMs: at(1),
      maxLagMs: Math.round(timing.maxLagMs), replicaLoss: replica?.loss() } };
  } catch (error) {
    if (replica?.loss()) error.replicaLoss = replica.loss();
    throw error;
  } finally {
    journal?.close();
    if (temp) rmSync(temp, { recursive: true, force: true });
  }
}

const allowed = {
  run: ['inputs', 'journal', 'stop-after', 'follower'],
  stress: ['inputs', 'journal', 'stop-after', 'realtime', 'follower'], follow: [],
  resume: ['journal', 'outside', 'stop-after', 'realtime', 'follower'], replay: [], capacity: ['capital', 'inputs'],
};

async function main() {
  const string = { type: 'string' };
  const { values, positionals } = parseArgs({ allowPositionals: true, options: {
    help: { type: 'boolean' }, realtime: { type: 'boolean' }, inputs: string, journal: string, outside: string, follower: string, capital: string, 'stop-after': string,
  } });
  if (values.help) return console.log(help);
  const [mode = 'run', path] = positionals;
  const takesFile = ['replay', 'resume', 'follow'].includes(mode);
  if (!Object.hasOwn(allowed, mode) || (takesFile ? positionals.length !== 2 || !path : positionals.length > 1) ||
      Object.entries(values).some(([key, value]) => !value || !allowed[mode].includes(key)) ||
      (mode === 'resume' && !values.journal) ||
      (values['stop-after'] && (!values.journal || !stops.includes(values['stop-after']))) ||
      (mode === 'capacity' && !(/^[1-9]\d*$/.test(values.capital ?? '') && Number(values.capital) <= 2000))) {
    throw new Error(help);
  }
  process.exitCode = 1;
  if (mode === 'capacity') return console.log(JSON.stringify(capacity(loadInputs(values), Number(values.capital))));
  if (mode === 'follow') {
    await follow(path);
    process.exitCode = 0;
    return;
  }
  const start = performance.now();
  const { state, root, events, bytes, generation, timing } = mode === 'replay'
    ? replayJournal(path, apply)
    : run(mode, values, mode === 'resume' ? path : undefined);
  console.log(JSON.stringify({ ...report(state), root, events, generation, journalBytes: bytes,
    local: { elapsedMs: Math.round(performance.now() - start), maxRssKiB: process.resourceUsage().maxRSS, ...timing } }));
}

try {
  process.exitCode = 2;
  await main();
  process.exitCode = 0;
} catch (err) {
  console.error(JSON.stringify({ error: err instanceof SyntaxError ? 'Invalid lab JSON' : err.message,
    replicaLoss: err.replicaLoss }));
}
