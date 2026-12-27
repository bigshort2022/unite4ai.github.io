import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TEST_CARDS } from '../src/lib/adapters/payments.ts';
import { acceptJob, bookJob, cancelByCustomer, completeJob, cancelByMario, holdSlot, listSlots, loadJobRow, rescheduleJob } from '../src/lib/booking/service.ts';
import { PRICE_LIST } from '../src/lib/booking/config.ts';
import { holdFirst, makeBookingContext, openBooking, readyJob, type TestContext } from './booking-helpers.ts';

// Source: the captain's cancellation rules: free until 48 h before the window, late fee from config after, full refund when Mario
// cancels or finds the wall unsafe, one free reschedule 48 h ahead; docs/spec.md "Cancellation"; docs/requests.md R12.

/** Books the slot at `index` (the list is sorted by time, so a high index is far ahead) and optionally has Mario accept. */
async function bookAt(ctx: TestContext, index: number, accept: boolean) {
  await openBooking(ctx);
  const job = await readyJob(ctx, 'a@example.test');
  const hold = await holdFirst(ctx, job, index);
  const result = await bookJob(ctx, job, { slotId: hold.slotId, paymentMethod: TEST_CARDS.success });
  assert.ok(result.ok);
  if (accept) await acceptJob(ctx, job.id);
  return { job: (await loadJobRow(ctx, job.id))!, hold };
}

const intent = (ctx: TestContext) => [...ctx.payments.intents.values()][0]!;
const payment = async (ctx: TestContext, jobId: string) => (await ctx.db.query<{ state: string; refunded_cents: number; fee_cents: number }>('SELECT state, refunded_cents, fee_cents FROM payments WHERE job_id = $1', [jobId])).rows[0]!;
const slots = async (ctx: TestContext) => (await ctx.db.query('SELECT 1 FROM slots')).rows.length;
const hoursBefore = (ctx: TestContext, startsAt: string, hours: number) => ctx.clock.advance(new Date(startsAt).getTime() - ctx.clock.now().getTime() - hours * 3_600_000);

test('cancelling before Mario answers releases the hold: no charge at any time', async () => {
  const ctx = await makeBookingContext();
  try {
    const { job } = await bookAt(ctx, 4, false);
    const out = await cancelByCustomer(ctx, job);
    assert.deepEqual(out.ok && [out.refundCents, out.feeCents], [0, 0]);
    assert.equal(intent(ctx).state, 'released');
    assert.equal((await loadJobRow(ctx, job.id))!.state, 'cancelled');
    assert.equal(await slots(ctx), 0);
  } finally {
    await ctx.close();
  }
});

test('cancelling an accepted job 48 h or more ahead refunds everything', async () => {
  const ctx = await makeBookingContext();
  try {
    const { job, hold } = await bookAt(ctx, 4, true);
    hoursBefore(ctx, hold.startsAt, 48);
    const out = await cancelByCustomer(ctx, job);
    assert.deepEqual(out.ok && [out.refundCents, out.feeCents], [11900, 0]);
    assert.deepEqual([intent(ctx).state, intent(ctx).refundedCents], ['refunded', 11900]);
    assert.deepEqual(await payment(ctx, job.id), { state: 'refunded', refunded_cents: 11900, fee_cents: 0 });
    assert.equal(await slots(ctx), 0);
  } finally {
    await ctx.close();
  }
});

test('cancelling inside 48 h keeps the late fee from config and refunds the rest', async () => {
  const ctx = await makeBookingContext();
  const config = PRICE_LIST as { lateFeeCents: number };
  const original = config.lateFeeCents;
  config.lateFeeCents = 2500;
  try {
    const { job, hold } = await bookAt(ctx, 4, true);
    hoursBefore(ctx, hold.startsAt, 47);
    const out = await cancelByCustomer(ctx, job);
    assert.deepEqual(out.ok && [out.refundCents, out.feeCents], [11900 - 2500, 2500]);
    assert.deepEqual(await payment(ctx, job.id), { state: 'refunded', refunded_cents: 9400, fee_cents: 2500 });
  } finally {
    config.lateFeeCents = original;
    await ctx.close();
  }
});

