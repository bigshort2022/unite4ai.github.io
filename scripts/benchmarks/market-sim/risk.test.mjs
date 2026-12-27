import assert from 'node:assert/strict';
import test from 'node:test';
import { admit, capital, mark } from './risk.mjs';

const now = 100_000;
const dayAgo = now - 86_400;
const quote = {
  id: 'new', payer: 'alice', provider: 'a', chain: 'base', units: 2,
  price: 10_000, maxTotal: 50_001, cost: 7_000, fee: 1_000,
};

function state() {
  const supplier = { credit: 100_000, quota: 10, asOf: now, eligible: true, bounded: true };
  return {
    now, cash: { base: 410_000, solana: 410_000 }, reserve: 50_000, reserveTarget: 50_000,
    highWater: 1_000_000, halted: false, providers: { a: supplier, b: { ...supplier } },
    orders: {}, losses: [],
  };
}

function prior(status, extra = {}) {
  return { ...quote, id: 'old', status, at: now, remaining: quote.price, periods: 1, completed: 0, ...extra };
}

test('credit is discounted and floored per supplier through exactly two hours', () => {
  const s = state();
  s.providers.a.credit = s.providers.b.credit = 100_001;
  s.providers.a.asOf -= 7_200;
  assert.equal(capital(s), 1_000_000);
  assert.equal(admit(s, quote), null);
  s.now++;
  assert.equal(capital(s), 910_000);
  assert.equal(admit(s, quote), 'stale');
});

test('restricted funds and reserve cannot bootstrap zero or negative capital', () => {
  const s = state();
  s.cash.base = s.cash.solana = s.providers.a.credit = s.providers.b.credit = s.highWater = 0;
  assert.equal(capital(s), 0);
  assert.equal(admit(s, quote), 'halted');
  mark(s);
  assert.equal(s.halted, true);
  s.cash.solana--;
  assert.equal(capital(s), -1);
});

test('the 80% halt latches across a recovery and a new high', () => {
  const s = state();
  s.cash.base -= 199_999;
  mark(s);
  assert.equal(s.halted, false);
  s.cash.base--;
  mark(s);
  assert.equal(s.halted, true);
  s.cash.base += 210_000;
  mark(s);
  assert.equal(s.highWater, 1_010_000);
  assert.equal(admit(s, quote), 'halted');
});

test('90% halves limits inclusively, then the single-order cap recovers, rounded down', () => {
  const s = state();
  s.providers.a.credit = 90_000;
  s.cash.base -= 91_000;
  assert.equal(admit(s, { ...quote, price: 22_500 }), null);
  assert.equal(admit(s, { ...quote, price: 22_501 }), 'single');
  s.cash.base++;
  assert.equal(admit(s, { ...quote, price: 45_000 }), null);
  assert.equal(admit(s, { ...quote, price: 45_001 }), 'single');
});

test('admission is read-only and requires eligibility, bounded positive contribution and reserve', () => {
  const s = state();
  const before = structuredClone(s);
  assert.equal(admit(s, { ...quote, maxTotal: 10_000 }), null);
  assert.equal(admit(s, { ...quote, maxTotal: 9_999 }), 'max-total');
  assert.equal(admit(s, { ...quote, price: 8_000 }), 'margin');
  assert.deepEqual(s, before);
  s.providers.a.eligible = false;
  assert.equal(admit(s, quote), 'ineligible');
  s.providers.a.eligible = true;
  s.providers.a.bounded = false;
  assert.equal(admit(s, quote), 'unbounded');
  s.reserve--;
  assert.equal(admit(s, quote), 'reserve');
});

test('only matching prepaid credit is spendable; activation already debited cost', () => {
  const s = state();
  s.providers.a.credit = 13_999;
  s.orders.old = prior('provisioning');
  assert.equal(admit(s, quote), 'credit');
  s.providers.a.credit++;
  assert.equal(admit(s, quote), null);
  s.orders.old.status = 'active';
  s.providers.a.credit -= quote.cost;
  assert.equal(admit(s, quote), null);
  s.providers.a.credit--;
  assert.equal(admit(s, quote), 'credit');
});

