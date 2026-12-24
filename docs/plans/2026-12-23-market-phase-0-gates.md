---
status: in-progress
depends: []
specs:
  - docs/superpowers/specs/2026-12-10-compute-storage-market-design.md
---

# Plan 2: phase 0 gates

**Goal:** find out, without moving money, whether Unite4AI can lawfully resell a GPU-hour at
a price a real buyer accepts and still earn a margin.

**Out of scope:** buying capacity, opening funded accounts, accepting payment, writing market
code. Contacting suppliers, buyers or counsel and submitting applications are external
actions: each needs the owner's go-ahead.

**Confidentiality:** this repository is public. Keep account balances, supplier
correspondence, buyer names, legal advice and draft applications out of it. Commit only
conclusions the owner approves for publication.

**Progress (2026-12-23):** public-source research for tasks 1 and 2 has started. No supplier
has qualified and nobody has been contacted; the owner has decided not to contact suppliers or
buyers for now. Findings: [research report](../2026-12-23-gpu-resale-supply-and-demand-report.md).

## Order of work

Tasks 1 and 2 come first because either can end the project cheaply. Task 3 can start
alongside them. Tasks 4 to 6 are worth doing only if 1 and 2 look viable.

### 1. Supply: one eligible GPU offer

- [ ] Choose one non-interruptible GPU grade that several suppliers offer.
- [ ] Review the directory's candidates that rent general GPU machines (Akash, io.net,
  Vast.ai) and at least two conventional GPU clouds. Record each requirement below as
  **yes, no or unknown**, with the source and date. Unknown counts as no.

| Requirement | Evidence needed |
|---|---|
| Resale to third parties allowed | Contract clause or written confirmation, not a marketing page |
| Strictly prepaid, no overdraft or card fallback | Billing terms, plus what happens at zero balance |
| Total cost bounded | Disk, bandwidth, minimum top-up, early termination, expired credit |
| Safe retries | Request ID or lookup that prevents a second rental after a timeout |
| Provider-side cutoff | Rental ends without our machines being online |
| Delivery evidence | Proof of the GPU model and of buyer access |
| Cleanup and privacy | Wiping, retention, and who can see the workload |
| Refunds and interruptions | What we recover if the machine fails |

- [ ] Ask suppliers the unanswered questions, after the owner approves the message.
- [ ] Leave storage suppliers until the GPU pilot has been decided. D1 leaves storage
  marginal, and D3 does not require it.

### 2. Demand and unit economics

- [ ] Write a one-paragraph offer: named GPU, one hour, USDC on Solana or Base, no account,
  automatic refund if not delivered.
- [ ] Ask at least ten prospective buyers (agent operators, researchers) for the most they
  would pay and what they use today. State that nothing is for sale. Record refusals too.
- [ ] Ask which existing account-free sellers they have tried, and why they would or would not
  choose us instead. Paying in USDC without an account is already available elsewhere.
- [ ] Collect direct supplier and existing-seller prices for the same grade at the same times.
- [ ] Put the results into a private copy of the simulator's `lab.json` and run it at low,
  middle and high capital.
- [ ] Calculate, per product: contribution after all variable costs, orders per month needed
  to cover fixed costs, and capital needed to carry them. Capital must be at least 50 times
  the supplier cost and fees at risk at one time.

**Pass:** the median buyer maximum exceeds total cost plus fees, buyers name a specific reason
to prefer us over existing sellers, and the break-even order
count is plausible given what those buyers said they use. Ten conversations can reject the
idea; they cannot prove demand.

### 3. Legal review

- [ ] Prepare a brief for qualified counsel covering: operating entity and jurisdiction,
  sale and refund terms, tax on resold services, sanctions screening, whether wallet-only
  buyers are permissible, consumer rules, acceptable use, and holding buyer USDC between
  payment and delivery.
- [ ] Ask separately about phase 2 balances and vaults, so that a problem there does not
  block a phase 1 answer.
- [ ] Record the approved answers as constraints in the spec. If counsel requires identity
  checks, that is a new owner decision on the privacy-first rule.

### 4. Threat model and signing

- [ ] Write the threat model: stolen treasury or engine key, forged payment observation,
  supplier account takeover, abusive buyer, delivery-key substitution, privacy leaks.
- [ ] Design signing so that no key on a development machine can move funds. One person
  with four devices is one operator; say so in the design.
- [ ] Define recovery from losing the iPhone or a signer without lowering the approval
  threshold.
- [ ] Obtain a quote for an external review before phase 1b.

### 5. Funding

- [ ] Re-check the grant programs in the spec against primary sources. Figures are from
  2026-12-10 and several were secondary.
- [ ] Draft the Solana Foundation convertible grant around the open-source parts: engine,
  receipt verifier and Solana payment adapter.
- [ ] Ask the owner whether equity is acceptable before drafting Base Batches or the Base
  Ecosystem Fund.
- [ ] Count no grant as capital until it has settled.

### 6. Decision paper

- [ ] One page for the owner: evidence for each gate, unknowns, the seed and reserve needed,
  D2 and D4 from the [roadmap](2026-12-23-compute-market-roadmap.md), and a go or no-go
  recommendation.

## Done when

- [ ] At least one GPU offer has every requirement at **yes** with dated evidence (D3).
- [ ] Buyer and cost evidence passes or fails task 2's test explicitly.
- [ ] Counsel has answered the phase 1 questions.
- [ ] The owner has recorded go or no-go, the seed, the reserve and the limits.
