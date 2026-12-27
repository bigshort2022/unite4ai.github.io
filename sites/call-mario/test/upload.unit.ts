import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FakeStorage } from '../src/lib/adapters/storage.ts';
import { getJob, postUploadToken, putChecklist, putUpload } from '../src/lib/capture/handlers.ts';
import { carriesLocationMetadata, MAX_PHOTO_BYTES, TOKEN_TTL_MS } from '../src/lib/capture/media-rules.ts';
import { issueUploadToken, verifyUploadToken } from '../src/lib/capture/tokens.ts';
import { cookieFor, jpegBytes, makeContext, mp4Bytes, newJob, SECRET } from './helpers.ts';

// Source: docs/security.md "Uploads": job-scoped 10-minute tokens, type allowlist, size caps, 12 files a job, no location data.

type Ctx = Awaited<ReturnType<typeof makeContext>>;
const ME = 'me@example.test';

async function token(ctx: Ctx, jobId: string, body: object, who = ME) {
  return postUploadToken(ctx, new Request('http://x.test/t', { method: 'POST', headers: { cookie: cookieFor(who) }, body: JSON.stringify(body) }), jobId);
}
const send = (ctx: Ctx, jobId: string, tok: string, bytes: Uint8Array<ArrayBuffer>, type: string, extraQuery = '') =>
  putUpload(ctx, new Request(`http://x.test/u?token=${encodeURIComponent(tok)}${extraQuery}`, { method: 'PUT', headers: { 'content-type': type }, body: bytes }), jobId);

async function tokenFor(ctx: Ctx, jobId: string, type: string, bytes: Uint8Array, label?: string): Promise<string> {
  const res = await token(ctx, jobId, { contentType: type, bytes: bytes.length, label });
  assert.equal(res.status, 200, await res.clone().text());
  return ((await res.json()) as { token: string }).token;
}
async function photo(ctx: Ctx, jobId: string, label = 'wall', bytes: Uint8Array<ArrayBuffer> = jpegBytes()) {
  return send(ctx, jobId, await tokenFor(ctx, jobId, 'image/jpeg', bytes, label), bytes, 'image/jpeg');
}
async function video(ctx: Ctx, jobId: string, bytes = mp4Bytes()) {
  return send(ctx, jobId, await tokenFor(ctx, jobId, 'video/mp4', bytes), bytes, 'video/mp4');
}
const live = async (ctx: Ctx, jobId: string) => ((await ctx.db.query<{ n: number }>('SELECT count(*)::int AS n FROM media WHERE job_id = $1 AND deleted_at IS NULL', [jobId])).rows[0]!.n);
/** Twelve live rows seeded directly, since retakes replace and the API alone cannot reach the cap with fewer than six labels. */
async function seed(ctx: Ctx, jobId: string, count: number) {
  for (let i = 0; i < count; i++) {
    await ctx.db.query("INSERT INTO media (id, job_id, kind, label, blob_path, content_type, bytes) VALUES ($1,$2,'photo',NULL,$3,'image/jpeg',10)", [`seed_${i}`, jobId, `jobs/${jobId}/seed_${i}.jpg`]);
  }
}

test('a signed-in customer gets a token and uploads a photo', async () => {
  const ctx = await makeContext();
  const job = await newJob(ctx, ME);
  assert.equal((await photo(ctx, job)).status, 201);
  assert.equal((await ctx.storage.list(`jobs/${job}/`)).length, 1);
  await ctx.close();
});

test('a token past its 10 minutes is refused', async () => {
  const ctx = await makeContext();
  const job = await newJob(ctx, ME);
  const bytes = jpegBytes();
  const tok = await tokenFor(ctx, job, 'image/jpeg', bytes, 'wall');
  ctx.clock.advance(TOKEN_TTL_MS - 1);
  assert.equal((await send(ctx, job, tok, bytes, 'image/jpeg')).status, 201);
  const late = await tokenFor(ctx, job, 'image/jpeg', bytes, 'room');
  ctx.clock.advance(TOKEN_TTL_MS);
  assert.equal((await send(ctx, job, late, bytes, 'image/jpeg')).status, 410);
  await ctx.close();
});

