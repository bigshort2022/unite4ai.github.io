import { test } from 'node:test';
import assert from 'node:assert/strict';
import { signFakeWebhook, TEST_CARDS } from '../src/lib/adapters/payments.ts';
import { acceptJob, bookJob, completeJob, loadJobRow } from '../src/lib/booking/service.ts';
import { handleStripeWebhook, reconcile } from '../src/lib/booking/webhooks.ts';
import { postStripeWebhook, runScheduled } from '../src/lib/booking/http.ts';
import { holdFirst, makeBookingContext, openBooking, readyJob, type TestContext } from './booking-helpers.ts';

// Source: the captain's goal: webhook route with signature check and idempotent handling, daily reconcile, payout-failed and dispute
// events flag the job for Mario; docs/security.md "Webhooks"; docs/requests.md R11 and R14.

let seq = 0;
function event(type: string, object: Record<string, unknown>, extra: Record<string, unknown> = {}) {
  return JSON.stringify({ id: `evt_${++seq}`, type, data: { object }, ...extra });
}
const signed = (ctx: TestContext, body: string) => signFakeWebhook(body, Math.floor(ctx.clock.now().getTime() / 1000));
const send = (ctx: TestContext, body: string) => handleStripeWebhook(ctx, body, signed(ctx, body));

async function booked(ctx: TestContext) {
  await openBooking(ctx);
  const job = await readyJob(ctx, 'a@example.test');
  const hold = await holdFirst(ctx, job, 4);
  await bookJob(ctx, job, { slotId: hold.slotId, paymentMethod: TEST_CARDS.success });
  const intentId = (await ctx.db.query<{ stripe_payment_intent_id: string }>('SELECT stripe_payment_intent_id FROM payments WHERE job_id = $1', [job.id])).rows[0]!.stripe_payment_intent_id;
  return { job, intentId };
}
const flagsOf = async (ctx: TestContext, jobId: string) => (await ctx.db.query<{ payment_flags: string[] }>('SELECT payment_flags FROM jobs WHERE id = $1', [jobId])).rows[0]!.payment_flags;
const count = async (ctx: TestContext, table: string) => (await ctx.db.query<{ n: number }>(`SELECT count(*)::int AS n FROM ${table}`)).rows[0]!.n;

test('a forged, missing, stale or tampered signature is refused and records nothing', async () => {
  const ctx = await makeBookingContext();
  try {
    const body = event('payment_intent.succeeded', { id: 'pi_x' });
    const now = Math.floor(ctx.clock.now().getTime() / 1000);
    assert.equal((await handleStripeWebhook(ctx, body, null)).status, 400);
    assert.equal((await handleStripeWebhook(ctx, body, signFakeWebhook(body, now, 'whsec_attacker'))).status, 400);
    assert.equal((await handleStripeWebhook(ctx, body, signFakeWebhook(body, now - 400))).status, 400);
    assert.equal((await handleStripeWebhook(ctx, `${body} `, signFakeWebhook(body, now))).status, 400);
    assert.equal(await count(ctx, 'webhook_events'), 0);
  } finally {
    await ctx.close();
  }
});

test('the route reads the raw body and answers 400 to a bad signature and 200 to a good one', async () => {
  const ctx = await makeBookingContext();
  try {
    const body = event('customer.created', { id: 'cus_1' });
    const bad = await postStripeWebhook(ctx, new Request('http://x.test/api/webhooks/stripe', { method: 'POST', body, headers: { 'stripe-signature': 't=1,v1=00' } }));
    assert.equal(bad.status, 400);
    const good = await postStripeWebhook(ctx, new Request('http://x.test/api/webhooks/stripe', { method: 'POST', body, headers: { 'stripe-signature': signed(ctx, body) } }));
    assert.equal(good.status, 200);
    assert.equal(good.headers.get('cache-control'), 'private, no-store');
  } finally {
    await ctx.close();
  }
});

test('a replayed event changes nothing: the second delivery is acknowledged as a duplicate', async () => {
  const ctx = await makeBookingContext();
  try {
    const { job, intentId } = await booked(ctx);
    await acceptJob(ctx, job.id);
    await completeJob(ctx, job.id);
    const dispute = event('charge.dispute.created', { id: 'dp_1', payment_intent: intentId });
    const first = await send(ctx, dispute);
    assert.deepEqual(first, { status: 200, body: { received: true } });
    const alertsAfterFirst = await count(ctx, 'outbox');
    const replay = await send(ctx, dispute);
    assert.deepEqual(replay, { status: 200, body: { received: true, duplicate: true } });
    assert.deepEqual(await flagsOf(ctx, job.id), ['dispute']);
    assert.equal(await count(ctx, 'outbox'), alertsAfterFirst);
    assert.equal(await count(ctx, 'webhook_events'), 1);
  } finally {
    await ctx.close();
  }
});

