import { runAlerts } from '../alerts/run.ts';
import { bodyOf, marioEmailOf, ownedJob, postMarioAction, scheduleAllowed, send } from '../booking/http.ts';
import { runRetention, requestDeletion } from '../retention.ts';
import type { BriefContext } from './context.ts';
import { ensureSummary, inboxFor, loadBrief, marioMedia, saveCompletionPhoto, tickFlag, unticked } from './service.ts';

/** Mario's inbox and brief routes, and the schedules that send alerts and sweep retention. Framework-free, like booking/http.ts. */

const noStore = { 'Cache-Control': 'private, no-store' } as const;

export async function getInbox(ctx: BriefContext, request: Request): Promise<Response> {
  const who = marioEmailOf(ctx, request);
  if ('response' in who) return who.response;
  return send({ jobs: await inboxFor(ctx, who.email) });
}

export async function getBrief(ctx: BriefContext, request: Request, jobId: string): Promise<Response> {
  const who = marioEmailOf(ctx, request);
  if ('response' in who) return who.response;
  const brief = await loadBrief(ctx, who.email, jobId);
  return brief ? send(brief) : send({ error: 'Not found.' }, 404);
}

export async function postTick(ctx: BriefContext, request: Request, jobId: string): Promise<Response> {
  const who = marioEmailOf(ctx, request);
  if ('response' in who) return who.response;
  const body = await bodyOf(request);
  const result = await tickFlag(ctx, who.email, jobId, typeof body.flag === 'string' ? body.flag : '', body.ticked !== false);
  if (!result.ok) return send({ error: result.error }, result.status);
  return send({ flags: result.flags });
}

export async function postSummaryRetry(ctx: BriefContext, request: Request, jobId: string): Promise<Response> {
  const who = marioEmailOf(ctx, request);
  if ('response' in who) return who.response;
  if (!(await loadBrief(ctx, who.email, jobId))) return send({ error: 'Not found.' }, 404);
  return send({ status: await ensureSummary(ctx, jobId, { retry: true }) });
}

/** Accept needs every flag ticked. Everything else is the plain action route. */
export async function postMarioJobAction(ctx: BriefContext, request: Request, jobId: string, action: string): Promise<Response> {
  if (action === 'accept') {
    const who = marioEmailOf(ctx, request);
    if ('response' in who) return who.response;
    const missing = await unticked(ctx, who.email, jobId);
    if (missing && missing.length > 0) return send({ error: 'Tick every flagged item before you accept.', missing }, 409);
  }
  return postMarioAction(ctx, request, jobId, action);
}

export async function putCompletionPhoto(ctx: BriefContext, request: Request, jobId: string): Promise<Response> {
  const who = marioEmailOf(ctx, request);
  if ('response' in who) return who.response;
  const contentType = request.headers.get('content-type')?.split(';')[0]?.trim() ?? '';
  const result = await saveCompletionPhoto(ctx, who.email, jobId, { contentType, bytes: new Uint8Array(await request.arrayBuffer()) });
  if (!result.ok) return send({ error: result.error }, result.status);
  return send({ id: result.id }, 201);
}

/** The gallery's read route: ownership is checked next to the read, nothing is cached and a deleted file is a 404. */
export async function getMarioMedia(ctx: BriefContext, request: Request, jobId: string, mediaId: string): Promise<Response> {
  const who = marioEmailOf(ctx, request);
  if ('response' in who) return who.response;
  const found = await marioMedia(ctx, who.email, jobId, mediaId);
  if (!found) return send({ error: 'Not found.' }, 404);
  return new Response(found.bytes, { headers: { 'Content-Type': found.contentType, ...noStore, 'X-Content-Type-Options': 'nosniff' } });
}

export async function postDeletion(ctx: BriefContext, request: Request, jobId: string): Promise<Response> {
  const owned = await ownedJob(ctx, request, jobId);
  if ('response' in owned) return owned.response;
  const result = await requestDeletion(ctx, owned.job);
  if (!result.ok) return send({ error: result.error }, result.status);
  return send({ deleted: result.deleted });
}

export async function runScheduledBrief(ctx: BriefContext, request: Request, secret: string | undefined, name: 'alerts' | 'retention'): Promise<Response> {
  if (!scheduleAllowed(request, secret)) return new Response('Unauthorized', { status: 401, headers: { 'Cache-Control': 'no-store' } });
  return send(name === 'alerts' ? await runAlerts(ctx) : await runRetention(ctx));
}
