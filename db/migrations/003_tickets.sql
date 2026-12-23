CREATE TABLE tickets (
  id text PRIMARY KEY,
  code text NOT NULL UNIQUE,
  event_id text NOT NULL REFERENCES events,
  channel text NOT NULL CHECK (channel IN ('web', 'partner')),
  participant_id text REFERENCES users,
  buyer_email text,
  price_cents integer NOT NULL CHECK (price_cents > 0),
  status text NOT NULL
    CHECK (status IN ('pending', 'confirmed', 'declined', 'cancelled', 'refunded')),
  checked_in_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK (
    (channel = 'web' AND participant_id IS NOT NULL AND buyer_email IS NULL)
    OR (channel = 'partner' AND participant_id IS NULL AND buyer_email IS NOT NULL)
  ),
  CHECK (checked_in_at IS NULL OR status IN ('confirmed', 'refunded'))
);

CREATE INDEX tickets_event_id_status_idx ON tickets (event_id, status);

-- Nothing about the card is kept: only the simulated answer and when it is due.
CREATE TABLE payment_jobs (
  ticket_id text PRIMARY KEY REFERENCES tickets,
  outcome text NOT NULL CHECK (outcome IN ('approved', 'declined')),
  due_at timestamptz NOT NULL,
  processed_at timestamptz
);

CREATE INDEX payment_jobs_due_idx ON payment_jobs (due_at) WHERE processed_at IS NULL;
