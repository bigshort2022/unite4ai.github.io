import { basename, join } from 'node:path';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { EVAL_ACCELERATORS, EVAL_FORMATS, EVAL_RUNTIMES, evalResultSchema } from '@unite4ai/schema';
import type { ApiRequestOptions } from './api.ts';
import { publicBaseUrl } from './client.ts';
import type { Hardware } from './hardware.ts';
import { DEFAULT_MAX_SECONDS, DEFAULT_REQUEST_TIMEOUT_SECONDS, type EvalOptions } from './run.ts';
import { CLI, UsageError } from '../terminal.ts';

const REQUIRED = ['benchmark', 'model', 'served-model', 'submitter', 'runtime', 'runtime-version', 'format', 'quantization'];
const PRICE_FLAGS = ['price-snapshot', 'price-date', 'price-sha256'];
const API_FLAGS = ['api-approval', ...PRICE_FLAGS];
const SANDBOX_FLAGS = ['sandbox-docker', 'sandbox-endpoint', 'sandbox-image', 'sandbox-timeout'];
const CONTEXT_FLAGS = ['context-capacity', 'tokenizer', 'tokenizer-id', 'tokenizer-sha256'];
const OPTIONAL = ['notes', 'base-url', 'max-seconds', 'request-timeout', 'source-file', 'split', 'device', 'accelerator', 'memory-gb', ...API_FLAGS, ...SANDBOX_FLAGS, ...CONTEXT_FLAGS];
const FLAGS = new Set([...REQUIRED, ...OPTIONAL]);

export const EVAL_USAGE = `usage: bun run eval -- --benchmark <id> --model <model-card-id> --served-model <id of the model the server has loaded>
  --submitter <github-handle> --runtime <${EVAL_RUNTIMES.join('|')}> --runtime-version <version>
  --format <${EVAL_FORMATS.join('|')}> --quantization <text, e.g. 4bit or Q4_K_M or none>
  [--notes <one line about the setup, e.g. "thinking disabled">]
  [--base-url <url>] Default: $AGENT_MODEL_BASE_URL or http://127.0.0.1:18082/v1 (local runtime).
  [--source-file <path>] (the benchmark source only; an answers file still comes from the cache or the network)
  [--split <partition>] (required to compare runs in a review pack; e.g. test)
  [--max-seconds ${DEFAULT_MAX_SECONDS}] (per invocation: a resumed run gets a fresh limit)
      a 2048-token benchmark can take hours on a slow machine; the limit is checked between replies,
      so a run can overrun it by one reply timeout; re-running the same command resumes
  [--request-timeout ${DEFAULT_REQUEST_TIMEOUT_SECONDS}] (seconds allowed for one reply, at least 1; a slower reply fails its item)
  [--device <text>] [--accelerator <${EVAL_ACCELERATORS.join('|')}>] [--memory-gb <number>]
  Isolated code: --sandbox-docker <absolute path> --sandbox-endpoint <unix:///absolute/socket>
  --sandbox-image <name@sha256:digest> --sandbox-timeout <seconds, 1-120>
  All four are required; use an explicitly approved disposable Linux environment, not an ambient daemon.
  Long context: --context-capacity <usable input tokens> --tokenizer <absolute executable>
  --tokenizer-id <target tokenizer identifier> --tokenizer-sha256 <executable hash>
  The trusted executable reads chat messages as JSON on stdin and prints the complete rendered input token count.
  You attest it matches the target model and reserves output/template capacity; it gets 5 seconds and 1 MiB output.

  Paid API (repeat-run benchmarks only): --runtime api --base-url <exact HTTPS URL> --api-approval <local JSON>
  Use --format other --quantization undisclosed and report the client hardware.
  Reads U4AI_EVAL_API_KEY from the environment. Set a provider-side spending cap first.
  [--price-snapshot <local JSON> --price-date <YYYY-MM-DD> --price-sha256 <hex>] (all three or none)

Run only against an authorized server. Help does not load a model, call a server or write a result.
Examples:
  ${CLI} eval --help
  ls apps/web/src/content/benchmarks
See CONTRIBUTING.md for fully specified local and paid run examples.`;

