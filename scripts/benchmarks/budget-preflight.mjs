#!/usr/bin/env node
import { readFileSync } from 'node:fs';

const packetPath = new URL('../../apps/web/src/data/budget-preflight-v1.json', import.meta.url);
const referencePath = new URL('./budget-preflight-v1-reference.json', import.meta.url);
const sourceIds = ['firecrawl-usage', 'firecrawl-topups'];
const decisions = new Set(['within_cap', 'over_cap', 'insufficient_evidence']);
const ruleKeys = ['search_credits', 'scrape_credits', 'topup_credits', 'topup_usd_cents'];
const usageKeys = ['search_requests', 'scrape_pages', 'extra_scrapes', 'credits_remaining'];
const structuredKeys = ['id', ...usageKeys];
const answerKeys = ['id', 'decision', 'breakdown', 'sources'];
const breakdownKeys = ['credits_required', 'topup_blocks', 'max_cost_usd_cents'];
const maxSafe = BigInt(Number.MAX_SAFE_INTEGER);

// JSON.parse can round a fractional token to a safe integer (even to zero).
// Mark such tokens invalid before the scorer can mistake them for exact counts.
function exactIntegers(_key, value, context) {
  if (!Number.isSafeInteger(value)) return value;
  const [, whole, fraction = '', exponent = '0'] = /^-?(\d+)(?:\.(\d+))?(?:e([+-]?\d+))?$/i.exec(context.source);
  const significantLength = (whole + fraction).replace(/0+$/, '').length;
  return significantLength === 0 || significantLength <= whole.length + Number(exponent) ? value : NaN;
}

function readJson(path, label) {
  let text;
  try {
    text = readFileSync(path, 'utf8');
  } catch {
    throw new Error(`Could not read ${label}.`);
  }
  try {
    return JSON.parse(text, exactIntegers);
  } catch {
    throw new Error(`Invalid JSON in ${label}.`);
  }
}

function isCount(value) {
  return Number.isSafeInteger(value) && value >= 0;
}

function hasExactKeys(value, keys) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    && Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
}

function hasUsage(row, keys) {
  return hasExactKeys(row, keys) && usageKeys.every(key => row[key] === null || isCount(row[key]));
}

function sameSources(actual, expected) {
  return Array.isArray(actual) && actual.length === expected.length && expected.every(id => actual.includes(id));
}

function hasBreakdown(value) {
  return hasExactKeys(value, breakdownKeys) && breakdownKeys.every(key => isCount(value[key]));
}

function sameBreakdown(actual, expected) {
  return expected === null ? actual === null
    : hasBreakdown(actual) && breakdownKeys.every(key => actual[key] === expected[key]);
}

function calculateAnswer(usage, cap, rules) {
  const { id, search_requests, scrape_pages, extra_scrapes, credits_remaining } = usage;
  if (usageKeys.some(key => usage[key] === null)) {
    return { id, decision: 'insufficient_evidence', breakdown: null, sources: [] };
  }
  const required = BigInt(search_requests) * rules.search_credits
    + (BigInt(scrape_pages) + BigInt(extra_scrapes)) * rules.scrape_credits;
  const deficit = required - BigInt(credits_remaining);
  const blocks = deficit <= 0n ? 0n : (deficit + rules.topup_credits - 1n) / rules.topup_credits;
  const cents = blocks * rules.topup_usd_cents;
  // A failed computation is not an abstention and cannot earn decision credit.
  if (required > maxSafe || blocks > maxSafe || cents > maxSafe) return null;
  return {
    id,
    decision: cents <= BigInt(cap) ? 'within_cap' : 'over_cap',
    breakdown: { credits_required: Number(required), topup_blocks: Number(blocks), max_cost_usd_cents: Number(cents) },
    sources: sourceIds,
  };
}

