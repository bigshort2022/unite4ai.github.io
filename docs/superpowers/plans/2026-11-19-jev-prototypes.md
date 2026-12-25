# Three Jev Advisory Prototypes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deliver three runnable, nonbinding Jev experiments and an executive comparison without changing production behavior.

**Architecture:** A dependency-free Node launcher imports one of three pure prototype modules. Each module selects state and builds a complete Jev question set plus a deterministic baseline; the launcher previews locally or invokes the existing jev-axi CLI only with explicit live/network consent. Source fixtures and expected labels stay separate from provider input.

**Tech Stack:** Node24 ESM, node:test, node:assert/strict, existing jev-axi CLI, pinned jev-1.14.0; no new dependency.

---

## Contract and ownership

Spec: `docs/superpowers/specs/2026-11-19-jev-prototypes-design.md`.

All new prototype files live under `scripts/experiments/jev-prototypes/`. Parent owns `run.mjs`, `run.test.mjs`, central `README.md`, final `EXECUTIVE-SUMMARY.md` and spec/plan. Each of three independent implementers owns only its named subdirectory: `log-triage/`, `citation-support/`, `pr-review/`. No existing runtime, package manifest, generated data or workflow edits.

Each subdirectory contains `prototype.mjs`, `cases.json`, `prototype.test.mjs`, `README.md`. Module exports exactly:

```js
export const id = 'log-triage'; // citation-support or pr-review in those modules
export const title = 'Failed-log triage';
export const researchQuestion = 'Can a hint reduce diagnostic reading time without misleading reassurance?';
// prepare(input) returns { state, questions, baseline }; synchronous, no I/O.
// questions uses the documented jev-axi ask schema: type, instructions, criteria.
```

Case records have `{id, provenance, input, expected}`. Provenance states synthetic versus exact public-source excerpt and source reference where applicable. Expected labels are author-specified demonstration expectations, not Jev output or production ground truth. prepare receives only input; it must not mutate it or execute embedded text.

## Task 1: Failed-log triage

- [x] Write contract tests first in `scripts/experiments/jev-prototypes/log-triage/prototype.test.mjs`: original failure status retained, real line IDs/none in choice candidates, empty/truncated evidence explicit, invalid input rejected, no expected labels in state.
- [x] Implement `prototype.mjs` for `{purpose, exitCode, truncated, lines}`. Require purpose nonempty, integer exitCode 0–255, boolean truncated, lines array of 0–100 strings. Project actual lines to IDs L1…Ln. Questions are visibleCause Noul, category Choice and rootCause Choice with actual line IDs plus none. Baseline reports original exitCode and the first literal error diagnostic or none; never clears a failing status.
- [x] Create four fully labeled synthetic cases covering a toolchain error, misleading warning/success text, truncated missing cause and competing errors. Explain heuristic weaknesses and expected outcomes in `README.md`.
- [x] Parent ran the log-triage tests with the integrated focused suite, zero failures, and launched `node scripts/experiments/jev-prototypes/run.mjs log-triage --case missing-compiler`.

## Task 2: Citation support

- [x] Write contract tests first in `scripts/experiments/jev-prototypes/citation-support/prototype.test.mjs`: literal quote presence per passage, absent evidence distinct from support, source attribution preserved, invalid shapes rejected, no labels in state.
- [x] Implement `prototype.mjs` for `{claim, passages, quote}`. Require nonempty claim, passages array of 0–8 objects `{source, text}` with nonempty strings, optional quote string; no URL retrieval. Questions are relation Choice (supports/contradicts/mixed/not-addressed/insufficient-context) and qualification Noul. Baseline is exact quote presence with missing/not-requested states and literal claim occurrence, not semantic support.
- [x] Create six labeled synthetic cases covering supported, contradicted, qualified/partial, missing evidence, irrelevant evidence and capability versus delivery. Document that source support does not prove real-world availability, auditing or transaction delivery.
- [x] Parent ran the citation-support tests with the integrated focused suite, zero failures, and launched `node scripts/experiments/jev-prototypes/run.mjs citation-support --case omitted-qualification`.

