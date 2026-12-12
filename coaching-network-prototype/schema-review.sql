-- Review-only migration. Do not execute against production or the pilot database.
BEGIN;
CREATE SCHEMA IF NOT EXISTS coaching_network;
CREATE TABLE coaching_network.profiles (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 owner_id text NOT NULL UNIQUE,
 slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND length(slug)<=80),
 draft jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(draft)='object'),
 revision bigint NOT NULL DEFAULT 1,
 submitted_revision bigint,
 state text NOT NULL DEFAULT 'draft' CHECK (state IN ('draft','pending','approved','rejected')),
 updated_at timestamptz NOT NULL DEFAULT now()
);
-- Explicit allowlist: never copy an entire draft or account row into public output.
CREATE TABLE coaching_network.published_profiles (
 slug text PRIMARY KEY REFERENCES coaching_network.profiles(slug) ON DELETE CASCADE,
 display_name text NOT NULL CHECK(length(display_name) BETWEEN 1 AND 100),
 headline text NOT NULL CHECK(length(headline)<=150),
 biography text NOT NULL CHECK(length(biography)<=2000),
 credentials text NOT NULL CHECK(length(credentials)<=150),
 specialization text NOT NULL CHECK(specialization IN ('Art & creativity','Life transitions','Leadership','Career development','Team coaching')),
 website text CHECK(website IS NULL OR (website LIKE 'https://%' AND length(website)<=500)),
 services text NOT NULL DEFAULT '' CHECK(length(services)<=2000),
 articles text NOT NULL DEFAULT '' CHECK(length(articles)<=2000),
 events text NOT NULL DEFAULT '' CHECK(length(events)<=2000),
 published_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX published_specialization ON coaching_network.published_profiles(specialization);
CREATE TABLE coaching_network.review_events (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 profile_id uuid NOT NULL REFERENCES coaching_network.profiles(id) ON DELETE CASCADE,
 reviewer_id text NOT NULL,
 revision bigint NOT NULL,
 action text NOT NULL CHECK(action IN ('approve','reject','unpublish')),
 occurred_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON SCHEMA coaching_network FROM PUBLIC;
REVOKE ALL ON ALL TABLES IN SCHEMA coaching_network FROM PUBLIC;
-- Provision separate least-privilege service roles outside this migration.
-- Public reader: USAGE on schema and SELECT on published_profiles ONLY.
-- Authenticated editor/reviewer: separate restricted service credentials.
-- No grants on Coach Studio tables. No billing tables or payment integration.
COMMIT;
