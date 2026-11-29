import { buildMessages, judge as judgeMath } from './gsm8k.ts';
import type { Suite } from './suites.ts';

export const PROMPT_VERSION = 'reasoning-robustness-1';
export const MAX_TOKENS = 2048;
export const SOURCE_SHA256 = 'ef09d4799ed472af68186c4a4209c225ef0a6adde8eb1d5285745589b4354189';

export interface ReasoningItem {
  id: string;
  group: string;
  kind: 'original' | 'rewrite' | 'variant';
  eggs: number;
  breakfast: number;
  baking: number;
  price: number;
  question: string;
  expected: number;
}

/** Reject malformed cohorts and independently recompute every arithmetic answer. */
export function parseItems(source: string, count: number): ReasoningItem[] {
  if (!Number.isSafeInteger(count) || count <= 0 || count % 3 !== 0) throw new Error('count must contain complete groups of three');
  const lines = source.split('\n').filter((line) => line.trim());
  if (lines.length < count) throw new Error(`source has ${lines.length} items; needs ${count}`);
  const ids = new Set<string>();
  const groups = new Set<string>();
  const rows = lines.slice(0, count).map((line, i) => {
    const row: ReasoningItem = JSON.parse(line);
    if (!row || typeof row.id !== 'string' || !row.id || ids.has(row.id) || typeof row.group !== 'string' || !row.group
      || typeof row.question !== 'string' || !row.question.trim()
      || ![row.eggs, row.breakfast, row.baking, row.price, row.expected].every(Number.isSafeInteger)
      || row.eggs < row.breakfast + row.baking || row.breakfast < 0 || row.baking < 0 || row.price <= 0
      || row.expected !== (row.eggs - row.breakfast - row.baking) * row.price
      || row.kind !== (['original', 'rewrite', 'variant'] as const)[i % 3]) throw new Error(`invalid reasoning item ${i}`);
    ids.add(row.id);
    return row;
  });
  for (let i = 0; i < rows.length; i += 3) {
    const [original, rewrite, variant] = rows.slice(i, i + 3);
    if (groups.has(original.group) || original.group !== rewrite.group || original.group !== variant.group
      || original.eggs !== rewrite.eggs || original.breakfast !== rewrite.breakfast || original.baking !== rewrite.baking
      || original.price !== rewrite.price || original.breakfast !== variant.breakfast || original.baking !== variant.baking
      || original.price !== variant.price || original.eggs === variant.eggs
      || original.question === rewrite.question || original.question === variant.question) throw new Error(`invalid reasoning group ${original.group}`);
    groups.add(original.group);
  }
  return rows;
}

export interface PairOutcome { id: string; original: boolean; rewrite: boolean; variant: boolean; originalAnswer?: string | null; rewriteAnswer?: string | null }
/** Accuracy gap is perturbed minus original; agreement is measured on matched correctness. */
export function pairedMetrics(pairs: PairOutcome[]) {
  if (new Set(pairs.map((pair) => pair.id)).size !== pairs.length) throw new Error('duplicate paired item');
  const metric = (kind: 'rewrite' | 'variant') => ({
    count: pairs.length,
    consistency: pairs.length ? pairs.filter((p) => p.original === p[kind]).length / pairs.length : null,
    accuracyGap: pairs.length ? pairs.reduce((sum, p) => sum + Number(p[kind]) - Number(p.original), 0) / pairs.length : null,
  });
  const withAnswers = pairs.filter((p) => p.originalAnswer != null && p.rewriteAnswer != null);
  return { rewrite: metric('rewrite'), variant: metric('variant'), rewriteAnswerAgreement: {
    count: withAnswers.length,
    rate: withAnswers.length ? withAnswers.filter((p) => p.originalAnswer === p.rewriteAnswer).length / withAnswers.length : null,
  } };
}

export const reasoningRobustnessSuite: Suite & { sourceSha256: string } = {
  promptVersion: PROMPT_VERSION,
  maxTokens: MAX_TOKENS,
  needsEndSignal: true,
  localSource: '../../public/data/benchmarks/reasoning-robustness-v1.jsonl',
  sourceSha256: SOURCE_SHA256,
  items: (source, count) => parseItems(source, count).map((item, index) => ({
    index, messages: buildMessages(item.question), expected: String(item.expected),
    judge: (reply, end) => judgeMath(reply, item.expected, end),
  })),
};
