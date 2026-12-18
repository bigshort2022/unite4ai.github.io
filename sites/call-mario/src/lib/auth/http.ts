import { FakeEmail } from '../adapters/messaging.ts';
import type { BriefContext } from '../brief/context.ts';
import { normalizeEmail, requestCode, sessionCookieHeader, verifyCode, type Role } from './otp.ts';

const NO_STORE = { 'Cache-Control': 'private, no-store' } as const;
const send = (body: unknown, status = 200, headers: Record<string, string> = {}) => Response.json(body, { status, headers: { ...NO_STORE, ...headers } });
const bodyOf = async (request: Request): Promise<Record<string, unknown>> => {
  const body = await request.json().catch(() => ({}));
  return body && typeof body === 'object' ? (body as Record<string, unknown>) : {};
};
const roleOf = (v: unknown): Role => (v === 'mario' ? 'mario' : 'customer');

export async function postRequestCode(ctx: BriefContext, request: Request): Promise<Response> {
  const body = await bodyOf(request);
  const result = await requestCode(ctx, { email: body.email, role: roleOf(body.role) });
  if (!result.ok) return send({ error: result.error }, result.status);
  return send({ sent: true });
}

export async function postVerifyCode(ctx: BriefContext, request: Request): Promise<Response> {
  const body = await bodyOf(request);
  const result = await verifyCode(ctx, { email: body.email, code: body.code, role: roleOf(body.role) });
  if (!result.ok) return send({ error: result.error }, result.status);
  return send({ ok: true }, 200, { 'Set-Cookie': result.cookie });
}

export async function postSignOut(ctx: BriefContext): Promise<Response> {
  return send({ ok: true }, 200, { 'Set-Cookie': sessionCookieHeader(ctx, '', 0) });
}

/** Sandbox only: the browser journey reads the code the fake email adapter "sent". Answers 404 whenever a real email adapter or live mode is in play. */
export async function getSandboxCode(ctx: BriefContext, request: Request): Promise<Response> {
  if (ctx.live || !(ctx.email instanceof FakeEmail)) return send({ error: 'Not found.' }, 404);
  const email = normalizeEmail(new URL(request.url).searchParams.get('email'));
  const last = [...ctx.email.sent].reverse().find((m) => m.to === email);
  const code = /\b(\d{6})\b/.exec(last?.body ?? '')?.[1];
  return code ? send({ code }) : send({ error: 'Not found.' }, 404);
}
