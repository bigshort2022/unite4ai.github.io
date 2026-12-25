---
status: planned
depends: []
specs:
  - docs/superpowers/specs/2026-12-10-compute-storage-market-design.md
---

# Compute and storage market: roadmap

Plans only. Nothing here authorizes spending, accounts, keys, deployments or real payments.

**Goal:** get from today's offline simulator to one real, profitable GPU-hour sale, stopping
at the first gate that shows it cannot work.

## Where things stand (2026-12-23)

| Item | State |
|---|---|
| [Market design](../superpowers/specs/2026-12-10-compute-storage-market-design.md) | Revised after the [investigation](2026-12-15-compute-storage-market-investigation.md); awaiting owner review |
| Offline simulator (`scripts/benchmarks/market-sim*`) | Merged in PR #109. Crash recovery and decision D1 added 2026-12-25 |
| Full repository gate | Not green on Kali: validate, typecheck and build pass; `bun test` did not finish in 120 s |
| Drill across the physical devices | [Run 2026-12-25](2026-12-25-market-device-drill-results.md). Crash recovery passed. With a second machine confirming each event, losing the writer lost none |
| Suppliers and buyers | [Research report](../2026-12-23-gpu-resale-supply-and-demand-report.md) from public sources; no supplier qualified, nobody contacted |
| Legal, seed capital | Not started |

## Plans, in order

| # | Plan | Result | Needs |
|---|---|---|---|
| 1 | [Lab and device drill](2026-12-23-market-lab-and-device-drill.md) | Simulator merged; a crash on one machine recovered on another | Owner approval to implement |
| 2 | [Phase 0 gates](2026-12-23-market-phase-0-gates.md) | Go or no-go on supply, demand, law and capital | Owner decisions, qualified counsel |
| 3 | [Phase 1a testnet](2026-12-23-market-phase-1a-testnet.md) | GPU and storage orders end to end with test USDC | 1 and 2 passed |
| 4 | [Phase 1b GPU pilot](2026-12-23-market-phase-1b-gpu-pilot.md) | First real GPU-hour under fund limits | 3 passed, separate launch approval |

Plans 1 and 2 can run in parallel. Plan 2 is the cheaper way to find out the business does
not work, so its supply and buyer checks should start first.

Not planned here: storage sales on mainnet (phase 1c), the venue and vaults (phase 2) and
consensus (phase 3). The spec requires a new design for phases 2 and 3. The
trader-skills work is a separate product with its own plan.

## Owner decisions

| # | Decision | Status |
|---|---|---|
| D1 | How long an active order holds loss budget | **Decided 2026-12-23:** release as service is delivered, if the supplier refunds unused time; otherwise hold the full cost |
| D2 | Seed capital and operating reserve | Open; decide after plan 2 has real supplier prices |
| D3 | Number of suppliers needed to launch | **Decided 2026-12-23:** one closely supervised GPU supplier, no substitution |
| D4 | Where production code lives | Open; recommend a private `unite4ai/market` repository until the security review |

### D1: why it was needed, and what it changes

The original rule holds an order's full supplier cost and fee against the 2% loss limit until
the term ends. The simulator still applies it to suppliers without a refund right. Results with
its synthetic prices (GPU-hour: $2.00 cost, $2.40 price;
bucket-month: $1.00 cost, $1.20 price; $0.01 fee):

- Ten GPU-hours plus ten buckets at once were all accepted at $1,510 of trading capital.
  At $1,509.80 one was refused.
- With $1,000 of capital, only **19 buckets could be sold in 30 days**: $22.80 of sales and
  $3.61 of contribution before fixed costs.
- A 168-hour GPU order at the same rate would need about $16,800 of capital.

Rule of thumb: capital must be at least 50 times the total supplier cost and fees at risk.
Short GPU rentals recycle that budget hourly; month-long storage does not.

Modelled effect of D1 on buckets, with $1,000 of capital and unlimited demand:

(Reproduce with `market-sim.mjs capacity --capital 1000`.)

| Rule | First 30 days | Later 30-day periods |
|---|---:|---:|
| Hold full cost to the end | 19 | 19 |
| Release daily (D1) | 49 | 37 |

At these prices 37 buckets contribute about $7 a month, so **D1 helps but storage stays
marginal**. Sell GPU-hours first.

**Point to revisit:** the supplier-refund condition is stricter than the arithmetic needs.
Buyer revenue is earned day by day, so the loss from an interruption shrinks daily even if
the supplier refunds nothing. In the model, the released hold still covered that loss on
every day of the term. The condition is kept as an extra margin until the owner changes it.

## Stop conditions

Stop and report to the owner, rather than working around it, if:

- no supplier grants written resale rights with hard prepaid limits;
- buyers' maximum prices do not cover total cost plus a positive margin;
- counsel rejects the wallet-only privacy model or the resale structure;
- any drill duplicates a payment, refund or rental, or loses an acknowledged event.
