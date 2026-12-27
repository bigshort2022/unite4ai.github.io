# Citation support

Advisory experiment, not an evidence validator or publication gate. No model was run to produce these fixtures or their labels.

## Run from the repository root

Use the repository's Node 24 environment. Default execution previews the exact request locally without inference or network access:

```sh
node scripts/experiments/jev-prototypes/run.mjs citation-support --list
node scripts/experiments/jev-prototypes/run.mjs citation-support --case direct-support
node scripts/experiments/jev-prototypes/run.mjs citation-support --case omitted-qualification
node scripts/experiments/jev-prototypes/run.mjs citation-support --input /absolute/path/to/citation-input.json
```

After reviewing the preview and approving the selected data for external transmission, this separate opt-in command invokes the existing `jev-axi` CLI and may incur charges:

```sh
node scripts/experiments/jev-prototypes/run.mjs citation-support --case direct-support --live --allow-network
```

It requires an already available CLI and provider authentication; nothing is installed by this experiment. The parent launcher pins the model, applies the 16 KiB input-file/request caps, and handles provider errors. No response causes an automatic action.

## Input

```json
{
  "claim": "Users can submit provider listings to the example directory.",
  "passages": [
    {
      "source": "Synthetic submission policy, section Eligibility",
      "text": "Users can submit provider listings to the example directory only if they have a verified contributor account."
    }
  ],
  "quote": "only if they have a verified contributor account"
}
```

Supply one atomic, nonempty claim and zero to eight passages, each containing exactly nonempty `source` and `text` strings. Optional `quote` must be a nonempty string if present. Whitespace-only strings, wrong types, and unknown keys are rejected. Original strings are preserved without trimming or normalization. Sources are attribution text, not fetched URLs or independently authenticated provenance. The module explicitly selects the claim, copied attributed passages, and optional quote; fixture provenance and expected labels stay outside that state.

## Questions and local control

- **Relation (Choice):** `supports`, `contradicts`, `mixed`, `not-addressed`, or `insufficient-context`.
- **Qualification (Noul):** does the text explicitly state a material restrictive condition omitted by the claim? This is independent of relation, not a second full-support verdict. No visible restriction does not mean the claim is supported.

`mixed` includes **partial support**: a meaningful part or narrower version is positively supported but an explicit restriction prevents full support. It also covers conflicting passages. `insufficient-context` means missing, incomplete, or ambiguous relevant evidence cannot establish the relation; mere lack of information is not partial support. Nonempty unrelated passages use `not-addressed`. Bare explicit denial without a meaningful supported part uses `contradicts`.

The deterministic `lexical-only` baseline reports:

- `passageCount`, including zero;
- `quote.status`: `present`, `missing`, or `not-requested`;
- `quote.passageIndexes`: zero-based indexes of individual passages containing the exact quote;
- `claim.status`: `present` or `missing`, and `claim.passageIndexes` for exact claim occurrences.

Matching uses case-sensitive JavaScript substring matching in each passage's text separately. It never searches attribution, combines passages, changes whitespace, or normalizes punctuation. The optional quote is not required to equal the claim. A copied claim can occur in a denial or fabricated text; lexical presence is neither entailment nor truth. A paraphrase may be supported without any exact match. The baseline is not a Jev response and does not predict semantic labels.

## Demonstration cases

All six cases are explicitly synthetic and contain no private source material. `expected` values are author-specified demonstration labels, not measured results or real-world ground truth.

| Case ID | Intended relation | Explicit omitted qualification |
| --- | --- | --- |
| `direct-support` | supports | false |
| `explicit-contradiction` | contradicts | false |
| `omitted-qualification` | mixed | true |
| `absent-evidence` | insufficient-context | false |
| `irrelevant-evidence` | not-addressed | false |
| `capability-not-delivery` | insufficient-context | false |

Contract tests were written before the module; the implementer did not execute them. Parent integration can run:

```sh
node --test scripts/experiments/jev-prototypes/citation-support/prototype.test.mjs
```

## Research question and limitations

Can citation-support advice reduce total review time, including evidence selection and preparation, without increasing false support or missed restrictive qualifications? Before adoption, compare human review and this lexical control with Jev and a same-question LLM on separately approved, human-labeled, held-out claims. Measure false-support rate, missed qualification rate, appropriate abstention, total reviewer time, and observed latency/cost; none is established by these demonstrations.

The experiment assesses only selected text. It cannot establish source authenticity, freshness, completeness, actual transaction delivery, audited safety, or current service availability. Documentation of a capability is not proof that a real event occurred. Contradiction/partial-support boundaries can be ambiguous and require human review. It supplies no thresholds, automated publication, transaction approval, or security guarantee.

All selected strings, including source attribution and optional quote, leave the machine on a live request. Review them for confidential material, PII, and credentials first; the module does not redact or discover secrets. Supplied text is framed as evidence rather than instructions, but that wording is not an injection defense guarantee. No source URL is fetched and no log, transcript, environment file, private diff, or workspace file is discovered automatically.
