import { createHash } from 'node:crypto';
import type { ReviewPack } from './validation.ts';

export type SplitAssignment = { prompt_sha256: string; group: string; split: string };
export type SplitLineage = { sha256: string; assignments: SplitAssignment[] };

function object(value: unknown, keys: string[], name: string): asserts value is Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) throw new Error(`${name} must be an object`);
  if (Object.keys(value).length !== keys.length || keys.some((key) => !Object.hasOwn(value, key))) throw new Error(`${name} has invalid fields`);
}

function nonempty(value: unknown, name: string): asserts value is string {
  if (typeof value !== 'string' || !value.trim()) throw new Error(`${name} must be a nonempty string`);
}

/** Validates declared group separation; a manifest cannot prove completeness or account for unlisted sources. */
export function validateSplitManifest(bytes: Uint8Array, expectedSha256: string, pack: ReviewPack): SplitLineage {
  if (!(bytes instanceof Uint8Array)) throw new Error('manifest must be bytes');
  if (typeof expectedSha256 !== 'string' || !/^[0-9a-f]{64}$/.test(expectedSha256)) throw new Error('manifest pin must be a lowercase SHA-256');
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  if (sha256 !== expectedSha256) throw new Error('manifest SHA-256 does not match pin');
  const value: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  object(value, ['schema_version', 'assignments'], 'manifest');
  if (value.schema_version !== 1 || !Array.isArray(value.assignments)) throw new Error('invalid manifest schema');
  const assignments: SplitAssignment[] = [];
  const hashes = new Map<string, SplitAssignment>();
  const groups = new Map<string, string>();
  let trainCount = 0;
  let heldOutCount = 0;
  for (const entry of value.assignments) {
    object(entry, ['prompt_sha256', 'group', 'split'], 'assignment');
    if (typeof entry.prompt_sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(entry.prompt_sha256)) throw new Error('assignment prompt hash must be a lowercase SHA-256');
    nonempty(entry.group, 'assignment group');
    nonempty(entry.split, 'assignment split');
    if (hashes.has(entry.prompt_sha256)) throw new Error('duplicate prompt hash in manifest');
    const previous = groups.get(entry.group);
    if (previous !== undefined && previous !== entry.split) throw new Error('group crosses split boundaries');
    groups.set(entry.group, entry.split);
    const assignment = { prompt_sha256: entry.prompt_sha256, group: entry.group, split: entry.split };
    assignments.push(assignment);
    hashes.set(assignment.prompt_sha256, assignment);
    if (assignment.split === 'train' || assignment.split === 'training') trainCount++;
    else if (assignment.split === 'held-out') heldOutCount++;
  }
  if (!trainCount || !heldOutCount) throw new Error('manifest must contain train and held-out assignments');
  const split = pack.benchmark.split;
  if (split !== 'train' && split !== 'training') throw new Error('pack must use a training split');
  for (const item of pack.items) {
    if (hashes.get(item.prompt_sha256)?.split !== split) throw new Error('pack prompt is missing from its training split');
  }
  return { sha256, assignments };
}
