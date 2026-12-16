import { randomUUID } from 'node:crypto';
import type { Database } from '../adapters/database.ts';
import type { StorageAdapter } from '../adapters/storage.ts';
import type { Clock } from '../clock.ts';
import { bookingGate, PHOTO_KINDS, type Checklist, type PhotoKind } from './checklist.ts';
import { computeFlags } from './flags.ts';
import {
  ALLOWED_TYPES,
  carriesLocationMetadata,
  extensionFor,
  isVideoType,
  MAX_FILES_PER_JOB,
  maxBytesFor,
  sniffType,
} from './media-rules.ts';
import { sanitizeChecklist } from './sanitize.ts';
import { issueSessionCookie, issueUploadToken, readSessionCookie, verifyUploadToken } from './tokens.ts';

/** Customer-side request handlers, framework-free so tests call them with plain Requests. */

export interface CaptureContext {
  db: Database;
  storage: StorageAdapter;
  clock: Clock;
  secret: string;
  /** Live mode has no sandbox sign-in: the customers' emailed one-time code (R15) replaces it. */
  live: boolean;
}

const NO_STORE = { 'Cache-Control': 'private, no-store' } as const;

function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return Response.json(body, { status, headers: { ...NO_STORE, ...headers } });
}

const refuse = (status: number, error: string) => json({ error }, status);

function cookieValue(request: Request, name: string): string | undefined {
  for (const part of (request.headers.get('cookie') ?? '').split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return v.join('=');
  }
  return undefined;
}

export const SESSION_COOKIE = 'cm_session';

export function customerOf(ctx: CaptureContext, request: Request): string | null {
  return readSessionCookie(ctx.secret, cookieValue(request, SESSION_COOKIE));
}

interface JobRow {
  id: string;
  customer_email: string;
  state: string;
  checklist: Checklist;
}

/** Anonymous is 401. Someone else's job answers 404 so job ids reveal nothing. */
async function ownedJob(ctx: CaptureContext, request: Request, jobId: string): Promise<{ job: JobRow } | { response: Response }> {
  const email = customerOf(ctx, request);
  if (!email) return { response: refuse(401, 'Sign in first.') };
  const { rows } = await ctx.db.query<JobRow>('SELECT id, customer_email, state, checklist FROM jobs WHERE id = $1', [jobId]);
  const job = rows[0];
  if (!job || job.customer_email !== email) return { response: refuse(404, 'Not found.') };
  return { job };
}

export async function postSession(ctx: CaptureContext, request: Request): Promise<Response> {
  if (ctx.live) return refuse(403, 'Sandbox sign-in is disabled in live mode.');
  const body = (await request.json().catch(() => ({}))) as { email?: unknown };
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  if (!/^[^@\s]+@[^@\s]+$/.test(email)) return refuse(400, 'Enter an email address.');
  const cookie = `${SESSION_COOKIE}=${issueSessionCookie(ctx.secret, email)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=86400`;
  return json({ ok: true }, 200, { 'Set-Cookie': cookie });
}

export async function postJob(ctx: CaptureContext, request: Request): Promise<Response> {
  const email = customerOf(ctx, request);
  if (!email) return refuse(401, 'Sign in first.');
  const id = `job_${randomUUID()}`;
  await ctx.db.query('INSERT INTO jobs (id, customer_email) VALUES ($1, $2)', [id, email]);
  return json({ id }, 201);
}

interface MediaRow {
  id: string;
  kind: string;
  label: string | null;
  content_type: string;
  bytes: number;
  blob_path: string;
}

async function liveMedia(ctx: CaptureContext, jobId: string): Promise<MediaRow[]> {
  const { rows } = await ctx.db.query<MediaRow>(
    'SELECT id, kind, label, content_type, bytes, blob_path FROM media WHERE job_id = $1 AND deleted_at IS NULL ORDER BY created_at, id',
    [jobId],
  );
  return rows;
}

