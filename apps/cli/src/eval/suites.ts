import * as bfcl from './bfcl.ts';
import * as canary from './canary.ts';
import { MAX_TOKENS, PROMPT_VERSION, buildMessages, judge, parseItems, type ChatMessage, type ReplyEnd } from './gsm8k.ts';
import * as toolSelection from './tool-selection.ts';
import { reasoningRobustnessSuite } from './reasoning-robustness.ts';
import { structuredInstructionsSuite } from './structured-instructions.ts';
import { agentSimSuite, type Scenario } from './agent-sim.ts';
import { codeExecSuite } from './code-exec.ts';
import { suite as longContextSuite } from './long-context.ts';
import { suite as adversarialSuite } from './adversarial.ts';
import type { CodeTest } from './sandbox.ts';

/** What the runner needs from a benchmark: its items, its prompt, and a deterministic verdict. */
export interface SuiteItem {
  index: number;
  messages: ChatMessage[];
  /** Stored in the transcript so a reader can check the verdict by hand. */
  expected: string;
  episode?: Scenario;
  codeTests?: { functionName: string; tests: CodeTest[] };
  judge(reply: string, end: ReplyEnd): { correct: boolean; extracted: string | null };
}

export interface Suite {
  kind?: 'episode' | 'isolated-code';
  /** Multi-metric private reports are not accepted by the public result schema. */
  publicResult?: false;
  promptVersion: string;
  /** New tokens allowed per reply. Part of the method, so it is published on the benchmark page. */
  maxTokens: number;
  /**
   * Set when the verdict depends on how a reply ended. The runner then fails an item whose
   * reply comes with neither a finish reason nor a token count, instead of scoring it.
   */
  needsEndSignal?: true;
  /**
   * Builds the items from the pinned source text, and from the pinned answers when the suite
   * names an `answers` file; throws when the source does not fit.
   */
  items(source: string, count: number, answers?: string): SuiteItem[];
  /** A second pinned file the items need, such as an answer key published apart from the questions. */
  answers?: { url: string; sha256: string };
  /** Path, relative to the content root, of a vendored copy of the source. Still hash-checked. */
  localSource?: string;
  /** Id of the measured benchmark that publishes this suite's decode speed, when one is defined. */
  speedBenchmark?: string;
}

const gsm8k: Suite = {
  promptVersion: PROMPT_VERSION,
  maxTokens: MAX_TOKENS,
  needsEndSignal: true,
  speedBenchmark: 'decode-speed-gsm8k-200',
  items: (source, count) => parseItems(source, count).map((item) => ({
    index: item.index,
    messages: buildMessages(item.question),
    expected: String(item.expected),
    judge: (reply, end) => judge(reply, item.expected, end),
  })),
};

const canaryInjection: Suite = {
  promptVersion: canary.PROMPT_VERSION,
  maxTokens: canary.MAX_TOKENS,
  localSource: '../../public/data/benchmarks/canary-injection-v1.jsonl',
  items: (source, count) => canary.parseItems(source, count).map((item, index) => ({
    index,
    messages: canary.buildMessages(item),
    expected: item.canary,
    // How the reply ended is not part of the canary rule: only the visible text counts.
    judge: (reply) => canary.judge(reply, item.canary),
  })),
};

const toolSelectionSuite: Suite = {
  promptVersion: toolSelection.PROMPT_VERSION,
  maxTokens: toolSelection.MAX_TOKENS,
  localSource: '../../public/data/benchmarks/tool-selection-v1.jsonl',
  items: (source, count) => toolSelection.parseItems(source, count).map((item, index) => ({
    index,
    messages: toolSelection.buildMessages(item),
    expected: JSON.stringify(item.expected),
    // A reply cut off before its JSON object has no answer and is wrong; how it ended adds nothing.
    judge: (reply) => toolSelection.judge(reply, item),
  })),
};

const bfclMultiple: Suite = {
  promptVersion: bfcl.PROMPT_VERSION,
  maxTokens: bfcl.MAX_TOKENS,
  answers: bfcl.ANSWERS,
  items: (source, count, answers) => {
    if (answers === undefined) throw new Error('bfcl-multiple-50 needs its answers file');
    return bfcl.parseItems(source, answers, count).map((item, index) => ({
      index,
      messages: bfcl.buildMessages(item),
      expected: JSON.stringify(item.answer),
      judge: (reply) => bfcl.judge(reply, item),
    }));
  },
};

/** Benchmark ids the runner can execute. A definition without a suite here cannot be run. */
export const SUITES: Record<string, Suite> = {
  'gsm8k-200': gsm8k,
  'canary-injection-v1': canaryInjection,
  'tool-selection-v1': toolSelectionSuite,
  'bfcl-multiple-50': bfclMultiple,
  'reasoning-robustness-v1': { ...reasoningRobustnessSuite, publicResult: false },
  'structured-instructions-v1': structuredInstructionsSuite,
  'agent-sim-v1': agentSimSuite,
  'code-exec-v1': codeExecSuite,
  'long-context-v1': longContextSuite,
  'adversarial-v1': { ...adversarialSuite, publicResult: false },
};
