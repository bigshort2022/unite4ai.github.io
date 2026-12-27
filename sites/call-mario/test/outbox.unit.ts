import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MAX_ATTEMPTS, queueReminders, RETRY_MINUTES, runOutbox, textNumber } from '../src/lib/alerts/outbox.ts';
import { runAlerts } from '../src/lib/alerts/run.ts';
import { formatWindow, renderMessage } from '../src/lib/alerts/messages.ts';
import { calendarFile } from '../src/lib/alerts/ics.ts';
import { acceptJob, loadJobRow, runDeadlines } from '../src/lib/booking/service.ts';
import { bookedJob, CUSTOMER, MARIO_PHONE, makeBriefContext, type BriefTestContext } from './brief-helpers.ts';

// Source: the task's alert words: outbox for text plus email, retries at 1, 5, 15 and 60 minutes, fallback to the other channel,
// reminders at 1 h and 12 h, auto-decline at 24 h; texts carry time, ZIP and a sign-in link, never the address or photos;
// customer messages for each state with a calendar file after acceptance. docs/spec.md "Alerts".

const MIN = 60_000;
const HOUR = 60 * MIN;
const rows = async (ctx: BriefTestContext, where = '') => (await ctx.db.query<{ id: string; channel: string; kind: string; audience: string; status: string; attempts: number; last_error: string | null }>(`SELECT id, channel, kind, audience, status, attempts, last_error FROM outbox ${where} ORDER BY created_at, channel`)).rows;
const one = async (ctx: BriefTestContext, kind: string, channel: string) => (await rows(ctx)).find((r) => r.kind === kind && r.channel === channel)!;

test('a booking alerts Mario by text and email, and the customer by text and email', async () => {
  const ctx = await makeBriefContext();
  try {
    await bookedJob(ctx);
    assert.deepEqual(await runOutbox(ctx), { sent: 4, retried: 0, failed: 0, covered: 0 });
    assert.deepEqual(ctx.text.sent.map((m) => m.to).sort(), ['+14155550100', MARIO_PHONE]);
    assert.deepEqual(ctx.email.sent.map((m) => m.to).sort(), [CUSTOMER, 'mario@example.test']);
    assert.deepEqual(await runOutbox(ctx), { sent: 0, retried: 0, failed: 0, covered: 0 }, 'sent rows are not sent again');
  } finally {
    await ctx.close();
  }
});

test('Mario\'s texts and emails carry the time, ZIP and a sign-in link, and never the address, access notes, phone or a photo', async () => {
  const ctx = await makeBriefContext();
  try {
    const { id, hold } = await bookedJob(ctx);
    await runOutbox(ctx);
    const marioMessages = [...ctx.text.sent.filter((m) => m.to === MARIO_PHONE), ...ctx.email.sent.filter((m) => m.to === 'mario@example.test')];
    assert.equal(marioMessages.length, 2);
    for (const m of marioMessages) {
      assert.match(m.body, /ZIP 94110/);
      assert.match(m.body, new RegExp(`${encodeURIComponent(`/mario/job/${id}`).replace(/%/g, '%')}`));
      assert.match(m.body, /http:\/\/x\.test\/signin\?role=mario&next=/);
      assert.match(m.body, /Tue|Wed|Thu|Fri|Mon/);
      for (const secret of ['Test Street', 'Ring the bell', '415-555-0100', '4155550100', 'media', '.jpg', 'customer@example.test']) assert.ok(!m.body.includes(secret), `${secret} must not appear`);
      assert.ok(!m.attachments);
    }
    assert.ok(hold.startsAt);
  } finally {
    await ctx.close();
  }
});

