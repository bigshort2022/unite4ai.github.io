import type { BriefContext } from '../brief/context.ts';
import { notify } from '../booking/service.ts';
import { ACCEPT_HOURS } from '../booking/config.ts';
import { renderMessage } from './messages.ts';
import type { Checklist } from '../capture/checklist.ts';

/** Alert sender. Spec: docs/spec.md, "Alerts". Each outbox row is one message on one channel. */

/** Minutes to wait after the 1st, 2nd, 3rd and 4th failed attempt. A 5th failure ends the row. */
export const RETRY_MINUTES = [1, 5, 15, 60] as const;
export const MAX_ATTEMPTS = RETRY_MINUTES.length + 1;
/** A row being sent is hidden from other runners for this long, so a crashed run's row comes back. */
export const LEASE_MINUTES = 5;
/** Hours after booking at which a job still waiting for Mario's answer gets a reminder. */
export const REMINDER_HOURS = [1, 12] as const;

const MIN = 60_000;
const HOUR = 3_600_000;

interface DueRow {
  id: string;
  job_id: string;
  channel: 'sms' | 'email';
  kind: string;
  audience: 'customer' | 'mario';
  attempts: number;
  group_id: string | null;
}

interface JobFacts {
  customer_email: string;
  checklist: Checklist;
  window_start: string | null;
  window_end: string | null;
  zip: string | null;
  quote_cents: number | null;
  mario_email: string | null;
  timezone: string | null;
}

/** Texts go to a US number in E.164 form; anything else has no text destination. */
export function textNumber(raw: string | undefined): string | null {
  const digits = (raw ?? '').replace(/\D/g, '');
  if (/^\+/.test((raw ?? '').trim()) && digits.length >= 11 && digits.length <= 15) return `+${digits}`;
  if (digits.length === 10) return `+1${digits}`;
  if (digits.length === 11 && digits.startsWith('1')) return `+${digits}`;
  return null;
}

/** Provider errors can echo a phone number or address; the stored reason keeps only the provider and status. */
function reasonOf(error: unknown): string {
  const text = error instanceof Error ? `${error.name}: ${error.message}` : 'Unknown error';
  // A phone number has 10 digits or more (or a plus sign); a status such as "400 (21211)" is shorter and stays.
  const hideNumbers = (match: string) => (match.replace(/\D/g, '').length >= 10 || (match.startsWith('+') && match.replace(/\D/g, '').length >= 7) ? '[number]' : match);
  return text.replace(/\+?\d[\d\s().-]{5,}\d/g, hideNumbers).replace(/[^\s@]+@[^\s@]+/g, '[email]').slice(0, 120);
}

export interface OutboxRun {
  sent: number;
  retried: number;
  failed: number;
  covered: number;
}

export async function runOutbox(ctx: BriefContext, limit = 50): Promise<OutboxRun> {
  const run: OutboxRun = { sent: 0, retried: 0, failed: 0, covered: 0 };
  const now = ctx.clock.now();
  const due = await ctx.db.query<DueRow>(
    "SELECT id, job_id, channel, kind, audience, attempts, group_id FROM outbox WHERE status = 'pending' AND next_attempt_at <= $1 ORDER BY next_attempt_at, id LIMIT $2",
    [now.toISOString(), limit],
  );
  for (const candidate of due.rows) {
    // Lease the row; if another runner already took it, this update finds nothing.
    const leased = await ctx.db.query("UPDATE outbox SET next_attempt_at = $2 WHERE id = $1 AND status = 'pending' AND next_attempt_at <= $3 RETURNING id", [
      candidate.id,
      new Date(now.getTime() + LEASE_MINUTES * MIN).toISOString(),
      now.toISOString(),
    ]);
    if (leased.rows.length === 0) continue;
    await deliver(ctx, candidate, run);
  }
  return run;
}

