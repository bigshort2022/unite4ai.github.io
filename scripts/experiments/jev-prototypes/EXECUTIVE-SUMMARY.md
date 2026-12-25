# Executive summary: three Jev prototypes

## Decision in brief

Three runnable advisory experiments exist. **None is enabled in production or CI. Only citation support has been tested with live Jev requests, and the result is: do not use Jev to approve directory claims.** Log triage and PR prioritization have never been run against a model, so their accuracy, latency and spend remain unmeasured. Human-time savings are unmeasured for all three. All 14 bundled cases are explicitly synthetic; the citation pilot used real directory claims instead.

On the 33 disputed claims that a human labeled, Jev agreed with the human on 15 and missed 14 of the 24 problem claims. The pilot recommends claims anchored to a stored source quote, checked by deterministic tests. See the [adjudication report](citation-support/pilot/ADJUDICATION-REPORT.md).

Log triage is the simplest candidate for measuring a developer-time benefit. PR prioritization has the broadest context requirements and greatest risk of unhelpful flags. Both are hypotheses. Retaining the existing human/rule-based process is a valid outcome.

## Citation-support pilot results

Run on 2026-11-20 with `jev-1.14.0`, over 66 claims from the 20 Global Exchange records and public official-documentation excerpts. The project owner labeled the 33 disputed or gap-flagged claims on 2026-11-22: 9 were fully backed and 24 were not.

| Judge, on the 33 labeled claims | Agrees with human | Problems caught (of 24) | Problems missed | Unneeded flags (of 9) |
|---|---:|---:|---:|---:|
| Jev | 15 | 10 | 14 | 4 |
| General-purpose AI (blind comparator) | 10 | 1 | 23 | 0 |
| Flag everything for human review | 24 | 24 | 0 | 9 |

All 66 Jev requests were answered. They used 87,885 billed input tokens, about $0.0037 at the listed price. Local time per claim, including CLI startup, was 238 ms at p50 and 327 ms at p95.

These scores describe the disputed half of the claims, chosen because problems were likely, not the whole directory. They come from one human referee, one model version and one run. Method and caveats: [pilot report](citation-support/pilot/REPORT.md) and [adjudication report](citation-support/pilot/ADJUDICATION-REPORT.md).

## The prototypes

| Prototype | What the runnable experiment produces | Current comparison baseline | Main value hypothesis | Main risk |
|---|---|---|---|---|
| **Failed-log triage** | Exact selected log state; three questions for visible cause, broad cause category and actual line ID or none; unchanged original exit code | Existing failure metadata plus the first literal error-keyword line | Direct attention to a useful diagnostic sooner | Omitted early cause, multiple failures, misleading success text or sensitive logs |
| **Citation support** | One claim plus attributed passages; supports/contradicts/mixed/not-addressed/insufficient-context and omitted-qualification question | Exact quote/claim substring matches per passage | Catch unsupported or overbroad directory assertions | Source selection/curation cost, false support, confusing documentation with actual service/payment delivery |
| **PR-review prioritization** | Explicit patch plus goal; independent flags for weakened gates, deleted coverage and unrelated scope | Keywords on actual added/deleted lines, excluding headers and context | Improve useful reviewer findings per minute | Equivalent replacements outside the excerpt, truncation, false alarms or misplaced reassurance |

Every prototype has its own input preparation module, question wording, demonstration cases, boundary tests and README. One shared launcher defaults to offline preview; an existing jev-axi installation supplies inference only when both live/network flags are present. The CLI's general-purpose triage/review commands remain available; the small custom question sets here make exact wording and same-question comparisons reproducible, not a second product classifier.

### Core research questions: failed-log triage

1. Does the hint reduce **time to the correct causal diagnostic**, compared with reading the existing failure JSON/tail and a simple error search, after accounting for excerpt preparation?
2. Can it abstain when the cause is absent or multiple causes compete, rather than confidently selecting a downstream wrapper message?
3. How much surrounding context is necessary, and does changing the excerpt or option order change the suggested line/category?

A positive result requires reduced total investigation effort without increased false reassurance. A failing original process remains failed irrespective of any answer.

### Core research questions: citation support

1. Can it distinguish exact quotation from actual **support of the whole qualified claim**, including omitted eligibility, availability or refund restrictions?
2. Can it distinguish documented capability from an observed transaction, completed task, audit or guarantee, and abstain when the needed evidence is absent?
3. Does the net reviewer-time saving exceed the effort to isolate atomic claims, select trustworthy excerpts and adjudicate ambiguous cases?

A positive result requires useful detection of unsupported claims with a low false-support rate. The pilot did not meet that bar: Jev answered `supports` on 14 of 24 problem claims. It did not measure reviewer time (question 3). A model result never marks a source authentic, advances reviewedAt or certifies a provider.

### Core research questions: PR prioritization

1. Do semantic flags find meaningful acceptance weakening or lost coverage beyond what a simple patch-keyword heuristic catches?
2. Can they distinguish actual coverage loss from an equivalent rename/move/replacement, especially with incomplete context?
3. Does prioritization improve useful findings per review minute without distracting reviewers with false alarms or causing them to skip unflagged changes?

A positive result must account for missed issues and the cost of reviewing bad flags. No negative flag means approved, verified or secure.

## What was actually verified

