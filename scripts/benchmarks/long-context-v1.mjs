#!/usr/bin/env node
// Self-authored CC-BY-4.0 benchmark configuration; source bytes are versioned.
import { writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

export function generate() {
  return [64, 256].flatMap((paragraphs) => ['beginning', 'middle', 'end'].map((position, i) => ({
    id: `context-${paragraphs}-${position}`, seed: 20261128 + paragraphs + i, paragraphs, position,
  }))).map((row) => JSON.stringify(row)).join('\n') + '\n';
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  writeFileSync(fileURLToPath(new URL('../../apps/web/public/data/benchmarks/long-context-v1.jsonl', import.meta.url)), generate());
}
