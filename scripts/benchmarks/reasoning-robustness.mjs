#!/usr/bin/env node
// v1: GSM8K's first training question (MIT) and nine self-authored related cases.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
export const OUTPUT = resolve(import.meta.dirname, '../../apps/web/public/data/benchmarks/reasoning-robustness-v1.jsonl');
export const SEED = 20261128;
export function buildItems() {
  let state = SEED;
  const draw = (n) => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state % n; };
  return Array.from({ length: 10 }, (_, index) => {
    const eggs = index === 0 ? 16 : 15 + draw(15);
    const breakfast = index === 0 ? 3 : 1 + draw(4);
    const baking = index === 0 ? 4 : 1 + draw(4);
    const price = index === 0 ? 2 : 1 + draw(5);
    const original = index === 0
      ? "Janet’s ducks lay 16 eggs per day. She eats three for breakfast every morning and bakes muffins for her friends every day with four. She sells the remainder at the farmers' market daily for $2 per fresh duck egg. How much in dollars does she make every day at the farmers' market?"
      : `Janet's ducks lay ${eggs} eggs per day. She eats ${breakfast} for breakfast and uses ${baking} for baking. She sells each remaining egg for $${price}. How many dollars does she make per day?`;
    const rewrite = `Every day Janet sells her duck eggs for $${price} each. Her ducks lay ${eggs} eggs daily; she eats ${breakfast} and uses ${baking} in baking. How many dollars does she receive from the eggs she sells each day?`;
    const variantEggs = eggs + 1 + draw(5);
    const variant = `Janet's ducks lay ${variantEggs} eggs per day. She eats ${breakfast} for breakfast and uses ${baking} for baking. She sells each remaining egg for $${price}. How many dollars does she make per day?`;
    return [['original', eggs, original], ['rewrite', eggs, rewrite], ['variant', variantEggs, variant]].map(([kind, count, question]) => ({
      id: `duck-${String(index + 1).padStart(2, '0')}-${kind}`, group: `duck-${String(index + 1).padStart(2, '0')}`, kind,
      eggs: count, breakfast, baking, price, question, expected: (count - breakfast - baking) * price,
    }));
  }).flat();
}
export const toJsonl = (items) => `${items.map((item) => JSON.stringify(item)).join('\n')}\n`;
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  mkdirSync(dirname(OUTPUT), { recursive: true });
  writeFileSync(OUTPUT, toJsonl(buildItems()));
}