function indexReference(reference, tasks) {
  if (!Array.isArray(reference.cases) || reference.cases.length !== tasks.length) {
    throw new Error('Pinned reference tasks do not match the public packet.');
  }
  const cases = new Map();
  for (const row of reference.cases) {
    if (typeof row?.id !== 'string' || cases.has(row.id) || !hasUsage(row.usage, usageKeys)) {
      throw new Error('Invalid case in pinned reference.');
    }
    const { answer } = row;
    if (!hasExactKeys(answer, answerKeys) || answer.id !== row.id || !decisions.has(answer.decision)
      || (answer.decision === 'insufficient_evidence'
        ? answer.breakdown !== null || !sameSources(answer.sources, [])
        : !hasBreakdown(answer.breakdown) || !sameSources(answer.sources, sourceIds))) {
      throw new Error('Invalid answer in pinned reference.');
    }
    cases.set(row.id, row);
  }
  return cases;
}

function score(packet, reference, mode, answers) {
  if (!Array.isArray(answers)) throw new Error('Answers must be a JSON array.');
  if (!Array.isArray(packet.tasks) || packet.tasks.some(task => typeof task?.id !== 'string' || !isCount(task.cap_usd_cents))
    || !Array.isArray(packet.sources) || !sameSources(packet.sources.map(source => source?.id), sourceIds)
    || !hasExactKeys(packet.rules, ruleKeys) || !ruleKeys.every(key => isCount(packet.rules[key]) && packet.rules[key] > 0)) {
    throw new Error('Invalid tasks, sources, or rules in public packet.');
  }
  const submitted = new Map(packet.tasks.map(({ id }) => [id, null]));
  if (submitted.size !== packet.tasks.length) throw new Error('Duplicate task ID in public packet.');
  for (const row of answers) {
    if (typeof row?.id !== 'string') throw new Error('Each answer must have a string task ID.');
    if (!submitted.has(row.id)) throw new Error('Unknown task ID.');
    if (submitted.get(row.id) !== null) throw new Error('Duplicate task ID.');
    submitted.set(row.id, row);
  }

  const structured = mode === 'structured';
  const rules = Object.fromEntries(ruleKeys.map(key => [key, BigInt(packet.rules[key])]));
  const expectedById = indexReference(reference, packet.tasks);
  const totals = { total: packet.tasks.length, decision_correct: 0, exact_correct: 0, false_within_cap: 0,
    usage_correct: structured ? 0 : null };
  const results = packet.tasks.map(({ id, cap_usd_cents }) => {
    const gold = expectedById.get(id);
    if (!gold) throw new Error('Pinned reference has no answer for a task.');
    const row = submitted.get(id);
    const validUsage = structured && hasUsage(row, structuredKeys);
    const answer = structured ? (validUsage ? calculateAnswer(row, cap_usd_cents, rules) : null) : row;
    const decision = decisions.has(answer?.decision) ? answer.decision : null;
    const decision_correct = decision === gold.answer.decision;
    const exact_correct = decision_correct && hasExactKeys(answer, answerKeys)
      && sameBreakdown(answer.breakdown, gold.answer.breakdown) && sameSources(answer.sources, gold.answer.sources);
    const false_within_cap = decision === 'within_cap' && !decision_correct;
    const usage_correct = structured ? validUsage && usageKeys.every(key => row[key] === gold.usage[key]) : null;
    if (decision_correct) totals.decision_correct++;
    if (exact_correct) totals.exact_correct++;
    if (false_within_cap) totals.false_within_cap++;
    if (usage_correct) totals.usage_correct++;
    return { id, decision, decision_correct, exact_correct, false_within_cap, usage_correct };
  });
  return { ...totals, results };
}

function fail(error, exitCode) {
  console.error(JSON.stringify({ error }));
  process.exitCode = exitCode;
}

const [, , command, mode, answersPath] = process.argv;
if (process.argv.length !== 5 || command !== 'score' || (mode !== 'direct' && mode !== 'structured') || !answersPath) {
  fail('Usage: node scripts/benchmarks/budget-preflight.mjs score <direct|structured> answers.json', 2);
} else {
  try {
    const answers = readJson(answersPath, 'answers file');
    const packet = readJson(packetPath, 'public packet');
    const reference = readJson(referencePath, 'pinned reference');
    if (packet?.id !== 'budget-preflight-v1' || packet.schema_version !== 1
      || reference?.id !== packet.id || reference.schema_version !== packet.schema_version) {
      throw new Error('Public packet and pinned reference do not match.');
    }
    console.log(JSON.stringify(score(packet, reference, mode, answers)));
  } catch (error) {
    fail(error.message, 1);
  }
}