test('with the placeholder $0 late fee, cancelling inside 48 h still refunds in full', async () => {
  const ctx = await makeBookingContext();
  try {
    const { job, hold } = await bookAt(ctx, 4, true);
    hoursBefore(ctx, hold.startsAt, 5);
    const out = await cancelByCustomer(ctx, job);
    assert.deepEqual(out.ok && [out.refundCents, out.feeCents], [11900, 0]);
  } finally {
    await ctx.close();
  }
});

test('a late fee as large as the job refunds nothing and leaves the payment captured', async () => {
  const ctx = await makeBookingContext();
  const config = PRICE_LIST as { lateFeeCents: number };
  config.lateFeeCents = 50000;
  try {
    const { job, hold } = await bookAt(ctx, 4, true);
    hoursBefore(ctx, hold.startsAt, 2);
    const out = await cancelByCustomer(ctx, job);
    assert.deepEqual(out.ok && [out.refundCents, out.feeCents], [0, 11900]);
    assert.equal(intent(ctx).state, 'captured');
    assert.deepEqual(await payment(ctx, job.id), { state: 'captured', refunded_cents: 0, fee_cents: 11900 });
  } finally {
    config.lateFeeCents = 0;
    await ctx.close();
  }
});

test('once the window has started the customer cannot cancel; completed and cancelled jobs cannot be cancelled again', async () => {
  const ctx = await makeBookingContext();
  try {
    const { job, hold } = await bookAt(ctx, 4, true);
    hoursBefore(ctx, hold.startsAt, -1);
    assert.equal((await cancelByCustomer(ctx, job)).ok, false);
  } finally {
    await ctx.close();
  }
  const ctx2 = await makeBookingContext();
  try {
    const { job } = await bookAt(ctx2, 4, true);
    assert.equal((await cancelByCustomer(ctx2, job)).ok, true);
    assert.equal((await cancelByCustomer(ctx2, (await loadJobRow(ctx2, job.id))!)).ok, false);
  } finally {
    await ctx2.close();
  }
  const ctx3 = await makeBookingContext();
  try {
    const { job } = await bookAt(ctx3, 4, true);
    assert.equal((await completeJob(ctx3, job.id)).ok, true);
    assert.equal((await cancelByCustomer(ctx3, (await loadJobRow(ctx3, job.id))!)).ok, false);
    assert.equal((await loadJobRow(ctx3, job.id))!.state, 'completed');
  } finally {
    await ctx3.close();
  }
});

test('a refund that fails at Stripe leaves the job accepted and the slot kept', async () => {
  const ctx = await makeBookingContext();
  try {
    const { job } = await bookAt(ctx, 4, true);
    ctx.payments.failNext('refund');
    await assert.rejects(cancelByCustomer(ctx, job));
    assert.equal((await loadJobRow(ctx, job.id))!.state, 'accepted');
    assert.equal(await slots(ctx), 1);
    assert.equal((await cancelByCustomer(ctx, job)).ok, true);
  } finally {
    await ctx.close();
  }
});

test('Mario cancelling an accepted job, even inside 48 h, refunds the customer in full', async () => {
  const ctx = await makeBookingContext();
  const config = PRICE_LIST as { lateFeeCents: number };
  config.lateFeeCents = 2500;
  try {
    const { job, hold } = await bookAt(ctx, 4, true);
    hoursBefore(ctx, hold.startsAt, 3);
    const out = await cancelByMario(ctx, job.id, 'unavailable');
    assert.deepEqual(out.ok && [out.refundCents, out.feeCents], [11900, 0]);
    assert.deepEqual(await payment(ctx, job.id), { state: 'refunded', refunded_cents: 11900, fee_cents: 0 });
    const row = await ctx.db.query<{ cancelled_by: string }>('SELECT cancelled_by FROM jobs WHERE id = $1', [job.id]);
    assert.equal(row.rows[0]!.cancelled_by, 'mario');
    assert.ok((await ctx.db.query<{ kind: string }>('SELECT kind FROM outbox WHERE audience = $1', ['customer'])).rows.some((r) => r.kind === 'mario_cancelled_refund'));
  } finally {
    config.lateFeeCents = 0;
    await ctx.close();
  }
});

