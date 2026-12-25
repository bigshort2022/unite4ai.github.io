# Market simulator: device drill results

Run 2026-12-25 for [plan 1, task 5](2026-12-23-market-lab-and-device-drill.md). Synthetic data
only: no payments, suppliers, wallets or keys. All three machines had identical code.

## Result

**A crashed run on the Mac mini was recovered on the M5 at all three planned points, with
nothing lost or repeated. Losing the whole mini is different: one acknowledged event was lost.**

| Machine | Role | Node |
|---|---|---|
| Mac mini, 64 GB | Only writer | 26.15.0 |
| M5, 32 GB | Resumed the runs | 24.23.0 |
| Kali x64 | Replayed the final journals | 24.24.0 |

## 1. Process crash, disk intact

The writer was killed with SIGKILL and confirmed gone. Its files were then copied to the M5 and
resumed there.

| Killed after | Position on both machines | Repeated or missing effects | M5 and Kali roots | Outcome vs uninterrupted run |
|---|---:|---:|---|---|
| Orders acknowledged | 6 events | 0 | Identical | Same |
| Supplier accepted | 20 events | 0 | Identical | Same |
| Refund sent | 24 events | 0 | Identical | Same |

## 2. Whole machine lost

The files were copied to the M5 in a loop, pausing one second between copies. After 60 seconds
of live load the writer and the copying were killed together, and nothing more was copied.

- The mini had acknowledged **168 events. The M5 had 167.**
- Given the mini's true position, resume refused.
- Given only the M5's own records, resume **succeeded without noticing the missing event**.

The lost event was a batch of price quotes, so nothing was owed. It could as easily have been a
payment. **Copying after the fact is not enough.** The design's rule that an event is
acknowledged only once it is stored on a second machine is necessary, and the simulator does
not implement it.

## 3. One hour in real time

The mini ran the stress load for a real hour alongside its normal work.

| Measure | Result |
|---|---:|
| Quotes, orders | 36,000 quotes, 20 orders, all delivered |
| Peak memory | 51 MB |
| Journal size | 750 KB, 3,745 events |
| Slowest event, including saving to disk | 243 ms |
| Furthest behind schedule | 252 ms |
| Copies to the M5 | 1,958, none reported failed |
| System load average (sampled) | 7 to 21 |

The final journal replayed to the same root on all three machines.

The design targets a batch every 250 ms. The slowest event nearly used that up, before adding
any wait for a second machine. That target needs its own measurement.

## Problems found

- **The final copy was incomplete.** The copy loop stopped when the run ended, without a last
  pass, leaving the M5 14 events and the completion line short. Replay refused the partial file.
  After one more copy it passed. The loop was a throwaway drill script, not part of the simulator.
- **The drill script first reported mismatches** because it cut off its own saved output.
  Replaying the journals again on the M5 and Kali showed that they matched.

## Not tested

- The iPhone was not checked or confirmed off. Nothing in the drill contacts it.
- The mini was not powered off and its network was not cut. Processes were killed instead.
- Outside effects were a copied file, not a real supplier or blockchain that can be queried.
- Fencing across machines: the old writer was confirmed stopped by hand.
- The hour covers the load only. Setup and the 37 days that follow ran at full speed.
- Independent locations, internet connections or operators.

## What to do next

1. Acknowledge an event only after a second machine has stored it, then repeat part 2. The
   target is zero acknowledged events lost.
2. Measure how long that adds between the mini and the M5, against the 250 ms target.
3. Decide what happens when the second machine is unreachable. The safe choice is to stop
   accepting new orders while refunds and shutdowns continue.
