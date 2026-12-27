-- Additive schema only. Run explicitly after a verified backup; never on server boot.
CREATE SCHEMA IF NOT EXISTS ci_reports;
CREATE TABLE IF NOT EXISTS ci_reports.entitlements (
 owner_id TEXT PRIMARY KEY REFERENCES public.users(id),
 source TEXT NOT NULL CHECK (source IN ('stripe','existing-lifetime','pilot')),
 receipt_id TEXT UNIQUE,
 created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS ci_reports.reports (
 id UUID PRIMARY KEY,
 owner_id TEXT NOT NULL REFERENCES public.users(id),
 request_id UUID NOT NULL,
 input_hash TEXT NOT NULL,
 answers JSONB NOT NULL,
 status TEXT NOT NULL DEFAULT 'queued' CHECK(status IN ('queued','generating','ready','needs-attention')),
 attempts INTEGER NOT NULL DEFAULT 0,
 available_at BIGINT NOT NULL,
 lease_id UUID,
 lease_until BIGINT,
 result JSONB,
 model TEXT,
 prompt_version TEXT NOT NULL,
 error_code TEXT,
 mail_status TEXT NOT NULL DEFAULT 'waiting' CHECK(mail_status IN ('waiting','queued','sending','sent','needs-attention')),
 mail_attempts INTEGER NOT NULL DEFAULT 0,
 mail_available_at BIGINT NOT NULL DEFAULT 0,
 mail_lease_id UUID,
 mail_lease_until BIGINT,
 mail_error_code TEXT,
 created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(owner_id,request_id),
 CHECK(status <> 'ready' OR result IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS ci_report_work ON ci_reports.reports(status,available_at);
CREATE INDEX IF NOT EXISTS ci_report_mail ON ci_reports.reports(mail_status,mail_available_at);
CREATE INDEX IF NOT EXISTS ci_report_owner ON ci_reports.reports(owner_id,created_at);

-- Durable paid-receipt inbox, independent of checkout redirects and account creation.
CREATE TABLE IF NOT EXISTS ci_reports.paid_receipts (
 receipt_id TEXT PRIMARY KEY,
 purchaser_email TEXT NOT NULL,
 payment_link TEXT NOT NULL,
 owner_id TEXT REFERENCES public.users(id),
 created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS ci_paid_receipt_email ON ci_reports.paid_receipts(purchaser_email);
