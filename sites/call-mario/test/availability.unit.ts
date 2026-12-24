import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateSlots, zonedInstant, type SlotRequest } from '../src/lib/booking/availability.ts';
import { estimateDifficulty } from '../src/lib/booking/duration.ts';
import { quoteFor } from '../src/lib/booking/quote.ts';
import { listSlots } from '../src/lib/booking/service.ts';
import { saveAvailability } from '../src/lib/booking/connect.ts';
import { MARIO, makeBookingContext, openBooking, READY_CHECKLIST, readyJob } from './booking-helpers.ts';

// Source: docs/spec.md "Availability and slots", "Difficulty (1-5) and duration", "Prices"; docs/requests.md R08 and R10.

const NOW = new Date('2026-01-05T17:00:00Z'); // Monday 09:00 in Los Angeles
const base: SlotRequest = {
  windows: [{ weekday: 2, startMinute: 9 * 60, endMinute: 17 * 60 }], // Tuesdays 09:00-17:00
  blockedDates: [],
  serviceZips: ['94110'],
  zip: '94110',
  durationMinutes: 180,
  timezone: 'America/Los_Angeles',
  now: new Date('2026-01-04T17:00:00Z'), // Sunday, so Tuesday's whole window is past the lead time
  busy: [],
};

test('a window is an arrival window: a 3 h job may start any 30 min step from 09:00 to 16:30 and run past 17:00', () => {
  const tuesday = generateSlots(base).filter((s) => s.start.toISOString() < '2026-01-07T08:00:00Z'); // Tuesday local, which spills past midnight UTC
  assert.equal(tuesday.length, 16);
  assert.ok(tuesday.every((s) => s.end.getTime() - s.start.getTime() === 3 * 3_600_000));
  assert.equal(tuesday[0]!.start.toISOString(), '2026-01-06T17:00:00.000Z');
  assert.equal(tuesday.at(-1)!.start.toISOString(), '2026-01-07T00:30:00.000Z'); // 16:30 local
  assert.equal(tuesday.at(-1)!.end.toISOString(), '2026-01-07T03:30:00.000Z'); // ends 19:30 local
});

test('a narrow 08:00-10:00 window still offers a 3 h job its four arrival times', () => {
  const narrow = generateSlots({ ...base, windows: [{ weekday: 2, startMinute: 8 * 60, endMinute: 10 * 60 }] }).filter((s) => s.start.toISOString().startsWith('2026-01-06'));
  assert.equal(narrow.length, 4);
});

test('a ZIP outside the service list gets no slots', () => {
  assert.deepEqual(generateSlots({ ...base, zip: '10001' }), []);
});

test('a blocked local date is skipped and its neighbours are not', () => {
  const days = new Set(generateSlots({ ...base, blockedDates: ['2026-01-13'] }).map((s) => s.start.toISOString().slice(0, 10)));
  assert.ok(!days.has('2026-01-13'));
  assert.ok(days.has('2026-01-06') && days.has('2026-01-20'));
});

test('nothing starts inside the 26 h lead time', () => {
  const soon = generateSlots({ ...base, windows: [{ weekday: 1, startMinute: 9 * 60, endMinute: 17 * 60 }], now: NOW });
  // Monday 2026-01-05 is today: no slot; next Monday 2026-01-12 is the first
  assert.equal(soon[0]!.start.toISOString(), '2026-01-12T17:00:00.000Z');
});

test('busy time removes every slot it overlaps, including ones with a different start', () => {
  const busy = [{ start: new Date('2026-01-06T20:00:00Z'), end: new Date('2026-01-06T23:00:00Z') }]; // 12:00-15:00 local
  const starts = generateSlots({ ...base, busy }).map((s) => s.start.toISOString());
  assert.ok(!starts.includes('2026-01-06T19:30:00.000Z')); // 11:30-14:30 overlaps
  assert.ok(!starts.includes('2026-01-06T22:00:00.000Z')); // 14:00-17:00 overlaps
  assert.ok(starts.includes('2026-01-06T17:00:00.000Z')); // 09:00-12:00 touches only at the edge
});

test('window times follow the local clock across a daylight-saving change', () => {
  assert.equal(zonedInstant('2026-03-07', 9 * 60, 'America/Los_Angeles').toISOString(), '2026-03-07T17:00:00.000Z');
  assert.equal(zonedInstant('2026-03-08', 9 * 60, 'America/Los_Angeles').toISOString(), '2026-03-08T16:00:00.000Z');
});

