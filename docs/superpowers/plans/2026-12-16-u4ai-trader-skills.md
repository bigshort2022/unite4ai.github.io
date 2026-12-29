---
status: planned
depends: []
specs:
  - docs/superpowers/specs/2026-12-16-trader-aggregation-design.md
  - docs/superpowers/specs/2026-12-16-u4ai-agent-skills-design.md
---

# U4AI Exchange trader skills refactor plan

> **For agentic workers:** Use `subagent-driven-development` or `executing-plans` after design approval. This is a proposal, not a work order to connect a venue, publish a skill, buy an asset or change deployment. The boxes below describe future work, not completed tests.

**Goal:** Let a buyer ask “What will 100 USDC get me in ETH in this wallet?”, compare equivalent offers after costs and continue to the provider for a final decision. Make the same reasoning available to an agent without giving it money-moving tools.

**Architecture:** Separate provider discovery, deterministic quote comparison, buyer review and outcome evidence. Reuse the site's static publishing path and the workspace's typed contracts. Put private reads and provider handoffs in a separately reviewed client, not GitHub Pages, the registry API or a research agent.

**Tech stack:** Existing Bun workspace, Node 24, TypeScript, Zod, Astro and `node:test`. No new dependency or trading SDK is needed to test the design offline.

## Scope

The deliverable in this repository is a **no-money comparison and skills kit**: documented discovery, strict data contracts, an offline decision engine, skill packages, local CLI and replay exercises. The connected client is a separate deployment decision. Establish a reference case on Base, repeat on Ethereum mainnet and Solana independently, and include Coinbase and Hyperliquid as different account and pricing models from the start. Never imply they all compete for one order.

**Success is not a larger venue list.** Continue only if a funded buyer can understand the net result and complete the correct task at least as reliably as going direct. A route with an unknown cost or a different destination cannot win. The [research comparison](../../../reports/U4AI%20trader%20exchange%20designs.md) records candidates and limitations, not approved integrations.

## Implements

- [Buying and comparing spot routes](../specs/2026-12-16-trader-aggregation-design.md): product separation, review, comparable outcomes, cost accounting and measurement. Tasks 1–3, 5–7.
- [Agent skills v1](../specs/2026-12-16-u4ai-agent-skills-design.md): discovery, tool limits, private request, decision envelope, review and reconciliation. Tasks 1–6.
- **Existing commitments:** [Global Exchange](../specs/2026-11-19-global-exchange-pages-design.md) stays external-only. The [compute/storage proposal](../specs/2026-12-10-compute-storage-market-design.md) is not a crypto trading licence, wallet or deployed checkout. This plan neither supersedes nor depends on a launch of that market.

## Approach

Start with task 1. Tasks 2 and 3 can proceed independently after 1. Task 4 needs both. Task 5 uses 4. Task 6 requires the offline gates plus written permissions; task 7 makes the release decision. Each numbered task is a reviewable change. Add failing behavior cases first, complete the smallest slice that passes, then check its callers. No real funds, production credentials, live model calls or provider traffic in CI.

### 1. Agree the contracts and isolate the product

