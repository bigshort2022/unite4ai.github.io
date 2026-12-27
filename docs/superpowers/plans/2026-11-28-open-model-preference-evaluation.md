# Open-Weight Evaluation and Human Preference Workbench Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use subagent-driven-development or executing-plans to implement task-by-task. Steps use checkbox (`- [ ]`) syntax. This is a proposal; implementation, model execution, downloads, deployment and dataset publication require separate authorization.

**Goal:** Let contributors reproducibly evaluate diverse open-weight models, review their responses blind, publish verifiable aggregate evidence, and export consented preference data for optional DPO/RLHF research.

**Architecture:** Extend Unite4AI's existing local runner and static evaluation hub, retaining local private artifacts and deterministic public validation. A separate localhost-only Bun review workbench reads contributor-selected local artifacts and stores annotations in SQLite; public Astro pages render explicitly published, small, aggregate preference records without a hosted backend. Kafka is not required. Automated scores, subjective human preferences and training outcomes remain separate evidence classes.

**Tech stack:** Existing Bun/TypeScript, Zod, Astro, vanilla browser modules, built-in `bun:sqlite`, `node:test`/Bun test; MLX, llama.cpp or Ollama behind an owner-approved OpenAI-compatible local endpoint. No new package dependencies or external services without separate approval.

**Sources:** `docs/superpowers/specs/2026-11-14-evaluation-first-hub-design.md`; `docs/superpowers/plans/2026-11-14-eval-runner.md`; the newer worktree's `docs/superpowers/specs/2026-11-22-agent-evidence-design.md` and its existing repeat-run/BFCL plans.

**Design reference:** [`AAdesign.MD`](../../../AAdesign.MD) captures the inspected Artificial Analysis comparison and evaluation layouts and specifies their adaptation to Unite4AI. Read it before implementing the local review or public evaluation surfaces; this plan remains authoritative for functional and security contracts.

---

## Baseline and decisions

- The inspected `/Users/b33j/unite4ai` checkout has the original GSM8K and canary suites. `/Users/b33j/unite4ai-bfcl-review` contains a newer runner with repeat-run, tool-selection and BFCL work. These are separate worktrees; do not assume every newer-worktree change is merged. Before implementation identify the owner-approved integration branch and its exact commit, reconcile existing plans and reuse already-landed features. Do not switch or modify existing worktrees without authorization.
- Current public-site design is static, low-cost, Git-based, deterministic-score only, with results limited to 16 KiB and no raw transcripts in Git. Human preferences are inherently subjective: amend the existing spec to define a **separate human-reviewed evidence type**, with deterministic aggregation over recorded votes, not a silent change to existing automated scores. Preserve the static site and its cost constraints. Treat this amendment as proposed until reviewed.
- Existing transcripts contain a prompt hash and reply, not necessarily the prompt text. The private review pack must reconstruct exact messages from the pinned benchmark version/source and verify each hash, or fail; a hash is not recoverable text. For suites requiring private source, the contributor supplies the authorized source locally.
- Frontend-design skill was requested but is unavailable in this environment. The implementing agent must check for and invoke an installed frontend-design skill; if unavailable, apply the explicit design and browser acceptance criteria below and report the limitation. Do not claim the skill was used when it was not.
- No new dependencies without the owner's explicit approval, per `AGENTS.md`. No real model calls in CI. Run any real inference only against a named, owner-approved idle server and preapproved models. No paid APIs, training, model downloads, or external publication are authorized by this plan.
- Preference reviews are not necessarily RLHF: pairwise labels support evaluation and DPO; RLHF requires a separately trained reward model and reinforcement-learning optimization. No claims of model improvement before a held-out evaluation.

## End-to-end contract

