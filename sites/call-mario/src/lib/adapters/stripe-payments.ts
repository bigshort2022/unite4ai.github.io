import type { AccountFlags, HoldResult, PaymentReading, PaymentsAdapter, StripeEvent } from './payments.ts';
import { verifyStripeSignature } from './stripe-signature.ts';

/**
 * Stripe over its REST API with fetch, so there is no SDK dependency. Test mode only until go-live: a live key is refused
 * unless `live` is set, which only the production environment guard in env.ts allows.
 * Charges are made on the platform with manual capture; Mario is paid by a transfer to his connected account after the job.
 */

// Pinned so a Stripe default-version change cannot alter a response shape unnoticed; the quarterly check in docs/runbook.md revisits it.
export const STRIPE_API_VERSION = '2025-09-30.clover';

type Fetch = typeof fetch;
type Form = Record<string, string | number | boolean | undefined>;

export interface StripeOptions {
  secretKey: string;
  webhookSecret: string;
  /** Signing secret of the Connect endpoint, which delivers account.updated and payout.failed. */
  connectWebhookSecret?: string;
  live: boolean;
  fetch?: Fetch;
}

export class StripeError extends Error {
  readonly code: string | undefined;
  readonly declineCode: string | undefined;
  readonly status: number;
  constructor(status: number, body: { error?: { message?: string; code?: string; decline_code?: string } }) {
    super(body.error?.message ?? `Stripe returned ${status}`);
    this.name = 'StripeError';
    this.status = status;
    this.code = body.error?.code;
    this.declineCode = body.error?.decline_code;
  }
}

/** Stripe's form encoding: nested keys are written `a[b]`. */
export function encodeForm(form: Form): string {
  return Object.entries(form)
    .filter(([, v]) => v !== undefined)
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
    .join('&');
}

interface Intent {
  id: string;
  status: string;
  amount: number;
  amount_received?: number;
  amount_refunded?: number;
  latest_charge?: string | { id: string; amount_refunded?: number; refunded?: boolean } | null;
  metadata?: Record<string, string>;
}

export class StripePayments implements PaymentsAdapter {
  readonly #key: string;
  readonly #webhookSecrets: string[];
  readonly #fetch: Fetch;

  constructor(options: StripeOptions) {
    if (!options.live && !/^(sk|rk)_test_/.test(options.secretKey)) {
      throw new Error('Refusing a Stripe key that is not a test key outside live mode.');
    }
    this.#key = options.secretKey;
    this.#webhookSecrets = [options.webhookSecret, ...(options.connectWebhookSecret ? [options.connectWebhookSecret] : [])];
    this.#fetch = options.fetch ?? fetch;
  }

