-- ==============================================================================
-- PHASE 9: Nurture sequences, email tracking, opt-outs
-- Run after phase8. Idempotent.
-- ==============================================================================

-- 1. Opt-outs + reply tracking on leads ----------------------------------------------
ALTER TABLE leads ADD COLUMN IF NOT EXISTS email_opt_out BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS whatsapp_opt_out BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS last_inbound_at TIMESTAMPTZ;

CREATE OR REPLACE FUNCTION conversations_mark_inbound() RETURNS TRIGGER AS $$
BEGIN
  IF NEW.direction = 'inbound' THEN
    UPDATE leads SET last_inbound_at = greatest(coalesce(last_inbound_at, NEW.sent_at), NEW.sent_at) WHERE id = NEW.lead_id;
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS trg_conversations_inbound ON conversations;
CREATE TRIGGER trg_conversations_inbound AFTER INSERT ON conversations
FOR EACH ROW EXECUTE FUNCTION conversations_mark_inbound();

ALTER TABLE conversations ADD COLUMN IF NOT EXISTS subject TEXT;
ALTER TABLE conversations ADD COLUMN IF NOT EXISTS opened_at TIMESTAMPTZ;
ALTER TABLE conversations ADD COLUMN IF NOT EXISTS clicked_at TIMESTAMPTZ;
ALTER TABLE conversations ADD COLUMN IF NOT EXISTS enrollment_id UUID;

-- 2. Sequences ------------------------------------------------------------------------
-- steps: [{ "id": "s1", "delayMinutes": 0, "channel": "whatsapp|email|task",
--           "templateName": "...", "language": "en", "text": "...",      -- whatsapp
--           "subject": "...", "body": "...",                              -- email
--           "title": "..." }]                                             -- task
CREATE TABLE IF NOT EXISTS sequences (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT false,
  trigger TEXT NOT NULL DEFAULT 'manual' CHECK (trigger IN ('manual','lead_created')),
  trigger_sources TEXT[] NOT NULL DEFAULT '{}',   -- empty = every source
  stop_on_reply BOOLEAN NOT NULL DEFAULT true,
  quiet_start SMALLINT NOT NULL DEFAULT 21 CHECK (quiet_start BETWEEN 0 AND 23),
  quiet_end SMALLINT NOT NULL DEFAULT 9 CHECK (quiet_end BETWEEN 0 AND 23),
  skip_weekends BOOLEAN NOT NULL DEFAULT false,
  steps JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_sequences_account ON sequences (account_id);
ALTER TABLE sequences ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS sequence_enrollments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  sequence_id UUID NOT NULL REFERENCES sequences(id) ON DELETE CASCADE,
  lead_id UUID NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','completed','stopped')),
  current_step INT NOT NULL DEFAULT 0,
  next_run_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  attempts INT NOT NULL DEFAULT 0,
  stop_reason TEXT,               -- replied | won | lost | opted_out | manual | sequence_deleted
  last_error TEXT,
  steps_sent INT NOT NULL DEFAULT 0,
  enrolled_by UUID REFERENCES users(id) ON DELETE SET NULL,
  enrolled_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  finished_at TIMESTAMPTZ
);
CREATE UNIQUE INDEX IF NOT EXISTS uniq_active_enrollment ON sequence_enrollments (sequence_id, lead_id) WHERE status = 'active';
CREATE INDEX IF NOT EXISTS idx_enrollments_due ON sequence_enrollments (next_run_at) WHERE status = 'active';
CREATE INDEX IF NOT EXISTS idx_enrollments_lead ON sequence_enrollments (lead_id);
ALTER TABLE sequence_enrollments ENABLE ROW LEVEL SECURITY;

-- Claim due steps; push next_run_at out so a crashed worker's claim retries later.
CREATE OR REPLACE FUNCTION claim_due_enrollments(batch INT DEFAULT 100)
RETURNS SETOF sequence_enrollments LANGUAGE sql AS $$
  WITH due AS (
    SELECT id FROM sequence_enrollments
    WHERE status = 'active' AND next_run_at <= now()
    ORDER BY next_run_at LIMIT batch
    FOR UPDATE SKIP LOCKED
  )
  UPDATE sequence_enrollments e SET next_run_at = now() + interval '10 minutes'
  FROM due WHERE e.id = due.id
  RETURNING e.*;
$$;

-- 3. Email engagement events --------------------------------------------------------
CREATE TABLE IF NOT EXISTS email_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  lead_id UUID REFERENCES leads(id) ON DELETE CASCADE,
  conversation_id UUID,
  type TEXT NOT NULL CHECK (type IN ('open','click','unsubscribe')),
  url TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_email_events_conv ON email_events (conversation_id);
ALTER TABLE email_events ENABLE ROW LEVEL SECURITY;

-- 4. Automated sequence messages must NOT stop the response-time clock (a human must respond).
CREATE OR REPLACE FUNCTION conversations_mark_response() RETURNS TRIGGER AS $$
BEGIN
  IF NEW.direction = 'outbound' AND NEW.enrollment_id IS NULL AND coalesce(NEW.status, 'sent') <> 'failed' THEN
    UPDATE leads SET first_response_at = coalesce(first_response_at, now()), last_contacted_at = now()
    WHERE id = NEW.lead_id;
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