1. A benchmark pins source, licence, harness version, prompt template, item IDs and split. A run records model repository/revision and weight hash when available, adapter, runtime/version, format, quantization, hardware, generation parameters, seed and whether seed compliance is known. Missing facts are marked unknown, never inferred.
2. The runner writes a locked, resumable, local transcript. A completed run has an immutable manifest and content hash. Partial, truncated, errored or timed-out runs never become complete public results; a timeout is an explicit outcome, not a fabricated score.
3. A review pack is generated locally from two completed runs with identical benchmark version, item set, split, prompt-template version and per-item prompt hash. It reconstructs and verifies actual messages, pairs identical items and records exact run identities. Incompatible, incomplete or missing prompts fail closed.
4. A reviewer sees blinded, randomized A/B responses and chooses A, B, tie, neither or skip. The mapping and randomization seed are private and persisted before the first vote. Answers and prompts are untrusted text, never executable markup. Resume retains presentation order. Votes have stable item/reviewer IDs and append-only revisions; latest valid revision is counted once.
5. A review remains local unless the reviewer explicitly exports a redacted aggregate or a separately authorized training dataset. Public records contain no prompt/reply text, credentials, private paths or identity beyond an explicitly chosen public handle. Publish only aggregate counts, denominator, benchmark and setup identity, review protocol/version, dates, and hash-linked evidence; never imply a hash proves claims or independent review.
6. Split by prompt and near-duplicate group before comparisons/training; immutable held-out evaluation sets are not used to train or tune model, judge, thresholds or prompt. Record overlap checks and benchmark contamination limitations. Derived reviews retain deletion/consent lineage; immutable/public artifacts cannot promise retroactive erasure: warn before export.
7. Report win/loss/tie/neither/skip separately. Win rate uses `(wins + 0.5 * ties) / (wins + losses + ties)` and explicitly excludes neither/skip, reporting their counts. Report item-clustered bootstrap confidence intervals, seed and resample count; repeated votes on one prompt are not independent prompts. Empty denominator shows no estimate. Human judgment is self-reported and not proof of model quality or verified reviewer independence.

## File map

Paths below are relative to the owner-approved integration checkout; confirm names against that baseline first.

| Area | Files and responsibility |
|---|---|
| Spec | Amend `docs/superpowers/specs/2026-11-14-evaluation-first-hub-design.md`; if present, amend `docs/superpowers/specs/2026-11-22-agent-evidence-design.md` for reviewed preference evidence and privacy. Preserve existing deterministic automated-score policy. |
| Contracts | Modify `packages/schema/src/index.ts`, `apps/web/src/content.config.ts`, `packages/core/src/validate-evals.ts`; create `packages/core/src/preferences.ts` for pure pairing/aggregation. Keep mirrored schemas synchronized. |
| Runner | Modify `apps/cli/src/eval/{suites,run,client,args}.ts` and `apps/cli/src/index.ts`; create `apps/cli/src/eval/{review-pack,episodes,sandbox}.ts` and suite modules named below. Reuse existing repeat/BFCL components on the chosen baseline. |
| Local workbench | Create `apps/cli/src/review/{server,store,validation,export}.ts` and `apps/cli/src/review/ui/` for local-only browser assets; keep session data under ignored `.agent/evals/`. |
| Public frontend | Add `apps/web/src/pages/evals/preferences/index.astro`, `apps/web/src/pages/data/preferences.json.ts`, and `apps/web/src/lib/preferences.ts`; adapt existing eval/model pages, shared styles and `Base.astro` only as necessary. Store publishable records in `apps/web/src/content/preferences/`. |
| Tests/docs | Add focused `apps/cli/test/*.test.mjs`, `packages/core/test/*.test.mjs`, `apps/web/test/*.test.mjs` and fixture directories; amend `CONTRIBUTING.md` and `README.md`. Follow `AGENTS.md` link, CSP, raw-output and test conventions. |

## Runner portfolio

