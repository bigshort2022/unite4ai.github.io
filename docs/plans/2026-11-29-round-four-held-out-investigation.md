# Round four held-out performance investigation — 2026-11-29

## Problem statement

Round-three self-training raised familiar first-attempt accuracy from 83/100 to 94/100, but held-out pass@4 fell from 84/100 to 69/100. Which change is most likely to improve performance when precedence patterns change, without promoting a checkpoint that merely exploits the benchmark?

## Investigation method

Seven independent investigators examined competing hypotheses: H1 topology coverage, H2 teacher-selection skew, H3 update drift, H4 benchmark geometry, H5 repetition across samples, H6 supervision target, and H7 statistical/protocol artifact. They cross-checked the other hypotheses against raw generations, training inputs and code. I resolved disagreements by recomputing positional strata, enumerating counterfactuals and checking score definitions. No model was retrained, and no new model results are asserted. Confidence estimates below are judgments about the stated finding, not votes, causal probabilities or confidence intervals.

Unpublished evidence includes the round-three scorecard (`mac-mini-round3-scorecard.json`) plus the original run bundle at `/tmp/mac-lora-pilot-20261127/round3-v1/`: `fresh-train.json`, `eval-cases.json`, `{base_fresh,self_fresh}/train-winners.json`, `evaluation/{incumbent,base_fresh,self_fresh}.jsonl`, and `round3.py`. The matching generator is `../matched-v1/matched.py:13–39` and the training/sampling implementation is `../round2-v1/pilot.py:107–169,171–251`. Full-arm rows were checked independently against the domains and edges; aggregate findings below use the same holdout for all contrasts.

## Consensus findings, ranked by impact

### 1. The failure is a label-order shortcut on a cross-pair constraint (CONFIRMED observation)

**Confidence: 99% in the observed pattern; no claim about hidden mechanism.** H2, H4, H5 and H6 independently found supporting evidence; H1 and H7 confirmed the missing topology and geometry limits. Split fan-in prompts by which of the two outer-domain jobs must take the lower slot. This was an exploratory split, not a preregistered inference.

| Held-out fan-in stratum | Round two | Round three: base data | Round three: self data |
|---|---:|---:|---:|
| Earlier-lettered job has lower slot, pass@4 | 48/59 | 59/59 | 59/59 |
| Later-lettered job has lower slot, pass@4 | 36/41 | 22/41 | 10/41 |

All 26 incumbent-to-self pass@4 losses were in the second row. On the familiar twins of those **41** cases, self passed **38/41** even though the domains and exact valid schedule were unchanged. The failure is therefore not inability to emit those schedules. In sampled held-out outputs, self's single-edge errors shifted: the within-pair edge was violated on **5/400** draws vs **56/400** for round two; the cross-pair edge was violated on **112/400** vs **79/400** (overlapping counts; count edges on domain-valid outputs). The observations are consistent with relying on the earlier job when the outer pair is not directly ordered. They do not identify a particular internal heuristic.

### 2. Repeated answers amplify the held-out loss (CONFIRMED observation)

**Confidence: 99% for repetition at the logged decoding policy; low confidence that a sampler-only change is sufficient.** H2–H7 corroborated, with H5 isolating the arithmetic. Four sampled completions were identical on **98/100** held-out self cases versus **68/100** for round two and **66/100** for base-fresh. Four samples rescued only **1** self greedy miss versus **10** for either comparison arm. Self-fresh actually produced more valid individual samples than base-fresh (**275/400 vs. 268/400**), but covered fewer prompts (**69 vs. 81**). On **21 of 26** self losses against round two, greedy also flipped from correct to wrong. Substituting greedy for the fourth sampled draw on the saved records left self at **69/100**; round two went from 84 to 83. These are replayed draws, not new sampler measurements. Log unique *and* valid schedules; more diverse invalid answers are not progress.

### 3. Coverage is the first training lever; teacher and benchmark shortcuts obscure causality (LIKELY intervention)

**Confidence: 99% in the coverage and geometry facts; 75% that fixing coverage is the highest-value next training contrast, not that it will succeed.** H1 and H4 support the intervention; H2/H6/H7 supply controls and limitations. Every selected round-three training row has two disjoint within-pair precedence edges; neither 22-row fit sees cross-pair fan-in. The 100 matched pairs preserve the same unique solution between familiar and fan-in wording; a rule that minimizes named source slots can solve all 200 cases without reading target identities. These are new labeled instances, not new canonical geometries. Matching the feasible schedules still makes the transfer loss on this panel meaningful; it does not make the panel a general test of graph reasoning.