test('Mario finding the wall unsafe on site refunds in full and tells the customer why; before accepting it releases the hold', async () => {
  const ctx = await makeBookingContext();
  try {
    const { job, hold } = await bookAt(ctx, 4, true);
    hoursBefore(ctx, hold.startsAt, -1); // on site, the window has started
    const out = await cancelByMario(ctx, job.id, 'unsafe-wall');
    assert.equal(out.ok && out.refundCents, 11900);
    assert.ok((await ctx.db.query<{ kind: string }>("SELECT kind FROM outbox WHERE audience = 'customer'")).rows.some((r) => r.kind === 'mario_unsafe_refund'));
  } finally {
    await ctx.close();
  }
  const ctx2 = await makeBookingContext();
  try {
    const { job } = await bookAt(ctx2, 4, false);
    const out = await cancelByMario(ctx2, job.id, 'unavailable');
    assert.equal(out.ok, true);
    assert.equal(intent(ctx2).state, 'released');
  } finally {
    await ctx2.close();
  }
});

test('one free reschedule 48 h ahead moves the booking, keeps the payment and frees the old time; a second is refused', async () => {
  const ctx = await makeBookingContext();
  try {
    const { job, hold } = await bookAt(ctx, 30, true);
    const next = await holdFirst(ctx, job, 40);
    const moved = await rescheduleJob(ctx, job, next.slotId);
    assert.equal(moved.ok && moved.windowStart, next.startsAt);
    const row = (await loadJobRow(ctx, job.id))!;
    assert.deepEqual([new Date(row.window_start!).toISOString(), row.state, row.reschedules], [next.startsAt, 'accepted', 1]);
    assert.deepEqual((await ctx.db.query<{ id: string }>('SELECT id FROM slots')).rows.map((r) => r.id), [next.slotId]);
    assert.ok((await listSlots(ctx, row)).slots.some((s) => s.startsAt === hold.startsAt), 'the old time is offered again');
    assert.equal(intent(ctx).state, 'captured');
    const again = await holdSlot(ctx, row, (await listSlots(ctx, row)).slots[50]!.startsAt);
    assert.ok(again.ok);
    const second = await rescheduleJob(ctx, row, again.ok ? again.slotId : '');
    assert.equal(second.ok, false);
    assert.equal((await loadJobRow(ctx, job.id))!.window_start && new Date((await loadJobRow(ctx, job.id))!.window_start!).toISOString(), next.startsAt);
  } finally {
    await ctx.close();
  }
});

test('rescheduling inside 48 h of the window, or onto a hold that lapsed, is refused and costs no reschedule', async () => {
  const ctx = await makeBookingContext();
  try {
    const { job } = await bookAt(ctx, 30, true);
    const next = await holdFirst(ctx, job, 40);
    ctx.clock.advance(16 * 60_000);
    assert.equal((await rescheduleJob(ctx, job, next.slotId)).ok, false);
    assert.equal((await loadJobRow(ctx, job.id))!.reschedules, 0);
    const fresh = await holdFirst(ctx, job, 40);
    hoursBefore(ctx, (await loadJobRow(ctx, job.id))!.window_start!, 47);
    assert.equal((await rescheduleJob(ctx, job, fresh.slotId)).ok, false);
    assert.equal((await loadJobRow(ctx, job.id))!.reschedules, 0);
  } finally {
    await ctx.close();
  }
});