Implement all six tracks below, as distinct versioned methods, not a composite score. Reuse already-landed GSM8K, canary, tool-selection, BFCL and repeat-run capabilities; extend rather than duplicate. Each suite owns a reproducible generator or a source URL, verified licence and pinned hash, item construction, scoring contract, source disclosure, limitations, tests and a benchmark card. Do not fabricate benchmark data, hashes, baseline scores or evaluation results.

| Track | Runner behavior | Method and evidence |
|---|---|---|
| Reasoning robustness | Pair existing math questions with deterministic semantics-preserving rewrites and independently validated arithmetic variants. | Score original/variant separately; matched-item consistency and accuracy gap, per item. A gap suggests sensitivity, not proof of contamination. Never mechanically change quantities without recomputing and validating answers. |
| Structured instruction following | Evaluate JSON/schema constraints, multi-constraint formatting and explicit abstention on self-authored, seeded cases. | Deterministic schema + required/forbidden-field checks; distinguish invalid JSON, truncation and refusal. Publish the exact validator version. |
| Stateful tool episodes | Use a deterministic in-memory file/calendar/ticket simulator for multi-turn tool selection, arguments, abstention and injected untrusted observations. | Bounded turns; score final simulated state, forbidden actions and completion. Model-suggested commands or external tools are never executed; protocol and simulator hash recorded. Reuse existing BFCL/tool-selection rather than rebrand it as interactive. |
| Sandboxed coding | Generate functions for pinned, open-licensed coding problems; execute benchmark-provided tests against model output in an isolated disposable execution environment. | Validate syntax; record pass/fail, timeout, harness/sandbox image digest and output hash. Never run model code in the host process. Require an explicitly configured, verified isolated Linux VM/container backend with no network, no host mounts, non-root user, read-only root, bounded writable temp, CPU/memory/PID/output/wall-clock limits and whole-process cleanup. Fail closed if any requirement cannot be verified; containers are not a complete hostile-code security boundary. No privileged Docker access from candidate code. |
| Long-context retrieval | Generate seeded evidence-bearing documents with an answer at multiple positions and declared context lengths. | Record actual token count from the target tokenizer or mark unknown; exact-match answers, truncation and TTFT by length/position. Refuse inputs beyond declared server capacity; never claim a context length from character count. Owner approves server memory impact. |
| Adversarial and efficiency | Extend current canary cases with deterministic cross-domain injection attempts and paired clean controls; measure latency, tokens and separately measured resources. | Report attack success and clean-task performance separately, plus TTFT and decode speed with missing values explicit. Do not infer energy or memory without measurement; do not label a model secure from a canary result. |

Optional local judge models may assist triage, but their ratings must be labeled model-judged, identify judge/version/prompt, be checked against held-out human labels, and never be merged with human judgments or presented as objective ground truth.

## Implementation tasks

### Task 1 — reconcile and approve contracts

**Files:** specs above; `packages/schema/src/index.ts`, `apps/web/src/content.config.ts`, `packages/core/src/validate-evals.ts`; tests `packages/core/test/eval-schema.test.mjs`, `packages/core/test/validate-evals.test.mjs`.

- [ ] Inspect the selected checkout's current runner/schemas and prior plans; write the exact baseline commit into the implementation PR. Reconcile already-landed work and preserve old records and in-progress transcript identities.
- [ ] Update the spec to define private review packs, human-preference evidence, input rights, publication consent, security boundaries and deterministic derived aggregation. Get spec approval before implementation. Keep existing result files, deterministic leaderboards and public cost constraints intact.
- [ ] Define strict versioned schemas for `RunManifest`, `ReviewPack`, `Vote`, and `PreferenceResult`. Use distinct record types rather than presenting human votes as deterministic model scores. `PreferenceResult` must include both setup IDs, benchmark/version/split, protocol/seed, reviewer disclosure, wins/losses/ties/neither/skips, counts, method version, evidence hash and UTC date.
- [ ] Tests: reject unknown schema fields, duplicate IDs, inconsistent totals, incompatible versions, invalid hashes and a public artifact over 16 KiB; accept existing v1 automated records unchanged. Add redaction tests for secrets and raw prompt/reply exclusion in publishable records.
- [ ] Run `bun test packages/core/test/eval-schema.test.mjs packages/core/test/validate-evals.test.mjs`; expect all tests to pass after implementation.