export async function getJob(ctx: CaptureContext, request: Request, jobId: string): Promise<Response> {
  const owned = await ownedJob(ctx, request, jobId);
  if ('response' in owned) return owned.response;
  const media = await liveMedia(ctx, jobId);
  const photos = new Set(media.filter((m) => m.kind === 'photo' && m.label).map((m) => m.label as PhotoKind));
  const checklist = owned.job.checklist;
  const gate = bookingGate(checklist, photos);
  return json({
    id: jobId,
    checklist,
    media: media.map((m) => ({ id: m.id, kind: m.kind, label: m.label, url: `/api/jobs/${jobId}/media/${m.id}` })),
    gate: { locked: gate.locked, missing: gate.missing.map((m) => ({ id: m.id, label: m.label })) },
    flags: computeFlags(checklist),
  });
}

export async function putChecklist(ctx: CaptureContext, request: Request, jobId: string): Promise<Response> {
  const owned = await ownedJob(ctx, request, jobId);
  if ('response' in owned) return owned.response;
  const checklist = sanitizeChecklist(await request.json().catch(() => ({})));
  await ctx.db.query('UPDATE jobs SET checklist = $2::jsonb WHERE id = $1', [jobId, JSON.stringify(checklist)]);
  return getJob(ctx, request, jobId);
}

/** Files that count against the cap: everything live except what the new file would replace (same kind and label). */
async function otherFileCount(ctx: CaptureContext, jobId: string, kind: 'photo' | 'video', label: string | null): Promise<number> {
  const { rows } = await ctx.db.query<{ n: number }>(
    'SELECT count(*)::int AS n FROM media WHERE job_id = $1 AND deleted_at IS NULL AND NOT (kind = $2 AND label IS NOT DISTINCT FROM $3)',
    [jobId, kind, label],
  );
  return rows[0]!.n;
}

const kindOf = (contentType: string): 'photo' | 'video' => (isVideoType(contentType) ? 'video' : 'photo');

export async function postUploadToken(ctx: CaptureContext, request: Request, jobId: string): Promise<Response> {
  const owned = await ownedJob(ctx, request, jobId);
  if ('response' in owned) return owned.response;
  const body = (await request.json().catch(() => ({}))) as { contentType?: unknown; bytes?: unknown; label?: unknown };
  const contentType = typeof body.contentType === 'string' ? body.contentType : '';
  const bytes = typeof body.bytes === 'number' ? body.bytes : NaN;
  if (!ALLOWED_TYPES.includes(contentType)) return refuse(415, 'That file type is not allowed.');
  if (!(bytes > 0) || bytes > maxBytesFor(contentType)) return refuse(413, 'That file is too large.');
  const label = isVideoType(contentType) ? null : typeof body.label === 'string' ? body.label : '';
  if (label !== null && !(PHOTO_KINDS as readonly string[]).includes(label)) return refuse(400, 'Say which photo this is.');
  if ((await otherFileCount(ctx, jobId, kindOf(contentType), label)) >= MAX_FILES_PER_JOB) return refuse(409, `A job holds at most ${MAX_FILES_PER_JOB} files.`);
  const mediaId = `med_${randomUUID()}`;
  const token = issueUploadToken(ctx.secret, ctx.clock.now(), { jobId, mediaId, label, contentType, maxBytes: maxBytesFor(contentType) });
  return json({ token, uploadUrl: `/api/jobs/${jobId}/upload` });
}

