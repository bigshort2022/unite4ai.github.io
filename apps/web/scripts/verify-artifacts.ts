#!/usr/bin/env bun
/**
 * Verify artifact SHA256 checksums declared in content frontmatter.
 */
import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../src/content');
const errors: string[] = [];
const warnings: string[] = [];
const verified: string[] = [];

interface Declared { url?: unknown; sha256?: unknown }

async function verifyFile(dir: string) {
  let files: string[] = [];
  try {
    files = await readdir(join(ROOT, dir), { recursive: true });
  } catch {
    return;
  }

  for (const f of files.filter((x) => /\.mdx?$/.test(x))) {
    const rel = `${dir}/${f}`;
    const raw = await readFile(join(ROOT, dir, f), 'utf8');
    const head = raw.match(/^---\r?\n([\s\S]*?)\r?\n---/)?.[1];
    if (!head) continue;
    // Read as data, so every YAML spelling of a checksum (quoted, any key order, flow style) is checked.
    const data = Bun.YAML.parse(head) as { artifacts?: unknown; eval_bundle?: Declared } | null;
    const declared: Array<Declared | undefined> = [
      ...(Array.isArray(data?.artifacts) ? data.artifacts : []),
      data?.eval_bundle,
    ];

    for (const entry of declared) {
      if (entry?.sha256 === undefined) continue;
      if (typeof entry.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(entry.sha256)) {
        errors.push(`${rel}: invalid sha256 — use a quoted 64-character lowercase hex string`);
        continue;
      }
      if (typeof entry.url !== 'string' || !entry.url) {
        errors.push(`${rel}: missing or invalid artifact URL for declared sha256`);
        continue;
      }
      const { url, sha256: expectedHash } = entry;
      try {
        const response = await fetch(url, {
          signal: AbortSignal.timeout(10 * 60_000),
          redirect: 'follow',
        });
        if (!response.ok || !response.body) {
          warnings.push(`${rel}: could not fetch ${url} (${response.status}) — skipping verify`);
          continue;
        }
        // Hashed as it streams: weight files do not fit in memory.
        const digest = createHash('sha256');
        for await (const chunk of response.body) digest.update(chunk);
        const hash = digest.digest('hex');
        if (hash !== expectedHash) {
          errors.push(`${rel}: sha256 mismatch for ${url}\n    expected ${expectedHash}\n    got      ${hash}`);
        } else {
          verified.push(`${rel}: ${url.slice(0, 60)}…`);
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        warnings.push(`${rel}: fetch failed for ${url} — ${message}`);
      }
    }
  }
}

await verifyFile('models');
await verifyFile('datasets');

if (warnings.length) {
  console.log('\n\x1b[33mArtifact verification warnings\x1b[0m');
  warnings.forEach((w) => console.log(`  ! ${w}`));
}

if (errors.length) {
  console.error('\n\x1b[31mArtifact verification failed\x1b[0m\n');
  errors.forEach((e) => console.error(`  ✗ ${e}`));
  process.exit(1);
}

console.log(verified.length
  ? `\n\x1b[32m✓ Verified ${verified.length} artifact checksum(s)\x1b[0m\n`
  : '\nNo artifact checksum was verified: none is declared, or none could be fetched.\n');