async function deliver(ctx: BriefContext, row: DueRow, run: OutboxRun): Promise<void> {
  const now = ctx.clock.now();
  const { rows } = await ctx.db.query<JobFacts>(
    `SELECT j.customer_email, j.checklist, j.window_start, j.window_end, j.zip, j.quote_cents, m.email AS mario_email, m.timezone
     FROM jobs j LEFT JOIN mario_accounts m ON m.id = j.mario_id WHERE j.id = $1`,
    [row.job_id],
  );
  const job = rows[0];
  const destination = (channel: 'sms' | 'email'): string | null | undefined =>
    row.audience === 'customer'
      ? channel === 'email' ? job?.customer_email : textNumber(job?.checklist.phone)
      : channel === 'email' ? job?.mario_email : textNumber(ctx.marioPhone);
  const to = destination(row.channel);
  if (!job || !to) {
    // No destination on this channel. The sibling row covers it when the sibling has somewhere to go; otherwise this one has failed.
    const other = row.channel === 'sms' ? 'email' : 'sms';
    const sibling = row.group_id ? (await ctx.db.query<{ id: string }>("SELECT id FROM outbox WHERE group_id = $1 AND id <> $2 AND channel = $3 AND status IN ('pending','sent')", [row.group_id, row.id, other])).rows[0] : undefined;
    const status = sibling && destination(other) ? 'covered' : 'failed';
    await ctx.db.query('UPDATE outbox SET status = $2, last_error = $3 WHERE id = $1', [row.id, status, 'No destination on this channel.']);
    run[status]++;
    return;
  }
  const message = renderMessage({
    jobId: row.job_id,
    kind: row.kind,
    audience: row.audience,
    channel: row.channel,
    baseUrl: ctx.baseUrl,
    timezone: job.timezone ?? 'America/Los_Angeles',
    windowStart: job.window_start ? new Date(job.window_start) : null,
    windowEnd: job.window_end ? new Date(job.window_end) : null,
    zip: job.zip,
    checklist: job.checklist,
    amountCents: job.quote_cents,
    now,
  });
  const attempts = row.attempts + 1;
  try {
    if (row.channel === 'email') await ctx.email.send({ to, ...message });
    else await ctx.text.send({ to, body: message.body });
    await ctx.db.query("UPDATE outbox SET status = 'sent', sent_at = $2, attempts = $3, last_error = NULL WHERE id = $1", [row.id, now.toISOString(), attempts]);
    run.sent++;
  } catch (error) {
    if (attempts >= MAX_ATTEMPTS) {
      await ctx.db.query("UPDATE outbox SET status = 'failed', attempts = $2, last_error = $3 WHERE id = $1", [row.id, attempts, reasonOf(error)]);
      run.failed++;
    } else {
      const next = new Date(now.getTime() + RETRY_MINUTES[attempts - 1]! * MIN);
      await ctx.db.query('UPDATE outbox SET attempts = $2, next_attempt_at = $3, last_error = $4 WHERE id = $1', [row.id, attempts, next.toISOString(), reasonOf(error)]);
      run.retried++;
    }
  }
}

/** Queues the 1 h and 12 h reminders for held jobs Mario has not answered. The clock starts when the job was booked, which is the accept deadline less the accept window. */
export async function queueReminders(ctx: BriefContext): Promise<number> {
  const now = ctx.clock.now();
  const held = await ctx.db.query<{ id: string; accept_by: string; reminders_sent: string[] }>("SELECT id, accept_by, reminders_sent FROM jobs WHERE state = 'held' AND accept_by > $1", [now.toISOString()]);
  let queued = 0;
  for (const job of held.rows) {
    const bookedAt = new Date(job.accept_by).getTime() - ACCEPT_HOURS * HOUR;
    // A run that comes late finds several reminders due; only the latest is worth sending, the earlier ones are marked done.
    const dueTags = REMINDER_HOURS.filter((h) => now.getTime() >= bookedAt + h * HOUR && !job.reminders_sent.includes(`${h}h`)).map((h) => `${h}h`);
    for (const [i, tag] of dueTags.entries()) {
      // The guarded append lets exactly one runner queue each reminder.
      const claimed = await ctx.db.query("UPDATE jobs SET reminders_sent = array_append(reminders_sent, $2) WHERE id = $1 AND state = 'held' AND NOT ($2 = ANY(reminders_sent)) RETURNING id", [job.id, tag]);
      if (claimed.rows.length === 0 || i < dueTags.length - 1) continue;
      await notify(ctx, job.id, 'mario', `mario_reminder_${tag}`);
      queued++;
    }
  }
  return queued;
}
