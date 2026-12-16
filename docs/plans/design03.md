# Unite4AI design 03 — Open AI. On your terms.

**Draft for review · 16 December 2026 · unite4ai.com**

**Decision proposed:** Lead with free learning, not a single profession or tool. Give visitors three clear choices: start a lesson, inspect a model or check a public proposal. Use one concrete example to show what a lesson produces. Keep the rest of the site open to people who already know what they need.

This revision supersedes [design 02](design02.md) as the recommended prototype. It is not approval to build, recruit participants or deploy. The design and performance targets below have not been tested on a new page.

## The first screen

```text
Unite4AI    School    Local    Exchange    Data Centers    Community      Search   Theme   Contribute
────────────────────────────────────────────────────────────────────────────────────────────────────
Open AI.                                            │ News & Notes                  All articles
On your terms.                                      │
                                                    │ 23 Nov 2026
Learn how AI works. Run models locally.             │ What an AI emissions estimate
Check the evidence. Have a say in what              │ actually measures
gets built.                                         │
                                                    │ 6 Sep 2026
[ Start learning ]    Explore open models           │ Open Source Alternatives To Amazon S3
                                                    │
Check a public proposal                             │ 1 Aug 2026
                                                    │ Why our entire platform is a public
Free lessons. No account required.                  │ repository
────────────────────────────────────────────────────────────────────────────────────────────────────
What would you like to do?
Learn                 Build                 Verify                 Participate

Who gets a copy of your notes?
Turn fictional rehearsal notes into a checklist. Leave the venue unconfirmed until you have proof.
Try the privacy exercise                                      No install or upload. Paper works.
```

