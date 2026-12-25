# Artificial Analysis: design and layout reference for Unite4AI

## Purpose and scope

This document translates the observable presentation patterns of Artificial Analysis into implementation guidance for Unite4AI's open-model evaluation and private preference-review workbench. It is a **design reference**, not a claim that the sites share data, benchmark methods or product ownership. The companion [implementation plan](docs/superpowers/plans/2026-11-28-open-model-preference-evaluation.md) owns functional contracts, privacy, statistical definitions and test requirements.

Reference inspected on 2026-11-28: [model comparison](https://artificialanalysis.ai/models) at desktop and 390 px viewport, and [evaluation detail](https://artificialanalysis.ai/evaluations/artificial-analysis-intelligence-index) at desktop. The observations describe those views, not hidden application behavior. Screenshots were used for inspection; none are copied into this repository.

## Observed reference patterns

### Comparison page

- A compact top bar anchors the brand, category navigation and utility actions. At narrower widths, full navigation gives way to a menu control.
- A large editorial serif headline and short instructional sentence introduce the comparison; a small, high-contrast action sits alongside the introduction.
- A pale neutral introductory field holds **compact summary cards**: each has a small pill-shaped category label and a concise text summary. The cards reflow to a single column on a narrow viewport.
- The next section presents three bordered chart panels side by side at desktop, each with a short heading, metric description and direction. Colored bars and numeric labels make each panel scannable.
- Detailed analysis follows below: a slim left-side category index beside the main content area; the main column is a sequence of section headings and large, bordered chart panels. Each panel groups a title, method/context line, model-selection controls and the visualization.
- Visual hierarchy is economical: light gray page bands, white cards, thin borders, dark text, serif section headings, sans-serif controls, restrained rounded corners, and saturated accent colors concentrated in controls and chart series.

### Evaluation detail page

- Breadcrumb/back link, large title, version and short explanation establish the subject before the data.
- Contextual related links occupy a secondary column on desktop. Background and methodology are presented as clearly titled, separable blocks; explanatory text and source links remain adjacent to the evidence.
- The page moves from explanation to concise summary cards and then detailed evidence. It does not require the reader to interpret a graph before understanding the metric.

## Adaptation principles

1. **Evidence before decoration.** Lead with the question being answered, metric definition, comparison cohort and source; then present the numeric result and method. Never fabricate values or claim a composite intelligence index from unrelated scores.
2. **Unite4AI identity, reference information density.** Retain Unite4AI's existing dark `--u-*` tokens, type system, base-aware links and accessibility conventions in `apps/web/src/styles/global.css`. Adapt the reference's structured layout and editorial hierarchy rather than copying its light palette, logos, text, proprietary assets or brand identity. Any broader theme change requires separate approval.
3. **Automated, human and model-judged evidence are distinct.** Do not combine these into a single leaderboard or imply preference equals correctness. Label dataset/version, setup, scoring method, sample size, uncertainty and self-reported status where applicable.
4. **Private review and public evidence are separate surfaces.** Private prompts, replies, votes and blinding mappings stay local. A public page renders only expressly published, validated summaries; it must not depend on the local review server.
5. **Use controls only when supported.** Model selectors, filters, search, sorting or export buttons must operate on real data and have accessible labels. Do not imply an unavailable API, model, comparison or export exists.

## Unite4AI public evaluation layout

### Top-level order

1. **Existing site header:** navigation consistent with the rest of Unite4AI. Use its mobile menu behavior; do not reproduce Artificial Analysis branding.
2. **Evaluation header:** section label, descriptive heading, concise explanation, and a link to methodology. Show the cohort and data freshness/provenance only when available.
3. **Evidence summary strip:** at most three compact panels for genuinely available measures, for example completed comparisons, contributing setups, and benchmark coverage. Define each denominator; a value of zero differs from unavailable. Hide unsupported metrics rather than displaying placeholders as measurements.
4. **Cohort controls:** select benchmark/version, evidence type, model/runtime/quantization or other supported dimensions. Show active filters and a reset action; retain an unfiltered path and a no-results message. Do not merge incompatible cohorts.
5. **Comparison table:** semantic table first, with a caption and accessible row/column headers. Include model/setup identity, benchmark/method version, score or preference result, uncertainty where valid, sample and reviewer counts, and a provenance/method link. Label units and metric direction. Keep wins, losses, ties, neither and skips visible or immediately discoverable; use the denominator in the companion plan.
6. **Detailed sections:** benchmark-specific analysis and run-level evidence beneath the overview. At wide widths an optional section index may sit to the left; on narrow screens it becomes a compact in-flow navigation list. Pair each section with its methodology and limitations.
7. **Empty and partial data:** explain what is missing, whether a run is incomplete, and how to submit a result. Never fill visual space with invented model scores.

### Visual treatment

- Use the existing `--u-bg`, elevated surfaces, borders, text and accent tokens. Keep color contrast and typography consistent with the current site. Use a compact scale for table metadata and a larger heading for section hierarchy.
- Use subtle rules and a small number of surfaces to separate the header, filters and evidence. Avoid turning every datum into an oversized card.
- Use accent color for selected controls and qualitative status **with a text label**, not as the only carrier of meaning. Numerical evidence remains legible without color.
- The reference uses charts prominently. For Unite4AI, a semantic table is the primary representation for direct comparisons. Add an accessible uncertainty or distribution visual only when it conveys information not already clear in the table; include units, sample size, range and textual equivalent. Do not repeat the same numbers in a redundant chart.
- Metric labels must state whether higher or lower is better, when meaningful. Missing or unmeasured metrics are `Not measured`, not zero. A small sample or overlapping interval must not be described as a decisive winner.

## Local blind-review layout

- A narrow local-workbench header identifies the review session and says **Local review — not published**. Expose a clear save status and progress count without revealing which model is A or B.
- Show the exact reconstructed prompt above both candidate responses. Present **Response A** and **Response B** in equal-width columns on wide screens; stack them in the same recorded order on small screens. Use the same typography, width and treatment for both to reduce presentation bias.
- Place a single labeled choice group after the responses: A, B, tie, neither, or skip. Offer optional reason tags and a free-text explanation only if the implemented data model supports them. Show save/undo and next-item controls with clear keyboard focus.
- Keep identity reveal, aggregate export, training export and deletion as explicit, separately labeled actions. Explain that revealing identities ends blindness for that review context; warn that exported/public artifacts may not be retractable. Do not imply local-only storage is encrypted.
- Render prompts, tool observations and model replies as untrusted text, preserving line breaks without interpreting HTML, JavaScript or model-supplied links. Long code blocks wrap or scroll within their own region.
- Surface fail-closed states in the main reading order: incompatible runs or prompt-hash mismatch block comparison; incomplete packs and failed saves are explicit; resume keeps the original blinded assignment.

## Responsive and accessibility acceptance

- At desktop, use the compact three-panel summary and optional left index only when space and data justify them; comparison content remains the dominant column. At 320–390 px, stack summary and response panels, move secondary navigation into the document flow, and confine unavoidable table scrolling to an accessible, labeled region. No page-level horizontal overflow.
- Keyboard users can reach filters, rows/links, each review choice, undo and export. Use semantic headings, table captions/headers, labeled controls, visible focus and live announcements for save/error states. Maintain at least 44 px interactive targets and test at 200% zoom.
- Respect reduced-motion preferences. Preserve a usable static public results table without JavaScript; the local review workbench may require JavaScript but must state that requirement.
- Before shipping, inspect both real surfaces in a browser using populated synthetic fixtures and empty/error states at desktop and mobile sizes. Check long/malicious text, keyboard navigation, zoom, contrast, visible provenance, saved-review resume and absence of unintended network transfer. Never use reference-site imagery or example scores as Unite4AI evidence.
