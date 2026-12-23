CREATE TABLE events (
  id text PRIMARY KEY,
  owner_id text NOT NULL REFERENCES users,
  name text NOT NULL,
  starts_at timestamptz NOT NULL,
  location text NOT NULL,
  capacity integer NOT NULL CHECK (capacity >= 1),
  price_cents integer NOT NULL CHECK (price_cents > 0),
  status text NOT NULL CHECK (status IN ('draft', 'published', 'cancelled')),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX events_owner_id_idx ON events (owner_id);
