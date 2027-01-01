-- Additive migration. Apply only after review to the intended network database.
BEGIN;
CREATE TABLE IF NOT EXISTS coaching_network.practice_slots (
 id text PRIMARY KEY, owner_id text NOT NULL REFERENCES users(id),
 starts_at timestamptz NOT NULL, state text NOT NULL DEFAULT 'open'
 CHECK (state IN ('open','booked','closed')), UNIQUE(owner_id, starts_at)
);
CREATE TABLE IF NOT EXISTS coaching_network.practice_bookings (
 id text PRIMARY KEY, owner_id text NOT NULL REFERENCES users(id),
 slot_id text NOT NULL REFERENCES coaching_network.practice_slots(id),
 client_name text NOT NULL, client_email text NOT NULL,
 status text NOT NULL DEFAULT 'booked' CHECK(status IN ('booked','completed','cancelled')),
 payment_status text NOT NULL DEFAULT 'unrecorded' CHECK(payment_status IN ('unrecorded','unpaid','paid','refunded')),
 reminder_state text NOT NULL DEFAULT 'none' CHECK(reminder_state IN ('none','pending','sending','sent','unconfirmed')),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS practice_one_active_booking ON coaching_network.practice_bookings(slot_id) WHERE status <> 'cancelled';
CREATE INDEX IF NOT EXISTS practice_owner_bookings ON coaching_network.practice_bookings(owner_id,created_at);
REVOKE ALL ON coaching_network.practice_slots, coaching_network.practice_bookings FROM PUBLIC;
COMMIT;
