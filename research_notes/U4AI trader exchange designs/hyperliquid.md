# Hyperliquid spot aggregation — H1 (all sources retrieved 2026-12-16)

## 1. What exactly would the buyer receive?

### Takeaway
H1 is credible for an eligible buyer already funded on HyperCore who wants a specific Core spot balance. A matching ticker, perpetual contract, or ERC-20 on HyperEVM does not establish that deliverable.

### Cited Findings
- HyperCore and HyperEVM share HyperBFT, not a single spendable balance. A Core spot deployer can link an arbitrary ERC-20; the docs warn to verify code and backing. HYPE maps to native HyperEVM gas, not an ERC-20. [Architecture](https://hyperliquid.gitbook.io/hyperliquid-docs/hyperevm) · [Transfers and security](https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/hyperevm/hypercore-less-than-greater-than-hyperevm-transfers)
- `POST /info` → `spotMeta`: join `universe[].tokens` [base, quote] to token indices and retain both `tokenId`s, names, precision and pair index. For info/books use `@{pairIndex}` except `PURR/USDC`; for orders use `10000 + pairIndex`. Documented mainnet HYPE example: token index 150, pair `[150,0]`, book `@107`, action asset 10107. Testnet differs. The app's BTC/USDC maps to **UBTC**/USDC. [Spot schema](https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/info-endpoint/spot) · [Book naming](https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/info-endpoint) · [IDs](https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/asset-ids)
- Spot quotes are permissionless under criteria; USDC and USDT are named exceptions to staking requirements. Perps use a different ID space, including builder-deployed perps; crypto perps are funding-linked derivatives. [Quote eligibility](https://hyperliquid.gitbook.io/hyperliquid-docs/hypercore/permissionless-spot-quote-assets) · [IDs](https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/asset-ids) · [Contracts](https://hyperliquid.gitbook.io/hyperliquid-docs/trading/contract-specifications)

### Inferences
- Require an independently verified `(network, HyperCore, spot, base tokenId, quote tokenId, recipient account)` match before showing a comparable route. Re-resolve pair and decimals at confirmation. No implicit stablecoin conversion, outcome, leveraged or perp fallback. Derivatives need a separate eligibility, margin and risk flow, never a spot skill. HyperEVM delivery or redemption to native BTC requires a separately validated transfer path and receipt.

### Gaps
- No live inventory checked. Neither listing, depth, issuer backing, withdrawal availability nor a market for a token named U4AI is established. This concerns trader spot, not payment for compute or storage.

## 2. What separates a book estimate from a protected buy?

### Takeaway
A limit IOC caps unit price and prevents resting remainder. It does **not** reserve depth, guarantee any minimum total output, or guarantee exact spend.

### Cited Findings
- `l2Book` returns at most 20 levels per side with time, price and size; optional aggregation can reduce precision. `POST /exchange` takes signed order actions, including limit `Ioc` (cancel unmatched portion), `Gtc` (can rest) and `Alo` (post-only), optional 128-bit hex `cloid` and supported action expiry `expiresAfter` in ms. [Info](https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/info-endpoint) · [Exchange](https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/exchange-endpoint)
- Spot sizes follow `szDecimals`; noninteger prices allow at most five significant figures and `8 − szDecimals` decimal places; integers are exempt from the significant-figure limit. The spot minimum error specifies **10 quote tokens**. Small residuals may be unsellable. [Tick/lot](https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/tick-and-lot-size) · [Errors](https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/error-responses) · [Dust](https://hyperliquid.gitbook.io/hyperliquid-docs/support/faq/trade-outcome-looks-incorrect/i-cant-sell-leftover-spot-assets)

### Inferences
- Proposed read-only `spot.preview`: timestamp full-precision asks; walk ascending through the cap, report executable-looking size, gross quote, VWAP, worst price, unmatched quantity and fee assumptions. Reject stale or insufficient snapshots for full-size estimates; never extrapolate. Compare identical delivered assets, not mids. No firm-quote label.
- Future external execution only: floor cap to valid tick and size to lot so `cap × size + worst quote-side charges ≤ authorized quote budget`; recheck minimum, balances, expiry and fee bounds. Require explicit acceptance of partials and a fresh preview for changed terms. If an intent demands all-or-nothing or hard minimum received, mark this route incompatible.

### Gaps
- No measured book, fill probability, current liquidity or latency. No fill-or-kill option in the reviewed limit-order schema.

## 3. What do signing, costs and operational limits imply?

### Takeaway
Prefer per-order user approval over standing delegation. A Hyperliquid API wallet is a trading signer, not a read credential or a policy-scoped AI skill.

### Cited Findings
- Master approval delegates signing across master/subaccounts. Query the real account, not the agent. Nonces are per signer across its accounts: 100 highest retained, new nonce unused and above the smallest retained, within `(block time − 2 days, block time + 1 day)`. Deregistration/replacement, expiry or an unfunded parent can prune state; reusing a key can enable replay. Use an established SDK for distinct signing formats. [Wallets/nonces](https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/nonces-and-api-wallets) · [Signing](https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/signing)
- REST shares 1,200 weight/minute/IP; book and order status cost 2 each. User-specific WebSockets cover at most 10 unique users/IP. Separate action allowance starts at 10,000 requests, grows with cumulative trading, with extra cancellation capacity; stale expiry costs 5× address allowance. [Limits](https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/rate-limits-and-user-limits) · [Expiry](https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/exchange-endpoint)
- Published tier-0 base spot taker/maker: 0.070%/0.040%, not universal. Weighted 14-day volume, staking, referrals, quote-pair and aligned-quote rules matter. `userFees` includes `userSpotCrossRate`; fills carry `fee` and `feeToken`. **Builder codes do not apply to spot buys**; where supported they require revocable main-wallet fee approval and builder prerequisites. [Schedule](https://hyperliquid.gitbook.io/hyperliquid-docs/trading/fees) · [Account and fills](https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/info-endpoint) · [Builder codes](https://hyperliquid.gitbook.io/hyperliquid-docs/trading/builder-codes)

### Inferences
- No seed, private key, signed payload or reusable delegation in prompts, logs or U4AI. A future independent signer should verify the exact decoded action, account, network, cap, size, expiry and no extra actions/fees. Serialize nonce allocation per signer; rotate retired agents. Share public snapshots, isolate private state, reserve recovery capacity and back off on throttling.
- Budget IOC as taker; estimate net base after applicable base fees, quote debit including quote fees, and show other charges in original units. Reconcile actual fill fee tokens; include price impact once via VWAP plus funding, conversion, activation and exit costs as applicable. Do not assume a builder revenue stream.

### Gaps
- Reviewed sources do not establish per-pair or spend-limited API wallet authority, universal fee denomination for every route, or a U4AI redistribution/execution agreement. Unknown material costs preclude a best-net claim.

## 4. How does an eligible buyer fund, authorize and recover?

### Takeaway
Existing spendable spot quote is the short path. New money adds independent transfer risk; a successful source transaction or order acknowledgment is not proof of delivery.

### Cited Findings
- Hosted onboarding supports EVM wallets or email and describes a gasless Enable Trading signature. Standard mode separates spot/perps, unified shares balances with cross-margin positions, portfolio margin pools eligible collateral. `userAbstraction` and `spotClearinghouseState` expose mode and balances including holds. [Onboarding](https://hyperliquid.gitbook.io/hyperliquid-docs/onboarding/how-to-start-trading) · [Modes](https://hyperliquid.gitbook.io/hyperliquid-docs/trading/account-abstraction-modes) · [Info](https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/info-endpoint) · [Spot state](https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/info-endpoint/spot)
- Native USDC via CCTP is preferred. The legacy Arbitrum bridge is **deprecated**; below its 5 USDC minimum funds are lost. Do not transplant that minimum to CCTP. Circle describes source burn → HyperEVM mint → Core deposit; the hook's destination DEX is `uint32.max` for spot, **0 for perps**. Circle's Arbitrum walkthrough uses testnet examples and describes flat forwarding, while its overview mentions dynamic destination gas: obtain current route-specific fees, not constants. [Hyperliquid USDC](https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/usdc) · [Circle route](https://developers.circle.com/cctp/howtos/transfer-usdc-from-arbitrum-to-hypercore) · [Circle overview](https://developers.circle.com/cctp/concepts/cctp-on-hypercore)
- Hyperliquid describes one quote token activation for a new destination. Circle specifies CCTP deposits credit the full net amount, with 1 USDC earmarked and charged on first outbound action; insufficient USDC can block exit. Circle also warns testnet recipients without mainnet state fail silently. USDC withdrawal to external EVM chains involves separately signed instructions, `sourceDex: "spot"`, destination and fees. [Activation](https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/activation-gas-fee) · [Circle caveats](https://developers.circle.com/cctp/concepts/cctp-on-hypercore) · [Withdrawal](https://developers.circle.com/cctp/howtos/withdraw-usdc-from-hypercore-to-evm)
- API servers return execution results after L1 block commitment. Inspect each order status/error, `oid`, `totalSz`, `avgPx`; `orderStatus` accepts `oid` or `cloid`, including `unknownOid` and IOC rejection. `userFillsByTime` is bounded to 2,000 per response and 10,000 most recent. [Commitment](https://hyperliquid.gitbook.io/hyperliquid-docs/hypercore/api-servers) · [Exchange](https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/exchange-endpoint) · [Reconciliation](https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/info-endpoint)

### Inferences
- Proposed journey: check eligibility and verified recipient → check actual free quote after holds/collateral; block ambiguous margin exposure → if short, hand off separately to verified funding UI with source gas, approval, destination, fee and activation disclosures → wait for Core credit, not just burn/mint → refresh preview → buyer confirms at venue. Never silently move margin or borrow. If funding stalls, preserve source hash, attestation and destination records; reconcile before support escalation, never repeat the burn blindly.
- Future authorized executor: persist intent and unique `cloid` before submission. Timeout/unknown → **pending investigation**, not retry; query by account and ID, reconcile open orders, deduplicated fills and balances, archive bounded history. Distinguish rejected/no fill, partial plus canceled remainder, and full net receipt. For unexpected resting exposure request authorized cancellation and reconcile racing fills. Show quote unspent and dust; never auto-top-up. External delivery stays pending until destination credit.

### Gaps
- No live transfer tested. Verify activation timing per rail, fee bounds, available collateral and destination recovery before enabling. Hosted handoff may not expose correlated order IDs; report only handoff unless receipt is independently verified.

## 5. Does H1 beat H2, H3 or H7?

### Takeaway
Subjective confidence **25%** that H1 is the simplest safe default across unknown buyers. Prefer H7 now; position HyperCore as a conditional first preview for already-funded eligible users, not a universal first execution integration.

### Cited Findings
- Hyperliquid Corp's [Interface Terms §§1.1–1.6, 3.1.5–6](https://app.hyperliquid.xyz/terms) distinguish the hosted app from the permissionless chain, disclaim company custody/recovery and market verification, and restrict the Interface including US and Ontario residence/location/incorporation/registered office and specified sanctions/export-control contexts. Circumvention is prohibited. The terms do not establish blanket permission for another operator.
- [Coinbase Advanced Trade scopes](https://docs.cdp.coinbase.com/coinbase-app/advanced-trade-apis/rest-scopes) distinguish API-key `view` preview from `trade` creation; OAuth lists `wallet:buys:create` for both. [Jupiter Order & Execute](https://developers.jup.ag/docs/swap/order-and-execute) uses input/output mints and a taker for a signable transaction, then execution.

### Inferences
- **H2:** HyperCore public depth avoids account authorization for a first estimate, unlike Coinbase's private order preview; these are not equivalent guarantees. A funded Coinbase customer may avoid all Core onboarding. **H3:** Core-native buyers can avoid a Solana asset migration and use a price cap; a buyer needing a Solana mint should prefer a validated native route over an unproven Core exit. **H7:** handoff risks stale pricing, wrong ticker remapping, re-entry errors and weak receipts. A future approved executor could preserve the exact IOC and correlate outcomes, but today's static research surface cannot sign, custody or promise fills.
- Gate each interface, API provider, user and operator independently; unknown eligibility → no transactional handoff. No workaround via protocol access. Review data display/caching, branding, routing compensation, solicitation and delegated execution rights separately. Proposed interoperable outputs: `spot.resolve`, `spot.preview`, `spot.handoff`, `spot.reconcile` with explicit capability, target ledger, fee uncertainty and evidence status; no `execute` on the directory.
- **Falsifiable pilot, not run:** randomized crossover using offline comparable purchase scenarios segmented by initial funds and required destination. Compare H1-first, H2-first, H3-first and neutral H7; include mismatched wrappers, restricted/unknown eligibility, stale books, partials and lost acknowledgments. Count correct eligible handoffs, steps, abandonment and correct net/partial interpretation, not clicks as fills. Reject H1 as default unless it improves correct completion and reduces median steps versus H7 across the intended mix with zero wrong-asset, eligibility, duplicate or false-settlement failures. A win only in the funded Core segment supports conditional routing only.

### Gaps
- Buyer distribution, jurisdiction, commercial rights, live conversion and net price superiority remain unknown. Offline usability cannot prove execution quality or real settlement.
