---
status: planned
depends:
  - 2026-12-23-market-lab-and-device-drill
  - 2026-12-23-market-phase-0-gates
specs:
  - docs/superpowers/specs/2026-12-10-compute-storage-market-design.md
---

# Plan 3: phase 1a testnet

**Goal:** a person and an agent each complete a GPU and a storage order with test USDC on
Base Sepolia and Solana Devnet, and every failure ends in a refund.

**Do not start** until plan 2 records a go decision. Before coding, turn each task below into
its own detailed test-first plan against the supplier and legal constraints known by then.

**Out of scope:** mainnet, vaults, balances, resting orders, consensus, public launch.

## Structure

New repository (`unite4ai/market`, visibility per decision D4). One package per
responsibility:

| Part | Language | Owns |
|---|---|---|
| `engine` | Rust | Orders, ledger, limits and timers. No clock, network or randomness |
| `sequencer` | Rust | Input signatures, ordering, durable log, single-writer fencing |
| `verifier` | Rust | Checks receipts against published roots |
| `gateway` | TypeScript | Quotes, orders, x402 responses, MCP tools |
| `observers` | TypeScript | Payment and finality events from both chains |
| `adapters` | TypeScript | One supplier each, behind the spec's common interface |
| `treasury` | TypeScript | Refunds only to the original payer, under its own caps |

## Tasks

### 1. Engine

- [ ] Write down the event and state formats first: canonical encoding, integer USDC units,
  versioning.
- [ ] Port the simulator's behaviour to Rust. Export its scenarios as neutral test cases and
  require the same balances, refunds and refusal reasons. The roots will differ because the
  encodings differ.
- [ ] Add property tests: debits equal credits, no negative balance, refunds never exceed
  the undelivered amount, customer money never raises a limit.
- [ ] Fuzz decoding and event order. Replay identical logs on arm64 and x64 in CI.

### 2. Sequencer and recovery

- [ ] Acknowledge an input only after it is durable and replicated.
- [ ] Fence the old writer before a new one starts; test a returning stale writer.
- [ ] Drive deadlines from durable timers, including when there is no traffic.
- [ ] Repeat plan 1's three crash points against the real service.

### 3. Payments

- [ ] Reserve capacity and limits before returning payment terms.
- [ ] Bind the buyer's signature to purchase ID, offer, price, chain, recipient, expiry and
  delivery key. Reject a changed body on retry.
- [ ] Settle through the CDP facilitator's testnet support. Recheck its current schemes and
  networks first.
- [ ] Judge lateness by when the transfer was included on chain. Provision only after Base
  L1 batch finality or Solana `finalized`.
- [ ] Track late, duplicate and unmatched payments as refunds owed, each with its own ID.

### 4. Delivery

- [ ] Build one adapter for the GPU supplier that passed plan 2, using a supplier sandbox or
  recorded responses. Use a simulated storage supplier until a real one qualifies. A real
  supplier order costs money and needs separate approval, even on testnet.
- [ ] After a timeout, look up the original operation before retrying. Never switch supplier.
- [ ] Verify the GPU model and buyer access before starting the rental clock.
- [ ] Confirm teardown separately from payment status.

### 5. Agent and buyer access

- [ ] Publish the HTTP API with an OpenAPI description, and the MCP tools listed in the spec.
- [ ] Require `maxTotal` on every quote. Keep quotes free of side effects.
- [ ] Build a minimal buyer page: exact total, supplier, refund rule, delivery status.
- [ ] Test with one Base and one Solana agent wallet that hold only test funds.

### 6. Failure tests

- [ ] Run each on both chains where it applies: crash after payment, facilitator timeout,
  supplier accepts but the response is lost, supplier unavailable, late payment, duplicate
  payment, Base reversal before finality, refund broadcast then crash, stale balances,
  capital drawdown, storage quota reached and storage expiry.

## Done when

- [ ] A person and an agent have each completed both products on testnet, with the storage
  supplier clearly marked as simulated if none has qualified.
- [ ] Every failure test ends with the correct refund and no abandoned resource.
- [ ] Engine roots match across machines; the verifier accepts valid receipts and rejects
  altered ones.
- [ ] An independent reviewer has checked the payment, ledger and refund code.
- [ ] No mainnet key, address or funded account exists in the repository or its CI.
