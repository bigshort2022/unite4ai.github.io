import { test } from 'node:test';
import assert from 'node:assert/strict';
import { StripePayments, STRIPE_API_VERSION } from '../src/lib/adapters/stripe-payments.ts';
import { createAdapters } from '../src/lib/adapters/index.ts';
import { FakePayments } from '../src/lib/adapters/payments.ts';
import { stripeSignatureHeader } from '../src/lib/adapters/stripe-signature.ts';
import { parseEnv } from '../src/lib/env.ts';

// Source: the captain's goal: Stripe test mode only, no live keys, no real charges. These tests pin the requests the adapter sends
// (shapes from Stripe's API reference) and how it reads Stripe's answers; `npm run stripe:acceptance` runs the same adapter against
// Stripe's real test API.

interface Call {
  method: string;
  path: string;
  headers: Record<string, string>;
  form: URLSearchParams;
}

function stub(answers: Array<{ status?: number; body: unknown }>) {
  const calls: Call[] = [];
  const fetchStub: typeof fetch = async (input, init) => {
    const url = new URL(String(input));
    calls.push({ method: init?.method ?? 'GET', path: `${url.pathname}${url.search}`, headers: init?.headers as Record<string, string>, form: new URLSearchParams(String(init?.body ?? url.search.slice(1))) });
    const answer = answers.shift() ?? { body: {} };
    return new Response(JSON.stringify(answer.body), { status: answer.status ?? 200 });
  };
  return { calls, payments: new StripePayments({ secretKey: 'sk_test_fake', webhookSecret: 'whsec_x', live: false, fetch: fetchStub }) };
}

test('a live key is refused outside live mode, a test key is accepted', () => {
  assert.throws(() => new StripePayments({ secretKey: 'sk_live_abc', webhookSecret: 'w', live: false }), /not a test key/);
  assert.throws(() => new StripePayments({ secretKey: 'rk_live_abc', webhookSecret: 'w', live: false }), /not a test key/);
  assert.doesNotThrow(() => new StripePayments({ secretKey: 'rk_test_abc', webhookSecret: 'w', live: false }));
});

test('hold sends a manual-capture, confirmed intent with the pinned API version and an idempotency key', async () => {
  const { calls, payments } = stub([{ body: { id: 'pi_1', status: 'requires_capture' } }]);
  const out = await payments.hold({ jobId: 'job_1', amountCents: 11900, paymentMethod: 'pm_card_visa', idempotencyKey: 'hold:job_1:slt_1' });
  assert.deepEqual(out, { ok: true, paymentIntentId: 'pi_1' });
  const [call] = calls;
  assert.equal(call!.path, '/v1/payment_intents');
  assert.equal(call!.headers['Stripe-Version'], STRIPE_API_VERSION);
  assert.equal(call!.headers['Idempotency-Key'], 'hold:job_1:slt_1');
  assert.equal(call!.headers.Authorization, 'Bearer sk_test_fake');
  assert.deepEqual(Object.fromEntries(call!.form), {
    amount: '11900',
    currency: 'usd',
    payment_method: 'pm_card_visa',
    capture_method: 'manual',
    confirm: 'true',
    'automatic_payment_methods[enabled]': 'true',
    'automatic_payment_methods[allow_redirects]': 'never',
    transfer_group: 'job_1',
    'metadata[job_id]': 'job_1',
  });
});

test('a card_declined error and an authentication_required error book nothing; other errors are thrown', async () => {
  const declined = stub([{ status: 402, body: { error: { code: 'card_declined', decline_code: 'generic_decline', message: 'Your card was declined.' } } }]);
  assert.deepEqual(await declined.payments.hold({ jobId: 'j', amountCents: 100, paymentMethod: 'pm_card_chargeDeclined' }), { ok: false, reason: 'card_declined' });
  const auth = stub([{ status: 402, body: { error: { code: 'authentication_required', message: 'Authentication required.' } } }]);
  assert.deepEqual(await auth.payments.hold({ jobId: 'j', amountCents: 100, paymentMethod: 'pm_card_authenticationRequiredChargeDeclined' }), { ok: false, reason: 'authentication_failed' });
  const broken = stub([{ status: 500, body: { error: { message: 'boom' } } }]);
  await assert.rejects(broken.payments.hold({ jobId: 'j', amountCents: 100, paymentMethod: 'pm' }), /boom/);
});

test('a card that needs a 3-D Secure challenge cancels its intent so no authorization lingers', async () => {
  const { calls, payments } = stub([{ body: { id: 'pi_3ds', status: 'requires_action' } }, { body: {} }]);
  assert.deepEqual(await payments.hold({ jobId: 'j', amountCents: 100, paymentMethod: 'pm_card_threeDSecure2Required' }), { ok: false, reason: 'authentication_required' });
  assert.equal(calls[1]!.path, '/v1/payment_intents/pi_3ds/cancel');
});

test('capture, release and a partial refund call the matching Stripe endpoints', async () => {
  const { calls, payments } = stub([]);
  await payments.capture('pi_1');
  await payments.release('pi_2');
  await payments.refund('pi_3', 9400);
  await payments.refund('pi_3');
  assert.deepEqual(calls.map((c) => c.path), ['/v1/payment_intents/pi_1/capture', '/v1/payment_intents/pi_2/cancel', '/v1/refunds', '/v1/refunds']);
  assert.deepEqual(Object.fromEntries(calls[2]!.form), { payment_intent: 'pi_3', amount: '9400' });
  assert.deepEqual(Object.fromEntries(calls[3]!.form), { payment_intent: 'pi_3' });
});

