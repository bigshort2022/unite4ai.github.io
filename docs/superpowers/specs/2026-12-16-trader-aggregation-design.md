# U4AI Exchange: buying and comparing spot routes

Design proposal for review, 2026-12-16 · [Refactor plan](../plans/2026-12-16-u4ai-trader-skills.md) · [Agent contract](2026-12-16-u4ai-agent-skills-design.md) · [Venue comparison and sources](../../../reports/U4AI%20trader%20exchange%20designs.md)

**Buyer question:** “For the money I already have, how much of the asset will I actually receive, where, at what cost, and who needs my approval?” Measure success against going directly to the buyer's existing provider, not by counting exchanges.

This is a proposal, not a live market, approval to trade, or a claim that any provider allows this integration. The first test uses no money. The first connected product, if approved, compares **funded, same-network, exact-input spot purchases**. Its last action is a handoff; the buyer decides and authorizes at the provider. No U4AI balance, principal trading, token, leverage, derivatives, withdrawal, bridge, order splitting or delegated signing.

## Principles

- **Match the delivery before comparing the price.** A venue credit, native ETH on Ethereum, ETH on Base, WETH and a perpetual position are five different outcomes. Never substitute one to fill an empty result.
- **One short review, not one invisible approval.** Remove repeated typing and irrelevant choices, never hide a spender, network change, charge or second authorization. An agent can prepare the same review, not accept it.
- **Rank the buyer's outcome, not the partner.** Show the covered sources, excluded routes, time and commercial conflicts. Sponsorship, referral revenue and ownership have zero ranking weight. Disclose payments and pass any unavoidable buyer charge through the cost calculation.
- **Unknown means unavailable for ranking.** No made-up fees, FX conversions, prices, liquidity, account eligibility, delivery guarantees or successful outcomes. Show useful indicative information separately.

## What changes and what does not

| Surface | Contract |
|---|---|
| [Research Exchange](2026-11-18-secure-exchange-design.md) and `unite4ai exchange` | Keep hypotheses, findings, reviews, hashes, scaffolding and publication rules. A trade is not a research record. |
| [Global Exchange](2026-11-19-global-exchange-pages-design.md) | Keep its 20 projects and v1 feed, documentation-only and external-only. Link to a separate `/global-exchange/traders/` guide and `/data/trader-capabilities-v1.json` only after review. The guide explains buying paths and shows dated examples, not a tradable price, account form, wallet connection or checkout. |
| Agent Services, [agent evidence](2026-11-22-agent-evidence-design.md) and [observed markets](2026-11-20-observed-markets-design.md) | Preserve expiry, scoring and publication semantics. Rate cards and benchmark answers never become quotes. No token-price feed in the research site. |
| [Proposed compute and storage market](2026-12-10-compute-storage-market-design.md) | Keep its separate seller, treasury, self-funded limits, supplier, legal and delivery gates. “Buy one H100 hour” means a grade, duration, provider policy, `maxTotal` and service delivery, not a token trade. Never buy USDC as a side effect of requesting compute. A transfer cannot prove a GPU worked. |
| Proposed trader client | The buyer's separately authorized client, outside the static site, owns private context, fresh provider reads and review. Providers own identity checks, authorization, execution and support. The site's registry Worker, generated snapshot, build jobs and AX prompts get no trading capabilities. |

### Choice of design

**Recommend a comparison client plus provider review.** It can compare multiple previews without holding balances. It costs an extra boundary: some providers cannot carry a quote into their UI. Label those paths **Open provider — get a new price**, not “Buy at this price.” A directory alone is cheaper but cannot answer the buyer's amount-specific question. Running a new order book or signing router could offer tighter execution control, but would require liquidity, capital, safeguarding, operational recovery and legal decisions this project has not made. Neither a grant nor a venue SDK resolves those gaps.

## The buyer journey

**Funded example:** “Use 100 USDC in my Base wallet to buy ETH here.” The private client already knows the selected wallet and network with the user's permission. No U4AI signup, deposit, account linking across venues or ticker-by-ticker search.

