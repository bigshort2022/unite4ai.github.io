# Unite4AI redesign 02 — A field guide to open AI

**Draft for review · 15 December 2026 · Scope: unite4ai.com**

**Recommendation:** Give the homepage a permanent headline, one useful exercise and a column of dated writing. Let visitors do something before asking them to learn the names of our tools. Keep the registry one click away and give residents a direct route to the public record.

The first design decision to test is simple: **does a real task deserve the most prominent button?** Compare the proposal below with the current homepage and with a smaller change that only promotes the exercise. This draft proposes no deployment, new service or change to how evidence is judged.

## What visitors would see

```text
Unite4AI       School    Local    Exchange    Data Centers    Community      Search   Theme   Contribute
─────────────────────────────────────────────────────────────────────────────────────────────────────────
                                                           │ News & Notes                 All articles
Open AI,                                                   │
on your terms.                                             │ 23 Nov 2026
                                                           │ What an AI emissions estimate
Learn where your data goes, check a model’s claims,        │ actually measures
and find out who decides what gets built near you.         │
                                                           │ 6 Sep 2026
[ Try the rehearsal exercise ]   Browse models             │ Open Source Alternatives To Amazon S3
Fictional notes. No account, install or upload.            │
                                                           │ 1 Aug 2026
All lessons          Run locally          Check a result   │ Why our entire platform is a public repository
─────────────────────────────────────────────────────────────────────────────────────────────────────────
What do you want to do?
Learn AI                     Learn AI Policy                         Join
```

