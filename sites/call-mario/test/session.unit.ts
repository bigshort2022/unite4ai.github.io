import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getJob, postJob, postSession, putChecklist } from '../src/lib/capture/handlers.ts';
import { fitWithin } from '../src/lib/capture/reencode.ts';
import { sanitizeChecklist } from '../src/lib/capture/sanitize.ts';
import { cookieFor, makeContext, newJob } from './helpers.ts';

// Source: docs/security.md "Access" (customers see only their own jobs) and "Uploads" (2048 px cap); the sandbox sign-in stands in for the emailed code.

test('an anonymous caller cannot start or read a job; another customer gets not found', async () => {
  const ctx = await makeContext();
  assert.equal((await postJob(ctx, new Request('http://x.test/j', { method: 'POST' }))).status, 401);
  const job = await newJob(ctx, 'me@example.test');
  assert.equal((await getJob(ctx, new Request('http://x.test/j'), job)).status, 401);
  assert.equal((await getJob(ctx, new Request('http://x.test/j', { headers: { cookie: cookieFor('other@example.test') } }), job)).status, 404);
  const put = await putChecklist(ctx, new Request('http://x.test/j', { method: 'PUT', headers: { cookie: cookieFor('other@example.test') }, body: '{}' }), job);
  assert.equal(put.status, 404);
  await ctx.close();
});

test('sandbox sign-in sets an HttpOnly cookie and is refused in live mode', async () => {
  const ctx = await makeContext();
  const ok = await postSession(ctx, new Request('http://x.test/s', { method: 'POST', body: JSON.stringify({ email: 'Me@Example.test' }) }));
  assert.equal(ok.status, 200);
  assert.match(ok.headers.get('set-cookie')!, /^cm_session=.*HttpOnly/);
  assert.equal((await postSession({ ...ctx, live: true }, new Request('http://x.test/s', { method: 'POST', body: JSON.stringify({ email: 'me@example.test' }) }))).status, 403);
  assert.equal((await postSession(ctx, new Request('http://x.test/s', { method: 'POST', body: JSON.stringify({ email: 'nope' }) }))).status, 400);
  await ctx.close();
});

test('the checklist keeps known fields and drops anything else a client sends', () => {
  const clean = sanitizeChecklist({ wallMaterial: 'plaster', admin: true, tv: { diagonalIn: 65, weightLb: 'heavy', extra: 1 }, address: { zip: '94110', secret: 'x' } });
  assert.deepEqual(clean, { tv: { diagonalIn: 65 }, mount: {}, wallMaterial: 'plaster', address: { zip: '94110' }, consents: {} });
  assert.equal(sanitizeChecklist({ floorY: 812, outletOrSwitchInBay: 'unsure' }).floorY, 812);
  assert.equal(sanitizeChecklist({ outletOrSwitchInBay: 'unsure' }).outletOrSwitchInBay, 'unsure');
});

test('re-encoding caps the long edge at 2048 px and never upscales', () => {
  assert.deepEqual(fitWithin(4032, 3024), { width: 2048, height: 1536 });
  assert.deepEqual(fitWithin(3024, 4032), { width: 1536, height: 2048 });
  assert.deepEqual(fitWithin(800, 600), { width: 800, height: 600 });
});
