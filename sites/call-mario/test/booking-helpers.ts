import { randomUUID } from 'node:crypto';
import { FakePayments } from '../src/lib/adapters/payments.ts';
import { saveAvailability, startOnboarding, refreshMarioAccount, ensureMario } from '../src/lib/booking/connect.ts';
import type { BookingContext } from '../src/lib/booking/context.ts';
import { holdSlot, listSlots, loadJobRow, type JobRow } from '../src/lib/booking/service.ts';
import type { Checklist } from '../src/lib/capture/checklist.ts';
import { makeContext, newJob } from './helpers.ts';

export const MARIO = 'mario@example.test';
export const WEEKDAYS = [1, 2, 3, 4, 5];

/** Any payments adapter: the Stripe acceptance script reuses these helpers with the real one. */
export type LooseContext = BookingContext & { clock: Awaited<ReturnType<typeof makeContext>>['clock']; close: () => Promise<void> };
export type TestContext = LooseContext & { payments: FakePayments };

export async function makeBookingContext(): Promise<TestContext> {
  const base = await makeContext();
  return Object.assign(base, { payments: new FakePayments(), marioEmail: MARIO, baseUrl: 'http://x.test' });
}

/** Mario with Monday-Friday 09:00-17:00 windows, ZIPs 94110 and 94103, and Stripe onboarding finished. */
export async function openBooking(ctx: TestContext, options: { finishOnboarding?: boolean } = {}): Promise<string> {
  const saved = await saveAvailability(ctx, MARIO, {
    windows: WEEKDAYS.map((weekday) => ({ weekday, start: '09:00', end: '17:00' })),
    blockedDates: [],
    serviceZips: ['94110', '94103'],
  });
  if (!saved.ok) throw new Error(saved.error);
  await startOnboarding(ctx, MARIO);
  const marioId = await ensureMario(ctx, MARIO);
  if (options.finishOnboarding !== false) {
    const [accountId] = [...ctx.payments.accounts.keys()];
    ctx.payments.completeOnboarding(accountId!);
    await refreshMarioAccount(ctx, marioId);
  }
  return marioId;
}

export const READY_CHECKLIST: Checklist = {
  tv: { diagonalIn: 55, weightLb: 40, vesa: { width: 200, height: 200 } },
  mount: { type: 'fixed', ratingLb: 100 },
  cablePlan: 'exposed',
  wallMaterial: 'drywall',
  aboveFireplace: false,
  placement: { centerX: 500, centerY: 400, diagonalIn: 55, aspect: [16, 9] },
  wallScale: 10,
  address: { street: '1 Test Street', zip: '94110' },
  accessNotes: 'Ring the bell.',
  phone: '415-555-0100',
  consents: { drill: true, estimate: true, policy: true },
};

/** A job whose checklist and three required photos pass the booking gate. Photo rows are bookkeeping only; booking never reads their bytes. */
export async function readyJob(ctx: LooseContext, email: string, checklist: Checklist = READY_CHECKLIST): Promise<JobRow> {
  const id = await newJob(ctx, email);
  await ctx.db.query('UPDATE jobs SET checklist = $2::jsonb WHERE id = $1', [id, JSON.stringify(checklist)]);
  for (const label of ['wall', 'room', 'outlet']) {
    await ctx.db.query("INSERT INTO media (id, job_id, kind, label, blob_path, content_type, bytes) VALUES ($1, $2, 'photo', $3, $4, 'image/jpeg', 10)", [`med_${randomUUID()}`, id, label, `jobs/${id}/${label}.jpg`]);
  }
  return (await loadJobRow(ctx, id))!;
}

export async function firstSlot(ctx: LooseContext, job: JobRow, index = 0): Promise<string> {
  const listing = await listSlots(ctx, job);
  const slot = listing.slots[index];
  if (!slot) throw new Error('No slot offered');
  return slot.startsAt;
}

/** Holds the job's `index`th offered slot and returns the hold. */
export async function holdFirst(ctx: LooseContext, job: JobRow, index = 0) {
  const result = await holdSlot(ctx, job, await firstSlot(ctx, job, index));
  if (!result.ok) throw new Error(result.error);
  return result;
}
