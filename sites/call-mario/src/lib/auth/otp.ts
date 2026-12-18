import { createHmac, randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import { SESSION_COOKIE } from '../capture/handlers.ts';
import { issueSessionCookie } from '../capture/tokens.ts';
import type { BriefContext } from '../brief/context.ts';
import { fail, type Result } from '../booking/context.ts';

/** Sign-in by emailed one-time code, for customers and for Mario (allowlisted email). Spec: docs/security.md, "Access". */

export const CODE_TTL_MINUTES = 10;
export const MAX_CODE_ATTEMPTS = 5;
export const MIN_SECONDS_BETWEEN_CODES = 60;
export const MAX_CODES_PER_HOUR = 5;

export type Role = 'customer' | 'mario';

const EMAIL = /^[^@\s]+@[^@\s]+$/;
export const normalizeEmail = (value: unknown): string => (typeof value === 'string' ? value.trim().toLowerCase() : '');

const hashCode = (secret: string, id: string, code: string) => createHmac('sha256', `login:${secret}`).update(`${id}:${code}`).digest();

/** Always answers the same for a Mario address that is not on the allowlist, so the form reveals nothing about who is. */
export async function requestCode(ctx: BriefContext, input: { email: unknown; role: Role }): Promise<Result<{ sent: true }>> {
  const email = normalizeEmail(input.email);
  if (!EMAIL.test(email)) return fail(400, 'Enter an email address.');
  if (input.role === 'mario' && (!ctx.marioEmail || email !== ctx.marioEmail.toLowerCase())) return { ok: true, sent: true };
  const now = ctx.clock.now();
  const recent = await ctx.db.query<{ created_at: string }>("SELECT created_at FROM login_codes WHERE email = $1 AND created_at > $2 ORDER BY created_at DESC", [email, new Date(now.getTime() - 3_600_000).toISOString()]);
  const last = recent.rows[0];
  if (recent.rows.length >= MAX_CODES_PER_HOUR || (last && now.getTime() - new Date(last.created_at).getTime() < MIN_SECONDS_BETWEEN_CODES * 1000)) {
    return fail(429, 'A code was just sent. Wait a minute and try again.');
  }
  const id = `lc_${randomUUID()}`;
  const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
  await ctx.db.query('INSERT INTO login_codes (id, email, role, code_hash, expires_at, created_at) VALUES ($1, $2, $3, $4, $5, $6)', [
    id,
    email,
    input.role,
    hashCode(ctx.secret, id, code).toString('hex'),
    new Date(now.getTime() + CODE_TTL_MINUTES * 60_000).toISOString(),
    now.toISOString(),
  ]);
  await ctx.email.send({ to: email, subject: 'Your Call Mario sign-in code', body: `Your sign-in code is ${code}. It works once, for ${CODE_TTL_MINUTES} minutes. If you did not ask for it, ignore this message.` });
  return { ok: true, sent: true };
}

/** A wrong, expired or used code all answer the same, and the newest code is the only one that can match. */
export async function verifyCode(ctx: BriefContext, input: { email: unknown; code: unknown; role: Role }): Promise<Result<{ email: string; cookie: string }>> {
  const email = normalizeEmail(input.email);
  const code = typeof input.code === 'string' ? input.code.trim() : '';
  const refused = fail(401, 'That code did not work. Ask for a new one.');
  if (!EMAIL.test(email) || !/^\d{6}$/.test(code)) return refused;
  if (input.role === 'mario' && (!ctx.marioEmail || email !== ctx.marioEmail.toLowerCase())) return refused;
  const now = ctx.clock.now().toISOString();
  const { rows } = await ctx.db.query<{ id: string; code_hash: string }>(
    'SELECT id, code_hash FROM login_codes WHERE email = $1 AND role = $2 AND used_at IS NULL AND expires_at > $3 AND attempts < $4 ORDER BY created_at DESC LIMIT 1',
    [email, input.role, now, MAX_CODE_ATTEMPTS],
  );
  const row = rows[0];
  if (!row) return refused;
  // Count the attempt before comparing, so concurrent guesses share the five.
  const counted = await ctx.db.query('UPDATE login_codes SET attempts = attempts + 1 WHERE id = $1 AND attempts < $2 RETURNING id', [row.id, MAX_CODE_ATTEMPTS]);
  if (counted.rows.length === 0) return refused;
  const expected = Buffer.from(row.code_hash, 'hex');
  const given = hashCode(ctx.secret, row.id, code);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return refused;
  const used = await ctx.db.query('UPDATE login_codes SET used_at = $2 WHERE id = $1 AND used_at IS NULL RETURNING id', [row.id, now]);
  if (used.rows.length === 0) return refused;
  return { ok: true, email, cookie: sessionCookieHeader(ctx, issueSessionCookie(ctx.secret, email)) };
}

export function sessionCookieHeader(ctx: Pick<BriefContext, 'live'>, value: string, maxAge = 86400): string {
  return `${SESSION_COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${ctx.live ? '; Secure' : ''}`;
}