test('two deliveries of one event at the same moment apply it once', async () => {
  const ctx = await makeBookingContext();
  try {
    const { job, intentId } = await booked(ctx);
    await acceptJob(ctx, job.id);
    const dispute = event('charge.dispute.created', { id: 'dp_2', payment_intent: intentId });
    await Promise.all([send(ctx, dispute), send(ctx, dispute)]);
    assert.deepEqual(await flagsOf(ctx, job.id), ['dispute']);
    const mario = (await ctx.db.query<{ kind: string }>("SELECT kind FROM outbox WHERE audience = 'mario' AND kind = 'mario_dispute'")).rows;
    assert.equal(mario.length, 2, 'one text and one email, not four');
  } finally {
    await ctx.close();
  }
});

test('an event whose first processing crashed is processed on Stripe\'s retry', async () => {
  const ctx = await makeBookingContext();
  try {
    const { job, intentId } = await booked(ctx);
    await acceptJob(ctx, job.id);
    const dispute = event('charge.dispute.created', { id: 'dp_3', payment_intent: intentId });
    const id = JSON.parse(dispute).id as string;
    await ctx.db.query("INSERT INTO webhook_events (stripe_event_id, type) VALUES ($1, 'charge.dispute.created')", [id]); // row written, never processed
    assert.deepEqual(await flagsOf(ctx, job.id), []);
    assert.equal((await send(ctx, dispute)).body.duplicate, undefined);
    assert.deepEqual(await flagsOf(ctx, job.id), ['dispute']);
  } finally {
    await ctx.close();
  }
});

test('a failed payout flags the jobs paid out to that account for Mario; a different account\'s failure flags none', async () => {
  const ctx = await makeBookingContext();
  try {
    const { job } = await booked(ctx);
    await acceptJob(ctx, job.id);
    await completeJob(ctx, job.id);
    const account = (await ctx.db.query<{ payout_account: string }>('SELECT payout_account FROM payments WHERE job_id = $1', [job.id])).rows[0]!.payout_account;
    await send(ctx, event('payout.failed', { id: 'po_0', failure_code: 'account_closed' }, { account: 'acct_somebody_else' }));
    assert.deepEqual(await flagsOf(ctx, job.id), []);
    await send(ctx, event('payout.failed', { id: 'po_1', failure_code: 'account_closed' }, { account }));
    assert.deepEqual(await flagsOf(ctx, job.id), ['payout_failed']);
    assert.ok((await ctx.db.query<{ kind: string }>("SELECT kind FROM outbox WHERE audience = 'mario'")).rows.some((r) => r.kind === 'mario_payout_failed'));
    // A payout older than the flag window is not blamed.
    ctx.clock.advance(15 * 86_400_000);
    await ctx.db.query("UPDATE jobs SET payment_flags = '{}' WHERE id = $1", [job.id]);
    await send(ctx, event('payout.failed', { id: 'po_2' }, { account }));
    assert.deepEqual(await flagsOf(ctx, job.id), []);
  } finally {
    await ctx.close();
  }
});

test('a dispute on an unknown payment flags nothing and still succeeds', async () => {
  const ctx = await makeBookingContext();
  try {
    const out = await send(ctx, event('charge.dispute.created', { id: 'dp_9', payment_intent: 'pi_unknown' }));
    assert.equal(out.status, 200);
  } finally {
    await ctx.close();
  }
});

test('payment_intent.canceled from Stripe frees a held job; later duplicates of our own release change nothing', async () => {
  const ctx = await makeBookingContext();
  try {
    const { job, intentId } = await booked(ctx);
    await send(ctx, event('payment_intent.canceled', { id: intentId }));
    assert.equal((await loadJobRow(ctx, job.id))!.state, 'expired');
    assert.equal(await count(ctx, 'slots'), 0);
    const before = await count(ctx, 'outbox');
    await send(ctx, event('payment_intent.canceled', { id: intentId }));
    assert.equal(await count(ctx, 'outbox'), before);
  } finally {
    await ctx.close();
  }
});

test('payment_failed while a charge is pending sends the job to payment needed and is ignored once captured; succeeded then completes it', async () => {
  const ctx = await makeBookingContext();
  try {
    const { job, intentId } = await booked(ctx);
    await acceptJob(ctx, job.id);
    await send(ctx, event('payment_intent.payment_failed', { id: intentId }));
    // Payment succeeded in our books, so the failure event for an already captured intent is not applied.
    assert.equal((await loadJobRow(ctx, job.id))!.state, 'accepted');
    await ctx.db.query("UPDATE payments SET state = 'held' WHERE job_id = $1", [job.id]); // a charge still pending at Stripe
    await send(ctx, event('payment_intent.payment_failed', { id: intentId }));
    assert.equal((await loadJobRow(ctx, job.id))!.state, 'payment_needed');
  } finally {
    await ctx.close();
  }
  const ctx2 = await makeBookingContext();
  try {
    const { job, intentId } = await booked(ctx2);
    ctx2.payments.failNext('capture');
    await acceptJob(ctx2, job.id);
    assert.equal((await loadJobRow(ctx2, job.id))!.state, 'payment_needed');
    await send(ctx2, event('payment_intent.succeeded', { id: intentId }));
    assert.equal((await loadJobRow(ctx2, job.id))!.state, 'accepted');
  } finally {
    await ctx2.close();
  }
});

