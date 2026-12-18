import { randomUUID } from 'node:crypto';
import { bookingGate, PHOTO_KINDS, type Checklist, type PhotoKind } from '../capture/checklist.ts';
import { ACCEPT_HOURS, FREE_CANCEL_HOURS, HOLD_MINUTES, MAX_FREE_RESCHEDULES, PRICE_LIST } from './config.ts';
import { fail, type BookingContext, type Result } from './context.ts';
import { estimateDifficulty } from './duration.ts';
import { generateSlots, type Window } from './availability.ts';
import { quoteFor } from './quote.ts';

const HOUR = 3_600_000;

export interface JobRow {
  id: string;
  customer_email: string;
  state: string;
  checklist: Checklist;
  mario_id: string | null;
  quote_cents: number | null;
  window_start: string | null;
  window_end: string | null;
  accept_by: string | null;
  reschedules: number;
}

export interface MarioRow {
  id: string;
  email: string;
  stripe_account_id: string | null;
  payouts_enabled: boolean;
  service_zips: string[];
  timezone: string;
}

/** States in which a job can be shown times: a fresh job, one Mario declined or let lapse (the customer is offered new slots), and a live booking that may move. */
const TIME_STATES = ['draft', 'ready', 'declined', 'expired', 'held', 'accepted'];
const NEW_BOOKING_STATES = ['draft', 'ready', 'declined', 'expired'];

const JOB_COLUMNS = 'id, customer_email, state, checklist, mario_id, quote_cents, window_start, window_end, accept_by, reschedules';
const iso = (d: Date) => d.toISOString();

export async function loadJobRow(ctx: BookingContext, jobId: string): Promise<JobRow | undefined> {
  const { rows } = await ctx.db.query<JobRow>(`SELECT ${JOB_COLUMNS} FROM jobs WHERE id = $1`, [jobId]);
  return rows[0];
}

/** Booking is open only while Mario's Stripe account can receive payouts: until then no slot is offered or accepted. */
export async function openMario(ctx: BookingContext): Promise<MarioRow | undefined> {
  const { rows } = await ctx.db.query<MarioRow>(
    'SELECT id, email, stripe_account_id, payouts_enabled, service_zips, timezone FROM mario_accounts WHERE payouts_enabled AND stripe_account_id IS NOT NULL ORDER BY id LIMIT 1',
  );
  return rows[0];
}

/** Queues the alert rows for both channels; the outbox sender (alerts/outbox.ts) delivers them. Rows carry no address, phone or photo. The two rows of one message share a group id so each can see the other's outcome. */
export async function notify(ctx: BookingContext, jobId: string, audience: 'customer' | 'mario', kind: string): Promise<void> {
  const groupId = `grp_${randomUUID()}`;
  for (const channel of ['sms', 'email'] as const) {
    await ctx.db.query('INSERT INTO outbox (id, job_id, channel, kind, audience, next_attempt_at, group_id, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $6)', [
      `out_${randomUUID()}`,
      jobId,
      channel,
      kind,
      audience,
      iso(ctx.clock.now()),
      groupId,
    ]);
  }
}

async function photoSet(ctx: BookingContext, jobId: string): Promise<Set<PhotoKind>> {
  const { rows } = await ctx.db.query<{ label: string }>("SELECT label FROM media WHERE job_id = $1 AND kind = 'photo' AND deleted_at IS NULL AND label IS NOT NULL", [jobId]);
  return new Set(rows.map((r) => r.label).filter((l): l is PhotoKind => (PHOTO_KINDS as readonly string[]).includes(l)));
}

async function marioWindows(ctx: BookingContext, marioId: string): Promise<{ windows: Window[]; blockedDates: string[] }> {
  const w = await ctx.db.query<{ weekday: number; start_minute: number; end_minute: number }>(
    'SELECT weekday, start_minute, end_minute FROM availability_windows WHERE mario_id = $1',
    [marioId],
  );
  const b = await ctx.db.query<{ day: string }>("SELECT to_char(day, 'YYYY-MM-DD') AS day FROM blocked_dates WHERE mario_id = $1", [marioId]);
  return { windows: w.rows.map((r) => ({ weekday: r.weekday, startMinute: r.start_minute, endMinute: r.end_minute })), blockedDates: b.rows.map((r) => r.day) };
}

