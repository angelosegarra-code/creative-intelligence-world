-- Apply only to the reviewed database after a verified backup. Never run on startup.
BEGIN;
CREATE TABLE IF NOT EXISTS coaching_network.practice_billing (
 owner_id text PRIMARY KEY REFERENCES users(id), customer_id text UNIQUE NOT NULL,
 subscription_id text UNIQUE, subscription_status text NOT NULL DEFAULT 'none',
 checkout_id text, checkout_url text, checkout_expires bigint, checkout_generation integer NOT NULL DEFAULT 0,
 granted_tier boolean NOT NULL DEFAULT false, updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS coaching_network.practice_billing_events (
 event_id text PRIMARY KEY, processed_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON coaching_network.practice_billing,coaching_network.practice_billing_events FROM PUBLIC;
COMMIT;
