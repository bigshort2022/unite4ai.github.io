---
status: planned
depends:
  - 2026-12-23-market-phase-1a-testnet
specs:
  - docs/superpowers/specs/2026-12-10-compute-storage-market-design.md
---

# Plan 4: phase 1b GPU pilot

**Goal:** sell a small number of real GPU-hours under fund limits, and learn whether each
sale earns money after every cost.

**Requires a separate launch approval from the owner.** Passing plan 3 is not permission to
accept real funds.

**Out of scope:** storage sales, third-party sellers, customer balances, automatic scaling.

## Tasks

### 1. Launch checks

- [ ] External penetration test of the gateway and treasury completed; serious findings fixed.
- [ ] Legal terms, refund policy, acceptable use and privacy notice approved by counsel.
- [ ] Production signing separated from development machines, and signer recovery rehearsed.
- [ ] Two hosts in separate regions, a managed database and off-site log copies running,
  paid from the operating reserve. The Mac mini, M5 and Kali are not production hosts.
- [ ] Seed and reserve settled and reconciled. Limits calculated from them, not typed in.
- [ ] Supplier evidence from plan 2 rechecked: terms, price and prepaid balance.

### 2. Operator-funded rehearsal

- [ ] With explicit spending approval, buy one GPU-hour through the full mainnet path on
  each chain, as our own customer.
- [ ] Force one refund on each chain. Reconcile every cent: payment, supplier charge,
  network fee and refund.
- [ ] Label these as internal. They are not sales, demand or revenue evidence.

### 3. Supervised pilot

- [ ] Invite a few buyers from plan 2. Offer one GPU grade from one named supplier, one
  order at a time, with an operator present.
- [ ] Allow a second concurrent order only after ten consecutive orders reconcile with no
  unexplained difference.
- [ ] Stop new orders on any unexplained difference above $1, a duplicate action, a missed
  refund deadline or a supplier abuse notice. Continue existing deliveries and refunds.

### 4. Public release, in one change

- [ ] In this repository: update the `/global-exchange` text that says Unite4AI does not
  hold funds, add the market entry labelled **operated by Unite4AI**, and add the agent
  index links. Do this at release, not before.
- [ ] Publish weekly aggregates with small groups suppressed. During a small pilot this may
  mean publishing no sales figures at all.
- [ ] Publish the fund statement the spec requires, after checking that it does not expose
  individual buyers while volumes are low.

### 5. Decide what happens next

- [ ] Report delivered orders, refusals, refunds, delivery time, actual contribution per
  order, fixed costs, and the change in capital. Include every started order.
- [ ] Compare with buying directly from the supplier: total price, time and failures.
- [ ] Recommend one of: stop, continue unchanged, raise volume, or write a design for
  storage or the venue.

## Done when

- [ ] Pilot orders reconcile fully, with every buyer either served or refunded.
- [ ] The owner has a measured contribution per order, including failures.
- [ ] A recorded decision to stop, continue or expand.

**Compounding is a result, not a task.** The fund grows only if delivered margin exceeds
losses and running costs. If it does not after the pilot, more volume makes it worse.