/** Everything that blocks new slots: booked slots and holds that have not expired, except the job's own hold. */
async function busyIntervals(ctx: BookingContext, marioId: string, jobId: string) {
  const { rows } = await ctx.db.query<{ starts_at: string; ends_at: string }>(
    'SELECT starts_at, ends_at FROM slots WHERE mario_id = $1 AND NOT (job_id = $2 AND hold_expires_at IS NOT NULL) AND (hold_expires_at IS NULL OR hold_expires_at > $3)',
    [marioId, jobId, iso(ctx.clock.now())],
  );
  return rows.map((r) => ({ start: new Date(r.starts_at), end: new Date(r.ends_at) }));
}

export interface SlotListing {
  open: boolean;
  durationMinutes: number;
  difficulty: number;
  quote: ReturnType<typeof quoteFor>;
  slots: Array<{ startsAt: string; endsAt: string }>;
}

/** The times the job can be booked: sized by its duration, inside Mario's windows and ZIP list, minus blocked dates and busy time. */
export async function listSlots(ctx: BookingContext, job: JobRow): Promise<SlotListing> {
  const { score, durationMinutes } = estimateDifficulty(job.checklist);
  const base = { durationMinutes, difficulty: score, quote: quoteFor(job.checklist) };
  const mario = await openMario(ctx);
  if (!mario) return { open: false, ...base, slots: [] };
  if (!TIME_STATES.includes(job.state)) return { open: true, ...base, slots: [] };
  const { windows, blockedDates } = await marioWindows(ctx, mario.id);
  const slots = generateSlots({
    windows,
    blockedDates,
    serviceZips: mario.service_zips,
    zip: job.checklist.address?.zip ?? '',
    durationMinutes,
    timezone: mario.timezone,
    now: ctx.clock.now(),
    busy: await busyIntervals(ctx, mario.id, job.id),
  });
  return { open: true, ...base, slots: slots.map((s) => ({ startsAt: iso(s.start), endsAt: iso(s.end) })) };
}

const isOverlap = (error: unknown) => ['23P01', '23505'].includes((error as { code?: string }).code ?? '');

/** Reserves a slot for 15 minutes. The database's no-overlap rule decides between concurrent holds: one insert wins. */
export async function holdSlot(ctx: BookingContext, job: JobRow, startsAt: string): Promise<Result<{ slotId: string; startsAt: string; endsAt: string; expiresAt: string }>> {
  if (!TIME_STATES.includes(job.state)) return fail(409, 'This job cannot take a new time.');
  const gate = bookingGate(job.checklist, await photoSet(ctx, job.id));
  if (gate.locked) return fail(409, 'Finish the checklist before picking a time.', { missing: gate.missing.map((m) => m.id) });
  const mario = await openMario(ctx);
  if (!mario) return fail(409, 'Booking is not open yet.');
  const wanted = new Date(startsAt);
  const slot = (await listSlots(ctx, job)).slots.find((s) => new Date(s.startsAt).getTime() === wanted.getTime());
  if (!slot) return fail(409, 'That time is not available.');
  const now = ctx.clock.now();
  // Expired holds go first so their time is free; this job's older hold goes with them.
  await ctx.db.query('DELETE FROM slots WHERE hold_expires_at IS NOT NULL AND (hold_expires_at <= $1 OR job_id = $2)', [iso(now), job.id]);
  const slotId = `slt_${randomUUID()}`;
  const expiresAt = iso(new Date(now.getTime() + HOLD_MINUTES * 60_000));
  try {
    await ctx.db.query('INSERT INTO slots (id, mario_id, starts_at, ends_at, job_id, hold_expires_at) VALUES ($1, $2, $3, $4, $5, $6)', [slotId, mario.id, slot.startsAt, slot.endsAt, job.id, expiresAt]);
  } catch (error) {
    if (isOverlap(error)) return fail(409, 'Someone just took that time. Pick another.');
    throw error;
  }
  return { ok: true, slotId, startsAt: slot.startsAt, endsAt: slot.endsAt, expiresAt };
}