  async #call<T>(method: 'GET' | 'POST', path: string, form: Form = {}, idempotencyKey?: string): Promise<T> {
    const headers: Record<string, string> = { Authorization: `Bearer ${this.#key}`, 'Stripe-Version': STRIPE_API_VERSION };
    if (method === 'POST') headers['Content-Type'] = 'application/x-www-form-urlencoded';
    if (idempotencyKey) headers['Idempotency-Key'] = idempotencyKey;
    const query = method === 'GET' && Object.keys(form).length > 0 ? `?${encodeForm(form)}` : '';
    const res = await this.#fetch(`https://api.stripe.com${path}${query}`, { method, headers, body: method === 'POST' ? encodeForm(form) : undefined });
    const body = (await res.json()) as T & { error?: { message?: string; code?: string } };
    if (!res.ok) throw new StripeError(res.status, body);
    return body;
  }

  async hold(input: { jobId: string; amountCents: number; paymentMethod: string; idempotencyKey?: string }): Promise<HoldResult> {
    try {
      const intent = await this.#call<Intent>(
        'POST',
        '/v1/payment_intents',
        {
          amount: input.amountCents,
          currency: 'usd',
          payment_method: input.paymentMethod,
          capture_method: 'manual',
          confirm: true,
          'automatic_payment_methods[enabled]': true,
          'automatic_payment_methods[allow_redirects]': 'never',
          transfer_group: input.jobId,
          'metadata[job_id]': input.jobId,
        },
        input.idempotencyKey,
      );
      if (intent.status === 'requires_capture') return { ok: true, paymentIntentId: intent.id };
      // The sandbox page cannot run a 3-D Secure challenge, so a card that asks for one books nothing; the intent is cancelled so no authorization lingers.
      await this.#call('POST', `/v1/payment_intents/${intent.id}/cancel`).catch(() => undefined);
      return { ok: false, reason: intent.status === 'requires_action' ? 'authentication_required' : 'card_declined' };
    } catch (error) {
      if (error instanceof StripeError && error.status === 402) {
        return { ok: false, reason: error.code === 'authentication_required' ? 'authentication_failed' : 'card_declined' };
      }
      throw error;
    }
  }

  async capture(id: string): Promise<void> {
    await this.#call('POST', `/v1/payment_intents/${id}/capture`, {}, `capture:${id}`);
  }

  async release(id: string): Promise<void> {
    await this.#call('POST', `/v1/payment_intents/${id}/cancel`, {}, `release:${id}`);
  }

  async refund(id: string, amountCents?: number): Promise<void> {
    await this.#call('POST', '/v1/refunds', { payment_intent: id, amount: amountCents }, `refund:${id}:${amountCents ?? 'all'}`);
  }

  async transferToMario(id: string, connectedAccountId: string, amountCents: number): Promise<void> {
    const intent = await this.#call<Intent>('GET', `/v1/payment_intents/${id}`);
    const charge = typeof intent.latest_charge === 'string' ? intent.latest_charge : intent.latest_charge?.id;
    // Tying the transfer to the charge lets it run before the card funds settle.
    await this.#call(
      'POST',
      '/v1/transfers',
      {
        amount: amountCents,
        currency: 'usd',
        destination: connectedAccountId,
        source_transaction: charge,
        transfer_group: intent.metadata?.job_id,
        'metadata[job_id]': intent.metadata?.job_id,
      },
      `transfer:${id}`,
    );
  }

  async retrievePayment(id: string): Promise<PaymentReading> {
    const intent = await this.#call<Intent>('GET', `/v1/payment_intents/${id}`, { 'expand[]': 'latest_charge' });
    const charge = typeof intent.latest_charge === 'object' ? intent.latest_charge : null;
    const refundedCents = charge?.amount_refunded ?? 0;
    if (intent.status === 'canceled') return { state: 'released', refundedCents };
    if (intent.status === 'succeeded') return { state: refundedCents > 0 ? 'refunded' : 'captured', refundedCents };
    return { state: 'held', refundedCents };
  }

  async createConnectedAccount(input: { email: string }): Promise<{ accountId: string }> {
    const account = await this.#call<{ id: string }>(
      'POST',
      '/v1/accounts',
      { type: 'express', email: input.email, 'capabilities[transfers][requested]': true, 'settings[payouts][schedule][interval]': 'daily' },
      `account:${input.email}`,
    );
    return { accountId: account.id };
  }

  async createOnboardingLink(input: { accountId: string; returnUrl: string; refreshUrl: string }): Promise<{ url: string }> {
    const link = await this.#call<{ url: string }>('POST', '/v1/account_links', {
      account: input.accountId,
      type: 'account_onboarding',
      return_url: input.returnUrl,
      refresh_url: input.refreshUrl,
    });
    return { url: link.url };
  }

  async retrieveAccount(accountId: string): Promise<AccountFlags> {
    const a = await this.#call<{ details_submitted: boolean; charges_enabled: boolean; payouts_enabled: boolean }>('GET', `/v1/accounts/${accountId}`);
    return { detailsSubmitted: a.details_submitted, chargesEnabled: a.charges_enabled, payoutsEnabled: a.payouts_enabled };
  }

  verifyWebhook(rawBody: string, signatureHeader: string, nowSeconds: number = Math.floor(Date.now() / 1000)): StripeEvent {
    verifyStripeSignature(rawBody, signatureHeader, this.#webhookSecrets, nowSeconds);
    return JSON.parse(rawBody);
  }
}
