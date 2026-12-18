import { FakePayments } from '../adapters/payments.ts';
import { customerOf } from '../capture/handlers.ts';
import { accountStatus, ensureMario, loadAvailability, refreshMarioAccount, saveAvailability, startOnboarding } from './connect.ts';
import { fail, type BookingContext, type Failure } from './context.ts';
import { acceptJob, bookJob, cancelByCustomer, cancelByMario, completeJob, declineJob, holdSlot, listSlots, loadJobRow, payAgain, rescheduleJob, runDeadlines, type JobRow } from './service.ts';
import { handleStripeWebhook, reconcile } from './webhooks.ts';

/** Request handlers for booking, Mario's setup and the scheduled jobs. Framework-free, like capture/handlers.ts. */

const NO_STORE = { 'Cache-Control': 'private, no-store' } as const;

export function send(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: NO_STORE });
}

function answer(result: { ok: true } | Failure, okStatus = 200): Response {
  if (result.ok) {
    const { ok: _ok, ...rest } = result;
    return send(rest, okStatus);
  }
  const { ok: _ok, status, ...rest } = result;
  return send(rest, status);
}

export const bodyOf = async (request: Request): Promise<Record<string, unknown>> => {
  const body = await request.json().catch(() => ({}));
  return body && typeof body === 'object' ? (body as Record<string, unknown>) : {};
};
const text = (v: unknown): string => (typeof v === 'string' ? v : '');

/** Anonymous is 401; someone else's job answers 404 so job ids reveal nothing. */
export async function ownedJob(ctx: BookingContext, request: Request, jobId: string): Promise<{ job: JobRow } | { response: Response }> {
  const email = customerOf(ctx, request);
  if (!email) return { response: send({ error: 'Sign in first.' }, 401) };
  const job = await loadJobRow(ctx, jobId);
  if (!job || job.customer_email !== email) return { response: send({ error: 'Not found.' }, 404) };
  return { job };
}

/** Sandbox stand-in for Mario's allowlisted sign-in (R15): the signed session email must equal MARIO_ALLOWLIST_EMAIL. */
export function marioEmailOf(ctx: BookingContext, request: Request): { email: string } | { response: Response } {
  const email = customerOf(ctx, request);
  if (!email) return { response: send({ error: 'Sign in first.' }, 401) };
  if (!ctx.marioEmail || email !== ctx.marioEmail.toLowerCase()) return { response: send({ error: 'Not found.' }, 404) };
  return { email };
}

export async function getSlots(ctx: BookingContext, request: Request, jobId: string): Promise<Response> {
  const owned = await ownedJob(ctx, request, jobId);
  if ('response' in owned) return owned.response;
  return send(await listSlots(ctx, owned.job));
}

export async function postHold(ctx: BookingContext, request: Request, jobId: string): Promise<Response> {
  const owned = await ownedJob(ctx, request, jobId);
  if ('response' in owned) return owned.response;
  return answer(await holdSlot(ctx, owned.job, text((await bodyOf(request)).startsAt)), 201);
}

export async function postBook(ctx: BookingContext, request: Request, jobId: string): Promise<Response> {
  const owned = await ownedJob(ctx, request, jobId);
  if ('response' in owned) return owned.response;
  const body = await bodyOf(request);
  return answer(await bookJob(ctx, owned.job, { slotId: text(body.slotId), paymentMethod: text(body.paymentMethod) }), 201);
}

export async function postPay(ctx: BookingContext, request: Request, jobId: string): Promise<Response> {
  const owned = await ownedJob(ctx, request, jobId);
  if ('response' in owned) return owned.response;
  return answer(await payAgain(ctx, owned.job, text((await bodyOf(request)).paymentMethod)));
}

export async function postCancel(ctx: BookingContext, request: Request, jobId: string): Promise<Response> {
  const owned = await ownedJob(ctx, request, jobId);
  if ('response' in owned) return owned.response;
  return answer(await cancelByCustomer(ctx, owned.job));
}

export async function postReschedule(ctx: BookingContext, request: Request, jobId: string): Promise<Response> {
  const owned = await ownedJob(ctx, request, jobId);
  if ('response' in owned) return owned.response;
  return answer(await rescheduleJob(ctx, owned.job, text((await bodyOf(request)).slotId)));
}