/** Books a held slot and authorizes the card without charging it. A decline or failed 3-D Secure books nothing and keeps the hold for a retry. No idempotency key is sent: a key is bound to its first request's parameters, so a retry with another card would be refused by Stripe. */
export async function bookJob(ctx: BookingContext, job: JobRow, input: { slotId: string; paymentMethod: string }): Promise<Result<{ state: string; windowStart: string; windowEnd: string; amountCents: number }>> {
  if (!NEW_BOOKING_STATES.includes(job.state)) return fail(409, 'This job is already booked.');
  if (!input.paymentMethod) return fail(400, 'Choose a card.');
  const gate = bookingGate(job.checklist, await photoSet(ctx, job.id));
  if (gate.locked) return fail(409, 'Finish the checklist before booking.');
  const mario = await openMario(ctx);
  if (!mario) return fail(409, 'Booking is not open yet.');
  const quote = quoteFor(job.checklist);
  if (!quote) return fail(409, 'Enter the TV size first.');
  const now = iso(ctx.clock.now());
  const held = await ctx.db.query('SELECT 1 FROM slots WHERE id = $1 AND job_id = $2 AND hold_expires_at > $3', [input.slotId, job.id, now]);
  if (held.rows.length === 0) return fail(409, 'Your hold on that time ended. Pick a time again.');

  const hold = await ctx.payments.hold({ jobId: job.id, amountCents: quote.totalCents, paymentMethod: input.paymentMethod });
  if (!hold.ok) {
    const error = hold.reason === 'card_declined' ? 'That card was declined.' : hold.reason === 'authentication_failed' ? 'Card authentication failed.' : 'That card needs a security check this sandbox cannot run. Use another card.';
    return fail(402, error, { reason: hold.reason });
  }
  try {
    // The slot confirm is the single winner-takes-all step: a second booking click, or a hold that lapsed during checkout, updates no row.
    const confirmed = await ctx.db.query<{ starts_at: string; ends_at: string }>(
      'UPDATE slots SET hold_expires_at = NULL WHERE id = $1 AND job_id = $2 AND hold_expires_at > $3 RETURNING starts_at, ends_at',
      // Read the clock again: the card step may have taken long enough for the hold to lapse.
      [input.slotId, job.id, iso(ctx.clock.now())],
    );
    const slot = confirmed.rows[0];
    if (!slot) {
      await ctx.payments.release(hold.paymentIntentId);
      return fail(409, 'Your hold on that time ended. Pick a time again.');
    }
    const acceptBy = iso(new Date(ctx.clock.now().getTime() + ACCEPT_HOURS * HOUR));
    await ctx.db.query(
      "UPDATE jobs SET state = 'held', mario_id = $2, quote_cents = $3, window_start = $4, window_end = $5, accept_by = $6, address = $7, zip = $8, difficulty = $9 WHERE id = $1",
      [job.id, mario.id, quote.totalCents, slot.starts_at, slot.ends_at, acceptBy, job.checklist.address?.street ?? null, job.checklist.address?.zip ?? null, estimateDifficulty(job.checklist).score],
    );
    // One payments row per job: booking again after a decline or lapse reuses it, so the reads of "the job's payment" stay unambiguous.
    const reused = await ctx.db.query(
      "UPDATE payments SET stripe_payment_intent_id = $2, amount_cents = $3, state = 'held', refunded_cents = 0, fee_cents = 0, paid_out_cents = 0, paid_out_at = NULL, payout_account = NULL WHERE job_id = $1 RETURNING id",
      [job.id, hold.paymentIntentId, quote.totalCents],
    );
    if (reused.rows.length === 0) {
      await ctx.db.query("INSERT INTO payments (id, job_id, stripe_payment_intent_id, amount_cents, state) VALUES ($1, $2, $3, $4, 'held')", [`pay_${randomUUID()}`, job.id, hold.paymentIntentId, quote.totalCents]);
    }
    await notify(ctx, job.id, 'mario', 'mario_new_job');
    await notify(ctx, job.id, 'customer', 'customer_booked');
    return { ok: true, state: 'held', windowStart: iso(new Date(slot.starts_at)), windowEnd: iso(new Date(slot.ends_at)), amountCents: quote.totalCents };
  } catch (error) {
    await ctx.payments.release(hold.paymentIntentId).catch(() => undefined);
    throw error;
  }
}

