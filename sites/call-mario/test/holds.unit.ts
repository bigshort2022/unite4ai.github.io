import { test } from 'node:test';
import assert from 'node:assert/strict';
import { holdSlot, listSlots, runDeadlines } from '../src/lib/booking/service.ts';
import { firstSlot, holdFirst, makeBookingContext, openBooking, readyJob, READY_CHECKLIST } from './booking-helpers.ts';

// Source: docs/spec.md "Availability and slots"; docs/requests.md R09: concurrent holds on one slot, exactly one wins; an expired hold frees the slot.

test('two customers holding the same slot at once: exactly one wins and the other is told to pick again', async () => {
  const ctx = await makeBookingContext();
  try {
    await openBooking(ctx);
    const a = await readyJob(ctx, 'a@example.test');
    const b = await readyJob(ctx, 'b@example.test');
    const startsAt = await firstSlot(ctx, a);
    const results = await Promise.all([holdSlot(ctx, a, startsAt), holdSlot(ctx, b, startsAt)]);
    assert.equal(results.filter((r) => r.ok).length, 1);
    const loser = results.find((r) => !r.ok)!;
    assert.equal(loser.ok === false && loser.status, 409);
    assert.equal((await ctx.db.query('SELECT 1 FROM slots')).rows.length, 1);
  } finally {
    await ctx.close();
  }
});

test('a hold on an overlapping time with a different start is refused too', async () => {
  const ctx = await makeBookingContext();
  try {
    await openBooking(ctx);
    const a = await readyJob(ctx, 'a@example.test');
    const b = await readyJob(ctx, 'b@example.test');
    const first = await holdFirst(ctx, a);
    // 30 minutes later overlaps the 90 min hold. It is not even offered while the hold stands.
    const later = new Date(new Date(first.startsAt).getTime() + 30 * 60_000).toISOString();
    assert.ok(!(await listSlots(ctx, b)).slots.some((s) => s.startsAt === later));
    const forced = await holdSlot(ctx, b, later);
    assert.equal(forced.ok, false);
  } finally {
    await ctx.close();
  }
});

test('the database rule alone refuses an overlap even when the offer list was stale', async () => {
  const ctx = await makeBookingContext();
  try {
    const marioId = await openBooking(ctx);
    const a = await readyJob(ctx, 'a@example.test');
    const hold = await holdFirst(ctx, a);
    await assert.rejects(
      ctx.db.query("INSERT INTO slots (id, mario_id, starts_at, ends_at) VALUES ('x', $1, $2::timestamptz + interval '30 minutes', $2::timestamptz + interval '120 minutes')", [marioId, hold.startsAt]),
    );
  } finally {
    await ctx.close();
  }
});

test('a hold expires after 15 minutes and frees the slot for someone else', async () => {
  const ctx = await makeBookingContext();
  try {
    await openBooking(ctx);
    const a = await readyJob(ctx, 'a@example.test');
    const b = await readyJob(ctx, 'b@example.test');
    // Index 4 is clear of the 26 h lead-time edge, which moves forward as the clock does.
    const held = await holdFirst(ctx, a, 4);
    assert.equal(new Date(held.expiresAt).getTime() - ctx.clock.now().getTime(), 15 * 60_000);
    ctx.clock.advance(14 * 60_000);
    assert.equal((await holdSlot(ctx, b, held.startsAt)).ok, false);
    ctx.clock.advance(61_000);
    assert.ok((await listSlots(ctx, b)).slots.some((s) => s.startsAt === held.startsAt));
    assert.equal((await holdSlot(ctx, b, held.startsAt)).ok, true);
    assert.equal((await ctx.db.query('SELECT 1 FROM slots')).rows.length, 1);
  } finally {
    await ctx.close();
  }
});

test('the deadlines run clears expired holds and leaves live ones', async () => {
  const ctx = await makeBookingContext();
  try {
    await openBooking(ctx);
    const a = await readyJob(ctx, 'a@example.test');
    const b = await readyJob(ctx, 'b@example.test');
    await holdFirst(ctx, a, 0);
    ctx.clock.advance(10 * 60_000);
    await holdFirst(ctx, b, 5);
    ctx.clock.advance(6 * 60_000);
    assert.equal((await runDeadlines(ctx)).holdsCleared, 1);
    assert.deepEqual((await ctx.db.query<{ job_id: string }>('SELECT job_id FROM slots')).rows.map((r) => r.job_id), [b.id]);
  } finally {
    await ctx.close();
  }
});

test('picking another time replaces the same job\'s earlier hold', async () => {
  const ctx = await makeBookingContext();
  try {
    await openBooking(ctx);
    const a = await readyJob(ctx, 'a@example.test');
    const first = await holdFirst(ctx, a, 0);
    const second = await holdFirst(ctx, a, 4);
    assert.notEqual(first.slotId, second.slotId);
    assert.deepEqual((await ctx.db.query<{ id: string }>('SELECT id FROM slots')).rows.map((r) => r.id), [second.slotId]);
  } finally {
    await ctx.close();
  }
});

test('a time the list does not offer, a locked checklist and a closed booking all refuse a hold', async () => {
  const ctx = await makeBookingContext();
  try {
    const job = await readyJob(ctx, 'a@example.test');
    const closed = await holdSlot(ctx, job, '2026-01-12T17:00:00.000Z');
    assert.equal(closed.ok === false && closed.error, 'Booking is not open yet.');
    await openBooking(ctx);
    assert.equal((await holdSlot(ctx, job, '2026-01-12T17:07:00.000Z')).ok, false);
    const incomplete = await readyJob(ctx, 'b@example.test', { ...READY_CHECKLIST, phone: undefined });
    const locked = await holdSlot(ctx, incomplete, await firstSlot(ctx, job));
    assert.equal(locked.ok === false && locked.status, 409);
    assert.ok(locked.ok === false && Array.isArray(locked.missing) && locked.missing.includes('phone'));
  } finally {
    await ctx.close();
  }
});
