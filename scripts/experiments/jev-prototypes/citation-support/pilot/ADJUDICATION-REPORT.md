# Citation-support pilot: human adjudication and recommendation

Adjudicated 2026-11-22 by the project owner (referee), one claim at a time. Labels: `labels/human.json`. Reproduce scores: `node score-human.mjs`.

## Executive summary

**Recommendation: do not use Jev, or the general-purpose AI, to approve directory claims. Fix the directory first, then switch to quote-anchored claims checked by simple deterministic tests. Keep Jev only as an optional, near-free first pass if the directory grows to hundreds of claims, and re-test it then.**

- **The directory needs work before PR #25 merges.** Of the 33 disputed claims, the referee found only **9 fully backed**. **21 are only partly backed and 3 omit an important condition.** Requested fixes: 17 rewordings, 8 better sources, 7 keep, 1 unspecified. 19 are flagged for deeper research.
- **Jev beat the general-purpose AI, but not by enough to trust.** Jev agreed with the referee on **15/33** and caught **10 of the 24** problem claims. The other AI agreed on 10/33 and caught **1**. But Jev **missed 14 of 24** problems (58%), so a Jev "supports" is not safe to publish on.
- **The simplest policy did better than both: "a human reviews every claim"** (24/33 agreement, all 24 problems caught, 9 unnecessary reviews). At 66 claims that's roughly an hour of review, so automation saves little at the current scale.
- **On "does the claim omit a condition?", the general-purpose AI was better** (29/33 vs Jev 18/33). Jev over-flags conditions.
- **The referee's standard is literal:** every part of a claim must appear in the official source. The referee tightened 13 of the 22 claims I recommended as fully backed, and loosened none. Both AIs, and I, were more lenient than the referee, and that gap explains most of the misses. The fix is upstream: write claims that stay close to the source's own words.

Cost was not a factor: Jev scored all 66 claims for $0.0037, about 0.25 s each.

## Scores on the 33 adjudicated claims

"Approve" means the judge answered `supports`. A claim counts as backed only if the referee chose "Fully backed".

| Judge | Agrees with referee | Problems caught (of 24) | Problems missed | Unneeded flags (of 9 good claims) |
|---|---|---|---|---|
| Jev (`jev-1.14.0`) | 15 | 10 | 14 | 4 |
| General-purpose AI (blind comparator) | 10 | 1 | 23 | 0 |
| Flag everything for human review | 24 | 24 | 0 | 9 |

| "Omits a condition?" question | Agrees with referee (of 33) |
|---|---|
| General-purpose AI | 29 |
| Jev (p ≥ 0.5) | 18 |

A crude keyword check ("are all key words of the claim in the evidence?") behaved almost exactly like "flag everything", catching 23 of 24 problems with 8 unneeded flags. It confirms that the referee's literal standard is mostly about wording.

## Options and trade-offs

| Option | What it costs | What it buys | Verdict |
|---|---|---|---|
| **A. Quote-anchored claims + deterministic checks** | One-time rewrite; each claim stores its supporting quote, source URL and a highlight link. A scheduled job checks that the URL loads on the official domain and the quote is still on the page | Matches the referee's literal standard; anyone can verify a claim in one click; catches page drift; zero running cost; not a model judgment | **Recommended** |
| B. Human reviews every claim | About an hour per 66 claims | Best accuracy at today's scale | Fine now; doesn't scale or catch drift |
| C. Jev first pass + human review | ~$0.06 per 1,000 claims | Prioritization only; misses 58% of problems | Only worth re-testing at hundreds of claims |
| D. General-purpose AI as checker | Expensive, slow | Almost nothing: caught 1 of 24 | Rejected |

## Recommended next steps