test('difficulty and duration follow the spec table; brick above a fireplace with in-wall power scores 5', () => {
  assert.deepEqual(estimateDifficulty(READY_CHECKLIST), { score: 1, durationMinutes: 90 });
  const hard = { ...READY_CHECKLIST, wallMaterial: 'brick' as const, aboveFireplace: true, cablePlan: 'in-wall-kit' as const };
  assert.deepEqual(estimateDifficulty(hard), { score: 5, durationMinutes: 60 + 150 + 45 });
  const big = { ...READY_CHECKLIST, tv: { ...READY_CHECKLIST.tv!, diagonalIn: 75 }, mount: { type: 'full-motion' as const, ratingLb: 100 }, wallMaterial: 'plaster' as const };
  assert.equal(estimateDifficulty(big).score, 4);
  assert.equal(estimateDifficulty({ ...READY_CHECKLIST, wallMaterial: 'unsure' }).score, 2);
});

test('a job placed above 8 ft adds a difficulty point', () => {
  const high = { ...READY_CHECKLIST, floorY: 1400 }; // center at (1400-400)/10 = 100 in
  assert.equal(estimateDifficulty(high).score, 2);
  assert.equal(estimateDifficulty({ ...READY_CHECKLIST, floorY: 1200 }).score, 1); // 80 in
});

test('the quote is a fixed price by TV size plus add-ons from the price list', () => {
  assert.deepEqual(quoteFor(READY_CHECKLIST)?.lines, [{ label: 'TV 44-55 in', cents: 11900 }]);
  const full = quoteFor({ ...READY_CHECKLIST, tv: { diagonalIn: 77 }, wallMaterial: 'tile', aboveFireplace: true, cablePlan: 'in-wall-kit', mount: { marioBrings: true } })!;
  assert.equal(full.totalCents, 19900 + 5000 + 7500 + 12500 + 4000);
  assert.equal(full.placeholder, true);
  assert.equal(quoteFor({}), null);
});

test('listSlots sizes slots by the job, hides everything outside the ZIP list and until payouts are enabled', async () => {
  const ctx = await makeBookingContext();
  try {
    const job = await readyJob(ctx, 'a@example.test');
    assert.deepEqual((await listSlots(ctx, job)).open, false);
    await openBooking(ctx);
    const listing = await listSlots(ctx, job);
    assert.equal(listing.open, true);
    assert.equal(listing.durationMinutes, 90);
    assert.ok(listing.slots.length > 0);
    assert.ok(listing.slots.every((s) => new Date(s.endsAt).getTime() - new Date(s.startsAt).getTime() === 90 * 60_000));
    const away = await readyJob(ctx, 'b@example.test', { ...READY_CHECKLIST, address: { street: '9 Far Street', zip: '10001' } });
    assert.deepEqual((await listSlots(ctx, away)).slots, []);
    const hard = await readyJob(ctx, 'c@example.test', { ...READY_CHECKLIST, wallMaterial: 'brick', aboveFireplace: true, cablePlan: 'in-wall-kit' });
    assert.equal((await listSlots(ctx, hard)).slots[0] && new Date((await listSlots(ctx, hard)).slots[0]!.endsAt).getTime() - new Date((await listSlots(ctx, hard)).slots[0]!.startsAt).getTime(), 270 * 60_000);
  } finally {
    await ctx.close();
  }
});

test('saving availability replaces the old windows and refuses malformed input', async () => {
  const ctx = await makeBookingContext();
  try {
    assert.equal((await saveAvailability(ctx, MARIO, { windows: [{ weekday: 9, start: '09:00', end: '17:00' }], blockedDates: [], serviceZips: [] })).ok, false);
    assert.equal((await saveAvailability(ctx, MARIO, { windows: [{ weekday: 1, start: '17:00', end: '09:00' }], blockedDates: [], serviceZips: [] })).ok, false);
    assert.equal((await saveAvailability(ctx, MARIO, { windows: [], blockedDates: ['2026-02-30'], serviceZips: [] })).ok, false);
    assert.equal((await saveAvailability(ctx, MARIO, { windows: [], blockedDates: [], serviceZips: ['9411'] })).ok, false);
    assert.equal((await saveAvailability(ctx, MARIO, { windows: [], blockedDates: [], serviceZips: [], timezone: 'Mars/Base' })).ok, false);
    assert.equal((await saveAvailability(ctx, MARIO, { windows: [{ weekday: 1, start: '08:00', end: '12:00' }, { weekday: 2, start: '08:00', end: '24:00' }], blockedDates: ['2026-01-13'], serviceZips: ['94110'] })).ok, true);
    assert.equal((await saveAvailability(ctx, MARIO, { windows: [{ weekday: 3, start: '10:00', end: '11:00' }], blockedDates: [], serviceZips: ['94103'] })).ok, true);
    const { rows } = await ctx.db.query<{ weekday: number }>('SELECT weekday FROM availability_windows');
    assert.deepEqual(rows.map((r) => r.weekday), [3]);
    assert.equal((await ctx.db.query('SELECT 1 FROM blocked_dates')).rows.length, 0);
  } finally {
    await ctx.close();
  }
});
