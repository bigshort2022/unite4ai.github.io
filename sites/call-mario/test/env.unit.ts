import { test } from 'node:test';
import assert from 'node:assert/strict';
import { assertSandbox, liveCredentialNames, loadEnv, parseEnv, SandboxGuardError } from '../src/lib/env.ts';

// Source: the accepted plan's sandbox guard: live Stripe or Twilio keys need VERCEL_ENV=production and CALL_MARIO_LIVE=1.
const FAKE_LIVE_STRIPE = 'sk_live_FAKE0000000000000000';

test('refuses a live Stripe key in the sandbox', () => {
  assert.throws(() => loadEnv({ STRIPE_SECRET_KEY: FAKE_LIVE_STRIPE }), SandboxGuardError);
});

test('refuses a live Stripe key on a production deploy without the live flag', () => {
  assert.throws(() => loadEnv({ VERCEL_ENV: 'production', STRIPE_SECRET_KEY: FAKE_LIVE_STRIPE }), SandboxGuardError);
});

test('refuses a live key when the flag is set outside production', () => {
  assert.throws(
    () => loadEnv({ VERCEL_ENV: 'preview', CALL_MARIO_LIVE: '1', STRIPE_SECRET_KEY: FAKE_LIVE_STRIPE }),
    SandboxGuardError,
  );
});

test('refuses Twilio credentials with a real sender number', () => {
  const env = parseEnv({ TWILIO_ACCOUNT_SID: 'ACfake', TWILIO_AUTH_TOKEN: 'fake', TWILIO_FROM_NUMBER: '+14155550123' });
  assert.deepEqual(liveCredentialNames(env), ['TWILIO_AUTH_TOKEN']);
  assert.throws(() => assertSandbox(env), SandboxGuardError);
});

test('allows live keys only in production with CALL_MARIO_LIVE=1', () => {
  const env = loadEnv({ VERCEL_ENV: 'production', CALL_MARIO_LIVE: '1', STRIPE_SECRET_KEY: FAKE_LIVE_STRIPE });
  assert.equal(env.STRIPE_SECRET_KEY, FAKE_LIVE_STRIPE);
});

test('accepts Stripe test keys and Twilio test sender numbers', () => {
  const env = loadEnv({
    STRIPE_SECRET_KEY: 'sk_test_FAKE',
    TWILIO_ACCOUNT_SID: 'ACfake',
    TWILIO_AUTH_TOKEN: 'fake',
    TWILIO_FROM_NUMBER: '+15005550006',
  });
  assert.deepEqual(liveCredentialNames(env), []);
});

test('the error names the credential but never its value', () => {
  try {
    loadEnv({ STRIPE_SECRET_KEY: FAKE_LIVE_STRIPE });
    assert.fail('expected the guard to throw');
  } catch (error) {
    assert.ok(error instanceof SandboxGuardError);
    assert.match(error.message, /STRIPE_SECRET_KEY/);
    assert.ok(!error.message.includes(FAKE_LIVE_STRIPE));
  }
});

test('blank values count as unset', () => {
  assert.equal(parseEnv({ STRIPE_SECRET_KEY: '  ' }).STRIPE_SECRET_KEY, undefined);
});
