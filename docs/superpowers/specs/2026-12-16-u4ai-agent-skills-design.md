# U4AI Exchange: agent skills v1

Proposed contract, 2026-12-16 · [Buyer and ranking rules](2026-12-16-trader-aggregation-design.md) · [Refactor plan](../plans/2026-12-16-u4ai-trader-skills.md) · [Research](../../../reports/U4AI%20trader%20exchange%20designs.md)

An agent should be able to answer **what can I buy, what will I receive, what must I approve, and what happened?** A skill teaches the decision. A deterministic tool validates data and calculates results. Only the buyer's external provider or wallet can authorize a transaction. No skill, prompt, registry entry, quote, hash, CLI flag or MCP annotation is spending authority.

## Principles

- **One decision across surfaces.** Same validated data, policy and clock produce one decision. A trusted buyer view shows its amounts; the agent gets a redacted projection, not a second calculation. A model may explain permitted reasons but cannot compute authoritative money values or add a venue.
- **Separate knowledge from permission.** A public index describes what a provider documents. A locally installed, reviewed adapter declares what this client can read. Per-user permission, provider terms and current policy can narrow that set, never expand it.
- **Default to private and offline.** Require no account to read the guide or compare synthetic cases. No credentials, wallet addresses, order references, private quotes, raw provider payloads or user preferences in Pages, analytics, prompts, public receipts, issue templates or research records.

## Four independently invokable skills

