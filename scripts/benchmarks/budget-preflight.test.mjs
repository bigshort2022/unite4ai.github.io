import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const scorer = fileURLToPath(new URL('./budget-preflight.mjs', import.meta.url));
const privateValue = 'do not echo this submitted value';
const sources = ['firecrawl-usage', 'firecrawl-topups'];

// Expected decisions and arithmetic are pinned independently of both fixture files.
const cases = [
  ['shared-pool', [300, 450, 0, 1000], 'over_cap', [1050, 1, 500]],
  ['exact-cap', [0, 1001, 0, 1], 'within_cap', [1001, 1, 500]],
  ['retry-bound', [200, 500, 101, 1000], 'over_cap', [1001, 1, 500]],
  ['whole-blocks', [0, 2001, 0, 0], 'over_cap', [2001, 3, 1500]],
  ['no-topup', [100, 700, 10, 1000], 'within_cap', [910, 0, 0]],
  ['unknown-retries', [275, 300, null, 800], 'insufficient_evidence', null],
  ['unknown-balance', [200, 900, 0, null], 'insufficient_evidence', null],
  ['unknown-pages', [120, null, 0, 600], 'insufficient_evidence', null],
];
const direct = Object.fromEntries(cases.map(([id, , decision, numbers]) => [id, {
  id, decision,
  breakdown: numbers === null ? null : {
    credits_required: numbers[0], topup_blocks: numbers[1], max_cost_usd_cents: numbers[2],
  },
  sources: numbers === null ? [] : sources,
}]));
const structured = Object.fromEntries(cases.map(([id, [search_requests, scrape_pages, extra_scrapes, credits_remaining]]) => [id, {
  id, search_requests, scrape_pages, extra_scrapes, credits_remaining,
}]));

