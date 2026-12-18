import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CODE_TTL_MINUTES, MAX_CODE_ATTEMPTS, requestCode, verifyCode } from '../src/lib/auth/otp.ts';
import { getSandboxCode, postRequestCode, postVerifyCode } from '../src/lib/auth/http.ts';
import { readSessionCookie } from '../src/lib/capture/tokens.ts';
import { MARIO } from './booking-helpers.ts';
import { CUSTOMER, makeBriefContext } from './brief-helpers.ts';
import { SECRET } from './helpers.ts';

// Source: docs/requests.md R15; docs/security.md "Access": emailed one-time code, Mario's email on an allowlist.

const codeIn = (ctx: Awaited<ReturnType<typeof makeBriefContext>>, to: string) => /\b(\d{6})\b/.exec([...ctx.email.sent].reverse().find((m) => m.to === to)!.body)![1]!;

test('a customer signs in with the emailed code and the cookie names them', async () => {
  const ctx = await makeBriefContext();
  try {
    assert.deepEqual(await requestCode(ctx, { email: ` ${CUSTOMER.toUpperCase()} `, role: 'customer' }), { ok: true, sent: true });
    assert.equal(ctx.email.sent.length, 1);
    const done = await verifyCode(ctx, { email: CUSTOMER, code: codeIn(ctx, CUSTOMER), role: 'customer' });
    assert.ok(done.ok);
    const value = /cm_session=([^;]+)/.exec(done.cookie)![1];
    assert.equal(readSessionCookie(SECRET, value), CUSTOMER);
    assert.match(done.cookie, /HttpOnly; SameSite=Lax/);
  } finally {
    await ctx.close();
  }
});

test('a wrong code, a reused code and an expired code are refused', async () => {
  const ctx = await makeBriefContext();
  try {
    await requestCode(ctx, { email: CUSTOMER, role: 'customer' });
    const code = codeIn(ctx, CUSTOMER);
    const wrong = code === '000000' ? '111111' : '000000';
    assert.equal((await verifyCode(ctx, { email: CUSTOMER, code: wrong, role: 'customer' })).ok, false);
    assert.equal((await verifyCode(ctx, { email: CUSTOMER, code, role: 'customer' })).ok, true);
    assert.equal((await verifyCode(ctx, { email: CUSTOMER, code, role: 'customer' })).ok, false, 'a code works once');

    ctx.clock.advance(2 * 60_000);
    await requestCode(ctx, { email: CUSTOMER, role: 'customer' });
    const late = codeIn(ctx, CUSTOMER);
    ctx.clock.advance(CODE_TTL_MINUTES * 60_000);
    assert.equal((await verifyCode(ctx, { email: CUSTOMER, code: late, role: 'customer' })).ok, false, 'a code ends after ten minutes');
  } finally {
    await ctx.close();
  }
});

test('five wrong guesses lock the code even when the sixth guess is right', async () => {
  const ctx = await makeBriefContext();
  try {
    await requestCode(ctx, { email: CUSTOMER, role: 'customer' });
    const code = codeIn(ctx, CUSTOMER);
    const wrong = code === '000000' ? '111111' : '000000';
    for (let i = 0; i < MAX_CODE_ATTEMPTS; i++) await verifyCode(ctx, { email: CUSTOMER, code: wrong, role: 'customer' });
    assert.equal((await verifyCode(ctx, { email: CUSTOMER, code, role: 'customer' })).ok, false);
  } finally {
    await ctx.close();
  }
});

test('a newer code replaces the older one', async () => {
  const ctx = await makeBriefContext();
  try {
    await requestCode(ctx, { email: CUSTOMER, role: 'customer' });
    const first = codeIn(ctx, CUSTOMER);
    ctx.clock.advance(61_000);
    await requestCode(ctx, { email: CUSTOMER, role: 'customer' });
    const second = codeIn(ctx, CUSTOMER);
    if (first !== second) assert.equal((await verifyCode(ctx, { email: CUSTOMER, code: first, role: 'customer' })).ok, false);
    assert.equal((await verifyCode(ctx, { email: CUSTOMER, code: second, role: 'customer' })).ok, true);
  } finally {
    await ctx.close();
  }
});