export async function getBooking(ctx: BookingContext, request: Request, jobId: string): Promise<Response> {
  const owned = await ownedJob(ctx, request, jobId);
  if ('response' in owned) return owned.response;
  const { job } = owned;
  const pay = await ctx.db.query<{ state: string; refunded_cents: number; fee_cents: number }>('SELECT state, refunded_cents, fee_cents FROM payments WHERE job_id = $1 ORDER BY id DESC LIMIT 1', [jobId]);
  return send({
    state: job.state,
    windowStart: job.window_start,
    windowEnd: job.window_end,
    acceptBy: job.accept_by,
    amountCents: job.quote_cents,
    canReschedule: job.reschedules < 1,
    payment: pay.rows[0] ? { state: pay.rows[0].state, refundedCents: pay.rows[0].refunded_cents, feeCents: pay.rows[0].fee_cents } : null,
  });
}

export async function getAvailability(ctx: BookingContext, request: Request): Promise<Response> {
  const who = marioEmailOf(ctx, request);
  if ('response' in who) return who.response;
  return send(await loadAvailability(ctx, who.email));
}

export async function putAvailability(ctx: BookingContext, request: Request): Promise<Response> {
  const who = marioEmailOf(ctx, request);
  if ('response' in who) return who.response;
  return answer(await saveAvailability(ctx, who.email, await bodyOf(request)));
}

export async function postOnboarding(ctx: BookingContext, request: Request): Promise<Response> {
  const who = marioEmailOf(ctx, request);
  if ('response' in who) return who.response;
  return answer(await startOnboarding(ctx, who.email));
}

export async function getAccount(ctx: BookingContext, request: Request): Promise<Response> {
  const who = marioEmailOf(ctx, request);
  if ('response' in who) return who.response;
  return send(await accountStatus(ctx, who.email));
}

/** Sandbox only: stands in for Mario finishing Stripe's hosted pages when the payments adapter is the in-memory fake. */
export async function postSandboxOnboardingComplete(ctx: BookingContext, request: Request): Promise<Response> {
  const who = marioEmailOf(ctx, request);
  if ('response' in who) return who.response;
  if (ctx.live || !(ctx.payments instanceof FakePayments)) return send({ error: 'Not found.' }, 404);
  const { rows } = await ctx.db.query<{ id: string; stripe_account_id: string | null }>('SELECT id, stripe_account_id FROM mario_accounts WHERE id = $1', [await ensureMario(ctx, who.email)]);
  if (!rows[0]?.stripe_account_id) return send({ error: 'Start onboarding first.' }, 409);
  ctx.payments.completeOnboarding(rows[0].stripe_account_id);
  await refreshMarioAccount(ctx, rows[0].id);
  return send({ ok: true });
}

/** Mario's actions on one job. The job must be his: a job booked with another Mario answers 404. */
export async function postMarioAction(ctx: BookingContext, request: Request, jobId: string, action: string): Promise<Response> {
  const who = marioEmailOf(ctx, request);
  if ('response' in who) return who.response;
  const job = await loadJobRow(ctx, jobId);
  const mine = job?.mario_id ? await ctx.db.query('SELECT 1 FROM mario_accounts WHERE id = $1 AND email = $2', [job.mario_id, who.email]) : { rows: [] };
  if (!job || mine.rows.length === 0) return send({ error: 'Not found.' }, 404);
  switch (action) {
    case 'accept':
      return answer(await acceptJob(ctx, jobId));
    case 'decline':
      return answer(await declineJob(ctx, jobId));
    case 'cancel': {
      const reason = (await bodyOf(request)).reason === 'unsafe-wall' ? 'unsafe-wall' : 'unavailable';
      return answer(await cancelByMario(ctx, jobId, reason));
    }
    case 'complete':
      return answer(await completeJob(ctx, jobId));
    default:
      return send({ error: 'Not found.' }, 404);
  }
}

/** The raw body is read as text because the signature covers its exact bytes. */
export async function postStripeWebhook(ctx: BookingContext, request: Request): Promise<Response> {
  const result = await handleStripeWebhook(ctx, await request.text(), request.headers.get('stripe-signature'));
  return send(result.body, result.status);
}

/** Vercel sends `Authorization: Bearer $CRON_SECRET` to scheduled routes; anything else is refused. */
export function scheduleAllowed(request: Request, secret: string | undefined): boolean {
  return Boolean(secret) && request.headers.get('authorization') === `Bearer ${secret}`;
}

export async function runScheduled(ctx: BookingContext, request: Request, secret: string | undefined, name: 'deadlines' | 'reconcile'): Promise<Response> {
  if (!scheduleAllowed(request, secret)) return new Response('Unauthorized', { status: 401, headers: { 'Cache-Control': 'no-store' } });
  return send(name === 'deadlines' ? await runDeadlines(ctx) : await reconcile(ctx));
}

export { fail };
