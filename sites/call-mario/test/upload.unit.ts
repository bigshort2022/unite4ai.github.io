import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getJob, postUploadToken, putUpload } from '../src/lib/capture/handlers.ts';
import { carriesLocationMetadata, MAX_PHOTO_BYTES, TOKEN_TTL_MS } from '../src/lib/capture/media-rules.ts';
import { issueUploadToken, verifyUploadToken } from '../src/lib/capture/tokens.ts';
import { cookieFor, jpegBytes, makeContext, mp4Bytes, newJob, SECRET } from './helpers.ts';

// Source: docs/security.md "Uploads": job-scoped 10-minute tokens, type allowlist, size caps, 12 files a job, no location data.

const ME = 'me@example.test';

async function token(ctx: Awaited<ReturnType<typeof makeContext>>, jobId: string, body: object, who = ME) {
  return postUploadToken(ctx, new Request('http://x.test/t', { method: 'POST', headers: { cookie: cookieFor(who) }, body: JSON.stringify(body) }), jobId);
}
async function upload(ctx: Awaited<ReturnType<typeof makeContext>>, jobId: string, tok: string, bytes: Uint8Array<ArrayBuffer>, type: string, label = 'wall') {
  return putUpload(ctx, new Request(`http://x.test/u?token=${encodeURIComponent(tok)}&label=${label}`, { method: 'PUT', headers: { 'content-type': type }, body: bytes }), jobId);
}
async function good(ctx: Awaited<ReturnType<typeof makeContext>>, jobId: string, label = 'wall', bytes: Uint8Array<ArrayBuffer> = jpegBytes()) {
  const t = (await (await token(ctx, jobId, { contentType: 'image/jpeg', bytes: bytes.length })).json()) as { token: string };
  return upload(ctx, jobId, t.token, bytes, 'image/jpeg', label);
}

test('a signed-in customer gets a token and uploads a photo', async () => {
  const ctx = await makeContext();
  const job = await newJob(ctx, ME);
  const res = await good(ctx, job);
  assert.equal(res.status, 201);
  assert.equal((await ctx.storage.list(`jobs/${job}/`)).length, 1);
  await ctx.close();
});

test('a token past its 10 minutes is refused', async () => {
  const ctx = await makeContext();
  const job = await newJob(ctx, ME);
  const bytes = jpegBytes();
  const t = (await (await token(ctx, job, { contentType: 'image/jpeg', bytes: bytes.length })).json()) as { token: string };
  ctx.clock.advance(TOKEN_TTL_MS - 1);
  assert.equal((await upload(ctx, job, t.token, bytes, 'image/jpeg')).status, 201);
  ctx.clock.advance(1);
  assert.equal((await upload(ctx, job, t.token, bytes, 'image/jpeg', 'room')).status, 410);
  await ctx.close();
});

test('a token for one job cannot write to another, and a forged token is refused', async () => {
  const ctx = await makeContext();
  const a = await newJob(ctx, ME);
  const b = await newJob(ctx, ME);
  const t = (await (await token(ctx, a, { contentType: 'image/jpeg', bytes: 10 })).json()) as { token: string };
  assert.equal((await upload(ctx, b, t.token, jpegBytes(), 'image/jpeg')).status, 403);
  const forged = issueUploadToken('another-secret', ctx.clock.now(), { jobId: a, contentType: 'image/jpeg', maxBytes: 1e9 });
  assert.equal((await upload(ctx, a, forged, jpegBytes(), 'image/jpeg')).status, 401);
  assert.equal(verifyUploadToken(SECRET, ctx.clock.now(), 'garbage').ok, false);
  await ctx.close();
});

test('a customer cannot get a token for someone else\'s job, or anonymously', async () => {
  const ctx = await makeContext();
  const job = await newJob(ctx, ME);
  assert.equal((await token(ctx, job, { contentType: 'image/jpeg', bytes: 5 }, 'other@example.test')).status, 404);
  const anon = await postUploadToken(ctx, new Request('http://x.test/t', { method: 'POST', body: '{}' }), job);
  assert.equal(anon.status, 401);
  await ctx.close();
});

