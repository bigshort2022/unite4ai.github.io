import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { getBrief, getInbox, getMarioMedia, postMarioJobAction, postSummaryRetry, postTick, putCompletionPhoto } from '../src/lib/brief/http.ts';
import { ensureSummary, loadBrief, MAX_COMPLETION_PHOTOS } from '../src/lib/brief/service.ts';
import { loadJobRow } from '../src/lib/booking/service.ts';
import { MARIO } from './booking-helpers.ts';
import { bookedJob, jpegBytes, makeBriefContext, marioRequest, postJson, type BriefTestContext } from './brief-helpers.ts';
import { cookieFor } from './helpers.ts';

// Source: docs/requests.md R20 (accept stays disabled until every flag is ticked) and the task's Mario brief and payment-state words;
// docs/security.md "Access" (inbox lists only Mario's jobs; media only through an ownership-checked no-store route).

const HARD = {
  wallMaterial: 'unsure',
  aboveFireplace: true,
  cablePlan: 'in-wall-kit',
  outletOrSwitchInBay: true,
  tv: { diagonalIn: 65, weightLb: 55, vesa: { width: 200, height: 200 } },
  mount: { type: 'full-motion', ratingLb: 100 },
  placement: { centerX: 500, centerY: 400, diagonalIn: 65, aspect: [16, 9] },
} as const;

async function addPhoto(ctx: BriefTestContext, jobId: string, label: string, bytes = jpegBytes()) {
  const id = `med_${randomUUID()}`;
  const path = `jobs/${jobId}/${id}.jpg`;
  await ctx.storage.put(path, bytes, 'image/jpeg');
  await ctx.db.query("UPDATE media SET deleted_at = now() WHERE job_id = $1 AND label = $2", [jobId, label]);
  await ctx.db.query("INSERT INTO media (id, job_id, kind, label, blob_path, content_type, bytes) VALUES ($1, $2, 'photo', $3, $4, 'image/jpeg', $5)", [id, jobId, label, path, bytes.length]);
  return id;
}

test('the brief carries the window, address, payment state, customer answers, wall, tools, difficulty, flags and eight roadmap steps', async () => {
  const ctx = await makeBriefContext();
  try {
    const { id, hold } = await bookedJob(ctx, HARD);
    const brief = (await loadBrief(ctx, MARIO, id))!;
    assert.deepEqual([brief.window.start, brief.window.end, brief.window.timezone], [hold.startsAt, hold.endsAt, 'America/Los_Angeles']);
    assert.deepEqual(brief.address, { street: '1 Test Street', zip: '94110' });
    assert.deepEqual([brief.payment.state, brief.payment.amountCents], ['held', 13900 + 7500 + 12500]);
    assert.equal(brief.customerAnswers.aboveFireplace, true);
    assert.equal(brief.summary.status, 'ok');
    assert.equal(brief.wall.source, 'model');
    assert.ok(brief.wall.confidence <= 0.7);
    assert.ok(brief.wall.advisory);
    assert.equal(brief.difficulty.score, 5);
    assert.ok(brief.difficulty.advisory);
    assert.ok(brief.tools.some((t) => t.id === 'power-kit'));
    assert.equal(brief.roadmap.length, 8);
    assert.deepEqual(brief.flags.map((f) => f.id), ['wall-unknown', 'full-motion-large', 'outlet-in-bay', 'fireplace', 'vesa-mismatch']);
    assert.equal(brief.canAccept, false);
    assert.match(brief.advisory, /advisory|estimate/i);
  } finally {
    await ctx.close();
  }
});

test('the customer answer wins over the model and a disagreement becomes a flag Mario must tick', async () => {
  const ctx = await makeBriefContext();
  try {
    const { id } = await bookedJob(ctx, { wallMaterial: 'drywall' });
    const brief = (await loadBrief(ctx, MARIO, id))!;
    assert.deepEqual([brief.wall.material, brief.wall.source], ['drywall', 'customer']);
    assert.ok(brief.flags.some((f) => f.id === 'wall-disagreement'), 'the recorded summary says plaster');
    assert.equal('advisory' in brief.summary && brief.summary.advisory, true);
  } finally {
    await ctx.close();
  }
});