test('retries wait 1, 5, 15 and 60 minutes after the 1st to 4th failure and the 5th failure ends the row', async () => {
  const ctx = await makeBriefContext();
  try {
    await bookedJob(ctx);
    ctx.text.failNext(99);
    const start = ctx.clock.now().getTime();
    await runOutbox(ctx);
    let row = await one(ctx, 'mario_new_job', 'sms');
    assert.deepEqual([row.status, row.attempts], ['pending', 1]);
    assert.deepEqual([...RETRY_MINUTES], [1, 5, 15, 60]);
    let elapsed = 0;
    for (const [i, wait] of RETRY_MINUTES.entries()) {
      ctx.clock.advance(wait * MIN - 1000);
      await runOutbox(ctx);
      assert.equal((await one(ctx, 'mario_new_job', 'sms')).attempts, i + 1, `not due ${wait} min after failure ${i + 1} minus one second`);
      ctx.clock.advance(1000);
      await runOutbox(ctx);
      elapsed += wait;
      row = await one(ctx, 'mario_new_job', 'sms');
      assert.equal(row.attempts, i + 2);
      assert.equal(ctx.clock.now().getTime() - start, elapsed * MIN);
    }
    assert.deepEqual([row.status, row.attempts, MAX_ATTEMPTS], ['failed', 5, 5]);
    assert.match(row.last_error!, /Provider unavailable/);
    ctx.clock.advance(24 * HOUR);
    await runOutbox(ctx);
    assert.equal((await one(ctx, 'mario_new_job', 'sms')).attempts, 5, 'a failed row is never retried');
  } finally {
    await ctx.close();
  }
});

test('a failing text channel falls back: the email of the same message still reaches Mario, and the text succeeds later when the provider recovers', async () => {
  const ctx = await makeBriefContext();
  try {
    await bookedJob(ctx);
    ctx.text.failNext(2);
    await runOutbox(ctx);
    assert.ok(ctx.email.sent.some((m) => m.to === 'mario@example.test'), 'email carried the alert on the first run');
    assert.equal(ctx.text.sent.filter((m) => m.to === MARIO_PHONE).length, 0);
    ctx.clock.advance(MIN);
    await runOutbox(ctx);
    ctx.clock.advance(5 * MIN);
    await runOutbox(ctx);
    assert.equal(ctx.text.sent.filter((m) => m.to === MARIO_PHONE).length, 1);
    assert.equal((await one(ctx, 'mario_new_job', 'sms')).status, 'sent');
  } finally {
    await ctx.close();
  }
});

test('with no phone for Mario the text row is covered by the email; with neither channel the message fails', async () => {
  const ctx = await makeBriefContext();
  try {
    ctx.marioPhone = undefined;
    await bookedJob(ctx);
    const run = await runOutbox(ctx);
    assert.deepEqual([run.covered, run.failed], [1, 0]);
    assert.equal((await one(ctx, 'mario_new_job', 'sms')).status, 'covered');
    assert.equal((await one(ctx, 'mario_new_job', 'email')).status, 'sent');
  } finally {
    await ctx.close();
  }
  const bare = await makeBriefContext();
  try {
    bare.marioPhone = undefined;
    await bookedJob(bare);
    await bare.db.query('UPDATE jobs SET mario_id = NULL');
    const run = await runOutbox(bare);
    assert.deepEqual([run.sent, run.failed], [2, 2], 'only Mario\'s two rows have nowhere to go');
  } finally {
    await bare.close();
  }
});

test('a row two runners reach is sent once: the lease hides it from the second runner', async () => {
  const ctx = await makeBriefContext();
  try {
    await bookedJob(ctx);
    const [a, b] = await Promise.all([runOutbox(ctx), runOutbox(ctx)]);
    assert.equal(a.sent + b.sent, 4);
    assert.equal(ctx.text.sent.length + ctx.email.sent.length, 4);
  } finally {
    await ctx.close();
  }
});

