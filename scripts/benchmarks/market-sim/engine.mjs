import { createHash } from 'node:crypto';
import { admit, capital, mark } from './risk.mjs';

export const DAY = 86400;
const grades = ['gpu', 'storage'];
const chains = ['base', 'solana'];

function requireState(condition, message) {
  if (!condition) throw new Error(message);
}

function fields(obj, keys) {
  requireState(obj && Object.keys(obj).length === keys.length && keys.every(k => Object.hasOwn(obj, k)),
    `Expected fields: ${keys.join(', ')}`);
}

function count(n) {
  requireState(Number.isSafeInteger(n) && n >= 0 && n <= 1e12, 'Expected integer from 0 to 10^12');
}

function initialize({ inputs, mode }) {
  requireState(mode === 'run' || mode === 'stress', 'Unknown lab mode');
  fields(inputs, ['cash', 'reserve', 'reserveTarget', 'providers', 'offers']);
  const { cash, reserve, reserveTarget, providers, offers } = structuredClone(inputs);
  fields(cash, chains);
  fields(providers, grades);
  fields(offers, grades);
  for (const value of [cash.base, cash.solana, reserve, reserveTarget]) count(value);
  for (const name of grades) {
    const p = providers[name];
    fields(p, ['credit', 'quota', 'eligible', 'bounded', 'refundsUnused']);
    count(p.credit);
    count(p.quota);
    requireState([p.eligible, p.bounded, p.refundsUnused].every(v => typeof v === 'boolean'), 'Expected boolean supplier controls');
    p.asOf = 0;
    const offer = offers[name];
    fields(offer, ['cost', 'fee', 'price', 'maxTotal', 'units']);
    for (const value of Object.values(offer)) count(value);
    requireState(name === 'gpu' ? offer.units === 1 : offer.units >= 10 && offer.units <= 10000, 'Invalid grade quantity');
  }
  const s = { mode, now: 0, cash, reserve, reserveTarget, providers, offers,
    orders: {}, payments: {}, losses: [], rejected: {}, highWater: 0, halted: false,
    earned: 0, received: 0, refunded: 0, spent: 0, fees: 0, cleaned: 0, missed: 0,
    quotes: 0, available: 0, peakActive: { gpu: 0, storage: 0 }, recoveries: [] };
  s.initial = assets(s);
  s.openingCapital = capital(s);
  mark(s);
  return s;
}

function assets(s) {
  return s.cash.base + s.cash.solana + s.reserve + s.providers.gpu.credit + s.providers.storage.credit;
}

export function quote(s, provider, chain, payer) {
  requireState(grades.includes(provider) && chains.includes(chain), 'Unknown product or network');
  const q = { ...s.offers[provider], provider, chain, payer };
  return { ...q, reason: admit(s, q) };
}

function reserve(s, event) {
  const { id, provider, chain, payer } = event;
  requireState(typeof id === 'string' && /^[a-z][a-z0-9-]*$/.test(id) && !Object.hasOwn(Object.prototype, id),
    'Invalid purchase ID');
  const existing = s.orders[id];
  if (existing) {
    requireState(existing.payer === payer && existing.provider === provider && existing.chain === chain, 'Changed purchase terms');
    return;
  }
  const { reason, ...q } = quote(s, provider, chain, payer);
  if (reason) {
    s.rejected[reason] = (s.rejected[reason] ?? 0) + 1;
    return;
  }
  // Synthetic approval digest, not a wallet signature. A provider names exactly one lab offer.
  const terms = { id, ...q, at: s.now, expires: s.now + 60, asset: 'USDC', payee: `lab:${chain}`,
    term: provider === 'gpu' ? 3600 : 30 * DAY, policy: `${provider}:v1`, delivery: `lab:${payer}:${id}` };
  const intent = createHash('sha256').update(JSON.stringify(terms)).digest('hex');
  s.orders[id] = { ...terms, intent, status: 'reserved', remaining: q.price,
    periods: provider === 'gpu' ? 1 : 30, completed: 0 };
}

function refundDue(s, p) {
  p.status = 'due';
  p.due = p.held;
  p.dueAt = s.now;
}

