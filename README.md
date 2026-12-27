# Unite4AI

AI as a global public resource: an open model and dataset registry, a free school, and a community building in public. The homepage leads with the rotating OPEN wordmark. Top navigation groups Global Exchange under Exchange, Registry under Stack, and Experiments under Playground; their direct URLs remain unchanged. `/exchange` houses hypotheses, findings, review states and record pull request latency, while `/evals` provides detailed evaluation results.

## Monorepo layout

```
apps/web/       Astro static site (unite4ai.com)
apps/api/       Hono TypeScript Cloudflare Worker (registry API)
apps/cli/       unite4ai publish CLI
packages/schema Zod content schemas
packages/core   Openness score, stack layers, validation
```

## Quick start

Requires [Bun](https://bun.sh) 1.1+.

```bash
bun install
bun run dev          # Astro dev server
bun run validate     # content gate (CI)
bun run typecheck    # tsc over packages/ and the CLI (CI)
bun run build        # static site + Pagefind
bun test             # all tests
bun run sync:d1      # refresh the bundled Worker registry snapshot
bun run eval -- --help   # run a benchmark against a local model
bun run exchange -- --help   # scaffold exchange records (docs/exchange/agent-guide.md)
bun apps/cli/src/index.ts review-pack --help  # pair complete transcripts locally
bun apps/cli/src/index.ts review --help       # private blind review
```

To check site search locally, build first and then run `bun run preview`. Pagefind's index is generated during the build, not by `bun run dev`.

For a loopback-only candidate serving an existing build, run
`bun scripts/agent/candidate-server.mjs --port 14321 --static-dir apps/web/dist`.
`GET /healthz` checks that the built index can be read; it does not test evaluation
workers or public connectivity. The candidate does not run evaluations or accept jobs.
For the isolated Kali layout, `scripts/agent/unite4ai-candidate-persistent.service`
defines a per-user systemd service with restart-on-failure and boot startup. Its
paths refer to `~/.local/share/unite4ai-candidate`; starting at boot without a login
also requires user lingering. The service remains loopback-only.
The evaluator may call an independently managed inference server; limiting the CLI
alone does not bound that server's CPU or memory. Do not run candidate evaluations
until the complete workload is isolated and resource limits can be verified.

On Linux, `scripts/agent/unite4aiworkload.slice` defines a shared systemd user
resource ceiling: 50% of one CPU, 1 GiB memory, no swap and 128 tasks. Install
the unit in the user's systemd configuration and reload the user manager before
starting any workloads. Assign both an approved inference server and evaluator
to this slice and verify their worker cgroups; the ceiling does not apply to an
existing external model server or Docker daemon. It is not a website capacity
guarantee or a claim that a model fits. See the
[Kali investigation](docs/plans/2026-12-04-kali-workload-investigation.md).

The chooser below the homepage hero links to the hands-on open model lesson, the data center policy guide (`/policy/data-centers`), and ways to contribute or meet the community. The same links are available with JavaScript disabled.

## Data Centers

The [Data Centers hub](https://unite4ai.com/data-centers/) separates publisher headlines
from court and agency records. Its worldwide map reflects OpenStreetMap coverage, not
a census. [Playground](https://unite4ai.com/community/playground/) is under Community;
**Local** is the navigation label for `/stack`.

Builds and PR tests use the checked-in snapshots. To refresh them, run
`bun scripts/data-centers/refresh-news.mjs` and `bun scripts/data-centers/refresh-map.mjs`
from the repo root, then submit the updated snapshots in a PR. A failed source retains
its last good data. There is no scheduled refresh.
Add curated legal and planning records in `apps/web/src/data/data-centers-records.json`,
with the primary record link, publication date, jurisdiction, and document type.

## Coding agents

`bun run agent:setup` prepares the host (Node 24, Bun, both sites' dependencies). `bun run agent:verify` is the acceptance gate: CI's validate/typecheck/build/test commands for the hub, plus the sustainability site's `npm test`, `astro check` and build, which CI does not run. `AGENTS.md` is the repo card models receive. For agents on a locally hosted LLM see [docs/agents/local-llm.md](docs/agents/local-llm.md).

## API worker

See [apps/api/README.md](apps/api/README.md). Deploy to Cloudflare Workers (free tier: 100k req/day).

The static site's [registry feed](https://unite4ai.com/data/registry-index.json) builds with the registry pages from the same Astro content collections. It updates on site publication, not on Worker snapshot refresh, and may be cached. Start at [`/llms.txt`](https://unite4ai.com/llms.txt) for the public feed contracts.

The [BFCL v1 setup comparison](https://unite4ai.com/evals/bfcl-multiple-50#setup-comparison) links the exact 4B and 27B runs and their evidence receipts. It compares two measured setups, not independent replications or a general model ranking.

The [human preference workbench](https://unite4ai.com/evals/preferences/) keeps review sessions local and
publishes only explicitly submitted aggregate records. Human preferences are subjective
and separate from automated benchmark scores; no training or model calls are required
to browse them. See [CONTRIBUTING.md](CONTRIBUTING.md#private-paired-review) for the
consent, split and sandbox requirements.

## Submit content

- Web form: `/submit` prepares an editable draft locally. Sign in separately to paste and post it as a public GitHub issue.
- CLI: `bun run publish:cli -- new-model my-slug`
- Git PR: add markdown under `apps/web/src/content/`
- School: [Learn about Sovereign AI](https://unite4ai.com/school/sovereign-ai/) offers four account-free exercises and optional source links; edit `apps/web/src/pages/school/sovereign-ai.astro`.
- News & Notes: add a Markdown post under `apps/web/src/content/posts/`; it appears in the newest-first `/blog/` archive and on `/community/`.
- Evaluation results: one JSON file per run under `apps/web/src/content/evals/` (see CONTRIBUTING)
- Evaluation results without git: paste the result file into the `Submit an evaluation result` issue form (see CONTRIBUTING)

## Cost

Static site on GitHub Pages: **$0**. Evaluations follow the same rule: leaderboards and the data feed (`/data/evals.json`) are static files, runs happen on contributors' hardware, and raw output is referenced by hash instead of stored. Cloudflare Worker + D1 free tiers cover registry API until ~100k requests/day.

The Sustainable Places app lives in [`sites/sustainability/`](sites/sustainability/README.md), a standalone npm/Astro project staged for its own repo and `sustainability.unite4ai.com`; it is not part of the Bun workspace.

## AI stack guides

`/stack` links Model Task Taxonomy, Observability, Targets, Model Layer, Actuation,
Quantization, Verification, Distributions, Distribution and the existing Governance page.
Topic content lives in `apps/web/src/lib/stack-topics.ts`; Astro prerenders one page per
record through `apps/web/src/pages/stack/[topic].astro`.

Targets describes execution environments. Distributions describes model/runtime bundles;
Distribution describes publishing and delivery channels. These guides do not redefine
registry schema enums or claim new measured results.

## Global Exchange

`/global-exchange` compares twenty documented compute, agent-service, payment and DeFi
projects. `/data/global-exchange.json` is the matching versioned, static agent-discovery
feed. Edit `apps/web/src/data/global-exchange.json` through a reviewed contribution with
current official sources; do not hand-edit build output or generated registry data.

Compute entries link to external buyer documentation and provider onboarding. Other
categories describe adjacent services or infrastructure, not guaranteed GPU inventory.
Unite4AI does not custody funds, execute purchases, dispatch jobs or arbitrate disputes.
External costs, credentials, eligibility and terms remain with the user and provider.

The commercial discovery directory is separate from the research exchange planned at `/exchange`.
Research provenance is in `reports/Global Exchange competitor landscape.md` and its
linked source notes.

### Agent Services

`/exchange/agent-services/` pairs a public, read-only release lookup with dated
provider rate cards for inference, search and extraction. The static JSON feeds
are `/data/release-lookup-v1.json` (task inputs, no answers) and
`/data/agent-services.json` (offers and posted-rate estimates, not measured spend
or live quotes). Do not use estimates on or after the feed's `expires_at`, even
if a cached copy still carries them.

Find the latest public, non-prerelease GitHub release by publication time
through the cutoff day (UTC). Save an array of answers with `id`, `tag`,
`published_on` and `url`, then run `node scripts/benchmarks/release-lookup.mjs
score answers.json` from this checkout. The scorer uses pinned release records;
it doesn't contact a provider or upload answers. Use only public inputs and
your own authorized tools; score privately. No keys, prompts, or payment
authority are handled by the site.
Publish changes to the task inputs or scoring rule under a new workflow version;
refresh rates independently from official sources.

The measured 4B comparison on `/exchange/agent-services/#release-lookup-comparison`
uses the redacted receipt at `/data/release-lookup-v1-pilot.json`. It records case
outcomes, timing, and setup for a paired same-operator pilot, not provider
performance or paid usage. The raw transcripts are private.

#### Verify an API price

`/exchange/price-verification/` tests pricing evidence, billing units, arithmetic
and abstention on eight dated Exa, Tavily and Firecrawl cases. The public packet
at `/data/price-verification-v1.json` contains task questions and paraphrased
official source excerpts, not the reference answers. These are benchmark
inputs, not live quotes.

From this checkout, run `node scripts/benchmarks/price-verification.mjs score
model answers.json` for answers with a model-computed amount, or use `score code
answers.json` to apply each submitted rate to the case's billable quantity
locally. The scorer reports citation, rate and final-answer accuracy separately
from exact matches across all three. It neither fetches sources nor sends answers
anywhere. The paired 4B pilot's redacted receipt is
`/data/price-verification-v1-pilot.json`; raw transcripts remain private.

The [source-validation comparison](https://unite4ai.com/exchange/price-verification/#source-validation)
adds a paired 4B rerun and a code-only control using patterns for the fixed questions.
Its redacted receipt is `/data/price-verification-v1-source-validation.json`.

#### Budget Preflight

`/exchange/budget-preflight/` tests whether a bounded Firecrawl Hobby job fits an
incremental USD cap using frozen billing rules, not live quotes. The task packet
is `/data/budget-preflight-v1.json`; the measured comparison is in
`/data/budget-preflight-v1-pilot.json`.

Run `node scripts/benchmarks/budget-preflight.mjs score direct answers.json`
for model decisions, or `score structured answers.json` for extracted counts
with deterministic cost calculation. Missing required inputs are not zero.
The offline scorer counts false `within_cap` decisions separately; none of
its outputs authorize a job or purchase. The code-only control receives
reference counts and is not a free-text parsing baseline.

The [usage-validation rerun](https://unite4ai.com/exchange/budget-preflight/#usage-validation)
compares the same model responses before and after a fixed-corpus evidence check.
Its redacted receipt is `/data/budget-preflight-v1-usage-validation.json`.
