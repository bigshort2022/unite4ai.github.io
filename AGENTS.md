# Unite4AI — agent card

Open-source AI education platform + federated model registry. Static Astro site on GitHub Pages.

## Layout
- `apps/web/` Astro site (unite4ai.com). Content: `apps/web/src/content/{models,datasets,benchmarks,compute,courses,events,posts,comments}/*.md` and `evals/*.json` (never invent results).
- `apps/api/` Hono Cloudflare Worker (registry API). `bun run sync:d1` generates the Worker snapshot in `apps/api/src/generated/`: never hand-edit. The site's `/data/registry-index.json` is built by Astro from its content collections, not by the sync script.
- `apps/cli/` publish CLI. `packages/schema` Zod schemas. `packages/core` openness score, validation.
- `sites/sustainability/` separate npm/Astro site (Sustainable Places). Not in the Bun workspace; see its own AGENTS.md.
- `scripts/agent/` setup, verify gate, model probe, request renderer.

## Toolchain
Bun 1.4 workspace + Node 24. `bun install --frozen-lockfile`. Never edit `bun.lock` or `package-lock.json` by hand; never add dependencies without being asked.

## Commands (repo root)
- `bun run validate` content gate (schemas, licence allowlist)
- `bun run build` site + Pagefind index → `apps/web/dist`
- `bun run test` all tests (`*.test.mjs` use `node:test`; `apps/api/test/*.test.ts` use `bun:test`)
- `bun run check` `astro check` (covers `apps/web` only)
- `bun run typecheck` `tsc` over `packages/schema`, `packages/core` and `apps/cli`
- `node scripts/agent/verify.mjs [--only hub|sustain]` the acceptance gate (hub: same validate/typecheck/build/test as CI); last line is JSON
- `bun run eval -- --help` evaluation runner; **never run it against a live model server unless asked**

## Rules
- Pages use `const base = import.meta.env.BASE_URL.replace(/\/$/, '');` and `` const href = (p: string) => `${base}${p}` || '/'; `` for internal links.
- New `.mjs` tests: `node:test` + `node:assert/strict`; subprocess tests pass `{ timeout: 120_000 }`.
- Content frontmatter must satisfy `apps/web/src/content.config.ts`; `bun run validate` tells you what is missing.
- Keep CSP in `apps/web/src/layouts/Base.astro` minimal: add a host only when the code calls it.
- Local-model runs (`omp local`): do not run `git commit`, `git push`, deploys, or `rm -rf`; do not run or invent the verify gate (the runner runs it). Report your changes and stop.
- Other agents: finish with `source scripts/agent/activate-node.sh` (puts Node 24 first on `PATH`; the gate exits 2 under any other Node), then run the verify gate and quote its JSON line.
