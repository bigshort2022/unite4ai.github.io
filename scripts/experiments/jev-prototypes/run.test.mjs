import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { parseProviderOutput, MODEL } from './run.mjs';

const launcher = fileURLToPath(new URL('./run.mjs', import.meta.url));
const logInput = { purpose: 'Check content', exitCode: 42, truncated: true, lines: ['child exited with status 42'] };
function withInput(value, fn) {
  const dir = mkdtempSync(join(tmpdir(), 'u4ai-jev-test-'));
  const file = join(dir, 'input.json');
  writeFileSync(file, typeof value === 'string' ? value : JSON.stringify(value));
  try { fn(file, dir); } finally { rmSync(dir, { recursive: true, force: true }); }
}
function launch(args, dir) {
  return spawnSync(process.execPath, [launcher, ...args], {
    encoding: 'utf8', timeout: 120_000,
    env: { ...process.env, JEV_AXI_BIN: join(dir, 'nonexistent-jev-axi') },
  });
}

test('preview works without a provider and preserves the original failed status', () => {
  withInput(logInput, (file, dir) => {
    const run = launch(['log-triage', '--input', file], dir);
    assert.equal(run.status, 0, run.stderr);
    const result = JSON.parse(run.stdout);
    assert.equal(result.mode, 'preview');
    assert.equal(result.modelEvaluated, false);
    assert.equal(result.advisoryOnly, true);
    assert.equal(result.originalExitCode, 42);
    assert.equal(result.request.model, MODEL);
    assert.ok(Object.keys(result.request.questions).length > 0);
    assert.equal('provider' in result, false);
  });
});

test('live mode without explicit network consent stops before calling any provider', () => {
  withInput(logInput, (file, dir) => {
    const run = launch(['log-triage', '--input', file, '--live'], dir);
    assert.equal(run.status, 2);
    assert.equal(JSON.parse(run.stdout).code, 'CONSENT_REQUIRED');
  });
});

test('missing provider is unavailable advice, not a baseline masquerading as inference', () => {
  withInput(logInput, (file, dir) => {
    const run = launch(['log-triage', '--input', file, '--live', '--allow-network'], dir);
    assert.equal(run.status, 1, run.stderr);
    const result = JSON.parse(run.stdout);
    assert.equal(result.status, 'advisory_unavailable');
    assert.equal(result.modelEvaluated, false);
    assert.equal(result.originalExitCode, 42);
    assert.equal(result.code, 'PROVIDER_UNAVAILABLE');
    assert.equal('provider' in result, false);
  });
});

test('oversized input is rejected instead of being silently truncated', () => {
  withInput({ ...logInput, purpose: 'x'.repeat(17_000) }, (file, dir) => {
    const run = launch(['log-triage', '--input', file], dir);
    assert.equal(run.status, 2);
    assert.equal(JSON.parse(run.stdout).code, 'INPUT_TOO_LARGE');
  });
});

test('conflicting sources and ambiguous repeated flags are rejected', () => {
  withInput(logInput, (file, dir) => {
    for (const args of [
      ['log-triage', '--input', file, '--case', 'anything'],
      ['log-triage', '--input', file, '--input', file],
      ['log-triage', '--input', file, '--allow-network'],
    ]) {
      const run = launch(args, dir);
      assert.equal(run.status, 2);
      assert.equal(JSON.parse(run.stdout).status, 'invalid_input');
    }
  });
});

test('bundled expectations and provenance never enter the model request', () => {
  const dir = mkdtempSync(join(tmpdir(), 'u4ai-jev-cases-'));
  try {
    for (const prototype of ['log-triage', 'citation-support', 'pr-review']) {
      const listed = launch([prototype, '--list'], dir);
      assert.equal(listed.status, 0, listed.stderr);
      for (const sample of JSON.parse(listed.stdout).cases) {
        const run = launch([prototype, '--case', sample.id], dir);
        assert.equal(run.status, 0, run.stderr);
        const result = JSON.parse(run.stdout);
        assert.equal(result.modelEvaluated, false);
        assert.equal(result.advisoryOnly, true);
        assert.equal(Object.hasOwn(result.request.state, 'expected'), false);
        assert.equal(Object.hasOwn(result.request.state, 'provenance'), false);
        assert.deepEqual(Object.keys(result.request).sort(), ['model', 'questions', 'state']);
      }
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

const questions = {
  visible: { type: 'noul', instructions: 'Is a cause visible?' },
  category: { type: 'choice', instructions: 'Which category?', criteria: { code: 'Source error', unknown: 'Unknown' } },
};
function envelope() {
  return { raw: [{ model: MODEL, answers: {
    visible: { type: 'noul', noul: 0.8 },
    category: { type: 'choice', choice: 'code', confidence: 0.7, probabilities: { code: 0.9, unknown: 0.1 } },
  }, usage: { input_tokens: 100, output_tokens: 20 }, ms: 10, cached: false }] };
}

test('provider response validation rejects missing, malformed and invented answers', () => {
  for (const value of ['', 'not json', '{}', '{"error":"unavailable"}']) {
    assert.throws(() => parseProviderOutput(value, questions));
  }
  const missing = envelope();
  delete missing.raw[0].answers.visible;
  assert.throws(() => parseProviderOutput(JSON.stringify(missing), questions));
  const invalidProbability = envelope();
  invalidProbability.raw[0].answers.visible.noul = 2;
  assert.throws(() => parseProviderOutput(JSON.stringify(invalidProbability), questions));
  const outsideCandidates = envelope();
  outsideCandidates.raw[0].answers.category.choice = 'run-shell-command';
  assert.throws(() => parseProviderOutput(JSON.stringify(outsideCandidates), questions));
  const changedModel = envelope();
  changedModel.raw[0].model = 'jev-latest';
  assert.throws(() => parseProviderOutput(JSON.stringify(changedModel), questions));
  const invalidDistribution = envelope();
  invalidDistribution.raw[0].answers.category.probabilities = { code: 0.2, unknown: 0.2 };
  assert.throws(() => parseProviderOutput(JSON.stringify(invalidDistribution), questions));
  const inconsistentWinner = envelope();
  inconsistentWinner.raw[0].answers.category.choice = 'unknown';
  assert.throws(() => parseProviderOutput(JSON.stringify(inconsistentWinner), questions));
});

test('validated raw answers retain usage but never promote CLI action bands', () => {
  const raw = envelope();
  raw.answers = [{ id: 'category', band: 'act' }];
  raw.raw[0].usage.input_tokens = null;
  const result = parseProviderOutput(JSON.stringify(raw), questions);
  assert.equal(result.model, MODEL);
  assert.equal(result.usage.input_tokens, null);
  assert.equal(result.answers.category.choice, 'code');
  assert.equal('band' in result, false);
  assert.equal('band' in result.answers.category, false);
  assert.deepEqual(result.rawCliResponse, raw);
});
