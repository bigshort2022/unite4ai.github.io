import { createHmac, timingSafeEqual } from 'node:crypto';

/** Stripe's `Stripe-Signature` scheme: `t=<unix seconds>,v1=<hex HMAC-SHA256 of "t.rawBody">`, checked in constant time and against replay. */

export const WEBHOOK_TOLERANCE_SECONDS = 300;

export function stripeSignatureHeader(rawBody: string, secret: string, timestampSeconds: number): string {
  const v1 = createHmac('sha256', secret).update(`${timestampSeconds}.${rawBody}`).digest('hex');
  return `t=${timestampSeconds},v1=${v1}`;
}

/** `secret` may be several: Stripe signs platform events and Connect events with different endpoint secrets. */
export function verifyStripeSignature(rawBody: string, header: string, secret: string | readonly string[], nowSeconds: number): void {
  const fields = header.split(',').map((part) => part.trim().split('=') as [string, string]);
  const timestamp = Number(fields.find(([k]) => k === 't')?.[1]);
  const candidates = fields.filter(([k]) => k === 'v1').map(([, v]) => v);
  if (!Number.isFinite(timestamp) || candidates.length === 0) throw new Error('Invalid webhook signature');
  if (Math.abs(nowSeconds - timestamp) > WEBHOOK_TOLERANCE_SECONDS) throw new Error('Webhook timestamp outside tolerance');
  const expected = [secret].flat().map((s) => Buffer.from(stripeSignatureHeader(rawBody, s, timestamp).split('v1=')[1]!));
  // Stripe sends one v1 per active signing secret during a rotation; any match against any known secret passes.
  const ok = candidates.some((c) => {
    const given = Buffer.from(c);
    return expected.some((e) => given.length === e.length && timingSafeEqual(given, e));
  });
  if (!ok) throw new Error('Invalid webhook signature');
}