interface PaymentRow {
  id: string;
  stripe_payment_intent_id: string;
  amount_cents: number;
  state: string;
  fee_cents: number;
}

async function paymentOf(ctx: BookingContext, jobId: string): Promise<PaymentRow | undefined> {
  const { rows } = await ctx.db.query<PaymentRow>('SELECT id, stripe_payment_intent_id, amount_cents, state, fee_cents FROM payments WHERE job_id = $1 ORDER BY id DESC LIMIT 1', [jobId]);
  return rows[0];
}

type PaymentField = 'refunded_cents' | 'fee_cents' | 'paid_out_cents' | 'paid_out_at' | 'payout_account';

export async function setPayment(ctx: BookingContext, jobId: string, state: string, fields: Partial<Record<PaymentField, number | string>> = {}): Promise<void> {
  const names = Object.keys(fields);
  const sets = names.map((name, i) => `, ${name} = $${i + 3}`).join('');
  await ctx.db.query(`UPDATE payments SET state = $2${sets} WHERE job_id = $1`, [jobId, state, ...Object.values(fields)]);
}

export const freeSlot = (ctx: BookingContext, jobId: string) => ctx.db.query('DELETE FROM slots WHERE job_id = $1', [jobId]);

/** Moves a job out of `from` with one guarded update, so two callers cannot both act on it. */
export async function claim(ctx: BookingContext, jobId: string, from: readonly string[], to: string, extra = ''): Promise<boolean> {
  const { rows } = await ctx.db.query(`UPDATE jobs SET state = $3${extra} WHERE id = $1 AND state = ANY($2::text[]) RETURNING id`, [jobId, from, to]);
  return rows.length > 0;
}

const revert = (ctx: BookingContext, jobId: string, from: string, to: string) => ctx.db.query('UPDATE jobs SET state = $3 WHERE id = $1 AND state = $2', [jobId, from, to]);

/** Releases an authorization that was never captured. */
async function releaseHold(ctx: BookingContext, jobId: string): Promise<void> {
  const pay = await paymentOf(ctx, jobId);
  if (pay && pay.state === 'held') {
    await ctx.payments.release(pay.stripe_payment_intent_id);
    await setPayment(ctx, jobId, 'released');
  }
}

/** Mario accepts: the card is charged now. A failed charge leaves the job at "payment needed" for the customer to fix. */
export async function acceptJob(ctx: BookingContext, jobId: string): Promise<Result<{ state: string }>> {
  const job = await loadJobRow(ctx, jobId);
  if (!job || job.state !== 'held') return fail(409, 'This job is not waiting for an answer.');
  if (job.accept_by && new Date(job.accept_by) <= ctx.clock.now()) return fail(409, 'The 24 hours to answer ended.');
  const pay = await paymentOf(ctx, jobId);
  if (!pay || pay.state !== 'held') return fail(409, 'No card hold to charge.');
  if (!(await claim(ctx, jobId, ['held'], 'accepted'))) return fail(409, 'This job is not waiting for an answer.');
  try {
    await ctx.payments.capture(pay.stripe_payment_intent_id);
  } catch {
    await revert(ctx, jobId, 'accepted', 'payment_needed');
    await notify(ctx, jobId, 'customer', 'payment_needed');
    return { ok: true, state: 'payment_needed' };
  }
  await setPayment(ctx, jobId, 'captured');
  await notify(ctx, jobId, 'customer', 'job_accepted');
  return { ok: true, state: 'accepted' };
}

