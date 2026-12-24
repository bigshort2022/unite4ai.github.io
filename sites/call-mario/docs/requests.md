# Call Mario: request queue (R01-R22)

Each request is one behaviour with its acceptance test (`test/<name>.unit.ts`, or a Playwright journey: `npm run journey` for piece 2, R22 for the full flow). Render it with `bun run agent:request mario-loop "<request>"`. Do them in order within a piece. Requests marked careful go through an independent review. Specs: `spec.md`; limits: `security.md`.

## Piece 2: capture, TV preview, checklist

Built directly by the crew (R01-R07 as one slice), not through the mario-loop template. Sandbox sign-in (`POST /api/session`, signed cookie) stands in for the customers' emailed one-time code, which R15 builds; the upload PUT route stands in for the direct-to-Blob upload, which arrives with the live storage adapter. R04's phone re-encode is `src/client/capture.ts`; its acceptance test is the `npm run journey` run plus the server refusing any file that still carries Exif.

| ID | Behaviour | Acceptance test |
|---|---|---|
| R01 | Checklist schema and booking gate: booking stays locked while any required item is missing | Each missing required item keeps the gate locked; "not sure" on the wall books with a flag |
| R02 | Uncertainty flags from checklist answers and the media summary | Typed cases for every flag in the spec, including customer and model disagreeing on the wall |
| R03 | TV geometry and letter-sheet scale | Synthetic wall: a 65 in TV draws at 56.7 x 31.9 in within 1%; label says "estimate ±2 in" |
| R04 (careful) | Upload tokens (job-scoped, 10 min, type and size caps, 12 files) and on-phone JPEG re-encode | Expired, wrong-type, oversized and 13th-file uploads refused; re-encoded photo has no location data |
| R05 (careful) | Authenticated media serving with `Cache-Control: private, no-store` | Anonymous and other-customer reads refused; deleted media returns 404 |
| R06 | Capture page (phone camera, photos, optional video) | Page renders at iPhone and Pixel widths; uploads go through R04 tokens |
| R07 | Preview island and checklist page | Placement saved to the job; checklist reflects R01 state |

## Piece 3: booking and payments

Built directly by the crew (R08-R14 as one slice), as the builder answer on the plan says, not through the mario-loop template. Mario's accept, decline, cancel and complete are API routes (`/api/mario/jobs/:id/:action`) behind the same sandbox sign-in, restricted to `MARIO_ALLOWLIST_EMAIL`; the brief page that calls them is R20 and the emailed-code sign-in is R15. The alert outbox rows are written here; sending them is R16. A card that needs a 3-D Secure challenge books nothing (the sandbox page cannot run one); the card-entry widget arrives with go-live.

| ID | Behaviour | Acceptance test |
|---|---|---|
| R08 | Availability windows, blocked dates, ZIP list and slot sizing by job duration | A 3 h job takes a 3 h slot that starts inside an arrival window; out-of-area ZIP and blocked dates are hidden |
| R09 | Slot holds (15 min) | Concurrent holds on one slot: exactly one wins; an expired hold frees the slot |
| R10 | Price list and quote | Quote by TV size plus add-ons from placeholder prices |
| R11 (careful) | Card hold at booking and signed, idempotent webhooks | Test cards: success holds, decline and 3-D Secure failure create no booking; a replayed webhook changes nothing |
| R12 (careful) | Payment states and cancellation policy | Accept captures; decline, 24 h timeout and early cancel release; cancel under 48 h applies the fee; Mario cancel refunds fully |
| R13 (careful) | Connect onboarding and gating | A test connected account with incomplete details keeps booking hidden |
| R14 (careful) | Payout-failed and dispute flags | A failed transfer and a dispute event flag the job |

## Piece 4: Mario's brief and alerts

Built directly by the crew (R15-R22 as one slice), as the builder answer on the plan says. The customer's emailed-code sign-in is built beside Mario's; the sandbox cookie sign-in stays for tests. R17's reminders count from booking. R22 is `npm run journey:mario`. Not built: video frames for the summary, address anonymization after 24 months, Resend and Twilio runs against the providers' own test modes (the adapters are tested with recorded answers).

| ID | Behaviour | Acceptance test |
|---|---|---|
| R15 | Sign-in by emailed one-time code for customers (replacing the sandbox cookie sign-in) and for Mario (allowlisted email), and Mario's job inbox | Wrong or expired code refused; non-allowlisted email refused for Mario; a customer sees only their own jobs; inbox lists only Mario's jobs |
| R16 | Alert outbox, retries (1, 5, 15, 60 min) and channel fallback | A provider failure retries on schedule, then falls back; fake clock |
| R17 | Reminders (1 h, 12 h) and 24 h auto-decline (the 24 h auto-decline is already built in `runDeadlines`; build only the reminders) | Fake clock: reminders fire; at 24 h the job declines and the hold is released |
| R18 | Media summary adapter use (recorded fixture) | Every field marked advisory; customer answers win and conflicts become flags |
| R19 | Tools, difficulty and roadmap rules (difficulty and duration rules are already built in `src/lib/booking/duration.ts`; extend them, do not rebuild) | Typed rule tables; brick above a fireplace with in-wall power scores 5 |
| R20 | Job brief page with flag ticks, Accept and Decline | Accept stays disabled until every flag is ticked; texts carry no address or photos |
| R21 (careful) | Retention sweep and deletion | Fake clock: intake media gone at 30 days, completion photos at 120 days; blobs return 404 |
| R22 | End-to-end journey | Playwright on iPhone and Pixel viewports, capture to payout, synthetic media only |

## Rules for every request

Tests use the fakes in `src/lib/adapters/` and the generator in `src/lib/media/synthetic.ts`. No new dependency unless the request says so (`playwright-core` arrived with piece 2's journey; R22 reuses it). Edit only the files the request names.