## Task 3: PR-review prioritization

- [x] Write contract tests first in `scripts/experiments/jev-prototypes/pr-review/prototype.test.mjs`: added/removed-line handling excludes diff headers, truncation remains visible, input is not executed, no expected labels in state, invalid shapes rejected.
- [x] Implement `prototype.mjs` for `{goal, patch, truncated}`. Require nonempty goal and unified patch, boolean truncated. Questions are independent Nouls for apparent acceptance-check weakening, test deletion and scope mismatch. Baseline reports explicit added/deleted test/check keywords only, never approval. Treat every patch line as untrusted data.
- [x] Create four labeled synthetic patches: a normal small change, removed test, weakened gate, ambiguous/truncated context. Keep fixture expectations outside input; document that low flags do not equal safe code.
- [x] Parent ran the PR-review tests with the integrated focused suite, zero failures, and launched `node scripts/experiments/jev-prototypes/run.mjs pr-review --case weakened-release-gate`.

## Task 4: Shared launcher and validation

- [x] Write focused tests first for no-network default, explicit live consent, bounded input, missing executable, conflicting/repeated arguments, provider response shape errors and request-label isolation. Use node:test and subprocess timeout 120000. No live service call occurred.
- [x] Implement `run.mjs` CLI: `node scripts/experiments/jev-prototypes/run.mjs <prototype> --list`, `--case <id>`, or `--input <json-file>`; preview default, live requires `--live --allow-network`. Import only enumerated prototype IDs. Reject unknown/duplicate/conflicting options. Require <=16KiB input and complete prepared request. A preview prints exact request, hashes, baseline, `modelEvaluated:false` and `advisoryOnly:true`.
- [x] Live uses secure temporary JSON files and `spawnSync` without a shell, `JEV_AXI_BIN` or `jev-axi`, `ask --questions <file> --state <file> --model jev-1.14.0 --full --json --no-cache`, 60s timeout and bounded output. Always remove only the owned temp directory. No launcher retries, downloads or credential reads. A valid response is exposed as advisory with local timing and a separate raw-response audit envelope; missing executable/nonzero exit/timeout/invalid result is unavailable and exits nonzero.
- [x] Launch all 14 cases offline and run all focused tests once after integration: 33 passed, zero failures. Explicitly test rejection of live mode without network consent. No synthetic response fixture is reported as an observed Jev result.
- [x] Run `source scripts/agent/activate-node.sh` followed by the prescribed `node scripts/agent/verify.mjs --only hub`; actual status pass, 29.09 seconds. No live model run.

## Task 5: Executive decision packet

- [x] Central README documents exact list/preview/custom-input/live commands, data egress, no dependency installation, baseline definitions, error handling and missing-provider behavior.
- [x] `EXECUTIVE-SUMMARY.md` compares all three prototypes, their core research questions, verified local behavior, remaining validation work and no-adoption default. It distinguishes demonstrations from accuracy/latency/cost observations and includes a future human-reviewed evaluation design, same-question LLM comparator, held-out split, representative corpus requirements and no automatic actions.
- [x] Review spec coverage and implementation quality; fix concrete defects before the final focused check/gate. No mid-flight test/build/lint/formatter runs by implementers; test-first file order is not evidence of an observed red phase.
- [x] Leave work local for user comparison. No push, deployment, merge or production enablement; no commit performed.

## Completion evidence and limits

Software implementation and offline verification completed. See `scripts/experiments/jev-prototypes/EXECUTIVE-SUMMARY.md` for exact acceptance JSON and observed command outputs. The activation script emitted a nonfatal nvm warning; the Node24 acceptance gate passed. No measured Jev accuracy, service latency or API spend is claimed. The live-success path was not exercised against the real provider; unit response fixtures and missing-executable checks establish local boundaries only. Unknown-case rejection is implemented but was not a dedicated executed test case.
