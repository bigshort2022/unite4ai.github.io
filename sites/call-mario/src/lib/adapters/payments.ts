import { createHmac, timingSafeEqual } from 'node:crypto';

/** Stripe Connect: hold at booking, capture when Mario accepts, transfer on completion. Amounts are integer cents. */
export type PaymentState = 'held' | 'captured' | 'released' | 'refunded' | 'paid_out';

export type HoldResult =
  | { ok: true; paymentIntentId: string }
  | { ok: false; reason: 'card_declined' | 'authentication_failed' };

export interface PaymentsAdapter {
  /** Authorizes the card without charging it. A decline or failed 3-D Secure creates no hold. */
  hold(input: { jobId: string; amountCents: number; paymentMethod: string }): Promise<HoldResult>;
  capture(paymentIntentId: string): Promise<void>;
  release(paymentIntentId: string): Promise<void>;
  refund(paymentIntentId: string, amountCents?: number): Promise<void>;
  /** Pays the connected account. Only valid after capture. */
  transferToMario(paymentIntentId: string, connectedAccountId: string, amountCents: number): Promise<void>;
  /** Checks the signature over the raw body and returns the event, or throws. */
  verifyWebhook(rawBody: string, signature: string): { id: string; type: string; data: unknown };
}

/** Stripe's documented test payment methods. */
export const TEST_CARDS = {
  success: 'pm_card_visa',
  declined: 'pm_card_chargeDeclined',
  threeDSecureFails: 'pm_card_authenticationRequiredChargeDeclined',
} as const;

export const FAKE_WEBHOOK_SECRET = 'whsec_fake_for_tests';

export function signFakeWebhook(rawBody: string, secret: string = FAKE_WEBHOOK_SECRET): string {
  return createHmac('sha256', secret).update(rawBody).digest('hex');
}

export class FakePayments implements PaymentsAdapter {
  readonly intents = new Map<string, { jobId: string; amountCents: number; state: PaymentState; transferredTo?: string }>();
  #seq = 0;

  async hold(input: { jobId: string; amountCents: number; paymentMethod: string }): Promise<HoldResult> {
    if (input.paymentMethod === TEST_CARDS.declined) return { ok: false, reason: 'card_declined' };
    if (input.paymentMethod === TEST_CARDS.threeDSecureFails) return { ok: false, reason: 'authentication_failed' };
    const paymentIntentId = `pi_fake_${++this.#seq}`;
    this.intents.set(paymentIntentId, { jobId: input.jobId, amountCents: input.amountCents, state: 'held' });
    return { ok: true, paymentIntentId };
  }

  async capture(id: string): Promise<void> {
    this.#expect(id, 'held').state = 'captured';
  }

  async release(id: string): Promise<void> {
    this.#expect(id, 'held').state = 'released';
  }

  async refund(id: string): Promise<void> {
    this.#expect(id, 'captured').state = 'refunded';
  }

  async transferToMario(id: string, connectedAccountId: string, amountCents: number): Promise<void> {
    const intent = this.#expect(id, 'captured');
    if (amountCents > intent.amountCents) throw new Error('Transfer exceeds the captured amount');
    intent.state = 'paid_out';
    intent.transferredTo = connectedAccountId;
  }

  verifyWebhook(rawBody: string, signature: string): { id: string; type: string; data: unknown } {
    const expected = Buffer.from(signFakeWebhook(rawBody));
    const given = Buffer.from(signature);
    if (expected.length !== given.length || !timingSafeEqual(expected, given)) throw new Error('Invalid webhook signature');
    return JSON.parse(rawBody);
  }

  #expect(id: string, state: PaymentState) {
    const intent = this.intents.get(id);
    if (!intent) throw new Error(`Unknown payment intent ${id}`);
    if (intent.state !== state) throw new Error(`Payment intent ${id} is ${intent.state}, expected ${state}`);
    return intent;
  }
}
