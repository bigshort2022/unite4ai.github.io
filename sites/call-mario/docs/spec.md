# Call Mario: product spec

Source: the accepted plan for Call Mario (customer-approved choices recorded in `runbook.md`). This is the target for the MVP; pieces 1 to 4 (scaffold; capture, preview, checklist; booking and payments; Mario's brief, alerts and retention) are built; the go-live plan is not. Everything here is sandbox-first: every outside service has a fake or a test mode until go-live.

## Goal

A customer finishes a phone-browser intake, sees a virtual TV mount scaled from a letter sheet, books a time once every required spec is met, and Mario is alerted. Mario gets a private brief and is paid through Stripe.

## Customer flow

1. Snap photos (straight-on wall with letter sheet, wide room, outlet) and an optional 30 s video.
2. Place the TV in the preview, scaled by the sheet.
3. Finish the checklist; booking stays locked until every required item is done.
4. Pick a time window; the card is held, not charged.
5. The app summarizes the media, guesses the wall, lists tools, rates difficulty 1-5 and alerts Mario.
6. Mario reviews the brief, ticks each flagged item and accepts; the card is charged. No reply in 24 h releases the hold.
7. Mario mounts the TV and marks the job done with completion photos.
8. Mario is paid through Stripe Connect.

## Preview math

16:9 width = 0.872 x diagonal; height = 0.490 x diagonal. A 65 in TV is 56.7 x 31.9 in. Four taps on the letter-sheet corners (8.5 x 11 in) give the wall-plane scale. The label reads "estimate ±2 in, Mario confirms on site". Tests: a synthetic wall draws a 65 in TV at 56.7 x 31.9 in within 1%.

## Required before booking

- TV size, weight and VESA (or a readable label photo).
- Mount type and rating, or "Mario brings one".
- Straight-on wall photo with a letter sheet; wide room photo; outlet photo and cable plan (exposed, raceway or in-wall kit).
- Wall material answer ("not sure" is allowed); above-fireplace yes or no.
- Placement set in the preview.
- Address in the service ZIP list, access notes and phone.
- Consents (may drill, estimate, policy).

Optional: a 30 s wall video, ideally with a knock test.

## Flags Mario must tick before accepting

Wall unknown, plaster, masonry or tile; model and customer disagree on the wall; TV plus mount over 80 lb; full-motion arm with a TV of 65 in or more; mount rated under 1.5 x the TV weight; outlet or switch in the mounting bay; kitchen, bath or exterior wall; fireplace (heat, gas, masonry); VESA mismatch. The app never states that a wall has no wires or pipes.

## Difficulty (1-5) and duration

Start at 1. Add 1 for 75 in or 80 lb; 1 for full-motion; 1 for plaster or metal studs; 2 for masonry or tile; 2 above a fireplace; 1 for in-wall power; 1 for work above 8 ft; 1 for an unknown wall. Cap at 5. Duration is 1 h plus 30 min per point, plus 45 min for in-wall power. Mario can tune these numbers. Example: brick above a fireplace with in-wall power scores 5.

## Tools

Always: multi-scanner, drill/driver, bits, sockets, 4 ft level, tape, drop cloth, vacuum. Added by rule: lag bolts for wood studs; rated toggles where no stud lines up; carbide bits for plaster; hammer drill, masonry bits and sleeve anchors for brick or concrete; tile bit for tile; listed in-wall power kit, drywall saw and fish rods for in-wall power; a helper for 75 in or full-motion jobs.

## Roadmap (Mario's 8 steps)

1. Confirm spot and height with the customer. 2. Scan for studs, wires and pipes. 3. Mark bracket, check level. 4. Cut and fit the in-wall power kit (if any). 5. Drill pilot holes, set anchors. 6. Mount bracket, test the load. 7. Hang the TV, route cables. 8. Test inputs, clean up, take completion photos.

## Mario's brief

One private page: time window, address, payment state, advisory media summary, likely wall type with confidence, rule-based tools, difficulty with duration, the 8-step roadmap, flag ticks, Accept and Decline. Texts carry the time, ZIP and a sign-in link only: never the address or photos.

## Sign-in

Customers and Mario sign in with a six-digit code sent by email: one use, 10 minutes, five guesses, one code a minute and five an hour. Only the email in `MARIO_ALLOWLIST_EMAIL` gets a Mario code; any other address gets the same answer and no email. The sandbox `POST /api/session` stays for tests and is closed in live mode.

## Media summary

A vision model (`claude-opus-5-5`) reads downscaled photos and six video frames and returns a fixed schema: wall guess with confidence and evidence, outlets, obstacles, label readings and a short summary. Every field is advisory. Customer answers win; conflicts become flags. About 10 cents a job. Sandbox tests use recorded output only. The summary is made after booking (by the alert run or when Mario opens the brief), once per job; a failure is recorded, never blocks booking or Accept, and Mario can retry it. Customer answers win: the wall shows the customer's answer at 0.9 confidence, or the model's guess capped at 0.7 when the customer is unsure. Photos only for now: no video frames are sent.

## Retention

Intake media is deleted 30 days after completion and at the next sweep after a cancel, decline or expiry. Completion photos stay 120 days from upload. A customer can ask for deletion of an unbooked or finished job's media; an open dispute holds it until the flag clears. The daily sweep deletes the blob first, then marks the row, so a failed delete is retried.

## Prices

A fixed menu by TV size plus add-ons (masonry, fireplace, in-wall power, Mario-supplied mount). The sandbox uses placeholder numbers; real prices are set at go-live.

## Availability and slots

Mario sets weekly arrival windows, blocked dates and a ZIP service list. Slots are sized by the job's duration: a slot's start falls inside an arrival window, the job may run past the window's end, and overlapping jobs are refused. A 15-minute hold covers checkout; a uniqueness rule prevents double booking. Bookings stay hidden until his Stripe account can receive payouts.

## Payments (recorded choice: hold at booking, charge on accept, pay on completion)

| State | Meaning |
|---|---|
| held | Card authorized at booking; nothing charged |
| captured | Charged when Mario accepts |
| released | Mario declined, no reply in 24 h, or customer cancelled before accept; no card fee |
| paid_out | Transferred to Mario's connected account when the job is marked complete |
| refunded | After the charge: cancel 48 h or more ahead, full refund; later, minus the late fee; Mario cancels or finds the wall unsafe, full refund |

Mario onboards through Stripe-hosted Connect pages. The app stores only the connected account ID, payment IDs and capability flags. A declined card or failed 3-D Secure creates no booking. A failed capture moves the job to "payment needed" with a pay link. Webhooks are idempotent and signed; a daily reconcile catches missed ones. A failed payout or a dispute flags the job for Mario.

## Alerts (recorded choice: text plus email)

Each message is two outbox rows, one text and one email, that share a group. Retries wait 1, 5, 15 and 60 minutes after the first four failures; a fifth failure ends the row. A channel that fails still leaves the message with its sibling, and a row with no destination (no phone for Mario, no number for the customer) is covered by the sibling or fails when the sibling cannot send either. Reminders to Mario at 1 h and 12 h after booking while he has not answered (a late run sends only the latest). At 24 h the job auto-declines, the hold is released and the customer is offered new slots.

Mario's texts and emails carry the time window, the ZIP and a sign-in link: never the address, access notes, phone or photos. Customers get a message for each state (booked, accepted with a calendar file, payment needed, declined, refunded). Provider errors are stored without phone numbers or emails.

## Cancellation

Free until 48 h before the window; later, a late fee from the price list (placeholder $0). One free reschedule 48 h ahead. Mario cancelling, or finding the wall unsafe on site, gives a full refund.

## Sandbox acceptance tests (synthetic media only)

Geometry, checklist gate, rule tables, slot concurrency (exactly one concurrent hold wins; expired holds free the slot), Stripe test cards and replayed webhooks, onboarding gating, alert failures with test credentials, access refusals, retention with a fake clock, and a Playwright mobile journey on iPhone and Pixel viewports.