const quote = (arg: string) => (/^[\w./:@=,+-]+$/.test(arg) ? arg : `'${arg.replace(/'/g, `'\\''`)}'`);

function oneOf(flag: string, value: string, allowed: readonly string[]): void {
  if (!allowed.includes(value)) throw new UsageError(`--${flag} must be one of: ${allowed.join(', ')}`);
}

function positive(flag: string, value: string): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) throw new UsageError(`--${flag} must be a positive number`);
  return parsed;
}

/** Below a second no reply could finish, and a value that rounds to no time at all would fail every item. */
function requestTimeoutSeconds(value: string): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 1) throw new UsageError('--request-timeout must be a number of seconds, at least 1');
  return parsed;
}

export function parseEvalArgs(
  argv: string[],
  context: { root: string; env: Record<string, string | undefined> },
): EvalOptions {
  const flags = new Map<string, string>();
  for (let i = 0; i < argv.length; i += 2) {
    const flag = argv[i];
    const name = flag.slice(2);
    if (!flag.startsWith('--') || !FLAGS.has(name)) throw new UsageError(`unknown flag ${flag}`);
    const value = argv[i + 1];
    if (value === undefined || value.startsWith('--')) throw new UsageError(`${flag} needs a value`);
    if (flags.has(name)) throw new UsageError(`duplicate flag ${flag}`);
    flags.set(name, value);
  }
  const missing = REQUIRED.filter((name) => !flags.has(name));
  if (missing.length > 0) throw new UsageError(`missing: ${missing.map((name) => `--${name}`).join(', ')}`);
  const get = (name: string) => flags.get(name) as string;

  oneOf('runtime', get('runtime'), EVAL_RUNTIMES);
  oneOf('format', get('format'), EVAL_FORMATS);
  // The same pattern the content gate applies to run.submitter.
  if (!evalResultSchema.shape.run.shape.submitter.safeParse(get('submitter')).success) {
    throw new UsageError('--submitter must be a lowercase GitHub handle');
  }
  if (flags.has('split') && !/^[a-z0-9][a-z0-9._-]{0,63}$/.test(get('split'))) {
    throw new UsageError('--split must be a lowercase partition identifier');
  }

  const hardware: Partial<Hardware> = {};
  if (flags.has('device')) hardware.device = get('device');
  if (flags.has('accelerator')) {
    oneOf('accelerator', get('accelerator'), EVAL_ACCELERATORS);
    hardware.accelerator = get('accelerator') as Hardware['accelerator'];
  }
  if (flags.has('memory-gb')) hardware.memory_gb = positive('memory-gb', get('memory-gb'));

  const paid = get('runtime') === 'api';
  const hasPrices = PRICE_FLAGS.some((flag) => flags.has(flag));
  if (paid) {
    if (!flags.get('api-approval')) throw new UsageError('--runtime api requires --api-approval');
    if (!flags.get('base-url')) throw new UsageError('--runtime api requires an explicit --base-url');
    if (hasPrices && PRICE_FLAGS.some((flag) => !flags.get(flag))) {
      throw new UsageError('--price-snapshot, --price-date and --price-sha256 are required together');
    }
  } else if (API_FLAGS.some((flag) => flags.has(flag))) {
    throw new UsageError('--api-approval and price snapshot flags require --runtime api');
  }
  const hasSandbox = SANDBOX_FLAGS.some((flag) => flags.has(flag));
  if (hasSandbox && SANDBOX_FLAGS.some((flag) => !flags.get(flag))) throw new UsageError('all four sandbox flags are required together');
  if (hasSandbox && (!get('sandbox-docker').startsWith('/') || !/^unix:\/\/\/.+/.test(get('sandbox-endpoint'))
      || !/^.+@sha256:[a-f0-9]{64}$/.test(get('sandbox-image')))) throw new UsageError('invalid explicit sandbox path, endpoint or image digest');
  const sandboxSeconds = hasSandbox ? Number(get('sandbox-timeout')) : 0;
  if (hasSandbox && (!Number.isSafeInteger(sandboxSeconds) || sandboxSeconds < 1 || sandboxSeconds > 120)) {
    throw new UsageError('--sandbox-timeout must be an integer from 1 to 120 seconds');
  }
  const hasContext = CONTEXT_FLAGS.some((flag) => flags.has(flag));
  if (hasContext && CONTEXT_FLAGS.some((flag) => !flags.get(flag))) throw new UsageError('all tokenizer and context capacity flags are required together');
  let contextOptions: EvalOptions['context'];
  if (hasContext) {
    const capacity = Number(get('context-capacity'));
    const executable = get('tokenizer');
    const pin = get('tokenizer-sha256');
    if (!Number.isSafeInteger(capacity) || capacity < 1 || !executable.startsWith('/') || !/^[a-f0-9]{64}$/.test(pin)) {
      throw new UsageError('invalid tokenizer executable, hash, or usable input capacity');
    }
    const verifyTokenizer = () => {
      let bytes: Buffer;
      try { bytes = readFileSync(executable); } catch { throw new UsageError('cannot read tokenizer executable'); }
      if (createHash('sha256').update(bytes).digest('hex') !== pin) throw new UsageError('tokenizer executable hash mismatch');
    };
    verifyTokenizer();
    contextOptions = {
      usableInputCapacity: capacity,
      tokenizerId: `${get('tokenizer-id')}@sha256:${pin}`,
      tokenize(messages) {
        verifyTokenizer();
        const result = spawnSync(executable, [], { input: JSON.stringify(messages), encoding: 'utf8', timeout: 5000, maxBuffer: 1024 * 1024, env: {} });
        const output = result.stdout?.trim();
        if (result.error || result.status !== 0 || !output || !/^(0|[1-9][0-9]*)$/.test(output)) throw new Error('tokenizer failed to return a token count');
        const count = Number(output);
        if (!Number.isSafeInteger(count)) throw new Error('tokenizer returned an invalid token count');
        return count;
      },
    };
  }
  const baseUrl = paid
    ? get('base-url')
    : (flags.get('base-url') ?? context.env.AGENT_MODEL_BASE_URL ?? 'http://127.0.0.1:18082/v1').replace(/\/$/, '');
  if (!(paid ? /^https:\/\// : /^https?:\/\//).test(baseUrl) || !URL.canParse(baseUrl)) {
    const message = paid ? 'API --base-url must be an exact HTTPS URL' : '--base-url must be a URL like http://127.0.0.1:18082/v1';
    if (flags.has('base-url')) throw new UsageError(message);
    throw new Error(`AGENT_MODEL_BASE_URL: ${message}`);
  }
  const maxSeconds = flags.has('max-seconds') ? positive('max-seconds', get('max-seconds')) : DEFAULT_MAX_SECONDS;
  const requestTimeoutMs = Math.round(
    (flags.has('request-timeout') ? requestTimeoutSeconds(get('request-timeout')) : DEFAULT_REQUEST_TIMEOUT_SECONDS) * 1000,
  );
  let apiRequest: ApiRequestOptions | undefined;
  if (paid) {
    const key = context.env.U4AI_EVAL_API_KEY;
    if (!key) throw new Error('--runtime api requires U4AI_EVAL_API_KEY from the environment');
    apiRequest = {
      approvalFile: get('api-approval'),
      key,
      ...(hasPrices
        ? { priceSnapshot: { file: get('price-snapshot'), date: get('price-date'), sha256: get('price-sha256') } }
        : {}),
    };
  }
  // The command is published with the result: it always says which server the run used, and
  // it gives away neither a private file path nor URL secrets.
  const published = argv.map((arg, index) => {
    const flag = index % 2 === 1 ? argv[index - 1] : null;
    if (flag === '--source-file') return basename(arg);
    if (flag === '--base-url') {
      const sanitized = publicBaseUrl(baseUrl);
      return paid && baseUrl.endsWith('/') ? `${sanitized}/` : sanitized;
    }
    if (flag === '--api-approval') return '<local-approval.json>';
    if (flag === '--price-snapshot') return '<local-price-snapshot.json>';
    if (flag === '--sandbox-docker' || flag === '--sandbox-endpoint') return '<local-sandbox>';
    if (flag === '--tokenizer') return '<local-tokenizer>';
    return arg;
  });
  if (!flags.has('base-url')) published.push('--base-url', publicBaseUrl(baseUrl));
  return {
    benchmark: get('benchmark'),
    ...(flags.has('split') ? { split: get('split') } : {}),
    model: get('model'),
    servedModel: get('served-model'),
    submitter: get('submitter'),
    runtime: get('runtime'),
    runtimeVersion: get('runtime-version'),
    format: get('format'),
    quantization: get('quantization'),
    baseUrl,
    ...(apiRequest === undefined ? {} : { apiRequest }),
    ...(hasSandbox ? { sandbox: { docker: get('sandbox-docker'), endpoint: get('sandbox-endpoint'), image: get('sandbox-image'), timeoutMs: sandboxSeconds * 1000 } } : {}),
    ...(contextOptions === undefined ? {} : { context: contextOptions }),
    contentRoot: join(context.root, 'apps/web/src/content'),
    workDir: join(context.root, '.agent/evals'),
    command: `bun run eval -- ${published.map(quote).join(' ')}`,
    maxSeconds,
    requestTimeoutMs,
    ...(flags.has('notes') ? { notes: get('notes') } : {}),
    ...(flags.has('source-file') ? { sourceFile: get('source-file') } : {}),
    hardware,
  };
}