1. **Fix the 25 flagged claims in PR #25** (17 rewordings, 8 better sources) before merging. Each row below records the referee's action.
2. **Spot-check the other 33 claims.** They were never labeled. Both AIs called 24 of them supported and rated the other nine mixed or lacking context: `cow--payment-1`, `fetch-ai--payment-1` to `-3`, `io-net--product-1`, `olas--payment-3`, `render--product-1`, `uniswap--payment-2` and `x402--payment-3`. Given how strict the referee is, some will fail too.
   - *Correction, 2026-12-25:* this step originally said both AIs called all 33 supported with no evidence gap noted. The saved results and collector notes show otherwise.
   - *Follow-up, 2026-12-25:* an AI-assisted check against the live official pages found 22 backed, 10 not fully backed (the nine above except `olas--payment-3`, plus `request--payment-1` and `-2`) and one that omitted a fee split (`virtuals-acp--payment-1`). These are not referee labels and do not change the scores above.
3. **Build option A:** a `quote` and `quoteUrl` per directory claim, highlight links on the page, and a non-blocking scheduled URL-and-quote check. This also covers follow-ups 3–5 and 17.
4. **Research the 19 flagged claims** (🔎), starting with io.net earnings, Payman custody and Sablier.
5. **Scope the scorecard work separately** (follow-ups 1–2, 6–13, 15–16). It is new product work, not part of this pilot.

## Caveats

- One referee, one standard. Labels reflect a literal reading; a more lenient reviewer would score both AIs higher.
- The 33 claims are the disputed and gap-flagged half of the 66, chosen because problems were likely. The scores describe this subset, not the whole directory.
- Each form showed my recommended answer pre-selected. The referee overrode 13 of them, so anchoring was limited but not zero.
- Evidence excerpts were selected by AI collection agents from official pages retrieved 2026-11-20. One Jev model version, one run.

## Per-claim results

✓/✗ = whether the judge's approve/flag decision matched the referee's. 🔎 = flagged for deeper research.