Rejection changes *which* prompts are taught: self verified 54/64 vs. base 33/64, but the two selected sets share only 8 of 22 examples. All shared prompts have identical canonical labels; the six-slot solver checked unique solutions. A simple shortage of reverse-order examples does not explain the result: self had **4/7** nested rows requiring reverse outer order vs. **3/9** in the base selection. The data and same-budget fits do not isolate the effects of prompt selection, optimizer trajectory or the objective. Earlier answer-only training improved transfer; that argues against switching to traces or preference loss before testing coverage alone.

## Disproved hypotheses and remaining uncertainty

| Explanation as stated | Verdict and evidence |
|---|---|
| Wrong or conflicting labels explain the arm gap. | **Ruled out on these data.** Verified targets were unique and identical on common IDs; independent scoring agreed on the outputs. |
| The runs used different startup weights or compute budgets. | **Ruled out in recorded provenance.** Both round-three fits report the same initial adapter, 22 rows, 48 microsteps, 12 updates and 7,392 processed tokens. Different update directions or checkpoint timing are not ruled out. |
| The score drop disappears when using one greedy call in the same four-call budget. | **Ruled out for the saved draws.** It did not recover held-out coverage. A wider sampler remains untested. |
| All the regressions are evaluation or sampling noise. | **Rejected on this panel for self vs. base in pass@4:** 1 paired gain, 13 losses; 95% paired-bootstrap interval −19 to −5 pp. Self vs. incumbent (−15 pp, unadjusted interval −26 to −3) is weaker under retrospective multiplicity corrections. One fit, one topology family and one decoding protocol do not establish general degradation. |
| The optimizer or answer-only objective is the primary cause. | **Unresolved.** No checkpoint trajectory or objective ablation; equal-budget round two improved held-out performance with the same general recipe. |

## First-principle research questions

1. **Can the checkpoint follow changed precedence constraints when allowed slots, labels, and shortcut cues stay fixed?** Change a binding source, target, or shared endpoint and require both answers to be correct when the unique schedule flips. Score by flip direction and topology. No threshold selection on round-three outputs.
2. **Does topology coverage help with the same answer labels and update budget?** Compare two solver-labeled arms with identical allowed-slot blocks and targets. Change only the precedence constraints used to express the target. Keep the round-two checkpoint as a no-update baseline. An improvement over both the disjoint-only fit and unchanged round two would support the intervention.
3. **Is the improvement actual constraint composition?** Use a separate topology and harder geometry where min-source/max-target fails and an edge cannot be reduced to independent allowed slots. If only the simple pairs improve, claim endpoint sensitivity, not compositional reasoning.

## Root-cause fix recommendations

| Finding | What to change | Implementation surface for round four |
|---|---|---|
| Missing cross-pair precedences and label-order shortcut | Replace winner-filtered all-disjoint data with a fixed, solver-labeled, matched topology contrast. Counterbalance the correct order of ambiguous jobs. Keep answer-only SFT, optimizer and decoding fixed. | New isolated `round4-v1/` generator, fixture manifest and train-data selector. Reuse `round2-v1/pilot.py` fit. |
| Current holdout permits source-only shortcuts | Add answer-changing endpoint pairs and a prespecified shortcut-negative guard. Keep every counterfactual and label/order rewrite together in the split and bootstrap. | New split and enumerator fixtures; score paired endpoints, per-family pass@4 and failures by edge. |
| Wrong completions repeat across samples | Measure unique parsed schedules and greedy-miss rescues. If needed, run one separate wider-sampler comparison on frozen weights at the same four-call budget. | New eval-only sampler variant; no concurrent training changes. |
| One terminal fit cannot establish that more steps help | Only if the coverage contrast fails, test intermediate checkpoints on a separate dev split with the fixed training roster. Keep the incumbent as the step-zero control. | Save updates 0/3/6/9/12; validate checkpoint choice before final test. |

## Next steps, prioritized