test('charge.refunded records the refunded amount once and never lowers it', async () => {
  const ctx = await makeBookingContext();
  try {
    const { job, intentId } = await booked(ctx);
    await acceptJob(ctx, job.id);
    await send(ctx, event('charge.refunded', { id: 'ch_1', payment_intent: intentId, amount_refunded: 5000 }));
    await send(ctx, event('charge.refunded', { id: 'ch_1', payment_intent: intentId, amount_refunded: 3000 }));
    const row = (await ctx.db.query<{ state: string; refunded_cents: number }>('SELECT state, refunded_cents FROM payments WHERE job_id = $1', [job.id])).rows[0]!;
    assert.deepEqual(row, { state: 'refunded', refunded_cents: 5000 });
  } finally {
    await ctx.close();
  }
});

test('the daily reconcile applies what missed webhooks left behind: a capture, a cancelled hold, a refund and Mario\'s account flags', async () => {
  const ctx = await makeBookingContext();
  try {
    const { job, intentId } = await booked(ctx);
    ctx.payments.failNext('capture');
    await acceptJob(ctx, job.id); // our capture call failed...
    assert.equal((await loadJobRow(ctx, job.id))!.state, 'payment_needed');
    ctx.payments.intents.get(intentId)!.state = 'captured'; // ...but Stripe did capture, and its webhook never arrived
    const first = await reconcile(ctx);
    assert.equal(first.payments, 1);
    assert.equal((await loadJobRow(ctx, job.id))!.state, 'accepted');
    ctx.payments.intents.get(intentId)!.state = 'refunded';
    ctx.payments.intents.get(intentId)!.refundedCents = 4000;
    await reconcile(ctx);
    assert.deepEqual((await ctx.db.query('SELECT state, refunded_cents FROM payments WHERE job_id = $1', [job.id])).rows[0], { state: 'refunded', refunded_cents: 4000 });
    assert.deepEqual(await reconcile(ctx), { payments: 0, accounts: 1, failed: 0 }, 'a second run finds nothing to fix');
  } finally {
    await ctx.close();
  }
  const ctx2 = await makeBookingContext();
  try {
    const { job, intentId } = await booked(ctx2);
    ctx2.payments.intents.get(intentId)!.state = 'released'; // cancelled at Stripe, webhook missed
    await reconcile(ctx2);
    assert.equal((await loadJobRow(ctx2, job.id))!.state, 'expired');
    assert.equal(await count(ctx2, 'slots'), 0);
    const [accountId] = [...ctx2.payments.accounts.keys()];
    ctx2.payments.completeOnboarding(accountId!, { payoutsEnabled: false });
    await reconcile(ctx2);
    assert.equal((await ctx2.db.query<{ payouts_enabled: boolean }>('SELECT payouts_enabled FROM mario_accounts')).rows[0]!.payouts_enabled, false);
  } finally {
    await ctx2.close();
  }
});

test('one payment Stripe cannot answer for is counted and does not stop the rest of the daily reconcile', async () => {
  const ctx = await makeBookingContext();
  try {
    const first = await booked(ctx);
    ctx.payments.intents.delete(first.intentId); // Stripe answers "no such payment intent" for this row
    await openBooking(ctx);
    const second = await readyJob(ctx, 'b@example.test');
    const hold = await holdFirst(ctx, second, 8);
    await bookJob(ctx, second, { slotId: hold.slotId, paymentMethod: TEST_CARDS.success });
    const secondIntent = (await ctx.db.query<{ stripe_payment_intent_id: string }>('SELECT stripe_payment_intent_id FROM payments WHERE job_id = $1', [second.id])).rows[0]!.stripe_payment_intent_id;
    ctx.payments.intents.get(secondIntent)!.state = 'released'; // a cancelled hold whose webhook never arrived
    const report = await reconcile(ctx);
    assert.equal(report.failed, 1);
    assert.equal(report.payments, 1, 'the second payment is still reconciled');
    assert.equal((await loadJobRow(ctx, second.id))!.state, 'expired');
  } finally {
    await ctx.close();
  }
});

test('scheduled routes need the cron secret; deadlines and reconcile run with it', async () => {
  const ctx = await makeBookingContext();
  try {
    const call = (name: 'deadlines' | 'reconcile', auth?: string, secret = 'cron_fake') =>
      runScheduled(ctx, new Request('http://x.test/', { headers: auth ? { authorization: auth } : {} }), secret || undefined, name);
    assert.equal((await call('reconcile')).status, 401);
    assert.equal((await call('reconcile', 'Bearer wrong')).status, 401);
    assert.equal((await call('deadlines', 'Bearer cron_fake', '')).status, 401);
    const ok = await call('deadlines', 'Bearer cron_fake');
    assert.equal(ok.status, 200);
    assert.deepEqual(await ok.json(), { expired: 0, failed: 0, holdsCleared: 0 });
    assert.deepEqual(await (await call('reconcile', 'Bearer cron_fake')).json(), { payments: 0, accounts: 0, failed: 0 });
  } finally {
    await ctx.close();
  }
});