test('same-chain fees stay reserved through activation, grace holds only quota', () => {
  const s = state();
  s.cash = { base: 1_999, solana: 818_001 };
  s.orders.old = prior('active', { provider: 'b' });
  assert.equal(admit(s, quote), 'fee');
  assert.equal(admit(s, { ...quote, chain: 'solana' }), null);
  s.orders.old = prior('grace', { units: 9 });
  assert.equal(admit(s, quote), 'quota');
  assert.equal(admit(s, { ...quote, units: 1 }), null);
  s.orders.old.status = 'ended';
  assert.equal(admit(s, quote), null);
});

test('the rolling loss ceiling includes full cost and fees even on older and partially earned orders', () => {
  const s = state();
  s.losses.push({ at: dayAgo, amount: 1 }, { at: dayAgo + 1, amount: 4_000 });
  for (const status of ['reserved', 'pending', 'paid', 'provisioning', 'active']) {
    s.orders.old = prior(status, { at: dayAgo, remaining: 1, provider: 'b', chain: 'solana' });
    assert.equal(admit(s, quote), null, status);
    assert.equal(admit(s, { ...quote, fee: 1_001 }), 'loss', status);
  }
  s.orders.old.status = 'failed';
  assert.equal(admit(s, { ...quote, fee: 1_001 }), null);
});

test('turnover retains submitted prices by payer and globally until the window rolls off', () => {
  const s = state();
  s.orders.old = prior('ended', { at: dayAgo + 1, price: 190_000, remaining: 0 });
  s.orders.other = prior('failed', { id: 'other', payer: 'bob', price: 300_000, remaining: 0 });
  const larger = { ...quote, price: 10_001 };
  assert.equal(admit(s, quote), null);
  assert.equal(admit(s, larger), 'turnover');
  s.orders.other.status = 'reversed';
  assert.equal(admit(s, larger), 'payer');
  s.now++;
  assert.equal(admit(s, larger), null);
  s.orders.other.status = 'expired';
  s.orders.other.payer = 'alice';
  assert.equal(admit(s, larger), null);
});

test('open notional runs down, but supplier exposure counts the full price plus face credit', () => {
  const s = state();
  s.orders.old = prior('active', { at: dayAgo, price: 990_001, remaining: 990_001 });
  assert.equal(admit(s, quote), 'open');
  s.orders.old.remaining--;
  assert.equal(admit(s, quote), 'upstream');
  s.orders.old = prior('active', { price: 140_000, remaining: 1 });
  assert.equal(admit(s, quote), null);
  s.orders.old.price++;
  assert.equal(admit(s, quote), 'upstream');
});

test('aggregate float is face value, not discounted credit', () => {
  const s = state();
  s.cash = { base: 300_000, solana: 250_000 };
  s.providers.a.credit = s.providers.b.credit = 250_000;
  assert.equal(admit(s, quote), 'upstream');
  s.providers.b.credit++;
  assert.equal(admit(s, quote), 'float');
});

test('held cost falls per completed unit, rounded up, only with a refund right; the fee stays', () => {
  const s = state();
  s.providers.b.credit = 0; // Keep C at 910,000: a loss budget of 18,200.
  s.highWater = 910_000;
  s.providers.b.refundsUnused = true;
  const held = completed => {
    s.orders.old = prior('active', { provider: 'b', cost: 10_000, periods: 3, completed });
    // The largest new cost that still fits reveals how much the old order holds.
    let cost = 18_200;
    while (admit(s, { ...quote, price: 40_000, cost, fee: 0 }) === 'loss') cost--;
    return 18_200 - cost;
  };
  assert.deepEqual([0, 1, 2, 3].map(held), [11_000, 7_667, 4_334, 1_000]);
  s.providers.b.refundsUnused = false;
  assert.deepEqual([0, 1, 2].map(held), [11_000, 11_000, 11_000]);
});

test('an unconfirmed supplier refund keeps holding loss budget after the order failed', () => {
  const s = state();
  s.orders.old = prior('failed', { claim: 13_000, claimLoss: 12_001 });
  assert.equal(admit(s, quote), 'loss');
  s.orders.old.claimLoss--;
  assert.equal(admit(s, quote), null);
});
