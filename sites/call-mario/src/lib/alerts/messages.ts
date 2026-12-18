import type { Message } from '../adapters/messaging.ts';
import type { Checklist } from '../capture/checklist.ts';
import { calendarFile } from './ics.ts';

/** What each alert says. Mario's texts and emails carry the time, the ZIP and a sign-in link only: never the address or photos. */

export interface MessageFacts {
  jobId: string;
  kind: string;
  audience: 'customer' | 'mario';
  channel: 'sms' | 'email';
  baseUrl: string;
  timezone: string;
  windowStart: Date | null;
  windowEnd: Date | null;
  zip: string | null;
  checklist: Checklist;
  amountCents: number | null;
  now: Date;
}

export function formatWindow(start: Date | null, end: Date | null, timezone: string): string {
  if (!start || !end) return 'a time to be set';
  const day = new Intl.DateTimeFormat('en-US', { timeZone: timezone, weekday: 'short', month: 'short', day: 'numeric' }).format(start);
  const time = new Intl.DateTimeFormat('en-US', { timeZone: timezone, hour: 'numeric', minute: '2-digit' });
  return `${day}, ${time.format(start)} to ${time.format(end)}`;
}

const dollars = (cents: number | null) => (cents === null ? '' : `$${(cents / 100).toFixed(2)}`);

interface Copy {
  subject: string;
  text: string;
}

function marioCopy(kind: string, when: string, zip: string): Copy {
  const where = `ZIP ${zip}`;
  switch (kind) {
    case 'mario_new_job':
      return { subject: 'New Call Mario job', text: `New job: ${when}, ${where}. Answer within 24 hours.` };
    case 'mario_reminder_1h':
      return { subject: 'Call Mario job waiting', text: `Still waiting for your answer: ${when}, ${where}. The offer ends in 23 hours.` };
    case 'mario_reminder_12h':
      return { subject: 'Call Mario job ends soon', text: `Last half day to answer: ${when}, ${where}. Without an answer the job is released.` };
    case 'mario_job_cancelled':
      return { subject: 'Call Mario job cancelled', text: `The customer cancelled: ${when}, ${where}.` };
    case 'mario_rescheduled':
      return { subject: 'Call Mario job moved', text: `The customer moved the job to ${when}, ${where}.` };
    case 'mario_payout_failed':
      return { subject: 'Call Mario payout failed', text: `A payout for the job on ${when}, ${where} failed. Check your Stripe account.` };
    case 'mario_dispute':
      return { subject: 'Call Mario payment disputed', text: `The customer disputed the payment for ${when}, ${where}.` };
    default:
      return { subject: 'Call Mario job update', text: `Job update: ${when}, ${where}.` };
  }
}

function customerCopy(kind: string, when: string, amount: string, bookUrl: string): Copy {
  switch (kind) {
    case 'customer_booked':
      return { subject: 'Mario has your request', text: `We asked Mario about ${when}. Your card is held, not charged. He has 24 hours to answer.` };
    case 'job_accepted':
      return { subject: 'Mario confirmed your TV mount', text: `Mario confirmed ${when}.${amount ? ` Your card was charged ${amount}.` : ''} Cancel for free until 48 hours before the window.` };
    case 'declined_offer_new_slots':
      return { subject: 'Pick a new time with Mario', text: `Mario could not take ${when}. Your card was not charged. Pick a new time: ${bookUrl}` };
    case 'payment_needed':
      return { subject: 'Payment needed for your TV mount', text: `Mario accepted ${when}, but your card could not be charged. Pay to keep the booking: ${bookUrl}` };
    case 'mario_cancelled_refund':
      return { subject: 'Mario cancelled your booking', text: `Mario cancelled ${when}. You get a full refund.` };
    case 'mario_unsafe_refund':
      return { subject: 'Mario could not mount your TV', text: `Mario found the wall unsafe for mounting on ${when}. You get a full refund.` };
    default:
      return { subject: 'Call Mario update', text: `Update on your booking for ${when}: ${bookUrl}` };
  }
}

/** The recipient is added by the sender; this builds subject, body and, for the accepted-job email, the calendar file. */
export function renderMessage(facts: MessageFacts): { subject: string; body: string; attachments?: Message['attachments'] } {
  const when = formatWindow(facts.windowStart, facts.windowEnd, facts.timezone);
  if (facts.audience === 'mario') {
    const link = `${facts.baseUrl}/signin?role=mario&next=${encodeURIComponent(`/mario/job/${facts.jobId}`)}`;
    const { subject, text } = marioCopy(facts.kind, when, facts.zip ?? 'unknown');
    const tail = facts.channel === 'email' ? ' The address, photos and customer answers are in the brief after you sign in.' : '';
    return { subject, body: `${text}${tail} Sign in: ${link}` };
  }
  const bookUrl = `${facts.baseUrl}/signin?next=${encodeURIComponent(`/job/${facts.jobId}/book`)}`;
  const { subject, text } = customerCopy(facts.kind, when, dollars(facts.amountCents), bookUrl);
  const message = { subject, body: facts.channel === 'sms' || ['declined_offer_new_slots', 'payment_needed'].includes(facts.kind) ? text : `${text} Manage your booking: ${bookUrl}` };
  if (facts.kind === 'job_accepted' && facts.channel === 'email' && facts.windowStart && facts.windowEnd) {
    const a = facts.checklist.address;
    const location = [a?.street, a?.zip].filter(Boolean).join(' ');
    return { ...message, attachments: [{ filename: 'mario-visit.ics', contentType: 'text/calendar', content: calendarFile({ jobId: facts.jobId, start: facts.windowStart, end: facts.windowEnd, now: facts.now, location }) }] };
  }
  return message;
}
