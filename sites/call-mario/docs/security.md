# Call Mario: security

The repo is public and MIT-licensed: nothing private goes in it. Quinn4 and the crew never see real keys or real customer data.

## Uploads

Photos and video go from the phone straight to a private Blob store. Each upload uses a server-issued token scoped to one job path with a 10-minute expiry, a type allowlist (JPEG, PNG, MP4, MOV), size caps (photos 10 MB, video 100 MB) and at most 12 files a job. Photos are re-encoded on the phone to JPEG at 2048 px at most, which drops location data. Tests: expired, wrong-type and oversized uploads are refused; re-encoded photos carry no location data.

## Access

- Customers sign in with an emailed one-time code (six digits, one use, 10 minutes, five guesses, rate limited; only a keyed hash is stored) and see only their own jobs.
- Mario's email is on an allowlist (`MARIO_ALLOWLIST_EMAIL`); no code is sent to any other address and the answer is the same either way.
- Mario's inbox lists only his jobs and only their ZIP; the address and customer answers sit behind the job brief, and the brief's media route checks he owns the job.
- Every media read goes through a route that checks job ownership next to the read and sends `Cache-Control: private, no-store`. No public media URLs, no CDN-cached media.
- Tests: anonymous and other-customer reads are refused.
- Scheduled routes require `Authorization: Bearer $CRON_SECRET`.

## Data kept

No card or bank details: Stripe hosts both. The app stores the connected account ID, payment IDs and capability flags. Logs carry job IDs only: never addresses, phone numbers, emails or media URLs.

## Retention and deletion

- Intake media is deleted 30 days after completion, or at once on cancel, decline or expiry.
- Completion photos stay 120 days for chargebacks.
- Addresses are anonymized after 24 months.
- A customer deletion request removes media at once unless a dispute is open (then at the next sweep after it clears). A booked job must be cancelled first.
- A daily schedule (`/api/schedules/retention`) runs the sweep. Tests use a fake clock and confirm deleted blobs return 404.

## Secrets and the sandbox guard

Secrets live in Vercel environment variables; previews and local runs get test keys only. `loadEnv` refuses live Stripe keys (`sk_live_`, `rk_live_`) and Twilio credentials with a non-test sender number unless `VERCEL_ENV=production` and `CALL_MARIO_LIVE=1`. Twilio's test numbers are `+1500555xxxx`. `.env.example` lists names only.

## Headers

`vercel.json` sets a CSP without inline scripts, HSTS, `nosniff`, `X-Frame-Options: DENY`, a strict referrer policy and a permissions policy allowing the camera for the app only. Add a host to the CSP only when the code calls it.

## Webhooks

Stripe webhooks are verified over the raw body against the platform endpoint's signing secret or the Connect endpoint's (`STRIPE_WEBHOOK_SECRET`, `STRIPE_CONNECT_WEBHOOK_SECRET`) (Stripe's `t=,v1=` scheme, constant-time compare, five-minute tolerance), processed once per event ID (`webhook_events`; a row without `processed_at` is retried), and reconciled daily at `/api/schedules/reconcile`. Every handler is a guarded state change, so a concurrent duplicate cannot apply twice.

## Payments

Test mode only until go-live: `StripePayments` refuses any key that is not `sk_test_` or `rk_test_` unless live mode is on, and `loadEnv` refuses live keys outside production. Cards are held with manual capture, charged when Mario accepts, and paid out by a transfer tied to the charge when the job is completed. The app stores only Stripe object IDs, the connected account ID and three capability flags; there is no card, bank or identity column in any table. Mario's Connect account is Stripe Express with hosted onboarding.
