import { RecordedMediaSummary } from '../src/lib/adapters/media-summary.ts';
import { FakeEmail, FakeText } from '../src/lib/adapters/messaging.ts';
import { TEST_CARDS } from '../src/lib/adapters/payments.ts';
import { bookJob } from '../src/lib/booking/service.ts';
import type { BriefContext } from '../src/lib/brief/context.ts';
import type { Checklist } from '../src/lib/capture/checklist.ts';
import { holdFirst, makeBookingContext, MARIO, openBooking, readyJob, READY_CHECKLIST, type TestContext } from './booking-helpers.ts';
import { cookieFor, jpegBytes } from './helpers.ts';

/** Twilio's documented magic sender and a text-only recipient: nothing real is ever addressed. */
export const MARIO_PHONE = '+15005550006';
export const CUSTOMER = 'customer@example.test';

export type BriefTestContext = TestContext & BriefContext & { email: FakeEmail; text: FakeText; mediaSummary: RecordedMediaSummary };

export async function makeBriefContext(): Promise<BriefTestContext> {
  const base = await makeBookingContext();
  return Object.assign(base, { email: new FakeEmail(), text: new FakeText(), mediaSummary: new RecordedMediaSummary(), marioPhone: MARIO_PHONE }) as BriefTestContext;
}

/** A job booked with Mario (held, card authorized) from a ready checklist plus overrides. */
export async function bookedJob(ctx: BriefTestContext, overrides: Partial<Checklist> = {}, email = CUSTOMER, slotIndex = 4) {
  await openBooking(ctx);
  const job = await readyJob(ctx, email, { ...READY_CHECKLIST, ...overrides });
  const hold = await holdFirst(ctx, job, slotIndex);
  const result = await bookJob(ctx, job, { slotId: hold.slotId, paymentMethod: TEST_CARDS.success });
  if (!result.ok) throw new Error(result.error);
  return { id: job.id, hold, result };
}

export const marioRequest = (url: string, init: RequestInit = {}, email = MARIO) =>
  new Request(`http://x.test${url}`, { ...init, headers: { cookie: cookieFor(email), ...(init.headers as Record<string, string> | undefined) } });

export const postJson = (url: string, body: unknown, email = MARIO) => marioRequest(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }, email);

export { jpegBytes };