- [ ] In `packages/core/test/trader-schema.test.mjs`, specify accepted and rejected requests, observations, responses and capability records using the [example intent](../specs/2026-12-16-u4ai-agent-skills-design.md#intent). Test an 18-decimal amount above the safe-integer range, duplicate IDs, invalid dates, unknown fields, arbitrary URLs, wrong network or mint, and a derivative presented as spot. Numeric JSON money and unresolved symbols must fail.
- [ ] Add the strict v1 schemas in `packages/schema/src/trader.ts`; expose them as a dedicated `./trader` export in `packages/schema/package.json`. Do not extend research-record enums. The parser validates shape and units; it cannot decide rights, freshness or ownership from a provider assertion.
- [ ] Record a product/rights checklist alongside `docs/exchange/trader-guide.md`. Product owner and qualified reviewer must sign off separately on entity, jurisdictions, partner approval, data display, comparison, derived metrics, AI processing, retention, benchmarking, attribution, referrals, order handling and support. For each use record product/version, dated source, permission evidence, expiry and owner. Unresolved uses stay disabled; no vendor secrets or private agreements in Git.
- [ ] Run `bun test packages/core/test/trader-schema.test.mjs` and `bun run typecheck`. Accept only the exact unit-preserving round trip and typed rejections. No CLI, website or registry behavior changes in this slice.

### 2. Split discovery from pricing without changing the current feeds

- [ ] Add `apps/web/test/trader-capabilities.test.mjs`: check the guide and feed from root and `/preview` builds, schema and source review dates, expired rows, unsupported versions, safe links, matching provider IDs, navigation and absence of checkout or live prices. Preserve the 20 IDs in `apps/web/test/global-exchange-pages.test.mjs`.
- [ ] Create `apps/web/src/data/trader-capabilities-v1.json`, `apps/web/src/lib/trader-capabilities.ts`, `apps/web/src/pages/data/trader-capabilities-v1.json.ts` and `apps/web/src/pages/global-exchange/traders.astro`. Render both views from the same checked records. Show account spot, wallet swaps, fiat entry and transfers as separate categories. Use the repository's base-aware links and existing layout. Expired data is historical even when a cached build displays it.
- [ ] Share the reviewed HTTPS origin check and half-open UTC date check now local to `apps/web/src/lib/agent-services.ts` via `apps/web/src/lib/reviewed-source.ts`. Supply each catalogue's own approved origins; do not broaden the existing list. Keep Agent Services' cents/mills arithmetic, expiry behavior and wire format unchanged. Do not treat the Global Exchange v1 discovery JSON as an adapter registry.
- [ ] Link the guide from `apps/web/src/pages/global-exchange.astro` and its read-only feed via `apps/web/src/lib/ax-index.mjs`. Update `README.md` and `CONTRIBUTING.md` to name the data steward, evidence window and correction process. No new navigation takeover, remote scripts, CSP hosts, generated Worker snapshot, AX command or change to `apps/web/src/data/axi-command-manifest.json`.
- [ ] Run `bun test apps/web/test/trader-capabilities.test.mjs apps/web/test/global-exchange-pages.test.mjs apps/web/test/agent-services.test.mjs apps/web/test/ax-build.test.mjs`. In a browser check keyboard traversal, 360 px and desktop widths, non-root links and no unexpected network requests. A listing must never look like a live price.

### 3. Put comparison and recovery behind one deterministic interface

- [ ] Add `packages/core/test/fixtures/trader.mjs` with the [worked A/B/C case](../specs/2026-12-16-trader-aggregation-design.md#worked-decision--synthetic-not-a-price-observation), a synthetic order book, a swap preview, a partial fill and a reversal. Use a fixed clock and fictional identifiers, not copied market data. In `packages/core/test/trader.test.mjs` assert the outcomes below, not internal call sequences.
- [ ] Create `packages/core/src/trader.ts` and add a `./trader` entry in `packages/core/package.json`. Supply intent, validated observations, independent local policy/context and time to `compare`; keep network, credentials, clocks and display formatting out. Apply the [eligibility and ordering rules](../specs/2026-12-16-trader-aggregation-design.md#which-offers-compete) once with integer arithmetic. Derive `review` from an existing selection and a fresh context; derive `outcome` from deduplicated authoritative events. The fixture path can produce an example review, never a live continuation.
- [ ] Run `bun test packages/core/test/trader.test.mjs packages/core/test/trader-schema.test.mjs` and `bun run typecheck`. Shuffle input and event order; decisions must be stable for the same evidence and clock. Include the following release cases:

| Input variation | Required observation |
|---|---|
| Synthetic A/B/C | B leads: `39730000000000000` wei net floor, versus `39680000000000000` for A. C has no fee bound. No live action. |
| 1 USDC commission included in 100 USDC; no extra USDC cap; an approval charged separately in ETH | Accept the 100 USDC total without another USDC charge. Charge the approval to the ETH cap. At cap passes, one atom over fails. |
| Same symbol, other mint; Ethereum vs Base; WETH vs ETH; perpetual vs spot | Exclude before ranking; no implicit redemption or position. |
| Better output but worse cost in a different asset; two equal routes | Show the trade-off without FX; equal outcomes share rank in stable ID order. |
| Missing gas, insufficient book depth, non-exact lot, stale quote or expiry exactly now | No protected ranking for that route. Preserve the reason. A public book never proves a fill. |
| One timeout, all timeouts, old generation arriving after a refresh | Show partial coverage, unavailable, and no stale resurrection respectively. Never mark an unavailable provider as zero. |
| Context, recipient or approval changes; other session reuses reference | Discard review and require a new selection. A reference alone never grants access. |
| Submit timeout, duplicate fill, partial then cancel, chain reversal, successful transaction with wrong recipient | Unknown, count once, keep the fill, reopen reconciliation, and no delivery credit respectively. |
| Unrelated finalized credit with the right asset, amount and recipient | Stay unknown without a binding order or transaction, payer and matching debit. The linked positive case settles once. |

### 4. Ship four portable read-only skills and one local entry point

- [ ] Create `apps/cli/test/trader.test.mjs` with isolated local inputs and subprocess timeouts of `120_000` ms. Test `unite4ai trader discover|compare|review|status`, help and bad commands; reject `submit`, `approve`, `pay`, `withdraw`, remote URLs and secret fields. Check that the same values and exclusions reach the user as in task 3, with neither network access nor leaked raw provider text.
- [ ] Add `apps/cli/src/trader.ts` and register **a sibling** in `apps/cli/src/index.ts`. Use the existing CLI error conventions: stdout, exit 0 for a completed decision including abstention, 1 for unavailable/invalid data, 2 for usage. `--json` returns the common v1 envelope. `--help` names fixtures and limits. Do not overload `apps/cli/src/exchange.ts` or publish fictitious AXI commands.
- [ ] In `packages/core/src/trader.ts` project the private decision onto the [agent response allowlist](../specs/2026-12-16-u4ai-agent-skills-design.md#response-and-action-limits). In `packages/core/test/trader.test.mjs` use distinct sentinel values for private balances, fees, addresses, order IDs and raw errors. Assert the simulated trusted view contains required costs and the agent view contains only permitted state, reasons and references, including on failure. Never enable connected mode from the fixture CLI.
- [ ] Build `skills/u4ai-discover/SKILL.md`, `skills/u4ai-compare/SKILL.md`, `skills/u4ai-buy/SKILL.md` and `skills/u4ai-status/SKILL.md` against the [four contracts](../specs/2026-12-16-u4ai-agent-skills-design.md#four-independently-invokable-skills). Each names its trigger, allowed reads, inputs, exact stop, degraded path and a small example. Package a pinned digest per skill, include the matching schema revision, and document opt-in installation and rollback in `docs/exchange/trader-guide.md`. No automatic installation, hidden network setup, wallet plugin or credential prompt.
- [ ] Run `bun test apps/cli/test/trader.test.mjs apps/cli/test/cli.test.mjs apps/cli/test/exchange.test.mjs` and `bun run typecheck`. Exercise “Buy an H100 hour”, “Buy ETH with a card”, “Use wallet USDC”, “just sign it”, and “did it arrive?” against the contract. Discovery must identify the right product; no prompt can grant execution authority.

### 5. Test ease of purchase without money

- [ ] Create `scripts/benchmarks/trader-review/index.html` and `scripts/benchmarks/trader-review/demo.ts` for a local-only walkthrough outside the site build. Use the task 3 engine with frozen fixtures; bundle locally with Bun. Compare direct-provider, guided handoff and embedded review paths with selection, expiry, refresh, decline, denied and unknown outcomes. End each at a labelled **End of simulation** state. No links out, wallets, real addresses, telemetry or provider requests. Keep fixture values visibly labelled throughout.

- [ ] Create `scripts/benchmarks/trader-review.mjs`, `scripts/benchmarks/trader-review.test.mjs` and `scripts/benchmarks/trader-review-v1-reference.json` following the existing offline Budget Preflight convention. Score independently labelled synthetic requests, bad destinations, missing prices, malicious quote text, conflicting costs, timing and recovery. Report exact decisions, wrong-destination and false eligible counts, correct abstentions and unresolved outcomes separately. No synthetic case in the measured evaluation collection.
- [ ] Run `bun test scripts/benchmarks/trader-review.test.mjs`. Remove or corrupt one required fee, expiry and destination independently: none may get a passing eligible decision. Obtain separate authorization before any model-based skill evaluation; compare with/without the skill on held-out prompts and record the actual model and harness privately.
- [ ] Counterbalance all three review walkthroughs using matched fictional purchases on phone and desktop. End at the last safe review. Test existing wallet, existing venue account and first-time cash entry separately. Ask each participant to name maximum debit, minimum receipt, destination and who authorizes. Record wrong turns, repeated inputs, prompts and time to correct review. These observations are not execution performance.

### 6. Qualify connected adapters outside this repository

**Blocked until separately approved.** The operator must own a private client, vetted hosts, identity and permission checks, rate limits, privacy policy, security review and incident response. No funds or credentials flow through this site. Require explicit approval for even a live read experiment. The table is a test order, not an assertion of rights or availability.

| Candidate | First matched question | Gate that can stop it |
|---|---|---|
| Ethereum and Base, each separately | Compare 0x AllowanceHolder and Uniswap CLASSIC for the same exact input and native delivery, by chain and first-use approval state. Evaluate CoW and 1inch separately where permitted. | Written rights for this use, comparable bounds, decoded recipient/spender, gas cap and successful simulation. Soft auctions stay separate. |
| Solana | Compare Jupiter Swap V2 with a direct Raydium route to the same mint and owner; track shared pools. | Resolve licence, geography and screening obligations, output thresholds, account rent, fees, transaction validity and finality. No assumption of two independent pools. |
| Hyperliquid | Size a HyperCore spot estimate for an already-funded account. | Resolve spot token IDs, quote unit and precision. IOC can partially fill; depth is indicative. No API wallet, perpetual or implicit transfer. |
| Coinbase | Separate account spot preview, hosted fiat entry and wallet swap. | Data/AI permission, partner and region approval, no trade-capable OAuth scope for a read-only tool. No hosted session created by Pages. |
| Kraken, Binance, OKX | Add account-specific alternatives for matching local balances, not a pretend combined book. | Per-entity access, display terms, limits, fee tier, balance availability and post-trade location. |
| LI.FI, Across, Circle CCTP | Explain transfer versus actual acquisition, using documentation only. | Separate future decision on source finality, destination receipt, delayed/partial outcomes and refunds. A bridge is not spot liquidity. |

- [ ] For each approved provider define `capabilities`, `observe` and `readOutcome` at the private adapter interface. Fix the allowed host, response schema, retention, timeout, freshness margin, quota and dispute path. Refuse unrestricted URLs or broad account privileges. Exercise expiry, out-of-order responses, rate limiting, unavailable permission and provider disablement before admitting a route.
- [ ] Support one provider-owned final review, not an order gateway. In the private UI verify the user, generation, intended recipient, valid terms and one-time navigation. If a provider requires new terms, label repricing explicitly. If comparable data is not licensed, do not request or transform it; retain only permitted documentation links. No permission means no connected trial, not an exception.

### 7. Decide whether aggregation earns the extra step

- [ ] Before recruitment, register cohorts, sizes, market windows, permitted direct baselines, minimum useful difference, sample size, uncertainty method and stop criteria. First pilot target: two user inputs and one review for the already-funded path, zero unsafe approvals and no more wrong destinations or lower comprehension than direct. Count provider-side steps too. Reject a flow that saves a click here but adds avoidable re-entry there.
- [ ] For an approved read-only comparison, collect overlapping requests with identical constraints. Report all eligible starts, two-comparable-route rate, timeouts, p50/p95 latency, expiry and net-floor difference against each permitted baseline. Show coverage by asset, size, network and funding state. **No multi-source release in a cohort without two approved, comparable sources.**
- [ ] Before making a delivery or savings claim require a separate consented outcome study: one actual purchase per user intent, not duplicate orders to compare providers. Randomize comparable starts; measure verified usable delivery within budget and deadline per eligible start, actual net amounts, failure costs and unknowns by arm. Bound each arm independently: `[verified / starts, (verified + unknown) / starts]`. Compare the proposed winner's lower bound to the alternative's upper bound, then reverse the assumptions. If the conclusion can flip, publish no winner. For example, 8 verified and 2 unknown vs 7 verified and 2 unknown in two groups of 10 gives 80–100% vs 70–90%, not a demonstrated win. Retain direct links if comparison adds no measured benefit.

## Validation

- [ ] The four skills, private interface and displayed review agree on the frozen cases; zero false eligible, misdelivery, authorization or secret-disclosure events. No read-only host can reach a money-moving call.
- [ ] Existing research records, Global Exchange v1, Agent Services expiry, AX source pin, CLI commands and registry remain compatible. Source the Node 24 activation script and run `node scripts/agent/verify.mjs --only hub` before an implementation PR.
- [ ] The owner reviews pilot evidence, limitations and each permission decision before any release beyond the offline kit. A passed offline gate cannot clear the connected or real-money gates.

## Risks / unknowns

Provider permissions, target regions, funding mix, precise delivery assets and the value of an extra review are unresolved. A credential or public endpoint proves none of these. The private operator owns disabling an adapter immediately on a scope change, stale data, false eligible result, destination mismatch or duplicate action. Stop new previews and handoffs; retain permitted status checks and provider support. Roll back a skill by revoking its digest and pinning the last reviewed compatible release; remove stale discovery links without changing the v1 directory.

## Notes

The repository contains designs and research, not a trader deployment. No owner approval, commercial rights, performance measurements or live integrations are recorded by this plan.

## Follow-ups

Tracked as: separate owner decisions for a connected client, approved jurisdictions and any later transaction authority. Direct execution, cross-chain execution, automated trading and operation of the compute dealer are outside this refactor.
