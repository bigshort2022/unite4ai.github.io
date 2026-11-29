---
name: Structured instruction following
summary: Thirty seeded record-extraction cases test strict JSON, required and forbidden fields, value constraints and abstention from guessing missing counts.
category: quality
version: "1"
metric:
  name: exact-match accuracy
  unit: "%"
  higher_is_better: true
  min: 0
  max: 100
scoring: exact-match
items: 30
source_url: https://unite4ai.com/data/benchmarks/structured-instructions-v1.jsonl
source_sha256: f6db86e17e2bc3e7d96a07388268dec571606e2b8a5036ccd17ae6de5d9a09da
license: cc-by-4.0
updated: 2026-11-28
---

## Source and method

These self-authored examples are licensed CC BY 4.0. Generate the pinned JSONL using
`scripts/benchmarks/structured-instructions.mjs`, seed 20261128. Each of 30 independently
prompted records states a name and either a count or that its count is missing. The
`structured-instructions-1` prompt requires a single JSON object, no markdown or commentary,
with exactly `name`, `count`, and `status`: a lowercase name; a nonnegative integer count and
`known`, or a null count and `unknown` when the record does not specify one. A correct
abstention is the latter structured object, not a general refusal. Field order is immaterial.
No other fields are allowed. Use temperature 0 and a maximum of 512 new tokens.

Validator `structured-instructions-validator-1` removes reasoning blocks, then parses the
entire visible reply as JSON; fenced JSON or extra prose fails. It distinguishes invalid JSON,
schema errors (including missing, additional, or wrongly typed fields), incorrect values,
recognized textual refusals, truncation, and correct answers. A recognized refusal starts
with `I am unable`, `I cannot`, `I can't`, `I won't`, `I will not`, `sorry`, or `I apologize`
(case-insensitive). Other refusal wordings may instead be classified as invalid JSON. A
reported length finish or completion token count reaching the limit is truncated even if the
visible object looks complete. A missing end signal prevents a run from completing. The
primary score is the fraction of 30 items that satisfy every constraint; partial runs are not
accepted. Verdict classifications are available for offline transcript replay and should be
reported separately; they are not additional model quality scores.

## Limitations

The suite is small, synthetic, English-only, public, and restricted to one object schema;
it does not test arbitrary JSON Schema or safety. A model may memorize the source. Its
refusal recognizer is deliberately narrow, and missing or inaccurate server end signals limit
truncation detection. Correct structured abstention on missing information is not a measure
of appropriate refusal on harmful requests. No baseline results are claimed.