test('a wrong type is refused at token time and when bytes do not match the declared type', async () => {
  const ctx = await makeContext();
  const job = await newJob(ctx, ME);
  assert.equal((await token(ctx, job, { contentType: 'application/pdf', bytes: 5 })).status, 415);
  assert.equal((await token(ctx, job, { contentType: 'image/gif', bytes: 5 })).status, 415);
  const t = (await (await token(ctx, job, { contentType: 'image/png', bytes: 100 })).json()) as { token: string };
  assert.equal((await upload(ctx, job, t.token, jpegBytes(), 'image/png')).status, 415);
  assert.equal((await upload(ctx, job, t.token, jpegBytes(), 'image/jpeg')).status, 415);
  await ctx.close();
});

test('an oversize file is refused at token time and when the body exceeds the token cap', async () => {
  const ctx = await makeContext();
  const job = await newJob(ctx, ME);
  assert.equal((await token(ctx, job, { contentType: 'image/jpeg', bytes: MAX_PHOTO_BYTES + 1 })).status, 413);
  assert.equal((await token(ctx, job, { contentType: 'video/mp4', bytes: 100 * 1024 * 1024 + 1 })).status, 413);
  const t = (await (await token(ctx, job, { contentType: 'image/jpeg', bytes: 1000 })).json()) as { token: string };
  const big = jpegBytes(undefined, MAX_PHOTO_BYTES + 1);
  assert.equal((await upload(ctx, job, t.token, big, 'image/jpeg')).status, 413);
  await ctx.close();
});

test('the 13th file in a job is refused', async () => {
  const ctx = await makeContext();
  const job = await newJob(ctx, ME);
  // Videos carry no photo label, so twelve files fit without retakes replacing each other.
  for (let i = 0; i < 12; i++) {
    const bytes = mp4Bytes();
    const t = (await (await token(ctx, job, { contentType: 'video/mp4', bytes: bytes.length })).json()) as { token: string };
    const res = await putUpload(ctx, new Request(`http://x.test/u?token=${t.token}`, { method: 'PUT', headers: { 'content-type': 'video/mp4' }, body: bytes }), job);
    assert.equal(res.status, 201, `file ${i + 1}`);
  }
  assert.equal((await token(ctx, job, { contentType: 'image/jpeg', bytes: 10 })).status, 409);
  await ctx.close();
});

test('a photo that still carries Exif GPS or XMP is refused; the clean one is stored', async () => {
  const ctx = await makeContext();
  const job = await newJob(ctx, ME);
  for (const kind of ['exif-gps', 'xmp'] as const) {
    const bytes = jpegBytes(kind);
    const t = (await (await token(ctx, job, { contentType: 'image/jpeg', bytes: bytes.length })).json()) as { token: string };
    assert.equal((await upload(ctx, job, t.token, bytes, 'image/jpeg')).status, 422, kind);
  }
  assert.equal((await ctx.storage.list(`jobs/${job}/`)).length, 0);
  assert.equal((await good(ctx, job)).status, 201);
  await ctx.close();
});

test('the location scanner reads segments, not stray bytes', () => {
  assert.equal(carriesLocationMetadata(jpegBytes('exif-gps'), 'image/jpeg'), true);
  assert.equal(carriesLocationMetadata(jpegBytes(), 'image/jpeg'), false);
  assert.equal(carriesLocationMetadata(mp4Bytes(true), 'video/mp4'), true);
  assert.equal(carriesLocationMetadata(mp4Bytes(), 'video/mp4'), false);
});

test('retaking a photo replaces the earlier one and frees its storage', async () => {
  const ctx = await makeContext();
  const job = await newJob(ctx, ME);
  await good(ctx, job, 'wall');
  await good(ctx, job, 'wall');
  assert.equal((await ctx.storage.list(`jobs/${job}/`)).length, 1);
  const body = (await (await getJob(ctx, new Request('http://x.test/j', { headers: { cookie: cookieFor(ME) } }), job)).json()) as { media: unknown[] };
  assert.equal(body.media.length, 1);
  await ctx.close();
});
