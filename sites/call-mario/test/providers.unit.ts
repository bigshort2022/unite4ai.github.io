import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ProviderError, ResendEmail, TwilioText } from '../src/lib/adapters/messaging.ts';
import { createAdapters } from '../src/lib/adapters/index.ts';
import { loadEnv, SandboxGuardError } from '../src/lib/env.ts';
import { runOutbox } from '../src/lib/alerts/outbox.ts';
import type { BriefContext } from '../src/lib/brief/context.ts';
import { bookedJob, makeBriefContext } from './brief-helpers.ts';

// Source: the task's acceptance: "outbox failure cases with Twilio test credentials and Resend test addresses". The recorded answers
// follow Twilio's documented test-number errors and Resend's documented validation error; no request leaves this machine.

const recorded = JSON.parse(readFileSync(join(import.meta.dirname, 'fixtures/provider-errors.json'), 'utf8')) as Record<string, { status: number; body: unknown }>;

function replay(answer: { status: number; body: unknown }) {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  const fetchFn = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return new Response(JSON.stringify(answer.body), { status: answer.status });
  }) as typeof fetch;
  return { fetchFn, calls };
}

test('Twilio text: a form post to the account\'s Messages resource from the test sender; an invalid-number answer is a provider error without the number', async () => {
  const ok = replay(recorded.twilioQueued!);
  const text = new TwilioText({ accountSid: 'ACtest0000', authToken: 'test-token', from: '+15005550006', fetch: ok.fetchFn });
  await text.send({ to: '+15005550009', body: 'hello' });
  assert.equal(ok.calls[0]!.url, 'https://api.twilio.com/2010-04-01/Accounts/ACtest0000/Messages.json');
  assert.deepEqual(Object.fromEntries(new URLSearchParams(ok.calls[0]!.init.body as string)), { To: '+15005550009', From: '+15005550006', Body: 'hello' });
  assert.match((ok.calls[0]!.init.headers as Record<string, string>).authorization!, /^Basic /);

  const bad = new TwilioText({ accountSid: 'ACtest0000', authToken: 'test-token', from: '+15005550006', fetch: replay(recorded.twilioInvalidTo!).fetchFn });
  const error = await bad.send({ to: '+15005550001', body: 'hello' }).catch((e: unknown) => e);
  assert.ok(error instanceof ProviderError);
  assert.deepEqual([error.status, error.code], [400, '21211']);
  assert.ok(!error.message.includes('5005550001'));
});

test('Resend email: bearer-authorized post with the calendar attachment; the bounce answer is a provider error', async () => {
  const ok = replay(recorded.resendOk!);
  const email = new ResendEmail({ apiKey: 're_test_fixture', from: 'onboarding@resend.dev', fetch: ok.fetchFn });
  await email.send({ to: 'delivered@resend.dev', subject: 'Hi', body: 'Body', attachments: [{ filename: 'a.ics', contentType: 'text/calendar', content: 'BEGIN' }] });
  const sent = JSON.parse(ok.calls[0]!.init.body as string);
  assert.deepEqual([ok.calls[0]!.url, sent.to, sent.from], ['https://api.resend.com/emails', ['delivered@resend.dev'], 'onboarding@resend.dev']);
  assert.equal(sent.attachments[0].content, Buffer.from('BEGIN').toString('base64'));
  assert.equal((ok.calls[0]!.init.headers as Record<string, string>).authorization, 'Bearer re_test_fixture');

  const bad = new ResendEmail({ apiKey: 're_test_fixture', from: 'onboarding@resend.dev', fetch: replay(recorded.resendBounce!).fetchFn });
  await assert.rejects(bad.send({ to: 'bounced@resend.dev', subject: 'Hi', body: 'Body' }), (e: ProviderError) => e.status === 422 && e.code === 'validation_error');
});

test('through the outbox, a Twilio invalid-number answer retries on schedule while the email still goes out', async () => {
  const ctx = await makeBriefContext();
  try {
    await bookedJob(ctx);
    const twilio = new TwilioText({ accountSid: 'ACtest0000', authToken: 'test-token', from: '+15005550006', fetch: replay(recorded.twilioInvalidTo!).fetchFn });
    (ctx as BriefContext).text = twilio;
    const run = await runOutbox(ctx);
    assert.deepEqual([run.sent, run.retried], [2, 2], 'both emails sent, both texts waiting for retry');
    const row = (await ctx.db.query<{ attempts: number; last_error: string; next_attempt_at: Date }>("SELECT attempts, last_error, next_attempt_at FROM outbox WHERE channel = 'sms' AND kind = 'mario_new_job'")).rows[0]!;
    assert.equal(row.attempts, 1);
    assert.equal(row.last_error, 'ProviderError: Twilio answered 400 (21211)');
    assert.equal(new Date(row.next_attempt_at).getTime() - ctx.clock.now().getTime(), 60_000);
  } finally {
    await ctx.close();
  }
});

test('the sandbox wires the fakes unless a provider key is set, and live Twilio credentials are refused outside production', async () => {
  const none = await createAdapters(loadEnv({}));
  assert.equal(none.email.constructor.name, 'FakeEmail');
  assert.equal(none.text.constructor.name, 'FakeText');
  assert.equal(none.mediaSummary.constructor.name, 'RecordedMediaSummary');
  await none.database.close();
  const test = await createAdapters(loadEnv({ RESEND_API_KEY: 're_test', TWILIO_ACCOUNT_SID: 'ACtest', TWILIO_AUTH_TOKEN: 't', TWILIO_FROM_NUMBER: '+15005550006', ANTHROPIC_API_KEY: 'k' }));
  assert.deepEqual([test.email.constructor.name, test.text.constructor.name, test.mediaSummary.constructor.name], ['ResendEmail', 'TwilioText', 'ClaudeMediaSummary']);
  await test.database.close();
  assert.throws(() => loadEnv({ TWILIO_ACCOUNT_SID: 'ACreal', TWILIO_AUTH_TOKEN: 't', TWILIO_FROM_NUMBER: '+14155550123' }), SandboxGuardError);
});