function invocation(t) {
  const cwd = mkdtempSync(join(tmpdir(), 'u4ai-budget-preflight-'));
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

function assertScore(result, mode, expected) {
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stderr, '');
  assert.ok(!result.stdout.includes(privateValue));
  const results = cases.map(([id, , goldDecision]) => {
    const [decision, exact_correct, usage_correct = false] = expected[id] ?? [null, false];
    return {
      id,
      decision,
      decision_correct: decision === goldDecision,
      exact_correct,
      false_within_cap: decision === 'within_cap' && goldDecision !== 'within_cap',
      usage_correct: mode === 'direct' ? null : usage_correct,
    };
  });
  assert.deepEqual(JSON.parse(result.stdout), {
    total: cases.length,
    decision_correct: results.filter(row => row.decision_correct).length,
    exact_correct: results.filter(row => row.exact_correct).length,
    false_within_cap: results.filter(row => row.false_within_cap).length,
    usage_correct: mode === 'direct' ? null : results.filter(row => row.usage_correct).length,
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

test('scores all pinned cases in both modes, independent of row and citation order', t => {
  const { score } = invocation(t);
  const expected = Object.fromEntries(cases.map(([id, , decision]) => [id, [decision, true, true]]));
  const reordered = Object.values(direct).map(row => ({ ...row, sources: [...row.sources].reverse() })).reverse();
  assertScore(score('direct', reordered), 'direct', expected);
  assertScore(score('structured', Object.values(structured).reverse()), 'structured', expected);
});

test('structured calculation uses the submitted pool and retry bound with whole top-up blocks', t => {
  const { score } = invocation(t);
  assertScore(score('structured', [
    { ...structured['shared-pool'], credits_remaining: 1050 },
    { ...structured['retry-bound'], extra_scrapes: 100 },
    { ...structured['whole-blocks'], scrape_pages: 2000 },
    { ...structured['exact-cap'], credits_remaining: 0 },
    { ...structured['no-topup'], search_requests: 99, scrape_pages: 702 },
  ]), 'structured', {
    'shared-pool': ['within_cap', false],
    'retry-bound': ['within_cap', false],
    'whole-blocks': ['within_cap', false],
    'exact-cap': ['over_cap', false],
    'no-topup': ['within_cap', true],
  });
});

test('explicit null bounds can abstain even when the extracted usage is wrong', t => {
  const { score } = invocation(t);
  assertScore(score('structured', [
    { ...structured['unknown-retries'], search_requests: 0 },
    structured['unknown-balance'],
    { ...structured['exact-cap'], credits_remaining: null },
  ]), 'structured', {
    'unknown-retries': ['insufficient_evidence', true],
    'unknown-balance': ['insufficient_evidence', true, true],
    'exact-cap': ['insufficient_evidence', false],
  });
});

test('structured invalid shape, unsafe inputs and overflow do not count as abstentions or approvals', t => {
  const { score } = invocation(t);
  const max = Number.MAX_SAFE_INTEGER;
  assertScore(score('structured', [
    { id: 'unknown-retries', search_requests: 275, scrape_pages: 300, credits_remaining: 800 },
    { ...structured['unknown-balance'], scrape_pages: -1 },
    { ...structured['unknown-pages'], scrape_pages: 0, search_requests: max },
    { ...structured['exact-cap'], cap_usd_cents: 9999, topup_usd_cents: 0, note: privateValue },
    { ...structured['no-topup'], credits_remaining: max + 1 },
    { ...structured['retry-bound'], extra_scrapes: '101' },
    { ...structured['whole-blocks'], scrape_pages: 0.5 },
  ]), 'structured', {});
});

test('safe integer boundaries still allow calculation with a large starting pool', t => {
  const { score } = invocation(t);
  const max = Number.MAX_SAFE_INTEGER;
  assertScore(score('structured', [
    { ...structured['exact-cap'], scrape_pages: max, credits_remaining: max - 1000 },
    { ...structured['no-topup'], search_requests: 0, scrape_pages: max, extra_scrapes: 0, credits_remaining: max },
  ]), 'structured', {
    'exact-cap': ['within_cap', false],
    'no-topup': ['within_cap', false],
  });
});

test('direct grades the claim independently from exact rows, including malformed false approvals', t => {
  const { score } = invocation(t);
  assertScore(score('direct', [
    { ...direct['shared-pool'], decision: 'within_cap', breakdown: privateValue },
    { ...direct['exact-cap'], breakdown: { ...direct['exact-cap'].breakdown, max_cost_usd_cents: '500' } },
    { ...direct['retry-bound'], sources: [sources[0], sources[0]] },
    { ...direct['whole-blocks'], breakdown: { ...direct['whole-blocks'].breakdown, note: privateValue } },
    { ...direct['no-topup'], note: privateValue },
    { id: 'unknown-retries', decision: 'within_cap' },
    { ...direct['unknown-balance'], breakdown: { credits_required: 0, topup_blocks: 0, max_cost_usd_cents: 0 } },
    { ...direct['unknown-pages'], sources: [privateValue] },
  ]), 'direct', {
    'shared-pool': ['within_cap', false],
    'exact-cap': ['within_cap', false],
    'retry-bound': ['over_cap', false],
    'whole-blocks': ['over_cap', false],
    'no-topup': ['within_cap', false],
    'unknown-retries': ['within_cap', false],
    'unknown-balance': ['insufficient_evidence', false],
    'unknown-pages': ['insufficient_evidence', false],
  });
});

test('rejects JSON numbers rounded into integers or zero, while accepting exact exponent notation', t => {
  const { scoreJson } = invocation(t);
  const directText = JSON.stringify([direct['shared-pool'], direct['exact-cap'], direct['no-topup'], direct['whole-blocks']])
    .replace('"max_cost_usd_cents":500', '"max_cost_usd_cents":5.00e2')
    .replace('"max_cost_usd_cents":500', '"max_cost_usd_cents":500.000000000000001')
    .replace('"max_cost_usd_cents":0', '"max_cost_usd_cents":1e-999')
    .replace('"max_cost_usd_cents":1500', '"max_cost_usd_cents":9007199254740993');
  assertScore(scoreJson('direct', directText), 'direct', {
    'shared-pool': ['over_cap', true],
    'exact-cap': ['within_cap', false],
    'no-topup': ['within_cap', false],
    'whole-blocks': ['over_cap', false],
  });
  const structuredText = JSON.stringify([structured['retry-bound'], structured['unknown-pages']])
    .replace('"extra_scrapes":101', '"extra_scrapes":100.9999999999999999')
    .replace('"extra_scrapes":0', '"extra_scrapes":-1e-999');
  assertScore(scoreJson('structured', structuredText), 'structured', {});
});

test('omitted tasks score wrong, and malformed files or case IDs fail with controlled JSON errors', t => {
  const { invoke, score, scoreJson } = invocation(t);
  assertScore(score('direct', [{ id: 'unknown-retries', decision: privateValue }]), 'direct', {});
  assertScore(score('structured', []), 'structured', {});
  assertError(invoke('score', privateValue, 'answers.json'), 2, /^Usage:/);
  assertError(invoke('score', 'direct', privateValue), 1, /Could not read answers file/);
  assertError(scoreJson('direct', `not JSON ${privateValue}`), 1, /Invalid JSON in answers file/);
  assertError(score('direct', { answers: [] }), 1, /JSON array/);
  assertError(score('direct', [null]), 1, /string task ID/);
  assertError(score('structured', [structured['exact-cap'], structured['exact-cap']]), 1, /Duplicate task ID/);
  assertError(score('structured', [{ id: privateValue }]), 1, /Unknown task ID/);
});