| Priority | Action | Where it goes and why |
| --- | --- | --- |
| Primary, filled button | [Start learning](https://unite4ai.com/school/sovereign-ai/) | Open the four free learning paths directly. A learner can start without a login, model or specialist hardware. Keep the full [School catalog](https://unite4ai.com/school/) in the header. |
| Secondary, outlined link | [Explore open models](https://unite4ai.com/registry/) | Open the registry in one click. Explain what is actually available on each record. Listed weights do not imply open training data, verified files or a runnable release. |
| Supporting, underlined link | [Check a public proposal](https://unite4ai.com/policy/data-centers/) | Go directly to the civic guide, not the map or a submission form. The [Data Centers hub](https://unite4ai.com/data-centers/) stays in the header. |

Keep those three actions visible outside the menu and tabs. The account-free promise applies to lessons, not to posting on GitHub. The featured rehearsal is a worked example, not the identity of the school or a claim that Unite4AI hosts an assistant.

## Four paths, one example at a time

Replace the three existing homepage tab labels with **Learn, Build, Verify, Participate**. Keep the global navigation stable: these are task choices, not four new site sections. The first panel is Learn. Each panel pairs a question with one short, selectable example and a link to the next step.

| Path | What visitors see | What they can do next |
| --- | --- | --- |
| Learn | **Who gets a copy of your notes?** Turn fictional rehearsal notes into a checklist. The room is proposed, not confirmed. Compare paper, a local assistant and hosted chat. | [Try the privacy exercise](https://unite4ai.com/school/sovereign-ai/#data-privacy) and check the answer. No install or upload. |
| Build | **What would run on my computer?** Downloading weights and running a model are separate steps. Show device requirements and the download source before commands. | [Read the local setup guide](https://unite4ai.com/school/run-open-weights/) or [explore the stack](https://unite4ai.com/stack/). Label setup as instructions, not a demo. |
| Verify | **What does a model score tell me?** Trace a result to its benchmark version, setup and submitter. Explain why a second run by the same person is not independent replication. | [Inspect a benchmark](https://unite4ai.com/evals/) or [check review status](https://unite4ai.com/exchange/). Keep scores and rankings off the homepage. |
| Participate | **Who decides, and where do I speak up?** The CA3 construction-noise example is a closed 2022 proceeding, not an invitation to file. A suggestion about Unite4AI goes to project maintainers, not an agency. | [Follow the public record](https://unite4ai.com/policy/data-centers/), [suggest a correction](https://unite4ai.com/contribute/) or [visit Community](https://unite4ai.com/community/). Draft locally; posting publicly requires GitHub sign-in. |

**Below the paths:** Replace the inventory counters and repeated mission cards with a single annotated record. Ask **“What does an open license leave out?”** Pair the [Qwen3-4B-Instruct-2507 record](https://unite4ai.com/registry/models/qwen3-4b-instruct-2507/) with two plain-language labels: what is published and what is missing. Derive claims from the current record, never from an openness percentage alone. If the example no longer fits, show a registry link instead. End with project [governance](https://unite4ai.com/governance/), privacy, source, the agent index and the full article archive.

## Visual direction and behavior

Borrow [Liquid AI’s](https://www.liquid.ai/) contrast between a large editorial headline and a compact column of dated writing. Borrow the way its [models page](https://www.liquid.ai/models) puts relevant actions beside each model. Keep Unite4AI’s own colors and use a marked-up source excerpt instead of a product launch banner. No ticker, rotating headline, sponsor wall or stock artwork.

- **Composition:** Keep the 1180 px maximum. At 1024 px and above, split the opening 7:5 with 32 px inner gutters and one vertical rule. Left-align the headline, actions and path section. Use a single colored margin line to connect an excerpt with its source. Do not use a fixed-height hero.
- **Type and color:** Use Palatino/Georgia for the visible H1 (40–72 px) and article titles; system sans for controls and body (17–20 px). Dates start at 14 px. Dark: `#05060a` canvas, `#f2f5fa` text, `#4d9dff` action with dark ink. Light: `#f8f4ee` paper, `#252820` ink, `#327e09` action with white text. Use text as well as color for status. Preserve theme preference. No new font requests.
- **News & Notes:** Use the [blog’s](https://unite4ai.com/blog/) published posts, newest first, with UTC publication dates and full wrapping titles. Show at most three. One or two posts need no filler. With none, remove the rail and its toggle, widen the lead and retain the archive link in the footer. A data refresh is not an article.
- **Mobile:** Below 1024 px stack the lead, three actions, lesson note, News & Notes disclosure, four paths and annotated record, in that DOM and focus order. Collapse news on initial mobile load with JavaScript; leave it expanded without JavaScript. On desktop show the full list. Never hide a focused link when resizing. At 390 × 844 and normal zoom all three actions and the lesson note must be visible without scrolling.
- **Navigation:** When the desktop row no longer fits, show `Unite4AI   Search   Menu`. A native disclosure contains the remaining links and theme switch. Keep the skip link, current-page indication, 44 px targets and sticky-header clearance. On narrow screens allow the tab row to wrap into two rows in reading order; never require horizontal scrolling.

## How to choose a design

Compare three previews using the same destinations, lesson content and privacy wording. **A** is the existing homepage. **B** promotes Start learning and exposes the model and civic links in the existing layout. **C** uses those same actions in the split layout with four paths. A versus B tests the action change; B versus C tests the whole design package, not the effect of typography alone.

If the pilot is authorized, assign 12 consenting adults to one first exposure each: four per variant, two learning and two civic tasks per variant. A learner must find the privacy exercise and produce a checklist that preserves the uncertainty. A civic participant must find the CA3 source and recognize that commenting is closed. After the first task, have each participant locate a model license and explain whether a reported result was independently reproduced. Record that builder check separately.

- **Measure:** Before testing, list the acceptable first links for each task. Count a routing success when the first choice leads to the right task and the participant reaches the exercise or source within two minutes without help. Record completion within 15 minutes separately. Include timeouts and blocked devices as failures. Keep only aggregate counts, times and anonymized blockers; no click tracking, real drafts or recordings.
- **Pilot floor:** At least 9/12 completed artifacts overall and 4/6 in each cohort. These thresholds assess the pilot, not which layout wins. A critical misunderstanding about sending private work, public posting or filing a comment stops promotion until corrected and retested.
- **Selection rule:** If the pilot misses its floor, keep A. Otherwise, require at least 3/4 artifact completions for any new variant. Choose C only if it has at least one more routing success out of four than **each** of A and B, with no fewer builder successes or civic completions than either. If C does not qualify, choose B only if it beats A by at least one routing success without a builder or civic regression versus A. If neither qualifies, keep A. Report counts, not conversion estimates; four people per variant is a directional check, not statistical proof.
- **No authorized pilot:** Keep the current homepage live. The design team may review static mockups, but neither B nor C advances to publication on a model’s judgment. Even a winning preview needs the checks below and separate steward approval. Restore A if a published version blocks an essential route or misstates where information goes.

## Acceptance checks for the built preview

The web maintainer records the baseline commit, preview commit, browser versions, test profile and results in the implementation PR. These checks apply to both B and C before release.

- [ ] **Accessibility:** Meet [WCAG 2.2 AA](https://www.w3.org/TR/WCAG22/). Check both themes at 320, 390, 768, 1024 and 1365 px, 200% zoom, reduced motion and keyboard-only navigation. Confirm reflow at 320 CSS px, visible unobscured focus, 4.5:1 normal text contrast and 3:1 for large text and meaningful control boundaries.
- [ ] **Screen readers:** In Safari with VoiceOver on macOS and iOS, read the heading and landmarks, open and close the menu and news disclosure, and confirm names and expanded states. With a keyboard, Escape closes the enhanced menu and returns focus to its trigger. Confirm each tab announces its selected state and associated panel, arrows wrap, Home/End work and Tab reaches only the active panel’s links. Check touch exploration on iOS. B retains three tabs; C has four.
- [ ] **Resilience:** With scripts disabled, render all panel headings and links in order without dead tab controls. Test zero through three posts, a long title, blocked third-party media, search hits, no results and an unavailable search index. Verify the civic source works without activating the map and drafting sends nothing to GitHub.
- [ ] **Speed:** Target Largest Contentful Paint (LCP) **under 2.5 seconds** and Cumulative Layout Shift (CLS) **below 0.1**. Run five cold-cache Lighthouse navigation tests per variant per profile on the same machine, fixed Chrome/Lighthouse versions, identical local production server and unchanged mobile and desktop presets. Report the fourth-lowest value of each metric per profile (nearest-rank 75th percentile). Both profiles must pass. These are lab targets, not field measurements.
- [ ] **JavaScript budget:** No increase in compressed homepage JavaScript bytes versus A. For identical production builds, sum `gzip -n -9` byte counts of each distinct external script loaded on a fresh home visit plus each executable inline script, compressed separately. Include module imports and deferred scripts; exclude JSON data. Use the same browser, no interaction and a ten-second observation window after load. Report baseline, candidate and delta for each profile; require delta ≤ 0. This measures script payload, not total network transfer.
- [ ] **Build and routes:** Keep static Astro, base-aware URLs, current CSP and existing dependencies. Check `/` and a project base, `/community/playground`, the legacy `/playground` redirect and `/llms.txt`. Run `source scripts/agent/activate-node.sh` then `node scripts/agent/verify.mjs --only hub`.

## Repeatable design review

For each revision, give TypeSafe Jev the **public draft only** and the same yes/no questions below. Record the model version, question wording and answers alongside the review. Check every answer against a passage. A missing requirement needs an edit or a documented decision; a model score cannot establish usability, accessibility or speed.

1. Does the wireframe identify one primary action for a general learner?
2. Does the visible example say what the learner will produce?
3. Is there a direct civic guide link outside the tabs and menu?
4. Is there a numeric rule that distinguishes the split design from the simpler variant?
5. Does the draft say what stays live if the pilot is not authorized?
6. Is mobile news behavior defined without JavaScript?
7. Are screen-reader checks required for both the menu and tabs?
8. Is there a reproducible compressed JavaScript comparison against the current homepage?
9. Is local drafting distinguished from authenticated public posting?
10. Are specific Liquid AI patterns adapted to Unite4AI’s mission?

## Delivery order

1. **Design and School editors:** Review the three mockups and the first-click rubric. Confirm the privacy example and the historical civic source. Approve the primary action and four-path wording before implementation.
2. **Web maintainer:** Build private previews. Under `apps/web/src/`, use `pages/index.astro`, `components/HomeIntentTabs.astro`, `layouts/Base.astro` and the existing theme styles. Reuse the blog collection. Retire the rotating wordmark only in C. Preserve the [existing tab behavior](https://github.com/bigshort2022/unite4ai.github.io/blob/main/docs/superpowers/specs/2026-11-23-homepage-intent-tabs-design.md) while updating the panel count and destinations for C.
3. **Accessibility reviewer and steward:** Check the previews, run the authorized comparison and document the decision with blocked attempts and rollback steps. No automatic release.
4. **Section editors:** After the entry design proves useful, carry the same question, example and source pattern into School, Local, Registry, Exchange and Data Centers. Keep prerequisites next to setup, evidence status next to results and official channels next to civic guidance.
