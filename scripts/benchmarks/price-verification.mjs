#!/usr/bin/env node
import { readFileSync } from 'node:fs';

const packetPath = new URL('../../apps/web/src/data/price-verification-v1.json', import.meta.url);
const referencePath = new URL('./price-verification-v1-reference.json', import.meta.url);
const rateKeys = ['usd_mills', 'per', 'unit', 'rounding'];
const units = new Set(['search_requests', 'content_views', 'successful_urls', 'additional_credits', 'months']);
const maxSafeMills = BigInt(Number.MAX_SAFE_INTEGER);

// A fractional JSON token can round to a safe integer during parsing. Inspect the
// original decimal point and exponent before allowing the parsed value to score.
function exactIntegers(_key, value, context) {
  if (typeof value !== 'number' || !Number.isSafeInteger(value)) return value;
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

function isNonnegativeInteger(value) {
  return Number.isSafeInteger(value) && value >= 0;
}

function hasExactKeys(value, keys) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    && Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
}

function hasValidRate({ status, rate }) {
  if (status === 'insufficient') return rate === null;
  return status === 'priced' && hasExactKeys(rate, rateKeys)
    && isNonnegativeInteger(rate.usd_mills) && Number.isSafeInteger(rate.per) && rate.per > 0
    && units.has(rate.unit) && (rate.rounding === 'proportional' || rate.rounding === 'ceil_groups');
}

function sameRate(actual, expected) {
  return actual === null || expected === null
    ? actual === expected
    : rateKeys.every(key => actual[key] === expected[key]);
}

function sameSources(actual, expected, known) {
  if (!Array.isArray(actual) || actual.length !== expected.length) return false;
  const citations = new Set();
  for (const id of actual) {
    if (!known.has(id) || citations.has(id)) return false;
    citations.add(id);
  }
  return expected.every(id => citations.has(id));
}

function calculateAmount(quantity, rate) {
  // Undefined is a failed calculation, not a submitted "insufficient" answer.
  if (!isNonnegativeInteger(quantity)) return undefined;
  const count = BigInt(quantity);
  const group = BigInt(rate.per);
  const mills = BigInt(rate.usd_mills);
  let amount;
  if (rate.rounding === 'ceil_groups') {
    amount = ((count + group - 1n) / group) * mills;
  } else {
    const numerator = count * mills;
    if (numerator % group !== 0n) return undefined;
    amount = numerator / group;
  }
  return amount <= maxSafeMills ? Number(amount) : undefined;
}

function score(packet, reference, mode, answers) {
  if (!Array.isArray(answers)) throw new Error('Answers must be a JSON array.');
  const submitted = new Map(packet.tasks.map(({ id }) => [id, null]));
  for (const answer of answers) {
    if (typeof answer?.id !== 'string') throw new Error('Each answer must have a string task ID.');
    if (!submitted.has(answer.id)) throw new Error('Unknown task ID.');
    if (submitted.get(answer.id) !== null) throw new Error('Duplicate task ID.');
    submitted.set(answer.id, answer);
  }

  const expectedById = new Map(reference.answers.map(answer => [answer.id, answer]));
  const knownSources = new Set(packet.sources.map(({ id }) => id));
  const answerKeys = ['id', 'status', 'sources', 'rate'];
  if (mode === 'model') answerKeys.push('amount_usd_mills');
  const totals = { total: packet.tasks.length, source_correct: 0, rate_correct: 0, answer_correct: 0, exact_correct: 0 };
  const results = packet.tasks.map(({ id, quantity }) => {
    const expected = expectedById.get(id);
    if (!expected) throw new Error('Pinned reference has no answer for a task.');
    const answer = submitted.get(id);
    const source_correct = answer !== null && sameSources(answer.sources, expected.sources, knownSources);
    const validRate = answer !== null && hasValidRate(answer);
    const rate_correct = validRate && answer.status === expected.status && sameRate(answer.rate, expected.rate);
    let amount;
    if (mode === 'model') {
      amount = answer?.amount_usd_mills;
    } else if (validRate) {
      amount = answer.status === 'insufficient' ? null : calculateAmount(quantity, answer.rate);
    }
    const answer_correct = (amount === null || isNonnegativeInteger(amount))
      && answer?.status === expected.status && amount === expected.amount_usd_mills;
    const exact_correct = source_correct && rate_correct && answer_correct && hasExactKeys(answer, answerKeys);
    if (source_correct) totals.source_correct++;
    if (rate_correct) totals.rate_correct++;
    if (answer_correct) totals.answer_correct++;
    if (exact_correct) totals.exact_correct++;
    return { id, source_correct, rate_correct, answer_correct, exact_correct };
  });
  return { ...totals, results };
}

function fail(error, exitCode) {
  console.error(JSON.stringify({ error }));
  process.exitCode = exitCode;
}

const [, , command, mode, answersPath] = process.argv;
if (process.argv.length !== 5 || command !== 'score' || (mode !== 'model' && mode !== 'code') || !answersPath) {
  fail('Usage: node scripts/benchmarks/price-verification.mjs score <model|code> answers.json', 2);
} else {
  try {
    const answers = readJson(answersPath, 'answers file');
    const packet = readJson(packetPath, 'public packet');
    const reference = readJson(referencePath, 'pinned reference');
    if (reference.id !== packet.id || reference.schema_version !== packet.schema_version) {
      throw new Error('Public packet and pinned reference do not match.');
    }
    console.log(JSON.stringify(score(packet, reference, mode, answers)));
  } catch (error) {
    fail(error.message, 1);
  }
}