These checks cover the prototype software and were made before the pilot, except where noted.

- **33 focused tests passed**, zero failures. These cover the prototype baselines, input validation, real diff-line handling, missing/truncated evidence, original exit metadata, label isolation, network-consent rejection, missing executable handling and provider-response parsing. Response-parser fixtures are unit-test inputs, not model results.
- The tests launched **all 14 bundled previews**. A separate observed CLI launch exercised one example from each prototype and printed its actual payload and baseline with `modelEvaluated:false`.
- The repository's required hub gate passed validation, typecheck, build and existing tests under Node24. The activation script emitted a nonfatal nvm alias warning; the subsequent gate accepted the runtime and completed. No unrelated runtime-setup fix was made.
- Static reviewers checked runtime/process boundaries and judgment/case semantics. Review identified missing retention of the original CLI response; it is now preserved separately from normalized advisory fields, with a regression assertion.
- **The later citation pilot made 66 live Jev requests and used a separate AI comparator.** It sent only public text. It exercised authentication, billing and the live path for citation support.
- **No live request was made for log triage or PR prioritization, and no private log or diff was uploaded.** Their live path is opt-in, and its local failure/response boundaries were checked.

Observed standalone preview payload sizes, not token counts or API usage:

| Prototype | Synthetic cases | Questions per request | Observed example request bytes |
|---|---:|---:|---:|
| Log triage | 4 | 3 | 4248 |
| Citation support | 6 | 2 | 3544 |
| PR prioritization | 4 | 3 | 3400 |

The payload examples were `missing-compiler`, `omitted-qualification` and `weakened-release-gate`, respectively. Byte counts do not establish model latency, cost or accuracy.

Acceptance-gate result for the original prototypes, before the pilot:

```json
{"status":"pass","steps":["hub-validate","hub-typecheck","hub-build","hub-test"],"log":"/Users/b33j/.config/superpowers/worktrees/unite4ai/global-exchange/.agent/logs/verify-2026-11-20T04-59-14-280Z.log","seconds":29.09}
```

Tests were authored before implementation where assigned, but no pre-implementation red test run was performed. No red/green TDD claim is made.

## Try them before deciding

From the repository root:

```sh
node scripts/experiments/jev-prototypes/run.mjs log-triage --case missing-compiler
node scripts/experiments/jev-prototypes/run.mjs citation-support --case omitted-qualification
node scripts/experiments/jev-prototypes/run.mjs pr-review --case weakened-release-gate
```

These are local previews. Use `--list` to choose other cases. Use `--input /path/to/approved-input.json` for your own correctly shaped input; the per-prototype READMEs document each shape. After inspecting the preview, `--live --allow-network` sends that selected state to TypeSafe through an already installed CLI, using contributor credentials and spend. No dependencies are installed automatically. Logs/diffs can contain secrets or PII; the launcher does not certify their safety. See [operating instructions](README.md).

## Evidence needed for the next decision

For citation support, the pilot covered real examples, human labels for half of the claims and a comparison with a general-purpose AI. It had no held-out split and did not measure reviewer time. Re-test it only if the directory grows to hundreds of claims. The steps below still apply in full to log triage and PR prioritization.

1. **Select representative real examples and approve egress/spend.** Begin with a small feasibility sample for each promising prototype; collect a few hundred independent examples only if that workload exists. Do not count repeated logs, claims from the same source or hunks from one PR as independent evidence.
2. **Create human labels independently of model output.** Record cause/line visibility for logs, relation/qualification for citations and adjudicated review findings for PRs. Allow disagreement and unknowns. Keep expected labels out of model state.
3. **Make an honest comparison.** Human-only current process, documented deterministic baseline, pinned Jev and a separately authorized generative LLM all receive the same evidence; Jev/LLM answer identical decomposed questions. Randomize review order and account for learning effects.
4. **Split by underlying incident/source/PR.** Tune questions on development examples, freeze them, and evaluate once on held-out groups. Include omitted evidence, misleading instruction text, conflicting sources and alternative option orderings. Mark synthetic stress tests separately from real traffic.
5. **Measure total value and failure modes.** Per-class precision/recall, false reassurance/false support, abstention/coverage, useful findings and reviewer minutes including preparation, end-to-end p50/p95, actual billed tokens and failure rate. No universal confidence threshold is selected from the demonstrations.
6. **Choose adopt, revise or reject per prototype.** Keep all advisory-only until there is evidence of net value; reject when a rule or manual review is simpler/better. Any future production or mandatory-CI integration is a separate policy decision because the platform's approved design prohibits new paid judging infrastructure.

[Current vendor pricing](https://docs.typesafe.ai/models.md) lists $0.042 per million input tokens and free output. At an assumed 2,000 billed input tokens/item, 1,000 items would cost $0.084 in Jev input charges. This is an illustration, not a measured bill (the pilot averaged about 1,330 tokens per claim), and excludes data preparation, human labels, retries and comparator inference. Vendor limitations include adversarial steering, numeric imprecision and option-order effects: [model jaggedness](https://docs.typesafe.ai/model-jaggedness.md).

## Delivery state

The prototypes, pilot data and reports are published in [PR #112](https://github.com/bigshort2022/unite4ai.github.io/pull/112). Nothing is enabled in production or CI. Existing site behavior, deterministic evaluation scores and acceptance gates remain unchanged.