test('Accept stays refused until every flagged item is ticked, then charges the card', async () => {
  const ctx = await makeBriefContext();
  try {
    const { id } = await bookedJob(ctx, HARD);
    const accept = () => postMarioJobAction(ctx, marioRequest(`/api/mario/jobs/${id}/accept`, { method: 'POST' }), id, 'accept');
    const early = await accept();
    assert.equal(early.status, 409);
    assert.deepEqual((await early.json() as { missing: string[] }).missing, ['wall-unknown', 'full-motion-large', 'outlet-in-bay', 'fireplace', 'vesa-mismatch']);
    assert.equal((await loadJobRow(ctx, id))!.state, 'held');

    const flags = ((await (await getBrief(ctx, marioRequest(`/api/mario/jobs/${id}`), id)).json()) as { flags: Array<{ id: string }> }).flags;
    for (const [i, flag] of flags.entries()) {
      const res = await postTick(ctx, postJson(`/api/mario/jobs/${id}/ticks`, { flag: flag.id, ticked: true }), id);
      assert.equal(res.status, 200);
      const accepted = (await accept()).status;
      assert.equal(accepted, i === flags.length - 1 ? 200 : 409, `after tick ${i + 1}`);
    }
    assert.equal((await loadJobRow(ctx, id))!.state, 'accepted');
    const pay = (await ctx.db.query<{ state: string }>('SELECT state FROM payments WHERE job_id = $1', [id])).rows[0]!;
    assert.equal(pay.state, 'captured');
  } finally {
    await ctx.close();
  }
});

test('a tick can be taken back, an unflagged item is refused, and a job with no flags accepts at once', async () => {
  const ctx = await makeBriefContext();
  try {
    const { id } = await bookedJob(ctx, { wallMaterial: 'drywall', aboveFireplace: true });
    assert.equal((await postTick(ctx, postJson(`/api/mario/jobs/${id}/ticks`, { flag: 'tile-bit', ticked: true }), id)).status, 400);
    await postTick(ctx, postJson(`/api/mario/jobs/${id}/ticks`, { flag: 'fireplace', ticked: true }), id);
    await postTick(ctx, postJson(`/api/mario/jobs/${id}/ticks`, { flag: 'fireplace', ticked: false }), id);
    const brief = (await loadBrief(ctx, MARIO, id))!;
    assert.equal(brief.flags.find((f) => f.id === 'fireplace')!.ticked, false);

    const clean = await bookedJob(ctx, { wallMaterial: 'plaster', tv: { diagonalIn: 55, weightLb: 40, vesa: { width: 400, height: 300 } } }, 'other@example.test', 6);
    // The recorded summary says plaster, the customer says plaster: only the hard-wall flag remains.
    assert.deepEqual((await loadBrief(ctx, MARIO, clean.id))!.flags.map((f) => f.id), ['wall-hard']);
  } finally {
    await ctx.close();
  }
});

test('Decline releases the hold; Complete pays Mario; payment states follow', async () => {
  const ctx = await makeBriefContext();
  try {
    const a = await bookedJob(ctx, { wallMaterial: 'drywall' });
    const b = await bookedJob(ctx, { wallMaterial: 'drywall' }, 'b@example.test', 8);
    const act = (id: string, action: string) => postMarioJobAction(ctx, marioRequest(`/api/mario/jobs/${id}/${action}`, { method: 'POST' }), id, action);
    for (const flag of (await loadBrief(ctx, MARIO, a.id))!.flags) await postTick(ctx, postJson(`/api/mario/jobs/${a.id}/ticks`, { flag: flag.id }), a.id);
    assert.equal((await act(a.id, 'accept')).status, 200);
    assert.equal((await act(a.id, 'complete')).status, 200);
    assert.equal((await loadBrief(ctx, MARIO, a.id))!.payment.state, 'paid_out');
    assert.equal((await act(b.id, 'decline')).status, 200);
    assert.equal((await loadBrief(ctx, MARIO, b.id))!.payment.state, 'released');
    assert.equal((await loadJobRow(ctx, b.id))!.state, 'declined');
  } finally {
    await ctx.close();
  }
});

test('the inbox lists only Mario\'s booked jobs with the ZIP and never the address; others see nothing', async () => {
  const ctx = await makeBriefContext();
  try {
    const { id } = await bookedJob(ctx, { wallMaterial: 'drywall' });
    await ctx.db.query("INSERT INTO jobs (id, customer_email) VALUES ('job_draft', 'd@example.test')");
    const inbox = await (await getInbox(ctx, marioRequest('/api/mario/jobs'))).json() as { jobs: Array<Record<string, unknown>> };
    assert.deepEqual(inbox.jobs.map((j) => j.id), [id]);
    assert.equal(inbox.jobs[0]!.zip, '94110');
    assert.equal(inbox.jobs[0]!.needsAnswer, true);
    assert.ok(!JSON.stringify(inbox).includes('Test Street'));

    assert.equal((await getInbox(ctx, new Request('http://x.test/api/mario/jobs'))).status, 401);
    assert.equal((await getInbox(ctx, marioRequest('/api/mario/jobs', {}, 'customer@example.test'))).status, 404);
    // A second Mario account with no jobs sees an empty inbox.
    await ctx.db.query("INSERT INTO mario_accounts (id, email) VALUES ('mario_other', 'other-mario@example.test')");
    ctx.marioEmail = 'other-mario@example.test';
    const other = await (await getInbox(ctx, marioRequest('/api/mario/jobs', {}, 'other-mario@example.test'))).json() as { jobs: unknown[] };
    assert.deepEqual(other.jobs, []);
    assert.equal((await getBrief(ctx, marioRequest(`/api/mario/jobs/${id}`, {}, 'other-mario@example.test'), id)).status, 404);
  } finally {
    await ctx.close();
  }
});