1. **Change data coverage, not teacher, optimizer or output format.** Start both arms from the winning R2 fresh adapter (`fd44a963…`). Use **11 new domain blocks × two answer orientations**, 22 examples each. Control: all disjoint. Treatment: three disjoint, four fan-in and four fan-out blocks. For each treatment row, find a disjoint control with the *same domains and unique gold solution*, and match the two single-edge survivor counts. Use exact solver labels for both; keep teacher rollout yield a separate metric. Balance source/target label roles, lower-slot orientation and edge display order across blocks. Keep seed/shuffle policy, rank, LR, 48 microsteps and 12 optimizer updates identical. Check and report actual token/padding parity before comparing; do not quietly compensate by changing the update count. This tests training coverage, no longer whether a model can supply its own labels at a fixed rollout budget.
2. **Freeze new train/dev/test blocks before fitting.** Treat prior panels as exploratory only. Keep relabelings, edge-order rewrites and counterfactuals together by canonical domain/template group; reserve geometry templates as well as exact IDs. Use a fresh fan-in/fan-out endpoint-flip panel as primary, a separate disjoint regression slice, and leave chains out of training for exploratory extrapolation. Include both source and target variations, and at least one predeclared shortcut-negative geometry stratum (do not pool it to hide regressions). Enumerate all 720 assignments for every fixture. For simple blocks require 4 domain-valid, 2 after either edge, and 1 after both; require the expected answer flip. This geometry can still reduce to two independent binary choices; it tests endpoint binding, not general composition. In irregular blocks match survivor profiles *within* contrasts instead of imposing 4/2/2/1 across different geometries.
3. **Predeclare a promotion gate.** On development data screen both fits without changing the final test. On the final panel choose fan-in/fan-out pass@4 (four samples, fixed temperature/top-p/cap) as the primary metric. Promote only with point gain **≥5 pp versus R2** and a **95% paired block-bootstrap lower bound above zero**, supported by the same-direction comparison with the disjoint control. Record greedy success, both-counterfactuals-correct, held-out chain/geometry slices, and diversity. Require the lower bound on primary greedy and shortcut-negative pass@4 to exceed **−5 pp** for a transfer promotion; otherwise keep R2 and report the limitation. Freeze the confirmation sample size up front and replicate on at least two independently drawn training rosters before treating a win as repeatable; case intervals alone omit training variance. At R3's 37% paired discordance, even 100 unclustered cases imply an approximate 12-point 95% half-width. A small screen is not a 5-point equivalence test.
4. **Use the cheapest control for the actual goal.** If only higher scheduling accuracy matters, benchmark the enumerating solver directly; it gives exact answers for this six-slot task and separates feasibility from the learning objective. If the goal remains model transfer and the coverage arm does not help, predeclare a fixed-compute wider decoder test on frozen weights or a checkpoint/anchoring ablation, one lever at a time. Defer checked intermediate states or preference training until failures persist under the matched data contrast.

### Verified construction fixtures

- **Target-only fan-in:** `A={3}, B=C={2,5}, D=E={1,6}, F={4}`. `A,D → B` yields `[3,5,2,1,6,4]`; `A,D → C` yields `[3,2,5,1,6,4]`. Domains and named sources are fixed; each edge halves the candidate set. This breaks source-only shortcuts, but a source-min/target-max heuristic can still pass.
- **Shortcut-negative target-only pair:** `A={3,4}, B=C={2,5}, D={1,6}, E={1,3}, F={4,6}`. The same target swap yields `[4,5,2,1,3,6]` and `[4,2,5,1,3,6]`; both need source A at its maximum. I enumerated both; each has profile 4/2/2/1. Disjoint controls `A→B,D→E` and `A→C,D→E` give the same respective golds and profiles.
- **Coupled diagnostic:** `A={1,2,6}, B={2,4,5}, C={3,4,5}, D={1,4}, E={3,5}, F={2,6}`. `F,B → E` yields `[6,4,3,1,5,2]`; `F,B → C` yields `[6,4,5,1,3,2]`. Both have profile 8/3/4/1. I verified by enumeration that an assignment can violate the `B` edge while using only values seen independently on each job among assignments satisfying that edge. A unary slot filter cannot represent the edge on this domain pool. This is fixture evidence, not measured model performance.

## Cross-reference evidence matrix

`+` corroborates directly or independently; `~` supports with caveat or not isolated; `−` reports evidence against the stated causal explanation; `—` not addressed.

| Finding | H1 | H2 | H3 | H4 | H5 | H6 | H7 |
|---|---|---|---|---|---|---|---|
| Training lacks fan-in; existing panel changes wording and imposes binding edges | + | + | + | + | + | + | + |
| Reverse-order failure and shortcut-capable geometry | ~ | + | ~ | + | + | + | + |
| Sample concentration amplifies coverage loss | — | + | + | + | + | + | + |
| Simple reverse-row scarcity explains the arm gap | ~ | − | — | ~ | − | — | ~ |
| Excess optimizer movement is established as the primary cause | — | ~ | ~ | — | ~ | − | − |
| Final-answer labels are corrupt or traces are required for any transfer | — | − | − | — | — | − | − |
| No effect on the observed held-out panel | — | − | − | − | − | − | − |
