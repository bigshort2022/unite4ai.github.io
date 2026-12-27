# Data Centers hub and navigation

- The header labels `/stack` **Local** and links to `/data-centers` as **Data Centers** in place of Playground.
- Community leads to `/community/playground`. Existing `/playground` links still reach the moved page. Playground and its experiment pages belong to Community in the header.
- `/data-centers` links prominently to the existing `/policy/data-centers` civic guide. The guide and homepage action keep their existing URLs.
- The Data Centers page renders separate newest-first headline and legal/policy digests. Entries link to the original publisher or official record; legal entries identify jurisdiction and distinguish types of proceedings. Local records can be added without an automated source. Reporting is not represented as a legal determination.
- A worldwide, interactive OpenStreetMap map groups mapped facilities when zoomed out. It shows attribution, the snapshot date, and coverage limits: mapped objects are not a comprehensive census or proof a facility is operational. The visitor can use the rest of the page without loading the map.
- Maintainers refresh the checked-in snapshots using the repository scripts and publish updates through a PR. Builds and PR checks do not depend on live feed or map-data services, and no scheduled job is required. Failed sources retain the last successful data and its date rather than appearing fresh or replacing it with an empty response.
