---
status: planned
depends: []
specs:
  - docs/superpowers/specs/2026-12-10-compute-storage-market-design.md
---

# Plan 1: merge the lab and run the device drill

**Goal:** put the offline simulator on `main`, then show that an interrupted run on the Mac
mini can be recovered on the M5 and replayed on Kali with the same result.

**Out of scope:** network calls between components, wallets, testnets, suppliers, real money.
Everything stays dependency-free Node `.mjs` with synthetic inputs.

## Known gaps

- `recover()` re-reads the journal inside the same running process. There is no way to
  resume an unfinished journal after a real crash, or on another machine.
- `replay` accepts only completed journals.
- Nothing stops an old writer from continuing after another machine takes over.
- The stress run compresses an hour into under a second, so it says nothing about sustained
  load, disk growth or thermal behaviour.

## Tasks

### 1. Get a trustworthy test baseline

- [ ] On Kali, run `bun test apps/cli/test/exchange.test.mjs` alone. In the 2026-12-16 23:34
  gate log two of its tests failed at Bun's 5-second default timeout. Establish whether they
  are slow or broken before changing anything.
- [ ] If only slow, give them the `{ timeout: 120_000 }` that `AGENTS.md` requires for
  subprocess tests. Do the same in `market-sim/cli.test.mjs`, which currently sets a limit
  on the child process but not on the test.
- [ ] Install Node 24 on Kali. The gate needs it and the machine has 22.
- [ ] Run `node scripts/agent/verify.mjs --only hub` to completion and keep its JSON line.
  The earlier full run took about ten minutes, so allow for that.

### 2. Merge the simulator

- [ ] Review the existing files: `scripts/benchmarks/market-sim.mjs` and
  `scripts/benchmarks/market-sim/{engine,risk,journal}.mjs`, `lab.json` and four test files.
- [ ] Open one pull request containing only the simulator. Confirm CI's bare `bun test`
  collects its 28 tests.

### 3. Resume after a real crash

Write the failing tests first, in `journal.test.mjs` and `cli.test.mjs`.

- [ ] Add `resumeJournal(source, destination, reduce, expected)` to `journal.mjs`.
  `expected` is the last acknowledged event count and chain tip, recorded outside the source
  file. It verifies the source, copies it to a new file and continues there. It never
  modifies the source.
- [ ] Handle a torn final line: discard it only if every event up to `expected` is intact.
  Refuse if the source is shorter than `expected`.
- [ ] Add a writer generation number. Resuming records a higher generation. Test that an
  old-generation writer cannot extend the resumed journal.
- [ ] Move the simulated supplier and refund outcomes out of process memory into a separate
  file. They stand for the outside world, so they must survive the crash and be looked up
  by operation ID before any retry.
- [ ] Add `--stop-after acknowledgment|provider-acceptance|refund-broadcast` and a `resume`
  command to the CLI. Each stop kills the process without cleanup.
- [ ] Test all three stops: the resumed run must match an uninterrupted run's payments,
  refunds, allocations and cleanup, with no duplicates. Recovery events make the journal
  roots differ, so compare outcomes, not roots.

### 4. Implement decision D1

The rule is in the spec under "Releasing loss budget". `risk.mjs` still holds the full cost.

- [ ] Add a `refundsUnused` flag to each synthetic supplier. Release the held cost per
  completed unit when it is true, and hold the full cost when it is false.
- [ ] Test each unit boundary, rounding, interruption mid-term with the supplier refund
  pending and then confirmed, and a supplier without a refund right.
- [ ] Add a report of 30-day sales capacity per product for a given capital. Check it
  against the figures in the [roadmap](2026-12-23-compute-market-roadmap.md).

### 5. Run the drill on the real machines

| Machine | Role in the drill |
|---|---|
| Mac mini | Only writer |
| M5 | Resumes from a copy after the mini's writer is stopped |
| Kali | Replays the final journal on x64; holds no keys and makes no decisions |
| iPhone | Off for the whole drill, to prove nothing depends on it |

- [ ] Check each host's identity first, using the existing SSH routes. Use a scratch
  directory and synthetic inputs only.
- [ ] Copy the journal continuously from the mini to the M5, and record the last
  acknowledged position on both.
- [ ] Stop the mini's process at each of the three points. Resume on the M5 only after
  confirming the old writer has stopped. If that cannot be confirmed, do not resume.
- [ ] Add a real-time mode (one virtual second per real second) and run the stress load for
  one hour under normal use of the mini. Record peak memory, disk growth and the slowest
  journal write.
- [ ] Replay the final journals on Kali and compare roots with the M5.
- [ ] Record results in `docs/plans/YYYY-MM-DD-market-device-drill-results.md`, including
  failures and anything not measured.

## Done when

- [ ] The simulator is on `main` and the hub gate passes on Node 24.
- [ ] All three crash points recover on the M5 with zero lost acknowledgments and zero
  duplicate payments, refunds or allocations.
- [ ] The M5 and Kali report identical roots for the same journal.
- [ ] The one-hour run has recorded measurements.

## What this will not prove

All the machines have one operator and may share a location and internet connection. The
drill does not show regional failover, independent signing, supplier behaviour or demand.