/** The customer pays again after a failed charge: a fresh authorization is captured at once. */
export async function payAgain(ctx: BookingContext, job: JobRow, paymentMethod: string): Promise<Result<{ state: string }>> {
  if (job.state !== 'payment_needed') return fail(409, 'No payment is needed.');
  const old = await paymentOf(ctx, job.id);
  if (!old) return fail(409, 'No payment on this job.');
  // Claim first, so a cancel, an expiry or a second pay request that lands during the card step cannot leave a charge on a dead job.
  if (!(await claim(ctx, job.id, ['payment_needed'], 'accepted'))) return fail(409, 'No payment is needed.');
  const back = () => revert(ctx, job.id, 'accepted', 'payment_needed');
  const hold = await ctx.payments.hold({ jobId: job.id, amountCents: old.amount_cents, paymentMethod });
  if (!hold.ok) {
    await back();
    return fail(402, 'That card was declined.', { reason: hold.reason });
  }
  try {
    await ctx.payments.capture(hold.paymentIntentId);
  } catch {
    await ctx.payments.release(hold.paymentIntentId).catch(() => undefined);
    await back();
    return fail(402, 'That card could not be charged.');
  }
  // Point the payment at the new intent before the old one is released, so the old intent's canceled event finds no payment to act on.
  await ctx.db.query("UPDATE payments SET stripe_payment_intent_id = $2, state = 'captured' WHERE id = $1", [old.id, hold.paymentIntentId]);
  await ctx.payments.release(old.stripe_payment_intent_id).catch(() => undefined);
  await notify(ctx, job.id, 'customer', 'job_accepted');
  return { ok: true, state: 'accepted' };
}

/** Ends a held job without a charge: decline, 24 h timeout or early customer cancel all land here. */
async function releaseJob(ctx: BookingContext, jobId: string, from: readonly string[], to: 'declined' | 'expired' | 'cancelled', extra = ''): Promise<boolean> {
  const before = (await loadJobRow(ctx, jobId))?.state ?? from[0]!;
  if (!(await claim(ctx, jobId, from, to, extra))) return false;
  try {
    await releaseHold(ctx, jobId);
  } catch (error) {
    // The release did not go through: put the job back so the next deadline run or retry tries again.
    await revert(ctx, jobId, to, before);
    throw error;
  }
  await freeSlot(ctx, jobId);
  return true;
}

export async function declineJob(ctx: BookingContext, jobId: string): Promise<Result<{ state: string }>> {
  if (!(await releaseJob(ctx, jobId, ['held'], 'declined'))) return fail(409, 'This job is not waiting for an answer.');
  await notify(ctx, jobId, 'customer', 'declined_offer_new_slots');
  return { ok: true, state: 'declined' };
}

/** Auto-declines held jobs nobody answered in 24 h and drops expired checkout holds. */
export async function runDeadlines(ctx: BookingContext): Promise<{ expired: number; failed: number; holdsCleared: number }> {
  const now = iso(ctx.clock.now());
  const cleared = await ctx.db.query('DELETE FROM slots WHERE hold_expires_at IS NOT NULL AND hold_expires_at <= $1 RETURNING id', [now]);
  const due = await ctx.db.query<{ id: string }>("SELECT id FROM jobs WHERE state = 'held' AND accept_by <= $1", [now]);
  let expired = 0;
  let failed = 0;
  for (const { id } of due.rows) {
    try {
      if (await releaseJob(ctx, id, ['held'], 'expired')) {
        await notify(ctx, id, 'customer', 'declined_offer_new_slots');
        expired++;
      }
    } catch {
      failed++;
    }
  }
  return { expired, failed, holdsCleared: cleared.rows.length };
}

export interface CancelOutcome {
  state: 'cancelled';
  refundCents: number;
  feeCents: number;
}

