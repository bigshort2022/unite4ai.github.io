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
acknowledged only once it is stored on a second machine is necessary. It was added
afterwards; see the follow-up below.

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

## Follow-up: store it on a second machine first

Same day, with the new `--follower` option. The mini acknowledged an event only after the M5 had
saved it too, over the existing SSH route.

| Test | Result |
|---|---|
| Writer killed mid-load, five times | **No acknowledged event lost.** Both machines held the same count each time: 113, 117, 121, 125 and 129 |
| Two of those resumed on the M5 from the mini's true position | Accepted; all 20 orders delivered; M5 and Kali roots identical |
| M5 took over while the old writer was still running | The old writer stopped itself. The M5 finished the run |
| Follower process killed, then frozen | The writer noted the loss and kept running on its own |

### Added delay

Each run wrote about 3,600 events, one straight after another. Two runs each way.

| Per event | Mini only | Mini and M5 |
|---|---:|---:|
| Median | 5 ms | 10 ms |
| 99th percentile | 7 to 9 ms | 96 to 97 ms |
| Slowest | 14 and 70 ms | 102 and **523 ms** |

A typical event fits easily within the 250 ms target, but one of about 7,200 did not. Network
pings between the machines ranged from 4 to 82 ms at the time, so the connection is a likely
cause of the slow events. A wired link was not tested.

### What remains unprotected

- **After the follower is lost,** new orders stop, but events for existing orders are saved on the
  mini only. If the mini is then lost too, those events are gone.
- **Do not resume the M5 copy while a writer that lost its follower may still be running.** That
  writer no longer asks the M5 for confirmation, so it will not notice the takeover.
- When a follower freezes, the writer waits up to two seconds once before carrying on.
- A lost follower is not reconnected during a run. Stop and resume with a new one.
- The writer was killed, not cut off from power or network.

## What to do next

1. Repeat the delay test over a wired connection.
2. Decide how to bring back a lost follower without stopping the run.
