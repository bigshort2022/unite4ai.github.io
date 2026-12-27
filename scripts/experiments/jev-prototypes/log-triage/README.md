# Failed-log triage

An advisory experiment, not a build gate or success detector. It prepares three independent typed questions: whether an explicit causal diagnostic is visible, its broad category, and the best actual diagnostic line (or `none`). Nothing collects logs, executes their contents, changes the original exit code, or acts on a model answer.

## Run from the repository root

Use Node 24 and the shared launcher. These commands list cases and preview the exact prepared request locally; they do not call a model:

```sh
node scripts/experiments/jev-prototypes/run.mjs log-triage --list
node scripts/experiments/jev-prototypes/run.mjs log-triage --case missing-compiler
node scripts/experiments/jev-prototypes/run.mjs log-triage --case misleading-success-text
node scripts/experiments/jev-prototypes/run.mjs log-triage --case truncated-missing-cause
node scripts/experiments/jev-prototypes/run.mjs log-triage --case competing-errors
```

For your own explicitly selected input, save the example below as `/tmp/jev-log-triage-input.json`, review it for sensitive information, and preview it:

```sh
node scripts/experiments/jev-prototypes/run.mjs log-triage --input /tmp/jev-log-triage-input.json
```

Live inference is optional and requires the already available `jev-axi` CLI and provider authentication configured by the user. The launcher does not install dependencies. Both flags explicitly authorize provider egress and potential charges:

```sh
node scripts/experiments/jev-prototypes/run.mjs log-triage --case missing-compiler --live --allow-network
```

No model was run in authoring these cases. Preview output and test results are not measurements of Jev quality.

## Input and state

```json
{
  "purpose": "Compile the application",
  "exitCode": 127,
  "truncated": false,
  "lines": [
    "Preparing build",
    "fatal: compiler executable was not found",
    "wrapper: command failed with exit code 127"
  ]
}
```

All four keys are required; unknown keys are rejected. `purpose` must contain non-whitespace text, `exitCode` is an integer from 0 through 255, `truncated` is a boolean, and `lines` contains 0 through 100 strings. Blank lines are preserved. Supply one diagnostic line per string. Exit code zero is permitted and preserved, not reinterpreted. The shared launcher rejects input files and complete prepared requests over 16 KiB rather than silently trimming evidence.

The selected state retains `purpose`, `exitCode`, and `truncated` exactly, and converts actual lines to `{id: "L1", text: "..."}` through `Ln`. Every supplied line, including a blank line, is a root-cause candidate with its diagnostic text; `none` is always available. Empty input lines create only `none`, not phantom diagnostic IDs. Because line text also appears in candidate labels, the prepared request may reach the launcher cap before an input file does.

Question categories are `source_or_test`, `toolchain_or_dependency`, `environment_or_network`, `timeout_or_resource`, and `unknown`. Wrapper status alone does not establish a visible cause. Competing concrete errors can make `visibleCause` positive while `rootCause` is `none` and `category` is `unknown`; the questions do not consume one another's predictions. A selected line is an advisory locator, not proof of the underlying root cause.

## Deterministic control

`baseline.kind` is `deterministic-regex-baseline`. `baseline.exitCode` is the exact original exit code. `baseline.firstDiagnosticLine` is the first actual line matching this case-insensitive regex, or `none`:

```text
\b(?:error|fatal|exception|failed|failure|timed out|out of memory)\b
```

This deliberately simple first-error search is not a Jev response or semantic ground truth. It can select a wrapper failure, negated error text, or an incidental earlier error; it can miss diagnoses without these keywords. Neither `none` nor reassuring text clears a nonzero status. The original status is metadata, not something a classifier gets to decide.

## Demonstration cases

All four cases are synthetic, not private logs or observed model results. Their `expected` labels are author-specified illustrations outside `input`; only `input` is prepared for the provider.

| Case | Intended boundary | Author-specified labels: visible cause / category / line |
| --- | --- | --- |
| `missing-compiler` | Concrete toolchain failure vs wrapper status | true / toolchain_or_dependency / L2 |
| `misleading-success-text` | Success text cannot override nonzero exit metadata | false / unknown / none |
| `truncated-missing-cause` | Missing evidence must not become a guessed cause | false / unknown / none |
| `competing-errors` | Two explicit diagnostics do not identify one primary cause | true / unknown / none |

## Research question and limitations

Can a classification hint reduce diagnostic reading time compared with the existing JSON failure summary and a first-error search, without misleading reassurance?

Before adoption, compare human diagnostic time and correctness, false reassurance, incorrect line selection, and appropriate abstention on independently labeled representative failures. Compare the current process, this deterministic baseline, and an LLM answering the same questions. Keep logs from related runs together when making held-out splits; account for evidence-selection time. Latency, cost, accuracy, and operational value remain unmeasured here. There are no confidence thresholds or automatic actions.

Logs and command purposes can contain credentials, personal data, proprietary paths, or source fragments. Use manually selected, redacted inputs; preview all outbound text before any live invocation. Live requests send selected state and candidate text to TypeSafe. Instructions ask the model to treat text as evidence rather than commands, but this is not an injection-resistance or security guarantee. Truncation, absent context, misleading text, and plausible competing causes remain review tasks.

Contract tests were written before the module, without executing a red or green phase. The integration owner can run:

```sh
node --test scripts/experiments/jev-prototypes/log-triage/prototype.test.mjs
```
