import { isLive, type Env } from '../env.ts';
import { systemClock, type Clock } from '../clock.ts';
import { createPgliteDatabase, migrate, type Database } from './database.ts';
import { FakeEmail, FakeText, ResendEmail, TwilioText, type EmailAdapter, type TextAdapter } from './messaging.ts';
import { ClaudeMediaSummary, RecordedMediaSummary, type MediaSummaryAdapter } from './media-summary.ts';
import { FakePayments, type PaymentsAdapter } from './payments.ts';
import { StripePayments } from './stripe-payments.ts';
import { FakeStorage } from './storage.ts';

export interface Adapters {
  storage: FakeStorage;
  database: Database;
  payments: PaymentsAdapter;
  email: EmailAdapter;
  text: TextAdapter;
  mediaSummary: MediaSummaryAdapter;
  clock: Clock;
}

/** The scaffold wires only fakes. Live adapters arrive with the go-live plan, behind the sandbox guard. */
export async function createAdapters(env: Env, overrides: Partial<Adapters> = {}): Promise<Adapters> {
  if (isLive(env)) throw new Error('Live adapters are not built yet; see docs/runbook.md, go-live.');
  if (Boolean(env.STRIPE_SECRET_KEY) !== Boolean(env.STRIPE_WEBHOOK_SECRET)) throw new Error('Set both STRIPE_SECRET_KEY and STRIPE_WEBHOOK_SECRET, or neither to use the fake.');
  const database = overrides.database ?? (await createPgliteDatabase());
  if (!overrides.database) await migrate(database);
  return {
    storage: new FakeStorage(),
    payments:
      env.STRIPE_SECRET_KEY && env.STRIPE_WEBHOOK_SECRET
        ? new StripePayments({ secretKey: env.STRIPE_SECRET_KEY, webhookSecret: env.STRIPE_WEBHOOK_SECRET, connectWebhookSecret: env.STRIPE_CONNECT_WEBHOOK_SECRET, live: false })
        : new FakePayments(),
    // A provider is built only when its key is set; the sandbox guard has already refused live Stripe and Twilio keys.
    email: env.RESEND_API_KEY ? new ResendEmail({ apiKey: env.RESEND_API_KEY, from: env.ALERT_FROM_EMAIL ?? 'onboarding@resend.dev' }) : new FakeEmail(),
    text: env.TWILIO_ACCOUNT_SID && env.TWILIO_AUTH_TOKEN && env.TWILIO_FROM_NUMBER ? new TwilioText({ accountSid: env.TWILIO_ACCOUNT_SID, authToken: env.TWILIO_AUTH_TOKEN, from: env.TWILIO_FROM_NUMBER }) : new FakeText(),
    mediaSummary: env.ANTHROPIC_API_KEY ? new ClaudeMediaSummary({ apiKey: env.ANTHROPIC_API_KEY }) : new RecordedMediaSummary(),
    clock: systemClock,
    ...overrides,
    database,
  };
}
