import { test } from 'node:test';
import assert from 'node:assert/strict';
import { signFakeWebhook } from '../src/lib/adapters/payments.ts';
import { accountStatus, saveAvailability } from '../src/lib/booking/connect.ts';
import { getAccount, getSlots, postBook, postHold, postMarioAction, postOnboarding, postSandboxOnboardingComplete, putAvailability } from '../src/lib/booking/http.ts';
import { handleStripeWebhook } from '../src/lib/booking/webhooks.ts';
import { listSlots } from '../src/lib/booking/service.ts';
import { cookieFor } from './helpers.ts';
import { MARIO, makeBookingContext, openBooking, readyJob, WEEKDAYS } from './booking-helpers.ts';

// Source: the captain's goal: Stripe-hosted Connect onboarding storing only the connected account ID and capability flags, booking
// hidden until payouts are enabled; docs/requests.md R13.

const post = (path: string, who: string | undefined, body: unknown = {}) =>
  new Request(`http://x.test${path}`, { method: 'POST', headers: { 'content-type': 'application/json', ...(who ? { cookie: cookieFor(who) } : {}) }, body: JSON.stringify(body) });

test('a connected account with incomplete details keeps booking hidden; finishing onboarding opens it', async () => {
  const ctx = await makeBookingContext();
  try {
    const job = await readyJob(ctx, 'a@example.test');
    await saveAvailability(ctx, MARIO, { windows: WEEKDAYS.map((weekday) => ({ weekday, start: '09:00', end: '17:00' })), blockedDates: [], serviceZips: ['94110'] });
    assert.deepEqual(await accountStatus(ctx, MARIO), { connected: false, detailsSubmitted: false, chargesEnabled: false, payoutsEnabled: false, bookingOpen: false });
    const link = await postOnboarding(ctx, post('/api/mario/onboarding', MARIO));
    const { url } = (await link.json()) as { url: string };
    assert.match(url, /^http:\/\/x\.test\/mario\/setup\?onboarding=return&fake_onboarding=acct_fake_/);
    // Mario opened Stripe's page but has not finished: details submitted, payouts still off.
    const [accountId] = [...ctx.payments.accounts.keys()];
    ctx.payments.completeOnboarding(accountId!, { detailsSubmitted: true });
    assert.deepEqual(await accountStatus(ctx, MARIO), { connected: true, detailsSubmitted: true, chargesEnabled: false, payoutsEnabled: false, bookingOpen: false });
    const closed = await listSlots(ctx, job);
    assert.deepEqual([closed.open, closed.slots], [false, []]);
    const hidden = await getSlots(ctx, new Request('http://x.test/', { headers: { cookie: cookieFor('a@example.test') } }), job.id);
    assert.equal(((await hidden.json()) as { open: boolean }).open, false);
    const held = await postHold(ctx, post(`/api/jobs/${job.id}/hold`, 'a@example.test', { startsAt: '2026-01-12T17:00:00.000Z' }), job.id);
    assert.equal(held.status, 409);
    const booked = await postBook(ctx, post(`/api/jobs/${job.id}/book`, 'a@example.test', { slotId: 'x', paymentMethod: 'pm_card_visa' }), job.id);
    assert.equal(booked.status, 409);
    ctx.payments.completeOnboarding(accountId!);
    assert.equal((await accountStatus(ctx, MARIO)).bookingOpen, true);
    assert.equal((await listSlots(ctx, job)).open, true);
  } finally {
    await ctx.close();
  }
});

test('the account.updated webhook flips booking on and off', async () => {
  const ctx = await makeBookingContext();
  try {
    const job = await readyJob(ctx, 'a@example.test');
    await openBooking(ctx);
    assert.equal((await listSlots(ctx, job)).open, true);
    const [accountId] = [...ctx.payments.accounts.keys()];
    const send = (flags: object) => {
      const body = JSON.stringify({ id: `evt_acct_${Math.random()}`, type: 'account.updated', data: { object: { id: accountId, details_submitted: true, charges_enabled: true, ...flags } } });
      return handleStripeWebhook(ctx, body, signFakeWebhook(body, Math.floor(ctx.clock.now().getTime() / 1000)));
    };
    await send({ payouts_enabled: false });
    assert.equal((await listSlots(ctx, job)).open, false);
    await send({ payouts_enabled: true });
    assert.equal((await listSlots(ctx, job)).open, true);
  } finally {
    await ctx.close();
  }
});

test('Mario\'s record holds the account id and capability flags and nothing else about his identity or bank', async () => {
  const ctx = await makeBookingContext();
  try {
    await openBooking(ctx);
    const columns = (await ctx.db.query<{ column_name: string }>("SELECT column_name FROM information_schema.columns WHERE table_name = 'mario_accounts' ORDER BY column_name")).rows.map((r) => r.column_name);
    assert.deepEqual(columns, ['charges_enabled', 'details_submitted', 'email', 'id', 'payouts_enabled', 'service_zips', 'stripe_account_id', 'timezone']);
  } finally {
    await ctx.close();
  }
});

test('Mario routes refuse anonymous callers, customers and a missing allowlist; the allowlisted email gets through', async () => {
  const ctx = await makeBookingContext();
  try {
    const availability = (who?: string) => putAvailability(ctx, new Request('http://x.test/', { method: 'PUT', headers: who ? { cookie: cookieFor(who) } : {}, body: JSON.stringify({ windows: [], blockedDates: [], serviceZips: [] }) }));
    assert.equal((await availability()).status, 401);
    assert.equal((await availability('a@example.test')).status, 404);
    assert.equal((await availability(MARIO)).status, 200);
    assert.equal((await getAccount(ctx, post('/x', 'a@example.test'))).status, 404);
    assert.equal((await postOnboarding(ctx, post('/x', undefined))).status, 401);
    assert.equal((await getAccount({ ...ctx, marioEmail: undefined }, post('/x', MARIO))).status, 404);
  } finally {
    await ctx.close();
  }
});

test('Mario acts only on his own jobs; customers cannot reach the accept or complete routes', async () => {
  const ctx = await makeBookingContext();
  try {
    await openBooking(ctx);
    const job = await readyJob(ctx, 'a@example.test');
    const asCustomer = await postMarioAction(ctx, post('/x', 'a@example.test'), job.id, 'accept');
    assert.equal(asCustomer.status, 404);
    // Not booked, so it has no Mario yet.
    assert.equal((await postMarioAction(ctx, post('/x', MARIO), job.id, 'accept')).status, 404);
    assert.equal((await postMarioAction(ctx, post('/x', MARIO), job.id, 'explode')).status, 404);
  } finally {
    await ctx.close();
  }
});

test('the sandbox onboarding shortcut exists only for the in-memory fake and not in live mode', async () => {
  const ctx = await makeBookingContext();
  try {
    await postOnboarding(ctx, post('/x', MARIO));
    assert.equal((await postSandboxOnboardingComplete(ctx, post('/x', 'a@example.test'))).status, 404);
    assert.equal((await postSandboxOnboardingComplete(ctx, post('/x', MARIO))).status, 200);
    assert.equal((await accountStatus(ctx, MARIO)).bookingOpen, true);
    assert.equal((await postSandboxOnboardingComplete({ ...ctx, live: true }, post('/x', MARIO))).status, 404);
  } finally {
    await ctx.close();
  }
});