Use the [Agent Skills format](https://agentskills.io/specification): one directory per name with `SKILL.md`, matching `name` and a trigger-specific `description`. Ship a version and reviewed content digest with each release. Use relative references for shared schemas and examples. A public entry is not an installer: inspect the source, verify the pinned release out of band and opt in locally. A mismatch or unsupported major version stops loading. Skill text never supplies credentials or an endpoint override.

| Skill and trigger | Proposed tool | Inputs → result | Hard stop |
|---|---|---|---|
| `u4ai-discover` — “Where can I buy ETH?” or “Where can I rent an H100?” | `u4ai_list_markets` | Product kind, optional funding/delivery filters → reviewed capability rows, limitations, sources, missing choices | No inference of eligibility, balance or price from the index. No automatic link opening. |
| `u4ai-compare` — “What do I get for 100 USDC here?” | `u4ai_compare_quotes` | Resolved intent, authorized context and observations → comparable previews, incomparable groups, exclusions and coverage | No request to a new provider without read permission; never sign to obtain a price. If the destination is ambiguous, return one clarifying question. |
| `u4ai-buy` — “Buy this one” or “Review route B” | `u4ai_prepare_handoff` | Existing comparison, selected route and current context → one expiring, non-executable review or a reason it cannot be prepared | Explicit user selection only. No payment, session creation, signature, submission, order, approval, external navigation or automatic fallback. End with **Awaiting buyer at provider** only when the handoff is valid. |
| `u4ai-status` — “Did I get it?” or “It timed out” | `u4ai_read_outcome` | Private reference and authorized evidence → state, actually filled/received amounts, costs, outstanding quantity, evidence time and next safe check | A timeout or missing evidence is not failure. Do not initiate, retry, cancel, replace, refund or withdraw. |

The public directory, local CLI and any future MCP host are **not interchangeable trust domains**. The proposed local command family is `unite4ai trader discover|compare|review|status`, in row order. These are not commands for the existing `exchange` scaffolder or the separately pinned AXI research CLI. No MCP server on the static site. A private host may expose only these four tools, with scoped read permission and explicit destination policy enforced outside the model. Avoid arbitrary HTTP, shell, wallet or catch-all “trade” tools.

## Discovery contract

`/data/trader-capabilities-v1.json` is proposed static documentation. Top level: `schema_version: 1`, `evidence: "documentation-only"`, `execution: "external-only"`, `untrusted: true`, `reviewed_at`, `expires_at` and `providers[]`. Dates are real UTC calendar dates. Require `reviewed_at <= today < expires_at` even from cache. An expired entry can be cited as historical, never used to admit a provider. Missing or malformed data is `unavailable`, not an empty market.

Each provider has a unique `id`, `name`, `role` (venue, router, solver, onramp, bridge or service), `products[]`, `networks[]`, `funding`, `delivery`, `access`, `limitations` and reviewed HTTPS documentation `sources[]`. A network is a location, not a competitor. A named router can reuse another source's liquidity. Link existing directory records by ID when applicable. No wallet, order, checkout payload, executable instructions, remote tool manifest, live availability, rates or user-specific state. Source links are citations only. Actual hosts, accepted products, spenders, allowed calls, limits and kill switches come from separate reviewed client policy; a feed cannot change them.

## Private request and result

Use strict versioned objects, reject unknown keys and duplicate IDs, and bound collection sizes and text before display. Treat token names, symbols, provider errors and URLs as untrusted data. Expose only stable codes and locally authored messages. Opaque references resolve inside the requesting user's session; another session cannot use them. Never request private keys, exchange tokens or recovery phrases in chat. A wallet address is disclosed only when required, to a named provider, with buyer consent.

### Intent

`kind` selects one contract. Only `spot_exact_in` enters the spot comparator. `fiat_onramp`, `compute`, `storage`, `agent_service`, `cross_chain` and `derivative` are discoverable alternatives, not substitutes. Unsupported execution paths return `discovery_only`. Use exact unsigned integer **strings** for atomic monetary amounts, canonical `0` or a nonzero leading digit followed by digits, at most 78 digits and within the adapter's native range. Inputs and minimum credits must be positive. No floats, scientific notation, silent rounding or decimal precision beyond the reviewed instrument. Identify every asset by its location and canonical native/contract/mint/ledger ID with reviewed decimals. Tickers are display text only.

Illustrative **local** request. The `fixture:` identifiers intentionally resolve only in the test catalogue. In a connected client `source_ref` and `destination_ref` are private handles; no router learns the other venues being compared.

```json
{
  "schema_version": 1,
  "kind": "spot_exact_in",
  "source_ref": "fixture:wallet-a-base",
  "destination_ref": "fixture:wallet-a-base",
  "pay": {"asset": "fixture:base-usdc", "atoms": "100000000"},
  "receive": "fixture:base-native-eth",
  "max_extra": [{"asset": "fixture:base-native-eth", "atoms": "150000000000000"}],
  "max_slippage_bps": 50,
  "allowed_providers": ["fixture:a", "fixture:b", "fixture:c"],
  "deadline": "2026-12-16T12:02:00Z"
}
```

The example uses six input and eighteen output decimals, with a frozen comparison clock of `2026-12-16T12:00:00Z`. `pay` is the exact all-in debit in that asset; `max_extra` is a set of per-asset ceilings, never a substitute for checking the actual gas balance. An unlisted asset has no extra spending permission. `max_slippage_bps` is an integer from 0 through 10,000, additionally constrained by the tighter local policy. A lower bound of zero is never acceptable. `deadline` and all quote times are UTC instants; at equality the request is expired. A deadline limits the review, not a guarantee of settlement time.

### Observations and eligibility

A private adapter binds each observation to an immutable intent and request generation. It must distinguish `documentation`, `indicative`, `protected_preview` and `receipt`. A preview means a minimum could be enforced on success under the stated terms, **not** a reserved fill. A public book and an authenticated account preview may have different evidence levels. Keep provider order IDs, chain addresses, transaction bytes, signatures and raw errors out of model output.

| Group | Required meaning |
|---|---|
| Identity | `provider_id`, `route_id`, `intent_ref`, `source_ref`, `destination_ref`, provider product, asset IDs, network and route legs; reporting source and shared underlying liquidity when identifiable. |
| Quantity | `pay`, `expected_credit`, `minimum_credit` after included charges, `costs[]` with asset, kind, upper bound and treatment (`in_debit`, `in_credit`, `extra`, `lock`), plus `approvals[]` with reviewed spender, purpose, bound and expiry when applicable. Require `0 < minimum_credit <= expected_credit` for protected previews. |
| Evidence | `mode` (`fixture` or `connected`), `evidence`, `observed_at`, `received_at`, `expires_at`, provider validity constraints including block height where relevant, source revision, review-policy version, eligibility, balance/allowance and simulation or order-preview checks. Unknowns remain explicit. |
| Coverage | Exactly one terminal response per requested provider for the generation: `responded`, `ineligible`, `unsupported`, `timeout`, `rate_limited` or `error`. Keep excluded route IDs and stable reasons. Ignore obsolete responses; duplicate/colliding identities cannot win. |

A trusted adapter supplies the checks; an agent or uploaded JSON cannot promote a fixture into connected evidence. Apply the [buyer rules](2026-12-16-trader-aggregation-design.md#which-offers-compete) before returning any rank. Check the slippage inequality exactly: `minimum_credit × 10000 >= expected_credit × (10000 − max_slippage_bps)`. Compute caps and fees in integers. Reconcile `in_debit` within `pay` and `in_credit` within the net credits. **Only** separate `extra` debits and `lock` reserves count against `max_extra`, summed by asset. Fold any additional nonrefundable input-asset charge into a new exact-total preview, never use the extra cap to increase `pay`. A 100 USDC total containing 1 USDC commission needs 100 USDC, not 101. Require the spendable balance to cover the total plus separate charges and locks before credit; a sponsored cost needs evidence, not an empty field.

Connected eligibility requires an unexpired policy, trusted clock, current provider proof, no stale/future observation, an intact request generation and enough remaining validity for the reviewed provider-specific continuation margin. Use the earliest of provider expiry, local maximum age from observation, intent deadline and any shorter validity constraint. Recheck block validity independently of wall time. No approved age/margin policy or no enforceable bound means indicative only. Refresh starts a new generation; a late result cannot revive an old selection.

### Response and action limits

Every tool returns `schema_version`, `request_id`, `mode`, `as_of`, `status`, `data`, `reasons[]` and `next`. `next` is an enum, never a shell command, URL or transaction. Use `ok`, `needs_input`, `discovery_only`, `no_comparable_route`, `review_required`, `unavailable` or `invalid` for `status`. A fixture always says **Example — no live price**, and has no continuation, even if numerically superior. No result implies permission to spend.

**Buyer view.** A successful private comparison carries `comparison_ref`, `eligible[]`, `excluded[]`, `coverage[]`, `leaders[]` and expiry; preserve amounts, fee breakdown, destination and exclusions for every displayed alternative. Actual costs and evidence stay in this trusted view. Only synthetic cases may show the full decision in CLI output.

**Agent view.** For connected requests the buyer enters sensitive fields in the trusted client. The model passes only scoped, short-lived references. Project the result **before** generating MCP content, structured output, CLI stdout, errors or logs. Allow only the envelope, approved reason codes, permitted state, and an opaque reference to reopen the buyer view. No balances, prices, ranks, addresses, provider IDs tied to private activity, receipt IDs or private links. If the applicable terms or buyer policy disallow even that disclosure, omit the provider from the agent flow before any request. An agent cannot request the full view with a flag. A client without a trusted display stops at explanation.

Example redacted response, not an observation:

```json
{
  "schema_version": 1,
  "request_id": "example-request",
  "mode": "connected",
  "as_of": "2026-12-16T12:00:01Z",
  "status": "review_required",
  "data": {"review_ref": "example-review"},
  "reasons": [],
  "next": "review_at_provider"
}
```

| Condition | Reason and next safe action |
|---|---|
| Ambiguous asset/location or no funding context | `needs_input` · `ask` for the smallest missing choice; do not query all providers. |
| Wrong asset, network, ledger, product or restricted account | `wrong_delivery`, `unsupported_product` or `not_eligible` · `change_request`; do not silently wrap, bridge, borrow or substitute a perpetual. |
| Fee, full-size depth, eligibility or evidence unknown | `unbounded_cost`, `insufficient_depth` or `insufficient_evidence` · `inspect`; no winner from that route. |
| Cap, balance, spender or terms fail | `over_cap`, `insufficient_balance`, `unsafe_approval` or `policy_denied` · `stop`. A declined approval is final for this review. |
| Expired or superseded preview, stale registry, clock/height unavailable | `expired`, `context_changed` or `unavailable` · `refresh` without submitting. |
| Bad schema, conflicting IDs, unsupported version or user context | `invalid` · `stop`; expose the field name, not raw content. |
| Partial coverage, throttling, outage | Retain the provider outcome. `inspect` surviving candidates with limited coverage, else `unavailable` · `refresh` within the provider's retry window. |
| No matching route after completed checks | `no_comparable_route` · `change_request`; show the actual exclusions. Distinguish a completed empty comparison from an outage. |

## Review, handoff and recovery

The buyer selects the route. The private client reloads the original observation, verifies current validity, balances, destination and policy and presents the [full buyer review](2026-12-16-trader-aggregation-design.md#the-buyer-journey). A review binds one session, intent, generation, route, costs, minimum, expiry, limits, approval scope, provider and policy revision. Never accept amounts or a target URL supplied by the model in lieu of that record. A reference is not a bearer token. Reject another session, replay, a changed recipient or any changed term. Closing the review clears the selection. The client's user gesture consumes the handoff once; this prevents repeat navigation, **not** double spending at another site.

`u4ai_prepare_handoff` returns `review_required` and `next: "review_at_provider"` only for a valid connected selection. The trusted UI, not the skill, resolves the reviewed provider destination. No generic redirect, embedded key, blind signature, unlimited approval or pre-signed payload. No provider-supported term-preserving path means a labelled fresh-price handoff, never an assurance the old floor still applies. An on-ramp requiring a private session remains a provider-owned flow; a public URL is not a session issuer.

`u4ai_read_outcome` is read-only. Distinguish `unknown`, `pending`, `partially_filled`, `filled`, `settled`, `cancelled`, `expired`, `failed` and `disputed`. Show cumulative fills and fees even after cancellation or expiry; never promise that cancelling reverses a fill. Deduplicate by venue/account/order/fill ID or chain/transaction/event identity.

Require an authoritative link from this review to the buyer-authorized order or transaction, its payer, actual input debit, fees and resulting output credit. On a hosted venue reconcile the order's fills to the intended account's ledger. For wallet delivery require successful finality under the network's policy and attributable asset movements for that exact transaction and recipient. An unrelated deposit of the expected amount, redirect, submitted hash, approval, source debit or screenshot alone cannot prove delivery. A link-out with no reliable correlation remains `unknown`; show provider history, not a guessed match. A bound transaction with the wrong recipient, violated terms or a reversal is `disputed`. Preserve uncertainty across restarts; check the original provider, never submit again to find out.

For a service purchase, hand off to the separate market's proposed `list_grades`/`get_quote` and `order_status`/`get_receipt`/`verify_receipt` only when those capabilities actually exist and are approved. `buy`, x402 retries and treasury actions are **not** v1 skill calls. Verify fulfilment against the agreed service, not a token balance. Do not conflate a service receipt with a spot settlement.

## Release boundary

Pin the skill version, reviewed adapter versions and schema together. An unsupported major contract, removed permission or disabled provider fails closed. A local operator can disable comparison or continuation per provider without disabling reconciliation. Any future order submission, even via a user's API wallet, needs a separate reviewed design covering applicable permissions, custody, consent binding, idempotent submission, ambiguous outcomes, recovery and independent security/legal review. This proposal grants none of them.
