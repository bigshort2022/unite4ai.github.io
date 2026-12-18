import { createAdapters, type Adapters } from './adapters/index.ts';
import { isLive, loadEnv } from './env.ts';
import type { BookingContext } from './booking/context.ts';

/** The sandbox keeps state in memory per server process. Live adapters arrive with the go-live plan. */
const SANDBOX_SECRET = 'sandbox-only-session-secret';

let ready: Promise<{ adapters: Adapters; ctx: BookingContext }> | undefined;

export function getApp(): Promise<{ adapters: Adapters; ctx: BookingContext }> {
  ready ??= (async () => {
    const env = loadEnv(process.env);
    const adapters = await createAdapters(env);
    const live = isLive(env);
    if (live && !env.SESSION_SECRET) throw new Error('SESSION_SECRET is required in live mode.');
    return {
      adapters,
      ctx: {
        db: adapters.database,
        storage: adapters.storage,
        clock: adapters.clock,
        secret: env.SESSION_SECRET ?? SANDBOX_SECRET,
        live,
        payments: adapters.payments,
        // Sandbox default so the Mario pages work without configuration; live mode has no default.
        marioEmail: env.MARIO_ALLOWLIST_EMAIL ?? (live ? undefined : 'mario@example.test'),
        baseUrl: env.CALL_MARIO_BASE_URL ?? 'http://localhost:4321',
      },
    };
  })();
  return ready;
}
