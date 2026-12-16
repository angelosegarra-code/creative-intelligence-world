-- Isolated development only. Shared identity contract matches Coach Studio.
-- This file creates NO client, reflection, goal or institutional tables.
BEGIN;
CREATE TABLE IF NOT EXISTS users(id text PRIMARY KEY,email text NOT NULL UNIQUE,role text NOT NULL CHECK(role IN ('coach','client')),password_salt text NOT NULL,password_hash text NOT NULL,created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS sessions(token_hash text PRIMARY KEY,user_id text NOT NULL REFERENCES users(id),expires_at bigint NOT NULL);
CREATE SCHEMA IF NOT EXISTS coaching_network;
CREATE TABLE IF NOT EXISTS coaching_network.memberships(owner_id text PRIMARY KEY REFERENCES users(id),tier text NOT NULL DEFAULT 'directory' CHECK(tier IN ('directory','professional','partner')),reviewer boolean NOT NULL DEFAULT false,suspended boolean NOT NULL DEFAULT false,studio_eligible boolean NOT NULL DEFAULT false,lifetime_preserved boolean NOT NULL DEFAULT false);
CREATE TABLE IF NOT EXISTS coaching_network.profiles(owner_id text PRIMARY KEY REFERENCES users(id),slug text NOT NULL UNIQUE CHECK(slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND length(slug)<=80),draft jsonb NOT NULL,revision integer NOT NULL DEFAULT 1,state text NOT NULL DEFAULT 'draft' CHECK(state IN ('draft','pending','approved','rejected','suspended')),submitted_revision integer,review_note text NOT NULL DEFAULT '',updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS coaching_network.published_profiles(slug text PRIMARY KEY,owner_id text NOT NULL UNIQUE REFERENCES coaching_network.profiles(owner_id),data jsonb NOT NULL,published_revision integer NOT NULL,published_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS coaching_network.photos(id text PRIMARY KEY,owner_id text NOT NULL REFERENCES users(id),bytes bytea NOT NULL,created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS coaching_network.review_events(id bigserial PRIMARY KEY,actor_id text NOT NULL,owner_id text NOT NULL,revision integer NOT NULL,action text NOT NULL,note text NOT NULL DEFAULT '',occurred_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS coaching_network.recovery(token_hash text PRIMARY KEY,user_id text NOT NULL REFERENCES users(id),expires_at bigint NOT NULL,used boolean NOT NULL DEFAULT false);
CREATE TABLE IF NOT EXISTS coaching_network.feedback(id bigserial PRIMARY KEY,owner_id text NOT NULL REFERENCES users(id),category text NOT NULL,message text NOT NULL,created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS coaching_network.auth_limits(bucket text PRIMARY KEY,attempts integer NOT NULL,expires_at bigint NOT NULL);
REVOKE ALL ON SCHEMA coaching_network FROM PUBLIC;
REVOKE ALL ON ALL TABLES IN SCHEMA coaching_network FROM PUBLIC;
COMMIT;
