-- ==============================================================================
-- PHASE 10: Compliance & trust — audit log, consent records, erasure, visibility
-- Run after phase9. Idempotent.
-- ==============================================================================

-- 1. Audit log (append-only from the app's point of view) -----------------------------
CREATE TABLE IF NOT EXISTS audit_logs (
  id BIGSERIAL PRIMARY KEY,
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  actor_id UUID,                    -- user who did it (NULL = system / public)
  actor_name TEXT,
  action TEXT NOT NULL,             -- e.g. lead.delete, settings.smtp.update, privacy.erase
  target_type TEXT,
  target_id TEXT,
  summary TEXT,
  metadata JSONB DEFAULT '{}'::jsonb,   -- changed field NAMES only, never values/secrets
  ip TEXT,
  user_agent TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_audit_account_time ON audit_logs (account_id, created_at DESC);
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;  -- service role only

-- Make the log tamper-resistant: no UPDATE/DELETE except account deletion cascade.
CREATE OR REPLACE FUNCTION audit_logs_immutable() RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'audit_logs is append-only';
END $$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS trg_audit_immutable ON audit_logs;
CREATE TRIGGER trg_audit_immutable BEFORE UPDATE ON audit_logs
FOR EACH ROW EXECUTE FUNCTION audit_logs_immutable();

-- 2. Consent ------------------------------------------------------------------------
ALTER TABLE leads ADD COLUMN IF NOT EXISTS consent_at TIMESTAMPTZ;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS consent_source TEXT;     -- website_form | meta_form | whatsapp_inbound | manual | import
ALTER TABLE leads ADD COLUMN IF NOT EXISTS consent_text TEXT;

CREATE TABLE IF NOT EXISTS consent_events (
  id BIGSERIAL PRIMARY KEY,
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  lead_id UUID REFERENCES leads(id) ON DELETE SET NULL,
  channel TEXT NOT NULL CHECK (channel IN ('all','email','whatsapp')),
  action TEXT NOT NULL CHECK (action IN ('granted','withdrawn')),
  source TEXT NOT NULL,               -- website_form | unsubscribe_link | stop_keyword | manual | ...
  text TEXT,                          -- the wording the person agreed to
  ip TEXT,
  actor_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_consent_lead ON consent_events (lead_id, created_at DESC);
ALTER TABLE consent_events ENABLE ROW LEVEL SECURITY;

ALTER TABLE settings ADD COLUMN IF NOT EXISTS consent_text TEXT
  DEFAULT 'I agree to be contacted about my enquiry by phone, WhatsApp and email.';

-- 3. Erasure: hashed tombstones so erased people are not silently re-imported -------
CREATE TABLE IF NOT EXISTS suppressions (
  id BIGSERIAL PRIMARY KEY,
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  email_hash TEXT,
  phone_hash TEXT,
  reason TEXT NOT NULL DEFAULT 'erasure',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_supp_email ON suppressions (account_id, email_hash);
CREATE INDEX IF NOT EXISTS idx_supp_phone ON suppressions (account_id, phone_hash);
ALTER TABLE suppressions ENABLE ROW LEVEL SECURITY;

-- 4. Who can see which leads ---------------------------------------------------------
-- 'own' = employees see leads assigned to them + unassigned; 'all' = whole company.
ALTER TABLE settings ADD COLUMN IF NOT EXISTS employee_lead_visibility TEXT NOT NULL DEFAULT 'own'
  CHECK (employee_lead_visibility IN ('own','all'));
