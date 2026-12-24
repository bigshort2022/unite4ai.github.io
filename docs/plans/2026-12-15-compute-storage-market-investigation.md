# Compute and storage market: four-device feasibility investigation — 2026-12-15

## Problem statement

Can Unite4AI safely sell GPU-hours and storage from a self-funded dealer account using an M5 Mac, a 64 GB Mac mini, Kali and an iPhone? **Use them for a private, no-money pilot. Do not accept customer funds or promise unattended delivery on the evidence available.**

## Investigation method

Seven independent reviewers examined the [market design](../superpowers/specs/2026-12-10-compute-storage-market-design.md) (S; line numbers below), then challenged competing explanations and answered targeted rebuttals. H1 tested insufficient hardware, H2 recovery, H3 capital coverage, H4 payment consistency, H5 supplier qualification, H6 signing and privacy, H7 the case for testing the business without the exchange. We ranked direct contradictions and reproducible counterexamples above votes. Confidence is judgment about the stated finding, not a measured failure probability.

This was a design review. No device inspection, live account queries, load tests, supplier purchases, wallet connections or transactions. Figures below are hypothetical stress cases, not account balances, rates or measured demand. A missing control means the draft does not require it, not that running software failed. The findings do not change the spec or authorize a deployment.

## Consensus findings (ranked by impact)

### 1. The system can take money before it has a way to resolve the purchase (CONFIRMED)

**Confidence: 99% — H4, supported by H2, H3, H5 and H6.** S:232–242, 257–290, 329–348, 495–499. A late payment must be refunded, explicitly creates no order, yet `refundSent` requires an order ID. The state diagram jumps straight to `Refunded` without recording an outstanding refund or failed broadcast.

Consider one Solana payment submitted at second 55, included at 59 and finalized at 75 on a 60-second quote. Which clock decides? Perfect uptime does not answer that. Separately, two buyers can receive payable offers against the last available allotment before either settlement reaches the engine. Serializing observer messages **after** settlement is too late to prevent collecting both payments.

Keep price discovery read-only. Before returning payable terms, atomically reserve capacity against a durable purchase ID. Bind the payer's approval to that ID, quote digest, chain, token, payee, amount, expiry, provider policy and delivery keys. Define the deadline event per chain and keep uncertain attempts reserved until reconciled. Deduplicate each transfer by chain and event identity, not just request nonce. A second distinct payment requires its own resolution, never a second rental by default.

