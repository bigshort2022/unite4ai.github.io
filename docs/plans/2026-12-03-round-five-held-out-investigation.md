# Round-five held-out performance investigation — 2026-12-03

## Problem statement

Round-four replication improved sampled success over the round-two adapter on both rosters, but the direction of mixed versus disjoint training reversed and neither recipe passed both guardrails on both rosters. Round five should distinguish generating a legal schedule from using the precedence constraints to choose the right legal schedule. It should not spend another fit on the same topology mix by default.

## Investigation method

Five independent read-only investigations examined decoding, domain geometry, checkpoint dose, statistical precision and supervision. Cross-examination separated observed failure modes from their possible causes. The parent reclassified saved greedy outputs, rescored fixed four-call subsets, audited endpoint order and checked fixture feasibility. No models were run or trained for this investigation. Unpublished source: replication scorecard (`round4-replication-scorecard.json`), with raw records and the frozen fixture manifest in `/tmp/mac-lora-pilot-20261127/round4-replication-v1/{eval,eval-manifest.json}`. The [round-four protocol](2026-11-29-round-four-held-out-investigation.md) defines the original gate.

## Findings

| Finding | Confidence | Evidence and implication |
|---|---|---|
| Invalid slot assignments dominate greedy errors | High; directly counted | Across the four tuned adapters, 269/366 wrong primary greedy outputs (73.5%) had a duplicate/out-of-range slot or used a slot outside the job's domain. On the guard slice it was 90/107 (84.1%). These classifications precede edge checking; they do not reveal whether invalid outputs also violate precedence. The base assignment problem needs to be separated from edge ranking. |
| Sampling improved coverage more than the model's first answer | High; directly counted | Primary round-two greedy and pass@4 were 24/120 and 29/120. The fitted adapters improved pass@4 to 46–52/120 but greedy reached only 24–31/120. In each fit four samples rescued 21–25 primary greedy misses. Replacing the fourth sampled draw with greedy changed pass@4 by −2 to +2 cases depending on fit. Normalized plurality over parseable permutations, with earliest draw breaking ties, was 28–33/120, below pass@4 for all four fits. |
| The repeatable gain is from the fit, not from mixing topologies | High for this tested contrast; not a general equivalence claim | Mixed minus disjoint was −2.5 pp on A, +4.2 pp on B; shared-case mean +0.8 pp (95% paired interval −2.5 to +4.2). The interval is conditional on two rosters. Greedy/guard noninferiority on A was not established; both guard point gains were positive. |
| The old endpoint-change measurement bundled two changes | High; directly checked | The replication evaluator reversed the order of the two displayed edges between variants in all 38 fan-in and 38 fan-out pairs. Pair scores still measure success on both valid prompts, but they don't isolate the changed endpoint. Hold the stable source order (fan-in) or stable target order (fan-out) fixed in each new pair. |
| The simple fixture pool does not isolate genuinely coupled precedence | High for these fixtures | In the replication holdout, 17 displayed edges cannot be represented by slot filters on the two endpoints alone. However, every edge's satisfying set is recovered by filtering on its satisfying per-job slot projections across all six jobs. The earlier coupled 8/3/4/1 fixture has a counterexample even when all six projections are used. Treat its larger-pool geometry as a separate stress test; do not infer wider precedence transfer from the four-candidate panel. |
| The old shortcut guard is too weak; nominally different domains can be structurally identical | High; independently reproduced | A baseline that maximizes the number of source-minimum and target-maximum matches without checking any edge solved **114/120 primary and 29/32 guard** cases. After removing slots that never occur in a domain-feasible permutation and quotienting job renaming and slot reflection, 60 primary blocks collapse to **15 domain geometries**; 33 of the 60 overlap roster A and 50 overlap B at this domain-pool level. This is not exact prompt or answer leakage. Existing intervals resample endpoint pairs, not additional dependence across effective geometry groups. |
| Neither stopping time nor a process objective has been tested | High for the evidence gap; low for either causal claim | Only terminal 12-update adapters were evaluated, at the same LR and label budget. The fits used final-answer labels, not domain checks, rejected candidates or an intermediate trajectory. Neither train loss nor a single terminal comparison locates a better checkpoint or proves that adding traces will help. |

The 32-case guard contained just 16 independent endpoint pairs. On A, guard point gains for disjoint and mixed were +6.25 and +3.125 pp; paired lower bounds were −9.375 and −15.625 pp. From observed between-pair deltas, a normal-approximation planning sensitivity is roughly 200–310 pairs to estimate a near-zero guard effect to ±5 pp at similar variance. The proposed larger screen is still not powered to certify a small negative margin by construction. Do not relax the gate, pool the guard into the primary slice or characterize inconclusive guardrail results as regressions.

## Explanations not supported

| Claim | What the evidence rules out |
|---|---|
| The tested mixed recipe is a reliable improvement over disjoint-only training | It did not win both rosters and the pooled interval included zero. A different coverage distribution may still help. |
| Almost all failures are ignored precedence edges | Most wrong greedy outputs already violate simpler constraints; precedence also remains a real error mode among domain-valid permutations. |
| Greedy substitution or majority vote recovers the observed sampled gains | The saved fixed-budget greedy substitution gave no consistent gain, and plurality underperformed the four-sample validity ceiling. A different decoder has not been tested. |

## First-principles question

