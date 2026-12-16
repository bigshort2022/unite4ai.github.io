import { createAdapters, type Adapters } from './adapters/index.ts';
import { isLive, loadEnv } from './env.ts';
import type { CaptureContext } from './capture/handlers.ts';

/** The sandbox keeps state in memory per server process. Live adapters arrive with the go-live plan. */
const SANDBOX_SECRET = 'sandbox-only-session-secret';

let ready: Promise<{ adapters: Adapters; ctx: CaptureContext }> | undefined;

export function getApp(): Promise<{ adapters: Adapters; ctx: CaptureContext }> {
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
        mediaSummary: adapters.mediaSummary,
        secret: env.SESSION_SECRET ?? SANDBOX_SECRET,
        live,
      },
    };
  })();
  return ready;
}