/** Customer cancellation. Before Mario accepts it is free; after, free until 48 h before the window and the late fee from config inside it. */
export async function cancelByCustomer(ctx: BookingContext, job: JobRow): Promise<Result<CancelOutcome>> {
  if (['held', 'payment_needed'].includes(job.state)) {
    if (!(await releaseJob(ctx, job.id, ['held', 'payment_needed'], 'cancelled', ", cancelled_by = 'customer'"))) return fail(409, 'This job cannot be cancelled.');
    await notify(ctx, job.id, 'mario', 'mario_job_cancelled');
    return { ok: true, state: 'cancelled', refundCents: 0, feeCents: 0 };
  }
  if (job.state !== 'accepted' || !job.window_start) return fail(409, 'This job cannot be cancelled.');
  const hoursAhead = (new Date(job.window_start).getTime() - ctx.clock.now().getTime()) / HOUR;
  if (hoursAhead <= 0) return fail(409, 'The window has started. Ask Mario to cancel.');
  const pay = await paymentOf(ctx, job.id);
  if (!pay || pay.state !== 'captured') return fail(409, 'No captured payment to refund.');
  const feeCents = hoursAhead >= FREE_CANCEL_HOURS ? 0 : Math.min(PRICE_LIST.lateFeeCents, pay.amount_cents);
  const refundCents = pay.amount_cents - feeCents;
  if (!(await claim(ctx, job.id, ['accepted'], 'cancelled', ", cancelled_by = 'customer'"))) return fail(409, 'This job cannot be cancelled.');
  try {
    if (refundCents > 0) await ctx.payments.refund(pay.stripe_payment_intent_id, refundCents);
  } catch (error) {
    await revert(ctx, job.id, 'cancelled', 'accepted');
    throw error;
  }
  if (refundCents > 0) await setPayment(ctx, job.id, 'refunded', { refunded_cents: refundCents, fee_cents: feeCents });
  else await setPayment(ctx, job.id, 'captured', { fee_cents: feeCents });
  await freeSlot(ctx, job.id);
  await notify(ctx, job.id, 'mario', 'mario_job_cancelled');
  return { ok: true, state: 'cancelled', refundCents, feeCents };
}

/** Mario cancels, or finds the wall unsafe on site: the customer gets everything back. */
export async function cancelByMario(ctx: BookingContext, jobId: string, reason: 'unavailable' | 'unsafe-wall'): Promise<Result<CancelOutcome>> {
  const job = await loadJobRow(ctx, jobId);
  if (!job) return fail(404, 'Not found.');
  const extra = ", cancelled_by = 'mario'";
  const kind = reason === 'unsafe-wall' ? 'mario_unsafe_refund' : 'mario_cancelled_refund';
  if (['held', 'payment_needed'].includes(job.state)) {
    if (!(await releaseJob(ctx, jobId, ['held', 'payment_needed'], 'cancelled', extra))) return fail(409, 'This job cannot be cancelled.');
    await notify(ctx, jobId, 'customer', kind);
    return { ok: true, state: 'cancelled', refundCents: 0, feeCents: 0 };
  }
  if (job.state !== 'accepted') return fail(409, 'This job cannot be cancelled.');
  const pay = await paymentOf(ctx, jobId);
  if (!pay || pay.state !== 'captured') return fail(409, 'No captured payment to refund.');
  if (!(await claim(ctx, jobId, ['accepted'], 'cancelled', extra))) return fail(409, 'This job cannot be cancelled.');
  try {
    await ctx.payments.refund(pay.stripe_payment_intent_id, pay.amount_cents);
  } catch (error) {
    await revert(ctx, jobId, 'cancelled', 'accepted');
    throw error;
  }
  await setPayment(ctx, jobId, 'refunded', { refunded_cents: pay.amount_cents });
  await freeSlot(ctx, jobId);
  await notify(ctx, jobId, 'customer', kind);
  return { ok: true, state: 'cancelled', refundCents: pay.amount_cents, feeCents: 0 };
}

