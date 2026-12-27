-- Booking slice: Mario's availability, no-overlap slots, payment bookkeeping and webhook state.
-- Still no card or bank data: only the connected account id, Stripe object ids and capability flags.
CREATE EXTENSION IF NOT EXISTS btree_gist;

ALTER TABLE mario_accounts
  ADD COLUMN details_submitted boolean NOT NULL DEFAULT false,
  ADD COLUMN charges_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN timezone text NOT NULL DEFAULT 'America/Los_Angeles';

-- Weekly arrival windows in Mario's local time; minutes after local midnight.
CREATE TABLE availability_windows (
  id text PRIMARY KEY,
  mario_id text NOT NULL REFERENCES mario_accounts(id),
  weekday smallint NOT NULL CHECK (weekday BETWEEN 0 AND 6),
  start_minute smallint NOT NULL CHECK (start_minute BETWEEN 0 AND 1439),
  end_minute smallint NOT NULL CHECK (end_minute BETWEEN 1 AND 1440),
  CHECK (end_minute > start_minute)
);

CREATE TABLE blocked_dates (
  mario_id text NOT NULL REFERENCES mario_accounts(id),
  day date NOT NULL,
  PRIMARY KEY (mario_id, day)
);

-- Slots are sized by job duration, so two jobs can overlap without sharing a start time. The database refuses any
-- overlap for one Mario; a hold that has expired is deleted before the next hold, so it frees the time.
ALTER TABLE slots ADD CONSTRAINT slots_no_overlap EXCLUDE USING gist (mario_id WITH =, tstzrange(starts_at, ends_at) WITH &&);

ALTER TABLE jobs
  ADD COLUMN mario_id text REFERENCES mario_accounts(id),
  ADD COLUMN quote_cents integer CHECK (quote_cents >= 0),
  ADD COLUMN accept_by timestamptz,
  ADD COLUMN reschedules smallint NOT NULL DEFAULT 0,
  ADD COLUMN cancelled_by text CHECK (cancelled_by IN ('customer','mario')),
  ADD COLUMN payment_flags text[] NOT NULL DEFAULT '{}';

ALTER TABLE payments
  ADD COLUMN refunded_cents integer NOT NULL DEFAULT 0,
  ADD COLUMN fee_cents integer NOT NULL DEFAULT 0,
  ADD COLUMN paid_out_cents integer NOT NULL DEFAULT 0,
  ADD COLUMN paid_out_at timestamptz,
  ADD COLUMN payout_account text;

ALTER TABLE webhook_events
  ADD COLUMN type text,
  ADD COLUMN processed_at timestamptz;

-- Who an alert is for; the sender (a later slice) picks the address from the job or Mario's account.
ALTER TABLE outbox ADD COLUMN audience text NOT NULL DEFAULT 'customer' CHECK (audience IN ('customer','mario'));
