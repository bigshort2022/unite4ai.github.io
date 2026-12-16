# H2 — Coinbase first for funded and fiat token buyers?

## 1. Who can buy what, and where does it land?

### Takeaway
**Conditional for existing Coinbase users; not a universal first integration.** Ask “What do you have?” and “Where must the token end up?” before picking a route. All sources below retrieved 2026-12-16; documentation only, not live eligibility or execution tests.

### Cited Findings
- **Advanced Trade spot:** a Coinbase account, not an external wallet. Individual onboarding includes age 18+, identity verification and regional funding methods. Regional trading pairs vary. Check the exact `SPOT` product, available quote balance, size bounds/increments, status, `trading_disabled`, `cancel_only`, `limit_only`, `post_only` and authenticated `get_tradability_status=true` → `view_only`. A visible pair isn't necessarily tradable. [Account setup](https://help.coinbase.com/en/coinbase/getting-started/getting-started-with-coinbase/create-a-coinbase-account) · [Regional pairs/order rules](https://help.coinbase.com/en/coinbase/trading-and-funding/advanced-trade/order-types) · [Get Product](https://docs.cdp.coinbase.com/api-reference/advanced-trade-api/rest-api/products/get-product)
- **Coinbase-hosted Onramp:** Coinbase sign-in, eligible fiat/crypto balance or linked method, and destination wallet. Config lists countries/states and methods; Options by residence (US: subdivision required) returns fiat/method limits, assets and networks. Guest Apple/Google Pay requires **separate Headless** enablement by app/country; guest fields in quote docs don't grant hosted guest access. [Hosted overview](https://docs.cdp.coinbase.com/onramp/coinbase-hosted-onramp/overview) · [Config/Options](https://docs.cdp.coinbase.com/onramp/coinbase-hosted-onramp/countries-&-currencies) · [FAQ](https://docs.cdp.coinbase.com/onramp/additional-resources/faq)
- **CDP user wallet + swap:** user login via e.g. email/SMS/social; user controls and can export keys. Server/API-key wallets and optional delegated signing have different control. Swap requires funded input and liquidity for exact token contracts on the same supported mainnet: Base, Ethereum, Arbitrum, Optimism or Polygon; not testnet. Network support doesn't waive applicable restrictions. [Wallet control](https://docs.cdp.coinbase.com/wallets/non-custodial-wallets/overview) · [Wallet swaps](https://docs.cdp.coinbase.com/wallets/using-wallets/swaps) · [CDP terms, June 23, 2026](https://www.coinbase.com/legal/developer-platform/terms-of-service)

### Inferences
- Offer distinct intents: **buy into Coinbase**, **buy/send to my wallet**, **swap in my wallet**. If Onramp delivers only an intermediate asset, label it funding, require a separate fresh swap decision, and show both legs’ costs and stranded-balance risk. No derivatives, dealer payments or assumed USDC input. Match product ID or chain + contract, never ticker alone.

### Gaps
- No cohort geography, target asset listing, account eligibility, available balances, withdrawal permissions or executable routes established. Unknown means “check at provider,” not “available.”

## 2. What can be previewed, authorized and priced?

### Takeaway
Advanced Trade's **API-key** preview is view-only; its **OAuth** preview requires the same scope as order creation. Neither a public book nor an estimate proves a fill.

