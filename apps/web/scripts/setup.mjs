#!/usr/bin/env node
/**
 * One-command configuration.
 *
 *   node scripts/setup.mjs <github-username> [repo-name] [custom-domain]
 *
 * Names the repository in src/lib/site.ts and rewrites astro.config.mjs with the correct
 * `site` and `base` for your chosen hosting shape:
 *
 *   node scripts/setup.mjs beejal                     → https://beejal.github.io/unite4ai
 *   node scripts/setup.mjs beejal beejal.github.io    → https://beejal.github.io
 *   node scripts/setup.mjs beejal unite4ai unite4ai.org → https://unite4ai.org
 */
import { readFile, rm, writeFile } from 'node:fs/promises';

const [user, repoArg, domainArg] = process.argv.slice(2);
const domain = domainArg?.replace(/^https?:\/\//, '');

if (!user) {
  console.error(`
Usage: node scripts/setup.mjs <github-username> [repo-name] [custom-domain]

Examples:
  node scripts/setup.mjs beejal
      → project page at https://beejal.github.io/unite4ai

  node scripts/setup.mjs beejal beejal.github.io
      → user page at https://beejal.github.io

  node scripts/setup.mjs beejal unite4ai unite4ai.org
      → custom domain at https://unite4ai.org
`);
  process.exit(1);
}

const repo = repoArg || 'unite4ai';
// These land inside quoted literals in two source files, so only name characters are allowed.
for (const [label, value, pattern] of [
  ['github-username', user, /^[A-Za-z0-9-]+$/],
  ['repo-name', repo, /^[A-Za-z0-9._-]+$/],
  ['custom-domain', domain, /^[A-Za-z0-9.-]+$/],
]) {
  if (value !== undefined && !pattern.test(value)) {
    console.error(`Invalid ${label}: ${JSON.stringify(value)}`);
    process.exit(1);
  }
}
const isUserPage = /\.github\.io$/i.test(repo);
const site = domain ? `https://${domain}` : `https://${user}.github.io`;
const base = domain || isUserPage ? '/' : `/${repo}`;

// Rewrite the two config constants precisely.
const cfgPath = 'astro.config.mjs';
let cfg = await readFile(cfgPath, 'utf8');
cfg = cfg
  .replace(/const SITE = '[^']*';/, `const SITE = '${site}';`)
  .replace(/const BASE = '[^']*';/, `const BASE = '${base}';`);
await writeFile(cfgPath, cfg);

// The repository is named once: every link to it derives from REPO_SLUG in src/lib/site.ts.
const sitePath = 'src/lib/site.ts';
const slug = /const REPO_SLUG = '[^']*';/;
const siteSource = await readFile(sitePath, 'utf8');
if (!slug.test(siteSource)) throw new Error(`${sitePath}: no REPO_SLUG constant to rewrite`);
await writeFile(sitePath, siteSource.replace(slug, `const REPO_SLUG = '${user}/${repo}';`));

// A custom domain needs a CNAME file in the published output; without one, the upstream
// project's CNAME must not ship with the fork.
if (domain) {
  await writeFile('public/CNAME', `${domain}\n`);
} else {
  await rm('public/CNAME', { force: true });
}

const url = base === '/' ? site : `${site}${base}`;
console.log(`
✓ Configured.

  GitHub repo   ${user}/${repo}
  Live URL      ${url}
  astro base    ${base}
  ${domain ? `CNAME         public/CNAME written for ${domain}` : 'CNAME         public/CNAME removed (no custom domain)'}

Next (from the repository root):
  bun install
  bun run dev      → preview at http://localhost:4321${base === '/' ? '' : base}
  git add -A && git commit -m "Configure Unite4AI site" && git push
`);
