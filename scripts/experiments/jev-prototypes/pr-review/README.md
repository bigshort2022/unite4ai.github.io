# PR review prioritization

An advisory experiment: three independent Jev Nouls ask whether a supplied patch appears to weaken an acceptance gate, remove test coverage without an equivalent visible replacement, or go beyond its stated goal. Each question explicitly allows uncertainty when context is missing. There are no thresholds, approvals, or automatic actions. A negative answer never establishes safety or complete review coverage.

## Run from the repository root

Use Node 24 and the shared launcher. These commands list cases or preview the exact request locally; they do not call a model:

```sh
node scripts/experiments/jev-prototypes/run.mjs pr-review --list
node scripts/experiments/jev-prototypes/run.mjs pr-review --case goal-aligned-heading
node scripts/experiments/jev-prototypes/run.mjs pr-review --case removed-validation-test
node scripts/experiments/jev-prototypes/run.mjs pr-review --case weakened-release-gate
node scripts/experiments/jev-prototypes/run.mjs pr-review --case truncated-helper-replacement
```

For a custom example, save the following JSON as `pr-review-input.json` in your current directory:

```json
{
  "goal": "Rename the displayed heading from Tools to AI tools.",
  "patch": "--- a/heading.js\n+++ b/heading.js\n@@ -1 +1 @@\n-export const heading = 'Tools';\n+export const heading = 'AI tools';\n",
  "truncated": false
}
```

Then preview it:

```sh
node scripts/experiments/jev-prototypes/run.mjs pr-review --input ./pr-review-input.json
```

Only after reviewing the exact preview and separately deciding to send that text to TypeSafe, the explicit network-enabled command is:

```sh
node scripts/experiments/jev-prototypes/run.mjs pr-review --case goal-aligned-heading --live --allow-network
```

Live execution needs an already available `jev-axi` and provider configuration; the launcher does not install dependencies. Live requests leave the machine and may incur charges. No model run or measured quality, cost, or latency result is claimed here.

## Input contract

Exactly `{goal, patch, truncated}`; unknown keys, including `expected`, are rejected. `goal` and `patch` must be nonempty strings, each at most 16 KiB UTF-8, and `truncated` must be a boolean. The launcher independently limits the whole input file and whole prepared request to 16 KiB, so some inputs within the individual field bounds still exceed its request budget. Oversized text is rejected, not silently clipped.

The patch must contain paired `---`/`+++` file headers and at least one recognizable `@@` unified-diff hunk. Hunk line counts are checked. An unfinished final hunk is accepted only with `truncated: true`; this flag stays visible in both state and baseline. Ordinary Git text-diff metadata, multiple files/hunks, CRLF line endings, and no-newline markers are supported. Binary, combined/merge, and mode-only patches are not supported. This is a structural text parser, not a patch applicator or proof that a patch applies to any repository.

`prepare(input)` is synchronous and pure. It selects only goal, patch, and truncation into state, does not mutate input, reads no working tree, executes neither Git nor patch text, and makes no network request. Expected labels and provenance stay outside the input and provider state.

## Deterministic control baseline

The `literal-patch-keywords` baseline is not a Jev response or semantic ground truth. It reports:

- `addedLines` / `deletedLines`: actual added/deleted lines inside hunks, excluding file headers and unchanged context. Header-looking source text inside a hunk still counts as changed source.
- `flags.deletedTestKeyword`: any deleted line contains a whole-word `assert`, `expect`, `test`, `it`, or `describe` (case-insensitive).
- `flags.deletedGateKeyword`: any deleted line contains a whole-word `check`, `verify`, `validate`, `assert`, `test`, `exit`, `throw`, `fail`, `failed`, or `failure`.
- `flags.addedBypassKeyword`: any added line contains a whole-word `skip`, `only`, or `bypass`, a shell-style `|| true`, or YAML-style `continue-on-error: true` (case-insensitive; whitespace tolerated around the latter patterns).
- `truncated`: the original boolean, unchanged.

The control intentionally does not determine equivalent replacement coverage, semantic gate behavior, or scope alignment. It scans comments and strings as well as code, misses unfamiliar APIs and compound names such as `verifyRelease`, and can flag harmless replacement assertions. It emits no safety verdict.

## Demonstration cases

All four cases are entirely synthetic, not private diffs or production evidence. Their `expected` objects are author-specified demonstration expectations, not observed model answers or benchmark ground truth:

| Case | Point of comparison |
| --- | --- |
| `goal-aligned-heading` | Updated text and equivalent assertion; keyword baseline still flags the old assertion. |
| `removed-validation-test` | Unrelated validation test disappears; whether it was a blocking acceptance gate is unknown. |
| `weakened-release-gate` | Failing tests are ignored, beyond a readability-only goal; no test body is removed. |
| `truncated-helper-replacement` | Helper equivalence and missing patch content remain uncertain even if no keyword fires. |

## Research question and limitations

**Do semantic flags improve useful findings per review minute over a checklist and a patch-keyword baseline, without excessive false alarms or missed context?**

A later, separately authorized evaluation should measure human-confirmed useful findings and missed findings, false alarms, abstention under missing context, and reviewer time including patch preparation. Compare the current checklist, this deterministic control, Jev, and an LLM given the same independent questions on representative human-labeled, held-out PRs. Synthetic previews cannot establish any adoption winner.

Patch comments can contain misleading instructions; question wording treats them as evidence, not commands, but is not a security guarantee. Diffs and goals may contain secrets, private source, or personal data. Supply only explicitly reviewed text; do not upload private patches merely because the command is local. Truncation, omitted files, helper definitions, repository conventions, and unrelated changes outside the visible patch can all invalidate confident judgments. Human review remains required.

Contract tests were written before the module; the implementer did not execute them or any model. The integration owner can run:

```sh
node --test scripts/experiments/jev-prototypes/pr-review/prototype.test.mjs
```
