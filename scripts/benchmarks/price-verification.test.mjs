import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const scorer = fileURLToPath(new URL('./price-verification.mjs', import.meta.url));
const privateValue = 'do not echo this submitted value';

function rate(usd_mills, per, unit, rounding = 'proportional') {
  return { usd_mills, per, unit, rounding };
}

// Pinned independently of the scorer and its reference file.
const cases = [
  ['exa-lite', ['exa-search'], rate(4000, 1000, 'search_requests'), 10000],
  ['exa-contents', ['exa-contents'], rate(1000, 1000, 'content_views'), 2500],
  ['exa-enterprise', ['exa-enterprise'], null, null],
  ['tavily-extract', ['tavily-credit', 'tavily-extract'], rate(8, 5, 'successful_urls'), 24],
  ['tavily-advanced', ['tavily-credit', 'tavily-search'], rate(16, 1, 'search_requests'), 4400],
  ['tavily-missing', ['tavily-extract'], null, null],
  ['firecrawl-topup', ['firecrawl-topup'], rate(5000, 1000, 'additional_credits', 'ceil_groups'), 10000],
  ['firecrawl-monthly', ['firecrawl-hobby'], rate(19000, 1, 'months'), 57000],
];
const modelAnswers = cases.map(([id, sources, rate, amount_usd_mills]) => ({
  id, status: rate === null ? 'insufficient' : 'priced', sources, rate, amount_usd_mills,
}));
const codeAnswers = modelAnswers.map(({ amount_usd_mills, ...answer }) => answer);
const metrics = ['source_correct', 'rate_correct', 'answer_correct', 'exact_correct'];
const allCorrect = [true, true, true, true];
const allWrong = [false, false, false, false];

function invocation(t) {
  const cwd = mkdtempSync(join(tmpdir(), 'u4ai-price-verification-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const invoke = (...args) => {
    const result = spawnSync(process.execPath, [scorer, ...args], { cwd, encoding: 'utf8', timeout: 120_000 });
    assert.ifError(result.error);
    return result;
  };
  const scoreJson = (mode, text) => {
    writeFileSync(join(cwd, 'answers.json'), text);
    return invoke('score', mode, 'answers.json');
  };
  return { invoke, scoreJson, score: (mode, answers) => scoreJson(mode, JSON.stringify(answers)) };
}

function assertScore(result, expected, otherwise = allWrong) {
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stderr, '');
  assert.ok(!result.stdout.includes(privateValue));
  const results = cases.map(([id]) => ({
    id,
    ...Object.fromEntries(metrics.map((metric, index) => [metric, (expected[id] ?? otherwise)[index]])),
  }));
  assert.deepEqual(JSON.parse(result.stdout), {
    total: cases.length,
    ...Object.fromEntries(metrics.map(metric => [metric, results.filter(row => row[metric]).length])),
    results,
  });
}

function assertError(result, status, message) {
  assert.equal(result.status, status, result.stderr);
  assert.equal(result.stdout, '');
  assert.ok(!result.stderr.includes(privateValue));
  const error = JSON.parse(result.stderr);
  assert.deepEqual(Object.keys(error), ['error']);
  assert.match(error.error, message);
}

test('scores the complete pinned set in both modes regardless of row or citation order', t => {
  const { score } = invocation(t);
  assertScore(score('model', modelAnswers), {}, allCorrect);
  const reordered = codeAnswers.map(answer => ({ ...answer, sources: [...answer.sources].reverse() })).reverse();
  assertScore(score('code', reordered), {}, allCorrect);
});

test('model mode grades citations, rate, and amount independently and requires the exact row shape', t => {
  const { score } = invocation(t);
  assertScore(score('model', [
    { ...modelAnswers[0], sources: [privateValue], rate: rate(8, 2, 'search_requests') },
    { ...modelAnswers[1], amount_usd_mills: '2500' },
    { ...modelAnswers[2], status: 'unknown' },
    { ...modelAnswers[3], sources: ['tavily-credit', 'tavily-credit'] },
    { ...modelAnswers[4], note: privateValue },
    { ...modelAnswers[5], amount_usd_mills: 0 },
    { ...modelAnswers[6], sources: ['firecrawl-hobby'] },
    { ...modelAnswers[7], rate: { ...modelAnswers[7].rate, note: privateValue } },
  ]), {
    'exa-lite': [false, false, true, false],
    'exa-contents': [true, true, false, false],
    'exa-enterprise': [true, false, false, false],
    'tavily-extract': [false, true, true, false],
    'tavily-advanced': [true, true, true, false],
    'tavily-missing': [true, true, false, false],
    'firecrawl-topup': [false, true, true, false],
    'firecrawl-monthly': [true, false, true, false],
  });
});