test('a provider error that echoes a phone number or email is stored without them', async () => {
  const ctx = await makeBriefContext();
  try {
    await bookedJob(ctx);
    ctx.text.send = async () => { throw new Error("The 'To' number +15005550001 is not valid for customer@example.test."); };
    await runOutbox(ctx);
    const row = await one(ctx, 'mario_new_job', 'sms');
    assert.ok(!/\d{7}|@/.test(row.last_error!), row.last_error!);
  } finally {
    await ctx.close();
  }
});

test('reminders go to Mario at 1 h and 12 h after booking while he has not answered, once each, and never after he answers', async () => {
  const ctx = await makeBriefContext();
  try {
    const { id } = await bookedJob(ctx);
    await runAlerts(ctx);
    const kinds = async () => (await rows(ctx, "WHERE kind LIKE 'mario_reminder%'")).map((r) => `${r.kind}:${r.channel}`);
    ctx.clock.advance(HOUR - 1000);
    assert.equal(await queueReminders(ctx), 0);
    ctx.clock.advance(1000);
    assert.equal(await queueReminders(ctx), 1);
    assert.equal(await queueReminders(ctx), 0, 'queued once');
    assert.deepEqual(await kinds(), ['mario_reminder_1h:email', 'mario_reminder_1h:sms']);
    ctx.clock.advance(11 * HOUR - 1000);
    assert.equal(await queueReminders(ctx), 0);
    ctx.clock.advance(1000);
    assert.equal(await queueReminders(ctx), 1);
    assert.equal((await kinds()).length, 4);
    await runOutbox(ctx);
    const reminder = ctx.text.sent.filter((m) => m.body.includes('Last half day'));
    assert.equal(reminder.length, 1);
    assert.match(reminder[0]!.body, /ZIP 94110/);

    // A late run finds both due and sends only the latest.
    const late = await bookedJob(ctx, {}, 'late@example.test', 10);
    ctx.clock.advance(13 * HOUR);
    await queueReminders(ctx);
    const lateKinds = (await rows(ctx, `WHERE job_id = '${late.id}' AND kind LIKE 'mario_reminder%'`)).map((r) => r.kind);
    assert.deepEqual([...new Set(lateKinds)], ['mario_reminder_12h']);
    assert.deepEqual((await ctx.db.query<{ reminders_sent: string[] }>('SELECT reminders_sent FROM jobs WHERE id = $1', [late.id])).rows[0]!.reminders_sent, ['1h', '12h']);

    // After Mario answers no more reminders are queued.
    const answered = await bookedJob(ctx, {}, 'answered@example.test', 12);
    await ctx.db.query("UPDATE jobs SET state = 'declined' WHERE id = $1", [answered.id]);
    ctx.clock.advance(2 * HOUR);
    await queueReminders(ctx);
    assert.equal((await rows(ctx, `WHERE job_id = '${answered.id}' AND kind LIKE 'mario_reminder%'`)).length, 0);
    assert.ok(id);
  } finally {
    await ctx.close();
  }
});

test('with no answer in 24 h the job auto-declines, the hold is released and the customer is offered new slots; a late accept is refused', async () => {
  const ctx = await makeBriefContext();
  try {
    const { id } = await bookedJob(ctx);
    ctx.clock.advance(24 * HOUR - 1000);
    assert.equal((await runDeadlines(ctx)).expired, 0);
    ctx.clock.advance(1000);
    assert.equal((await acceptJob(ctx, id)).ok, false);
    assert.equal((await runDeadlines(ctx)).expired, 1);
    assert.equal((await loadJobRow(ctx, id))!.state, 'expired');
    assert.equal((await ctx.db.query<{ state: string }>('SELECT state FROM payments WHERE job_id = $1', [id])).rows[0]!.state, 'released');
    assert.equal((await ctx.db.query('SELECT 1 FROM slots WHERE job_id = $1', [id])).rows.length, 0);
    await runAlerts(ctx);
    assert.ok(ctx.text.sent.some((m) => m.to === '+14155550100' && /Pick a new time/.test(m.body)));
    // No reminder is queued for an expired job.
    assert.equal(await queueReminders(ctx), 0);
  } finally {
    await ctx.close();
  }
});

