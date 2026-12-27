#!/usr/bin/env node
// Self-authored v1 cases, CC BY 4.0; a fixed seed determines their values.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
export const OUTPUT = resolve(import.meta.dirname, '../../apps/web/public/data/benchmarks/structured-instructions-v1.jsonl');
export const SEED = 20261128;
export function buildItems() {
  let state = SEED;
  const draw = (n) => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state % n; };
  const names = ['amber', 'birch', 'cedar', 'dahlia', 'elm', 'fern', 'ginger', 'hazel', 'iris', 'juniper'];
  return Array.from({ length: 30 }, (_, i) => {
    const name = names[i % names.length];
    const count = 1 + draw(9);
    const unknown = i % 3 === 2;
    const fact = unknown ? `A record names ${name}, but does not state its count.` : `A record names ${name} and states its count is ${count}.`;
    return { id: `record-${String(i + 1).padStart(2, '0')}`, fact,
      expected: { name, count: unknown ? null : count, status: unknown ? 'unknown' : 'known' } };
  });
}
export const toJsonl = (items) => `${items.map((item) => JSON.stringify(item)).join('\n')}\n`;
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  mkdirSync(dirname(OUTPUT), { recursive: true });
  writeFileSync(OUTPUT, toJsonl(buildItems()));
}
