// Runs every pilot input through the citation-support launcher and saves raw results.
// Live by design: requires --live --allow-network, exactly like the launcher. Public text only.
import { readdirSync, mkdirSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));
const launcher = fileURLToPath(new URL('../../run.mjs', import.meta.url));
const args = process.argv.slice(2);
if (!(args.includes('--live') && args.includes('--allow-network'))) {
  console.error('Usage: node run-pilot.mjs --live --allow-network\nSends every pilot input (public documentation excerpts) to TypeSafe via jev-axi.');
  process.exit(2);
}

const inputs = readdirSync(join(here, 'inputs')).filter((f) => f.endsWith('.json')).sort();
const results = [];
for (const file of inputs) {
  const run = spawnSync(process.execPath, [launcher, 'citation-support', '--input', join(here, 'inputs', file), '--live', '--allow-network'], {
    encoding: 'utf8', timeout: 90_000, maxBuffer: 4 * 1024 * 1024,
  });
  let output = null;
  try { output = JSON.parse(run.stdout); } catch { /* recorded as unparseable below */ }
  results.push({
    inputId: file.replace(/\.json$/, ''),
    launcherExit: run.status,
    status: output?.status ?? 'unparseable_launcher_output',
    baseline: output?.baseline ?? null,
    provider: output?.provider ?? null,
    wallMs: output?.wallMs ?? null,
    requestSha256: output?.requestSha256 ?? null,
    code: output?.code ?? null,
  });
  console.error(`${file}: ${results.at(-1).status}`);
}

mkdirSync(join(here, 'results'), { recursive: true });
const out = join(here, 'results', `jev-${new Date().toISOString().slice(0, 10)}.json`);
writeFileSync(out, `${JSON.stringify({ model: 'jev-1.14.0', runAt: new Date().toISOString(), results }, null, 2)}\n`);
console.log(JSON.stringify({ out, total: results.length, received: results.filter((r) => r.status === 'advisory_received').length }));
