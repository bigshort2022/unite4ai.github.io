import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
import { lstat, mkdir, open, readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { buildReviewPack, type ReviewBenchmark } from './review-pack.ts';

export const REVIEW_PACK_USAGE = 'usage: unite4ai review-pack --manifest <json> --manifest-sha256 <hex> --source <file> --a <transcript> --b <transcript> --out <name.json> [--answers <file>]\nWrites a private review pack under .agent/evals; never overwrites an existing file.';

/** Create a new private review pack without contacting any model server. */
export async function createReviewPackCommand(args: string[], root: string): Promise<string> {
  const allowed: Record<string, true> = { '--manifest': true, '--manifest-sha256': true, '--source': true, '--a': true, '--b': true, '--out': true, '--answers': true };
  const flags = new Map<string, string>();
  for (let i = 0; i < args.length; i += 2) {
    const key = args[i], value = args[i + 1];
    if (!Object.hasOwn(allowed, key) || flags.has(key) || !value || value.startsWith('--')) throw new Error('Invalid or duplicate review-pack option');
    flags.set(key, value);
  }
  for (const key of ['--manifest', '--manifest-sha256', '--source', '--a', '--b', '--out']) {
    if (!flags.has(key)) throw new Error(`Missing ${key}`);
  }
  const name = flags.get('--out')!;
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,120}\.json$/.test(name) || name.includes('..')) throw new Error('Output must be a simple JSON file name');
  const readText = async (key: string) => new TextDecoder('utf-8', { fatal: true }).decode(await readFile(resolve(flags.get(key)!)));
  const manifestBytes = await readFile(resolve(flags.get('--manifest')!));
  const pin = flags.get('--manifest-sha256')!;
  if (!/^[a-f0-9]{64}$/.test(pin) || createHash('sha256').update(manifestBytes).digest('hex') !== pin) throw new Error('Manifest SHA-256 mismatch');
  const manifest: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(manifestBytes));
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)
      || Object.keys(manifest).sort().join(',') !== 'id,items,prompt_version,source_sha256,split,version') throw new Error('Invalid benchmark manifest fields');
  const [source, a, b] = await Promise.all([readText('--source'), readText('--a'), readText('--b')]);
  const answers = flags.has('--answers') ? await readText('--answers') : undefined;
  const pack = buildReviewPack({ benchmark: manifest as ReviewBenchmark, source, answers, transcripts: [a, b] });
  const directory = join(resolve(root), '.agent', 'evals');
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const stat = await lstat(directory);
  const uid = process.getuid?.();
  if (uid === undefined || !stat.isDirectory() || stat.isSymbolicLink() || stat.uid !== uid || (stat.mode & 0o077) !== 0) throw new Error('Unsafe private output directory');
  const output = join(directory, name);
  const file = await open(output, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o600);
  try { await file.writeFile(JSON.stringify(pack) + '\n'); }
  finally { await file.close(); }
  return output;
}
