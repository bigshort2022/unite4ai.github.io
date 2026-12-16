import type { BookingContext } from './context.ts';
import { claim, freeSlot, notify, setPayment } from './service.ts';
import { refreshMarioAccount } from './connect.ts';
import type { StripeEvent } from '../adapters/payments.ts';

/** Stripe webhooks: signature-checked over the raw body, processed once per event id, reconciled daily. */

/** A failed payout names an account, not a job; jobs paid out to it inside this window are flagged for Mario. */
const PAYOUT_FLAG_DAYS = 14;

export interface WebhookResult {
  status: number;
  body: { received: boolean; duplicate?: boolean; error?: string };
}

const str = (value: unknown): string | undefined => (typeof value === 'string' ? value : undefined);
const num = (value: unknown): number => (typeof value === 'number' ? value : 0);

async function flagJobs(ctx: BookingContext, jobIds: string[], flag: 'payout_failed' | 'dispute', kind: string): Promise<void> {
  if (jobIds.length === 0) return;
  const { rows } = await ctx.db.query<{ id: string }>(
    'UPDATE jobs SET payment_flags = array_append(payment_flags, $2) WHERE id = ANY($1::text[]) AND NOT ($2 = ANY(payment_flags)) RETURNING id',
    [jobIds, flag],
  );
  // Only a newly added flag alerts Mario, so a second event for the same trouble stays quiet.
  for (const { id } of rows) await notify(ctx, id, 'mario', kind);
}

async function apply(ctx: BookingContext, event: StripeEvent): Promise<void> {
  const object = event.data.object;
  switch (event.type) {
    case 'payment_intent.succeeded': {
      const { rows } = await ctx.db.query<{ job_id: string }>(
        `UPDATE payments SET state = 'captured' WHERE stripe_payment_intent_id = $1 AND state = 'held'
         AND job_id IN (SELECT id FROM jobs WHERE state IN ('accepted','payment_needed')) RETURNING job_id`,
        [str(object.id)],
      );
      for (const { job_id } of rows) if (await claim(ctx, job_id, ['payment_needed'], 'accepted')) await notify(ctx, job_id, 'customer', 'job_accepted');
      return;
    }
    case 'payment_intent.canceled': {
      const { rows } = await ctx.db.query<{ job_id: string }>("UPDATE payments SET state = 'released' WHERE stripe_payment_intent_id = $1 AND state = 'held' RETURNING job_id", [str(object.id)]);
      for (const { job_id } of rows) {
        if (await claim(ctx, job_id, ['held', 'payment_needed'], 'expired')) {
          await freeSlot(ctx, job_id);
          await notify(ctx, job_id, 'customer', 'declined_offer_new_slots');
        }
      }
      return;
    }
    case 'payment_intent.payment_failed': {
      const { rows } = await ctx.db.query<{ job_id: string }>("SELECT job_id FROM payments WHERE stripe_payment_intent_id = $1 AND state = 'held'", [str(object.id)]);
      for (const { job_id } of rows) if (await claim(ctx, job_id, ['accepted'], 'payment_needed')) await notify(ctx, job_id, 'customer', 'payment_needed');
      return;
    }
    case 'charge.refunded': {
      await ctx.db.query(
        "UPDATE payments SET refunded_cents = GREATEST(refunded_cents, $2), state = CASE WHEN state = 'captured' THEN 'refunded' ELSE state END WHERE stripe_payment_intent_id = $1",
        [str(object.payment_intent), num(object.amount_refunded)],
      );
      return;
    }
    case 'account.updated': {
      await ctx.db.query('UPDATE mario_accounts SET details_submitted = $2, charges_enabled = $3, payouts_enabled = $4 WHERE stripe_account_id = $1', [
        str(object.id),
        object.details_submitted === true,
        object.charges_enabled === true,
        object.payouts_enabled === true,
      ]);
      return;
    }
    case 'payout.failed': {
      const since = new Date(ctx.clock.now().getTime() - PAYOUT_FLAG_DAYS * 86_400_000).toISOString();
      const { rows } = await ctx.db.query<{ job_id: string }>("SELECT job_id FROM payments WHERE payout_account = $1 AND state = 'paid_out' AND paid_out_at >= $2", [event.account ?? str(object.destination), since]);
      await flagJobs(ctx, rows.map((r) => r.job_id), 'payout_failed', 'mario_payout_failed');
      return;
    }
    case 'charge.dispute.created': {
      const { rows } = await ctx.db.query<{ job_id: string }>('SELECT job_id FROM payments WHERE stripe_payment_intent_id = $1', [str(object.payment_intent)]);
      await flagJobs(ctx, rows.map((r) => r.job_id), 'dispute', 'mario_dispute');
      return;
    }
    default:
      // Unlisted events are acknowledged so Stripe stops retrying; the daily reconcile covers state they might have changed.
      return;
  }
}