/** One free reschedule, until 48 h before the window. The new time must be this job's live hold (see holdSlot). */
export async function rescheduleJob(ctx: BookingContext, job: JobRow, slotId: string): Promise<Result<{ windowStart: string; windowEnd: string }>> {
  if (!['held', 'accepted'].includes(job.state) || !job.window_start) return fail(409, 'This job cannot be rescheduled.');
  if (job.reschedules >= MAX_FREE_RESCHEDULES) return fail(409, 'The free reschedule is used.');
  if ((new Date(job.window_start).getTime() - ctx.clock.now().getTime()) / HOUR < FREE_CANCEL_HOURS) return fail(409, 'Rescheduling is free until 48 hours before the window.');
  const now = iso(ctx.clock.now());
  const held = await ctx.db.query<{ starts_at: string; ends_at: string }>('SELECT starts_at, ends_at FROM slots WHERE id = $1 AND job_id = $2 AND hold_expires_at > $3', [slotId, job.id, now]);
  const next = held.rows[0];
  if (!next) return fail(409, 'Your hold on that time ended. Pick a time again.');
  const bumped = await ctx.db.query(
    "UPDATE jobs SET reschedules = reschedules + 1 WHERE id = $1 AND reschedules < $2 AND state IN ('held','accepted') RETURNING id",
    [job.id, MAX_FREE_RESCHEDULES],
  );
  if (bumped.rows.length === 0) return fail(409, 'The free reschedule is used.');
  const confirmed = await ctx.db.query('UPDATE slots SET hold_expires_at = NULL WHERE id = $1 AND hold_expires_at > $2 RETURNING id', [slotId, now]);
  if (confirmed.rows.length === 0) {
    await ctx.db.query('UPDATE jobs SET reschedules = reschedules - 1 WHERE id = $1', [job.id]);
    return fail(409, 'Your hold on that time ended. Pick a time again.');
  }
  await ctx.db.query('DELETE FROM slots WHERE job_id = $1 AND id <> $2', [job.id, slotId]);
  await ctx.db.query('UPDATE jobs SET window_start = $2, window_end = $3 WHERE id = $1', [job.id, next.starts_at, next.ends_at]);
  await notify(ctx, job.id, 'mario', 'mario_rescheduled');
  return { ok: true, windowStart: iso(new Date(next.starts_at)), windowEnd: iso(new Date(next.ends_at)) };
}

/** Mario marks the job done and is paid: the captured amount, less the platform share, moves to his connected account. */
export async function completeJob(ctx: BookingContext, jobId: string): Promise<Result<{ state: string; paidOutCents: number }>> {
  const job = await loadJobRow(ctx, jobId);
  if (!job || job.state !== 'accepted') return fail(409, 'Only an accepted job can be completed.');
  const pay = await paymentOf(ctx, jobId);
  if (!pay || pay.state !== 'captured') return fail(409, 'The payment is not captured.');
  const { rows } = await ctx.db.query<{ stripe_account_id: string | null; payouts_enabled: boolean }>('SELECT stripe_account_id, payouts_enabled FROM mario_accounts WHERE id = $1', [job.mario_id]);
  const account = rows[0];
  if (!account?.stripe_account_id || !account.payouts_enabled) return fail(409, 'Mario cannot receive payouts yet.');
  const paidOutCents = pay.amount_cents - Math.floor((pay.amount_cents * PRICE_LIST.platformFeeBps) / 10_000);
  if (!(await claim(ctx, jobId, ['accepted'], 'completed', `, completed_at = '${iso(ctx.clock.now())}'`))) return fail(409, 'Only an accepted job can be completed.');
  try {
    await ctx.payments.transferToMario(pay.stripe_payment_intent_id, account.stripe_account_id, paidOutCents);
  } catch (error) {
    await ctx.db.query('UPDATE jobs SET completed_at = NULL WHERE id = $1', [jobId]);
    await revert(ctx, jobId, 'completed', 'accepted');
    throw error;
  }
  await setPayment(ctx, jobId, 'paid_out', { paid_out_cents: paidOutCents, paid_out_at: ctx.clock.now().toISOString(), payout_account: account.stripe_account_id });
  return { ok: true, state: 'completed', paidOutCents };
}
