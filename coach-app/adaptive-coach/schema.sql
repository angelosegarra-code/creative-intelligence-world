-- Separate additive migration. Never installed at application startup.
CREATE TABLE IF NOT EXISTS ci_reports.adaptive_turns (
 id UUID PRIMARY KEY, owner_id TEXT NOT NULL REFERENCES public.users(id),
 goal_id TEXT NOT NULL REFERENCES public.journey_goals(id), request_id UUID NOT NULL,
 context_hash TEXT NOT NULL, context JSONB NOT NULL, prompt_version TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'queued' CHECK(status IN ('queued','generating','ready','needs-attention')),
 attempts INTEGER NOT NULL DEFAULT 0, available_at BIGINT NOT NULL,
 lease_id UUID, lease_until BIGINT, result JSONB, model TEXT, error_code TEXT,
 created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(owner_id,request_id),
 CHECK(status<>'ready' OR result IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS ci_adaptive_pending ON ci_reports.adaptive_turns(status,available_at);
CREATE INDEX IF NOT EXISTS ci_adaptive_owner ON ci_reports.adaptive_turns(owner_id,goal_id,created_at);
