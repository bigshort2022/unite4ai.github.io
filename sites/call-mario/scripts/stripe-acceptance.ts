// Runs the booking and payment flows through the real Stripe adapter against Stripe's TEST API.
// Needs STRIPE_SECRET_KEY (sk_test_ or rk_test_) and STRIPE_WEBHOOK_SECRET; ACCEPTANCE_CONNECTED_ACCOUNT is an Express test account
// that finished Stripe's hosted onboarding (without it the transfer steps are reported as skipped). Never run with a live key:
// the script and loadEnv both refuse one. Prints one JSON line per step; nothing secret is printed.
import { writeFileSync } from 'node:fs';
import { loadEnv } from '../src/lib/env.ts';
import { StripePayments } from '../src/lib/adapters/stripe-payments.ts';
import { TEST_CARDS } from '../src/lib/adapters/payments.ts';
import { stripeSignatureHeader } from '../src/lib/adapters/stripe-signature.ts';
import { saveAvailability, refreshMarioAccount, ensureMario, startOnboarding } from '../src/lib/booking/connect.ts';
import { acceptJob, bookJob, cancelByCustomer, completeJob, declineJob, listSlots, loadJobRow, holdSlot } from '../src/lib/booking/service.ts';
import { handleStripeWebhook } from '../src/lib/booking/webhooks.ts';
import { makeBookingContext, readyJob, WEEKDAYS, MARIO } from '../test/booking-helpers.ts';

const transcript: Array<Record<string, unknown>> = [];
const step = (name: string, result: 'pass' | 'fail' | 'skipped', detail: Record<string, unknown> = {}) => {
  const line = { step: name, result, ...detail };
  transcript.push(line);
  console.log(JSON.stringify(line));
  if (result === 'fail') process.exitCode = 1;
};

const key = process.env.STRIPE_SECRET_KEY ?? '';
const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET ?? 'whsec_acceptance_local';
try {
  loadEnv({ STRIPE_SECRET_KEY: 'sk_live_refused_by_guard' });
  step('guard refuses a live key', 'fail');
} catch (error) {
  step('guard refuses a live key', (error as Error).name === 'SandboxGuardError' ? 'pass' : 'fail');
}
if (!/^(sk|rk)_test_/.test(key)) {
  step('test key present', 'fail', { reason: 'STRIPE_SECRET_KEY is not a test-mode key' });
  process.exit(1);
}

const ctx = { ...(await makeBookingContext()), payments: new StripePayments({ secretKey: key, webhookSecret, live: false }) };
const slotOf = async (email: string, index: number) => {
  const job = await readyJob(ctx, email);
  const listing = await listSlots(ctx, job);
  const held = await holdSlot(ctx, job, listing.slots[index]!.startsAt);
  if (!held.ok) throw new Error(held.error);
  return { job, slotId: held.slotId };
};
const pay = async (jobId: string) => (await ctx.db.query<{ state: string; stripe_payment_intent_id: string }>('SELECT state, stripe_payment_intent_id FROM payments WHERE job_id = $1', [jobId])).rows[0];