The **left side** answers “What is this, and can I use it?” The **right side** answers “What have they published?” The reader can act without scrolling through a manifesto. The dated titles are real [News & Notes](https://unite4ai.com/blog/) examples, not copy to hard-code.

- **Try the rehearsal exercise** goes straight to [Data Privacy](https://unite4ai.com/school/sovereign-ai/#data-privacy), not to a course directory or chat. The learner turns fictional notes into a checklist, leaves the venue unconfirmed and checks who would receive a copy. Paper works. Keep the no-account explanation next to this action.
- **Browse models** links to the [registry](https://unite4ai.com/registry/). The quieter links below lead to [School](https://unite4ai.com/school/), [Local](https://unite4ai.com/stack/) and [Evaluations](https://unite4ai.com/evals/). These replace the five inventory counters. A visitor looking for a model should not have to take the lesson.
- **News & Notes** uses the same published posts and UTC dates as the blog, newest first, up to three, with full wrapping titles. Never use a build date or map refresh as a publication date. One or two posts get one or two rows. With none, omit the column and expand the lead. Keep the archive link in the footer.

### The second screen: one example worth remembering

Keep the existing **Learn AI / Learn AI Policy / Join** tabs immediately after the opening section. Give them one full-width feature area instead of three more cards. Pair a question with a small excerpt from the destination. The illustration is the work itself: an annotated instruction, a document reference or a draft, set as live text.

| Tab | Question and example | Destination |
| --- | --- | --- |
| Learn AI | **What would run on my computer?** Show the difference between downloading weights and running a model. Identify setup requirements before any command. | [Read the local setup guide](https://unite4ai.com/school/run-open-weights/) |
| Learn AI Policy | **Who could change the noise rules?** Show the CA3 docket number, the proposed measure and a question a resident could ask. Put **Closed in 2022 · practice example** beside it. | [Follow the public record](https://unite4ai.com/policy/data-centers/) |
| Join | **Can I suggest a correction without writing code?** Show the sequence: draft here, review it, decide whether to post publicly. GitHub sign-in is required to post. | [Contribution guide](https://unite4ai.com/contribute/) and [Community](https://unite4ai.com/community/) |

Below the feature, replace “Four layers. One map.” and “What makes us different” with one worked example: **What does an open license leave out?** Link to [Qwen3-4B-Instruct-2507](https://unite4ai.com/registry/models/qwen3-4b-instruct-2507/) and contrast the listed weights license with unavailable training code and data. Source the example from the record; if it changes, review the wording or fall back to a registry link. End with **Have your say** linking to project feedback and governance, clearly separate from official civic comments. Keep events in Community, scores on Evaluations, and research status on Exchange.

## What to borrow from Liquid AI

I reviewed the rendered [Liquid AI homepage](https://www.liquid.ai/) and [Unite4AI homepage](https://unite4ai.com/) at 1365 × 768 and 390 × 844, including both Unite4AI themes. These are layout observations, not evidence of higher conversion.

| Observed pattern | Unite4AI decision |
| --- | --- |
| Liquid pairs a large serif proposition with a ruled news column. Unite4AI’s rotating “OPEN …” text occupies the headline position while the right side is mostly empty. | Put a stable, visible H1 in both themes. Retire the rotating hero treatment; keep the Unite4AI brand mark. Spend the empty space on reading choices. |
| Liquid puts compact facts and two actions below the introduction. Unite4AI puts a usable exercise after three larger buttons. | Promote the exercise. Replace company-scale facts with useful shortcuts, not download figures, partner logos or unqualified openness claims. |
| Liquid follows the opening grid with a wide, colorful announcement. Its [models page](https://www.liquid.ai/models) groups related resources by model. | Give the intent panel one expressive visual treatment. On model pages, group license, artifacts, setup and actual runs beside the model they describe. No generic “Try now” link. |
| On narrow screens Liquid stacks the lead and actions; the desktop news column is absent from that first view. Unite4AI’s dark header took roughly 200 px across four rows. | Keep Search and a labeled Menu visible. Put the exercise before metadata. Collapse the reading list, not the actions. Skip the ticker and tiny uppercase labels. |

**Alternatives:** Promoting the existing text link alone is the cheapest comparison, but leaves the crowded header and competing messages. Leading with a model leaderboard would suit repeat evaluators but reverse the mission-first decision and hide civic and learning work. The split layout earns its space only if people can still find the right route quickly.

## Design rules

- **Grid:** keep the 1180 px maximum. At 1024 px and up use a 7:5 opening split, a single vertical rule and 32 px inner gutters. Align headline and news to the same grid. Use whitespace rather than shadows or nested cards. Keep the first tab row close enough to signal another choice; no full-viewport hero.
- **Type:** use the existing Palatino/Georgia serif stack for the lead and article titles in both themes, system sans for controls and explanatory text. Lead 40–72 px, line height 1.05; section titles 28–40 px; body 17–20 px, line height 1.5; dates at least 14 px. Keep prose under 65 characters per line. No new font requests.
- **Color:** dark canvas `#05060a`, text `#f2f5fa`, accent `#4d9dff`; light paper `#f8f4ee`, ink `#252820`, accent `#327e09`. Use dark ink on the blue action and white on green. Keep the blue-to-violet spectrum in the brand mark. Give the feature a single tinted margin line connecting an excerpt to its source, like a reader’s annotation. Never encode evidence status by color alone.
- **Small screens:** below 1024 px use one column: lead, actions, shortcuts, a collapsed **News & Notes** disclosure, intent section, worked example, participation. Keep one reading and focus order across widths. On desktop the same list is expanded beside the lead. With scripts off, default to an expanded list at every width. No nested scrolling.
- **Navigation:** when the full row stops fitting, show `Unite4AI   Search   Menu`. The menu exposes all primary links, News & Notes, Contribute and the existing theme control. Use native disclosure behavior without scripts; support Escape and focus return when enhanced. Keep the skip link, current-page indication, visible focus, sticky-header clearance and 44 px touch targets. No autoplay. Respect reduced motion.

## What is already decided

**Local planning notes, not included in this draft:**

- `2026-11-22-inclusive-creator-homepage-investigation.md` calls for a useful nontechnical task without excluding builders.
- `2026-11-23-ui-ux-ax-experience-investigation.md` puts search, honest handoffs and evidence ahead of decoration.
- `unite4ai-first-90-days.md` pairs the rehearsal and civic exercises. Its completion targets are proposed tests, not adoption results.
- `unite4ai-2027-2031.md` protects free learning, public voice and independence.

**Upstream baseline.** The review compares [main at 520e479](https://github.com/bigshort2022/unite4ai.github.io/tree/520e479b48c2650d43098e196e014e2df34363f5) with the public site. The following work is already merged:

- [#27](https://github.com/bigshort2022/unite4ai.github.io/pull/27) restored the mission-first homepage; [#31](https://github.com/bigshort2022/unite4ai.github.io/pull/31) added persistent themes. Preserve both decisions.
- [#48](https://github.com/bigshort2022/unite4ai.github.io/pull/48) addressed search, focus, the rehearsal link, evidence language, public posting and agent discovery. Treat these as regression checks, not new features.
- [#55](https://github.com/bigshort2022/unite4ai.github.io/pull/55) and [#58](https://github.com/bigshort2022/unite4ai.github.io/pull/58) planned and shipped the [intent tabs](https://github.com/bigshort2022/unite4ai.github.io/blob/main/docs/superpowers/specs/2026-11-23-homepage-intent-tabs-design.md). This proposal changes their presentation and link wording, not their destinations or keyboard behavior.
- [#64](https://github.com/bigshort2022/unite4ai.github.io/pull/64) added the historical example. [#72](https://github.com/bigshort2022/unite4ai.github.io/pull/72) added the [Data Centers hub and navigation](https://github.com/bigshort2022/unite4ai.github.io/blob/main/docs/superpowers/plans/2026-11-26-data-centers.md); [#91](https://github.com/bigshort2022/unite4ai.github.io/pull/91) refreshed snapshots, not the design.

**Still open at review:** [issue #59](https://github.com/bigshort2022/unite4ai.github.io/issues/59) seeks independent replication; [#68](https://github.com/bigshort2022/unite4ai.github.io/pull/68) proposes linking it and [#79](https://github.com/bigshort2022/unite4ai.github.io/pull/79) proposes a Budget Preflight rerun. None is a redesign dependency or evidence of completed independent review. No newer site-wide redesign surfaced in the repository plans, issues or PRs checked. Private project boards were not available.

## Delivery plan and acceptance

| Order | Owner and scope | Ready to advance when… |
| --- | --- | --- |
| 1. Compare | Design + School editor: capture the current site, a button-only variant and the split design with identical lesson content. | Reviewers can identify what the exercise produces and where the builder and civic links lead at desktop and phone widths. Approve copy and the removal of the rotating lead before coding. |
| 2. Build the entry | Web maintainer: start from current main. Under `apps/web/src/`, update `pages/index.astro`, `components/HomeIntentTabs.astro`, `layouts/Base.astro` and `styles/{global,light}.css`. Retire `components/OpenWordmark.astro` if unused. Reuse the blog’s post ordering. | Both themes, base-prefixed URLs and tab fallback work. No new dependency, analytics, CSP host, client fetch or third-party media. No additional homepage JavaScript bytes over baseline. |
| 3. Carry it inside | Section editors: give School an outcome and self-check; Local a prerequisites block; Registry and Exchange a source, version and review state; Data Centers a dated coverage note and official-record link. | A reader can distinguish listed from verified, reported from reproduced, and mapped area from facility. Preserve opt-in map loading, `/community/playground`, the `/playground` redirect and `/llms.txt`. |
| 4. Decide | Accessibility reviewer + steward: compare the built preview with the saved baseline. Keep the previous homepage available for rollback. | All checks below pass. If the full layout loses a builder or civic route, keep the simpler button change and revise the layout. Publish only with separate approval. |

- [ ] **Browser:** at 320, 390, 768, 1024 and 1365 px check both themes, keyboard, 200% zoom and reduced motion. No horizontal page scroll, clipped titles or covered focus. At 390 × 844 the exercise and its limits appear without scrolling at normal zoom. Meet WCAG AA contrast.
- [ ] **Recovery:** test zero, one and three posts, a long headline, scripts off and blocked external media. With scripts off show all three intent panels and four links. With scripts on test wrapping arrow navigation, Home/End and Tab. Check search success, no matches and unavailable index.
- [ ] **Trust:** follow a model to its license and a run to its benchmark version. Find the closed civic example and its official source without loading the map. Confirm that preparing a draft sends nothing to GitHub and public posting is labeled before the handoff.
- [ ] **Build:** review existing deployment, theme, blog, School, evaluation and agent-discovery tests against the approved behavior. Run `source scripts/agent/activate-node.sh` then `node scripts/agent/verify.mjs --only hub`. Compare built pages under `/` and a project base, not just the dev server.
- [ ] **Human decision:** if the planned pilot is authorized, balance first exposure across variants and record successful first choice, time to the worksheet or source, misunderstandings and blocks. Use the existing directional goal of **9/12** completed artifacts and **at least 4/6 per cohort** for an even split. Count blocked attempts. Report raw counts, not conversion claims. Any critical privacy misunderstanding stops promotion. If the split design shows no clearer benefit, choose the smaller change.
