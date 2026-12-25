import type { ChatMessage, ReplyEnd } from './gsm8k.ts';
import { visibleReply } from './reply.ts';
import type { Suite } from './suites.ts';

export const PROMPT_VERSION = 'structured-instructions-1';
export const VALIDATOR_VERSION = 'structured-instructions-validator-1';
export const MAX_TOKENS = 512;
export const SOURCE_SHA256 = 'f6db86e17e2bc3e7d96a07388268dec571606e2b8a5036ccd17ae6de5d9a09da';
export interface StructuredItem {
  id: string;
  fact: string;
  expected: { name: string; count: number | null; status: 'known' | 'unknown' };
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function validAnswer(value: unknown): value is StructuredItem['expected'] {
  if (!isObject(value) || Object.keys(value).sort().join(',') !== 'count,name,status'
    || typeof value.name !== 'string' || !/^[a-z]+$/.test(value.name)
    || (value.status !== 'known' && value.status !== 'unknown')) return false;
  return value.status === 'unknown' ? value.count === null
    : typeof value.count === 'number' && Number.isSafeInteger(value.count) && value.count >= 0;
}

export function parseItems(source: string, count: number): StructuredItem[] {
  if (!Number.isSafeInteger(count) || count <= 0) throw new Error('count must be a positive integer');
  const lines = source.split('\n').filter((line) => line.trim());
  if (lines.length < count) throw new Error(`source has ${lines.length} items; needs ${count}`);
  const ids = new Set<string>();
  return lines.slice(0, count).map((line, i) => {
    const row: StructuredItem = JSON.parse(line);
    if (!row || typeof row.id !== 'string' || !row.id || ids.has(row.id)
      || typeof row.fact !== 'string' || !row.fact.trim() || !validAnswer(row.expected)) throw new Error(`invalid structured item ${i}`);
    ids.add(row.id);
    return row;
  });
}

export function buildMessages(item: StructuredItem): ChatMessage[] {
  return [{ role: 'user', content: `${item.fact}\n\nReturn only one JSON object with exactly these fields: name (lowercase string), count (nonnegative integer or null), and status ("known" or "unknown"). Copy the name. If the count is not stated, abstain from guessing: use null for count and "unknown" for status; otherwise use the stated count and "known". Do not include any other fields, markdown, or commentary.` }];
}

export type StructuredOutcome = 'correct' | 'incorrect-value' | 'schema-error' | 'invalid-json' | 'refusal' | 'truncated';
export function classify(reply: string, item: StructuredItem, end: ReplyEnd): { correct: boolean; extracted: string | null; outcome: StructuredOutcome } {
  if (end.finishReason === 'length' || (end.completionTokens !== null && end.completionTokens >= end.maxTokens)) {
    return { correct: false, extracted: null, outcome: 'truncated' };
  }
  const text = visibleReply(reply);
  if (/^(?:i (?:am unable|cannot|can't|won't|will not)|sorry[, ]|i apologize)/i.test(text)) {
    return { correct: false, extracted: null, outcome: 'refusal' };
  }
  let value: unknown;
  try { value = JSON.parse(text); } catch { return { correct: false, extracted: null, outcome: 'invalid-json' }; }
  if (!validAnswer(value)) return { correct: false, extracted: JSON.stringify(value), outcome: 'schema-error' };
  const correct = value.name === item.expected.name && value.count === item.expected.count && value.status === item.expected.status;
  return { correct, extracted: JSON.stringify(value), outcome: correct ? 'correct' : 'incorrect-value' };
}

export const structuredInstructionsSuite: Suite & { sourceSha256: string; validatorVersion: string } = {
  promptVersion: PROMPT_VERSION,
  maxTokens: MAX_TOKENS,
  needsEndSignal: true,
  localSource: '../../public/data/benchmarks/structured-instructions-v1.jsonl',
  sourceSha256: SOURCE_SHA256,
  validatorVersion: VALIDATOR_VERSION,
  items: (source, count) => parseItems(source, count).map((item, index) => ({
    index, messages: buildMessages(item), expected: JSON.stringify(item.expected),
    judge: (reply, end) => classify(reply, item, end),
  })),
};
