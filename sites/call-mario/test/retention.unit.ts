import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { postDeletion, getMarioMedia, putCompletionPhoto, postMarioJobAction, postTick } from '../src/lib/brief/http.ts';
import { loadBrief } from '../src/lib/brief/service.ts';
import { getMedia } from '../src/lib/capture/handlers.ts';
import { cancelByCustomer, declineJob, loadJobRow, runDeadlines } from '../src/lib/booking/service.ts';
import { COMPLETION_RETENTION_DAYS, INTAKE_RETENTION_DAYS, requestDeletion, runRetention } from '../src/lib/retention.ts';
import { MARIO } from './booking-helpers.ts';
import { bookedJob, CUSTOMER, jpegBytes, makeBriefContext, marioRequest, postJson, type BriefTestContext } from './brief-helpers.ts';
import { cookieFor } from './helpers.ts';

// Source: the task's retention words (intake media deleted 30 days after completion or at once on cancel, decline or expiry;
// completion photos kept 120 days; customer deletion requests; deleted media returns 404) and docs/security.md "Retention and deletion".

const DAY = 86_400_000;

async function intake(ctx: BriefTestContext, jobId: string, label = 'wall') {
  const id = `med_${randomUUID()}`;
  const path = `jobs/${jobId}/${id}.jpg`;
  await ctx.storage.put(path, jpegBytes(), 'image/jpeg');
  await ctx.db.query("INSERT INTO media (id, job_id, kind, label, blob_path, content_type, bytes) VALUES ($1, $2, 'photo', $3, $4, 'image/jpeg', 10)", [id, jobId, label, path]);
  return { id, path };
}

const customerRead = (ctx: BriefTestContext, jobId: string, mediaId: string) => getMedia(ctx, new Request('http://x.test/x', { headers: { cookie: cookieFor(CUSTOMER) } }), jobId, mediaId);
const marioRead = (ctx: BriefTestContext, jobId: string, mediaId: string) => getMarioMedia(ctx, marioRequest('/x'), jobId, mediaId);

async function acceptAndComplete(ctx: BriefTestContext, jobId: string) {
  for (const flag of (await loadBrief(ctx, MARIO, jobId))!.flags) await postTick(ctx, postJson(`/api/mario/jobs/${jobId}/ticks`, { flag: flag.id }), jobId);
  assert.equal((await postMarioJobAction(ctx, marioRequest('/x', { method: 'POST' }), jobId, 'accept')).status, 200);
  const photo = await putCompletionPhoto(ctx, marioRequest('/x', { method: 'PUT', headers: { 'content-type': 'image/jpeg' }, body: jpegBytes() as BodyInit }), jobId);
  assert.equal(photo.status, 201);
  assert.equal((await postMarioJobAction(ctx, marioRequest('/x', { method: 'POST' }), jobId, 'complete')).status, 200);
  return ((await photo.json()) as { id: string }).id;
}

test('intake media goes 30 days after completion, completion photos 120 days after upload, and deleted media returns 404', async () => {
  const ctx = await makeBriefContext();
  try {
    const { id } = await bookedJob(ctx, { wallMaterial: 'drywall' });
    const wall = await intake(ctx, id);
    const completionId = await acceptAndComplete(ctx, id);
    const completedAt = new Date((await ctx.db.query<{ completed_at: string }>('SELECT completed_at FROM jobs WHERE id = $1', [id])).rows[0]!.completed_at);
    assert.equal(completedAt.getTime(), ctx.clock.now().getTime(), 'completion is stamped by the app clock');

    ctx.clock.advance(INTAKE_RETENTION_DAYS * DAY - 1000);
    assert.deepEqual(await runRetention(ctx), { intakeAtOnce: 0, intakeAfter30Days: 0, completionAfter120Days: 0, requested: 0 });
    assert.equal((await customerRead(ctx, id, wall.id)).status, 200);

    ctx.clock.advance(1000);
    const sweep = await runRetention(ctx);
    assert.equal(sweep.intakeAfter30Days, 4, 'the wall photo and the three bookkeeping photos');
    assert.equal((await customerRead(ctx, id, wall.id)).status, 404);
    assert.equal((await marioRead(ctx, id, wall.id)).status, 404);
    assert.equal(await ctx.storage.get(wall.path), null, 'the blob itself is gone');
    assert.equal((await marioRead(ctx, id, completionId)).status, 200, 'the completion photo stays');

    ctx.clock.advance((COMPLETION_RETENTION_DAYS - INTAKE_RETENTION_DAYS) * DAY - 1000);
    assert.equal((await runRetention(ctx)).completionAfter120Days, 0);
    ctx.clock.advance(1000);
    assert.equal((await runRetention(ctx)).completionAfter120Days, 1);
    assert.equal((await marioRead(ctx, id, completionId)).status, 404);
    assert.deepEqual(await runRetention(ctx), { intakeAtOnce: 0, intakeAfter30Days: 0, completionAfter120Days: 0, requested: 0 }, 'a second sweep finds nothing');
  } finally {
    await ctx.close();
  }
});