test('the transfer to Mario is tied to the captured charge and the job', async () => {
  const { calls, payments } = stub([{ body: { id: 'pi_1', latest_charge: 'ch_1', metadata: { job_id: 'job_1' } } }, { body: { id: 'tr_1' } }]);
  await payments.transferToMario('pi_1', 'acct_1', 11900);
  assert.equal(calls[1]!.path, '/v1/transfers');
  assert.deepEqual(Object.fromEntries(calls[1]!.form), {
    amount: '11900',
    currency: 'usd',
    destination: 'acct_1',
    source_transaction: 'ch_1',
    transfer_group: 'job_1',
    'metadata[job_id]': 'job_1',
  });
});

test('payment readings map Stripe statuses to app states', async () => {
  const read = async (body: unknown) => stub([{ body }]).payments.retrievePayment('pi_1');
  assert.deepEqual(await read({ status: 'requires_capture' }), { state: 'held', refundedCents: 0 });
  assert.deepEqual(await read({ status: 'canceled' }), { state: 'released', refundedCents: 0 });
  assert.deepEqual(await read({ status: 'succeeded', latest_charge: { id: 'ch', amount_refunded: 0 } }), { state: 'captured', refundedCents: 0 });
  assert.deepEqual(await read({ status: 'succeeded', latest_charge: { id: 'ch', amount_refunded: 4000 } }), { state: 'refunded', refundedCents: 4000 });
});

test('Connect: an Express account that requests only the transfers capability, a hosted onboarding link, and a flags-only reading', async () => {
  const { calls, payments } = stub([{ body: { id: 'acct_1' } }, { body: { url: 'https://connect.stripe.com/setup/e/abc' } }, { body: { details_submitted: true, charges_enabled: false, payouts_enabled: true, requirements: { currently_due: ['external_account'] } } }]);
  assert.deepEqual(await payments.createConnectedAccount({ email: 'mario@example.test' }), { accountId: 'acct_1' });
  assert.equal(calls[0]!.form.get('type'), 'express');
  assert.equal(calls[0]!.form.get('capabilities[transfers][requested]'), 'true');
  assert.deepEqual(await payments.createOnboardingLink({ accountId: 'acct_1', returnUrl: 'https://x.test/r', refreshUrl: 'https://x.test/f' }), { url: 'https://connect.stripe.com/setup/e/abc' });
  assert.deepEqual(Object.fromEntries(calls[1]!.form), { account: 'acct_1', type: 'account_onboarding', return_url: 'https://x.test/r', refresh_url: 'https://x.test/f' });
  assert.deepEqual(await payments.retrieveAccount('acct_1'), { detailsSubmitted: true, chargesEnabled: false, payoutsEnabled: true });
});

test('webhooks verify with Stripe\'s t=,v1= scheme, accept any v1 during a secret rotation, and refuse replays older than five minutes', () => {
  const { payments } = stub([]);
  const body = JSON.stringify({ id: 'evt_1', type: 'x', data: { object: {} } });
  const now = 1_800_000_000;
  const header = stripeSignatureHeader(body, 'whsec_x', now);
  assert.equal(payments.verifyWebhook(body, header, now + 10).id, 'evt_1');
  assert.equal(payments.verifyWebhook(body, `t=${now},v1=${'0'.repeat(64)},${header.split(',')[1]}`, now).id, 'evt_1');
  assert.throws(() => payments.verifyWebhook(body, header, now + 301), /tolerance/);
  assert.throws(() => payments.verifyWebhook(body, stripeSignatureHeader(body, 'whsec_other', now), now), /signature/);
});

test('createAdapters uses the real adapter only with both test keys, the fake with neither, and refuses one without the other', async () => {
  const withKeys = await createAdapters(parseEnv({ STRIPE_SECRET_KEY: 'sk_test_x', STRIPE_WEBHOOK_SECRET: 'whsec_x' }));
  try {
    assert.ok(withKeys.payments instanceof StripePayments);
  } finally {
    await withKeys.database.close();
  }
  const fake = await createAdapters(parseEnv({}));
  try {
    assert.ok(fake.payments instanceof FakePayments);
  } finally {
    await fake.database.close();
  }
  await assert.rejects(createAdapters(parseEnv({ STRIPE_SECRET_KEY: 'sk_test_x' })), /both/);
});

test('Connect events signed with the Connect endpoint secret verify; an unknown secret still fails', () => {
  const payments = new StripePayments({ secretKey: 'sk_test_x', webhookSecret: 'whsec_platform', connectWebhookSecret: 'whsec_connect', live: false });
  const now = 1_800_000_000;
  const body = JSON.stringify({ id: 'evt_c', type: 'account.updated', data: { object: { id: 'acct_1' } } });
  assert.equal(payments.verifyWebhook(body, stripeSignatureHeader(body, 'whsec_connect', now), now).id, 'evt_c');
  assert.equal(payments.verifyWebhook(body, stripeSignatureHeader(body, 'whsec_platform', now), now).id, 'evt_c');
  assert.throws(() => payments.verifyWebhook(body, stripeSignatureHeader(body, 'whsec_other', now), now), /signature/);
});
