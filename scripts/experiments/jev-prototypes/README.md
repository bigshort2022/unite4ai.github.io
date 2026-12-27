# Three advisory Jev prototypes

Independent experiments for comparison, not production integrations. No package install, hook, workflow, runtime API, payment action or automatic approval. Node 24 is sufficient for local previews. Live mode additionally needs an already installed `jev-axi` and the contributor's TypeSafe credentials.

## Try all three without network access

Run from the repository root:

```sh
node scripts/experiments/jev-prototypes/run.mjs log-triage --case missing-compiler
node scripts/experiments/jev-prototypes/run.mjs citation-support --case omitted-qualification
node scripts/experiments/jev-prototypes/run.mjs pr-review --case weakened-release-gate
```

Each prints the actual selected state, complete questions, deterministic baseline, input/question/request hashes and the case's separately stored author expectations. `mode: "preview"`, `modelEvaluated: false` and `status: "not_evaluated"` mean **no Jev inference occurred**. The baseline is not a substitute model response. All bundled cases are explicitly synthetic; their expectations are illustrative labels, not measured accuracy or actual production incidents.

Find more cases or see the interface:

```sh
node scripts/experiments/jev-prototypes/run.mjs log-triage --list
node scripts/experiments/jev-prototypes/run.mjs citation-support --list
node scripts/experiments/jev-prototypes/run.mjs pr-review --list
node scripts/experiments/jev-prototypes/run.mjs --help
```

| Prototype | Input | Questions | Baseline |
|---|---|---|---|
| [Failed-log triage](log-triage/README.md) | Purpose, original exit code, selected lines, truncation flag | Visible cause; category; actual evidence line or none | First literal error-keyword line and unchanged exit metadata |
| [Citation support](citation-support/README.md) | One claim, selected attributed passages, optional quote | Evidence relation; omitted restrictive qualification | Exact quote and claim substring occurrence, per passage |
| [PR review](pr-review/README.md) | Stated goal, explicit unified patch, truncation flag | Acceptance weakening; deleted coverage; scope mismatch | Keywords only on structurally added/deleted lines |

## Supply your own approved input

Use the exact JSON shape documented in the prototype's README. `--input` accepts a single JSON object, not the whole case collection, expected labels or a raw text file. Unknown fields are rejected. The launcher reads only the file you name, not a gate's log path, git diff, directory, URL or raw agent transcript.

```sh
node scripts/experiments/jev-prototypes/run.mjs citation-support --input /path/to/approved-input.json
```

The limit is 16 KiB for an explicit input file and 16 KiB for the full serialized request including questions; these are byte safety caps, not estimates of provider token usage. Oversized input errors rather than being silently truncated. Log line choices repeat diagnostic text, so request size can exceed input size. Log excerpts are limited to 100 lines; citations to eight passages. PR input must contain textual unified-diff headers and hunks; binary/combined/mode-only patches are not supported. The user explicitly marks omitted context using `truncated`.

## Live mode: explicit data-egress and spend consent

**Selected text leaves this machine and goes to TypeSafe.** Review the preview before opting in. Logs, patches and copied source text can contain secrets, personal data or private work. The launcher is not a secret detector, redactor, sandbox, injection defense or payment/security boundary. Do not supply confidential material without appropriate authorization. User-provided source attribution is not proof that a source is authentic.

Once you have approved the exact input and API cost, add both flags:

```sh
node scripts/experiments/jev-prototypes/run.mjs citation-support --case omitted-qualification --live --allow-network
```

The live path invokes existing CLI functionality:

```text
jev-axi ask --questions <private-temporary-json> --state <private-temporary-json> --model jev-1.14.0 --full --json --no-cache
```

If the installed executable is not on PATH, set `JEV_AXI_BIN` to its absolute path. This chooses a program you already trust; the launcher does not download it. Credentials are handled by that CLI's configuration/environment, not copied into input. Nothing is installed, configured or enabled by preview or by a failed live invocation.

Temporary request files are private and removed after the call. Calls have a 60-second process timeout, bounded output and no launcher retries. The CLI cache is disabled. A timeout cannot prove that a provider-side request was not processed or billed. Missing executable, provider failure, malformed/partial answers or a model-version mismatch yields `advisory_unavailable`, never fabricated Jev output. Unknown billing/evaluation state is represented as `modelEvaluated: null`. Valid replies retain typed answers and usage in `provider`, with the original JSON envelope separately in `rawCliResponse` for audit. CLI action bands appear only in that uncalibrated audit data, not in the normalized advisory. There are no project thresholds and all results require human review.

| Launcher exit | Meaning |
|---|---|
| 0 | Help/list/preview completed, or validated advisory received; not approval of anything |
| 1 | Live advisory unavailable; the call may have reached the provider |
| 2 | Arguments/input invalid; no provider invocation |

Do not pipe a gate through the launcher. Run advice separately after inspecting a failure; the gate's original exit status and log remain authoritative. `originalExitCode` in log output never changes, even if a future model says a log looks successful. No prototype executes a patch, recommended command, source link or model-selected action.

## Validation and adoption

```sh
node --test scripts/experiments/jev-prototypes/run.test.mjs scripts/experiments/jev-prototypes/log-triage/prototype.test.mjs scripts/experiments/jev-prototypes/citation-support/prototype.test.mjs scripts/experiments/jev-prototypes/pr-review/prototype.test.mjs
```

These local contract tests do not call a model. Typed-response unit fixtures validate parser rejection behavior only; they are not simulated benchmark results. See [executive summary](EXECUTIVE-SUMMARY.md) for observed checks and core research questions.

A future comparison needs approved real cases, independent human labels and a group-held-out split. Compare the current human workflow, these simple baselines, Jev and a separately authorized generative LLM using exactly the same questions/state. Measure reviewer time including input preparation, precision/recall, false reassurance, abstention, p50/p95 and billed usage. Keep all outputs advisory and allow the conclusion that no prototype is worth adopting. No provider threshold or synthetic-case accuracy selects an automatic action.

Vendor references: [models](https://docs.typesafe.ai/models.md), [API](https://docs.typesafe.ai/api/system-one.md), [known limitations](https://docs.typesafe.ai/model-jaggedness.md). Current price documentation lists $0.042/M input tokens and free output. At an assumed 2,000 billed input tokens per item, 1,000 items would cost $0.084 in Jev inference alone; this is not measured usage, and excludes reviewer effort and comparator calls. Vendor documentation now includes experimental images/Box despite the older adopting-jev skill saying text-only. These prototypes deliberately use text only.
