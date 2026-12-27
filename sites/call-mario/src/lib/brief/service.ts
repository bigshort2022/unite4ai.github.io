import { randomUUID } from 'node:crypto';
import type { MediaImage, MediaSummary } from '../adapters/media-summary.ts';
import { explainDifficulty } from '../booking/duration.ts';
import { fail, type Result } from '../booking/context.ts';
import type { Checklist } from '../capture/checklist.ts';
import { carriesLocationMetadata, extensionFor, maxBytesFor, sniffType } from '../capture/media-rules.ts';
import { computeFlags } from '../capture/flags.ts';
import type { BriefContext } from './context.ts';
import { labelVesaFrom, likelyWall, roadmapFor, toolsFor } from './rules.ts';

/** Mario's private job brief. Spec: docs/spec.md, "Mario's brief". Everything estimated here is advisory. */

/** Jobs Mario sees: booked ones, newest window first. A draft or a job nobody booked never reaches him. */
const BOOKED_STATES = ['held', 'accepted', 'payment_needed', 'completed', 'declined', 'expired', 'cancelled'];
const MAX_SUMMARY_PHOTOS = 8;

interface BriefRow {
  id: string;
  state: string;
  checklist: Checklist;
  address: string | null;
  zip: string | null;
  window_start: string | null;
  window_end: string | null;
  accept_by: string | null;
  quote_cents: number | null;
  payment_flags: string[];
  flag_ticks: string[];
  summary: MediaSummary | null;
  summary_status: 'ok' | 'failed' | null;
  mario_id: string;
  timezone: string;
}

const COLUMNS = `j.id, j.state, j.checklist, j.address, j.zip, j.window_start, j.window_end, j.accept_by, j.quote_cents, j.payment_flags, j.flag_ticks,
  j.summary, j.summary_status, j.mario_id, m.timezone`;

async function marioJob(ctx: BriefContext, marioEmail: string, jobId: string): Promise<BriefRow | undefined> {
  const { rows } = await ctx.db.query<BriefRow>(
    `SELECT ${COLUMNS} FROM jobs j JOIN mario_accounts m ON m.id = j.mario_id WHERE j.id = $1 AND m.email = $2 AND j.state = ANY($3::text[])`,
    [jobId, marioEmail, BOOKED_STATES],
  );
  return rows[0];
}

export interface InboxItem {
  id: string;
  state: string;
  windowStart: string | null;
  windowEnd: string | null;
  zip: string | null;
  difficulty: number | null;
  acceptBy: string | null;
  needsAnswer: boolean;
}

/** Only his own jobs, and only the ZIP: the address waits behind the brief. */
export async function inboxFor(ctx: BriefContext, marioEmail: string): Promise<InboxItem[]> {
  const { rows } = await ctx.db.query<{ id: string; state: string; window_start: string | null; window_end: string | null; zip: string | null; difficulty: number | null; accept_by: string | null }>(
    `SELECT j.id, j.state, j.window_start, j.window_end, j.zip, j.difficulty, j.accept_by FROM jobs j JOIN mario_accounts m ON m.id = j.mario_id
     WHERE m.email = $1 AND j.state = ANY($2::text[]) ORDER BY j.window_start DESC NULLS LAST, j.id`,
    [marioEmail, BOOKED_STATES],
  );
  return rows.map((r) => ({
    id: r.id,
    state: r.state,
    windowStart: r.window_start && new Date(r.window_start).toISOString(),
    windowEnd: r.window_end && new Date(r.window_end).toISOString(),
    zip: r.zip,
    difficulty: r.difficulty,
    acceptBy: r.accept_by && new Date(r.accept_by).toISOString(),
    needsAnswer: r.state === 'held',
  }));
}

async function liveMedia(ctx: BriefContext, jobId: string) {
  const { rows } = await ctx.db.query<{ id: string; kind: string; label: string | null; blob_path: string; content_type: string }>(
    'SELECT id, kind, label, blob_path, content_type FROM media WHERE job_id = $1 AND deleted_at IS NULL ORDER BY created_at, seq',
    [jobId],
  );
  return rows;
}