test('a token for one job cannot write to another, and a forged token is refused', async () => {
  const ctx = await makeContext();
  const a = await newJob(ctx, ME);
  const b = await newJob(ctx, ME);
  const tok = await tokenFor(ctx, a, 'image/jpeg', jpegBytes(), 'wall');
  assert.equal((await send(ctx, b, tok, jpegBytes(), 'image/jpeg')).status, 403);
  const forged = issueUploadToken('another-secret', ctx.clock.now(), { jobId: a, mediaId: 'med_x', label: 'wall', contentType: 'image/jpeg', maxBytes: 1e9 });
  assert.equal((await send(ctx, a, forged, jpegBytes(), 'image/jpeg')).status, 401);
  assert.equal(verifyUploadToken(SECRET, ctx.clock.now(), 'garbage').ok, false);
  await ctx.close();
});

test('a token writes one file: reusing it, even at once, adds nothing', async () => {
  const ctx = await makeContext();
  const job = await newJob(ctx, ME);
  const tok = await tokenFor(ctx, job, 'image/jpeg', jpegBytes(), 'wall');
  const results = await Promise.all([1, 2, 3].map(() => send(ctx, job, tok, jpegBytes(), 'image/jpeg')));
  assert.deepEqual(results.map((r) => r.status).sort(), [201, 409, 409]);
  assert.equal(await live(ctx, job), 1);
  assert.equal((await send(ctx, job, tok, jpegBytes(), 'image/jpeg')).status, 409);
  await ctx.close();
});

test('a customer cannot get a token for someone else\'s job, or anonymously', async () => {
  const ctx = await makeContext();
  const job = await newJob(ctx, ME);
  assert.equal((await token(ctx, job, { contentType: 'image/jpeg', bytes: 5, label: 'wall' }, 'other@example.test')).status, 404);
  const anon = await postUploadToken(ctx, new Request('http://x.test/t', { method: 'POST', body: '{}' }), job);
  assert.equal(anon.status, 401);
  await ctx.close();
});

test('a wrong type is refused at token time and when bytes do not match the declared type', async () => {
  const ctx = await makeContext();
  const job = await newJob(ctx, ME);
  assert.equal((await token(ctx, job, { contentType: 'application/pdf', bytes: 5 })).status, 415);
  assert.equal((await token(ctx, job, { contentType: 'image/gif', bytes: 5 })).status, 415);
  assert.equal((await token(ctx, job, { contentType: 'image/jpeg', bytes: 5 })).status, 400, 'a photo token needs its label');
  const png = await tokenFor(ctx, job, 'image/png', new Uint8Array(100), 'wall');
  assert.equal((await send(ctx, job, png, jpegBytes(), 'image/png')).status, 415);
  assert.equal((await send(ctx, job, png, jpegBytes(), 'image/jpeg')).status, 415);
  await ctx.close();
});

test('an upload that names a different label than its token cannot choose where it lands', async () => {
  const ctx = await makeContext();
  const job = await newJob(ctx, ME);
  const tok = await tokenFor(ctx, job, 'image/jpeg', jpegBytes(), 'room');
  assert.equal((await send(ctx, job, tok, jpegBytes(), 'image/jpeg', '&label=wall')).status, 201);
  const { rows } = await ctx.db.query<{ label: string }>('SELECT label FROM media WHERE job_id = $1', [job]);
  assert.deepEqual(rows, [{ label: 'room' }]);
  await ctx.close();
});

/** Holds the first put until released, so a later upload can replace the first one before its blob lands. */
class HeldFirstPut extends FakeStorage {
  release!: () => void;
  reached!: () => void;
  readonly #held = new Promise<void>((resolve) => (this.release = resolve));
  readonly atPut = new Promise<void>((resolve) => (this.reached = resolve));
  #first = true;