The [x402 payment identifier](https://docs.x402.org/extensions/payment-identifier.md) helps with retries. [Exact payment](https://docs.x402.org/schemes/exact.md) distinguishes authorization from upfront settlement. Neither makes the provider purchase atomic with payment. Persist pending, confirmed, reversed and unmatched payments; record refund due, broadcast and confirmed separately against the payment even without an order. Reconcile uncertain external outcomes before resending. A lost provider response is not permission to buy again elsewhere.

### 2. Fund value is not spendable capacity (CONFIRMED)

**Confidence: 98% — H3, supported by H4, H5, H6 and H7.** S:244–251, 278–290, 376–474, 627–630. A capital percentage is a ceiling, not a reservation of cash, a provider quota or a guarantee against loss.

| Illustrative case, USDC | Calculation | Consequence |
|---|---|---|
| Supplier credit goes stale | 775 unrestricted cash + 90% of 250 credit at A = 1,000 of C. After two hours without a fresh reconciliation, C = 775. | At a 1,000 high-water mark, 77.5% triggers a halt without a trading loss. A's credit cannot fund B or a same-chain refund. Daily invoices alone are insufficient. |
| A single permitted sale | C = 1,000; the 5% cap permits 45. After provisional Base confirmation, 42 becomes nonrecoverable upstream. If the payment reverses, the loss is 42, versus 20 daily and 3 spread. | Even serial execution can breach the intended loss budget. If only repricing is capped, reversal risk is uncapped. This is a severity test, not a prediction of reorg frequency. |
| Closing a profitable order | 45 delivered less 42 cost leaves 3 before other expenses. If 1 moves to the reserve, C grows by 2. | The net-asset calculation already reflects the gain. Adding another 3 at midnight would count it twice. |

[Base's finality stages](https://docs.base.org/specifications/transactions/transaction-finality) distinguish early inclusion from L1 batch finality, normally around 20 minutes. Waiting for finality is a valid conservative pilot policy, but the offer must distinguish a price lock from payment confirmation, provisioning and refund clocks. Do not silently treat a 60-second quote as a finality guarantee.

**Admission rule:** allow a purchase only if all checks pass in one durable decision: current C limits after outstanding reservations, usable provider-specific prepaid funds, enforceable remaining resource quota, same-chain refund liquidity and transfer fees, and worst-case unrecoverable cost plus rolling realized losses within budget. Never count the same unit twice. Keep restricted customer receipts available for their own refunds, never to finance procurement. Do not borrow across chains or count promised grants, pending revenue, expiring promotional credits or undrawn card limits as cash. Unknown balances, stale evidence or unbounded costs mean no new exposure. Existing refunds and shutdowns continue.

Refresh independently of invoice matching. Define the reserve's startup budget from actual commitments, the high-water treatment of contributions, exact thresholds and whether a hard halt needs signed resumption. S:463–466 conflicts on automatic release versus owner review; S:628–630 also uses different boundary wording. Prefer a latched hard halt. Treat revenue recognition, reserve allocation and external capital inflows as distinct journal events.

### 3. The catalogue does not establish resellable supply (CONFIRMED)

**Confidence: 98% — H5, corroborated by H1, H3 and H7.** S:92–123, 144–176, 351–359, 579–607. The launch gate requires two qualifying GPU suppliers **and** two storage suppliers before phase 1. Sequencing GPU sales first does not waive storage qualification. The [directory](../../apps/web/src/data/global-exchange.json#L2-L57) lists leads, not resale agreements. The [supplier research](../../research_notes/Global%20Exchange%20competitor%20landscape/compute-markets.md#L27-L45) distinguishes account credit from cash and describes changing prices. Its [Vast.ai notes](../../research_notes/Global%20Exchange%20competitor%20landscape/compute-markets.md#L67-L78) flag continuing disk charges and possible negative-balance collection. These are dated leads, not current terms. No finding that suppliers categorically prohibit resale.

- **GPU:** the provider and its policy are part of the grade, yet fallback changes provider while retaining the grade. Separate technical equivalence from the named offer. Initially prohibit substitution. A TCP handshake establishes neither the promised GPU nor buyer access. Require allocation evidence, buyer-verifiable access and confirmed destruction, not just a stopped instance.
- **Storage:** daily polling detects an overrun after it happens. Read-only access can still incur egress during seven days of grace. Require upstream-enforced capacity, request, egress and spending bounds, version/multipart cleanup, deletion evidence and disclosed backup retention. Do not sell a long-term obligation based on a short test of bucket creation.

### 4. The machines are a plausible lab, not demonstrated failover (LIKELY)

**Confidence: 95% — H1, H2, H4, H6 and H7 distinguish the two.** S:206–225, 339–359, 474, 565–569, 652–653. Suppliers run buyer workloads and store objects. The Macs run order logic. Historical self-reports identify a [32 GB M5](../../apps/web/src/content/evals/qwen3-4b-instruct-2507--bfcl-multiple-50--bigshort2022--2026-11-28--b944ed19.json#L23-L28) and a [64 GB mini](../../apps/web/src/content/evals/qwen3-8-27b--bfcl-multiple-50--bigshort2022--2026-11-25--c4e46eae.json#L23-L28) on shared hosts. Inference results are not exchange benchmarks. The [local model guide](../agents/local-llm.md#L19-L28) estimates 20–24 GB for one model server. No LLM is needed in the order path.

| Device | Practical assignment now | Boundary |
|---|---|---|
| Mac mini, 64 GB | Private single writer, durable journal, quote calculations, scheduled work, simulated supplier and payment events. | Disposable keys only. Measure competition with existing workloads; no public ingress or buyer workloads. |
| M5 | Develop and run buyer/agent clients; verify receipts; restore an encrypted snapshot plus journal on a clean instance. | Never promote while the mini can still write or dispatch. A developer laptop is not a guaranteed standby. |
| Kali x64 | Replay the same synthetic log on a different architecture, generate retries and validate recovery. | No treasury keys, live supplier permissions or automatic promotion. A general workstation with admin routes is not isolated by naming it a signer. |
| iPhone | Test mobile purchase review, redacted alerts and discretionary policy approvals; rehearse phone loss. | Never depend on a push notification or an unlocked phone for refunds, lease expiry or scheduled work. [Apple schedules background execution](https://developer.apple.com/documentation/backgroundtasks/choosing-background-strategies-for-your-app). |

Free disk, load, power, ISP independence, restart behavior and off-site backups are unmeasured. Do not count device names or private networking as two regions. The draft expressly calls for two regions, managed Postgres and object storage. A local pilot is **not** that deployment. A partition after acknowledgment but before replication can lose a purchase on promotion. A recovered log alone cannot tell whether a provider accepted the last call. Require durable acknowledgment, one fenced writer and fenced workers, recoverable delivery ciphertext, authoritative reconciliation and durable timer inputs even with no client traffic. Prefer provider-native lease expiry as an independent billing cutoff.

### 5. Device separation is not independent control or privacy (CONFIRMED)

**Confidence: 96% — H6, with H2 and H4 on key boundaries.** S:81–85, 215–225, 303–327, 361–364, 439–444, 609–615. If one person controls all four devices, they cannot meet the different-person rule for venue and dealer keys. The iPhone can support human review but is not a second operator. Keep reserve changes separate from bounded refund authority; no production signer on agent development hosts. Prove recovery after phone loss without weakening authorization.

The [x402 offer and receipt fields](https://docs.x402.org/extensions/offer-receipt.md) do not establish buyer consent to the SSH or storage delivery key. Authenticate receipt retrieval and commit completed-event digests to verifiable history: the specified balance, open orders and nonces alone do not prove a closed refund. A valid proof still attests to recorded events, not physical delivery. Exact price/time prints plus public treasury transfers can identify rare orders. Publish delayed aggregates with sparse groups suppressed; test for linkage before release.

### 6. Compounding is an outcome to test, not an engine feature (LIKELY)

**Confidence: 90% — H7, supported by H1, H3 and H5.** S:404–437, 452–472, 666–679. For fixed C, normal limits, 30 days and a clean start, new notional is at most `15 × C`. For short orders delivered within the period, let `u` be the fraction of that turnover used, `m` the contribution per unit sold after variable costs and losses, and `F` fixed period costs. A necessary screening condition for growth is `15 × C × u × m > F`, before restoring any reserve shortfall. At illustrative 50% utilization and 5% contribution, C must exceed `2.67 × F` approximately. A single sale priced P also requires at least `20 × P` of C under the normal single-order cap. Neither condition is sufficient.

A 30-day storage cohort occupying C earns only `0.05 × C` at that illustrative margin before fixed costs. That is not a steady-state ceiling: the draft does not say how undelivered notional runs down. Model daily cash flows, terms, refunds, utilization and provider minimum top-ups separately. With no eligible capital and no funded reserve, the market cannot bootstrap by spending customer prepayments. Keep a zero-capital pilot nonpayable.

## Disproved hypotheses

| Claim tested | Why rejected or narrowed |
|---|---|
| H1: the Macs must supply the advertised GPUs or object capacity. | The design explicitly outsources both. Insufficient local throughput remains unmeasured, not disproved. |
| H2 alone explains payment trouble. | The one-payment expiry/refund contradiction survives perfect uptime. |
| H3: twenty overlapping purchases prove unavoidable insolvency. | H3 withdrew this example under serial immediate debits and fresh admission checks. The single pre-finality loss case survives. |
| H6: Kali can be counted as an independent treasury signer while serving as the general test workstation. | H6 withdrew the assignment after H1/H2 challenged shared administration. A separately isolated, dedicated environment would be a different case. |
| H7: a quote-only pilot proves profitable demand. | H7 conceded it can reject a price hypothesis, not demonstrate conversion, delivery or realized margin. |

**Contested priority:** H5 would qualify supply first; H7 would test price sensitivity before building. Do both on paper for the same grade. Supply is the first commercial gate; H4 and H3 independently block taking money. H2 becomes decisive once obligations survive an operator session. No chain grant resolves these constraints.

## First-principle research questions

1. **Can one named supplier legally and reliably deliver one hour below a real buyer's price ceiling, even after failure costs?** This determines whether there is anything to compound. Obtain dated resale permission and compare paired, time-matched direct and dealer offers including disk, bandwidth, fees, support, cleanup and expected failure costs. Record refusals and missing evidence, not only positive responses.
2. **What exactly can be spent now?** One C cannot describe two chains and several prepaid accounts. Reconstruct spendable funds by chain and supplier from redacted balance and quota records, then remove each source in turn. A missing record must not unlock capacity.
3. **Who closes obligations if the mini and phone disappear together?** A refund target and a termination deadline are customer promises. Simulate that loss after settlement and after provisioning, including an idle period with no new orders. Record what remains payable, running or accessible.

## Root cause fix recommendations

S below is the linked market spec. These are proposed amendments, not edits to the approved scope. No production implementation file is assumed to exist here.

| Finding | Root cause | Fix | Files to change |
|---|---|---|---|
| 1 | Purchase identity starts after money moves | Reserve before settlement; track each payment, provider operation and refund through ambiguous outcomes. | S: Inputs, Payment and settlement, Execution tracking, Testing |
| 2 | Valuation, cash, loss exposure and replenishment are conflated | Separate equity, spendable balances and outstanding reservations; journal income once; define hard-stop recovery. | S: Ledger, The fund, Risk controls |
| 3 | Supplier listings substitute for contractual and technical guarantees | Document per-offer eligibility and hard caps; remove implicit substitution. | S: Products, Supply aggregation, Delivery |
| 4 | Replay is treated as recovery | Specify acknowledgment, timer ownership, provider-side cutoff, fencing and restore criteria. | S: Architecture, Repository and stack, Testing |
| 5 | Device count substitutes for trust; exact prints undermine privacy | Define independent authority, buyer-signed intent, closed-receipt proofs and publication suppression. | S: Roles and conflicts of interest, Privacy first |
| 6 | No measured contribution or usage threshold | Gate investment on buyer ceilings, delivered margins and a funded operating reserve. | S: The fund, Delivery, Risks |

## Next steps (prioritized)

1. **Spend nothing.** On the M5, assemble one non-interruptible GPU-hour offer and one storage comparison using dated terms and actual available account limits, with sensitive values kept private. Ask prospective buyers for nonbinding maximum prices. Reject any offer without a bounded cost, rights or a positive contribution at a credible ceiling. No new hardware or grant assumption.
2. **Rehearse one purchase offline.** On the mini use one private process and one durable event journal with disposable identities. Keep deterministic state transitions and replay; defer the distributed deployment, trading book, vaults and consensus. Exercise both chain policies with synthetic events. This tests the design, not live payment integration.
3. **Try to break recovery.** Run ten simulated GPU orders, ten buckets and ten quote requests per second for one hour (36,000 quotes). Record memory pressure, disk growth, backlog and actual deadlines under ordinary load. Cut the writer after acknowledgment, after provider acceptance and after refund broadcast; restore on M5 only after fencing. Replay on Kali with the phone offline. Require identical roots, zero acknowledged inputs lost, no duplicate economic effects, every payment accounted for, no unbounded rental and confirmed cleanup. Advance simulated time through storage grace. A five-minute restore target alone cannot save a five-minute deadline if failure occurs at second 299. Record deadline misses and the resulting refund obligations.
4. **Hold the launch gate.** Before any paid pilot require legal and supplier approvals, reconciled capital and reserve, tested recovery/signing separation and the specified independent reviews. The existing two-plus-two supplier gate stands unless the owner explicitly amends it. A narrower, supervised one-provider GPU trial would test delivery, not redundancy or storage. Testnet success is not permission to accept real funds.

## Cross-reference evidence matrix

`A` author, `+` corroborates, `~` partial support or different scope, `−` challenged, `—` not assessed. The last two rows record disagreements before resolution.

| Finding | H1 | H2 | H3 | H4 | H5 | H6 | H7 |
|---|---|---|---|---|---|---|---|
| 1. Payment lifecycle gap | — | + | + | A | + | + | ~ |
| 2. C alone cannot enforce coverage | — | ~ | A | + | + | + | + |
| 3. Supplier qualification missing | + | ~ | + | ~ | A | — | + |
| 4. Plausible lab, recovery unproven | A | A | ~ | + | ~ | + | + |
| 5. Independent authorization not established | ~ | + | — | + | ~ | A | — |
| 6. Economics need evidence before scale | + | ~ | + | ~ | + | — | A |
| Use Kali as a dedicated signer now | − | − | — | — | — | A, withdrawn | — |
| Complete supply review before asking buyers | — | — | ~ | — | ~ | — | − |
