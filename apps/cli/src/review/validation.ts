import { createHash } from 'node:crypto';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type ReviewPromptMessage = { role: string; content: string };
export type ReviewPack = {
  schema_version: 1;
  benchmark: { id: string; version: string; source_sha256: string; prompt_version: string; split: string };
  runs: [{ id: string; model: string; setup: { [key: string]: JsonValue } }, { id: string; model: string; setup: { [key: string]: JsonValue } }];
  items: { id: string; prompt: ReviewPromptMessage[]; prompt_sha256: string; replies: [string, string] }[];
};

function object(value: unknown, keys: string[], name: string): asserts value is Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) throw new Error(`${name} must be an object`);
  const actual = Object.keys(value);
  if (actual.length !== keys.length || keys.some((key) => !Object.hasOwn(value, key))) throw new Error(`${name} has invalid fields`);
}

function text(value: unknown, name: string): asserts value is string {
  if (typeof value !== 'string' || !value.trim()) throw new Error(`${name} must be a nonempty string`);
}

function hash(value: unknown, name: string): asserts value is string {
  if (typeof value !== 'string' || !/^[0-9a-f]{64}$/.test(value)) throw new Error(`${name} must be a lowercase SHA-256`);
}

function json(value: unknown, ancestors = new Set<object>()): boolean {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return true;
  if (typeof value === 'number') return Number.isFinite(value);
  if (typeof value !== 'object' || ancestors.has(value)) return false;
  if (!Array.isArray(value) && Object.getPrototypeOf(value) !== Object.prototype && Object.getPrototypeOf(value) !== null) return false;
  ancestors.add(value);
  const valid = Array.isArray(value)
    ? Array.from({ length: value.length }, (_, i) => Object.hasOwn(value, i) && json(value[i], ancestors)).every(Boolean)
    : Object.values(value).every((entry) => json(entry, ancestors));
  ancestors.delete(value);
  return valid;
}

export function validatePack(value: unknown): ReviewPack {
  object(value, ['schema_version', 'benchmark', 'runs', 'items'], 'pack');
  if (value.schema_version !== 1) throw new Error('unsupported pack schema version');
  object(value.benchmark, ['id', 'version', 'source_sha256', 'prompt_version', 'split'], 'benchmark');
  for (const key of ['id', 'version', 'prompt_version', 'split']) text(value.benchmark[key], `benchmark.${key}`);
  hash(value.benchmark.source_sha256, 'benchmark.source_sha256');
  if (!Array.isArray(value.runs) || value.runs.length !== 2) throw new Error('pack must contain two runs');
  const runIds = new Set<string>();
  for (const run of value.runs) {
    object(run, ['id', 'model', 'setup'], 'run');
    text(run.id, 'run.id');
    text(run.model, 'run.model');
    if (runIds.has(run.id)) throw new Error('duplicate run id');
    runIds.add(run.id);
    if (run.setup === null || typeof run.setup !== 'object' || Array.isArray(run.setup) || !json(run.setup)) throw new Error('run.setup must be a JSON object');
  }
  if (!Array.isArray(value.items) || value.items.length === 0) throw new Error('pack must contain items');
  const itemIds = new Set<string>();
  for (const item of value.items) {
    object(item, ['id', 'prompt', 'prompt_sha256', 'replies'], 'item');
    text(item.id, 'item.id');
    if (itemIds.has(item.id)) throw new Error('duplicate item id');
    itemIds.add(item.id);
    if (!Array.isArray(item.prompt) || item.prompt.length === 0) throw new Error('item.prompt must contain messages');
    for (const message of item.prompt) {
      object(message, ['role', 'content'], 'prompt message');
      text(message.role, 'prompt message role');
      if (typeof message.content !== 'string') throw new Error('prompt content must be a string');
    }
    hash(item.prompt_sha256, 'item.prompt_sha256');
    if (createHash('sha256').update(JSON.stringify(item.prompt)).digest('hex') !== item.prompt_sha256) throw new Error('prompt hash mismatch');
    if (!Array.isArray(item.replies) || item.replies.length !== 2 || typeof item.replies[0] !== 'string' || typeof item.replies[1] !== 'string') throw new Error('item.replies must contain two strings');
  }
  return value as ReviewPack;
}
