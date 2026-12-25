# Compute and Storage Market Design

Draft revised 2026-12-16 after the [four-device investigation](../../plans/2026-12-15-compute-storage-market-investigation.md).
The investigation's line references describe the 2026-12-10 draft with the fund revision.
Only a private, zero-money simulation is authorized by this revision. The commercial
design below is conditional, not a deployed service. For Unite4AI's own market only, it supersedes:

- the **external handoff** scope decision in `2026-11-19-global-exchange-pages-design.md`
  ("Unite4AI does not custody funds, execute payments, dispatch jobs, maintain a live order
  book, or guarantee delivery");
- constraint 1 ("no running cost, ever") of `2026-11-18-secure-exchange-design.md`;
- constraints 1 (no running cost), 2 (observe, never spend) and 8 (money comes later) of
  `2026-11-20-observed-markets-design.md`;
- "Nobody pays anybody through Unite4AI" in `2026-11-22-agent-evidence-design.md`.

The research exchange (`/exchange`), the Global Exchange directory (`/global-exchange`),
Agent Services and agent evidence keep all of their rules: a static site, git as the
database, no running cost. The market is a separate system with its own running costs,
repository, keys and security review. The static site only links to it and publishes
its public feeds.

## Owner decisions

1. Unite4AI runs a market in two roles: an **exchange** (a venue where others trade) and
   a **principal dealer** that aggregates AI compute and storage and sells them on its own
   account.
2. Start with a **quoted resale offer** for GPU-hours and storage.
3. Build for **agents on Solana and Base**, including Coinbase agent tooling.
4. It is a **crypto exchange with a Hyperliquid-style back end**.
5. The dealer works **back-to-back**. It reserves its own spending capacity before
   accepting payment and buys upstream only after finality. This is not riskless: a
   refund can leave the dealer with unrecoverable supplier costs.
6. **Privacy first.**
7. The consensus chain is **chosen by available grant programs**. The section
   [Chain selection by grants](#chain-selection-by-grants) defines the method and applies
   it to today's evidence.
8. **Every limit, allotment and credit comes from the fund's own money.** The market
   runs on capital Unite4AI holds and has earned. It does not borrow or use credit
   lines. Earnings are retained so the fund compounds, and limits grow only as the fund
   does. See [The fund](#the-fund).
9. **Loss budget is released as service is delivered**, provided the supplier refunds
   unused time. Otherwise the full cost stays held until the order ends (2026-12-23).
10. **The GPU pilot may launch with one qualified GPU supplier**, closely supervised, with
    no substitution. Storage suppliers are not required for it (2026-12-23).

## Objective

First answer for a buyer: **can we deliver a named GPU-hour or storage month below
your maximum total, with a positive contribution after costs?** An estimate is not
payable. A reserved purchase fixes the price, supplier and policy; the seller owes
delivery or a refund. No automatic substitution.

Later answer, once the venue opens: the same question across many sellers, on one book.

## What "Hyperliquid-style" means here

Hyperliquid keeps its order books and balances inside one deterministic state machine.
Every action goes into one consistent order, set by HyperBFT consensus
([overview](https://hyperliquid.gitbook.io/hyperliquid-docs/hypercore/overview)). This
design keeps that property from the first day and adds consensus later.

| Hyperliquid property | Phase 1 | Later |
|---|---|---|
| One consistent order of all actions | One sequencer orders signed inputs into blocks | Phase 3: replicated BFT validator set |
| Book and balances live in the core state, not in a side database | Quotes, orders, fulfilment state and the ledger exist only in the engine state. Databases are rebuildable projections | Same |
| Signed actions | Payer signs the purchase terms separately from x402 payment authorization | Phase 2: scoped, capped and expiring agent wallets, never withdrawal |
| Per-signer nonce set: the 100 highest are kept, each within (T − 2 days, T + 1 day) | Adopted for every signed action | Same |
| Integer tick and lot sizes | Integer USDC atomic units and integer quantities | Same |
| Validator-signed withdrawals from a bridge ([USDC and legacy bridge](https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/usdc)) | No deposits. Refunds go from a treasury under policy | Phase 2: vaults on Solana and Base, M-of-N signers, a dispute window and a pause guardian. Phase 3: validators sign |
| Fully public state: every fill names its address | **Not adopted** (privacy first) | Public market data without account identifiers. Per-block state roots. Each account verifies its own state |

The last row is the deliberate difference: with Hyperliquid, anyone can replay the whole
history. Here, an account holder can verify their own history, and the public sees
aggregates and roots. [Privacy first](#privacy-first) states how that gap narrows over
time.

## Roles and conflicts of interest

- **Dealer (phase 1).** The operating entity chosen in the legal gate sells to buyers as
  principal. It is the seller of record and earns the realized spread on delivered
  service. It buys the matching capacity only after payment finality.
- **Venue (phase 2).** Third-party sellers post offers in the same standard grades. The
  dealer becomes one participant on the book.

The dealer must not use the venue against its participants. These rules are enforced in
code and stated on the market's pages:

1. Every quote and private receipt discloses dealer participation. Public reports
   separate dealer activity from third-party totals subject to cohort suppression.
2. The dealer's account has no permission any other account lacks. It gets the same API,
   the same data and the same fees, and it never sees another participant's open orders
   beyond public market data. Venue operator keys and dealer keys are held by different
   people.
3. The Global Exchange directory lists the market as an entry labelled **operated by
   Unite4AI**. It is never ranked or featured above other entries.
4. Any research-exchange record, observation or forecast about a marketplace that
   competes with the market carries a conflict-of-interest note. If Unite4AI paid for the
   work, its `funded_by` field says so.

## Products (phase 1)

Separate the **grade** (versioned technical requirements) from an **offer** (grade,
named provider, exact region, data policy digest, duration, price and expiry).
Changing provider or policy always requires a fresh buyer decision.

### GPU-hours

- **Grade fields:** GPU model, memory per GPU, GPUs per instance, interconnect, vCPU, RAM,
  local disk and region class (continent).
  Only non-interruptible upstream capacity is eligible. Example grade ID:
  `gpu/h100-sxm-80gb/x1/eu`.
- **Quantity:** one instance × 1–168 whole hours. Require allocation evidence and
  buyer-verifiable access within 15 minutes of payment finality. Start the rental at
  verified readiness; require a provider-side cutoff independent of our machines.
- **Delivery:** the instance accepts the buyer's SSH public key. Its address and any
  credentials are returned sealed to the buyer's key (see [Privacy first](#privacy-first)).
- **Extension:** the buyer requests a new quote before the end time. There is no automatic
  renewal.
- **End:** the instance is terminated at the end time. The upstream provider's
  disk-wiping policy is shown in the quote.

### Storage-months

- **Grade fields:** S3-compatible object storage, region class, documented durability
  and availability (not measurements), and hard byte, request and egress allowances.
- **Quantity:** quota in whole GB (10 GB to 10 TB) × whole months (1 to 12), prepaid.
- **Delivery:** a bucket and a key scoped to that bucket, sealed to the buyer's key. Data
  flows directly between buyer and upstream; Unite4AI runs no proxy.
- **Quota:** provider-enforced ceilings before writes, reads and charges, including
  during grace. Meter polling is reconciliation only. Reject unbounded spending.
- **End:** the bucket is read-only for a 7-day grace period, then deleted through the
  upstream API. Fund grace in advance. Confirm deletion of versions and incomplete
  uploads, document backup retention and retain the cleanup evidence.

### Not in phase 1

Interruptible capacity, multi-node clusters, GPU terms over 7 days, block storage, managed
inference, and any derivative.

## Supply aggregation

One adapter per upstream provider, all with the same interface:

| Call | Returns |
|---|---|
| `catalog()` | Offers translated into grades, with the upstream price and availability |
| `cost(grade, quantity, duration)` | Current upstream cost, or unavailable |
| `provision(orderId, params)` | Upstream reference. Idempotent by `orderId` |
| `status(ref)` | Upstream state, plus our reachability probe for GPU instances |
| `extend(ref, until)`, `terminate(ref)` | Upstream confirmation |
| `usage(ref)` | Metered usage (storage bytes, egress) |
| `invoiceLines(period)` | Upstream charges, for reconciliation |

**Eligibility.** Record dated evidence for the exact resale product. A listing,
provider badge or API is not approval. Require all of the following:

1. explicit contractual authority to resell the service to the intended users;
2. idempotent provisioning, lookup after timeout, allocation evidence, native expiry,
   termination and verified cleanup (including any separately billed disk);
3. its billing data is enough to reconcile against the ledger;
4. hard limits on all billable resources, including storage requests and egress;
   bucket-scoped revocable credentials and enforceable read-only grace for storage;
5. strictly prepaid terms, no overdraft, card fallback or post-paid exposure;
6. documented privacy, wiping, refund and abuse policies, and bounded all-in cost
   including minimum top-ups, termination, support and nonrecoverable charges.

The directory's compute markets (Akash, io.net, Vast.ai, among others) and conventional
clouds are candidates; none is assumed eligible. The supervised GPU pilot (phase 1b) needs
one eligible GPU upstream. If that supplier fails, sales stop and buyers are refunded.
Unsupervised or larger-scale GPU sales need a second eligible GPU upstream, and storage
sales (phase 1c) need two eligible storage upstreams.

**How back-to-back pricing works:**

1. Compare dated direct and dealer prices against a nonbinding buyer ceiling.
   Decline missing evidence, nonpositive contribution or unbounded exposure.
2. Reserve for one named offer before issuing a 60-second authorization window.
   Repricing cannot exceed the approved maximum supplier cost or buyer total.
3. After finality, provision only against that reservation. On an uncertain response,
   look up the original operation before retrying. Never switch suppliers.
4. If unavailable or over budget, owe a full refund. A new supplier needs a new
   purchase. Track any orphaned resource separately until teardown is confirmed.

**Spread.** The maximum spread per product is published. Each month, the realised
average spread per grade is published with its order count. Quotes show the price and the
upstream provider, not the upstream cost.

**Capital at risk.** At admission, reserve the entire worst-case unrecoverable cost and
fees, not just repricing or expected loss. Release follows [Risk controls](#risk-controls).

## Architecture

```mermaid
flowchart LR
  subgraph Clients
    A[Agents: x402 clients on Base or Solana, MCP]
    H[Humans: market app]
  end
  A --> G[Gateway: HTTP, x402, MCP, WebSocket]
  H --> G
  G -->|signed inputs| S[Sequencer]
  F[x402 facilitator] -->|settlement result| O[Observers]
  CW[Chain watchers: Base, Solana] --> O
  O -->|signed inputs| S
  W[Fulfilment workers: one per upstream adapter] -->|signed inputs| S
  S --> E[Engine: deterministic state machine]
  E --> L[(Block log and snapshots, replicated)]
  L --> P[(Projections: read API, feeds)]
  P --> G
  E -->|refund instructions| T[Treasury signers]
  T --> CH[Base and Solana USDC]
  W <--> U[Upstream providers]
```

| Component | Responsibility | Language | Trust |
|---|---|---|---|
| Engine | `apply(state, block) -> (state, events)`. Integer arithmetic, ordered maps, no clock, no randomness, no I/O | Rust library | The only authority on state |
| Sequencer | Checks authority, orders inputs including durable timers, targets 250 ms batches, acknowledges only after durable replicated commit | Rust service | Single fenced writer and block-signing key |
| Block log | Append-only, hash-chained blocks plus periodic snapshots. Replicated to a second region and to object storage | — | Integrity is checked on every restart by replay |
| Gateway | Public API, x402 resource server (official x402 and CDP SDKs), MCP server, WebSocket streams, rate limits | TypeScript (Bun, Hono) | No keys that move funds |
| Observers | Turn facilitator settlements and finalized chain events into signed inputs | TypeScript | Each observer key may submit only its own input types |
| Fulfilment workers | Run the adapters and report upstream state changes as signed inputs | TypeScript | Hold upstream API credentials. No fund-moving keys |
| Projections | Postgres read models for the API and feeds | — | Never authoritative. Rebuilt from the log |
| Treasury | Refunds from hot wallets under policy: destination must be the original payer, with per-transaction and daily caps. Reserves sit in multisig (Safe on Base, Squads on Solana) | — | Separate signers and hosts |
| Market app | Wallet connection, quotes, orders, receipts. Separate origin from the static site | TypeScript | No analytics, no third-party scripts |

**Determinism rule.** Everything non-deterministic (clocks, chains, upstream APIs,
facilitator responses) happens outside the engine and enters only as a signed input in a
block. Block time is the timestamp the sequencer assigns. Given the same log, the engine
produces the same state root on any machine.

**Block header:** height, previous hash, timestamp, input root, state root and signature.
Commit balances, reservations, nonces, limits, timers, operation references and an
append-only history of closed-order and refund receipt digests. Verify inclusion
against authenticated historical headers and the signing key valid at that height.

**Recovery:** fence the former writer and dispatch workers before promotion. Restore
the last acknowledged journal and encrypted delivery material, verify roots and
reconcile all uncertain external operations by stable ID before resuming. If fencing
or coverage cannot be proved, do not promote. Deadlines need durable wakeups even
with no client traffic. An outage does not extend a lease or erase a refund.

**Accounts** are CAIP-10 addresses (`eip155:8453:0x…`, `solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp:…`).
Base signatures use EIP-712 typed data. Solana signatures are ed25519 over a canonical,
versioned, length-prefixed encoding with one schema per action type. An account settles
only on its own chain; bridging is out of scope.

**Inputs:**

| Input | Signed by | Phase |
|---|---|---|
| `reserve` (purchase ID, terms digest, payer approval, evidence and limit snapshot) | Gateway and payer | 1 |
| `payment` (purchase ID, transfer identity, inclusion time, pending/final/reversed) | Observer | 1 |
| `fulfilment` (purchase ID, provider operation ID, state, evidence hash) | Fulfilment worker | 1 |
| `refund` (payment ID, operation ID, amount, due/broadcast/confirmed, transfer reference) | Treasury or observer for its own stage | 1 |
| `tick`, `reconcile` (deadlines, balances and quotas) | Scheduler or observer | 1 |
| `halt` / `resume` | Operator multisig | 1 |
| `placeOrder`, `cancel`; `approveAgent` and `withdraw` require the owner | Account or scoped agent for trading only | 2 |
| `depositFinalized` | Observer | 2 |

**Ledger.** Double-entry, in USDC atomic units. Accounts include:
- buyer balances and order escrow;
- unearned revenue: payments for time or storage not yet delivered;
- earned revenue, upstream payables, refunds payable and fees;
- the fund's two sleeves, trading capital and operating reserve.

Debits equal credits per asset. Reconcile external balances to recorded flows;
internal releases, transfers and closing entries create no money. On mismatch
halt admission and keep liabilities visible.

## Payment and settlement

### Phase 1: one x402 payment per order

1. `GET /v1/quote` is nonbinding. `POST /v1/orders` first records a unique purchase
   ID and atomically reserves all limits. Payer authorization binds the ID, grade,
   quantity, term, offer and policy digest, chain, token, payee, total, expiry and
   SSH/delivery keys. Never permit a changed body on retry.
2. Only then return `402` for that chain's exact USDC amount. Use the screened
   [CDP facilitator](https://docs.cdp.coinbase.com/x402/seller/facilitator) and
   [upfront settlement](https://docs.x402.org/schemes/exact.md) before dispatch.
   Stop new purchases if screening is unavailable. A [payment identifier](https://docs.x402.org/extensions/payment-identifier.md)
   helps retries but is neither payer consent nor the authoritative payment ledger.
3. Record every transfer once by network, transaction and log/instruction index.
   The eligibility clock is canonical inclusion in `[issued, expires)`, not observer
   arrival or finalization. A pending transfer keeps its hold; release an unused hold
   only after a reconciled cutoff. Reversals never provision. Wait for Base L1 batch
   finality or Solana `finalized` before spending. Disclose the [Base wait](https://docs.base.org/specifications/transactions/transaction-finality)
   separately from the quote window and provisioning deadline.
4. Only one eligible finalized payment can fund a purchase. Unmatched, late and
   extra finalized transfers remain liabilities with their own payment IDs, even
   without an order. Return verified funds to the original payer on the same chain;
   reconcile uncertain or blocked returns instead of losing the obligation.
5. For failure, record refund due immediately. Target broadcast within 15 minutes
   of the obligation, report confirmation separately. Persist the intent before
   sending; check its outcome before retry. Never refund more than the unearned
   balance or spend a refund as trading capital.

Halt new purchases on missing or conflicting exchange-rate evidence or a USDC/USD
deviation above 1%. Test networks, only after approval, are Base Sepolia and Solana Devnet.

### Phase 2: accounts, vaults and withdrawals

1. Buyers and sellers deposit USDC into a vault: a Solana program on Solana, a contract on
   Base. Balances let orders rest on the book without one chain payment per order.
2. A withdrawal is an account-signed action. The engine debits it.
3. M-of-N withdrawal signers submit it to the vault. It executes after a dispute window,
   during which a pause guardian can stop the vault.
4. Until phase 3, all the signers are Unite4AI's. **That is custody**, and the market's
   pages say so.
5. Each vault is externally audited before it holds mainnet funds.

## Privacy first

Privacy here means collecting the minimum data, keeping it for the shortest time, and
never holding a buyer's data or keys. It does not mean being invisible on a public chain,
or exempt from sanctions screening.

| Data | Rule |
|---|---|
| Identity | No account, name, email or phone. An account is a wallet address |
| Sanctions screening | The only identity check, by address: the facilitator screens x402 payers. In phase 2, a screening provider checks deposit and withdrawal addresses |
| On-chain payments | Public payer, recipient, amount and time can link rare orders. Fresh addresses do not guarantee unlinkability. |
| Delivery secrets | Sealed to the buyer's public key (X25519 sealed box), or the buyer's SSH public key is injected. Storage keys are generated, sealed, and the plaintext is discarded from memory. Ciphertext is kept for the order term plus 30 days, then only its hash |
| Workloads and stored data | Unite4AI never logs into a buyer instance, installs agents on it, or reads stored objects. The upstream provider can: each quote names it and links its data policy. Client-side encryption is recommended for storage. Confidential computing is not claimed |
| Request logs | Raw IP addresses are dropped after 72 hours. No third-party analytics, tracking or fingerprinting |
| Public data | Delayed weekly aggregates only, no individual prints. Suppress groups below ten distinct payers and complementary totals revealing suppressed groups. Check linkage before release. |
| Own-account proof | Authenticate order, status and receipt access. Provide event inclusion proofs including after close. A proof attests to recorded history, not service quality. |
| Legal requests | Counted and published in a periodic transparency report |

**The verification gap.** The public cannot replay the full log as it can on Hyperliquid.
Two steps narrow the gap:
- **Phase 2:** an independent auditor runs a full replica of the log under a
  confidentiality agreement and publishes whether replayed roots match the published ones.
- **Phase 3:** the engine's Rust core runs inside a zkVM, so each block's transition is
  publicly provable without disclosing accounts. This step is adopted only if proving
  costs fit within the throughput the venue needs.

## Execution tracking

Every order is a state machine inside the engine. Each transition is an input carrying an
evidence hash, such as a hash of the upstream API response or of our probe result.

```mermaid
stateDiagram-v2
  [*] --> Reserved
  Reserved --> Pending: transfer seen
  Reserved --> Expired: reconciled cutoff
  Pending --> Reversed
  Pending --> Paid: eligible final payment
  Pending --> RefundDue: late or unmatched final payment
  Paid --> Provisioning
  Provisioning --> Active: allocation and access verified
  Provisioning --> RefundDue: unavailable or deadline missed
  Active --> RefundDue: undelivered remainder
  Active --> Grace: storage term ends
  Grace --> Ended: deletion verified
  Active --> Ended: GPU termination verified
  RefundDue --> Broadcast
  Broadcast --> Refunded: confirmed
  Refunded --> [*]
  Ended --> [*]
```

**GPU monitoring.** Poll every 60 seconds. TCP reachability alone proves neither
allocation nor access. Do not log in. Track interruption evidence, refund unused
time and verify teardown independently of payment status.

**Storage tracking.**
- **Usage:** polled daily.
- **At quota:** the provider prevents overage immediately. Extra quota requires a
  separate authorized purchase.
- **End of term:** grace and deletion run on timers, and each step is recorded.

**Receipts.** Every order has a receipt signed by the engine key. It records the grade,
quantity, price, upstream provider, every state transition with its block height,
refunds with transaction hashes, and the inclusion proof. A receipt is Unite4AI's
attestation. It is not independent proof of delivery, and it says so.

**Public execution statistics.** Weekly, per grade and per upstream provider:
- order count;
- the share provisioned within the deadline;
- median time to provision;
- interruptions, refunds and median refund time;
- uptime as our probes observed it.

Every figure carries its denominator and is labelled **operator-reported by Unite4AI, an
interested party**. Missing measurements stay missing.

**Reconciliation.**
- **Hourly:** treasury balances on chain against the ledger.
- **Daily:** upstream invoice lines against ledger payables.
- **Before admission:** refresh provider balances and quotas independently of invoices.
  Any unexplained mismatch or missing coverage halts new exposure until reconciled.

## The fund

The market spends only money in its own accounts. Every limit below is a fraction of
what the fund holds, recomputed in every block. Nothing is borrowed.

**Sources of capital:**
- the owner's seed, an amount set at the phase 0 gate;
- retained earnings;
- grants or investment, only once the money has settled in the treasury. Promised money
  counts for nothing.

**What is not fund money:**
- buyer payments for undelivered orders;
- phase 2 deposits and seller bonds;
- anything held for someone else.

Customer money is tracked in separate ledger accounts and never sizes a limit.

**No credit in any direction:**
- **Unite4AI as borrower:** no loans, credit lines or margin.
- **Upstream providers:** prepaid credits only, bought from the fund. No post-paid terms.
- **Buyers:** they prepay every order. No buyer credit.

**Two sleeves:**
- **Operating reserve (R)** pays running costs: hosts, database, facilitator fees and
  audits. Start with three months of documented budget; then use three months of
  trailing costs. No admission below the approved reserve target.
- **Trading capital (C)** pays for upstream float and absorbs dealer losses. All trading
  limits are fractions of C.

**Measuring C, every block, in USDC atomic units:**
1. Start with finalized dealer USDC by chain, excluding segregated receipts, vaults,
   bonds, reserve and other restricted amounts. If starting from gross treasury
   balances, subtract those claims exactly once.
2. Add 90% of fresh, usable, purchased provider balances, rounded down. Over two
   hours old means zero. Exclude promotional, expired and unverified credits.
3. Deduct uncovered payables and losses once. This valuation is not a spend limit:
   credits at A cannot fund B, and a Solana balance cannot pay a Base fee.

**Revenue is earned only as it is delivered:**
- GPU revenue is earned per delivered hour;
- storage revenue is earned per delivered day.

A payment for undelivered time remains a liability, so C grows only by spread that has
been earned.

**Compounding.** Record delivered revenue, supplier costs and fees once. Close each
UTC day by allocating positive net earnings first to any reserve shortfall. The
remainder is already reflected in C; never add it again. No distributions. Adjust
the high-water mark for external contributions so they are not reported as profit.

Because the trading limits scale with C, retained earnings raise the next day's
capacity, and with it the earnings capacity. Growth is bounded by real demand and by the
daily turnover cap. This spec forecasts no growth rate.

Idle capital stays in USDC in the treasury. Putting it to work for yield adds
counterparty risk and needs a separate owner decision.

**Shortfalls:**
- If R cannot cover next month's running costs, the market drops to its minimum footprint
  and the owner decides whether to add seed capital.
- R is never refilled from C.

**Public fund statement.** Each week the market publishes:
- C, R and the high-water mark;
- the limits in force;
- the treasury addresses, so the on-chain part can be checked.

Privacy first protects buyers, not the fund.

## Risk controls

Limits are fractions of trading capital C. They are recomputed in every block and rounded
down to whole USDC atomic units. A fraction changes only through the operator multisig,
backed by an owner decision recorded in this spec.

| Limit | Fraction of C |
|---|---|
| Maximum single order | 5% |
| New order notional, rolling 24 hours, all buyers | 50% |
| Open (undelivered) order notional, all buyers | 100% |
| New order notional per payer address, rolling 24 hours | 20% |
| Upstream prepaid float, all upstreams | 50% |
| Upstream prepaid float plus in-flight orders, per upstream | 25% |
| Realized losses over 24 hours plus reserved worst-case principal loss and fees | 2% |
| Phase 2: dealer's resting quotes on the venue | 50% |

**Admission.** Atomically check every limit including outstanding holds before
issuing payment terms. Lock provider-specific prepaid cost and quota, worst-case
loss and same-chain transfer fees. Segregate each incoming payment in full for
its own potential refund. Reserve open notional until delivered; amortize by
completed service units. Storage grace still holds quota. Unknown inputs or
zero eligible capital mean zero new spending. An admission stop never cancels
outstanding duties.

**Releasing loss budget.** If the supplier contractually refunds unused service, release
the held supplier cost in proportion to completed units: hours for GPU, days for storage.
Round the remaining hold up. The network fee stays held until the order closes. Without
that refund right, hold the full cost until the order ends. On interruption, book the
actual loss at once and release the rest of the hold only after the supplier's refund is
confirmed.

**Drawdown brake:** at or below 90% of peak halve limits; above 90% recover
automatically unless latched. At or below 80% latch a hard stop. Recovery
requires reconciled balances above 80% and explicit multisig review and resume.

**Floor.** Do not offer a grade if the smallest all-in sale exceeds the current
single-order cap, even when its raw upstream cost fits.

Quotes are valid for 60 seconds. Per-address limits are easy to evade with new wallets;
the global fractions are the real backstop.

The `halt` input stops new quotes. Active orders, refunds and reconciliation continue.

**Abuse.** The acceptable-use policy is part of the sale terms. A credible abuse report
from an upstream provider terminates the instance or key. The terms state whether the
remainder is refunded. One abusive buyer can get Unite4AI's upstream account banned for
everyone. The mitigations are per-buyer upstream sub-accounts where a provider offers
them, the caps above, and more than one upstream per grade.

## Agent interfaces

- **HTTP API with x402**, as in [Payment and settlement](#payment-and-settlement), with an
  OpenAPI description. Any x402 client on Base or Solana can buy, including agents using
  [CDP Server Wallets](https://www.coinbase.com/developer-platform/discover/launches/cdp-server-wallets-ga),
  which cover both EVM and Solana.
- **MCP server.** Tools: `list_grades`, `get_quote`, `buy`, `order_status`,
  `get_receipt`, `verify_receipt`. `buy` returns the x402 payment requirements. The
  agent's own wallet tooling pays; Unite4AI never holds an agent's keys.
- **WebSocket:** quote and order-status streams.
- **Discovery:** the x402 Bazaar indexes an endpoint that advertises Bazaar metadata
  after the facilitator settles a payment for it. Once the market launches, the static
  site's `llms.txt` and AX index link to the market documentation.
- **Agent safety:**
  - every quote request carries `maxTotal`;
  - quotes are read-only, and nothing is bought without a payment;
  - in phase 2, agent wallets have a scope, a spend cap and an expiry, and can never
    withdraw.
- **Base attribution:** settlements carry a registered Base Builder Code through the
  facilitator's `builder-code` extension. Base usage then counts towards Base programs.

## Chain selection by grants

**Gates.** A chain qualifies for settlement or consensus only if:
- native USDC is available on it;
- an x402 facilitator supports it;
- the engine's Rust code can run or verify on it.

**Ranking.** Qualifying chains are ranked, in this order, by:
1. evidence of agent payment demand;
2. grant fit: non-dilutive amount, and whether the program funds an exchange;
3. privacy primitives;
4. a credible path to independent validators.

The scorecard is re-run with fresh sources at every phase gate.

Evidence checked 2026-12-10:

| Ecosystem | What is offered | Fit | Evidence |
|---|---|---|---|
| Solana Foundation | Milestone grants for public goods; milestone-based convertible grants for public goods with a commercial component; RFPs. Superteam microgrants (about $10k, emerging markets). Colosseum hackathons leading to accelerator pre-seed | Good. A commercial exchange fits convertible grants; the open-source engine, verifier and Solana x402 adapter are the public good | Primary: [solana.org/grants-funding](https://solana.org/grants-funding) |
| Base | Ecosystem Fund: pre-seed and seed investment with Coinbase Ventures; trading, payments and AI agents are named. Base Batches: accelerator with a $100k investment. Builder Grant Program: up to $5,000, needs a live product, a Base contract address and usage | Good, but mostly equity. The Builder Grant needs a Base contract, which first exists with the phase 2 vault | Primary: [Base Ecosystem Fund](https://docs.base.org/get-started/base-ecosystem-fund). Secondary for the Builder Grant: [web3grant.com](https://www.web3grant.com/grants/base-builder-grants) |
| Arbitrum | Trailblazer: up to $10k per project, needs an agent already launched on Arbitrum | Weak. Not a target chain | Secondary |
| Avalanche | Retro9000 (L1 builders) winding down since 2026-07-16, successor not detailed. infraBUIDL(AI) (up to $15M, 2025), current status unverified | Weak until a successor program is published | Secondary report of a Foundation post |
| Hyperliquid | The only 2026 program found was about $10M in USDH-to-USDC migration grants. No general builder grants found | None | Secondary |
| Privacy chains | Aleo (up to $100k), Aztec requests for grant proposals, Oasis Sapphire (has funded a confidential DEX), Zcash Community Grants | Phase 3 candidates for private settlement. No agent payment demand comparable to Base or Solana yet | Mostly secondary |

**Conclusion.**
- **No program pays to build or operate our own L1.** The non-dilutive grants found are
  $100k or less; larger sums are equity (Base Ecosystem Fund) or convertible (Solana
  Foundation).
- **Solana and Base already lead.** They are the two ecosystems with both agent payment
  activity and agent-focused funding, and they are the settlement chains anyway.

**What follows:**
- **Phases 1–2:** no chain of our own. The engine stays chain-agnostic.
- **Phase 0 applications:**
  - Solana Foundation convertible grant. Milestones: the open-source engine, the receipt
    verifier, Solana x402 delivery.
  - Base Batches or the Ecosystem Fund, if the owner accepts equity.
- **After the phase 2 vault:** the Base Builder Grant.
- **Phase 3:** re-run the scorecard over the appchain frameworks (an Avalanche L1, an OP
  Stack chain, an Arbitrum Orbit chain, a CometBFT chain, an SVM appchain) and the privacy
  chains, with whatever grants exist then.

## Zero-money lab

Run `node scripts/benchmarks/market-sim.mjs` from this checkout. No account,
credentials, network, external writes to services, supplier calls, testnet or real
payments. All figures are synthetic micro-USDC (1 USDC = 1,000,000 units).
For sensitivity analysis copy `scripts/benchmarks/market-sim/lab.json` and pass
`--inputs FILE` to `run` or `stress`; never include identifiers or secrets.

```
node scripts/benchmarks/market-sim.mjs run --journal demo.jsonl
node scripts/benchmarks/market-sim.mjs stress --journal load.jsonl
node scripts/benchmarks/market-sim.mjs replay load.jsonl
node scripts/benchmarks/market-sim.mjs run --journal a.jsonl --stop-after refund-broadcast
node scripts/benchmarks/market-sim.mjs resume a.jsonl --journal b.jsonl
node scripts/benchmarks/market-sim.mjs stress --realtime --journal hour.jsonl
node scripts/benchmarks/market-sim.mjs capacity --capital 1000
```

Use a new path. Keep the original root separately; replay verifies internal
consistency, not authenticity against an attacker who rewrites the entire file.
The mini is the private writer, M5 the buyer and restore rehearsal host, Kali a
keyless x64 replay client. The iPhone is for discretionary review only; no
routine timer or refund may depend on it. These are roles, not independent
operators or regions. Never store production signing keys on development hosts.

The lab models one named hour and a 30-day bucket plus seven days of grace.
Use a virtual clock, deterministic state digests, synthetic intent bindings
and a single local journal, not live wallet signatures or distributed consensus.
Exercise settlement before and after expiry, duplicate events, supplier timeout,
refund broadcast recovery and idle cleanup. Stress: ten GPU leases, ten buckets,
ten read-only quotes per second for an accelerated hour. Report measured local
resource use separately from simulated time. Reopening the journal models a lost
writer; it does not prove regional failover. Require matching roots, no lost
acknowledgments, duplicate effects, unresolved payments or abandoned resources.

**Reading results.** `run` includes an intentionally missed storage deadline and
a charged late allocation, so a negative `net` and one missed deadline are expected
with the supplied fixture. `stress` models successful delivery. Both return JSON:
`net` is earned less supplier costs and fees, before fixed overhead, not a forecast.
`closingCapital` discounts remaining prepaid credit, so its change is not profit.
`outstanding`, `unresolved` and the difference between `allocations` and `cleaned`
must be zero. Check `peakActive` and `rejected` before interpreting any custom run.
The summary reports local elapsed time and peak process memory, not a public SLA.

Inputs describe two synthetic suppliers (one per product, not launch qualification).
`cash` is unrestricted per network; `reserve` and `reserveTarget` are separate.
Supplier `credit` is prepaid face value, `quota` in instances or GB, `eligible`
and `bounded` are assumed rights and cost controls. Offers set `units`, all-in
supplier `cost`, separate per-outcome `fee`, resale `price` and buyer `maxTotal`.
Use integers only. State roots use the exact serialized field order. Finality,
hourly supplier refresh and cleanup evidence are simulated, not independent checks.
`refundsUnused` states whether the supplier refunds unused service; it is false in the
supplied inputs because no supplier has confirmed it.

**Crash and resume.** `--stop-after` kills the process at one of three points. A journal keeps
its last acknowledged position in `FILE.ack` and the simulated supplier and chain effects in
`FILE.outside`. `resume` needs both. It continues in a new file under a higher writer
generation and looks up each outside effect before repeating it. On one file system the old
writer is fenced automatically.

**Second machine.** `--follower COMMAND` starts `follow` on another machine, for example over SSH.
An event is then acknowledged only after both machines have stored it, and resuming from the
follower's copy stops the old writer. If the follower is lost, new orders stop and accepted ones
finish, saved on one machine only. From then on, or without a follower, **confirm that the old
writer has stopped before resuming a copy.** The
[device drill](../../plans/2026-12-25-market-device-drill-results.md) recovered every process
crash and, with a follower, lost no acknowledged event when the writer was lost. The follower
raised the median event from 5 to 10 ms; one event exceeded the 250 ms target.

`--realtime` spends a real hour on the stress load and reports the slowest event and the
furthest it fell behind.

`capacity` reports the most sales the limits allow in 30 days under both loss-budget rules.
It assumes constant capital and unlimited demand, so it is a ceiling, not a forecast. No approval can clear a latched
stop in the lab; change the starting scenario and run a new journal.

## Repository and stack

**A new repository, `unite4ai/market`.** It holds the engine, sequencer, gateway, adapters,
observers, Solana program and Base contract. It needs its own CI, secret handling, access
control and audits. None of that belongs in a static-site repository whose agents run
with broad write access.

This repository keeps the design documents. At launch it also gets:
- the market entry on `/global-exchange`;
- AX index links;
- a page that renders the market's public feeds.

| Layer | Choice | Reason |
|---|---|---|
| Engine, sequencer | Rust | Determinism, performance, and the same language as Solana programs, CometBFT ABCI apps and zkVMs (phase 3) |
| Solana vault (phase 2) | Rust (Anchor) | Ecosystem default |
| Base vault (phase 2) | Solidity with Foundry | Ecosystem default |
| Gateway, observers, adapters, MCP | TypeScript on Bun | Official x402 and CDP SDKs; the team's existing toolchain |
| Read models | Postgres | Rebuildable from the log |
| Log replicas | Object storage in a second region | Recovery without trusting one host |

Running costs are paid from the operating reserve only (see [The fund](#the-fund)). Phase 1
needs two hosts in separate regions, a managed Postgres instance and object storage.

## Delivery

Only the offline lab runs in this repository. Production phases require separate
approval, starting with the following gates. Phases 2 and 3 each need a new design.

Each item is its own pull request in `unite4ai/market` unless stated otherwise. A phase
starts only after the owner signs off the previous gate.

**Phase 0: gates, no money moves.**
1. Legal review: the operating entity and jurisdiction, sale terms and refund policy,
   reselling services (including sales tax or VAT), sanctions obligations, whether a
   wallet-only privacy model is permissible, and the money-transmission analysis for the
   phase 2 balances.
2. Supply scout: the eligibility record for each candidate upstream, with sources and
   dates. One GPU upstream must pass before phase 1b, and two storage upstreams before
   phase 1c.
3. Grant scorecard re-run and the applications above.
4. Threat model: sequencer and treasury keys, observer forgery, upstream account takeover,
   abuse, privacy leaks.
5. Economics: compare actual buyer ceilings and dated all-in costs per product.
   At fixed C and full normal turnover, 30 days permits at most 15C in new sales,
   not income. Model delivered contribution, term overlap, adverse costs and reserve
   replenishment. Do not assume demand from directory activity or simulated profits.
6. Recovery: demonstrate independent backup and signer control, lost-phone recovery
   without reduced quorum, stale-writer fencing and cleanup with no new traffic.

**Gate:** the owner approves going ahead, the seed amount, the fractions in
[Risk controls](#risk-controls), and the operating reserve's starting balance.

**Phase 1a: testnet.**
- The engine, sequencer, block log, ledger, quotes and receipts.
- x402 on Base Sepolia and Solana Devnet.
- Adapters against upstream sandboxes, or the smallest real orders, paid by the operator.
- The receipt verifier library.

**Gate:** replay determinism and ledger invariants pass; every failure path refunds; a
human and an agent each complete a GPU and a storage order end to end. The storage
supplier may be simulated until one qualifies for phase 1c.

**Phase 1b: mainnet GPU-hours** under fund-based limits. The market app, MCP server and
public execution statistics ship, and the Global Exchange entry and AX links go live (this
repository). The static site copy that says Unite4AI holds no funds is updated to describe
the market accurately in the same release, not before.

**Phase 1c: mainnet storage-months.**

**Phase 2: the venue.** Vaults (audited), deposits and withdrawals, agent wallets,
resting orders, one central limit order book per grade and delivery window (price-time
priority; all-or-none and partial fills), third-party seller onboarding with a delivery
bond, the dealer as a flagged participant, and the independent log auditor.

**Gate:** the vault audit is closed, the legal analysis for custody is complete, and the
dealer's information barrier has been tested.

**Phase 3: consensus.** Move the same engine onto a replicated validator set on the chain
or framework the scorecard selects. Withdrawals are then signed by a validator quorum.
Decide on zkVM proving.

## Testing

- **Replay:** golden block logs replayed on a clean machine must reproduce every state
  root. This runs in CI on every engine change.
- **Ledger properties:** property-based tests cover conservation, no negative balances,
  and refunds never exceeding the payment.
- **Fund properties:** customer money never counts towards C. No order is accepted
  beyond a limit computed from C. Unearned revenue never reaches C. The drawdown brake
  halves the limits at 90% of the high-water mark and halts quoting at 80%. A stale
  reconciliation zeroes upstream balances in the calculation. Held loss budget falls only
  with completed units, and never for a supplier without a refund right.
- **Fuzzing:** of action decoding, signatures, and the nonce window.
- **Adapter contract tests:** against recorded upstream responses, plus scheduled sandbox
  runs.
- **End-to-end on testnets:** the CDP facilitator on Base Sepolia and Solana Devnet,
  across every branch of the order state machine.
- **Fault injection:**
  - killing the sequencer mid-block;
  - facilitator timeouts;
  - upstream failure after payment;
  - an observer replaying an old input;
  - a reorganised Base payment;
  - a reconciliation mismatch.
- **Before phase 1b:** an external penetration test of the gateway and treasury flows.
- **Before phase 2:** an external audit of both vaults.

## Limits the market states publicly

- Unite4AI is the seller and earns the spread. In phase 2 it also trades on the venue it
  runs.
- The market trades only with its own capital. Limits are set by the fund and published
  weekly; nothing is borrowed.
- Unite4AI operates no hardware or storage. Upstream providers run the workloads and hold
  the data under their own policies.
- Receipts and execution statistics are Unite4AI's own attestations.
- Payments on Base and Solana are public.
- Until phase 3, the operator controls ordering, and in phase 2, custody.
- No derivative, leverage, token, yield or investment product.

## Risks

- **Legal classification.** Resale terms, tax on resold services, money transmission once
  balances exist, and sanctions exposure under a wallet-only model. The phase 0 legal
  review can stop the project.
- **Supply.** Upstream terms may forbid resale. Abuse by one buyer can cost Unite4AI an
  upstream account.
- **Thin value.** Agents can buy directly from upstream providers. The offer has to
  justify the spread with no account, one payment rail on two chains, standard grades,
  automatic refunds and receipts.
- **Single sequencer.** An outage stops trading; a compromised block key or treasury key
  is critical. Mitigations: replicated log, key rotation through the multisig, hot-wallet
  caps and the vault pause guardian.
- **Privacy under pressure.** Abuse and regulators may push for identity collection. Any
  change needs a new owner decision recorded here.
- **Credibility of the research exchange.** Running a market while evaluating markets
  invites doubt. The conflict rules in [Roles and conflicts of interest](#roles-and-conflicts-of-interest)
  exist for this.
- **Slow start.** Limits start small because the seed is small. If demand or margins
  are thin, the fund grows slowly or shrinks, and the drawdown brake can halt quoting.
  The grants found are small, and the build cannot depend on them.

## Out of scope

Derivatives on compute or storage prices (futures, perpetuals, swaps), leverage and
margin, borrowing and credit lines, buyer credit, post-paid upstream terms, yield on idle
capital, a native token, cross-chain bridging, assets other than USDC, fiat on-ramps,
interruptible capacity, multi-node clusters, managed inference, warehoused inventory, and
identity verification tiers.