test('code mode uses the submitted rate and whole billed groups, not the reference amount', t => {
  const { score } = invocation(t);
  assertScore(score('code', [
    { ...codeAnswers[0], sources: [privateValue], rate: rate(9007199254740988, 2251799813685247, 'search_requests') },
    { ...codeAnswers[3], rate: rate(9000000000000003, 5625000000000002, 'successful_urls') },
    { ...codeAnswers[6], rate: { ...codeAnswers[6].rate, rounding: 'proportional' } },
  ]), {
    'exa-lite': [false, false, true, false],
    'tavily-extract': [true, false, false, false],
    'firecrawl-topup': [true, false, false, false],
  });
});

test('missing, invalid, or overflowing code-mode calculations never imply insufficient', t => {
  const { score } = invocation(t);
  assertScore(score('code', [
    { ...codeAnswers[0], status: 'insufficient', rate: null },
    { ...codeAnswers[1], rate: rate(Number.MAX_SAFE_INTEGER, 1, 'content_views') },
    { ...codeAnswers[2], rate: rate(1, 1, 'search_requests') },
    { ...codeAnswers[3], rate: rate(8, 0, 'successful_urls') },
    { ...codeAnswers[4], rate: rate(16, 1, privateValue) },
    { ...codeAnswers[5], status: 'priced', rate: rate(8, 5, 'successful_urls') },
    { ...codeAnswers[6], rate: rate(5000.5, 1000, 'additional_credits', 'ceil_groups') },
    { ...codeAnswers[7], rate: rate(19000, 1, 'months', 'nearest') },
  ]), Object.fromEntries(cases.map(([id]) => [id, [true, false, false, false]])));
});

test('code mode never uses an explicitly submitted amount or counts it as an exact row', t => {
  const { score } = invocation(t);
  assertScore(score('code', [
    modelAnswers[0],
    { ...modelAnswers[1], rate: rate(1, 1, 'content_views') },
    { ...modelAnswers[6], rate: rate(1, 1, 'additional_credits', 'ceil_groups') },
  ]), {
    'exa-lite': [true, true, true, false],
    'exa-contents': [true, false, true, false],
    'firecrawl-topup': [true, false, false, false],
  });
});

test('rejects unsafe and non-integer numeric values before scoring them as exact integers', t => {
  const { scoreJson } = invocation(t);
  const answers = JSON.stringify(modelAnswers.slice(0, 3))
    .replace('"usd_mills":4000', '"usd_mills":4000.00000000000001')
    .replace('"amount_usd_mills":2500', '"amount_usd_mills":2500.00000000000001')
    .replace('"amount_usd_mills":null', '"amount_usd_mills":9007199254740993');
  assertScore(scoreJson('model', answers), {
    'exa-lite': [true, false, true, false],
    'exa-contents': [true, true, false, false],
    'exa-enterprise': [true, true, false, false],
  });
  const exact = JSON.stringify(modelAnswers[0]).replace('"usd_mills":4000', '"usd_mills":4.0e3');
  assertScore(scoreJson('model', `[${exact}]`), { 'exa-lite': allCorrect });
});

test('malformed inputs and duplicate or unknown case IDs fail with controlled JSON errors', t => {
  const { invoke, score, scoreJson } = invocation(t);
  assertError(invoke('score', 'answers.json'), 2, /^Usage:/);
  assertError(invoke('score', privateValue, 'answers.json'), 2, /^Usage:/);
  assertError(invoke('score', 'model', privateValue), 1, /Could not read answers file/);
  assertError(scoreJson('model', `not JSON ${privateValue}`), 1, /Invalid JSON in answers file/);
  assertError(score('model', { answers: modelAnswers }), 1, /JSON array/);
  assertError(score('model', [null]), 1, /string task ID/);
  assertError(score('code', [codeAnswers[0], codeAnswers[0]]), 1, /Duplicate task ID/);
  assertError(score('code', [{ id: privateValue }]), 1, /Unknown task ID/);
  assertScore(score('model', [{ id: 'exa-lite' }]), {});
});