try {
  await saveAvailability(ctx, MARIO, { windows: WEEKDAYS.map((weekday) => ({ weekday, start: '09:00', end: '17:00' })), blockedDates: [], serviceZips: ['94110'] });
  const marioId = await ensureMario(ctx, MARIO);
  const probe = await readyJob(ctx, 'probe@example.test');

  // Onboarding gating against Stripe's real account flags.
  const link = await startOnboarding(ctx, MARIO);
  await refreshMarioAccount(ctx, marioId);
  const closed = await listSlots(ctx, probe);
  step('fresh Express account keeps booking hidden', link.ok && !closed.open ? 'pass' : 'fail', { onboardingHost: link.ok ? new URL(link.url).host : null });

  const connected = process.env.ACCEPTANCE_CONNECTED_ACCOUNT;
  if (connected) await ctx.db.query('UPDATE mario_accounts SET stripe_account_id = $2 WHERE id = $1', [marioId, connected]);
  await refreshMarioAccount(ctx, marioId);
  const open = (await listSlots(ctx, probe)).open;
  if (!open) {
    // Booking cannot proceed without payouts; the card steps below need it, so record why and stop.
    step('onboarded account opens booking', connected ? 'fail' : 'skipped', { reason: connected ? 'account flags still closed' : 'no ACCEPTANCE_CONNECTED_ACCOUNT given' });
  } else {
    step('onboarded account opens booking', 'pass');

    // Stripe answers the failed-3-D-Secure card with requires_action on some API versions and a 402 on others; either way nothing books.
    for (const [name, card, reasons] of [
      ['declined card creates no booking', TEST_CARDS.declined, ['card_declined']],
      ['failed 3-D Secure creates no booking', TEST_CARDS.threeDSecureFails, ['authentication_failed', 'authentication_required']],
      ['3-D Secure challenge needed creates no booking', TEST_CARDS.threeDSecureRequired, ['authentication_required']],
    ] as const) {
      const { job, slotId } = await slotOf(`${reasons[0]}-${card}@example.test`, 10);
      const out = await bookJob(ctx, job, { slotId, paymentMethod: card });
      step(name, !out.ok && reasons.some((r) => r === out.reason) && (await loadJobRow(ctx, job.id))!.state === 'draft' ? 'pass' : 'fail', { reason: out.ok ? null : out.reason });
    }

    // A decline is not final: the same hold takes another card, and two taps on Book hold the card once.
    const retry = await slotOf('retry@example.test', 12);
    const declinedFirst = await bookJob(ctx, retry.job, { slotId: retry.slotId, paymentMethod: TEST_CARDS.declined });
    const retried = await bookJob(ctx, retry.job, { slotId: retry.slotId, paymentMethod: TEST_CARDS.success });
    step('a declined card can be replaced by another on the same hold', !declinedFirst.ok && retried.ok ? 'pass' : 'fail', { retry: retried.ok ? 'booked' : retried.error });

    const twice = await slotOf('twice@example.test', 13);
    const taps = await Promise.all([bookJob(ctx, twice.job, { slotId: twice.slotId, paymentMethod: TEST_CARDS.success }), bookJob(ctx, twice.job, { slotId: twice.slotId, paymentMethod: TEST_CARDS.success })]);
    const twiceIntent = (await pay(twice.job.id))!.stripe_payment_intent_id;
    const twiceReading = await ctx.payments.retrievePayment(twiceIntent);
    step('two taps on Book book once and keep the winner\'s hold', taps.filter((t) => t.ok).length === 1 && twiceReading.state === 'held' ? 'pass' : 'fail', { results: taps.map((t) => (t.ok ? 'booked' : t.error)), stripe: twiceReading.state });

    const a = await slotOf('success@example.test', 14);
    const booked = await bookJob(ctx, a.job, { slotId: a.slotId, paymentMethod: TEST_CARDS.success });
    const heldReading = booked.ok ? await ctx.payments.retrievePayment((await pay(a.job.id))!.stripe_payment_intent_id) : null;
    step('success card holds without charging', booked.ok && heldReading?.state === 'held' ? 'pass' : 'fail', { stripe: heldReading?.state });

    const accepted = await acceptJob(ctx, a.job.id);
    const capturedReading = await ctx.payments.retrievePayment((await pay(a.job.id))!.stripe_payment_intent_id);
    step('Mario accepting captures', accepted.ok && accepted.state === 'accepted' && capturedReading.state === 'captured' ? 'pass' : 'fail', { stripe: capturedReading.state });

    const done = await completeJob(ctx, a.job.id);
    step('completion transfers to the connected account', done.ok ? 'pass' : 'fail', { paidOutCents: done.ok ? done.paidOutCents : null, error: done.ok ? null : done.error });

    const b = await slotOf('decline@example.test', 20);
    await bookJob(ctx, b.job, { slotId: b.slotId, paymentMethod: TEST_CARDS.success });
    await declineJob(ctx, b.job.id);
    const released = await ctx.payments.retrievePayment((await pay(b.job.id))!.stripe_payment_intent_id);
    step('Mario declining releases the hold', released.state === 'released' ? 'pass' : 'fail', { stripe: released.state });

    const c = await slotOf('refund@example.test', 26);
    await bookJob(ctx, c.job, { slotId: c.slotId, paymentMethod: TEST_CARDS.success });
    await acceptJob(ctx, c.job.id);
    ctx.clock.advance(1000); // keeps the window more than 48 h away
    const cancelled = await cancelByCustomer(ctx, (await loadJobRow(ctx, c.job.id))!);
    const refunded = await ctx.payments.retrievePayment((await pay(c.job.id))!.stripe_payment_intent_id);
    step('cancel 48 h or more ahead refunds in full', cancelled.ok && cancelled.refundCents > 0 && refunded.state === 'refunded' ? 'pass' : 'fail', { stripeRefundedCents: refunded.refundedCents });

    const intentId = (await pay(a.job.id))!.stripe_payment_intent_id;
    const body = JSON.stringify({ id: `evt_acceptance_${Date.now()}`, type: 'charge.dispute.created', data: { object: { id: 'dp_acceptance', payment_intent: intentId } } });
    const header = stripeSignatureHeader(body, webhookSecret, Math.floor(ctx.clock.now().getTime() / 1000));
    const first = await handleStripeWebhook(ctx, body, header);
    const replay = await handleStripeWebhook(ctx, body, header);
    const forged = await handleStripeWebhook(ctx, body, stripeSignatureHeader(body, 'whsec_forged', Math.floor(ctx.clock.now().getTime() / 1000)));
    const flagged = (await ctx.db.query<{ payment_flags: string[] }>('SELECT payment_flags FROM jobs WHERE id = $1', [a.job.id])).rows[0]!.payment_flags;
    step('signed webhook flags the job once; replay and forgery change nothing', first.status === 200 && replay.body.duplicate === true && forged.status === 400 && flagged.length === 1 ? 'pass' : 'fail', { flags: flagged });

    // Stripe's own recorded events for this run's intents, with their real payload fields, signed here with the local secret
    // because Stripe delivers to a public endpoint this script does not have. The transcript says so.
    const mine = new Set((await ctx.db.query<{ stripe_payment_intent_id: string }>('SELECT stripe_payment_intent_id FROM payments')).rows.map((r) => r.stripe_payment_intent_id));
    const wanted = new Set(['charge.refunded', 'payment_intent.canceled']);
    let recorded: Array<{ id: string; type: string; data: { object: { id?: string; payment_intent?: string } } }> = [];
    for (let attempt = 0; attempt < 10 && recorded.length === 0; attempt++) {
      if (attempt > 0) await new Promise((r) => setTimeout(r, 2000));
      const res = await fetch('https://api.stripe.com/v1/events?limit=100', { headers: { authorization: `Bearer ${key}` } });
      const listing = (await res.json()) as { data?: typeof recorded };
      recorded = (listing.data ?? []).filter((e) => wanted.has(e.type) && mine.has(e.data.object.payment_intent ?? e.data.object.id ?? ''));
    }
    // Put each referenced payment back to the state before the event, so the replay has to move it by reading Stripe's own fields.
    const intentOf = (e: (typeof recorded)[number]) => (e.type === 'charge.refunded' ? e.data.object.payment_intent : e.data.object.id)!;
    for (const e of recorded) {
      if (e.type === 'charge.refunded') await ctx.db.query("UPDATE payments SET state = 'captured', refunded_cents = 0 WHERE stripe_payment_intent_id = $1", [intentOf(e)]);
      else await ctx.db.query("UPDATE payments SET state = 'held' WHERE stripe_payment_intent_id = $1", [intentOf(e)]);
    }
    const statuses: number[] = [];
    for (const event of recorded) {
      const raw = JSON.stringify(event);
      statuses.push((await handleStripeWebhook(ctx, raw, stripeSignatureHeader(raw, webhookSecret, Math.floor(ctx.clock.now().getTime() / 1000)))).status);
    }
    let moved = recorded.length > 0;
    for (const e of recorded) {
      const row = (await ctx.db.query<{ state: string; refunded_cents: number }>('SELECT state, refunded_cents FROM payments WHERE stripe_payment_intent_id = $1', [intentOf(e)])).rows[0];
      const amount = (e.data.object as { amount_refunded?: number }).amount_refunded;
      moved &&= e.type === 'charge.refunded' ? row?.state === 'refunded' && row.refunded_cents === amount : row?.state === 'released';
    }
    step('Stripe-recorded events replayed through the handler (signed locally, not delivered by Stripe)', moved && statuses.every((s) => s === 200) ? 'pass' : 'fail', { events: recorded.map((e) => e.type), statuses, moved });
  }
} finally {
  await ctx.close();
  if (process.env.ACCEPTANCE_OUT) writeFileSync(process.env.ACCEPTANCE_OUT, `${transcript.map((l) => JSON.stringify(l)).join('\n')}\n`);
}
