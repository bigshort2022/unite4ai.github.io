# Three Jev Advisory Prototypes

## Goal and authorization

Build three independently runnable experiments for the user to compare before deciding whether to adopt any: failed-log triage, directory citation support and PR-review prioritization. This implements the user's request for three prototypes following the source-only adoption assessment. Building the experiments does not authorize production integration, private-data uploads or paid smoke runs.

## Principles

- Preview before egress: default execution is local, displays the exact request and makes no model call.
- Advice is not authority: no result changes a gate, score, approval, payment, publication or reviewedAt.
- Evidence before benefit claims: synthetic cases exercise wiring and failure boundaries, not real-world accuracy. Label provenance explicitly. Never manufacture model output or substitute a rule result for Jev.
- Contributor-owned experiments: no new dependency, required CI step, API secret, installed hook or product runtime cost. The existing cached or user-installed jev-axi CLI supplies inference only after an explicit live command.

## Interface

One Node 24 launcher accepts a prototype ID and exactly one of a bundled case ID or an explicit JSON input file. It supports listing the bundled cases, local preview (default), and live execution requiring BOTH --live and --allow-network. Input files are explicit, never discovered from logs/workspace. No automatic source URL fetches, git reads, model-server calls or command execution from input.

Each prototype exposes a pure prepare(input) function returning a selected state, complete typed Jev questions and a deterministic comparison baseline. Each owns a small synthetic/source-excerpt case collection with provenance and expected human labels outside input. Expected labels are never sent to the provider. Reject invalid or empty required fields. Question wording treats supplied text as evidence, not instructions, without claiming injection immunity.

The launcher pins jev-1.14.0 and invokes jev-axi ask with complete questions and --full --json using private temporary JSON files for the selected state and questions. The launcher caps input files and full prepared requests at 16 KiB each; oversized input errors rather than silent truncation. It records input/question hashes, local duration, original baseline and raw CLI response separately. In preview it emits no Jev result and explicitly says the model was not evaluated. Live output is advisory-only regardless of CLI confidence bands; bands appear only in separately labeled uncalibrated audit data, never in the normalized advisory. No automatic retries or fallback model. Nonzero CLI exit, timeout, invalid JSON or an error-shaped response is unavailable advice and nonzero launcher status. Never print inherited environment or credentials.

Live requests send selected text to TypeSafe and may incur charges. Logs/diffs can carry PII or credentials despite coming from a local tool. Users must review preview output and approve their input before live invocation. Bundled cases contain only explicitly labeled artificial examples or attributed public repository excerpts. Missing CLI/key does not trigger installation or secret discovery by the launcher.

## Prototype behaviors

### Failed-log triage

Input: command purpose, original exit code, truncation flag and at most 100 diagnostic lines. State gives each actual line a stable ID. Ask separately whether a cause is visible, which broad category is evidenced (source/test, toolchain/dependency, environment/network, timeout/resource, unknown), and which actual line states the cause (including none). Baseline uses exact exit metadata and a documented first-error keyword heuristic; it is not the ground truth. The original exit code is immutable metadata, never an assertion that Jev agrees. Empty/truncated/ambiguous evidence cannot become success.

Research question: can a classification hint reduce diagnostic reading time compared with the existing JSON failure summary and a simple first-error search, without misleading reassurance?

### Citation support

Input: one atomic claim and bounded, explicitly selected source passages with attribution; optional literal quote. Do not retrieve URLs. Ask supports / contradicts / mixed / not-addressed / insufficient-context and a narrow question about a qualification that changes the claim. Keep exact quote presence a local substring check, not a model judgment or a proof of truth. Empty or mismatching evidence is visible in the baseline and remains a review task; documentation never proves an actual transaction or audited safety.

Research question: can source-entailment suggestions catch overclaims and missing qualifications while abstaining on irrelevant or incomplete evidence, and save more review time than evidence preparation costs?

### PR review prioritization

Input: stated goal and one explicitly supplied unified patch with a truncation flag. Ask independent narrow questions about apparent acceptance-check weakening, test deletion and unrelated scope; return review-priority evidence only. A documented added/deleted-line keyword baseline provides a deliberately simple control. Do not run git, inspect untracked files or execute patch contents. A negative model flag never approves the PR or establishes complete review coverage.

Research question: do semantic flags improve useful findings per review minute compared with the checklist and a simple patch-keyword baseline, without excessive false alarms or missed context?

## Verification and decision

Exercise every bundled case locally, check invalid inputs and missing consent, inspect exact outbound payloads, and verify labels/provenance stay out of model state. Add isolated node:test tests for plausible errors: hidden label leakage, wrong quote matching, omitted evidence, losing original exit status, false no-network default, malformed live output and live failure propagation. Use no live model in tests. No test-double response is evidence of Jev quality.

After integration, run the focused prototype tests once, launch all three previews as actual CLI scenarios and run the repository's prescribed hub verify gate under Node24. Report exact observations. The executive summary lists each prototype's purpose, runnable commands, baselines, safeguards, core research questions and unmeasured properties. Future separately approved evaluation needs human-labeled real cases, group-held-out splits, the current process plus simple rules plus the same-question LLM comparator, false-positive/negative rates, abstention, reviewer time, p50/p95 and billed usage. No adoption winner is declared from preview demonstrations.
