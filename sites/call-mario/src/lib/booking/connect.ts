import { randomUUID } from 'node:crypto';
import { fail, type BookingContext, type Result } from './context.ts';
import { loadMario } from './mario-store.ts';

/** Stripe-hosted Connect onboarding. The app keeps the connected account id and three capability flags, nothing else about Mario's identity or bank. */

export async function ensureMario(ctx: BookingContext, email: string): Promise<string> {
  const id = `mario_${randomUUID()}`;
  await ctx.db.query('INSERT INTO mario_accounts (id, email) VALUES ($1, $2) ON CONFLICT (email) DO NOTHING', [id, email]);
  const { rows } = await ctx.db.query<{ id: string }>('SELECT id FROM mario_accounts WHERE email = $1', [email]);
  return rows[0]!.id;
}

export async function refreshMarioAccount(ctx: BookingContext, marioId: string): Promise<void> {
  const mario = await loadMario(ctx, marioId);
  if (!mario?.stripe_account_id) return;
  const flags = await ctx.payments.retrieveAccount(mario.stripe_account_id);
  await ctx.db.query('UPDATE mario_accounts SET details_submitted = $2, charges_enabled = $3, payouts_enabled = $4 WHERE id = $1', [marioId, flags.detailsSubmitted, flags.chargesEnabled, flags.payoutsEnabled]);
}

export async function startOnboarding(ctx: BookingContext, email: string): Promise<Result<{ url: string }>> {
  const marioId = await ensureMario(ctx, email);
  let mario = (await loadMario(ctx, marioId))!;
  if (!mario.stripe_account_id) {
    const { accountId } = await ctx.payments.createConnectedAccount({ email });
    // Only the first caller's id sticks, so two clicks cannot leave two Stripe accounts attached.
    await ctx.db.query('UPDATE mario_accounts SET stripe_account_id = $2 WHERE id = $1 AND stripe_account_id IS NULL', [marioId, accountId]);
    mario = (await loadMario(ctx, marioId))!;
  }
  const { url } = await ctx.payments.createOnboardingLink({
    accountId: mario.stripe_account_id!,
    returnUrl: `${ctx.baseUrl}/mario/setup?onboarding=return`,
    refreshUrl: `${ctx.baseUrl}/mario/setup?onboarding=refresh`,
  });
  return { ok: true, url };
}

export interface AccountStatus {
  connected: boolean;
  detailsSubmitted: boolean;
  chargesEnabled: boolean;
  payoutsEnabled: boolean;
  bookingOpen: boolean;
}

export async function accountStatus(ctx: BookingContext, email: string): Promise<AccountStatus> {
  const marioId = await ensureMario(ctx, email);
  await refreshMarioAccount(ctx, marioId);
  const mario = (await loadMario(ctx, marioId))!;
  const { rows } = await ctx.db.query<{ details_submitted: boolean; charges_enabled: boolean }>('SELECT details_submitted, charges_enabled FROM mario_accounts WHERE id = $1', [marioId]);
  return {
    connected: mario.stripe_account_id !== null,
    detailsSubmitted: rows[0]!.details_submitted,
    chargesEnabled: rows[0]!.charges_enabled,
    payoutsEnabled: mario.payouts_enabled,
    bookingOpen: mario.payouts_enabled && mario.stripe_account_id !== null,
  };
}

/** What the setup page shows: the saved windows as HH:MM, blocked dates and ZIPs, so saving again changes one thing instead of erasing the rest. */
export async function loadAvailability(ctx: BookingContext, email: string): Promise<AvailabilityInput> {
  const marioId = await ensureMario(ctx, email);
  const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  const windows = await ctx.db.query<{ weekday: number; start_minute: number; end_minute: number }>('SELECT weekday, start_minute, end_minute FROM availability_windows WHERE mario_id = $1 ORDER BY weekday, start_minute', [marioId]);
  const blocked = await ctx.db.query<{ day: string }>("SELECT to_char(day, 'YYYY-MM-DD') AS day FROM blocked_dates WHERE mario_id = $1 ORDER BY day", [marioId]);
  const mario = (await loadMario(ctx, marioId))!;
  return {
    windows: windows.rows.map((w) => ({ weekday: w.weekday, start: hhmm(w.start_minute), end: hhmm(w.end_minute) })),
    blockedDates: blocked.rows.map((b) => b.day),
    serviceZips: mario.service_zips,
    timezone: mario.timezone,
  };
}

export interface AvailabilityInput {
  windows: Array<{ weekday: number; start: string; end: string }>;
  blockedDates: string[];
  serviceZips: string[];
  timezone?: string;
}

const clock = /^([01]\d|2[0-3]):([0-5]\d)$/;
const minutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3));

/** Replaces Mario's weekly windows, blocked dates and ZIP list. Anything malformed refuses the whole save. */
export async function saveAvailability(ctx: BookingContext, email: string, input: unknown): Promise<Result> {
  const i = input as Partial<AvailabilityInput> | null;
  if (!i || !Array.isArray(i.windows) || !Array.isArray(i.blockedDates) || !Array.isArray(i.serviceZips)) return fail(400, 'Send windows, blockedDates and serviceZips.');
  const windows: Array<[number, number, number]> = [];
  for (const w of i.windows) {
    const ok = Number.isInteger(w?.weekday) && w.weekday >= 0 && w.weekday <= 6 && typeof w.start === 'string' && typeof w.end === 'string' && clock.test(w.start) && (clock.test(w.end) || w.end === '24:00');
    if (!ok || minutes(w.end) <= minutes(w.start)) return fail(400, 'Each window needs a weekday (0-6) and start before end as HH:MM.');
    windows.push([w.weekday, minutes(w.start), minutes(w.end)]);
  }
  const dateOk = (d: unknown) => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) && new Date(`${d}T00:00:00Z`).toISOString().startsWith(d);
  if (!i.blockedDates.every(dateOk)) return fail(400, 'Blocked dates are YYYY-MM-DD.');
  if (!i.serviceZips.every((z) => typeof z === 'string' && /^\d{5}$/.test(z))) return fail(400, 'ZIP codes are five digits.');
  if (i.timezone !== undefined) {
    try {
      new Intl.DateTimeFormat('en-US', { timeZone: i.timezone });
    } catch {
      return fail(400, 'Unknown time zone.');
    }
  }
  const marioId = await ensureMario(ctx, email);
  await ctx.db.query('DELETE FROM availability_windows WHERE mario_id = $1', [marioId]);
  await ctx.db.query('DELETE FROM blocked_dates WHERE mario_id = $1', [marioId]);
  for (const [weekday, start, end] of windows) {
    await ctx.db.query('INSERT INTO availability_windows (id, mario_id, weekday, start_minute, end_minute) VALUES ($1, $2, $3, $4, $5)', [`win_${randomUUID()}`, marioId, weekday, start, end]);
  }
  for (const day of new Set(i.blockedDates)) await ctx.db.query('INSERT INTO blocked_dates (mario_id, day) VALUES ($1, $2)', [marioId, day]);
  await ctx.db.query('UPDATE mario_accounts SET service_zips = $2::text[], timezone = COALESCE($3, timezone) WHERE id = $1', [marioId, [...new Set(i.serviceZips)], i.timezone ?? null]);
  return { ok: true };
}
