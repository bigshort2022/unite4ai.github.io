import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TEST_CARDS } from '../src/lib/adapters/payments.ts';
import { acceptJob, bookJob, cancelByCustomer, completeJob, declineJob, loadJobRow, payAgain, runDeadlines } from '../src/lib/booking/service.ts';
import { holdFirst, makeBookingContext, openBooking, readyJob, type TestContext } from './booking-helpers.ts';

// Source: the captain's payment answer (hold at booking, charge when Mario accepts within 24 h, pay him on completion);
// docs/spec.md "Payments" and "Alerts"; docs/requests.md R11 and R12.

async function booked(ctx: TestContext, email = 'a@example.test') {
  await openBooking(ctx);
  const job = await readyJob(ctx, email);
  const hold = await holdFirst(ctx, job, 4);
  const result = await bookJob(ctx, job, { slotId: hold.slotId, paymentMethod: TEST_CARDS.success });
  assert.ok(result.ok, result.ok ? '' : result.error);
  return { job, hold, result };
}

const state = async (ctx: TestContext, jobId: string) => (await loadJobRow(ctx, jobId))!.state;
const payment = async (ctx: TestContext, jobId: string) => (await ctx.db.query<{ state: string; stripe_payment_intent_id: string }>('SELECT state, stripe_payment_intent_id FROM payments WHERE job_id = $1', [jobId])).rows[0];
const outbox = async (ctx: TestContext, jobId: string) => (await ctx.db.query<{ audience: string; kind: string; channel: string }>('SELECT audience, kind, channel FROM outbox WHERE job_id = $1 ORDER BY id', [jobId])).rows;

test('a successful card hold books the slot, charges nothing and alerts Mario by text and email', async () => {
  const ctx = await makeBookingContext();
  try {
    const { job, hold, result } = await booked(ctx);
    assert.equal(result.ok && result.amountCents, 11900);
    const row = (await loadJobRow(ctx, job.id))!;
    assert.equal(row.state, 'held');
    assert.equal(row.window_start && new Date(row.window_start).toISOString(), hold.startsAt);
    assert.equal(new Date(row.accept_by!).getTime() - ctx.clock.now().getTime(), 24 * 3_600_000);
    const pay = (await payment(ctx, job.id))!;
    assert.equal(pay.state, 'held');
    assert.equal(ctx.payments.intents.get(pay.stripe_payment_intent_id)?.state, 'held');
    const forMario = (await outbox(ctx, job.id)).filter((o) => o.audience === 'mario' && o.kind === 'mario_new_job');
    assert.deepEqual(forMario.map((o) => o.channel).sort(), ['email', 'sms']);
    // The hold is now a booking: it no longer expires and no longer offers the time to anyone else.
    assert.equal((await ctx.db.query<{ hold_expires_at: string | null }>('SELECT hold_expires_at FROM slots')).rows[0]!.hold_expires_at, null);
  } finally {
    await ctx.close();
  }
});

test('a declined card and a failed 3-D Secure book nothing; the hold stays so the customer can retry', async () => {
  for (const [card, reason] of [[TEST_CARDS.declined, 'card_declined'], [TEST_CARDS.threeDSecureFails, 'authentication_failed'], [TEST_CARDS.threeDSecureRequired, 'authentication_required']] as const) {
    const ctx = await makeBookingContext();
    try {
      await openBooking(ctx);
      const job = await readyJob(ctx, 'a@example.test');
      const hold = await holdFirst(ctx, job, 4);
      const result = await bookJob(ctx, job, { slotId: hold.slotId, paymentMethod: card });
      assert.equal(result.ok, false);
      assert.equal(result.ok === false && result.status, 402);
      assert.equal(result.ok === false && result.reason, reason);
      assert.equal(await state(ctx, job.id), 'draft');
      assert.equal(await payment(ctx, job.id), undefined);
      assert.equal(ctx.payments.intents.size, 0);
      assert.equal((await outbox(ctx, job.id)).length, 0);
      const retry = await bookJob(ctx, job, { slotId: hold.slotId, paymentMethod: TEST_CARDS.success });
      assert.equal(retry.ok, true);
    } finally {
      await ctx.close();
    }
  }
});

