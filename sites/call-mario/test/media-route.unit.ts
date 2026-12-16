import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getMedia, putUpload, postUploadToken } from '../src/lib/capture/handlers.ts';
import { cookieFor, jpegBytes, makeContext, newJob } from './helpers.ts';

// Source: docs/security.md "Access": media only through an ownership-checked route with private, no-store caching; deleted media is a 404.

const ME = 'me@example.test';

async function stored(ctx: Awaited<ReturnType<typeof makeContext>>, jobId: string) {
  const bytes = jpegBytes();
  const t = (await (await postUploadToken(ctx, new Request('http://x.test/t', { method: 'POST', headers: { cookie: cookieFor(ME) }, body: JSON.stringify({ contentType: 'image/jpeg', bytes: bytes.length, label: 'wall' }) }), jobId)).json()) as { token: string };
  const res = await putUpload(ctx, new Request(`http://x.test/u?token=${t.token}`, { method: 'PUT', headers: { 'content-type': 'image/jpeg' }, body: bytes }), jobId);
  return ((await res.json()) as { id: string }).id;
}
const read = (ctx: Awaited<ReturnType<typeof makeContext>>, job: string, media: string, who?: string) =>
  getMedia(ctx, new Request('http://x.test/m', { headers: who ? { cookie: cookieFor(who) } : {} }), job, media);

test('the owner reads media with private, no-store caching; anonymous and another customer are refused', async () => {
  const ctx = await makeContext();
  const job = await newJob(ctx, ME);
  const media = await stored(ctx, job);
  const ok = await read(ctx, job, media, ME);
  assert.equal(ok.status, 200);
  assert.equal(ok.headers.get('cache-control'), 'private, no-store');
  assert.equal(ok.headers.get('content-type'), 'image/jpeg');
  assert.deepEqual([...new Uint8Array(await ok.arrayBuffer())], [...jpegBytes()]);
  const anon = await read(ctx, job, media);
  assert.equal(anon.status, 401);
  assert.equal(anon.headers.get('cache-control'), 'private, no-store');
  const other = await read(ctx, job, media, 'other@example.test');
  assert.equal(other.status, 404);
  assert.equal(other.headers.get('cache-control'), 'private, no-store');
  await ctx.close();
});

test('a forged session cookie is anonymous', async () => {
  const ctx = await makeContext();
  const job = await newJob(ctx, ME);
  const media = await stored(ctx, job);
  const forged = `cm_session=${Buffer.from(ME).toString('base64url')}.AAAA`;
  const res = await getMedia(ctx, new Request('http://x.test/m', { headers: { cookie: forged } }), job, media);
  assert.equal(res.status, 401);
  await ctx.close();
});

test('media of one job is not readable through another job id the customer owns', async () => {
  const ctx = await makeContext();
  const a = await newJob(ctx, ME);
  const b = await newJob(ctx, ME);
  const media = await stored(ctx, a);
  assert.equal((await read(ctx, b, media, ME)).status, 404);
  await ctx.close();
});

test('deleted media returns 404, both when the row is marked and when the blob is gone', async () => {
  const ctx = await makeContext();
  const job = await newJob(ctx, ME);
  const media = await stored(ctx, job);
  for (const path of await ctx.storage.list(`jobs/${job}/`)) await ctx.storage.delete(path);
  assert.equal((await read(ctx, job, media, ME)).status, 404);
  const second = await stored(ctx, job);
  await ctx.db.query('UPDATE media SET deleted_at = now() WHERE id = $1', [second]);
  assert.equal((await read(ctx, job, second, ME)).status, 404);
  await ctx.close();
});