/** Runs the vision adapter once per job. A failure is recorded and swallowed: the summary is advisory and never blocks booking or accepting. */
export async function ensureSummary(ctx: BriefContext, jobId: string, options: { retry?: boolean } = {}): Promise<'ok' | 'failed' | 'skipped'> {
  if (options.retry) await ctx.db.query("UPDATE jobs SET summary_status = NULL WHERE id = $1 AND summary_status = 'failed'", [jobId]);
  // Mark failed first: a crash during the model call then leaves "no summary", never a second paid call on the next run.
  const claimed = await ctx.db.query("UPDATE jobs SET summary_status = 'failed', summary = NULL WHERE id = $1 AND summary_status IS NULL AND state = ANY($2::text[]) RETURNING id", [jobId, BOOKED_STATES]);
  if (claimed.rows.length === 0) return 'skipped';
  try {
    const photos: MediaImage[] = [];
    for (const m of (await liveMedia(ctx, jobId)).filter((r) => r.kind === 'photo' && (r.content_type === 'image/jpeg' || r.content_type === 'image/png')).slice(0, MAX_SUMMARY_PHOTOS)) {
      const object = await ctx.storage.get(m.blob_path);
      if (object) photos.push({ mediaType: m.content_type as MediaImage['mediaType'], bytes: object.bytes });
    }
    const summary = await ctx.mediaSummary.summarize({ jobId, photos, videoFrames: [] });
    await ctx.db.query("UPDATE jobs SET summary = $2::jsonb, summary_status = 'ok' WHERE id = $1", [jobId, JSON.stringify(summary)]);
    return 'ok';
  } catch {
    return 'failed';
  }
}

/** Jobs booked but not yet summarized; the alert schedule calls this so a model outage cannot hold up booking. */
export async function summarizePending(ctx: BriefContext, limit = 5): Promise<number> {
  const { rows } = await ctx.db.query<{ id: string }>("SELECT id FROM jobs WHERE summary_status IS NULL AND state = ANY($1::text[]) ORDER BY window_start LIMIT $2", [['held', 'accepted', 'payment_needed'], limit]);
  let done = 0;
  for (const { id } of rows) if ((await ensureSummary(ctx, id)) === 'ok') done++;
  return done;
}

export interface BriefFlag {
  id: string;
  text: string;
  ticked: boolean;
}

function flagsOf(row: BriefRow): BriefFlag[] {
  const ticks = new Set(row.flag_ticks);
  return computeFlags(row.checklist, { wallGuess: row.summary?.wallGuess, labelVesa: labelVesaFrom(row.summary) }).map((f) => ({ ...f, ticked: ticks.has(f.id) }));
}

/** The flags Mario has not ticked yet. Accept stays blocked while this is not empty. */
export async function unticked(ctx: BriefContext, marioEmail: string, jobId: string): Promise<string[] | undefined> {
  const row = await withSummary(ctx, marioEmail, jobId);
  return row && flagsOf(row).filter((f) => !f.ticked).map((f) => f.id);
}

export async function tickFlag(ctx: BriefContext, marioEmail: string, jobId: string, flag: string, ticked: boolean): Promise<Result<{ flags: BriefFlag[] }>> {
  const row = await withSummary(ctx, marioEmail, jobId);
  if (!row) return fail(404, 'Not found.');
  if (row.state !== 'held') return fail(409, 'This job is not waiting for an answer.');
  if (!flagsOf(row).some((f) => f.id === flag)) return fail(400, 'That item is not flagged on this job.');
  await ctx.db.query(
    ticked
      ? 'UPDATE jobs SET flag_ticks = array_append(flag_ticks, $2) WHERE id = $1 AND NOT ($2 = ANY(flag_ticks))'
      : 'UPDATE jobs SET flag_ticks = array_remove(flag_ticks, $2) WHERE id = $1',
    [jobId, flag],
  );
  return { ok: true, flags: flagsOf((await marioJob(ctx, marioEmail, jobId))!) };
}

/** The job row with its summary made, so the flags Mario sees, ticks and is held to are always computed from the same summary. */
async function withSummary(ctx: BriefContext, marioEmail: string, jobId: string): Promise<BriefRow | undefined> {
  let row = await marioJob(ctx, marioEmail, jobId);
  if (row && row.summary_status === null && ['held', 'accepted', 'payment_needed'].includes(row.state)) {
    await ensureSummary(ctx, jobId);
    row = await marioJob(ctx, marioEmail, jobId);
  }
  return row;
}