test('booking after the 15 minute hold lapsed is refused and no authorization is left on the card', async () => {
  const ctx = await makeBookingContext();
  try {
    await openBooking(ctx);
    const job = await readyJob(ctx, 'a@example.test');
    const hold = await holdFirst(ctx, job, 4);
    ctx.clock.advance(16 * 60_000);
    const result = await bookJob(ctx, job, { slotId: hold.slotId, paymentMethod: TEST_CARDS.success });
    assert.equal(result.ok, false);
    assert.equal(ctx.payments.intents.size, 0);
  } finally {
    await ctx.close();
  }
});

test('a hold that lapses during the card step releases the new authorization', async () => {
  const ctx = await makeBookingContext();
  try {
    await openBooking(ctx);
    const job = await readyJob(ctx, 'a@example.test');
    const hold = await holdFirst(ctx, job, 4);
    // The card step takes long enough for the hold to lapse after the first check passed.
    const realHold = ctx.payments.hold.bind(ctx.payments);
    ctx.payments.hold = async (input) => {
      const out = await realHold(input);
      ctx.clock.advance(16 * 60_000);
      return out;
    };
    const result = await bookJob(ctx, job, { slotId: hold.slotId, paymentMethod: TEST_CARDS.success });
    assert.equal(result.ok, false);
    assert.deepEqual([...ctx.payments.intents.values()].map((i) => i.state), ['released']);
    assert.equal(await state(ctx, job.id), 'draft');
  } finally {
    await ctx.close();
  }
});

test('clicking Book twice books once and leaves one authorization', async () => {
  const ctx = await makeBookingContext();
  try {
    await openBooking(ctx);
    const job = await readyJob(ctx, 'a@example.test');
    const hold = await holdFirst(ctx, job, 4);
    const results = await Promise.all([1, 2].map(() => bookJob(ctx, job, { slotId: hold.slotId, paymentMethod: TEST_CARDS.success })));
    assert.equal(results.filter((r) => r.ok).length, 1);
    assert.deepEqual([...ctx.payments.intents.values()].map((i) => i.state).sort(), ['held', 'released']);
    assert.equal((await ctx.db.query('SELECT 1 FROM payments')).rows.length, 1);
  } finally {
    await ctx.close();
  }
});

test('the gate stays locked: a job with a missing item cannot book', async () => {
  const ctx = await makeBookingContext();
  try {
    await openBooking(ctx);
    const job = await readyJob(ctx, 'a@example.test');
    const hold = await holdFirst(ctx, job, 4);
    await ctx.db.query("UPDATE jobs SET checklist = checklist - 'phone' WHERE id = $1", [job.id]);
    const locked = (await loadJobRow(ctx, job.id))!;
    assert.equal((await bookJob(ctx, locked, { slotId: hold.slotId, paymentMethod: TEST_CARDS.success })).ok, false);
    assert.equal(ctx.payments.intents.size, 0);
  } finally {
    await ctx.close();
  }
});

test('Mario accepting charges the held card once', async () => {
  const ctx = await makeBookingContext();
  try {
    const { job } = await booked(ctx);
    const result = await acceptJob(ctx, job.id);
    assert.deepEqual(result.ok && result.state, 'accepted');
    assert.equal((await payment(ctx, job.id))?.state, 'captured');
    assert.equal([...ctx.payments.intents.values()][0]?.state, 'captured');
    assert.equal((await acceptJob(ctx, job.id)).ok, false);
    assert.ok((await outbox(ctx, job.id)).some((o) => o.audience === 'customer' && o.kind === 'job_accepted'));
  } finally {
    await ctx.close();
  }
});