function payment(s, { type, id, intent, tx }) {
  const o = s.orders[id];
  requireState(o && o.intent === intent && tx.startsWith(`${o.chain}:`), 'Payment does not match authorization');
  const p = s.payments[tx];
  if (p) requireState(p.id === id, 'Transfer already assigned');
  if (type === 'observe') {
    if (p) return;
    const eligible = o.status === 'reserved' && s.now < o.expires;
    s.payments[tx] = { id, chain: o.chain, payer: o.payer, included: s.now, status: 'pending', eligible, held: 0 };
    if (eligible) {
      o.tx = tx;
      o.status = 'pending';
    }
    return;
  }
  requireState(p, 'Unobserved transfer');
  if (type === 'reverse') {
    requireState(p.status === 'pending', 'Cannot reverse after finality');
    p.status = 'reversed';
    if (p.eligible) o.status = 'reversed';
    return;
  }
  if (type === 'final') {
    requireState(p.status !== 'reversed', 'Reversed transfer');
    if (p.status !== 'pending') return;
    s.received += o.price;
    p.held = o.price;
    if (!p.eligible) return refundDue(s, p);
    p.status = 'held';
    o.status = 'paid';
    o.deadline = s.now + (o.provider === 'gpu' ? 900 : 300);
    return;
  }
  if (p.status === 'refunded') return;
  if (type === 'broadcast') {
    if (p.status === 'broadcast') return;
    requireState(p.status === 'due', 'No refund due');
    // A second or late transfer had no reserved fee. It cannot consume another
    // purchase's fee hold, even when we owe the payer a refund.
    if (!p.eligible) {
      let free = s.cash[o.chain];
      for (const other of Object.values(s.orders)) {
        if (other.chain === o.chain && ['reserved', 'pending', 'paid', 'provisioning', 'active'].includes(other.status)) {
          free -= other.fee;
        }
      }
      requireState(free >= o.fee, 'Unfunded refund fee: liability remains due');
      chargeFee(s, o);
      s.losses.push({ at: s.now, amount: o.fee });
    }
    p.status = 'broadcast';
    p.operation = `refund:${tx}`;
    if (s.now > p.dueAt + 900) s.missed++;
    return;
  }
  requireState(p.status === 'broadcast', 'No broadcast to confirm');
  s.refunded += p.due;
  p.held -= p.due;
  p.due = 0;
  p.status = 'refunded';
}

function chargeFee(s, o) {
  s.cash[o.chain] -= o.fee;
  s.fees += o.fee;
}

function releaseFailed(s, o) {
  o.status = 'failed';
  chargeFee(s, o);
  const cost = o.allocation ? o.cost : 0;
  const loss = Math.max(0, cost + o.fee - (o.price - o.remaining));
  // Unused service the supplier must refund. Hold its share of the loss until it is confirmed.
  o.claim = s.providers[o.provider].refundsUnused ? Math.floor(cost * (o.periods - o.completed) / o.periods) : 0;
  o.claimLoss = Math.min(loss, o.claim);
  if (loss > o.claimLoss) s.losses.push({ at: s.now, amount: loss - o.claimLoss });
  if (o.allocation) s.cleaned++;
}

function settleClaim(s, { type, id }) {
  requireState(Object.hasOwn(s.orders, id), 'Unknown purchase');
  const o = s.orders[id];
  if (o.settled) return requireState(o.settled === type, 'Supplier refund already settled');
  requireState(o.claim > 0, 'No supplier refund is owed');
  if (type === 'supplier-refund') {
    s.providers[o.provider].credit += o.claim;
    s.spent -= o.claim;
  } else if (o.claimLoss) {
    s.losses.push({ at: s.now, amount: o.claimLoss });
  }
  o.settled = type;
  o.claimLoss = 0;
}

function supplier(s, { type, id }) {
  const o = s.orders[id];
  requireState(Object.hasOwn(s.orders, id), 'Unknown purchase');
  if (type === 'interrupt') {
    requireState(o.status === 'active', 'Inactive purchase');
    refundDue(s, s.payments[o.tx]);
    return releaseFailed(s, o);
  }
  if (type === 'dispatch') {
    if (o.operation) return;
    requireState(o.status === 'paid', 'Cannot dispatch before finality');
    o.operation = `provision:${id}`;
    o.status = 'provisioning';
    return;
  }
  if (o.allocation && type === 'allocated') return;
  requireState(o.status === 'provisioning', 'No outstanding provider request');
  if (type === 'unavailable') {
    if (!o.timedOut) refundDue(s, s.payments[o.tx]);
    return releaseFailed(s, o);
  }
  o.allocation = `lease:${id}`;
  s.providers[o.provider].credit -= o.cost;
  s.spent += o.cost;
  if (o.timedOut) return releaseFailed(s, o);
  o.status = 'active';
  o.start = s.now;
  const active = Object.values(s.orders).filter(x => x.status === 'active' && x.provider === o.provider).length;
  s.peakActive[o.provider] = Math.max(s.peakActive[o.provider], active);
}