test('the brief and its media are refused to anonymous callers, customers and a draft job; a deleted file is a 404', async () => {
  const ctx = await makeBriefContext();
  try {
    const { id } = await bookedJob(ctx, { wallMaterial: 'drywall' });
    const mediaId = await addPhoto(ctx, id, 'wall');
    const read = (req: Request) => getMarioMedia(ctx, req, id, mediaId);
    const ok = await read(marioRequest(`/api/mario/jobs/${id}/media/${mediaId}`));
    assert.equal(ok.status, 200);
    assert.equal(ok.headers.get('cache-control'), 'private, no-store');
    assert.equal(ok.headers.get('content-type'), 'image/jpeg');
    assert.equal((await read(new Request('http://x.test/x'))).status, 401);
    assert.equal((await read(new Request('http://x.test/x', { headers: { cookie: cookieFor('customer@example.test') } }))).status, 404);

    const brief = await (await getBrief(ctx, marioRequest(`/api/mario/jobs/${id}`), id)).json() as { media: Array<{ url: string }> };
    assert.ok(brief.media.map((m) => m.url).includes(`/api/mario/jobs/${id}/media/${mediaId}`));
    assert.ok(brief.media.every((m) => m.url.startsWith(`/api/mario/jobs/${id}/media/`)), 'no public media URL');

    await ctx.db.query("UPDATE media SET deleted_at = now() WHERE id = $1", [mediaId]);
    assert.equal((await read(marioRequest('/x'))).status, 404);
    await ctx.db.query("INSERT INTO jobs (id, customer_email) VALUES ('job_d', 'd@example.test')");
    assert.equal((await getBrief(ctx, marioRequest('/api/mario/jobs/job_d'), 'job_d')).status, 404);
  } finally {
    await ctx.close();
  }
});

test('the summary can be retried by Mario after it failed', async () => {
  const ctx = await makeBriefContext();
  try {
    const { id } = await bookedJob(ctx, { wallMaterial: 'drywall' });
    await ctx.db.query("UPDATE jobs SET summary_status = 'failed', summary = NULL WHERE id = $1", [id]);
    const res = await postSummaryRetry(ctx, marioRequest(`/api/mario/jobs/${id}/summary`, { method: 'POST' }), id);
    assert.deepEqual(await res.json(), { status: 'ok' });
    assert.equal((await loadBrief(ctx, MARIO, id))!.summary.status, 'ok');
    assert.equal(await ensureSummary(ctx, id), 'skipped');
  } finally {
    await ctx.close();
  }
});

test('completion photos: accepted jobs only, checked like customer uploads, capped at six', async () => {
  const ctx = await makeBriefContext();
  try {
    const { id } = await bookedJob(ctx, { wallMaterial: 'drywall' });
    const put = (bytes: Uint8Array, type = 'image/jpeg') => putCompletionPhoto(ctx, marioRequest(`/api/mario/jobs/${id}/completion`, { method: 'PUT', headers: { 'content-type': type }, body: bytes as BodyInit }), id);
    assert.equal((await put(jpegBytes())).status, 409, 'not accepted yet');
    for (const flag of (await loadBrief(ctx, MARIO, id))!.flags) await postTick(ctx, postJson(`/api/mario/jobs/${id}/ticks`, { flag: flag.id }), id);
    await postMarioJobAction(ctx, marioRequest(`/api/mario/jobs/${id}/accept`, { method: 'POST' }), id, 'accept');
    assert.equal((await put(jpegBytes('exif-gps'))).status, 422);
    assert.equal((await put(jpegBytes(), 'image/png')).status, 415);
    assert.equal((await put(jpegBytes(), 'video/mp4')).status, 415);
    for (let i = 0; i < MAX_COMPLETION_PHOTOS; i++) assert.equal((await put(jpegBytes())).status, 201);
    assert.equal((await put(jpegBytes())).status, 409);
    assert.equal((await loadBrief(ctx, MARIO, id))!.completionPhotos, MAX_COMPLETION_PHOTOS);
  } finally {
    await ctx.close();
  }
});
