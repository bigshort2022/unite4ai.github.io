#!/usr/bin/env bun
/**
 * Scaffold a new model card with valid frontmatter defaults.
 * Usage: bun run new:model my-model-name
 */
import { existsSync } from 'node:fs';
import { writeFile, mkdir } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CONTENT_ID } from '@unite4ai/schema';

const slug = process.argv[2];
// The same id grammar evaluation results use to reference a model.
if (!slug || !CONTENT_ID.test(slug)) {
  console.error('Usage: bun run new:model <slug>\n  Example: bun run new:model my-open-model\n  A slug is lowercase letters and digits joined by single hyphens.');
  process.exit(1);
}

const today = new Date().toISOString().slice(0, 10);
const template = `---
name: ${JSON.stringify(slug.split('-').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' '))}
summary: One-line description of what this model does (max 300 characters).
maintainers: ["your-github-handle"]
license: apache-2.0
openness:
  weights: open
  training_data: documented
  training_code: open
  evaluation: open
artifacts: []
# Optional open-stack fields:
# inference:
#   protocol: ollama
#   run_local_guide: /school/run-open-weights
# eval_bundle:
#   url: https://example.com/eval.tar.gz
#   sha256: "64-char-hex"
#   reproducible: false
tasks: []
domains: []
sdg_alignment: []
community_led: false
featured: false
updated: ${today}
---

## Overview

Describe the model, its intended use, and what makes it genuinely open.

## Training data

Be honest about data sources, consent, and known gaps.

## Evaluation

Describe benchmarks, metrics, and limitations.
`;

const dir = join(dirname(fileURLToPath(import.meta.url)), '../src/content/models');
await mkdir(dir, { recursive: true });
const path = join(dir, `${slug}.md`);
const mdxPath = join(dir, `${slug}.mdx`);
if (existsSync(mdxPath)) {
  console.error(`${mdxPath} already exists. Edit that card, or pick another slug.`);
  process.exit(1);
}
try {
  await writeFile(path, template, { encoding: 'utf8', flag: 'wx' });
} catch (error) {
  if (!(error instanceof Error && 'code' in error && error.code === 'EEXIST')) throw error;
  console.error(`${path} already exists. Edit that card, or pick another slug.`);
  process.exit(1);
}
console.log(`Created ${path}`);
console.log('Next: edit the file, then run bun run validate && bun run build');
