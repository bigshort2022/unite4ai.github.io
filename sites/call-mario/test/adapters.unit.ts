import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAdapters } from '../src/lib/adapters/index.ts';
import { migrate, createPgliteDatabase } from '../src/lib/adapters/database.ts';
import { FakeStorage } from '../src/lib/adapters/storage.ts';
import { FakePayments, signFakeWebhook, TEST_CARDS } from '../src/lib/adapters/payments.ts';
import { FakeEmail } from '../src/lib/adapters/messaging.ts';
import { RecordedMediaSummary } from '../src/lib/adapters/media-summary.ts';
import { FakeClock } from '../src/lib/clock.ts';
import { parseEnv } from '../src/lib/env.ts';

// Source: the accepted plan's adapter list and its sandbox acceptance tests (storage 404 after delete, test cards, webhook signatures).

test('storage returns null (a 404) once an object is deleted', async () => {
  const storage = new FakeStorage();
  await storage.put('jobs/j1/wall.jpg', new Uint8Array([1, 2, 3]), 'image/jpeg');
  assert.deepEqual([...(await storage.get('jobs/j1/wall.jpg'))!.bytes], [1, 2, 3]);
  await storage.delete('jobs/j1/wall.jpg');
  assert.equal(await storage.get('jobs/j1/wall.jpg'), null);
});

test('storage lists only objects under the prefix', async () => {
  const storage = new FakeStorage();
  await storage.put('jobs/j1/a.jpg', new Uint8Array(1), 'image/jpeg');
  await storage.put('jobs/j2/b.jpg', new Uint8Array(1), 'image/jpeg');
  assert.deepEqual(await storage.list('jobs/j1/'), ['jobs/j1/a.jpg']);
});

test('migrations apply once and enforce no overlapping slots per Mario', async () => {
  const db = await createPgliteDatabase();
  try {
    assert.deepEqual(await migrate(db), ['0001_init.sql', '0002_capture.sql', '0003_booking.sql', '0004_brief.sql']);
    assert.deepEqual(await migrate(db), []);
    await db.query("INSERT INTO mario_accounts (id, email) VALUES ('m1', 'mario@example.test')");
    await db.query("INSERT INTO slots (id, mario_id, starts_at, ends_at) VALUES ('s1', 'm1', '2026-01-10T18:00Z', '2026-01-10T20:00Z')");
    await assert.rejects(
      db.query("INSERT INTO slots (id, mario_id, starts_at, ends_at) VALUES ('s2', 'm1', '2026-01-10T18:00Z', '2026-01-10T20:00Z')"),
    );
  } finally {
    await db.close();
  }
});

test('a declined card and a failed 3-D Secure create no hold', async () => {
  const payments = new FakePayments();
  assert.deepEqual(await payments.hold({ jobId: 'j1', amountCents: 24900, paymentMethod: TEST_CARDS.declined }), { ok: false, reason: 'card_declined' });
  assert.deepEqual(await payments.hold({ jobId: 'j1', amountCents: 24900, paymentMethod: TEST_CARDS.threeDSecureFails }), { ok: false, reason: 'authentication_failed' });
  assert.equal(payments.intents.size, 0);
});

test('hold, capture and transfer move a payment through its states; skipping capture is refused', async () => {
  const payments = new FakePayments();
  const held = await payments.hold({ jobId: 'j1', amountCents: 24900, paymentMethod: TEST_CARDS.success });
  assert.ok(held.ok);
  await assert.rejects(payments.transferToMario(held.paymentIntentId, 'acct_test', 24900));
  await payments.capture(held.paymentIntentId);
  await payments.transferToMario(held.paymentIntentId, 'acct_test', 24900);
  assert.equal(payments.intents.get(held.paymentIntentId)?.state, 'paid_out');
});

test('webhook signatures: a signed body verifies; a tampered body, a wrong secret and a stale timestamp are refused', () => {
  const payments = new FakePayments();
  const body = JSON.stringify({ id: 'evt_1', type: 'payment_intent.succeeded', data: { object: {} } });
  const now = 1_767_632_400;
  assert.equal(payments.verifyWebhook(body, signFakeWebhook(body, now), now).id, 'evt_1');
  assert.throws(() => payments.verifyWebhook(`${body} `, signFakeWebhook(body, now), now), /signature/);
  assert.throws(() => payments.verifyWebhook(body, signFakeWebhook(body, now, 'whsec_other'), now), /signature/);
  assert.throws(() => payments.verifyWebhook(body, signFakeWebhook(body, now), now + 301), /tolerance/);
  assert.throws(() => payments.verifyWebhook(body, 'v1=deadbeef', now), /signature/);
});

test('a channel fails on demand, then recovers', async () => {
  const email = new FakeEmail();
  email.failNext(1);
  await assert.rejects(email.send({ to: 'a@example.test', subject: 's', body: 'b' }));
  await email.send({ to: 'a@example.test', subject: 's', body: 'b' });
  assert.equal(email.sent.length, 1);
});

test('the recorded media summary is advisory and replays its fixture', async () => {
  const summary = await new RecordedMediaSummary().summarize({ jobId: 'j1' });
  assert.equal(summary.advisory, true);
  assert.equal(summary.wallGuess.material, 'plaster on lath');
  assert.equal(summary.wallGuess.confidence, 0.6);
});

test('the fake clock moves only when advanced', () => {
  const clock = new FakeClock('2026-01-05T17:00:00.000Z');
  clock.advance(24 * 60 * 60 * 1000);
  assert.equal(clock.now().toISOString(), '2026-01-06T17:00:00.000Z');
});

test('createAdapters wires fakes with a migrated database in the sandbox, and refuses live mode', async () => {
  const adapters = await createAdapters(parseEnv({}));
  try {
    const { rows } = await adapters.database.query<{ n: number }>('SELECT count(*)::int AS n FROM jobs');
    assert.equal(rows[0]!.n, 0);
  } finally {
    await adapters.database.close();
  }
  await assert.rejects(createAdapters(parseEnv({ VERCEL_ENV: 'production', CALL_MARIO_LIVE: '1' })), /not built yet/);
});

test('the fake honours idempotency keys like Stripe: same key and parameters give the same intent, other parameters throw', async () => {
  const payments = new FakePayments();
  const first = await payments.hold({ jobId: 'j1', amountCents: 9900, paymentMethod: TEST_CARDS.success, idempotencyKey: 'k1' });
  const again = await payments.hold({ jobId: 'j1', amountCents: 9900, paymentMethod: TEST_CARDS.success, idempotencyKey: 'k1' });
  assert.deepEqual(again, first);
  await assert.rejects(payments.hold({ jobId: 'j1', amountCents: 9900, paymentMethod: TEST_CARDS.declined, idempotencyKey: 'k1' }), /idempotent/);
});