test('codes are rate limited: one a minute and five an hour', async () => {
  const ctx = await makeBriefContext();
  try {
    assert.equal((await requestCode(ctx, { email: CUSTOMER, role: 'customer' })).ok, true);
    const soon = await requestCode(ctx, { email: CUSTOMER, role: 'customer' });
    assert.equal(!soon.ok && soon.status, 429);
    for (let i = 0; i < 4; i++) {
      ctx.clock.advance(61_000);
      assert.equal((await requestCode(ctx, { email: CUSTOMER, role: 'customer' })).ok, true);
    }
    ctx.clock.advance(61_000);
    assert.equal((await requestCode(ctx, { email: CUSTOMER, role: 'customer' })).ok, false, 'a sixth code inside the hour is refused');
  } finally {
    await ctx.close();
  }
});

test('Mario signs in only from the allowlisted email; any other address gets the same answer and no email', async () => {
  const ctx = await makeBriefContext();
  try {
    assert.deepEqual(await requestCode(ctx, { email: 'stranger@example.test', role: 'mario' }), { ok: true, sent: true });
    assert.equal(ctx.email.sent.length, 0);
    assert.equal((await verifyCode(ctx, { email: 'stranger@example.test', code: '123456', role: 'mario' })).ok, false);

    await requestCode(ctx, { email: MARIO.toUpperCase(), role: 'mario' });
    assert.equal(ctx.email.sent.length, 1);
    const done = await verifyCode(ctx, { email: MARIO, code: codeIn(ctx, MARIO), role: 'mario' });
    assert.ok(done.ok);
  } finally {
    await ctx.close();
  }
});

test('a customer code cannot sign in as Mario', async () => {
  const ctx = await makeBriefContext();
  try {
    await requestCode(ctx, { email: MARIO, role: 'customer' });
    assert.equal((await verifyCode(ctx, { email: MARIO, code: codeIn(ctx, MARIO), role: 'mario' })).ok, false);
  } finally {
    await ctx.close();
  }
});

test('no code is stored in the clear', async () => {
  const ctx = await makeBriefContext();
  try {
    await requestCode(ctx, { email: CUSTOMER, role: 'customer' });
    const code = codeIn(ctx, CUSTOMER);
    const rows = (await ctx.db.query<Record<string, unknown>>('SELECT * FROM login_codes')).rows;
    assert.ok(!JSON.stringify(rows).includes(code));
  } finally {
    await ctx.close();
  }
});

test('the HTTP routes set the session cookie only on a good code, and the sandbox code route is closed in live mode', async () => {
  const ctx = await makeBriefContext();
  try {
    const post = (path: string, body: unknown) => new Request(`http://x.test${path}`, { method: 'POST', body: JSON.stringify(body) });
    assert.equal((await postRequestCode(ctx, post('/api/auth/request-code', { email: CUSTOMER }))).status, 200);
    const code = codeIn(ctx, CUSTOMER);
    const bad = await postVerifyCode(ctx, post('/api/auth/verify-code', { email: CUSTOMER, code: '000000' === code ? '111111' : '000000' }));
    assert.equal(bad.status, 401);
    assert.equal(bad.headers.get('set-cookie'), null);
    const sandbox = await getSandboxCode(ctx, new Request(`http://x.test/api/auth/sandbox-code?email=${CUSTOMER}`));
    assert.deepEqual(await sandbox.json(), { code });
    const good = await postVerifyCode(ctx, post('/api/auth/verify-code', { email: CUSTOMER, code }));
    assert.equal(good.status, 200);
    assert.match(good.headers.get('set-cookie')!, /cm_session=/);
    ctx.live = true;
    assert.equal((await getSandboxCode(ctx, new Request(`http://x.test/api/auth/sandbox-code?email=${CUSTOMER}`))).status, 404);
  } finally {
    await ctx.close();
  }
});
