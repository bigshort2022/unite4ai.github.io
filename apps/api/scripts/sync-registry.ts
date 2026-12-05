#!/usr/bin/env bun
/**
 * Sync registry content from markdown → bundled Worker snapshot, then optionally into D1.
 * Usage: bun run sync:d1 [-- --remote | --local]
 */
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, dirname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse as parseYaml } from 'yaml';
import { opennessScore } from '@unite4ai/core';
import { datasetSchema, modelSchema } from '@unite4ai/schema';
import { spawnSync } from 'node:child_process';
import type { RegistryDatasetRow, RegistryModelRow } from '../src/registry';
import { registrySql } from './registry-sql';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../../..');
const CONTENT = join(ROOT, 'apps/web/src/content');
const SNAPSHOT = join(ROOT, 'apps/api/src/generated/registry-snapshot.json');
const targets = ['--remote', '--local'].filter((option) => process.argv.includes(option));
if (targets.length > 1) throw new Error('Choose only one D1 target: --remote or --local');
const target = targets[0];

function slugFromFile(filename: string): string {
  return filename.replace(/\.mdx?$/, '').split(sep).join('/');
}

/** Cards are parsed with the shared schema, so the snapshot carries the same defaults and dates as the site. */
async function loadCollection<T>(dir: string, schema: { parse(data: unknown): T }): Promise<Array<{ id: string; data: T }>> {
  const entries: Array<{ id: string; data: T }> = [];
  // A missing/unreadable collection must not become an empty list: pruning would erase D1.
  const files = await readdir(join(CONTENT, dir), { recursive: true });
  const ids = new Set<string>();
  for (const file of files.filter((f) => /\.mdx?$/.test(f)).sort()) {
    const raw = await readFile(join(CONTENT, dir, file), 'utf8');
    const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---/);
    if (!match) throw new Error(`${dir}/${file}: missing YAML frontmatter`);
    const id = slugFromFile(file);
    if (ids.has(id)) throw new Error(`${dir}/${file}: duplicate card id "${id}"`);
    ids.add(id);
    try {
      entries.push({ id, data: schema.parse(parseYaml(match[1])) });
    } catch (error) {
      throw new Error(`${dir}/${file}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  return entries;
}

/** Newest first, then by id: the order the Worker's D1 queries return. */
function newestFirst<T extends { id: string; updated: string }>(rows: T[]): T[] {
  return rows.sort((a, b) => (a.updated === b.updated ? (a.id < b.id ? -1 : 1) : a.updated < b.updated ? 1 : -1));
}

const modelEntries = await loadCollection('models', modelSchema);
const datasetEntries = await loadCollection('datasets', datasetSchema);

const models: RegistryModelRow[] = newestFirst(modelEntries.map(({ id, data }) => ({
  id,
  name: data.name,
  summary: data.summary,
  license: data.license,
  maintainers: data.maintainers,
  openness: data.openness,
  openness_score: opennessScore(data.openness),
  artifacts: data.artifacts,
  inference: data.inference,
  eval_bundle: data.eval_bundle,
  tasks: data.tasks,
  domains: data.domains,
  sdg_alignment: data.sdg_alignment,
  community_led: data.community_led,
  featured: data.featured,
  updated: data.updated.toISOString().slice(0, 10),
})));

const datasets: RegistryDatasetRow[] = newestFirst(datasetEntries.map(({ id, data }) => ({
  id,
  name: data.name,
  summary: data.summary,
  license: data.license,
  maintainers: data.maintainers,
  artifacts: data.artifacts,
  storage: data.storage,
  domains: data.domains,
  sdg_alignment: data.sdg_alignment,
  community_led: data.community_led,
  featured: data.featured,
  updated: data.updated.toISOString().slice(0, 10),
})));

const payload = {
  generated_at: new Date().toISOString(),
  models,
  datasets,
};

await mkdir(dirname(SNAPSHOT), { recursive: true });
await writeFile(SNAPSHOT, `${JSON.stringify(payload, null, 2)}\n`);

console.log(`Wrote ${models.length} models, ${datasets.length} datasets → registry-snapshot.json`);

if (target) {
  const scratch = await mkdtemp(join(tmpdir(), 'u4ai-d1-'));
  const file = join(scratch, 'registry.sql');
  await writeFile(file, registrySql(models, datasets));
  // Needs wrangler auth (for --remote) and the [[d1_databases]] block in wrangler.toml.
  const run = spawnSync('bunx', ['wrangler', 'd1', 'execute', 'unite4ai-registry', target, '--yes', '--file', file], {
    cwd: join(ROOT, 'apps/api'),
    stdio: 'inherit',
  });
  await rm(scratch, { recursive: true, force: true });
  if (run.status !== 0) {
    console.error(`D1 sync failed: wrangler ${run.error?.message ?? `exited with ${run.status ?? run.signal}`}`);
    process.exit(1);
  }
  console.log(`Synced ${models.length} models, ${datasets.length} datasets → ${target.slice(2)} D1`);
}

console.log('Done.');
