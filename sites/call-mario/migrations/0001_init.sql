-- Call Mario initial schema. Holds ids and state only: no card numbers, bank details or media bytes.

CREATE TABLE mario_accounts (
  id text PRIMARY KEY,
  email text NOT NULL UNIQUE,
  stripe_account_id text,
  payouts_enabled boolean NOT NULL DEFAULT false,
  service_zips text[] NOT NULL DEFAULT '{}'
);

CREATE TABLE jobs (
  id text PRIMARY KEY,
  customer_email text NOT NULL,
  state text NOT NULL DEFAULT 'draft'
    CHECK (state IN ('draft','ready','held','accepted','payment_needed','completed','declined','expired','cancelled')),
  checklist jsonb NOT NULL DEFAULT '{}',
  flags jsonb NOT NULL DEFAULT '[]',
  address text,
  zip text,
  window_start timestamptz,
  window_end timestamptz,
  difficulty smallint CHECK (difficulty BETWEEN 1 AND 5),
  created_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz
);

CREATE TABLE media (
  id text PRIMARY KEY,
  job_id text NOT NULL REFERENCES jobs(id),
  kind text NOT NULL CHECK (kind IN ('photo','video','completion')),
  blob_path text NOT NULL UNIQUE,
  content_type text NOT NULL,
  bytes integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);

CREATE TABLE slots (
  id text PRIMARY KEY,
  mario_id text NOT NULL REFERENCES mario_accounts(id),
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  job_id text REFERENCES jobs(id),
  hold_expires_at timestamptz,
  -- One booking per start time and Mario: the uniqueness rule that prevents double booking.
  UNIQUE (mario_id, starts_at)
);

CREATE TABLE payments (
  id text PRIMARY KEY,
  job_id text NOT NULL REFERENCES jobs(id),
  stripe_payment_intent_id text UNIQUE,
  amount_cents integer NOT NULL CHECK (amount_cents >= 0),
  state text NOT NULL CHECK (state IN ('held','captured','released','refunded','paid_out','failed'))
);

CREATE TABLE webhook_events (
  stripe_event_id text PRIMARY KEY,
  received_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE outbox (
  id text PRIMARY KEY,
  job_id text NOT NULL REFERENCES jobs(id),
  channel text NOT NULL CHECK (channel IN ('sms','email')),
  kind text NOT NULL,
  attempts smallint NOT NULL DEFAULT 0,
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  sent_at timestamptz
);
