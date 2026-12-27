# Citation-support pilot: Global Exchange directory claims

Run 2026-11-20. Live Jev (`jev-1.14.0`) on real directory claims with verbatim official-documentation evidence. **No human labels yet** — this pilot measures agreement and review load, not accuracy.

## What was run

- **66 atomic claims** from the `product` and `payment` fields of all 20 records in `apps/web/src/data/global-exchange.json` (`inputs/`).
- Evidence: up to 4 **verbatim** passages per claim from each project's listed official pages, retrieved 2026-11-20 by four collection agents (`manifest/` records URLs and evidence-gap notes). Only public text was sent.
- Judges, same two questions, same state:
  1. **Jev** via `run-pilot.mjs` → `results/jev-2026-11-20.json`.
  2. **Blind LLM comparator** (agent; saw only the inputs and question wording, not Jev output or manifest notes) → `labels/llm-comparator.json`.
  3. Exact-substring baseline (in each Jev result; the paraphrased claims essentially never match verbatim, so it carries no signal here).
- Reproduce: `JEV_AXI_BIN=<path> node run-pilot.mjs --live --allow-network`, then `node compare.mjs` → `results/comparison.md`.

## Observed results

| Measure | Value |
|---|---|
| Jev answers received | 66/66, no errors |
| Billed input tokens | 87,885 |
| Jev cost | **$0.0037** total (~$0.06 per 1,000 claims) |
| Local wall time per claim (incl. CLI startup) | p50 238 ms, p95 327 ms |
| Relation agreement Jev vs LLM | 52/66 (79%) |
| Qualification agreement (p≥0.5 vs label) | 47/66 (71%) |

Relation confusion pattern: **Jev was never more permissive than the comparator.** Every Jev `supports` (43) was also an LLM `supports`; all 14 relation disagreements are Jev answering `mixed`/`not-addressed` where the LLM said `supports`.

### Against collector-noted evidence gaps

While copying evidence, collectors reported 24 claims whose cited official text does not state (part of) the claim — e.g. Fetch.ai payment messaging (no relevant text at all), Uniswap "token liquidity", CoW "intent-based", AP2 "not itself a payment processor", io.net supplier earnings in IO Coin, Akash "independent" providers. These notes are a third, weak signal, not ground truth.

| | Jev | LLM comparator |
|---|---|---|
| Gap claims flagged (not `supports`) | **13/24** | 8/24 |
| Non-gap claims flagged (extra review load) | 10/42 | 2/42 |

The LLM's 8 flags are a strict subset of Jev's 13. **11 gap claims were rated `supports` by both** (e.g. `ap2--payment-2`, `io-net--payment-3`, `akash--product-1`, `vast-ai--payment-3`, `request--product-1`): mostly claims where the directory adds a characterisation ("independent", "centralized", "not a processor") or inference the source doesn't literally state. Neither judge reliably catches these.

Jev's relation confidence is informative: 15 answers had confidence < 0.5, and they concentrate in the disagreements. Its qualification Noul fires far more often than the comparator's (mean behaviour differs; neither is calibrated to this data).

## Interpretation

- **Cost and speed are not the question.** At ~$0.06 per 1,000 claims and ~0.25 s each, Jev is effectively free for a 20-record directory. The question is review value.
- **Jev behaves as a sensitive, noisy first-pass filter**: it caught more of the noted gaps than the LLM, at the price of ~4× more flags on claims with no noted gap. Whether those 10 extra flags are useful (they include real limits such as Olas prepaid applying only to some mech types) or noise needs human adjudication.
- **Both judges miss "editorial embellishment"** — words added by the directory that the source doesn't say. That failure is upstream: the claim wording, not the model. A deterministic check ("every key term of the claim appears in evidence") or tighter claim wording would target it better than any judge.
- **The pilot already found real directory issues**: several published claims cite a page that doesn't support them. That is useful regardless of Jev.

## Not established

Accuracy, precision/recall, false-support rate and reviewer time — all require **human labels**. The 66 claims are one directory at one date, written by one model family; collectors and comparator are LLM agents, so shared biases are likely.

## Next step (needs you)

Adjudicate the 25 disagreements in `results/comparison.md` and the 11 both-missed gap claims listed above (~36 claims, est. 30–45 min). With those labels, `compare.mjs` can report false-support and missed-gap rates for Jev vs the LLM, and you can decide between: (a) Jev as an advisory pre-review for directory edits, (b) a deterministic key-term check plus human review, or (c) no change.
