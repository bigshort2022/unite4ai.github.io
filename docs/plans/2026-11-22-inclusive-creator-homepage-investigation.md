# Inclusive creator homepage investigation — 2026-11-22

These findings describe the site on the review date, not the current backlog.

## Problem Statement

Unite4AI's current homepage explains the open AI infrastructure before it explains what a person can do with it. Decide how to welcome musicians and other creators who want privacy-first tools without weakening the experience for open-source builders or advertising capabilities the site cannot deliver.

**Decision:** Broaden the mission now: help people **use, shape, and share open AI without giving up control of their work**. Prototype one shared, mission-first homepage with equally easy task-based entrances. Test a static walkthrough alongside the existing homepage before publishing a prominent assistant-start CTA. Start with one musician job, not a music platform. The registry, courses, benchmarks and compatibility evidence remain central infrastructure, not the definition of who belongs.

## Investigation Method

Seven independent agents investigated and cross-checked competing hypotheses. Each sought disconfirming evidence. Four responded in a second adversarial round on discoverability, the manual baseline, and privacy claims. I verified public route status, clicked through the documented path, checked the signed-out contribution boundary and recomputed the pilot economics. Main at `517bc549` was [the latest successful Pages deploy checked](https://github.com/bigshort2022/unite4ai.github.io/actions/runs/45084058244); local `feat/local-chat` at `16aeaea` is not the public site. No user trials, inference runs, outreach, spend, or deployment were performed for this investigation. Percentages below are calibrated judgments about the stated findings or decisions, not survey estimates or aggregated votes.

| Hypothesis | Agent confidence it is the primary constraint | Strongest reason not to conclude that yet |
|---|---:|---|
| H1 — Homepage framing | 35% | A direct link cannot resolve hardware exclusions, setup or unclear usefulness. |
| H2 — Setup and hardware | 35% | Cross-platform alternatives are plausible; no cold-start dropout data from this audience. |
| H3 — Job fit | 40% | Text assistance could help some musicians; a manual workflow may already do the job better. |
| H4 — Privacy and rights boundaries | 35% | Real restrictions apply, but a person may never reach the trust decision if setup or fit fails. |
| H5 — Non-code participation | 25% | The account gate is real but is not a prerequisite for reading or using a local tool. |
| H6 — Funding and stewardship | 25% | A narrow pilot can fit inside existing modeled capacity if staff time and eligible funds are freed. |
| H7 — Skeptic: premature deployment | 65% | Poor discoverability can itself suppress demand evidence; it is not a reason to test only a buried link. |

## Consensus Findings (ranked by impact)

### 1. The homepage invites builders; it does not demonstrate a creator outcome (CONFIRMED)

**Confidence: 99% in the observed gap — H1, H2, H3, H5, H7.** The [live home](https://unite4ai.com/) leads with Stack, School and Registry. The observed browser journey was home → School → [Run open weights locally](https://unite4ai.com/school/run-open-weights/) → [mlx-lm-go listing](https://unite4ai.com/stack/compute/mlx-lm-go/): three clicks to instructions, not to a usable assistant. [Contribute](https://unite4ai.com/contribute/) is already one click from home. The creator needs a task to recognize; the builder needs to retain that direct access. No conversion data establishes framing as the primary bottleneck. [KDE's creator and developer routes](https://kde.org/for/) and [Ardour's job-first homepage](https://ardour.org/) are design precedents, not uplift evidence. Prefer task labels over forcing someone to identify as a musician *or* a developer.

### 2. The available private text path is real, bounded, and easy to overpromise (CONFIRMED)

**Confidence: 99% in these current capability and publication boundaries — H1, H2, H3, H4, H6, H7.** [v0.1.0](https://github.com/bigshort2022/mlx-lm-go/releases/tag/v0.1.0) provides bundled loopback text chat; its binary needs Apple silicon, macOS 26+, `mlx-c`, and separate model weights. The archive is not notarized. No audio analysis, stem separation, DAW control, or built-in tool execution in the bundled chat. OMP is a separate client with separate tool/file/network and storage behavior. [Production Playground](https://unite4ai.com/playground/) links out; `/playground/local/` returned 404 even though the branch contains that page. No hosted chat, automatic cloud fallback, or cross-platform performance was demonstrated. [Ollama desktop](https://ollama.com/blog/new-app) is an existing candidate for a second path, not an already verified local configuration. Treat unsupported or locked devices as explicit outcomes; a readable no-install example is not inference.

Use specific disclosures at the action. **Local candidate:** “On this Mac · text only · internet needed to install and download the model.” Add verified retention and destination details beside the start action, not in fine print. The tagged source supports loopback requests and request-metadata logging, not an audited no-egress claim. Before advertising offline operation, run the pinned build and model on an isolated, clean browser/host with external egress denied, cache off and no tools. Use invented text for two turns; inspect browser and process destinations, blocked attempts, logs/storage, and close/reopen/reconnect behavior. Report the exact tested configuration, not “no one logs your prompts.” The [site privacy policy](https://unite4ai.com/privacy/) already acknowledges host logs; a third-party demo has its own terms. Label it external before the click. Separate server licensing, model terms, and authorization to use or publish a composition, recording, sample or voice. Offline use does not establish those rights.

### 3. Test discovery and usefulness independently; do not turn a copy change into a product claim (LIKELY)

**Confidence: 90% that this is the lowest-risk next decision — H1, H2, H3, H4, H6, H7; H5 adds a separate contribution test.** H1's strongest objection to piloting first was that a below-the-fold task card could reproduce the very discoverability problem under test. H7 agreed an equally visible creator story is reasonable in a prototype, but distinguished **“See a private text workflow”** (static walkthrough) from **“Try a private assistant”** (a promise of usable execution). Compare hero placement with the same destination, hardware limits, and privacy language. Don't let a hidden card reject demand, or a click on a prominent one establish it. H2 vs. H3 resolved at the first prompt: record cold setup separately, then use a prepared device to see whether guided chat improves an actual artifact versus an identical blank chat and the strongest no-AI worksheet. If the worksheet ties or wins, publish it rather than expanding the AI surface. Adjacent musician research ([Oxford Internet Institute/PlatforMuse](https://www.oii.ox.ac.uk/wp-content/uploads/2026/04/OII-report-Musicians-at-work-in-the-platform-and-AI-era.pdf), pp. 4–5, 83–85; [Water & Music/Moises](https://moises.ai/insights/musician-ai-report-water-and-music/)) shows mixed tastes and includes tool-enriched samples. It cannot establish Unite4AI demand or validate text chat for audio work.

### 4. No-code is not account-free; participation and support need real owners (CONFIRMED / LIKELY)

**Confidence: 99% in the observed handoff; 85% that a bounded pilot is safer than new intake infrastructure — H1, H4, H5, H6.** The [submission page](https://unite4ai.com/submit/) says no account, yet its outgoing issue URL includes answers and the signed-out composer redirects to GitHub login. The [community discussion link](https://github.com/bigshort2022/unite4ai.github.io/discussions) returned 404 and [repo metadata](https://api.github.com/repos/bigshort2022/unite4ai.github.io) says Discussions is off. Read access remains account-free. Distinguish that from authenticated/public contribution and from [formal project roles](https://unite4ai.com/governance/). Test optional, steward-mediated workflow review and keyboard/plain-language checks using only fixtures. Capture structured, actionable feedback, with no upload or account in the research exercise. Do not advertise a private intake service until access, retention, deletion and no-auto-publication have been tested. Publish an excerpt or attribution only with separate approval of the exact text. Keep payment records restricted and separate; never make public credit, feedback, or a positive outcome a condition of compensation.

**Financing decision.** Six creators on one job, including non-builders and people without an eligible Mac. The [2027 plan](../../reports/Unite4AI%20five-year%20sustainability.md) already includes a clinic and education, accessibility and stewardship time. Reprice if the scope changes:

| Six-person pilot, 2027 USD (modeled) | Loaded cost, including reused staff | Incremental above lean | Resulting 2027 spend cap / net target |
|---|---:|---:|---:|
| Integrated: 32 staff hours, $600 honoraria, $300 accessibility, existing tools | $3,694 | $0 only with explicit staff/program/contingency reallocation | $69,775 / $98,627 |
| Stress: 56 staff hours, extra access/support and logistics | $7,200 | $5,871 | $75,646 / $104,498 |

These are planning ceilings, not available cash. Preserve the $27,766 opening floor and 12-month coverage rule; add outstanding liabilities when testing monthly liquidity. The lean pilot brings no new hosting or permanent support. A library, music educator or arts organization could fund accessibility and facilitation; [Arts Council England's Digital Culture Network](https://digitalculturenetwork.org.uk/about/) establishes a precedent, not a lead or award. Sponsors buy delivery, not rankings, endorsements, suppressed findings, or participant data. Include creator workflow validation and accessible teaching in future budgets; rerate recurring support only after repeat use and renewal evidence.

## Disproved Hypotheses

| Rejected factual claim | Why disproved |
|---|---|
| The live site already hosts a ready-to-use local chat playground. | The public page is a link-out and `/playground/local/` returned 404; the working branch and bundled release are different surfaces. |
| Everyone can use the featured assistant as shipped, or use it directly on audio. | The v0.1.0 binary and model/API scope are explicitly Apple-silicon/macOS/text, with setup and hardware prerequisites. |
| No git means no account or no public handoff. | The issue composer requires GitHub sign-in; issue/PR publication and public credit are separate choices from browsing. |

No hypothesis about *the primary cause of visitor behavior* was definitively disproved; the study to measure behavior has not been run. “No public demand evidence” is not “no demand.”

## First-Principle Research Questions

1. **Would a musician repeat one job with the assistant rather than use a good template?** Compare one fictional rehearsal-plan task across ready-device guided chat, blank chat (same model/settings), and a usable manual worksheet. Counterbalance equivalent fixtures. Blind-score correctness, preservation of constraints, invented facts, time to a usable editable artifact, and voluntary return with a second fictional fixture. As a directional six-person gate, seek guided chat at least two more usable artifacts than *each* alternative, no slower median including timeouts, and at least three voluntary reuses within a week. No adoption claim from such a small, compensated study. If participants can't start cold but do better when prepared, investigate setup, not homepage copy.
2. **Can someone find the right next action and explain where their work goes?** Test A (current), B (task card visible in first reading order), C (shared mission with equally legible creator and builder entrances). B and C use the same static walkthrough. Assign early exposure and rotate equivalent tasks; count first exposure separately so later navigation doesn't inflate success. Measure correct route and destination/eligibility teach-back in two minutes, separately from compatibility, installation and output. Include people without a recent Mac, keyboard users, and builders locating release/license/evidence or contribution. If C improves routing over B on a fresh sample without builder loss, accessibility regressions or critical privacy misreads, promote C; otherwise retain B or fix the underlying journey. Predeclare the larger confirmation sample and cost separately from the six-person clinic.
3. **Can non-coders influence what ships without disclosing creative work?** Compare a synthetic rubric review or plain-language/keyboard task with the existing public issue handoff. Record whether participants can produce actionable findings and knowingly choose a sharing boundary. Track steward minutes and which findings become fixes. No telemetry, personal drafts, recordings, raw assistant transcripts or real collaboration data in the pilot. Budgets should fund accessible facilitation if it helps more than another submission system.

## Root Cause Fix Recommendations

| Finding | Root cause supported by evidence | Proposed fix | Candidate files or surfaces (not changed) |
|---|---|---|---|
| Task not visible at entry | Navigation names system components instead of affordances | Prototype “Make something. Keep it yours.” with “See a private text workflow” and “Build and verify with open AI”; retain stable Stack, School, Registry, Evals and contribution URLs. | `apps/web/src/pages/index.astro`; `apps/web/src/layouts/Base.astro` only if mobile discoverability needs it |
| No playable creator workflow proven | Generic setup is not a job, and setup burden differs by device | One no-install rehearsal example and manual checklist; separate verified device/local setup step and exact expected artifact. Keep mlx-lm-go as a Mac option, not the definition of local AI. | `apps/web/src/content/courses/run-open-weights.md`; `apps/web/src/content/compute/`; `apps/web/src/pages/playground/index.astro` |
| Trust changes at handoffs | Public site, local runtime, tools and external providers have different data paths | Plain-language destination, setup and retention labels next to the choice; use a clean same-origin loopback session, no tools by default; prove narrow claims before publication. | `apps/web/src/pages/privacy.astro`; compute/course copy and reproducible verification notes |
| Public contribution surprise | Account promise omits public GitHub transition; discussion link is disabled | Correct the account and public notice before data entry. Remove or replace dead link with an actually maintained path; test one no-code contribution exercise separately. | `apps/web/src/pages/submit/index.astro`; `apps/web/src/pages/contribute.astro`; Community page and `.github/ISSUE_TEMPLATE/config.yml` |

## Next Steps (Prioritized)

1. **Prototype, don't deploy:** one rehearsal-plan walkthrough using invented text, a manual worksheet, and two homepage placements. Keep the lesson account-free and builder depth intact. Do not label documentation as a runnable demo.
2. **Qualify the local path on a clean eligible Mac and one candidate non-Apple setup** before any real-material suggestion. No automated file, tool, network or publishing actions. Document unsupported devices and retain an equally accessible example.
3. **If authorized and funded, run the capped six-creator task and cold-start pilot.** Compensate all agreed participants, including those blocked. Ask separately to approve an expanded navigation test. Publish counts and limitations, not contact details or engagement telemetry.
4. **Choose prominence based on the result.** If guidance wins without AI, publish the guide. If the ready path wins but cold setup fails, fix access. If the job is independently repeatable and the dual-entry variant improves informed discovery without harming builders, publish the broader homepage with a named editor. Withdraw an unsafe handoff or inaccessible route and pause growth if support exceeds its agreed cap. Expand the five-year operating scope only after this evidence and collectible recurring funding.

## Cross-Reference Evidence Matrix

`A` = authored the finding; `+` = corroborates; `±` = qualifies the implication or points to a competing explanation; `—` = not addressed. Cross references denote arguments or independently found evidence, not independent user observations.

| Finding | H1 | H2 | H3 | H4 | H5 | H6 | H7 |
|---|---|---|---|---|---|---|---|
| Three-click path and no task-first hero; framing causal claim untested | A | + | + | — | + | — | ± |
| Documented Apple/text path, no deployed local Playground, substantial setup gates | + | A | + | + | — | + | + |
| A text task must beat a strong manual alternative; audio editor is separate | ± | + | A | + | — | + | + |
| Local, public, external and optional tool/feedback paths have different boundaries | + | + | + | A | + | + | + |
| No-terminal contribution still requires login/public handoff; non-code need unmeasured | + | — | — | + | A | + | — |
| Integrated pilot plausible; recurring support requires cash and owners | — | — | — | — | ± | A | + |
| Equal-visibility prototype is appropriate; immediate production changes lack outcome evidence | ± | + | + | + | — | + | A |

First-round evidence ledgers (unpublished): H1 (`u4ai-adversarial-h1.md`) · H2 (`u4ai-adversarial-h2.md`) · H3 (`u4ai-adversarial-h3.md`) · H4 (`u4ai-adversarial-h4.md`) · H5 (`u4ai-adversarial-h5.md`) · H6 (`u4ai-adversarial-h6.md`) · H7 (`u4ai-adversarial-h7.md`).
