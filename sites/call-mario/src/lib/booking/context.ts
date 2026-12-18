import type { PaymentsAdapter } from '../adapters/payments.ts';
import type { CaptureContext } from '../capture/handlers.ts';

export interface BookingContext extends CaptureContext {
  payments: PaymentsAdapter;
  /** The one email allowed to act as Mario. Unset means no Mario routes answer. */
  marioEmail: string | undefined;
  /** Absolute origin used in Stripe's return and refresh URLs. */
  baseUrl: string;
}

export type Failure = { ok: false; status: number; error: string; [extra: string]: unknown };
export type Result<T extends object = {}> = ({ ok: true } & T) | Failure;

export const fail = (status: number, error: string, extra: Record<string, unknown> = {}): Failure => ({ ok: false, status, error, ...extra });