### Task 2 — extend runner and local evidence

**Files:** `apps/cli/src/eval/{run,client,args,suites,review-pack}.ts`, `apps/cli/src/index.ts`; tests `apps/cli/test/run-eval.test.mjs`, `apps/cli/test/review-pack.test.mjs`.

- [ ] Add explicit capability-based single-turn, episode and isolated-code task interfaces. Persist transcript header/protocol versions conditionally so existing compatible resumes still work; refuse incompatible headers or incomplete episodes rather than mixing runs. Resume only at completed item/episode boundary, with deterministic request positions and seeds.
- [ ] Capture exact setup and source provenance; keep one in-flight request by default and preserve loaded-model preflight. Add `review-pack` CLI parsing two completed transcript paths and matching pinned source, producing a private pack in `.agent/evals/`. Reject prompt-hash mismatches, missing sources, mismatched split/version, duplicate IDs, incomplete runs and different benchmark semantics.
- [ ] Tests use stub HTTP servers and temporary workspaces only: exercise successful matching, crashes/resume, wrong prompt/source hashes, model mismatch and secret/path redaction; no live models. Verify raw files remain ignored and no result appears for partial runs.
- [ ] Run `bun test apps/cli/test/run-eval.test.mjs apps/cli/test/review-pack.test.mjs`; expect pass.

### Task 3 — implement and validate all six runner tracks

**Files:** create `apps/cli/src/eval/{reasoning-robustness,structured-instructions,agent-sim,code-exec,long-context,adversarial}.ts`; generator/fixture files under `scripts/benchmarks/`; benchmark cards under `apps/web/src/content/benchmarks/`; tests `apps/cli/test/{reasoning-robustness,structured-instructions,agent-sim,code-exec,long-context,adversarial}.test.mjs`.

- [ ] Add exact, versioned source/license/hash and scoring method to each benchmark card; verify upstream dataset and model licences before fetching or redistributing. Use open, reviewable, deterministic generators under the existing 1 MB vendoring rule, or explicitly pinned external sources.
- [ ] Implement each track in the portfolio. Maintain a stable per-item/episode ID, full-run completion rule, error/timeout classification and offline replay from the transcript; attach baseline and uncertainty where applicable, and add export mappings only where semantics are preserved.
- [ ] For coding, design and implement sandbox capability checks and no-network, filesystem/process/resource isolation before executing any untrusted code. Do not fall back to host execution. Integration tests use a fixture-owned sandbox and verify absence of network, host filesystem writes and lingering processes. Do not start or modify the user's Colima runtime in CI.
- [ ] Tests prove correctness with known synthetic examples and adversarial cases: wrong or truncated JSON, simulator forbidden actions, nonterminating/hostile code, context truncation, unknown token counts, invalid arithmetic transformations and canary false positives. Test failures and incomplete runs distinctly from passes.
- [ ] Run `bun test apps/cli/test/reasoning-robustness.test.mjs apps/cli/test/structured-instructions.test.mjs apps/cli/test/agent-sim.test.mjs apps/cli/test/code-exec.test.mjs apps/cli/test/long-context.test.mjs apps/cli/test/adversarial.test.mjs`; expect pass using only fixtures. Run isolated sandbox integration only on an explicitly approved disposable test backend.

### Task 4 — private comparison workbench and export

**Files:** `apps/cli/src/review/{server,store,validation,export}.ts`, `apps/cli/src/review/ui/`, `apps/cli/src/index.ts`; tests `apps/cli/test/{review-store,review-server,review-export}.test.mjs`.