function advance(s, now) {
  count(now);
  requireState(now >= s.now, 'Clock regression');
  s.now = now;
  for (const o of Object.values(s.orders)) {
    if ((o.status === 'paid' || o.status === 'provisioning') && now >= o.deadline && !o.timedOut) {
      o.timedOut = true;
      s.missed++;
      refundDue(s, s.payments[o.tx]);
      // An in-flight request keeps its credit and quota until provider reconciliation.
      if (o.status === 'paid') releaseFailed(s, o);
    }
    if (o.status === 'active') {
      o.completed = Math.min(o.periods, Math.floor((now - o.start) / (o.term / o.periods)));
      const remaining = o.price - Math.floor(o.price * o.completed / o.periods);
      const earned = o.remaining - remaining;
      o.remaining = remaining;
      s.payments[o.tx].held -= earned;
      s.cash[o.chain] += earned;
      s.earned += earned;
      if (o.completed === o.periods) {
        s.payments[o.tx].status = 'delivered';
        chargeFee(s, o);
        o.status = o.provider === 'gpu' ? 'ended' : 'grace';
        if (o.status === 'ended') s.cleaned++;
      }
    }
    if (o.status === 'grace' && now >= o.start + o.term + 7 * DAY) {
      o.status = 'ended';
      s.cleaned++;
    }
  }
}

function check(s) {
  const held = Object.values(s.payments).reduce((total, p) => total + p.held, 0);
  requireState(s.received === s.earned + s.refunded + held, 'Unbalanced buyer ledger');
  requireState(assets(s) === s.initial + s.earned - s.spent - s.fees, 'Unbalanced dealer ledger');
  requireState(chains.every(c => s.cash[c] >= 0) && grades.every(g => s.providers[g].credit >= 0), 'Overdrawn account');
}

export function apply(s, e) {
  if (s === null && e.type === 'init') return initialize(e);
  switch (e.type) {
    case 'reserve': reserve(s, e); break;
    case 'observe': case 'final': case 'reverse': case 'broadcast': case 'confirmed': payment(s, e); break;
    case 'dispatch': case 'allocated': case 'unavailable': supplier(s, e); break;
    case 'interrupt': supplier(s, e); break;
    case 'supplier-refund': case 'supplier-refused': settleClaim(s, e); break;
    case 'cutoff':
      for (const o of Object.values(s.orders)) {
        if (o.status === 'reserved' && s.now >= o.expires) o.status = 'expired';
      }
      break;
    case 'tick': advance(s, e.now); break;
    case 'day':
      // Accelerate idle time with explicit hourly supplier reconciliations.
      for (let hour = 0; hour < 24; hour++) {
        advance(s, s.now + 3600);
        for (const p of Object.values(s.providers)) p.asOf = s.now;
        mark(s);
      }
      break;
    case 'load':
      // Batch only the read-only synthetic requests, never purchases or external effects.
      // A real-time run records one second per event instead of a minute.
      for (let second = 0; second < (e.seconds ?? 60); second++) {
        for (let i = 0; i < 10; i++) {
          const q = quote(s, grades[i % 2], chains[(i >> 1) % 2], `probe-${i}`);
          if (!q.reason) s.available++;
          s.quotes++;
        }
        advance(s, s.now + 1);
      }
      break;
    case 'replica-lost':
      // Accept nothing new without a second copy. The order that was in flight was never
      // acknowledged, so its buyer has no terms to pay. Accepted orders still finish.
      s.replicaLost = true;
      if (e.unconfirmed && s.orders[e.unconfirmed]?.status === 'reserved') s.orders[e.unconfirmed].status = 'expired';
      break;
    case 'replica-restored': delete s.replicaLost; break;
    case 'recovered': s.recoveries.push(e.after); break;
    default: throw new Error('Unknown lab event');
  }
  mark(s);
  check(s);
  return s;
}

export function report(s) {
  const orders = Object.values(s.orders);
  const payments = Object.values(s.payments);
  return { simulation: true, mode: s.mode, unit: 'micro-USDC', virtualSeconds: s.now,
    openingCapital: s.openingCapital, closingCapital: capital(s), reserve: s.reserve, halted: s.halted, replicaLost: s.replicaLost ?? false,
    earned: s.earned, spent: s.spent, fees: s.fees, net: assets(s) - s.initial,
    received: s.received, refunded: s.refunded, outstanding: s.received - s.earned - s.refunded,
    purchases: orders.length, delivered: orders.filter(o => o.status === 'ended').length,
    refundedPayments: payments.filter(p => p.status === 'refunded').length,
    unresolved: payments.filter(p => !['refunded', 'delivered', 'reversed'].includes(p.status)).length,
    pendingClaims: orders.filter(o => o.claim > 0 && !o.settled).length,
    allocations: orders.filter(o => o.allocation).length, cleaned: s.cleaned, missedDeadlines: s.missed,
    peakActive: s.peakActive, rejected: s.rejected, quotes: s.quotes, available: s.available, recoveries: s.recoveries };
}