test('a failed charge moves the job to payment needed; paying again with a new card finishes it', async () => {
  const ctx = await makeBookingContext();
  try {
    const { job } = await booked(ctx);
    ctx.payments.failNext('capture');
    const result = await acceptJob(ctx, job.id);
    assert.equal(result.ok && result.state, 'payment_needed');
    assert.equal(await state(ctx, job.id), 'payment_needed');
    assert.ok((await outbox(ctx, job.id)).some((o) => o.kind === 'payment_needed' && o.audience === 'customer'));
    const row = (await loadJobRow(ctx, job.id))!;
    assert.equal((await payAgain(ctx, row, TEST_CARDS.declined)).ok, false);
    assert.equal(await state(ctx, job.id), 'payment_needed');
    assert.equal((await payAgain(ctx, row, TEST_CARDS.success)).ok, true);
    assert.equal(await state(ctx, job.id), 'accepted');
    assert.equal((await payment(ctx, job.id))?.state, 'captured');
    assert.deepEqual([...ctx.payments.intents.values()].map((i) => i.state).sort(), ['captured', 'released']);
  } finally {
    await ctx.close();
  }
});

test('Mario declining releases the hold with no charge and frees the slot', async () => {
  const ctx = await makeBookingContext();
  try {
    const { job } = await booked(ctx);
    assert.equal((await declineJob(ctx, job.id)).ok, true);
    assert.equal(await state(ctx, job.id), 'declined');
    assert.equal((await payment(ctx, job.id))?.state, 'released');
    assert.equal([...ctx.payments.intents.values()][0]?.state, 'released');
    assert.equal((await ctx.db.query('SELECT 1 FROM slots')).rows.length, 0);
    assert.ok((await outbox(ctx, job.id)).some((o) => o.kind === 'declined_offer_new_slots'));
  } finally {
    await ctx.close();
  }
});

test('no reply in 24 hours releases the hold and offers new slots; before 24 hours nothing happens', async () => {
  const ctx = await makeBookingContext();
  try {
    const { job } = await booked(ctx);
    ctx.clock.advance(24 * 3_600_000 - 1000);
    assert.deepEqual(await runDeadlines(ctx), { expired: 0, failed: 0, holdsCleared: 0 });
    ctx.clock.advance(2000);
    assert.equal((await acceptJob(ctx, job.id)).ok, false, 'accept is refused once the deadline has passed');
    assert.deepEqual(await runDeadlines(ctx), { expired: 1, failed: 0, holdsCleared: 0 });
    assert.equal(await state(ctx, job.id), 'expired');
    assert.equal((await payment(ctx, job.id))?.state, 'released');
    assert.equal([...ctx.payments.intents.values()][0]?.state, 'released');
    assert.equal((await ctx.db.query('SELECT 1 FROM slots')).rows.length, 0);
    assert.ok((await outbox(ctx, job.id)).some((o) => o.kind === 'declined_offer_new_slots'));
    assert.deepEqual(await runDeadlines(ctx), { expired: 0, failed: 0, holdsCleared: 0 });
  } finally {
    await ctx.close();
  }
});

test('a release that fails at Stripe leaves the job held so the next run tries again', async () => {
  const ctx = await makeBookingContext();
  try {
    const { job } = await booked(ctx);
    ctx.clock.advance(25 * 3_600_000);
    ctx.payments.failNext('release');
    assert.deepEqual(await runDeadlines(ctx), { expired: 0, failed: 1, holdsCleared: 0 });
    assert.equal(await state(ctx, job.id), 'held');
    assert.deepEqual(await runDeadlines(ctx), { expired: 1, failed: 0, holdsCleared: 0 });
    assert.equal(await state(ctx, job.id), 'expired');
  } finally {
    await ctx.close();
  }
});

test('completing the job pays Mario\'s connected account the captured amount; only an accepted job completes', async () => {
  const ctx = await makeBookingContext();
  try {
    const { job } = await booked(ctx);
    assert.equal((await completeJob(ctx, job.id)).ok, false, 'not accepted yet');
    await acceptJob(ctx, job.id);
    const done = await completeJob(ctx, job.id);
    assert.equal(done.ok && done.paidOutCents, 11900);
    const intent = [...ctx.payments.intents.values()][0]!;
    assert.equal(intent.state, 'paid_out');
    assert.ok(intent.transferredTo?.startsWith('acct_fake_'));
    assert.equal(await state(ctx, job.id), 'completed');
    assert.equal((await payment(ctx, job.id))?.state, 'paid_out');
    assert.equal((await completeJob(ctx, job.id)).ok, false, 'a second completion pays nothing');
  } finally {
    await ctx.close();
  }
});

