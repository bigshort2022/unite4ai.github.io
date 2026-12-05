#!/usr/bin/env bun
/**
 * Scaffold a new dataset card.
 * Usage: bun run new:dataset my-dataset-slug
 */
import { existsSync } from 'node:fs';
import { writeFile, mkdir } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CONTENT_ID } from '@unite4ai/schema';

const slug = process.argv[2];
if (!slug || !CONTENT_ID.test(slug)) {
  console.error('Usage: bun run new:dataset <slug>\n  A slug is lowercase letters and digits joined by single hyphens.');
  process.exit(1);
}

const today = new Date().toISOString().slice(0, 10);
const title = slug.split('-').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');

const template = `---
name: ${JSON.stringify(title)}
summary: One-line description of this dataset (max 300 characters).
maintainers: ["your-github-handle"]
license: cc-by-4.0
collection_method: Describe how data was collected (min 10 chars).
consent: yes / no / partial — explain
pii_review: false
bias_notes: Name populations under-represented and known collection biases (min 10 chars).
artifacts: []
# storage:
#   protocol: ipfs
#   content_address: ipfs://...
#   mirror_urls: []
domains: []
sdg_alignment: []
community_led: false
featured: false
updated: ${today}
---

## Overview

Describe the dataset, intended use, and openness.

## Provenance

How was it collected? Who consented?

## Known limitations

Bias, gaps, and misuse risks.
`;

const dir = join(dirname(fileURLToPath(import.meta.url)), '../src/content/datasets');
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
