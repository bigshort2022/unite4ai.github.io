import { createHash } from 'node:crypto';
import { validateSplitManifest } from './lineage.ts';
import type { ReviewPack } from './validation.ts';

type Choice = 'A' | 'B' | 'tie' | 'neither' | 'skip' | null;
export type ReviewExportData = {
  pack: ReviewPack;
  reviewer: string;
  seed: number;
  /** `afterReveal`: voted on, changed or cleared after the reviewer saw the model identities. */
  items: Array<{ id: string; swap: boolean; choice: Choice; afterReveal: boolean }>;
};
export type ExportRequest = { kind: 'aggregate' | 'training'; consent: boolean; rights: string };
const hash = (text: string) => createHash('sha256').update(text).digest('hex');
const digest = /^[a-f0-9]{64}$/;
const contentId = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const publicLine = (value: unknown, max: number) => typeof value === 'string' && value.length > 0 && value.length <= max && /^[^\p{Cc}\p{Cf}\p{Zl}\p{Zp}]+$/u.test(value);
const counts = () => ({ wins: 0, losses: 0, ties: 0, neither: 0, skips: 0 });

type Counts = { wins: number; losses: number; ties: number; neither: number; skips: number };
function count(choice: Choice, swap: boolean): Counts {
  const result = counts();
  if (choice === 'A' || choice === 'B') {
    const first = (choice === 'A') !== swap;
    result[first ? 'wins' : 'losses']++;
  } else if (choice === 'tie') result.ties++;
  else if (choice === 'neither') result.neither++;
  else if (choice === 'skip') result.skips++;
  return result;
}

/** Export is always a caller-initiated download. It does not write to Git or publish. */
export function exportReview(data: ReviewExportData, request: ExportRequest, lineage?: { bytes: Uint8Array; expectedSha256: string }) {
  if (!request || request.consent !== true) throw new Error('Explicit export consent is required');
  if (request.kind === 'training') {
    if (!['train', 'training'].includes(data.pack.benchmark.split.toLowerCase())) {
      throw new Error('Training export is prohibited for this protected or unknown split');
    }
    if (typeof request.rights !== 'string' || !request.rights.trim()) throw new Error('A rights statement is required for training export');
    if (!lineage) throw new Error('Training export requires a pinned split manifest');
    const verified = validateSplitManifest(lineage.bytes, lineage.expectedSha256, data.pack);
    const groups = new Map(verified.assignments.map((assignment) => [assignment.prompt_sha256, assignment.group]));
    const items = new Map(data.pack.items.map((item) => [item.id, item]));
    const examples = data.items.flatMap(({ id, swap, choice, afterReveal }) => {
      if (choice !== 'A' && choice !== 'B') return [];
      const item = items.get(id);
      if (!item) throw new Error('Review references a missing item');
      const chosen = ((choice === 'A') !== swap) ? 0 : 1;
      return [{ id, prompt: item.prompt, prompt_sha256: item.prompt_sha256, group: groups.get(item.prompt_sha256), chosen: item.replies[chosen], rejected: item.replies[1 - chosen], after_reveal: afterReveal }];
    });
    return { schema_version: 1, kind: 'preference-training', benchmark: data.pack.benchmark, runs: data.pack.runs, reviewer: data.reviewer, rights: request.rights.trim(), split_manifest_sha256: verified.sha256, limitations: ['Split and group isolation cover only the supplied manifest; completeness and near-duplicate assignments are not independently verified.'], examples };
  }
  if (request.kind !== 'aggregate') throw new Error('Unknown export kind');
  const { benchmark, runs } = data.pack;
  // Public records contain only tightly bounded, explicitly selected identity fields.
  // Do not substitute fabricated provenance when the pack lacks a transcript digest.
  if (!contentId.test(benchmark.id) || ![benchmark.version, benchmark.prompt_version, benchmark.split].every((s) => publicLine(s, 50)) || !/^[a-z0-9](?:[a-z0-9]|-(?=[a-z0-9])){0,38}$/.test(data.reviewer) || !Number.isInteger(data.seed) || data.seed < 0 || data.seed > 0xffffffff) {
    throw new Error('Public export requires valid benchmark identity, reviewer handle and protocol seed');
  }
  const setups = runs.map((run) => {
    const { runtime, format, quantization } = run.setup;
    if (!digest.test(run.id) || !contentId.test(run.model) || !publicLine(runtime, 100) || !publicLine(format, 100) || !publicLine(quantization, 100)) throw new Error('Public export requires complete safe run provenance');
    return { model: run.model, run_sha256: run.id, runtime: runtime as string, format: format as string, quantization: quantization as string };
  });
  if (setups[0].run_sha256 === setups[1].run_sha256) throw new Error('Public export requires distinct runs');
  const promptById = new Map(data.pack.items.map((item) => [item.id, item.prompt_sha256]));
  const clusters = new Map<string, Counts>();
  for (const item of data.items) {
    if (item.choice === null) continue;
    const promptHash = promptById.get(item.id);
    if (!promptHash) throw new Error('Review references a missing item');
    const cluster = clusters.get(promptHash) ?? counts();
    const vote = count(item.choice, item.swap);
    for (const key of Object.keys(cluster) as Array<keyof Counts>) cluster[key] += vote[key];
    clusters.set(promptHash, cluster);
  }
  const itemCounts = [...clusters.values()];
  if (itemCounts.length === 0 || itemCounts.length > 10000) throw new Error('Public export requires 1 to 10000 reviewed items');
  itemCounts.sort((a, b) => a.wins - b.wins || a.losses - b.losses || a.ties - b.ties || a.neither - b.neither || a.skips - b.skips);
  const totals = counts();
  for (const item of itemCounts) for (const key of Object.keys(totals) as Array<keyof Counts>) totals[key] += item[key];
  const result = {
    schema_version: 1,
    benchmark: benchmark.id, benchmark_version: benchmark.version, prompt_version: benchmark.prompt_version, split: benchmark.split,
    cohort_sha256: hash(JSON.stringify(data.pack.items.map((item) => item.prompt_sha256).sort())),
    setup_a: setups[0], setup_b: setups[1], reviewer: data.reviewer,
    date: new Date().toISOString().slice(0, 10), protocol: { version: '1', seed: data.seed, changed_after_reveal: data.items.filter((item) => item.afterReveal).length },
    counts: totals, item_counts: itemCounts, evidence_sha256: hash(JSON.stringify(data)),
  };
  if (Buffer.byteLength(JSON.stringify(result)) > 16 * 1024) throw new Error('Public export exceeds the 16 KiB result limit');
  return result;
}