**With domains and all-different supplied by enumeration, does changing only a binding precedence endpoint flip the model's preference between the two unique answers?** The two prompts must share the exact same candidate set while reversing which schedule is correct. This separates elimination of invalid answers from precedence-sensitive ranking. Neither explains overall transfer by itself.

## Recommended R5 experiment: freeze weights and change only candidate selection

1. **Frozen models and controls.** Run round two plus the four completed replication adapters on the Mac mini, without refitting or checkpoint selection. For each checkpoint measure free greedy under the original prompt and domain-constrained top-1 under the same prompt. In the latter, enumerate permissible all-different assignments using only domains, and score each complete canonical JSON answer with the frozen model. Rank by summed conditional completion log-probability, including termination consistently; validate prompt/completion boundary and canonical token lengths on a dry run. Never use precedence or the answer key to generate, prune, score externally or break ties among candidates. The outcome scorer uses the exact solver only after ranking.
2. **Fresh held-out panel.** Target 60 primary endpoint pairs and 60 coupled guard pairs, separately balanced by fan-in/fan-out, with 240 prompts total. Keep all non-viable slot values out of the split key: canonicalize the effective domain geometry after enumerating all-different assignments and excluding slot values that never occur. Hold out these geometry groups (including mirrors) from all prior fitting/dev/test data; reserve distinct groups for any local pilot. Keep candidate pools identical and matched single-edge survivor counts within each pair. Hold edge order fixed *within* a pair; balance order between pairs. Require the new guard to beat the old test in two specific ways: both correct answers must defeat the predeclared extrema-scoring baseline, and each variant must have at least one edge whose satisfying schedules cannot be represented by per-job slot filters. Allow larger domain pools if needed; stratify and report by candidate count. Do not silently relax the guard or group split if the target sample size is unavailable.
3. **Score one returned answer.** Primary: top-1 accuracy on the fresh primary slice. Also score both endpoints top-1, free greedy, coupled-guard top-1, and the proportion of pairs where the gold-vs-sibling log-probability margin favors the correct answer in *both* directions. A margin flip is not necessarily a top-1 success if a third candidate wins. Report uniform-candidate top-1 chance (`1 / pool size`), the extrema heuristic and full enumeration with precedence as non-LLM references. No assisted pass@4 headline: more guesses can mechanically cover a small pool. Report inference wall time, candidate-token evaluations and peak memory; one returned answer does not equate scoring the pool with one free generation.
4. **Decision rule.** Prespecify assisted round two versus free-greedy round two as the primary decoder contrast. Require at least +5 pp primary top-1 gain, a paired 95% lower bound above zero, and a coupled-guard lower bound above −5 pp; otherwise report no promotion. Bootstrap whole effective-geometry groups (one endpoint pair per group), stratified by topology. The fitted adapters are secondary diagnostic arms. To claim an effect of tuning rather than filtering, compare them with round two under the *same* constrained scorer; require positive top-1 and both-endpoint effects in both rosters and a positive paired lower bound on the shared-case mean before claiming a reliable gain. Do not promote a best-of-four adapter selected on test. The unassisted default remains round two unless a new run passes its existing unassisted gate.

A read-only construction probe found 30 guard pairs per family in 7,699 draws, excluding the effective geometries from round four and its replication. Their candidate pools ranged from 6 to 24. That establishes a practical sampling target, not a frozen panel; production filtering must also exclude earlier splits and recheck the shortcut baseline after final label and display-order balancing.

## Next steps, conditioned on the result

| R5 observation | Next action |
|---|---|
| Constrained ranking helps, and gold preference reliably follows the endpoint | Use the domain-only decoder for an assisted application if runtime and guard pass. Before claiming broader transfer, repeat on genuinely coupled fixtures. If tuning is still the goal, test whether explicit slot/permutation checks can teach the free model to recover that gain. |
| The preference moves in the correct direction but the wrong answer still ranks first | At the same starting checkpoint, compare positive-only SFT with contrastive supervision from solver-derived hard negatives: each negative must be a domain-valid permutation satisfying exactly one edge (include the sibling gold when it qualifies). Match geometry rosters, optimizer updates and scored-token budget; evaluate unassisted greedy and both-endpoint success on fresh geometries. If the scores barely respond to the edge at all on coupled cases, prioritize checked candidate-elimination supervision alongside identical-prompt answer-only SFT instead. |
| Neither structured nor unassisted ranking improves | Keep R2; separate targeted coverage of truly coupled constraints or checked intermediate supervision from a checkpoint-dose sweep. There is no evidence to choose a larger LR, new teacher or broad RL rollout now. |

If the practical task is six-slot scheduling rather than measuring model transfer, use the exact enumerator: the post-hoc check found one valid schedule for all 200 replication holdouts. This is not evidence that the LLM solved them.

## Cross-reference evidence matrix

`+` corroborates, `~` compatible or qualified, `−` challenges, `—` not investigated.

| Finding | H1 ranking | H2 geometry | H3 checkpoints | H4 precision | H5 supervision |
|---|---|---|---|---|---|
| Sampled gain does not identify a greedy or ranking gain | + | ~ | + | ~ | + |
| Legality and edge ranking are separate failure modes | + | + | + | — | + |
| Mixed advantage changes sign rather than replicating | + | + | + | + | + |
| Small guard is inconclusive for a −5 pp margin | ~ | ~ | + | + | ~ |
| Optimizer dose or a new objective is not identified by saved outcomes | ~ | ~ | + | ~ | + |
