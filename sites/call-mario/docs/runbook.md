# Call Mario: runbook

## Decisions on record

- **Quinn4** is the local Qwen coding agent that runs on the Mac mini through `omp local` (see `docs/agents/local-llm.md`). One behaviour per request, a 16 KB prompt cap, and `verify --only mario` as the check.
- **Builder**: crew writes the MVP, in four pieces (capture, booking, Mario's brief, go-live plan). Quinn4 maintains it afterwards. The request queue in `requests.md` is the crew's work breakdown and the shape of later Quinn4 requests.
- **Payment flow**: hold at booking, charge when Mario accepts, pay him on completion.
- **Alert channel**: text plus email.
- Pieces 2-4 get a careful review where they touch uploads, media access, payments or webhooks (R04, R05, R11, R13, R14 and the capture and booking pieces as a whole).

## Run it locally

```bash
source ../../scripts/agent/activate-node.sh   # Node 24 first on PATH
cd sites/call-mario
npm ci
npm test && npx astro check && npm run build
npm run dev                                   # http://localhost:4321
npm run media                                 # synthetic wall image and video into .synthetic/
```

Or the gate from the repo root: `node scripts/agent/verify.mjs --only mario`. The default `verify` run leaves it out.

## Run Quinn4

From the repo root, in a shell with Node 24 first on `PATH`:

```bash
bun run agent:request mario-loop "<one request from docs/requests.md, with its acceptance test>"
omp local --run /abs/path/.agent/requests/mario-loop-<ms>.json
```

Answer the check authorization and each edit approval. Review the diff against the request. Reject anything that adds a dependency, touches a file outside the request, logs personal data or weakens the guard. Then commit and open a pull request yourself; `omp local` never commits. If the prompt is over the cap, narrow the goal.

## Stripe test mode

The sandbox runs the in-memory fake by default. To run against Stripe's test API, set `STRIPE_SECRET_KEY` (an `sk_test_` or `rk_test_` key from a Stripe sandbox) and `STRIPE_WEBHOOK_SECRET` together in `.env`; setting one alone refuses to start. Stripe signs platform events and Connect events with different endpoint secrets, so configure two endpoints at `/api/webhooks/stripe`: a platform endpoint for `payment_intent.*`, `charge.refunded` and `charge.dispute.created` (its secret is `STRIPE_WEBHOOK_SECRET`), and a Connect endpoint listening to connected accounts for `account.updated` and `payout.failed` (its secret is `STRIPE_CONNECT_WEBHOOK_SECRET`). `npm run stripe:acceptance` then drives the real adapter through hold, capture, transfer, decline, 3-D Secure, refund and a decline followed by another card on the same hold, two taps on Book, a locally signed dispute webhook with replay and forgery, and a replay of the events Stripe recorded for the run's payments (signed here with the local secret, not delivered by Stripe, and checked to move payments by Stripe's own amount and intent fields), and prints one JSON line per step. It needs `ACCEPTANCE_CONNECTED_ACCOUNT`, an Express test account that finished Stripe's hosted onboarding, for the transfer steps; the Account Link from `/mario/setup` completes in test mode with Stripe's documented test values and needs no Stripe sign-in. Never run it with a live key; the script and the guard both refuse one.

Placeholders to set at go-live: the price list, the late fee and the platform share in `src/lib/booking/config.ts`. Mario's time zone defaults in migration `0003_booking.sql` and his weekly arrival windows, blocked dates and ZIPs are saved from `/mario/setup`.

## Alerts, summaries and retention

- Set `MARIO_PHONE` (E.164) for Mario's texts; without it his alerts go by email only. `ALERT_FROM_EMAIL` defaults to Resend's `onboarding@resend.dev`. Resend's test addresses are `delivered@resend.dev` and `bounced@resend.dev`; Twilio's test credentials need the sender `+15005550006`. Setting `RESEND_API_KEY` or the Twilio trio swaps the fake for the real adapter, so use test keys.
- Setting `ANTHROPIC_API_KEY` makes the media summary call `claude-opus-5-5` (about 10 cents a job). Leave it unset to use the recorded fixture. Setting it is the consent to those calls.
- `/api/schedules/alerts` (every 5 minutes) queues reminders, makes pending summaries and sends the outbox. `/api/schedules/retention` (daily) sweeps media.

## Review

Every request gets a diff review and a gate run. Requests touching uploads, media access, payments or webhooks get a careful, independent review before merge.

## Maintenance routines

- **Monthly**: crew opens a dependency update pull request (`npm update` in this folder; the lockfile changes only by npm); Quinn4 fixes what breaks, one request per break.
- **Quarterly**: check the pinned Stripe API version against Stripe's changelog; open a request if a webhook or Connect field changed.
- **Schedules**: Vercel logs for `alerts`, `deadlines` and `retention`. A failing run starts the incident steps below.
- **Retention**: after any change to storage or the database, rerun the retention test with the fake clock.

## Incident steps

1. Alerts not arriving: check the outbox for rows with `status = 'failed'` (five attempts) and read `last_error` (provider and status only); a message is undelivered when both rows of its `group_id` failed; check provider status; the fallback channel should have sent. Fix the provider key if it expired, then let the schedule retry.
2. Webhook failures: Stripe retries; the daily reconcile catches the rest. Replaying an event must change nothing.
3. Payout failed or dispute: the job is flagged for Mario; handle it in Stripe's dashboard.
4. Suspected media exposure: rotate the Blob token, list recent reads, delete the affected job's media, and note the job IDs only.
5. A live key seen in a test run: revoke it in the provider dashboard first, then find how the guard was bypassed.

## Go-live (a separate later plan, not in the scaffold)

Vercel Pro (Hobby is non-commercial and limits schedules to once a day); a Vercel project with root `sites/call-mario`, a domain, Neon and private Blob stores; Stripe live activation; Mario's own onboarding; US text registration (10DLC or toll-free); real prices and late fee; terms and privacy notice; a local licensing and insurance check; an Anthropic API key and spend consent; a supervised first job. Live adapters are built then, behind the sandbox guard. Until then `createAdapters` refuses live mode.