export async function loadBrief(ctx: BriefContext, marioEmail: string, jobId: string) {
  const row = await withSummary(ctx, marioEmail, jobId);
  if (!row) return undefined;
  const pay = await ctx.db.query<{ state: string; amount_cents: number }>('SELECT state, amount_cents FROM payments WHERE job_id = $1 ORDER BY id DESC LIMIT 1', [jobId]);
  const list = row.checklist;
  const difficulty = explainDifficulty(list);
  const flags = flagsOf(row);
  const media = (await liveMedia(ctx, jobId)).map((m) => ({ id: m.id, kind: m.kind, label: m.label, url: `/api/mario/jobs/${jobId}/media/${m.id}` }));
  return {
    id: row.id,
    state: row.state,
    advisory: 'Everything marked advisory is an estimate from the customer\'s answers and photos. Confirm it on site. Nothing here says a wall has no wires or pipes.',
    window: { start: row.window_start && new Date(row.window_start).toISOString(), end: row.window_end && new Date(row.window_end).toISOString(), timezone: row.timezone },
    acceptBy: row.accept_by && new Date(row.accept_by).toISOString(),
    address: { street: list.address?.street ?? row.address, zip: list.address?.zip ?? row.zip },
    accessNotes: list.accessNotes ?? '',
    customerPhone: list.phone ?? '',
    payment: { state: pay.rows[0]?.state ?? null, amountCents: pay.rows[0]?.amount_cents ?? row.quote_cents, flags: row.payment_flags },
    customerAnswers: {
      tv: list.tv ?? null,
      mount: list.mount ?? null,
      cablePlan: list.cablePlan ?? null,
      wallMaterial: list.wallMaterial ?? null,
      aboveFireplace: list.aboveFireplace ?? null,
      outletOrSwitchInBay: list.outletOrSwitchInBay ?? null,
      roomKind: list.roomKind ?? null,
    },
    media,
    summary: row.summary ? { status: 'ok' as const, ...row.summary } : { status: row.summary_status ?? ('pending' as const) },
    wall: likelyWall(list, row.summary),
    tools: toolsFor(list),
    difficulty: { score: difficulty.score, durationMinutes: difficulty.durationMinutes, reasons: difficulty.reasons, advisory: true as const },
    flags,
    roadmap: roadmapFor(list),
    canAccept: row.state === 'held' && flags.every((f) => f.ticked),
    completionPhotos: media.filter((m) => m.kind === 'completion').length,
  };
}

/** Media bytes for Mario's gallery, only for a job that is his. A deleted file is a 404. */
export async function marioMedia(ctx: BriefContext, marioEmail: string, jobId: string, mediaId: string) {
  if (!(await marioJob(ctx, marioEmail, jobId))) return undefined;
  const { rows } = await ctx.db.query<{ blob_path: string; content_type: string }>('SELECT blob_path, content_type FROM media WHERE id = $1 AND job_id = $2 AND deleted_at IS NULL', [mediaId, jobId]);
  const row = rows[0];
  const object = row ? await ctx.storage.get(row.blob_path) : null;
  return row && object ? { bytes: object.bytes, contentType: row.content_type } : undefined;
}

export const MAX_COMPLETION_PHOTOS = 6;

/** Completion photos are Mario's proof of the finished job and the only media kept 120 days. Photos only, checked like the customer's. */
export async function saveCompletionPhoto(ctx: BriefContext, marioEmail: string, jobId: string, input: { contentType: string; bytes: Uint8Array }): Promise<Result<{ id: string }>> {
  const row = await marioJob(ctx, marioEmail, jobId);
  if (!row) return fail(404, 'Not found.');
  if (!['accepted', 'completed'].includes(row.state)) return fail(409, 'Completion photos are added after you accept the job.');
  if (input.contentType !== 'image/jpeg' && input.contentType !== 'image/png') return fail(415, 'That file type is not allowed.');
  if (input.bytes.length === 0 || input.bytes.length > maxBytesFor(input.contentType)) return fail(413, 'That file is too large.');
  if (sniffType(input.bytes) !== input.contentType) return fail(415, 'File contents do not match the declared type.');
  if (carriesLocationMetadata(input.bytes, input.contentType)) return fail(422, 'File still carries location metadata. Re-encode it first.');
  const id = `med_${randomUUID()}`;
  const blobPath = `jobs/${jobId}/completion-${id}.${extensionFor(input.contentType)}`;
  const claimed = await ctx.db.query(
    `INSERT INTO media (id, job_id, kind, label, blob_path, content_type, bytes, created_at)
     SELECT $1, $2, 'completion', NULL, $3, $4, $5, $6
     WHERE (SELECT count(*) FROM media WHERE job_id = $2 AND kind = 'completion' AND deleted_at IS NULL) < $7
     RETURNING id`,
    [id, jobId, blobPath, input.contentType, input.bytes.length, ctx.clock.now().toISOString(), MAX_COMPLETION_PHOTOS],
  );
  if (claimed.rows.length === 0) return fail(409, `A job holds at most ${MAX_COMPLETION_PHOTOS} completion photos.`);
  try {
    await ctx.storage.put(blobPath, input.bytes, input.contentType);
  } catch (error) {
    await ctx.db.query('DELETE FROM media WHERE id = $1', [id]);
    throw error;
  }
  return { ok: true, id };
}
