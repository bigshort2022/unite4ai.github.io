# Data Centers Implementation Plan

**Goal:** Publish a worldwide map and source-linked data-center reading hub, and place Playground under Community.

**Architecture:** Astro reads checked-in snapshots for deterministic builds. Maintainers refresh those snapshots with repository scripts and publish them via PR; GitHub Actions configuration is unchanged. The map loads on request; article and legal links render in static HTML.

**Tech stack:** Astro, Bun, publisher feeds, legal records, and OpenStreetMap.

## Work and verification

- [x] Build the map data refresh and interactive map. Verify attribution, coverage language, zoom and clusters, and stale snapshot retention.
- [x] Build the two digests and refresh logic. Verify date order, source links and jurisdictions, and retention when a feed fails.
- [x] Integrate `/data-centers`, Community Playground, its legacy redirect, and Local in the header. Test the rendered navigation and redirect under a project base.
- [x] Check the real page in Chromium at desktop and mobile widths, and without JavaScript.

Publication requires the hub gate and passing GitHub checks on the implementation PR.
