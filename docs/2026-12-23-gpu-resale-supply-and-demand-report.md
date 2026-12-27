# GPU resale: supply and demand research report

Public sources only, read 2026-12-23/24 (UTC). No accounts
opened, nobody contacted, nothing bought. "Unknown" means not found, not "no".

## Result

1. **No supplier qualifies on its public terms.** Every route needs written permission to resell.
   **Hyperstack** is the strongest candidate, then **RunPod**.
2. **The product already exists.** At least four sellers let an agent rent GPUs with USDC by
   x402 without a normal signup. "No account, pay in USDC" is not a differentiator.
3. **The margin looks thin.** Matching the lowest comparable offer found leaves about $0.28 per
   H100-hour through Hyperstack or $0.09 through RunPod, before fixed costs and tax.

This does not kill the idea, but the question for buyers is now **"why buy from us instead of
them?"** Do not build further until that has an answer.

## Suppliers

| Supplier | Resale on public terms | Prepaid with hard stop | Safe retry | Auto-stop | Verdict |
|---|---|---|---|---|---|
| **Hyperstack** | Silent for self-serve; a channel program offers resale | No: "a zero balance does not stop billing" | Lookup by name | None found | **Best candidate** |
| **RunPod** | Needs approval; bars use "to compete with us"; invites resellers | Mostly; overdraft unknown | Yes, `Idempotency-Key` | Stops at a set time; we must delete | **Second candidate** |
| Akash, self-custody | No published provider terms | Mostly | Yes | None; escrow running out ends it | Permission needed per provider |
| Verda | Barred unless expressly permitted | Yes in docs; overdraft unknown | Lookup by tag | None found | Possible later |
| io.net | Barred | No: small negative allowance | Lookup by name | Unclear | Only with a contract |
| Vast.ai | Barred as a "service bureau" | No: balance may go negative | Lookup by label | Not at a chosen time | Ruled out |
| Lambda | "will not … resell" | No: card, billed weekly | Lookup by name | None found | Ruled out |
| Shadeform | "may not be resold" | No: can go negative | Lookup by name | Yes | Ruled out |
| Prime Intellect | Barred | No: overdraft allowance | Sandboxes only | Sandboxes only | Ruled out |
| Akash Console | Barred | No: must repay a negative balance | Lookup | Yes | Ruled out |

"Ruled out" means under published terms; a signed agreement could change it.

**Why these two:**
- **Hyperstack** has the lowest confirmed single-H100 price ($2.70) and a partner pack that
  offers resale. Its gaps are possible overdraft and no automatic shutdown, so we would need a
  contractual hard stop or our own reliable shutdown.
- **RunPod** has the best controls, and lists resellers as an invited partner type. Its price
  leaves much less margin.

Neither gives a cash refund or a guarantee for one failed hour, and neither documents USDC
top-ups. We would pay in dollars and carry that conversion.

**Effect on decision D1:** both bill by the minute or second, so unused time is not charged and
stays as account credit. That appears to meet the "supplier refunds unused time" condition;
confirm it in writing.

Sources: [Hyperstack terms](https://www.hyperstack.cloud/terms-and-conditions),
[billing](https://docs.hyperstack.cloud/docs/billing/billing-policies/),
[prices](https://www.hyperstack.cloud/gpu-pricing),
[partner pack](https://www.nexgencloud.com/hubfs/channel%20partners%20info%20pack%20-%20NexGen%20Cloud.pdf);
[RunPod terms](https://www.runpod.io/legal/terms-of-service),
[partners](https://www.runpod.io/partners), [prices](https://www.runpod.io/pricing),
[create API](https://docs.runpod.io/api-reference-v2/pods/create-a-pod.md);
[Akash Console](https://console.akash.network/terms-of-service),
[Verda](https://verda.com/terms-and-conditions), [io.net](https://io.net/terms),
[Vast.ai](https://vast.ai/terms), [Lambda](https://lambda.com/legal/terms-of-service),
[Shadeform](https://shadeform.com/terms-of-service),
[Prime Intellect](https://www.primeintellect.ai/terms-of-service).
The Hyperstack, RunPod and Lambda clauses and the two price lists were checked twice; the rest
were read once and need rechecking before use.

## Existing sellers

| Seller | Payment | One H100-hour | If delivery fails |
|---|---|---|---|
| [V-Pod](https://v-pod.com/docs) | x402 on Base, or USDC transfer on Base/Solana | $2.985 PCIe, $4.035 SXM | Credit, not USDC; no refund for closing early |
| [Agentgates](https://agentgates.ai/terms) | x402 on Base, Polygon, Solana | $6.02 (model variant not stated; changed during the check) | "in balance or in kind" |
| [Kilawatt](https://www.kilawattcloud.dev/docs/x402) | x402 on Base | Quoted live; not collected | Account credit |
| [x402Compute](https://docs.x402layer.cc/agentic-access/x402-compute.md) | x402 on several chains including Base and Solana | Two-hour minimum; +20% under 24 hours | Account credit |
| [Fluence](https://fluence.ai/blog/x402-agentic-payments/) | $10 minimum x402 top-up on Base | Needs a balance for six hours | Not checked |

These are the sellers' own claims; none was tested. V-Pod labels itself a preview. Kilawatt
published [a test](https://dev.to/kilawattcloud/four-suppliers-real-usdc-no-accounts-the-full-results-of-our-x402-gpu-test-3j8b)
that delivered machines from Lambda, Hyperstack and RunPod. That shows it is technically
possible, not that those suppliers permitted resale.

Sellers exist, but I found no evidence of how much they sell.

## Price check

| | H100 PCIe hour |
|---|---:|
| Hyperstack list price plus public IP | $2.71 |
| RunPod list price plus 50 GB disk | $2.90 |
| V-Pod, the lowest comparable x402 price found | $2.985 |
| Median provider, any H100 type ([index](https://gpurentalprices.com/gpu-price-index), 23 Dec) | $3.78 |

At V-Pod's price, covering each $100 of monthly fixed cost takes about **360 hours** through
Hyperstack or **1,150 hours** through RunPod. This excludes tax, failed orders, conversion and
support. A reseller discount would change it.

The loss rule needs about $135 of trading capital per concurrent H100-hour. Capital is
therefore not the first constraint; margin and demand are.

## What could still set us apart

Hypotheses to test with buyers, not claims:

- **Refund in USDC to the paying wallet.** The four sellers whose refund rules I read give
  credit, or decide case by case.
- **Refund for unused time** when the buyer stops early.
- **Named supplier.** V-Pod and Kilawatt state that they hide it.
- **Verifiable receipts and published delivery rates**, including failures.

The research exchange suggests a cheaper alternative: **measure and compare these sellers
instead of competing with them.** It needs no resale contract, treasury or custody.

## Status

Research only. The owner decided not to contact suppliers or buyers, so resale permission and
buyer demand remain unconfirmed. Resale should not go ahead without written supplier permission
and evidence that buyers would choose us over the existing sellers.
