import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { TOKEN_TTL_MS } from './media-rules.ts';

/** Signed, short-lived tokens. A token binds one job, one declared type and a size cap. */

export interface UploadClaims {
  jobId: string;
  contentType: string;
  maxBytes: number;
  exp: number;
  nonce: string;
}

export type TokenResult = { ok: true; claims: UploadClaims } | { ok: false; reason: 'malformed' | 'bad-signature' | 'expired' };

const b64 = (b: Buffer | string) => Buffer.from(b).toString('base64url');
// A label per use keeps a session cookie from ever verifying as an upload token.
const sign = (secret: string, label: string, body: string) => createHmac('sha256', `${label}:${secret}`).update(body).digest();

export function issueUploadToken(secret: string, now: Date, claims: Omit<UploadClaims, 'exp' | 'nonce'>): string {
  const full: UploadClaims = { ...claims, exp: now.getTime() + TOKEN_TTL_MS, nonce: randomBytes(8).toString('hex') };
  const body = b64(JSON.stringify(full));
  return `${body}.${b64(sign(secret, 'upload', body))}`;
}

export function verifyUploadToken(secret: string, now: Date, token: string): TokenResult {
  const [body, sig, extra] = token.split('.');
  if (!body || !sig || extra !== undefined) return { ok: false, reason: 'malformed' };
  const expected = sign(secret, 'upload', body);
  const given = Buffer.from(sig, 'base64url');
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return { ok: false, reason: 'bad-signature' };
  let claims: UploadClaims;
  try {
    claims = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as UploadClaims;
  } catch {
    return { ok: false, reason: 'malformed' };
  }
  if (now.getTime() >= claims.exp) return { ok: false, reason: 'expired' };
  return { ok: true, claims };
}

export function issueSessionCookie(secret: string, email: string): string {
  const body = b64(email);
  return `${body}.${b64(sign(secret, 'session', body))}`;
}

/** Returns the signed-in customer's email, or null. */
export function readSessionCookie(secret: string, value: string | undefined): string | null {
  if (!value) return null;
  const [body, sig, extra] = value.split('.');
  if (!body || !sig || extra !== undefined) return null;
  const expected = sign(secret, 'session', body);
  const given = Buffer.from(sig, 'base64url');
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  return Buffer.from(body, 'base64url').toString('utf8');
}