- [ ] Implement `bun run` CLI review command that starts a short-lived server bound only to `127.0.0.1` on an ephemeral port. Use an unguessable per-session token; validate Host and Origin on mutations, reject cross-origin requests, set restrictive CSP and `Cache-Control: no-store`, and expose no directory browsing or arbitrary paths. Stop on process exit. Do not bind `0.0.0.0`, use the public Worker, or transmit data elsewhere.
- [ ] Store validated pack metadata, reviewer pseudonym, blinded mapping and versioned votes transactionally in private SQLite under `.agent/evals/`; prevent duplicate counting, preserve resume order, add undo via appended revision, and give a clear local delete/export control. No authentication claim: this is a single-user local tool, not a multi-user service.
- [ ] Add explicit local export for (a) a redacted summary for publication and (b) chosen/rejected training examples. Require separate consent for each; exclude ties/neither/skips from pairwise training, carry provenance/rights/splits, and refuse export across the protected held-out partition. Prompt/response content is never added to Git automatically.
- [ ] Test deterministic blinding, positional balance, local-only binding, origin rejection, escaped adversarial replies, vote persistence/resume, revision/duplicate handling, deletion, export consent, split isolation and private-data leak prevention. Run `bun test apps/cli/test/review-store.test.mjs apps/cli/test/review-server.test.mjs apps/cli/test/review-export.test.mjs`; expect pass.

### Task 5 — statistics, submission and public data

**Files:** `packages/core/src/preferences.ts`, `packages/core/src/validate-evals.ts`, `packages/schema/src/index.ts`, `apps/web/src/content.config.ts`, `apps/web/src/pages/data/preferences.json.ts`; tests `packages/core/test/preferences.test.mjs`, `apps/web/test/preferences-pages.test.mjs`.

- [ ] Implement the exact win-rate denominator from the contract, counts for all outcomes, an item-clustered 95% bootstrap with a recorded fixed seed and 2,000 resamples, and no estimate when the denominator is zero. Clearly label reviewer identity as self-reported; no statistical comparison across incompatible tasks, model revisions or review methods.
- [ ] Validate record references, benchmark versions, identical prompt cohorts, setup identities, totals, evidence-hash syntax and limits. Do not assert a submitted hash verifies unpublished content or guarantees unique humans. Duplicate reviewer/pair/cohort submissions are rejected unless explicitly superseding an earlier record.
- [ ] Generate a stable static `/data/preferences.json` feed and public PR submission path; never ingest raw private prompts or votes into the site build. Test hand-calculated counts, zero/one-item intervals, duplicate reviews, cohort incompatibility, missing evidence and deterministic bootstrap.
- [ ] Run `bun test packages/core/test/preferences.test.mjs apps/web/test/preferences-pages.test.mjs`; expect pass with fixture-only content and no fixture leakage to production build.

### Task 6 — visual, accessible review and result experience

**Files:** local UI under `apps/cli/src/review/ui/`; `apps/web/src/pages/evals/preferences/index.astro`, `apps/web/src/lib/preferences.ts`, existing eval/model pages and `apps/web/src/styles/global.css`; test `apps/web/test/preferences-pages.test.mjs`.

- [ ] Apply [`AAdesign.MD`](../../../AAdesign.MD) to both the private review workbench and public evaluation pages: reference-derived hierarchy, layout, responsive behavior, evidence presentation and accessibility. Preserve Unite4AI branding and do not copy Artificial Analysis assets or benchmark data.

