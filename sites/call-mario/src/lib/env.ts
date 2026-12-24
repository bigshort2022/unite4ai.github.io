export const ENV_NAMES = [
  'VERCEL_ENV',
  'CALL_MARIO_LIVE',
  'DATABASE_URL',
  'BLOB_READ_WRITE_TOKEN',
  'STRIPE_SECRET_KEY',
  'STRIPE_WEBHOOK_SECRET',
  'STRIPE_CONNECT_WEBHOOK_SECRET',
  'RESEND_API_KEY',
  'TWILIO_ACCOUNT_SID',
  'TWILIO_AUTH_TOKEN',
  'TWILIO_FROM_NUMBER',
  'ANTHROPIC_API_KEY',
  'CRON_SECRET',
  'MARIO_ALLOWLIST_EMAIL',
  'SESSION_SECRET',
  'CALL_MARIO_BASE_URL',
  'ALERT_FROM_EMAIL',
  'MARIO_PHONE',
] as const;

export type EnvName = (typeof ENV_NAMES)[number];
export type Env = Record<EnvName, string | undefined>;

export type RawEnv = Record<string, string | undefined>;

export class SandboxGuardError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SandboxGuardError';
  }
}

/** Picks the known names; an empty string counts as unset so a blank .env line selects the fake. */
export function parseEnv(raw: RawEnv): Env {
  const env = {} as Env;
  for (const name of ENV_NAMES) {
    const value = raw[name]?.trim();
    env[name] = value ? value : undefined;
  }
  return env;
}

/** Live mode needs both signals, so a stray variable on a preview or a laptop cannot enable it. */
export function isLive(env: Env): boolean {
  return env.VERCEL_ENV === 'production' && env.CALL_MARIO_LIVE === '1';
}

// Twilio's magic test numbers all sit in +1 500 555 xxxx; any other sender means real texts.
const TWILIO_TEST_NUMBER = /^\+1500555\d{4}$/;

/** Names the live credentials found in env, never their values. */
export function liveCredentialNames(env: Env): EnvName[] {
  const found: EnvName[] = [];
  if (env.STRIPE_SECRET_KEY && /^(sk|rk)_live_/.test(env.STRIPE_SECRET_KEY)) found.push('STRIPE_SECRET_KEY');
  const hasTwilio = Boolean(env.TWILIO_ACCOUNT_SID || env.TWILIO_AUTH_TOKEN);
  if (hasTwilio && !TWILIO_TEST_NUMBER.test(env.TWILIO_FROM_NUMBER ?? '')) found.push('TWILIO_AUTH_TOKEN');
  return found;
}

/** Throws unless the environment is the sandbox or an explicitly enabled production. */
export function assertSandbox(env: Env): void {
  if (isLive(env)) return;
  const live = liveCredentialNames(env);
  if (live.length > 0) {
    throw new SandboxGuardError(
      `Refusing live credentials (${live.join(', ')}) outside production with CALL_MARIO_LIVE=1. Use test keys.`,
    );
  }
}

/** Parses and guards in one step; every entry point loads env through this. */
export function loadEnv(raw: RawEnv): Env {
  const env = parseEnv(raw);
  assertSandbox(env);
  return env;
}
