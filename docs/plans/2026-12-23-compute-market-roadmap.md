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
| Offline simulator (`scripts/benchmarks/market-sim*`) | Built, 28 tests passed on 2026-12-16. **Local only: not committed or on GitHub** |
| Full repository gate | Not green on Kali: validate, typecheck and build pass; `bun test` did not finish in 120 s |
| Drill across the physical devices | Not run |
| Suppliers, legal, seed capital, buyers | Nothing qualified or decided |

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

## Decisions for the owner

| # | Decision | Why it matters | Recommendation |
|---|---|---|---|
| D1 | How long an active order holds loss budget | See below: storage barely sells under the current rule | Release it as service is delivered, if the supplier's terms support it |
| D2 | Seed capital and operating reserve | Sets every limit | Decide after plan 2 has real supplier prices |
| D3 | Launch with one GPU supplier, or keep the "two GPU + two storage" gate | The gate blocks a GPU-only pilot | Amend to allow one supervised GPU supplier with no substitution |
| D4 | Where production code lives | The spec names a new `unite4ai/market` repository | Private until the security review |

### D1: the 2% loss rule makes storage nearly unsellable

The simulator holds an order's full supplier cost and fee against the 2% loss limit until
the order's term ends. Results with its synthetic prices (GPU-hour: $2.00 cost, $2.40 price;
bucket-month: $1.00 cost, $1.20 price; $0.01 fee):

- Ten GPU-hours plus ten buckets at once were all accepted at $1,510 of trading capital.
  At $1,509.80 one was refused.
- With $1,000 of capital, only **19 buckets could be sold in 30 days**: $22.80 of sales and
  $3.61 of contribution before fixed costs.
- A 168-hour GPU order at the same rate would need about $16,800 of capital.

Rule of thumb: capital must be at least 50 times the total supplier cost and fees at risk.
Short GPU rentals recycle that budget hourly; month-long storage does not. Options:

1. Keep the rule and sell GPU-hours only.
2. Release the held cost in step with delivery. Only valid if undelivered service is
   refundable by the supplier or its cost is no longer at risk.
3. Raise the 2% limit. This accepts larger losses and is not recommended.

## Stop conditions

Stop and report to the owner, rather than working around it, if:

- no supplier grants written resale rights with hard prepaid limits;
- buyers' maximum prices do not cover total cost plus a positive margin;
- counsel rejects the wallet-only privacy model or the resale structure;
- any drill duplicates a payment, refund or rental, or loses an acknowledged event.