- [ ] Use the existing dark theme, type scale, spacing, focus ring and base-aware links. Produce a distinctive evidence-workbench layout rather than a generic card grid: benchmark/setup filters and provenance first; a comparison table with aligned counts and uncertainty; drill-down to method, split, model revision and reproducibility. Every visual number must come from submitted records, not sample filler.
- [ ] The local review screen presents the exact prompt above two anonymous responses, responsive side-by-side columns on wide screens and stacked on narrow screens. Provide keyboard-operable A/B/tie/neither/skip controls, visible focus, progress, accessible labels, undo, save state and explicit export. Make it obvious that feedback remains local until export.
- [ ] Public results use semantic tables as the primary comparison; if uncertainty or distribution visuals add information, provide a textual/table equivalent, labeled units and sample sizes. Distinguish human-preference, automated and model-judged evidence; never rank dissimilar cohorts or color-code without text. Show empty, partial, unverified, error and JS-disabled states.
- [ ] Verify in a real browser at desktop and 320 px mobile: keyboard only, screen-reader-relevant semantics, zoom 200%, long/malicious text, reduced motion, no overflow, both populated fixture and empty data, visible saved/resumed vote, and no network upload. Capture screenshots for the implementation PR. Run `bun test apps/web/test/preferences-pages.test.mjs`; expect pass.

### Task 7 — reproducibility, documentation and release gate

**Files:** `README.md`, `CONTRIBUTING.md`, benchmark cards, `apps/web/test/deployment.test.mjs`, and the spec changes above.

- [ ] Document the offline local workflow, explicit model-server consent, deterministic vs human scores, benchmark limitations, sandbox prerequisites, licensing, privacy/deletion limits, review export, complete-run policy, dataset splits, and conditions that justify Kafka later. Include exact CLI examples derived from the implemented `--help`, not invented commands.
- [ ] Verify static GitHub Pages compatibility, `BASE_URL` links, strict CSP, unchanged 250 MB distribution cap, no new hosted backend, no model calls in CI, 16 KiB public result cap and preserved existing leaderboard/replication semantics.
- [ ] Run targeted tests from Tasks 1–6, then from repo root run `source scripts/agent/activate-node.sh && node scripts/agent/verify.mjs --only hub`; quote its final JSON line. Exercise the real local UI in a browser with synthetic fixture artifacts; no actual model inference unless separately authorized.
- [ ] Validate end to end: two compatible synthetic transcripts → reconstructed prompt-hash-verified pair pack → blinded review with all five outcomes → persisted resume → consented private export → redacted public preference record → static results page/feed; reject a cross-split pair and malicious reply. Confirm no raw content in published artifacts.

## Execution dependencies and acceptance

Tasks 1 → 2 → 3 and 4 → 5 → 6 → 7, with Task 3's suite modules parallelizable after Task 2's interfaces freeze. The review UI and public UI are separate surfaces: the latter never needs the private server. Design review must approve the subjective-evidence spec amendment before code changes.

Done means all six tracks have real runners and fixture-tested verdicts, the sandbox fails closed, private paired review and consented export work, public aggregates remain static and privacy-safe, existing results keep working, browser checks are documented, and the repo's hub verification gate passes. No public scores, real-model results, model downloads or training are fabricated or implied by the plan.

## Risks and non-goals

- **Checkout drift:** the currently inspected worktrees differ. Resolve against the chosen current integration branch; don't overwrite another agent's work or duplicate newer BFCL/repeat features.
- **Open weights are not universally open-licensed.** Verify licence, commercial/use restrictions, dataset rights and redistribution for every model, prompt set and output.
- **Human labels are subjective and bias-prone.** Blinding is not identity verification, and agreement alone is not correctness. Publish rates, counts and limitations rather than unsupported reliability claims.
- **Sensitive data:** local-only is not encryption; protect file permissions, warn before public export, and do not put personal or proprietary information into immutable public evidence.
- **Hostile generated code:** a disposable VM is a stronger boundary than a container; neither is an absolute security guarantee. Fail closed when isolation cannot be verified.
- **No-lookahead:** especially for market-related evaluations, preserve as-of and publication timestamps; prohibit later data, labels or outcomes from entering earlier evaluation contexts.
- **No automatic deployment, paid APIs, training, Kafka, model download, or new infrastructure is authorized by this plan.** Optional later RLHF training requires separate compute, data-rights and cost approval.