/** The token is the credential for this route: it names the job and the one media id it may write. */
export async function putUpload(ctx: CaptureContext, request: Request, jobId: string): Promise<Response> {
  const url = new URL(request.url);
  const verdict = verifyUploadToken(ctx.secret, ctx.clock.now(), url.searchParams.get('token') ?? '');
  if (!verdict.ok) return refuse(verdict.reason === 'expired' ? 410 : 401, verdict.reason === 'expired' ? 'Upload token expired.' : 'Invalid upload token.');
  const { claims } = verdict;
  if (claims.jobId !== jobId) return refuse(403, 'Token is for another job.');
  const contentType = request.headers.get('content-type')?.split(';')[0]?.trim() ?? '';
  if (contentType !== claims.contentType || !ALLOWED_TYPES.includes(contentType)) return refuse(415, 'That file type is not allowed.');
  const declared = Number(request.headers.get('content-length') ?? NaN);
  if (declared > claims.maxBytes) return refuse(413, 'That file is too large.');
  const kind = kindOf(contentType);
  // Refuse a full job before buffering a body of up to 100 MB.
  if ((await otherFileCount(ctx, jobId, kind, claims.label)) >= MAX_FILES_PER_JOB) return refuse(409, `A job holds at most ${MAX_FILES_PER_JOB} files.`);
  const bytes = new Uint8Array(await request.arrayBuffer());
  if (bytes.length === 0 || bytes.length > claims.maxBytes) return refuse(413, 'That file is too large.');
  if (sniffType(bytes) !== contentType) return refuse(415, 'File contents do not match the declared type.');
  if (carriesLocationMetadata(bytes, contentType)) {
    return refuse(422, kind === 'video' ? 'This video has location data. Turn off location tagging in your camera settings and record it again.' : 'File still carries location metadata. Re-encode it first.');
  }

  // One statement claims the media id and checks the cap. The primary key makes a reused token fail on any Postgres. The cap
  // count is exact only where statements run one at a time (the sandbox's PGlite): on Neon two concurrent counts can both see
  // 11, so the live upload path must lock the job row (SELECT ... FOR UPDATE) around this statement.
  const id = claims.mediaId;
  const blobPath = `jobs/${jobId}/${id}.${extensionFor(contentType)}`;
  const claimed = await ctx.db.query(
    `INSERT INTO media (id, job_id, kind, label, blob_path, content_type, bytes)
     SELECT $1, $2, $3, $4, $5, $6, $7
     WHERE (SELECT count(*) FROM media WHERE job_id = $2 AND deleted_at IS NULL AND NOT (kind = $3 AND label IS NOT DISTINCT FROM $4)) < $8
     ON CONFLICT (id) DO NOTHING
     RETURNING id`,
    [id, jobId, kind, claims.label, blobPath, contentType, bytes.length, MAX_FILES_PER_JOB],
  );
  if (claimed.rows.length === 0) {
    const { rows } = await ctx.db.query('SELECT 1 FROM media WHERE id = $1', [id]);
    return refuse(409, rows.length > 0 ? 'That upload token was already used.' : `A job holds at most ${MAX_FILES_PER_JOB} files.`);
  }
  try {
    await ctx.storage.put(blobPath, bytes, contentType);
  } catch (error) {
    await ctx.db.query('DELETE FROM media WHERE id = $1', [id]);
    throw error;
  }

  // A retake replaces earlier files of the same kind and label. Only rows older than this one by (created_at, id) go, so when
  // two uploads for a slot overlap, the newest wins instead of each deleting the other.
  const { rows: replaced } = await ctx.db.query<{ blob_path: string }>(
    `UPDATE media SET deleted_at = $4
     WHERE job_id = $1 AND deleted_at IS NULL AND id <> $2 AND kind = $3 AND label IS NOT DISTINCT FROM $5
       AND (created_at, id) < (SELECT created_at, id FROM media WHERE id = $2)
     RETURNING blob_path`,
    [jobId, id, kind, ctx.clock.now().toISOString(), claims.label],
  );
  for (const old of replaced) await ctx.storage.delete(old.blob_path);
  // A newer overlapping upload may have replaced this one before its blob landed; drop the orphan.
  const { rows: self } = await ctx.db.query<{ deleted_at: string | null }>('SELECT deleted_at FROM media WHERE id = $1', [id]);
  if (self[0]?.deleted_at) await ctx.storage.delete(blobPath);
  if (claims.label === 'wall' && replaced.length > 0) {
    // Placement, scale and floor line were measured on the photo that was just replaced.
    await ctx.db.query("UPDATE jobs SET checklist = checklist - 'placement' - 'wallScale' - 'floorY' WHERE id = $1", [jobId]);
  }
  return json({ id, url: `/api/jobs/${jobId}/media/${id}` }, 201);
}

export async function getMedia(ctx: CaptureContext, request: Request, jobId: string, mediaId: string): Promise<Response> {
  const owned = await ownedJob(ctx, request, jobId);
  if ('response' in owned) return owned.response;
  const { rows } = await ctx.db.query<{ blob_path: string; content_type: string }>(
    'SELECT blob_path, content_type FROM media WHERE id = $1 AND job_id = $2 AND deleted_at IS NULL',
    [mediaId, jobId],
  );
  const row = rows[0];
  const object = row ? await ctx.storage.get(row.blob_path) : null;
  if (!row || !object) return refuse(404, 'Not found.');
  return new Response(object.bytes, {
    headers: { 'Content-Type': row.content_type, 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' },
  });
}
