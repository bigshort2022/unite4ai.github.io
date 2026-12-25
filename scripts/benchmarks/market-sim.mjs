#!/usr/bin/env node
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { apply, report } from './market-sim/engine.mjs';
import { openJournal, replayJournal } from './market-sim/journal.mjs';

const help = `Offline simulation only. Synthetic balances in micro-USDC, no keys or network.
  node scripts/benchmarks/market-sim.mjs [run|stress] [--inputs FILE] [--journal NEW_FILE]
  node scripts/benchmarks/market-sim.mjs replay FILE
run (default): delivery, late/extra payments, reversal and timeout with recovery.
stress: ten GPU leases, ten buckets and 36,000 quote probes over a virtual hour.
Inputs default to market-sim/lab.json. Without --journal the private journal is temporary.`;

function simulate(journal, mode, inputs) {
  let s;
  const send = (type, fields) => { s = journal.append({ type, ...fields }); };
  const recover = after => {
    s = journal.recover();
    send('recovered', { after });
  };
  send('init', { mode, inputs });
  const stress = mode === 'stress';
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
  const transfers = Object.values(s.orders).map(({ id, chain, intent }) => ({ id, tx: `${chain}:${id}:0`, intent }));
  if (!stress && s.orders['gpu-0']) {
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

  // These sets model *external* outcomes that survive loss of the local response.
  // Lookup by operation ID must precede any retry, even on a freshly replayed writer.
  const leases = new Set();
  const broadcasts = new Set();
  const allocate = id => {
    const key = s.orders[id].operation;
    if (leases.has(key)) throw new Error('Duplicate supplier allocation');
    leases.add(key);
  };
  function provision(id) {
    send('dispatch', { id });
    if (id === 'timeout') return;
    allocate(id);
    if (leases.size === 1) recover('provider-acceptance');
    if (leases.has(s.orders[id].operation)) send('allocated', { id });
  }
  function refund(p) {
    send('broadcast', p);
    const key = s.payments[p.tx].operation;
    if (broadcasts.has(key)) throw new Error('Duplicate refund');
    broadcasts.add(key);
    if (broadcasts.size === 1) recover('refund-broadcast');
    if (broadcasts.has(s.payments[p.tx].operation)) send('confirmed', p);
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
    if (chain === 'solana' && s.orders.timeout) {
      send('tick', { now: now + 300 });
      refund(transfers.find(p => p.id === 'timeout'));
      // The delayed allocation was billable despite the full refund. Tear it down.
      allocate('timeout');
      send('allocated', { id: 'timeout' });
    }
  }
  if (stress) {
    for (const id of Object.keys(s.orders)) provision(id);
    for (let minute = 0; minute < 60; minute++) send('load');
  } else {
    send('tick', { now: 3675 });
  }
  for (let day = 0; day < 37; day++) send('day');
  const summary = report(s);
  if (summary.unresolved || summary.outstanding || summary.cleaned !== leases.size ||
      summary.allocations !== leases.size || summary.refundedPayments !== broadcasts.size) {
    throw new Error('Unresolved payment or resource at end of scenario');
  }
  return journal.finish();
}

function run(mode, options) {
  const path = options.inputs ?? new URL('./market-sim/lab.json', import.meta.url);
  const inputs = JSON.parse(readFileSync(path, 'utf8'));
  const temp = options.journal ? null : mkdtempSync(join(tmpdir(), 'market-sim-'));
  let journal;
  try {
    journal = openJournal(options.journal ?? join(temp, 'session.jsonl'), apply);
    return simulate(journal, mode, inputs);
  } finally {
    journal?.close();
    if (temp) rmSync(temp, { recursive: true, force: true });
  }
}

function main() {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: {
    help: { type: 'boolean' }, inputs: { type: 'string' }, journal: { type: 'string' },
  } });
  if (values.help) return console.log(help);
  const [mode = 'run', path] = positionals;
  const replay = mode === 'replay';
  if (replay ? positionals.length !== 2 || Object.keys(values).length :
      !['run', 'stress'].includes(mode) || positionals.length > 1 || Object.values(values).includes('')) {
    throw new Error(help);
  }
  process.exitCode = 1;
  const start = performance.now();
  const { state, root, events, bytes } = replay ? replayJournal(path, apply) : run(mode, values);
  console.log(JSON.stringify({ ...report(state), root, events, journalBytes: bytes,
    local: { elapsedMs: Math.round(performance.now() - start), maxRssKiB: process.resourceUsage().maxRSS } }));
  process.exitCode = 0;
}

try {
  process.exitCode = 2;
  main();
  process.exitCode = 0;
} catch (err) {
  console.error(JSON.stringify({ error: err instanceof SyntaxError ? 'Invalid lab JSON' : err.message }));
}