  override async put(path: string, bytes: Uint8Array, contentType: string): Promise<void> {
    if (this.#first) {
      this.#first = false;
      this.reached();
      await this.#held;
    }
    return super.put(path, bytes, contentType);
  }
}

test('an upload replaced before its blob lands leaves no orphan blob and the newest photo stays', async () => {
  const ctx = await makeContext();
  const storage = new HeldFirstPut();
  ctx.storage = storage;
  const job = await newJob(ctx, ME);
  const [first, second] = await Promise.all([1, 2].map(() => tokenFor(ctx, job, 'image/jpeg', jpegBytes(), 'wall')));
  const slow = send(ctx, job, first!, jpegBytes(), 'image/jpeg');
  await storage.atPut;
  assert.equal((await send(ctx, job, second!, jpegBytes(), 'image/jpeg')).status, 201);
  storage.release();
  assert.equal((await slow).status, 201);
  const { rows } = await ctx.db.query<{ blob_path: string }>('SELECT blob_path FROM media WHERE job_id = $1 AND deleted_at IS NULL', [job]);
  assert.equal(rows.length, 1);
  assert.deepEqual(await ctx.storage.list(`jobs/${job}/`), [rows[0]!.blob_path], 'the replaced first upload left no blob behind');
  await ctx.close();
});

test('three overlapping uploads for one slot leave one live row', async () => {
  const ctx = await makeContext();
  const job = await newJob(ctx, ME);
  const tokens = await Promise.all([1, 2, 3].map(() => tokenFor(ctx, job, 'image/jpeg', jpegBytes(), 'wall')));
  const results = await Promise.all(tokens.map((t) => send(ctx, job, t, jpegBytes(), 'image/jpeg')));
  assert.deepEqual(results.map((r) => r.status), [201, 201, 201]);
  assert.equal(await live(ctx, job), 1);
  await ctx.close();
});

test('an oversize file is refused at token time and when the body exceeds the token cap', async () => {
  const ctx = await makeContext();
  const job = await newJob(ctx, ME);
  assert.equal((await token(ctx, job, { contentType: 'image/jpeg', bytes: MAX_PHOTO_BYTES + 1, label: 'wall' })).status, 413);
  assert.equal((await token(ctx, job, { contentType: 'video/mp4', bytes: 100 * 1024 * 1024 + 1 })).status, 413);
  const tok = await tokenFor(ctx, job, 'image/jpeg', new Uint8Array(1000), 'wall');
  assert.equal((await send(ctx, job, tok, jpegBytes(undefined, MAX_PHOTO_BYTES + 1), 'image/jpeg')).status, 413);
  await ctx.close();
});

test('the 13th file in a job is refused at token time and at upload time', async () => {
  const ctx = await makeContext();
  const job = await newJob(ctx, ME);
  const early = await tokenFor(ctx, job, 'image/jpeg', jpegBytes(), 'wall');
  await seed(ctx, job, 12);
  assert.equal((await token(ctx, job, { contentType: 'image/jpeg', bytes: 10, label: 'wall' })).status, 409);
  assert.equal((await token(ctx, job, { contentType: 'video/mp4', bytes: 10 })).status, 409);
  assert.equal((await send(ctx, job, early, jpegBytes(), 'image/jpeg')).status, 409);
  assert.equal(await live(ctx, job), 12);
  await ctx.close();
});

test('concurrent uploads at eleven files let exactly one more in', async () => {
  const ctx = await makeContext();
  const job = await newJob(ctx, ME);
  await seed(ctx, job, 11);
  const tokens = await Promise.all(['wall', 'room', 'outlet'].map((l) => tokenFor(ctx, job, 'image/jpeg', jpegBytes(), l)));
  const results = await Promise.all(tokens.map((t) => send(ctx, job, t, jpegBytes(), 'image/jpeg')));
  assert.deepEqual(results.map((r) => r.status).sort(), [201, 409, 409]);
  assert.equal(await live(ctx, job), 12);
  await ctx.close();
});