### Cited Findings
- Coinbase restricts key authentication to one's **own** account; third-party OAuth client creation requires partner approval. `POST /orders/preview`: key `view` / OAuth `wallet:buys:create`; `POST /orders` and cancel: `trade` / `wallet:buys:create`; historical orders/fills: `view` / `wallet:transactions:read`; balances: `view` / `wallet:accounts:read`. [Key policy](https://docs.cdp.coinbase.com/coinbase-app/authentication-authorization/api-key-authentication) · [Partner gate](https://docs.cdp.coinbase.com/coinbase-app/oauth2-integration/overview) · [Scope matrix](https://docs.cdp.coinbase.com/coinbase-app/advanced-trade-apis/rest-scopes)
- [Preview](https://docs.cdp.coinbase.com/api-reference/advanced-trade-api/rest-api/orders/preview-orders) includes `order_total`, `commission_total` (amount, not rate), `commission_detail_total`, sizes, `best_bid`, `best_ask`, `est_average_filled_price`, `slippage`, `errs`, `warning`, `preview_id`. [Create](https://docs.cdp.coinbase.com/api-reference/advanced-trade-api/rest-api/orders/create-order) associates a preview ID, not a price lock. Advanced adds no retail spread; book spread, impact, tier and maker/taker mix still matter. An external send can incur another fee. [Fee disclosures](https://help.coinbase.com/en/coinbase/trading-and-funding/pricing-and-fees/fees) · [Advanced fees](https://help.coinbase.com/en/coinbase/trading-and-funding/advanced-trade/advanced-trade-fees)
- [Hosted v2 session](https://docs.cdp.coinbase.com/api-reference/v2/rest-api/onramp/create-an-onramp-session): add payment currency, method, country/state as applicable and **either** `paymentAmount` (inclusive fiat spend) **or** `purchaseAmount` (target crypto) for `quote`: `paymentTotal`, `paymentSubtotal`, `purchaseAmount`, currencies, `destinationNetwork`, `exchangeRate`, `fees[]` by type/amount/currency. [Quote-only guide](https://docs.cdp.coinbase.com/onramp/coinbase-hosted-onramp/generating-quotes) uses different snake_case fields including `coinbase_fee`, `network_fee`; estimates can change. Hosted buy embeds spread; moving an existing crypto balance isn't a new purchase. [FAQ](https://docs.cdp.coinbase.com/onramp/additional-resources/faq)
- [Swap price](https://docs.cdp.coinbase.com/sdks/cdp-sdks-v2/frontend/@coinbase/cdp-core/Type-Aliases/GetSwapPriceResult) is indicative: `toAmount`, `minToAmount` in atomic units, nullable `fees` and `totalNetworkFee`. Check `liquidityAvailable`, balance and allowance issues. ERC-20 input may need separate Permit2 approval; native input doesn't. Gas sponsorship via CDP paymaster applies only to Base smart accounts. Quote creation is distinct from signing/broadcast. [Swap lifecycle](https://docs.cdp.coinbase.com/wallets/using-wallets/swaps)

### Inferences
- No copied keys, trade/transfer authority, unattended approval, delegated signer or server wallet in U4AI. Compare total source debit versus expected and, only if specified, minimum destination credit at the same endpoint. Preserve fee units, avoid double-counting included fees/spread, include approval gas separately, and leave unpriced costs unknown.

### Gaps
- No fixed fee, reserved liquidity, preview lifetime or comparable all-in ranking inferred. The hosted token lifetime is **not** quote validity.

## 3. Can a static directory hand off a purchase?

### Takeaway
Use a clearly labeled provider navigation link, not a reusable checkout. Rights to ingest, display or process prices with an agent are a launch gate independent of API accessibility.

### Cited Findings
- [Public methods](https://docs.cdp.coinbase.com/coinbase-app/advanced-trade-apis/rest-api) exist, but [Market Data Terms §§2–3, August 7, 2026](https://www.coinbase.com/legal/market_data) restrict external end-user applications, third-party display/redistribution including derived works, and AI-related uses **including operation** absent applicable permission. [CDP terms](https://www.coinbase.com/legal/developer-platform/terms-of-service) incorporate the [conditional use policy](https://www.coinbase.com/legal/prohibited_use): exchanges/dealers, payment intermediaries/aggregators and resellers are among categories requiring prior express written approval.
- Hosted sessions need authenticated application users, server-side credentials/JWT, web CORS controls and an allowlisted production return URL. Pass `destinationAddress`, `destinationNetwork`, `purchaseCurrency`; use returned `session.onrampUrl`. Token: single use, five minutes. Popup/new tab, not iframe. `redirectUrl` can follow dismissal or completion and mismatches may be silently ignored. [Security](https://docs.cdp.coinbase.com/onramp/security-requirements) · [Hosted overview](https://docs.cdp.coinbase.com/onramp/coinbase-hosted-onramp/overview) · [FAQ](https://docs.cdp.coinbase.com/onramp/additional-resources/faq) · [Session API](https://docs.cdp.coinbase.com/api-reference/v2/rest-api/onramp/create-an-onramp-session)
- New integrations start in [trial mode](https://docs.cdp.coinbase.com/onramp/introduction/welcome). Integrating **for multiple end partners** requires aggregator onboarding and registration of each partner for `X-Onramp-Partner-Id`; omit for ordinary integrations. [Session API](https://docs.cdp.coinbase.com/api-reference/v2/rest-api/onramp/create-an-onramp-session)

### Inferences
- Static skill: return intent, missing prerequisites, custody destination and [Open Coinbase Advanced](https://www.coinbase.com/advanced-trade); user selects pair and reviews there. No assumed order-prefill contract, session URLs in logs/skill outputs, public quote feed or Coinbase market data in models. Only after permissions and a separate authenticated service: bind buyer-confirmed wallet/network to fresh checkout on deliberate action.

### Gaps
- U4AI's legal classification, written permissions and product-specific exceptions are unverified. Comparing venues alone does not establish Onramp end-partner status. Obtain product/legal confirmation before embedding or routing data.

## 4. What establishes delivery or a recoverable unknown?

### Takeaway
A click, redirect, accepted order or submitted hash is not delivery. Keep provider status separate from destination evidence.

### Cited Findings
- **Spot:** [Create](https://docs.cdp.coinbase.com/api-reference/advanced-trade-api/rest-api/orders/create-order) returns the existing order on duplicate `client_order_id`. [Get Order](https://docs.cdp.coinbase.com/api-reference/advanced-trade-api/rest-api/orders/get-order) reports status, `filled_size`, `filled_value`, `total_fees`, `total_value_after_fees` (buy = filled value + fees), `settled` (documented as fully filled); lookup by client ID is deprecated. [List Orders](https://docs.cdp.coinbase.com/api-reference/advanced-trade-api/rest-api/orders/list-orders) and [List Fills](https://docs.cdp.coinbase.com/api-reference/advanced-trade-api/rest-api/orders/list-fills) support reconciliation including fill price, size and commission. [Partial fills](https://help.coinbase.com/en/coinbase/trading-and-funding/advanced-trade/order-types) can occur even for market orders.
- **Hosted:** supply opaque `partnerUserRef` at initialization for paginated [transaction status](https://docs.cdp.coinbase.com/onramp/core-features/transaction-status); match `transaction_id`, in-progress/success/failed, `wallet_address`, asset, network, amount and `tx_hash`. [Webhooks](https://docs.cdp.coinbase.com/webhooks/onramp) require signature verification.
- **Swap:** `executeSwap` resolves at submission (`transactionHash` or `userOpHash`); `useSwap` tracks receipt or smart-account operation completion. Slippage can revert execution. [CDP swaps](https://docs.cdp.coinbase.com/wallets/using-wallets/swaps)

### Inferences
- Static result: **handed off; outcome unknown**. For a separately authorized observer, preserve attempt IDs; reconcile order history/fills before any retry, never replace an ambiguous attempt with a fresh order. Report partial amount and remainder even after cancel; Coinbase credit is not withdrawal. For wallet delivery verify successful transaction/operation, recipient, chain, token and actual received amount under chain-specific finality. Poll after missed callbacks, deduplicate events, retain unknown on conflicting/missing evidence, escalate with provider reference; no automatic second purchase.

### Gaps
- No universal finality threshold, automatic refund or recovery guarantee established. Onramp status calls `tx_hash` a “block hash”; validate its semantics per network before treating it as transaction evidence.

## 5. Does H2 beat H1, H4 or H7?

### Takeaway
Subjective confidence **30%** that Coinbase-first minimizes friction across both unspecified cohorts. Prefer H7 now, with Coinbase as a conditional destination, not the agent's default execution stack.

### Cited Findings
- **H1:** [Hyperliquid onboarding](https://hyperliquid.gitbook.io/hyperliquid-docs/onboarding/how-to-start-trading) offers email or wallet access, multiple crypto deposit routes and sometimes conversion to the appropriate quote asset. **H4:** [0x EVM quickstart](https://docs.0x.org/docs/introduction/quickstart/swap-tokens-with-0x-swap-api.md) separates indicative price, allowance, firm quote and submission. **H7:** [Coinbase Advanced](https://help.coinbase.com/en/coinbase/trading-and-funding/advanced-trade/advanced-trade-fees) offers provider-side fee preview without U4AI taking [OAuth authority](https://docs.cdp.coinbase.com/coinbase-app/advanced-trade-apis/rest-scopes).

### Inferences
- H1 may win for already-funded HyperCore spot buyers; a Coinbase-linked fiat buyer could avoid crypto deposit/conversion where direct hosted delivery is supported. H4 may win for existing same-chain wallets without another login, but doesn't itself fund fiat users. H7 avoids privileged integration and market-data reuse if preview stays at provider; costs are manual re-entry and weak completion visibility.
- **Proposed falsifier, not run:** counterbalance Coinbase-first vs prerequisite-first H7 (including H1/H4 where appropriate) using offline, synthetic, no-money tasks. Stratify fiat-only and funded users by existing account/venue, jurisdiction scenario and required destination. Count unsupported routes and abandonment in denominator. Primary: correct provider-review screen with intended asset, spend and custody understood, without assistance. Secondary: actions, elapsed time, misroutes and unknown costs. Reject H2 as default unless it improves primary success in **both** cohorts with no increase in wrong-destination or false-success selections; report uncertainty and inconclusive results separately.

### Gaps
- This tests comprehension and navigation, not live approval, fill quality, delivery or conversion. Actual buyer mix and permitted product coverage could reverse the decision.
