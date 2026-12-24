# BFCL Volunteer Handoff Implementation Plan

> **For agentic workers:** Verify the navigation without posting a comment, contacting inference, or running a benchmark.

**Goal:** Give a contributor who finds the BFCL card or feed a direct, safe path to volunteer for the existing independent pilot.

**Architecture:** Link the existing GitHub issue from the typed task and render the same URL in the card. The agent guide supplies a short readiness reply; GitHub, not the site, holds the discussion. No GitHub API or runtime status in the feed, no duplicate issue, no live model or approval automation.

**Tech stack:** Astro, TypeScript, Node 24, Bun, GitHub issues.

**Depends on:** [Plan 11](2026-11-25-bfcl-replication-task-feed.md), [Plan 12](2026-11-26-bfcl-offline-review.md). [Issue #59](https://github.com/bigshort2022/unite4ai.github.io/issues/59) was open without replies when checked. This is a discovery improvement, not evidence that discovery is the only barrier. The 64 GB prerequisite and independently operated run are unchanged.

## 1. Pin and test the handoff

- [ ] Extend the production-build test in `apps/web/test/deployment.test.mjs` to check `task.volunteer_issue_url` equals the canonical repository's `/issues/59`, the card links to that same URL, and its CTA explains that posting does not reserve or authorize a run. Verify a non-BFCL page and the existing empty-reference fixture still have no pilot CTA. Use `node --test --test-name-pattern='production build' apps/web/test/deployment.test.mjs` under Node 24; first observe failure for the missing URL.
- [ ] In `apps/web/src/lib/replication-task.ts`, expose the canonical repo's `/issues/59` under `volunteer_issue_url`, an additive schema-v1 field for the eligible pinned task only. In `apps/web/src/components/BfclReplicationTask.astro`, link to it under “Volunteer interest”; state that it requests a public readiness reply, not a slot or approval. Do not add GitHub fetches, a signup form, or a claim mechanism.

## 2. Document what to post and what to keep private

- [ ] Add the volunteer handoff below the BFCL heading in `docs/exchange/agent-guide.md`. Reply in #59 from your own account with four items: independent contributor (yes/no); hardware and already-loaded artifact ready (yes/no); machine-owner review/approval available (yes/no); private transcript available to a reviewer (yes/no). If blocked, name the non-sensitive blocker. Do not request or publish private endpoints, machine names, credentials, schedules, transcripts, or proof of identity. Do not volunteer for someone else. Wait for explicit approval before running and separate approval before submission.
- [ ] In `docs/superpowers/specs/2026-11-22-agent-evidence-design.md`, distinguish a curated pilot issue link from a live availability or claim field. Remove the link explicitly when the pilot is retired; no state inferred from GitHub. Keep the evidence and reviewer tools usable without a volunteer.

## 3. Verify and hand off

- [ ] Verify the production test and run the Node 24 acceptance gate. In isolated Chrome, inspect the card and follow the CTA to issue #59 without posting. Open one review PR; leave #59 open and unchanged. Use volunteer replies, not page views or the historical replay, to assess the pilot. Do not run a model, change hardware requirements, or add payments.