test('customer messages: booked, accepted with a calendar file, payment needed, declined, and refunds', async () => {
  const facts = { jobId: 'job_1', audience: 'customer' as const, baseUrl: 'http://x.test', timezone: 'America/Los_Angeles', windowStart: new Date('2026-01-13T17:00:00Z'), windowEnd: new Date('2026-01-13T19:00:00Z'), zip: '94110', checklist: { address: { street: '1 Test Street', zip: '94110' } }, amountCents: 11900, now: new Date('2026-01-05T17:00:00Z') };
  const text = (kind: string) => renderMessage({ ...facts, kind, channel: 'sms' }).body;
  assert.match(text('customer_booked'), /held, not charged/);
  assert.match(text('job_accepted'), /charged \$119\.00/);
  assert.match(text('payment_needed'), /could not be charged.*signin\?next=%2Fjob%2Fjob_1%2Fbook/);
  assert.match(text('declined_offer_new_slots'), /not charged.*Pick a new time/);
  assert.match(text('mario_cancelled_refund'), /full refund/);
  assert.match(text('mario_unsafe_refund'), /unsafe.*full refund/);
  assert.match(text('customer_booked'), /Tue, Jan 13, 9:00 AM to 11:00 AM/);

  const email = renderMessage({ ...facts, kind: 'job_accepted', channel: 'email' });
  assert.equal(email.attachments?.length, 1);
  assert.equal(email.attachments![0]!.contentType, 'text/calendar');
  assert.equal(renderMessage({ ...facts, kind: 'job_accepted', channel: 'sms' }).attachments, undefined);
  assert.equal(renderMessage({ ...facts, kind: 'customer_booked', channel: 'email' }).attachments, undefined);
});

test('the calendar file has the window in UTC, the customer\'s own address, CRLF lines and escaped text', () => {
  const ics = calendarFile({ jobId: 'job_1', start: new Date('2026-01-13T17:00:00Z'), end: new Date('2026-01-13T19:00:00Z'), now: new Date('2026-01-05T17:00:00Z'), location: '1 Test Street, Apt 2; 94110' });
  assert.match(ics, /^BEGIN:VCALENDAR\r\n/);
  assert.match(ics, /\r\nDTSTART:20260113T170000Z\r\n/);
  assert.match(ics, /\r\nDTEND:20260113T190000Z\r\n/);
  assert.match(ics, /\r\nUID:job_1@call-mario\r\n/);
  assert.match(ics, /LOCATION:1 Test Street\\, Apt 2\; 94110\r\n/);
  assert.ok(ics.endsWith('END:VCALENDAR\r\n'));
  for (const line of ics.split('\r\n')) assert.ok(Buffer.byteLength(line) <= 75, line);
});

test('an accepted job emails the customer the calendar file through the outbox', async () => {
  const ctx = await makeBriefContext();
  try {
    const { id } = await bookedJob(ctx);
    assert.ok((await acceptJob(ctx, id)).ok);
    await runOutbox(ctx);
    const mail = ctx.email.sent.find((m) => m.to === CUSTOMER && m.subject?.includes('confirmed'))!;
    assert.match(mail.attachments![0]!.content, /LOCATION:1 Test Street 94110/);
  } finally {
    await ctx.close();
  }
});

test('phone numbers become E.164 for texts, and anything else has no text destination', () => {
  assert.equal(textNumber('415-555-0100'), '+14155550100');
  assert.equal(textNumber('(415) 555 0100'), '+14155550100');
  assert.equal(textNumber('1 415 555 0100'), '+14155550100');
  assert.equal(textNumber('+1 415 555 0100'), '+14155550100');
  assert.equal(textNumber('555-0100'), null);
  assert.equal(textNumber(undefined), null);
  assert.equal(formatWindow(null, null, 'America/Los_Angeles'), 'a time to be set');
});
