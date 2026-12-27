import { stripeSignatureHeader, verifyStripeSignature } from './stripe-signature.ts';

/** Stripe Connect: hold at booking, capture when Mario accepts, transfer on completion. Amounts are integer cents. */
export type PaymentState = 'held' | 'captured' | 'released' | 'refunded' | 'paid_out';

export type HoldResult =
  | { ok: true; paymentIntentId: string }
  | { ok: false; reason: 'card_declined' | 'authentication_failed' | 'authentication_required' };

/** What Stripe reports for a payment; the daily reconcile compares it with the app's own record. */
export interface PaymentReading {
  state: 'held' | 'captured' | 'released' | 'refunded';
  refundedCents: number;
}

/** Capability flags only: the app never reads or stores bank or identity details. */
export interface AccountFlags {
  detailsSubmitted: boolean;
  chargesEnabled: boolean;
  payoutsEnabled: boolean;
}

export interface StripeEvent {
  id: string;
  type: string;
  /** Set on events from a connected account. */
  account?: string;
  data: { object: Record<string, unknown> };
}

export interface PaymentsAdapter {
  /** Authorizes the card without charging it. A decline or failed 3-D Secure creates no hold. */
  hold(input: { jobId: string; amountCents: number; paymentMethod: string; idempotencyKey?: string }): Promise<HoldResult>;
  capture(paymentIntentId: string): Promise<void>;
  release(paymentIntentId: string): Promise<void>;
  /** Refunds a captured payment; no amount means all of it. */
  refund(paymentIntentId: string, amountCents?: number): Promise<void>;
  /** Pays the connected account. Only valid after capture. */
  transferToMario(paymentIntentId: string, connectedAccountId: string, amountCents: number): Promise<void>;
  retrievePayment(paymentIntentId: string): Promise<PaymentReading>;
  createConnectedAccount(input: { email: string }): Promise<{ accountId: string }>;
  /** A Stripe-hosted onboarding page: identity and bank details are typed there, never here. */
  createOnboardingLink(input: { accountId: string; returnUrl: string; refreshUrl: string }): Promise<{ url: string }>;
  retrieveAccount(accountId: string): Promise<AccountFlags>;
  /** Checks the signature over the raw body and returns the event, or throws. */
  verifyWebhook(rawBody: string, signatureHeader: string, nowSeconds?: number): StripeEvent;
}

/** Fake only: authorizes, then fails at capture, which is how a card that is good today and bad on accept day behaves. Stripe has no such test method for manual capture. */
export const FAKE_CAPTURE_FAILS = 'pm_fake_captureFails';

/** Stripe's documented test payment methods. */
export const TEST_CARDS = {
  success: 'pm_card_visa',
  declined: 'pm_card_chargeDeclined',
  threeDSecureFails: 'pm_card_authenticationRequiredChargeDeclined',
  threeDSecureRequired: 'pm_card_threeDSecure2Required',
} as const;

export const FAKE_WEBHOOK_SECRET = 'whsec_fake_for_tests';

export function signFakeWebhook(rawBody: string, timestampSeconds: number, secret: string = FAKE_WEBHOOK_SECRET): string {
  return stripeSignatureHeader(rawBody, secret, timestampSeconds);
}

type Failable = 'capture' | 'release' | 'refund' | 'transfer';

interface FakeIntent {
  jobId: string;
  amountCents: number;
  state: PaymentState;
  refundedCents: number;
  transferredTo?: string;
  failCapture?: boolean;
}

export class FakePayments implements PaymentsAdapter {
  readonly intents = new Map<string, FakeIntent>();
  readonly accounts = new Map<string, AccountFlags & { email: string }>();
  readonly #failures = new Map<Failable, number>();
  /** Stripe keeps the first answer for an idempotency key and refuses the key with different parameters; so does this. */
  readonly #keyed = new Map<string, { signature: string; result: HoldResult }>();
  #seq = 0;

  /** The next `count` calls of `method` throw, as a Stripe outage would. */
  failNext(method: Failable, count = 1): void {
    this.#failures.set(method, count);
  }