| Claim | Human verdict | Directory action | Jev | Other AI |
|---|---|---|---|---|
| `akash--payment-2` Akash Network's current documentation describes managed account credits. | Partly backed | better-source | supports ✗ | supports ✗ |
| `akash--product-1` Akash Network provides containerized CPU/GPU infrastructure from independent providers. | Partly backed | reword | supports ✗ | supports ✗ |
| `ap2--payment-1` In Google AP2, external credentials and processors move money. | Partly backed | reword | mixed ✓ | supports ✗ |
| `ap2--payment-2` Google AP2 is not itself a payment processor. | Fully backed | keep | supports ✓ | supports ✓ |
| `ap2--product-1` Google AP2 is an authorization and evidence protocol for agent commerce. | Fully backed | keep | supports ✓ | supports ✓ |
| `bittensor--payment-1` Bittensor TAO/alpha emissions are not a universal customer-task checkout. | Partly backed | reword | not-addressed ✓ | supports ✗ |
| `bittensor--payment-2` Bittensor staking is not a universal customer-task checkout. | Partly backed | reword | not-addressed ✓ | supports ✗ |
| `cow--product-1` CoW Protocol provides intent-based token exchange through competitive solvers. | Partly backed 🔎 | reword | mixed ✓ | supports ✗ |
| `fetch-ai--product-1` Fetch.ai / ASI provides Agentverse discovery and agent interaction, including ASI:One routing. | Fully backed | keep | mixed ✗ | supports ✓ |
| `golem--product-1` Golem Network offers negotiated resource execution with documented GPU inference workloads. | Fully backed | keep | mixed ✗ | supports ✓ |
| `io-net--payment-2` io.net documents IO Coin supplier earnings. | Partly backed 🔎 | reword | not-addressed ✓ | mixed ✓ |
| `io-net--payment-3` io.net buyer IO Credits and IO Coin supplier earnings are different mechanisms. | Partly backed 🔎 | reword | supports ✗ | supports ✗ |
| `nevermined--payment-1` On Nevermined, whether cards, stablecoins or credits are used depends on the product and merchant route. | Partly backed | reword | mixed ✓ | supports ✗ |
| `olas--payment-1` Olas Mech Marketplace offers chain-specific token payment options. | Partly backed 🔎 | better-source | supports ✗ | supports ✗ |
| `olas--payment-2` Olas Mech Marketplace offers prepaid payment options. | Omits a condition 🔎 | unspecified | mixed ✓ | supports ✗ |
| `olas--product-1` Olas Mech Marketplace provides Mech-delivered tools, LLM access and other agent tasks. | Fully backed | keep | mixed ✗ | supports ✓ |
| `payman--payment-1` Payman AI's current product describes institution-held funds. | Partly backed 🔎 | reword | supports ✗ | supports ✗ |
| `payman--product-1` Payman AI provides governed banking and payment agents for financial institutions. | Omits a condition 🔎 | reword | supports ✗ | supports ✗ |
| `render--payment-1` Render Network uses Render Credits. | Partly backed 🔎 | reword | supports ✗ | supports ✗ |
| `render--payment-2` Render Network uses burn/mint economics. | Partly backed 🔎 | reword | supports ✗ | supports ✗ |
| `request--product-1` Request Network provides payment requests, invoicing links and reconciliation. | Partly backed | better-source | supports ✗ | supports ✗ |
| `sablier--payment-1` Sablier payments use contract-held tokens. | Partly backed 🔎 | reword | mixed ✓ | supports ✗ |
| `sablier--payment-2` Sablier withdrawability depends on the product, schedule and funding. | Partly backed 🔎 | reword | supports ✗ | supports ✗ |
| `sablier--product-1` Sablier provides prefunded Lockup schedules and open-ended Flow debt accrual. | Partly backed 🔎 | reword | supports ✗ | supports ✗ |
| `singularitynet--payment-1` SingularityNET documents token-funded Multi-Party Escrow channels that authorize service calls. | Partly backed 🔎 | better-source | supports ✗ | supports ✗ |
| `skyfire--payment-2` Skyfire has documented charge/settlement windows. | Fully backed 🔎 | better-source | supports ✓ | supports ✓ |
| `skyfire--product-1` Skyfire provides managed identity and payment infrastructure for buyer/seller agents. | Omits a condition 🔎 | reword | mixed ✓ | supports ✗ |
| `superfluid--payment-2` Superfluid uses solvency buffers. | Partly backed 🔎 | reword | supports ✗ | supports ✗ |
| `superfluid--product-1` Superfluid provides continuous token balance accrual through streaming agreements. | Partly backed 🔎 | better-source | supports ✗ | supports ✗ |
| `uniswap--payment-3` Uniswap's on-chain asset exchange has route-specific execution conditions. | Fully backed | keep | supports ✓ | supports ✓ |
| `uniswap--product-1` Uniswap provides token liquidity, swaps and routed asset conversion. | Partly backed 🔎 | better-source | mixed ✓ | supports ✗ |
| `vast-ai--payment-3` Vast.ai pays hosts through centralized payout processors. | Fully backed 🔎 | better-source | supports ✓ | supports ✓ |
| `x402--payment-1` x402 payments settle on-chain. | Fully backed | keep | mixed ✗ | supports ✓ |

## Follow-up requests raised during adjudication

Also in `labels/followups.json`.

1. Include cost baselines and compatibility with MLX / 64GB Mac mini for every provider.
2. Include an average price per GPU hour where published, for all providers.
3. Automated test that every directory URL is valid and on the official domain.
4. Robust URL verification.
5. Make evidence easy to verify (quote-highlight links).
6. Exchange scorecard: where it lives; metrics: market cap, asset listings, users, transaction volume/frequency by time and geography.
7. How to verify a provider's traffic/usage (private companies).
8. Look into Payman institutional funds custody claims.
9. Develop a metric-based ranking of each exchange.
10. Add a security test question to the evaluation going forward.
11. Add a score for security vulnerabilities, strengths and weaknesses per exchange.
12. A UI with in-depth, ongoing comparisons between exchanges.
13. More security tests and checks using the information we already have.
14. Persist labels and metadata in a database. JSON in git is used for now, per the project's no-server rule; SQLite is the lightweight next step if needed.
15. Most efficient way to build a catalog of verified exchange/venue metrics.
16. For special/novel protocols, write a critical review with an executive summary.
17. Verify docs, whitepapers and protocols; store them as human- and AI-readable records.