1. **Enter.** Show *Pay 100 USDC · Base wallet* and *Receive ETH · same wallet on Base*. With known context, asset and amount suffice. Otherwise ask only for the missing choice: e.g. “Receive ETH on Ethereum, Base or in your Coinbase account?” Show the verified network and asset identity before a ticker can be accepted. Changing either invalidates the preview. A remembered preference is not a balance or permission.
2. **Review.** On one screen, keep maximum debits by asset, expected and minimum received on success, fees including any separate native gas, destination, venue, quote age/expiry and required approvals visible. Show a short reason for the selection and the count checked. Expand alternatives for price impact, liquidity/size limits, timing, fee components, data source, route legs and exclusions. A trader may tighten the slippage or gas cap, exclude venues or pick another eligible route; each edit recomputes the review. Never raise a cap to make a route work.
3. **Continue at provider.** One explicit user action opens the reviewed destination only when permitted. Do not embed account secrets or reusable authorizations in links. If a provider cannot preserve terms, require a fresh provider review. Compare the asset, network, account, spender, charges, expiry and minimum there. A changed offer is a new decision; cancel or return to compare. Only the provider or wallet takes authorization. Declining returns to the unchanged intent, not to another venue.
4. **Track.** After return, show *Outcome unknown* until private evidence links this review to the authorized order, debit and delivery. Let the buyer resume checking without resubmission. An order accepted is not a fill; a fill in an exchange account is not a withdrawal. Show actual delivered units, destination and costs separately from the preview.

**Other starting points:**

| Buyer says | Response | Never infer |
|---|---|---|
| “Buy $100 of ETH with my card” | Show a hosted fiat on-ramp path where supported, with country, payment method, verification, full debit and delivery network checked at the provider. Otherwise show why unavailable. | That USD is USDC, identity checks can be skipped, or an exchange-book price is a card quote. |
| “Use my Coinbase balance” | Show an account-specific spot preview if permitted; label the resulting balance and any restriction. Ask separately if wallet delivery is needed. | A withdrawal, its fee, or a Coinbase wallet is included. |
| “Use USDC on Solana to get ETH on Ethereum” | Show **Cross-network transfer required**; explain the different destination and recovery risk. Offer to change the request, never route automatically. | A wrapped token, bridge or two-leg trade satisfies same-network spot. |
| “Buy SOL on Hyperliquid” | Resolve the actual spot instrument and settlement location; if absent show **No matching spot market**. | A perpetual, a similarly named token or a balance on another chain is SOL in the buyer's wallet. |
| “Rent a GPU / buy an agent service” | Select the service or grade path. Show documentation, total cost evidence and delivery criteria; retain the external service or separate dealer review. | That a posted hourly price includes disk, traffic, setup or a guaranteed result. |

No route: show the exact blocker and one reversible next step, e.g. **Gas balance unavailable — check wallet**. No account or blocked region: explain prerequisites; never suggest bypassing a restriction. Keep the primary path keyboard-operable, readable at 360 CSS pixels, with named controls, explicit units and non-color status. Do not shift the selected route during a refresh or continually announce a countdown to a screen reader. Expiry disables continuation and offers **Refresh**.

## Which offers compete

