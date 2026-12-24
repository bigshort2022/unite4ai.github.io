-- Brief slice: one-time sign-in codes, Mario's brief (advisory summary, ticked flags), alert delivery state and retention marks.
-- Still no card or bank data, and no code is stored in the clear: only its keyed hash.

CREATE TABLE login_codes (
  id text PRIMARY KEY,
  email text NOT NULL,
  role text NOT NULL CHECK (role IN ('customer','mario')),
  code_hash text NOT NULL,
  expires_at timestamptz NOT NULL,
  attempts smallint NOT NULL DEFAULT 0,
  used_at timestamptz,
  created_at timestamptz NOT NULL
);
CREATE INDEX login_codes_email ON login_codes (email, created_at);

ALTER TABLE jobs
  -- The advisory media summary and how generating it went: 'ok' or 'failed' (booking never waits on it).
  ADD COLUMN summary jsonb,
  ADD COLUMN summary_status text CHECK (summary_status IN ('ok','failed')),
  ADD COLUMN flag_ticks text[] NOT NULL DEFAULT '{}',
  ADD COLUMN reminders_sent text[] NOT NULL DEFAULT '{}',
  ADD COLUMN deletion_requested_at timestamptz;

-- Alert delivery. A row is one message on one channel. 'covered' means its message reached the customer or Mario on the
-- sibling channel before this row's fallback could send it.
ALTER TABLE outbox
  ADD COLUMN group_id text,
  ADD COLUMN status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','sent','covered','failed')),
  ADD COLUMN last_error text,
  ADD COLUMN created_at timestamptz NOT NULL DEFAULT now();
CREATE INDEX outbox_due ON outbox (next_attempt_at) WHERE status = 'pending';

