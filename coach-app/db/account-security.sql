-- Applied explicitly after backup. No changes to existing identity or client records.
CREATE TABLE IF NOT EXISTS coaching_network.account_security (
 owner_id text PRIMARY KEY REFERENCES public.users(id),
 verification_required boolean NOT NULL DEFAULT true,
 verified_at timestamptz,
 token_hash text UNIQUE,
 token_expires_at bigint,
 last_requested_at bigint
);