  #maybeFail(method: Failable): void {
    const left = this.#failures.get(method) ?? 0;
    if (left > 0) {
      this.#failures.set(method, left - 1);
      throw new Error(`Stripe unavailable (${method})`);
    }
  }

  async hold(input: { jobId: string; amountCents: number; paymentMethod: string; idempotencyKey?: string }): Promise<HoldResult> {
    if (input.idempotencyKey) {
      const signature = JSON.stringify([input.jobId, input.amountCents, input.paymentMethod]);
      const seen = this.#keyed.get(input.idempotencyKey);
      if (seen && seen.signature !== signature) throw new Error('Keys for idempotent requests can only be used with the same parameters they were first used with.');
      if (seen) return seen.result;
      const result = await this.hold({ ...input, idempotencyKey: undefined });
      this.#keyed.set(input.idempotencyKey, { signature, result });
      return result;
    }
    if (input.paymentMethod === TEST_CARDS.declined) return { ok: false, reason: 'card_declined' };
    if (input.paymentMethod === TEST_CARDS.threeDSecureFails) return { ok: false, reason: 'authentication_failed' };
    if (input.paymentMethod === TEST_CARDS.threeDSecureRequired) return { ok: false, reason: 'authentication_required' };
    const paymentIntentId = `pi_fake_${++this.#seq}`;
    this.intents.set(paymentIntentId, { jobId: input.jobId, amountCents: input.amountCents, state: 'held', refundedCents: 0, failCapture: input.paymentMethod === FAKE_CAPTURE_FAILS });
    return { ok: true, paymentIntentId };
  }

  async capture(id: string): Promise<void> {
    this.#maybeFail('capture');
    const intent = this.#expect(id, 'held');
    if (intent.failCapture) throw new Error('Card could not be charged (fake)');
    intent.state = 'captured';
  }

  async release(id: string): Promise<void> {
    this.#maybeFail('release');
    this.#expect(id, 'held').state = 'released';
  }

  async refund(id: string, amountCents?: number): Promise<void> {
    this.#maybeFail('refund');
    const intent = this.#expect(id, 'captured');
    const amount = amountCents ?? intent.amountCents;
    if (amount > intent.amountCents) throw new Error('Refund exceeds the captured amount');
    intent.refundedCents = amount;
    intent.state = 'refunded';
  }

  async transferToMario(id: string, connectedAccountId: string, amountCents: number): Promise<void> {
    this.#maybeFail('transfer');
    const intent = this.#expect(id, 'captured');
    if (amountCents > intent.amountCents) throw new Error('Transfer exceeds the captured amount');
    intent.state = 'paid_out';
    intent.transferredTo = connectedAccountId;
  }

  async retrievePayment(id: string): Promise<PaymentReading> {
    const intent = this.intents.get(id);
    if (!intent) throw new Error(`Unknown payment intent ${id}`);
    const state = intent.state === 'paid_out' ? 'captured' : intent.state;
    return { state, refundedCents: intent.refundedCents };
  }

  async createConnectedAccount(input: { email: string }): Promise<{ accountId: string }> {
    const accountId = `acct_fake_${++this.#seq}`;
    this.accounts.set(accountId, { email: input.email, detailsSubmitted: false, chargesEnabled: false, payoutsEnabled: false });
    return { accountId };
  }

  async createOnboardingLink(input: { accountId: string; returnUrl: string }): Promise<{ url: string }> {
    if (!this.accounts.has(input.accountId)) throw new Error(`Unknown account ${input.accountId}`);
    return { url: `${input.returnUrl}${input.returnUrl.includes('?') ? '&' : '?'}fake_onboarding=${input.accountId}` };
  }

  async retrieveAccount(accountId: string): Promise<AccountFlags> {
    const account = this.accounts.get(accountId);
    if (!account) throw new Error(`Unknown account ${accountId}`);
    const { detailsSubmitted, chargesEnabled, payoutsEnabled } = account;
    return { detailsSubmitted, chargesEnabled, payoutsEnabled };
  }

  /** Stands in for Mario finishing Stripe's hosted pages. */
  completeOnboarding(accountId: string, flags: Partial<AccountFlags> = { detailsSubmitted: true, chargesEnabled: true, payoutsEnabled: true }): void {
    const account = this.accounts.get(accountId);
    if (!account) throw new Error(`Unknown account ${accountId}`);
    Object.assign(account, flags);
  }

  verifyWebhook(rawBody: string, signatureHeader: string, nowSeconds: number = Math.floor(Date.now() / 1000)): StripeEvent {
    verifyStripeSignature(rawBody, signatureHeader, FAKE_WEBHOOK_SECRET, nowSeconds);
    return JSON.parse(rawBody);
  }

  #expect(id: string, state: PaymentState) {
    const intent = this.intents.get(id);
    if (!intent) throw new Error(`Unknown payment intent ${id}`);
    if (intent.state !== state) throw new Error(`Payment intent ${id} is ${intent.state}, expected ${state}`);
    return intent;
  }
}
