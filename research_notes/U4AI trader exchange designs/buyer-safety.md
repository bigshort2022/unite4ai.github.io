# H7 — Easy buying without delegated execution

## 1. What should buyers see, and when is a buy complete?

### Takeaway

**H7: 75% subjective confidence as a first release decision, not a conversion forecast.** Start with the buyer's desired destination, not a venue leaderboard: “Pay with cash or assets you already have? Receive in an account or a wallet on which network?” Show one eligible option and alternatives, total debit, expected net receipt, and “Review at [provider]”. No executable authority. If quote rights or prerequisites are missing, show requirements and an approved provider link only, not a number. Evidence below retrieved **2026-12-16** throughout; provider documentation, not observed performance. Scope: spot tokens, not derivatives, the separate compute/storage dealer, or a claim that any particular token is listed.

### Cited Findings

- **Funded wallet → same-network token swap.** Uniswap Labs' [web walkthrough, updated Jan 22, 2026](https://support.uniswap.org/hc/en-us/articles/8370549680909) shows wallet connection, pair and amount, review, first-use token approval with network cost, a message signature without network cost and swap confirmation with network cost; submitted/pending precedes success and explorer link. Its [failure guide, Jul 28, 2026](https://support.uniswap.org/hc/en-us/articles/8643975058829-Why-did-my-transaction-fail) cites slippage, deadline, native balance and token fees; [failed on-chain transactions can still incur gas](https://support.uniswap.org/hc/en-us/articles/8370337377805-What-is-a-network-fee-). This is one documented path, not a fixed signature count for all wallets or routes.
- **Cash → hosted account spot balance.** Coinbase's [simple purchase flow](https://help.coinbase.com/en/coinbase/getting-started/getting-started-with-coinbase/buy-crypto) distinguishes verified payment method, review and Buy now. Its [fee disclosure](https://help.coinbase.com/en/coinbase/trading-and-funding/pricing-and-fees/fees) shows total including fees and embedded spread, details before submission and in history, variable fees, regional caveats and separately priced off-platform sends. A [cash hold](https://help.coinbase.com/en/coinbase/trading-and-funding/sending-or-receiving-cryptocurrency/available-balance-faq) can permit trading purchased crypto but prevent sending; check available balance/hold notices. Not an Advanced order-book quote or proof of wallet delivery.
- **Cash → specified wallet via hosted checkout.** Coinbase [consumer help](https://help.coinbase.com/en/coinbase/trading-and-funding/coinbase-pay/using-onramp) describes a supported app, login/possible 2FA, available payment method, Preview Buy then Confirm; account linking can confer permissions, and payment/asset options differ by app. Its [Onramp Quote API](https://docs.cdp.coinbase.com/onramp/coinbase-hosted-onramp/generating-quotes) estimates payment total/subtotal, asset amount, Coinbase and network fees by method, currency, country/subdivision and network; fees can change, omitted network defaults, unsupported payment currency can fall back to USD. [Hosted v2 sessions](https://docs.cdp.coinbase.com/onramp/coinbase-hosted-onramp/quickstart) require a backend secret, address, asset and network, return a single-use URL and distinguish spend-inclusive from receive-amount requests. [Status](https://docs.cdp.coinbase.com/onramp/core-features/transaction-status) supports a random one-off partner reference, multiple transactions, individual IDs, buy-and-send vs send, progress/success/failure and delivery details.

### Inferences

- Card: **You pay** (including known fees, other required balances separately) → **You get** (estimated net, enforceable minimum only if supported, account/chain/recipient, withdrawal limitations) → **What happens next** (provider, sign-in/verification, expected approvals, hold/settlement uncertainty, expiry and provider support). Display differences between buying a token and funding a wallet for a later swap. Never silently default a network, substitute assets or currencies, or rank unmatched destinations.
- Existing static directory: vetted links and factual prerequisites only; no authenticated checkout creation, live price promise or completion claims. A future licensed server can add estimates and an optional correlated handoff. A fresh hosted checkout is not a generic reusable deep link. Require provider-side re-review; don't tell a buyer to repeat an ambiguous purchase.

### Gaps

No buyer geography, instrument identifiers, payment eligibility, provider agreement, wallet, account, true fees or delivery times established. The guides do not establish that a provider will preserve an arbitrary prefill, respect U4AI price caps, or report back to a static site.

## 2. Where does agent authority stop?

### Takeaway

Publish instructions and a narrow data contract; enforce permissions outside the model. A tool invocation, permission to read an address, and authorization to spend are three different events.

### Cited Findings

- [Agent Skills specification](https://agentskills.io/specification): `SKILL.md` with name/description and instructions, optional resources and scripts. `allowed-tools` is experimental and host support varies.
- [MCP Tools, 2026-07-28](https://modelcontextprotocol.io/specification/2026-07-28/server/tools): model-discoverable `tools/list`, `tools/call`, input schemas and optional structured output schemas. Human denial/confirmation is recommended, not a mandatory UI. Annotations from untrusted servers are untrusted; servers must validate inputs, control access, rate-limit and sanitize outputs; clients should validate results before model use.
- [MCP authorization](https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization) is optional transport authorization for HTTP, not the stdio mechanism. [Security requirements](https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization/security-considerations) include intended-recipient validation, no token passthrough and exact registered redirect matching. [Coinbase App OAuth](https://docs.cdp.coinbase.com/coinbase-app/oauth2-integration/overview) separately distinguishes third-party access and account read, trade creation and sending scopes.
- [EIP-2255](https://eips.ethereum.org/EIPS/eip-2255) describes wallet method permissions such as account access. [ERC-2612](https://eips.ethereum.org/EIPS/eip-2612) permits a valid signed message to set a spender's allowance with nonce and deadline checks. A gas-free signature can carry financial authority; the permit deadline limits submission, not the lifetime of the allowance already set.

### Inferences

- One versioned schema shared by web, CLI/JSON and optional MCP. Skill teaches `discover_routes` → `preview` → `explain_handoff` → optional `read_status`; expose only capabilities actually available and authorized per deployment. No general URL fetch, arbitrary RPC, account linking, sign, order, approval, withdrawal or transfer tools. No secrets, payment details, session URLs, raw provider responses or private wallet material in model context. Status requires caller-bound access; a reference is not authentication.
- A trusted first-party UI, not a model response, displays the normalized summary, destination host, permissions and shared fields. Explicit user gesture to continue; a provider/wallet separately displays final economic terms and authorizes. If later adding an execution tier, isolate its credentials, policy enforcement, consent and audit trail from discovery; no automatic escalation from preview. A client without a trusted confirmation surface stops at explanation.

### Gaps

Portability of format does not prove a particular host enforces prompts, scopes, schema versions or redaction. EVM examples are not universal signing standards. Test each host/adapter independently before enabling a capability.

## 3. What minimum contract prevents price, network and replay mistakes?

### Takeaway

Fields help only when checked against trusted state. A preview is neither a spend permit nor a promise the next site will honor it.

### Cited Findings

- [CAIP-19, status Review](https://standards.chainagnostic.org/CAIPs/caip-19) combines chain ID, namespace and asset reference but does not mandate canonicalization. [EIP-1193](https://eips.ethereum.org/EIPS/eip-1193) defines account and chain change events. [EIP-712](https://eips.ethereum.org/EIPS/eip-712) provides typed domain fields including chain and verifying contract but explicitly **does not** provide replay protection.
- [0x Swap API](https://docs.0x.org/docs/introduction/quickstart/swap-tokens-with-0x-swap-api) separates indicative price, possible allowance, firm quote and submission; returns fields such as minimum buy amount and network fee, and warns not to approve Settler in the AllowanceHolder path. [Coinbase security requirements](https://docs.cdp.coinbase.com/onramp/security-requirements) call for restricted browser origins and product-specific domain allowlisting for redirects. [Headless order lifecycle](https://docs.cdp.coinbase.com/onramp/headless-onramp/overview#order-lifecycle) warns abandonment may produce no terminal failure and payment can complete after a local timeout.

### Inferences

Minimum proposed records and checks, conditional on rail and authority:

1. **Intent:** schema version, opaque intent ID, purpose (`spot_buy`, `swap`, `fund_only`), input rail and currency/asset, exact-in budget or exact-out target, destination type, venue product ID or exact source/destination chain IDs and native/contract/mint references, integer base-unit strings plus verified decimals, account/recipient and memo/tag where required. Gate by eligibility and funding (`yes/no/unknown`, reason, gas/holds/verification). Require explicit destination confirmation; never resolve by ticker alone. Minimize collection; bind sensitive fields locally or via scoped opaque references.
2. **Quote:** provider/adapter, source, quote ID if available, observed time/block, expiry or explicit unknown with separate local freshness cutoff, indicative vs firm, legs, gross and expected net, enforceable minimum out or maximum in and scope, slippage, price impact if known. Record each fee's type, payer, asset, amount, estimated/fixed/unknown and included vs additional: payment/FX, spread, venue/pool, token tax, integration/referral, approval and gas, withdrawal/bridge/destination. Never add embedded spreads twice, sum unlike currencies without disclosed valuation, or treat unknown as zero. Reject a fallback currency, stale quote, unverified chain or inconsistent arithmetic; leave materially incomplete routes unranked.
3. **Handoff:** allowlisted provider ID + fixed HTTPS origin/path template, scoped user/session, canonical intent/quote digest, issue/expiry time, unpredictable single-use state bound to caller and destination, consumed atomically server-side if sessions exist. A hash alone is not authenticity: compare to trusted stored state or verify a signed record. Revalidate on account/network/price/recipient/fee changes, invalidate and re-review. Restrict fields by schema; treat provider prose, token names, metadata, URLs and tool output as data, never instructions. No model-chosen endpoints, secrets in telemetry or auto-redirect. Static links provide no replay guarantee; they must not authorize anything.
4. **Only if separately authorized in future:** bind actual spender, verifying domain/contract, call target and decoded effects, allowance cap, nonce, deadline, fee bounds and recipient to the reviewed action. Require independent enforcement and fresh approval for changes; reject opaque/unbounded permissions. Provider idempotency key where supported plus durable intent-to-attempt mapping; duplicate callbacks deduplicated by provider/event ID. Never blindly resubmit after timeout.
5. **Outcome:** provider order/transaction ID, network and chain reference, actual debit, fees, delivered asset/amount and destination, evidence source/time and finality rule. `handed_off` ≠ `submitted` ≠ `provider_succeeded` ≠ `delivered`. Reconcile all matching transactions, not just latest; verify expected account credit or recipient token movement under chain-specific finality. Pending, partial, reverted, failed, held, refunded and unknown remain distinct. Recheck late events, show provider support/reference, reconcile prior spend and residual approvals before a new attempt. A redirect, screenshot, or self-report is not verified settlement.

### Gaps

No universal quote lifetime, finality threshold or recovery right. A read-only tool cannot enforce another provider's actual transaction. If evidence is unavailable, label the outcome unknown and stop at the provider's status page.

## 4. What would falsify H7?

### Takeaway

The strongest rival is an embedded provider flow preserving context, not necessarily an agent with trading keys. H7 can lose on repeated entry, quote drift, inaccessible mobile redirects or unobservable outcomes.

### Cited Findings

- [Coinbase Headless quickstart](https://docs.cdp.coinbase.com/onramp/headless-onramp/quickstart) documents in-app payment without login or redirect; the [requirements](https://docs.cdp.coinbase.com/onramp/headless-onramp/overview) restrict this product to US users with qualifying US mobile numbers, require production approval and specify contact verification for the standard flow. [0x's transaction path](https://docs.0x.org/docs/introduction/quickstart/swap-tokens-with-0x-swap-api) offers a funded-wallet alternative to leaving for another swap UI. Neither source measures conversion for U4AI.

### Inferences

- **Proposed staged pilot, not run.** First randomize matched, nonfinancial usability tasks with synthetic scenarios: A direct provider, B U4AI preview → user handoff, C embedded provider/wallet-confirmed review. Score correct destination, total/minimum comprehension, time, prompts, re-entry and abandonment to the last safe review. Include stale price, changed network, misleading ticker, duplicated return and unknown outcome tasks. This stage cannot measure actual delivery.
- Only after rights, safety, consent and measurement gates, compare direct vs B vs C by randomized buyer within identical eligible rail, destination, amount band, account/funding readiness, geography, device and time block. Use the same underlying provider to isolate UX; separately compare route selection against the buyer's normal eligible direct route. Never require duplicate purchases. Preregister a meaningful difference, non-inferiority margins, sample size, follow-up window by rail and stopping rules before exposure.
- Primary: verified correct, usable delivery inside the window and budget / all randomized eligible starts. Report ineligible/unknown eligibility separately over all starts. Show completion evidence coverage by arm, unknown bounds (none vs all unknowns succeeded) and late resolutions; no superiority claim if unequal observability could reverse the result. Secondary: median and tail time to review/delivery with censored starts retained, interactions, switches, prompts, comprehension, support contacts, abandonment by step, net units received per actual all-in spend on matched successes plus unrecovered failed-attempt costs per start, preview-to-final drift and fee surprises. Report separate currency balances when conversion is unjustified.
- Segment declines, KYC/limits, inaccessible payment methods, holds, unsupported network, gas shortage, existing vs new allowance, user denial, quote expiry, no liquidity, partial fill, revert, missing callback, duplicate, refund and wrong destination. Distinguish protective stops from avoidable failures. Stop the affected arm on unauthorized spend, duplicate debit or misdelivery. **Reject H7 for a cohort** if direct or embedded materially improves verified completion with uncertainty excluding the preregistered threshold and no unacceptable cost, comprehension or safety regression. If B adds friction without demonstrated benefit, keep direct links. A C win justifies testing tighter UX, not autonomous execution.

### Gaps

No empirical uplift, traffic, sample size or baseline. Matched comparisons require consented comparable outcome evidence and permitted data use; without them report usability only, not execution quality or best price.

## 5. Do H2, H4 or H6 have a rights or approval advantage?

### Takeaway

Do not equate an accessible endpoint, agent toolkit or user consent with permission to run a comparison service. The same objection applies to H7 previews. These are review gates, not legal determinations.

### Cited Findings

- **H2 Coinbase-first:** [Market Data Terms, Aug 7, 2026, §§2–3, 12](https://www.coinbase.com/legal/market_data) limit default use, restrict external display/derived works, benchmarks and AI/agent-related uses absent express written consent, and address conflicting agreements. [App OAuth](https://docs.cdp.coinbase.com/coinbase-app/oauth2-integration/overview) is approved-partner only; [hosted Onramp](https://docs.cdp.coinbase.com/onramp/coinbase-hosted-onramp/quickstart) is a different integration. Confirm applicable terms for each feed, session, quote and result; do not automatically extend exchange-feed restrictions or permissions to every checkout product.
- **H4 EVM-first:** [0x API License Agreement, Sep 23, 2026, §§1–3](https://0x.org/legal/api-license-agreement) grants limited application use but restricts disclosure, storage, derivatives and substitutes, requires prior written consent for competing DEX aggregation/routing APIs and prior written authorization for API performance/security testing. Independently obtained data is distinguished. An embedded app, an MCP redistribution service and a benchmarking program need separate scope checks. This is a 0x constraint, not an EVM-wide rule.
- **H6 broader CEX-first:** [OKX US API Agreement, updated Jul 28, 2026, §§3–5, 9](https://www.okx.com/en-us/help/okx-api-agreement) describes AI agents and skills but disclaims validation of their logic; addresses prior written approval for serving others and restricts third-party display, financial data aggregation and certain AI uses even for public data. One regional example, not a global rule for OKX or all exchanges.

### Inferences

- Before exposing a route, record entity, region, product, version/date, evidence of rights for consumer display, redistribution via tools, derivation/ranking, AI processing, caching, logs, testing, branding/referrals, account actions and status; identify approval owner, expiration and disable switch. Ask qualified reviewers about distribution, financial promotion, order handling, privacy, eligibility, compensation and complaints by market. Block unverified uses including sending restricted prices to an LLM. If rights prohibit preview but permit an ordinary link, omit the quote rather than proxy, scrape or imply endorsement.

### Gaps

No negotiated rights, exemptions, product approvals, licensing conclusions or geographic coverage verified. The result is a release sequence, not authority to launch.
