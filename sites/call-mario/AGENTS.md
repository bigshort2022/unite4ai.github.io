# Call Mario — agent card

Phone-browser app: customers photograph a wall, preview a TV mounted on it, then book Mario, who gets a private job brief and is paid through Stripe Connect. npm + Node 24 + Astro (server output, `@astrojs/vercel`), **not** Bun. Run commands in this directory. Sandbox only: nothing deploys, no live keys, no Vercel project.

- `npm ci` · `npm test` (node:test, files `test/**/*.unit.ts`) · `npx astro check` · `npm run build` · `npm run dev` (4321)
- Gate: `node ../../scripts/agent/verify.mjs --only mario` (after `source ../../scripts/agent/activate-node.sh`). Crew agents quote its last JSON line; under `omp local` the runner runs it.
- `npm run journey` drives the capture flow in Chromium on an iPhone 13 and a Pixel 7 profile (synthetic media; needs `playwright-core`, an installed Chromium (set `CHROMIUM_PATH` if it is not in the Playwright cache) and `FFMPEG_PATH` pointing at an ffmpeg binary, used only to build the synthetic MP4). It is not part of the gate.
- `npm run journey:mario` drives Mario's side and the whole flow (customer books, Mario signs in by code, ticks the flags, accepts, adds a completion photo, completes) on the same two profiles, with the fake email read through the sandbox code route and the cron secret set to a journey value. Needs `playwright-core` and Chromium as above, no ffmpeg; not part of the gate.
- `npm run journey:booking` drives Mario's setup page and the customer booking page (pick, hold, decline and retry, rebook after a decline, pay again after a failed capture) on the same two profiles with the fake payments adapter. It needs `playwright-core` and Chromium as above, no ffmpeg, and is not part of the gate.
- Layout: `src/lib/env.ts` (env schema, sandbox guard) · `src/lib/adapters/` (storage, database, payments, messaging, media-summary, each a type plus a fake) · `src/lib/clock.ts` · `src/lib/media/synthetic.ts` (wall image with letter sheet, test-pattern video) · `migrations/*.sql` · `src/lib/capture/` (geometry, checklist gate, flags, upload tokens and media rules, request handlers) · `src/client/` (browser scripts, external files because the CSP allows no inline script) · `src/lib/booking/` (config and placeholder prices, availability, duration, quote, service, webhooks, Connect, http handlers) · `src/lib/auth/` (emailed one-time code) · `src/lib/brief/` (rule tables, summary use, Mario's brief, inbox, completion photos, handlers) · `src/lib/alerts/` (message copy, calendar file, outbox sender, reminders) · `src/lib/retention.ts` (sweep and deletion requests) · `src/pages/` (pages and `api/`) · `vercel.json` · `scripts/stripe-acceptance.ts` (real Stripe test API, needs test keys; not in the gate).
- Specs: `docs/spec.md` (product rules), `docs/security.md`, `docs/runbook.md`, `docs/requests.md` (the R01–R22 queue: do the one request you are given).

## Rules
- One behaviour per request. Add a test named `*.unit.ts` for it; `node:test` + `node:assert/strict`, relative imports end in `.ts`, no enums or parameter properties.
- Tests use the fakes and synthetic media only. Never real photos, keys, addresses or phone numbers.
- Load env only through `loadEnv`; add names to `ENV_NAMES` and `.env.example` (names only). The guard refuses live Stripe or Twilio keys unless `VERCEL_ENV=production` and `CALL_MARIO_LIVE=1`.
- Never log addresses, phone numbers, emails or media URLs; log job ids.
- Every media read goes through an ownership-checked route with `Cache-Control: private, no-store`. No public media URLs.
- Estimates (TV size, wall type, difficulty) are advisory: label them so. Never state a wall has no wires or pipes.
- Add any new host to the CSP in `vercel.json`. No new dependencies, deploys, commits or pushes, and never edit `package-lock.json` by hand.
- Under `omp local`: no `git commit`, `git push` or `rm -rf`; do not run or invent the gate. Report your changes and stop.