test('cancel, decline and expiry delete intake media at the next sweep, with no 30-day wait', async () => {
  const ctx = await makeBriefContext();
  try {
    const cancelled = await bookedJob(ctx, { wallMaterial: 'drywall' }, CUSTOMER, 4);
    const declined = await bookedJob(ctx, { wallMaterial: 'drywall' }, CUSTOMER, 6);
    const expired = await bookedJob(ctx, { wallMaterial: 'drywall' }, CUSTOMER, 8);
    const kept = await bookedJob(ctx, { wallMaterial: 'drywall' }, CUSTOMER, 10);
    const files = new Map<string, { id: string }>();
    for (const job of [cancelled, declined, expired, kept]) files.set(job.id, await intake(ctx, job.id));

    assert.ok((await cancelByCustomer(ctx, (await loadJobRow(ctx, cancelled.id))!)).ok);
    assert.ok((await declineJob(ctx, declined.id)).ok);
    await ctx.db.query("UPDATE jobs SET accept_by = $2 WHERE id = $1", [expired.id, new Date(ctx.clock.now().getTime() - 1000).toISOString()]);
    assert.equal((await runDeadlines(ctx)).expired, 1);

    const sweep = await runRetention(ctx);
    assert.equal(sweep.intakeAtOnce, 12, 'four files for each of the three ended jobs');
    for (const job of [cancelled, declined, expired]) assert.equal((await customerRead(ctx, job.id, files.get(job.id)!.id)).status, 404);
    assert.equal((await customerRead(ctx, kept.id, files.get(kept.id)!.id)).status, 200, 'a job still waiting for Mario keeps its media');
  } finally {
    await ctx.close();
  }
});

test('a customer deletion request removes media at once for a finished or unbooked job, refuses a booked one, and waits out an open dispute', async () => {
  const ctx = await makeBriefContext();
  try {
    const booked = await bookedJob(ctx, { wallMaterial: 'drywall' });
    const file = await intake(ctx, booked.id);
    const ask = (id: string) => postDeletion(ctx, new Request('http://x.test/x', { method: 'POST', headers: { cookie: cookieFor(CUSTOMER) } }), id);
    const refused = await ask(booked.id);
    assert.equal(refused.status, 409);
    assert.equal((await customerRead(ctx, booked.id, file.id)).status, 200);

    assert.ok((await cancelByCustomer(ctx, (await loadJobRow(ctx, booked.id))!)).ok);
    await ctx.db.query("UPDATE jobs SET payment_flags = ARRAY['dispute'] WHERE id = $1", [booked.id]);
    assert.deepEqual(await (await ask(booked.id)).json(), { deleted: false });
    assert.equal((await customerRead(ctx, booked.id, file.id)).status, 200, 'an open dispute keeps the media');

    await ctx.db.query("UPDATE jobs SET payment_flags = '{}' WHERE id = $1", [booked.id]);
    const cleared = await runRetention(ctx);
    assert.equal(cleared.intakeAtOnce + cleared.requested, 4, 'the wall file and the three bookkeeping photos');
    assert.equal((await customerRead(ctx, booked.id, file.id)).status, 404, 'the next sweep honours the request once the dispute clears');

    await ctx.db.query("INSERT INTO jobs (id, customer_email) VALUES ('job_draft', $1)", [CUSTOMER]);
    const draft = await intake(ctx, 'job_draft');
    assert.deepEqual(await (await ask('job_draft')).json(), { deleted: true });
    assert.equal((await customerRead(ctx, 'job_draft', draft.id)).status, 404);
    assert.equal(await ctx.storage.get(draft.path), null);
    // Someone else's job is a 404 and deletes nothing.
    const other = await postDeletion(ctx, new Request('http://x.test/x', { method: 'POST', headers: { cookie: cookieFor('other@example.test') } }), 'job_draft');
    assert.equal(other.status, 404);
    assert.equal((await requestDeletion(ctx, { id: 'job_draft', state: 'draft' })).ok, true);
  } finally {
    await ctx.close();
  }
});

test('a blob that fails to delete keeps its row live so the next sweep retries it', async () => {
  const ctx = await makeBriefContext();
  try {
    const job = await bookedJob(ctx, { wallMaterial: 'drywall' });
    const file = await intake(ctx, job.id);
    await declineJob(ctx, job.id);
    const realDelete = ctx.storage.delete.bind(ctx.storage);
    ctx.storage.delete = async (path: string) => { if (path === file.path) throw new Error('Blob store unavailable'); return realDelete(path); };
    await runRetention(ctx);
    assert.equal((await ctx.db.query('SELECT 1 FROM media WHERE id = $1 AND deleted_at IS NULL', [file.id])).rows.length, 1);
    ctx.storage.delete = realDelete;
    await runRetention(ctx);
    assert.equal(await ctx.storage.get(file.path), null);
    assert.equal((await ctx.db.query('SELECT 1 FROM media WHERE id = $1 AND deleted_at IS NULL', [file.id])).rows.length, 0);
  } finally {
    await ctx.close();
  }
});
