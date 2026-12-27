import { createHash } from 'node:crypto';
import { readFileSync, statSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const MODEL = 'jev-1.14.0';
const MAX_BYTES = 16 * 1024;
const IDS = ['log-triage', 'citation-support', 'pr-review'];
const ROOT = fileURLToPath(new URL('.', import.meta.url));
const HELP = `Three advisory-only Jev prototypes (Node 24).

node scripts/experiments/jev-prototypes/run.mjs <prototype> --list
node scripts/experiments/jev-prototypes/run.mjs <prototype> --case <id>
node scripts/experiments/jev-prototypes/run.mjs <prototype> --input <file.json>
Add BOTH --live --allow-network to call TypeSafe through the existing jev-axi CLI.

Prototypes: ${IDS.join(', ')}
Default is an offline preview, not simulated inference. No model runs in CI.
Review the preview before live use: selected text leaves the machine and incurs charges.
JEV_AXI_BIN optionally selects an already installed executable; nothing is installed.
Live calls are bounded to 60 seconds, without retries or caching. All results need human review.
Never pipe an acceptance gate through this launcher: its exit status is not the gate's status.
`;

function fail(code, message) {
  const error = new Error(message);
  error.code = code;
  throw error;
}
function object(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
function probability(value) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1;
}
function hash(value) {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}
function boundedJSON(path) {
  if (!statSync(path).isFile()) fail('INVALID_INPUT', 'Input must be a regular JSON file.');
  if (statSync(path).size > MAX_BYTES) fail('INPUT_TOO_LARGE', 'Input exceeds the 16 KiB limit; select a smaller explicit excerpt.');
  const text = readFileSync(path, 'utf8');
  if (Buffer.byteLength(text) > MAX_BYTES) fail('INPUT_TOO_LARGE', 'Input exceeds the 16 KiB limit.');
  return JSON.parse(text);
}
function options(args) {
  const [id, ...rest] = args;
  if (!IDS.includes(id)) fail('INVALID_ARGUMENT', `Choose a prototype: ${IDS.join(', ')}.`);
  const result = { id };
  const flags = new Map([
    ['--list', 'list'], ['--case', 'case'], ['--input', 'input'],
    ['--live', 'live'], ['--allow-network', 'allowNetwork'],
  ]);
  for (let i = 0; i < rest.length; i++) {
    const key = flags.get(rest[i]);
    if (!key || Object.hasOwn(result, key)) fail('INVALID_ARGUMENT', 'Unknown or repeated option. Use --help.');
    if (key === 'input' || key === 'case') {
      const value = rest[++i];
      if (!value || value.startsWith('--')) fail('INVALID_ARGUMENT', 'A case ID or input filename is required.');
      result[key] = value;
    } else result[key] = true;
  }
  if (result.live && !result.allowNetwork) fail('CONSENT_REQUIRED', 'Live inference requires --allow-network after reviewing the preview. Selected text leaves this machine.');
  if (result.allowNetwork && !result.live) fail('INVALID_ARGUMENT', '--allow-network is only valid together with --live.');
  if (result.list) {
    if (result.case || result.input || result.live) fail('INVALID_ARGUMENT', '--list cannot be combined with input or live options.');
  } else if (Boolean(result.case) === Boolean(result.input)) {
    fail('INVALID_ARGUMENT', 'Select exactly one --case or --input.');
  }
  return result;
}

// Validate raw API answers, not CLI action bands. A 200 or a parseable object is not a judgment.
export function parseProviderOutput(text, questions) {
  const envelope = JSON.parse(text);
  const response = envelope?.raw?.[0];
  if (!object(envelope) || envelope.error || !Array.isArray(envelope.raw) || envelope.raw.length !== 1
      || !object(response) || response.model !== MODEL || !object(response.answers)) {
    fail('INVALID_PROVIDER_RESPONSE', 'Expected one raw response from the pinned model.');
  }
  const ids = Object.keys(questions);
  if (Object.keys(response.answers).length !== ids.length) fail('INVALID_PROVIDER_RESPONSE', 'Incomplete or unexpected question answers.');
  const answers = {};
  for (const id of ids) {
    const answer = response.answers[id];
    const question = questions[id];
    if (!object(answer) || answer.type !== question.type) fail('INVALID_PROVIDER_RESPONSE', 'Missing or wrong-type answer.');
    if (question.type === 'noul') {
      if (!probability(answer.noul)) fail('INVALID_PROVIDER_RESPONSE', 'Invalid yes probability.');
      answers[id] = { type: 'noul', noul: answer.noul };
    } else if (question.type === 'choice') {
      const keys = Object.keys(question.criteria);
      if (!keys.includes(answer.choice) || !probability(answer.confidence) || !object(answer.probabilities)
          || keys.some((key) => !probability(answer.probabilities[key]))
          || Object.keys(answer.probabilities).length !== keys.length) {
        fail('INVALID_PROVIDER_RESPONSE', 'Invalid choice or incomplete probability distribution.');
      }
      const probabilities = keys.map((key) => answer.probabilities[key]);
      if (Math.abs(probabilities.reduce((sum, value) => sum + value, 0) - 1) > 0.001
          || answer.probabilities[answer.choice] + 1e-8 < Math.max(...probabilities)) {
        fail('INVALID_PROVIDER_RESPONSE', 'Choice distribution is not normalized or disagrees with its selected answer.');
      }
      answers[id] = { type: 'choice', choice: answer.choice, confidence: answer.confidence, probabilities: answer.probabilities };
    } else fail('INVALID_PROVIDER_RESPONSE', 'Unsupported prototype question type.');
  }
  if (!object(response.usage) || !['input_tokens', 'output_tokens'].every((key) =>
    response.usage[key] === null || (Number.isSafeInteger(response.usage[key]) && response.usage[key] >= 0))) {
    fail('INVALID_PROVIDER_RESPONSE', 'Invalid usage metadata.');
  }
  return {
    model: response.model, answers,
    usage: { input_tokens: response.usage.input_tokens, output_tokens: response.usage.output_tokens },
    providerMs: typeof response.ms === 'number' && Number.isFinite(response.ms) && response.ms >= 0 ? response.ms : null,
    cached: typeof response.cached === 'boolean' ? response.cached : null,
    rawCliResponse: envelope,
  };
}

function callProvider(request) {
  const dir = mkdtempSync(join(tmpdir(), 'u4ai-jev-request-'));
  try {
    const stateFile = join(dir, 'state.json');
    const questionsFile = join(dir, 'questions.json');
    writeFileSync(stateFile, JSON.stringify(request.state), { mode: 0o600 });
    writeFileSync(questionsFile, JSON.stringify(request.questions), { mode: 0o600 });
    const started = performance.now();
    const run = spawnSync(process.env.JEV_AXI_BIN || 'jev-axi', [
      'ask', '--questions', questionsFile, '--state', stateFile,
      '--model', MODEL, '--full', '--json', '--no-cache',
    ], { encoding: 'utf8', timeout: 60_000, maxBuffer: 1024 * 1024, killSignal: 'SIGKILL', stdio: ['ignore', 'pipe', 'pipe'] });
    const wallMs = Math.round(performance.now() - started);
    if (run.error || run.signal || run.status !== 0) {
      return {
        status: 'advisory_unavailable', modelEvaluated: run.error?.code === 'ENOENT' ? false : null,
        code: run.error?.code === 'ETIMEDOUT' ? 'PROVIDER_TIMEOUT' : 'PROVIDER_UNAVAILABLE',
        message: 'No usable provider result. Check the installed CLI and credentials separately; nothing was retried or installed.',
        providerExitCode: run.status, providerSignal: run.signal, wallMs,
      };
    }
    try {
      const { rawCliResponse, ...provider } = parseProviderOutput(run.stdout, request.questions);
      return {
        status: 'advisory_received', modelEvaluated: true, provider, wallMs, rawCliResponse,
        rawCliResponsePolicy: 'Audit evidence only. CLI action bands are uncalibrated and never authorize action.',
      };
    } catch {
      return {
        status: 'advisory_unavailable', modelEvaluated: null, code: 'INVALID_PROVIDER_RESPONSE', wallMs,
        message: 'The CLI returned an invalid/incomplete response; no advisory is available. The call may have incurred charges.',
      };
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

async function main(args) {
  if (args.length === 0 || (args.length === 1 && args[0] === '--help')) {
    console.log(HELP);
    return;
  }
  const opts = options(args);
  const prototype = await import(`./${opts.id}/prototype.mjs`);
  let sample;
  let input;
  if (opts.list || opts.case) {
    const cases = JSON.parse(readFileSync(join(ROOT, opts.id, 'cases.json'), 'utf8'));
    if (opts.list) {
      console.log(JSON.stringify({ prototype: opts.id, title: prototype.title, cases: cases.map(({ id, provenance }) => ({ id, provenance })) }, null, 2));
      return;
    }
    sample = cases.find((candidate) => candidate.id === opts.case);
    if (!sample) fail('UNKNOWN_CASE', 'Unknown case ID; use --list to see available examples.');
    input = sample.input;
  } else input = boundedJSON(resolve(opts.input));
  const prepared = prototype.prepare(input);
  const request = { model: MODEL, state: prepared.state, questions: prepared.questions };
  const requestBytes = Buffer.byteLength(JSON.stringify(request));
  if (requestBytes > MAX_BYTES) fail('REQUEST_TOO_LARGE', 'State plus questions exceed 16 KiB; select a smaller excerpt. No model call was made.');
  const output = {
    prototype: opts.id, title: prototype.title, researchQuestion: prototype.researchQuestion,
    mode: opts.live ? 'live' : 'preview', advisoryOnly: true, humanReviewRequired: true,
    modelEvaluated: false,
    ...(opts.id === 'log-triage' ? { originalExitCode: input.exitCode } : {}),
    ...(sample ? { demonstration: { id: sample.id, provenance: sample.provenance, expected: sample.expected } } : {}),
    baseline: prepared.baseline, request, requestBytes,
    stateSha256: hash(request.state), questionsSha256: hash(request.questions), requestSha256: hash(request),
  };
  if (opts.live) {
    const result = callProvider(request);
    Object.assign(output, result);
    if (result.status === 'advisory_unavailable') process.exitCode = 1;
  } else output.status = 'not_evaluated';
  console.log(JSON.stringify(output, null, 2));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch((error) => {
    console.log(JSON.stringify({
      status: 'invalid_input', code: error.code || 'INVALID_INPUT',
      message: error.message, modelEvaluated: false, advisoryOnly: true,
    }, null, 2));
    process.exitCode = 2;
  });
}