test('a transfer that fails leaves the job accepted so completion can be retried', async () => {
  const ctx = await makeBookingContext();
  try {
    const { job } = await booked(ctx);
    await acceptJob(ctx, job.id);
    ctx.payments.failNext('transfer');
    await assert.rejects(completeJob(ctx, job.id));
    assert.equal(await state(ctx, job.id), 'accepted');
    assert.equal((await completeJob(ctx, job.id)).ok, true);
  } finally {
    await ctx.close();
  }
});

test('the app never stores card or bank details: no such column exists in any table', async () => {
  const ctx = await makeBookingContext();
  try {
    const { rows } = await ctx.db.query<{ table_name: string; column_name: string }>("SELECT table_name, column_name FROM information_schema.columns WHERE table_schema = 'public'");
    const risky = rows.filter((r) => /card|bank|iban|routing|pan$|cvc|cvv|ssn|tax_id|dob|birth/i.test(r.column_name));
    assert.deepEqual(risky, []);
  } finally {
    await ctx.close();
  }
});

test('two pay-again requests at once charge once: the claim lets one through and the loser charges nothing', async () => {
  const ctx = await makeBookingContext();
  try {
    const { job } = await booked(ctx);
    ctx.payments.failNext('capture');
    await acceptJob(ctx, job.id);
    const row = (await loadJobRow(ctx, job.id))!;
    const results = await Promise.all([payAgain(ctx, row, TEST_CARDS.success), payAgain(ctx, row, TEST_CARDS.success)]);
    assert.deepEqual(results.map((r) => r.ok).sort(), [false, true]);
    assert.equal([...ctx.payments.intents.values()].filter((i) => i.state === 'captured').length, 1);
    assert.equal(await state(ctx, job.id), 'accepted');
  } finally {
    await ctx.close();
  }
});

test('a cancel whose release fails leaves a payment-needed job payment needed, not waiting for Mario', async () => {
  const ctx = await makeBookingContext();
  try {
    const { job } = await booked(ctx);
    ctx.payments.failNext('capture');
    await acceptJob(ctx, job.id);
    ctx.payments.failNext('release');
    await assert.rejects(cancelByCustomer(ctx, (await loadJobRow(ctx, job.id))!));
    assert.equal(await state(ctx, job.id), 'payment_needed');
  } finally {
    await ctx.close();
  }
});

test('after Mario declines, the customer can hold and book a new time; the job keeps one payment row', async () => {
  const ctx = await makeBookingContext();
  try {
    const { job } = await booked(ctx);
    await declineJob(ctx, job.id);
    const again = await holdFirst(ctx, (await loadJobRow(ctx, job.id))!, 6);
    const result = await bookJob(ctx, (await loadJobRow(ctx, job.id))!, { slotId: again.slotId, paymentMethod: TEST_CARDS.success });
    assert.ok(result.ok, result.ok ? '' : result.error);
    assert.equal(await state(ctx, job.id), 'held');
    const rows = (await ctx.db.query<{ state: string; stripe_payment_intent_id: string }>('SELECT state, stripe_payment_intent_id FROM payments WHERE job_id = $1', [job.id])).rows;
    assert.equal(rows.length, 1);
    assert.equal(rows[0]!.state, 'held');
    assert.equal(ctx.payments.intents.get(rows[0]!.stripe_payment_intent_id)?.state, 'held');
    assert.ok(await acceptJob(ctx, job.id));
    assert.equal(await state(ctx, job.id), 'accepted');
  } finally {
    await ctx.close();
  }
});

test('after the 24 h deadline expires a job, the customer can book again', async () => {
  const ctx = await makeBookingContext();
  try {
    const { job } = await booked(ctx);
    ctx.clock.advance(25 * 3_600_000);
    await runDeadlines(ctx);
    assert.equal(await state(ctx, job.id), 'expired');
    const row = (await loadJobRow(ctx, job.id))!;
    const again = await holdFirst(ctx, row, 6);
    assert.ok((await bookJob(ctx, row, { slotId: again.slotId, paymentMethod: TEST_CARDS.success })).ok);
    assert.equal(await state(ctx, job.id), 'held');
  } finally {
    await ctx.close();
  }
});
