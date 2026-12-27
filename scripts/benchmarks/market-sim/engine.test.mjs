import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { apply, quote, report, DAY } from './engine.mjs';

const inputs = JSON.parse(readFileSync(new URL('lab.json', import.meta.url)));
function setup(provider = 'gpu', chain = 'solana', refundsUnused = false) {
  const changed = structuredClone(inputs);
  changed.providers[provider].refundsUnused = refundsUnused;
  const s = apply(null, { type: 'init', inputs: changed, mode: 'run' });
  const send = (type, fields = {}) => apply(s, { type, ...fields });
  const request = { id: 'one', payer: 'alice', provider, chain };
  send('reserve', request);
  const order = s.orders.one;
  const payment = { id: 'one', tx: `${chain}:1:0`, intent: order.intent };
  return { s, send, request, order, payment };
}

test('a pending transfer survives quote expiry; repeated observation cannot provision twice', () => {
  const { s, send, order, payment } = setup();
  const before = s.providers.gpu.credit;
  send('tick', { now: 59 });
  send('observe', payment);
  send('tick', { now: 75 });
  assert.equal(order.status, 'pending');
  assert.throws(() => send('dispatch', { id: 'one' }));
  send('final', payment);
  send('observe', payment);
  send('final', payment);
  send('dispatch', { id: 'one' });
  send('allocated', { id: 'one' });
  send('allocated', { id: 'one' });
  assert.equal(s.providers.gpu.credit, before - order.cost);
  assert.equal(s.earned, 0);
  send('tick', { now: 3675 });
  assert.equal(order.status, 'ended');
  assert.equal(s.earned, order.price);
  assert.equal(report(s).net, order.price - order.cost - order.fee);
});

test('changed intent or retry body rejected; a second transfer is refunded, not rented', () => {
  const { s, send, order, request, payment } = setup();
  send('reserve', request);
  assert.throws(() => send('reserve', { ...request, payer: 'bob' }));
  assert.throws(() => send('observe', { ...payment, intent: 'changed' }));
  send('observe', payment);
  send('final', payment);
  const extra = { ...payment, tx: 'solana:2:0' };
  send('observe', extra);
  send('final', extra);
  assert.equal(s.payments[extra.tx].due, order.price);
  assert.equal(order.status, 'paid');
});

test('at expiry there is a refund liability even without an eligible order', () => {
  const { s, send, order, payment } = setup();
  send('tick', { now: 60 });
  send('cutoff');
  send('observe', payment);
  send('final', payment);
  assert.equal(order.status, 'expired');
  assert.equal(s.payments[payment.tx].due, order.price);
  assert.throws(() => send('confirmed', payment));
  send('broadcast', payment);
  send('confirmed', payment);
  send('confirmed', payment);
  assert.equal(s.refunded, order.price);
  assert.equal(report(s).outstanding, 0);
});

test('Base reversal never releases provider funds and cannot later finalize', () => {
  const { s, send, order, payment } = setup('gpu', 'base');
  send('observe', payment);
  send('reverse', payment);
  assert.equal(order.status, 'reversed');
  assert.throws(() => send('final', payment));
  assert.equal(s.spent, 0);
});

test('storage earns daily, loses writes at term and holds quota through grace', () => {
  const { s, send, order, payment } = setup('storage', 'base');
  send('observe', payment);
  send('final', payment);
  send('dispatch', { id: 'one' });
  send('allocated', { id: 'one' });
  send('tick', { now: DAY });
  assert.equal(s.earned, Math.floor(order.price / 30));
  send('tick', { now: 30 * DAY });
  assert.equal(s.earned, order.price);
  assert.equal(order.status, 'grace');
  send('tick', { now: 37 * DAY });
  assert.equal(order.status, 'ended');
  assert.equal(report(s).cleaned, 1);
});

test('interrupted storage returns only undelivered days, even after duplicate confirmation', () => {
  const { s, send, order, payment } = setup('storage');
  send('observe', payment);
  send('final', payment);
  send('dispatch', { id: 'one' });
  send('allocated', { id: 'one' });
  send('day');
  send('interrupt', { id: 'one' });
  send('broadcast', payment);
  send('confirmed', payment);
  send('confirmed', payment);
  assert.equal(s.refunded, order.price - Math.floor(order.price / 30));
  assert.equal(s.earned + s.refunded, s.received);
  assert.equal(s.cleaned, 1);
});

test('an unreserved transfer cannot take the last fee held on its network', () => {
  const { s, send, order, payment } = setup();
  send('observe', payment);
  const extra = { ...payment, tx: 'solana:extra:0' };
  send('observe', extra);
  send('final', extra);
  s.cash.base += s.cash.solana - order.fee;
  s.cash.solana = order.fee;
  assert.throws(() => send('broadcast', extra), /Unfunded/);
  assert.equal(s.payments[extra.tx].due, order.price);
  assert.equal(s.refunded, 0);
});