1. **Resolve the request.** Fix side, purpose, source location and account, asset identity and precision, exact total input debit, output identity and destination, deadline, allowed providers, maximum slippage and separate fee caps. Distinguish a chain's native unit, contract or mint, issuer and wrapped form. For hosted venues use venue, product ID, ledger asset and account context, not symbol alone. Nothing crosses locations to create eligibility.
2. **Collect concurrently** against one request snapshot. Each adapter declares what it can actually evidence. A book, last trade, mid, pool spot price, documentation, sandbox response, order validation or simulation alone is not a protected preview. For a book estimate walk eligible asks at the requested size, honor quantity increments and minimums, include user-specific costs if known, and label insufficient depth. Never use a top-of-book price for the entire amount or add overlapping pool liquidity across aggregators.
3. **Reject before sorting.** Require current permission to read and display, eligibility, spendable funds including gas, matching inputs and delivery, bounded fees, full-size coverage, permitted approvals, valid freshness and a provider-enforceable minimum on successful full completion. Check the slippage bound against expected output. Quotes must overlap at the comparison instant and leave time for review. Missing evidence, partial-only orders, a route that may settle another asset, a deadline mismatch or an unapproved spender disqualifies the route. Timeouts and limits stay in the coverage denominator.
4. **Normalize once.** Compare the same total debit in the input asset, *including* any input-side fee. If a venue adds a charge, obtain a smaller notional preview whose total equals that debit or keep it separate. Show expected and minimum credits after output-side fees. Count costs already included in credits or debit exactly once. Include venue, integrator, approvals, account setup or rent, network and priority fees, taxes where applicable and any transfer or redemption required for the requested delivery. Embedded spread/price impact is a disclosure, not another subtraction. Distinguish refundable locked funds from consumed fees, but require both to be available. A failed attempt may still consume network fees.
5. **Choose conservatively.** For equal input and delivery, compare `minimum credit − maximum separate nonrefundable costs paid in the output asset` in atomic units. This is a conditional net change on success, not the amount the venue promises to transfer. Show both values. Non-positive net changes are not eligible. All separate charges and locks must fit their own caps. A route dominates another only if its net change is no lower and **every** other asset's separate cost and **every** lock are no greater, with at least one strict improvement. Present incomparable trade-offs for a choice, never manufacture an exchange rate. Equal outcomes share rank; order ties by stable provider and route ID. No “best” label for one eligible source, a tie, different exposure or incomplete coverage. If a source fails, identify any leading complete preview as **among responding sources only**.
6. **Revalidate** on selection, expiry, a changed wallet, account, balance, allowance, block validity or quote terms. Invalidate the previous review, including when a better route appears, rather than silently replacing it. A missing fee is never zero. A losing route's expiry removes it from coverage; it does not extend the winner's lifetime.

### Worked decision — synthetic, not a price observation

Both previews spend exactly 100 USDC on Base for native ETH there. The wallet already has gas, capped at 0.00015 ETH. The same 50 bps slippage ceiling applies. All other costs are included; approved spenders and eligible accounts are assumed for this example only.

| Route | Expected ETH credit | Minimum ETH credit | Separate ETH fee cap | Net ETH floor on success | Result |
|---|---:|---:|---:|---:|---|
| A | 0.03990 | 0.03980 | 0.00012 | 0.03968 | Higher headline, lower net floor |
| B | 0.03987 | 0.03978 | 0.00005 | 0.03973 | Leads by 0.00005 ETH |
| C | 0.04010 | 0.04000 | unknown | — | Not ranked; ask for a complete preview |

The review says **Pay 100 USDC · Receive about 0.03987 ETH on Base · Minimum received 0.03978 ETH if filled · Gas up to 0.00005 ETH extra · Net increase at least 0.03973 ETH on success**. Show the real provider and expiry beside the figures. Do not call B globally cheapest. If B instead delivered WETH or required a new unbounded approval it would not compete.

## Measures that decide expansion

Compare on the same wallet/account profile, pair, network, size, active permissions and time window against each direct provider and the buyer's usual path. Pre-register the source list and market windows. Report each cohort separately, with counts and intervals; a successful small swap establishes nothing about larger sizes. Keep failures in the denominator and publish unavailable coverage, not just wins. Never equate a simulated advantage with delivered savings.

- **Ease:** from an already-funded context, target at most two required inputs and one review before external continuation. Count provider screens, signatures, approvals, re-entry, elapsed time, abandonment and wrong-destination choices separately through completion. Measure first-time fiat onboarding separately. A faster handoff that adds more total work is not a win.
- **Quality:** measure the fraction of requests with two comparable previews, time to first valid comparison (median and p95), expiry before review, and conditional net floor relative to the direct baseline. Separately measure delivered net change and full, partial, failed and unresolved outcomes only from authorized settlement evidence.
- **Safety:** zero false eligible decisions on the fixed negative cases, zero unapproved actions, duplicate submissions, secret disclosures or silent changes of delivery. A breach disables new handoffs for the affected integration; status and support remain available. The [plan](../plans/2026-12-16-u4ai-trader-skills.md) sets pilot gates. No performance or safety result has been measured here.