test('a retake at the cap still goes through because it replaces a file', async () => {
  const ctx = await makeContext();
  const job = await newJob(ctx, ME);
  await photo(ctx, job, 'wall');
  await seed(ctx, job, 11);
  assert.equal((await photo(ctx, job, 'wall')).status, 201);
  assert.equal(await live(ctx, job), 12);
  await ctx.close();
});

test('a photo that still carries Exif GPS or XMP is refused; the clean one is stored', async () => {
  const ctx = await makeContext();
  const job = await newJob(ctx, ME);
  for (const kind of ['exif-gps', 'xmp'] as const) assert.equal((await photo(ctx, job, 'wall', jpegBytes(kind))).status, 422, kind);
  assert.equal((await ctx.storage.list(`jobs/${job}/`)).length, 0);
  assert.equal((await photo(ctx, job)).status, 201);
  await ctx.close();
});

test('the location scanner reads segments and boxes, not stray bytes', () => {
  assert.equal(carriesLocationMetadata(jpegBytes('exif-gps'), 'image/jpeg'), true);
  assert.equal(carriesLocationMetadata(jpegBytes(), 'image/jpeg'), false);
  assert.equal(carriesLocationMetadata(mp4Bytes('moov'), 'video/mp4'), true);
  assert.equal(carriesLocationMetadata(mp4Bytes('keyed'), 'video/quicktime'), true);
  assert.equal(carriesLocationMetadata(mp4Bytes('none'), 'video/mp4'), false);
  assert.equal(carriesLocationMetadata(mp4Bytes('mdat'), 'video/mp4'), false, 'marker bytes inside compressed media data are not metadata');
});

test('a video with location data is refused with words a phone user can act on', async () => {
  const ctx = await makeContext();
  const job = await newJob(ctx, ME);
  const res = await video(ctx, job, mp4Bytes('moov'));
  assert.equal(res.status, 422);
  assert.match(((await res.json()) as { error: string }).error, /camera settings/);
  assert.equal((await video(ctx, job, mp4Bytes('mdat'))).status, 201);
  await ctx.close();
});

test('retaking a photo or the video replaces the earlier one and frees its storage and slot', async () => {
  const ctx = await makeContext();
  const job = await newJob(ctx, ME);
  await photo(ctx, job, 'wall');
  await photo(ctx, job, 'wall');
  await video(ctx, job);
  await video(ctx, job);
  assert.equal((await ctx.storage.list(`jobs/${job}/`)).length, 2);
  const body = (await (await getJob(ctx, new Request('http://x.test/j', { headers: { cookie: cookieFor(ME) } }), job)).json()) as { media: Array<{ kind: string }> };
  assert.deepEqual(body.media.map((m) => m.kind).sort(), ['photo', 'video']);
  await ctx.close();
});

test('retaking the wall photo clears the placement, scale and floor line measured on the old photo', async () => {
  const ctx = await makeContext();
  const job = await newJob(ctx, ME);
  await photo(ctx, job, 'wall');
  const saved = { tv: { diagonalIn: 65 }, placement: { centerX: 600, centerY: 400, diagonalIn: 65, aspect: [16, 9] }, wallScale: 40, floorY: 800, accessNotes: 'side door' };
  await putChecklist(ctx, new Request('http://x.test/c', { method: 'PUT', headers: { cookie: cookieFor(ME) }, body: JSON.stringify(saved) }), job);
  await photo(ctx, job, 'room');
  const read = async () => ((await (await getJob(ctx, new Request('http://x.test/j', { headers: { cookie: cookieFor(ME) } }), job)).json()) as { checklist: Record<string, unknown> }).checklist;
  assert.ok((await read()).placement, 'a new room photo leaves the placement alone');
  await photo(ctx, job, 'wall');
  const after = await read();
  assert.equal(after.placement, undefined);
  assert.equal(after.wallScale, undefined);
  assert.equal(after.floorY, undefined);
  assert.equal(after.accessNotes, 'side door');
  await ctx.close();
});