export async function handleStripeWebhook(ctx: BookingContext, rawBody: string, signature: string | null): Promise<WebhookResult> {
  if (!signature) return { status: 400, body: { received: false, error: 'Missing signature.' } };
  let event: StripeEvent;
  try {
    event = ctx.payments.verifyWebhook(rawBody, signature, Math.floor(ctx.clock.now().getTime() / 1000));
  } catch {
    return { status: 400, body: { received: false, error: 'Invalid signature.' } };
  }
  if (typeof event.id !== 'string' || typeof event.type !== 'string' || !event.data?.object) return { status: 400, body: { received: false, error: 'Malformed event.' } };
  await ctx.db.query('INSERT INTO webhook_events (stripe_event_id, type) VALUES ($1, $2) ON CONFLICT DO NOTHING', [event.id, event.type]);
  const seen = await ctx.db.query<{ processed_at: string | null }>('SELECT processed_at FROM webhook_events WHERE stripe_event_id = $1', [event.id]);
  if (seen.rows[0]?.processed_at) return { status: 200, body: { received: true, duplicate: true } };
  // A crash after the row is written but before processed_at leaves the event unprocessed, so Stripe's retry runs it again.
  // Every handler above is a guarded, repeatable state change, so a concurrent duplicate delivery cannot apply anything twice.
  await apply(ctx, event);
  await ctx.db.query('UPDATE webhook_events SET processed_at = $2 WHERE stripe_event_id = $1 AND processed_at IS NULL', [event.id, ctx.clock.now().toISOString()]);
  return { status: 200, body: { received: true } };
}

export interface ReconcileReport {
  payments: number;
  accounts: number;
  /** Rows Stripe could not answer for; they are tried again tomorrow and never stop the rest. */
  failed: number;
}

/** Daily: asks Stripe what it holds and fixes whatever a missed webhook left behind. Safe to run any time. */
export async function reconcile(ctx: BookingContext): Promise<ReconcileReport> {
  let payments = 0;
  let failed = 0;
  const open = await ctx.db.query<{ job_id: string; stripe_payment_intent_id: string; state: string }>(
    `SELECT p.job_id, p.stripe_payment_intent_id, p.state FROM payments p JOIN jobs j ON j.id = p.job_id
     WHERE p.state IN ('held','captured') AND j.state IN ('held','accepted','payment_needed')`,
  );
  for (const row of open.rows) {
    try {
    const reading = await ctx.payments.retrievePayment(row.stripe_payment_intent_id);
    if (row.state === 'held' && reading.state === 'captured') {
      await setPayment(ctx, row.job_id, 'captured');
      if (await claim(ctx, row.job_id, ['payment_needed'], 'accepted')) await notify(ctx, row.job_id, 'customer', 'job_accepted');
      payments++;
    } else if (row.state === 'held' && reading.state === 'released') {
      if (await claim(ctx, row.job_id, ['held', 'payment_needed'], 'expired')) {
        await setPayment(ctx, row.job_id, 'released');
        await freeSlot(ctx, row.job_id);
        await notify(ctx, row.job_id, 'customer', 'declined_offer_new_slots');
        payments++;
      }
    } else if (row.state === 'captured' && reading.state === 'refunded') {
      await setPayment(ctx, row.job_id, 'refunded', { refunded_cents: reading.refundedCents });
      payments++;
    }
    } catch {
      failed++;
    }
  }
  const accounts = await ctx.db.query<{ id: string }>('SELECT id FROM mario_accounts WHERE stripe_account_id IS NOT NULL');
  for (const { id } of accounts.rows) {
    try {
      await refreshMarioAccount(ctx, id);
    } catch {
      failed++;
    }
  }
  return { payments, accounts: accounts.rows.length, failed };
}