test('late provider outcome cannot revive a failed rental or erase its cost', () => {
  const { s, send, order, payment } = setup('storage');
  send('observe', payment);
  send('final', payment);
  send('dispatch', { id: 'one' });
  send('tick', { now: 301 });
  assert.equal(s.payments[payment.tx].due, order.price);
  send('allocated', { id: 'one' });
  assert.equal(order.status, 'failed');
  assert.equal(s.spent, order.cost);
  assert.equal(report(s).cleaned, 1);
  assert.equal(s.earned, 0);
});

test('no supplier substitution or spending beyond buyer ceiling; missing inputs fail closed', () => {
  const { s } = setup();
  s.providers.gpu.eligible = false;
  assert.equal(quote(s, 'gpu', 'solana', 'alice').reason, 'ineligible');
  s.offers.storage.maxTotal = 0;
  assert.equal(quote(s, 'storage', 'base', 'alice').reason, 'max-total');
  for (const invalid of [{}, { ...inputs, token: 'forbidden' }, { ...inputs, reserve: -1 }]) {
    assert.throws(() => apply(null, { type: 'init', inputs: invalid, mode: 'run' }));
  }
});

function activeBucket(refundsUnused) {
  const lab = setup('storage', 'solana', refundsUnused);
  for (const type of ['observe', 'final']) lab.send(type, lab.payment);
  for (const type of ['dispatch', 'allocated']) lab.send(type, { id: 'one' });
  return lab;
}

test('completed units advance exactly at each day boundary', () => {
  const { s, send, order } = activeBucket(true);
  send('tick', { now: DAY - 1 });
  assert.equal(order.completed, 0);
  send('tick', { now: DAY });
  assert.equal(order.completed, 1);
  send('tick', { now: 30 * DAY });
  assert.equal(order.completed, 30);
  assert.equal(s.losses.length, 0);
});

test('interruption books the actual loss, then the confirmed supplier refund restores credit once', () => {
  const { s, send, order } = activeBucket(true);
  const credit = s.providers.storage.credit;
  send('tick', { now: 10 * DAY });
  send('interrupt', { id: 'one' });
  // Ten of thirty days earned 400,000; 666,666 of the 1,000,000 cost is owed back.
  assert.equal(order.claim, 666_666);
  assert.equal(order.claimLoss, 1_000_000 + 10_000 - 400_000);
  assert.deepEqual(s.losses, []);
  assert.equal(report(s).pendingClaims, 1);
  assert.equal(s.providers.storage.credit, credit);
  send('supplier-refund', { id: 'one' });
  send('supplier-refund', { id: 'one' });
  assert.equal(s.providers.storage.credit, credit + 666_666);
  assert.equal(s.spent, 333_334);
  assert.equal(order.claimLoss, 0);
  assert.equal(report(s).pendingClaims, 0);
});

test('a refused supplier refund becomes a realized loss; no right means booking it at once', () => {
  const refused = activeBucket(true);
  refused.send('interrupt', { id: 'one' });
  assert.deepEqual(refused.s.losses.map(l => l.amount), [10_000]);
  refused.send('supplier-refused', { id: 'one' });
  refused.send('supplier-refused', { id: 'one' });
  assert.deepEqual(refused.s.losses.map(l => l.amount), [10_000, 1_000_000]);
  assert.throws(() => refused.send('supplier-refund', { id: 'one' }), /already/);

  const none = activeBucket(false);
  none.send('tick', { now: 10 * DAY });
  none.send('interrupt', { id: 'one' });
  assert.deepEqual(none.s.losses.map(l => l.amount), [610_000]);
  assert.equal(none.order.claim, 0);
  assert.throws(() => none.send('supplier-refund', { id: 'one' }), /No supplier refund/);
});

test('the refund right must be stated explicitly', () => {
  const missing = structuredClone(inputs);
  delete missing.providers.gpu.refundsUnused;
  assert.throws(() => apply(null, { type: 'init', inputs: missing, mode: 'run' }));
});

test('losing the second machine stops new orders, voids the unconfirmed one and keeps existing duties', () => {
  const { s, send, order, payment } = setup();
  send('observe', payment);
  send('reserve', { id: 'two', payer: 'bob', provider: 'gpu', chain: 'base' });
  send('replica-lost', { unconfirmed: 'two' });
  assert.equal(s.orders.two.status, 'expired');
  send('reserve', { id: 'three', payer: 'carol', provider: 'gpu', chain: 'base' });
  assert.equal(s.orders.three, undefined);
  assert.equal(s.rejected.replica, 1);
  send('final', payment);
  send('dispatch', { id: 'one' });
  send('allocated', { id: 'one' });
  send('tick', { now: 3600 });
  assert.equal(order.status, 'ended');
  assert.equal(report(s).replicaLost, true);
  send('replica-restored');
  assert.equal(quote(s, 'gpu', 'base', 'carol').reason, null);
});
