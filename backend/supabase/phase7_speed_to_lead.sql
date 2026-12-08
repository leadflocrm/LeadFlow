-- ==============================================================================
-- PHASE 7: Speed-to-lead — capture, dedupe, response SLA, tasks, notifications
-- Run after phase6. Idempotent.
-- ==============================================================================

-- 1. LEADS: email optional (phone-only leads from WhatsApp/Meta/forms) -----------
ALTER TABLE leads ALTER COLUMN email DROP NOT NULL;
UPDATE leads SET email = NULL WHERE email = '';
DROP INDEX IF EXISTS idx_leads_account_email;
CREATE UNIQUE INDEX IF NOT EXISTS idx_leads_account_email
  ON leads (account_id, lower(email)) WHERE email IS NOT NULL;

ALTER TABLE leads ADD COLUMN IF NOT EXISTS phone_normalized TEXT;
CREATE INDEX IF NOT EXISTS idx_leads_account_phone ON leads (account_id, phone_normalized);

-- Attribution (used by capture now, analytics in phase 2)
ALTER TABLE leads ADD COLUMN IF NOT EXISTS utm JSONB DEFAULT '{}'::jsonb;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS landing_page TEXT;

-- Response SLA
ALTER TABLE leads ADD COLUMN IF NOT EXISTS sla_due_at TIMESTAMPTZ;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS first_response_at TIMESTAMPTZ;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS sla_stage SMALLINT NOT NULL DEFAULT 0; -- 0 none, 1 assignee alerted, 2 escalated
CREATE INDEX IF NOT EXISTS idx_leads_sla_open ON leads (sla_due_at)
  WHERE first_response_at IS NULL AND sla_stage < 2;

-- 2. SETTINGS -----------------------------------------------------------------------
ALTER TABLE settings ADD COLUMN IF NOT EXISTS sla_minutes INT NOT NULL DEFAULT 15;
ALTER TABLE settings ADD COLUMN IF NOT EXISTS sla_escalate_minutes INT NOT NULL DEFAULT 30;
ALTER TABLE settings ADD COLUMN IF NOT EXISTS sla_enabled BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE settings ADD COLUMN IF NOT EXISTS capture_key TEXT;
ALTER TABLE settings ADD COLUMN IF NOT EXISTS google_webhook_key TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS uniq_settings_capture_key ON settings (capture_key) WHERE capture_key IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uniq_settings_google_key ON settings (google_webhook_key) WHERE google_webhook_key IS NOT NULL;

-- 3. Normalised phone + SLA deadline on every insert, whatever the source ---------
CREATE OR REPLACE FUNCTION leads_before_insert() RETURNS TRIGGER AS $$
DECLARE s RECORD;
BEGIN
  IF NEW.email = '' THEN NEW.email := NULL; END IF;
  NEW.phone_normalized := NULLIF(right(regexp_replace(coalesce(NEW.phone, ''), '\D', '', 'g'), 10), '');
  IF NEW.sla_due_at IS NULL THEN
    SELECT sla_enabled, sla_minutes INTO s FROM settings WHERE account_id = NEW.account_id;
    IF coalesce(s.sla_enabled, true) THEN
      NEW.sla_due_at := coalesce(NEW.created_at, now()) + make_interval(mins => coalesce(s.sla_minutes, 15));
    END IF;
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_leads_before_insert ON leads;
CREATE TRIGGER trg_leads_before_insert BEFORE INSERT ON leads
FOR EACH ROW EXECUTE FUNCTION leads_before_insert();

CREATE OR REPLACE FUNCTION leads_before_update() RETURNS TRIGGER AS $$
BEGIN
  IF NEW.email = '' THEN NEW.email := NULL; END IF;
  IF NEW.phone IS DISTINCT FROM OLD.phone THEN
    NEW.phone_normalized := NULLIF(right(regexp_replace(coalesce(NEW.phone, ''), '\D', '', 'g'), 10), '');
  END IF;
  -- Moving a lead out of "New" counts as the first response.
  IF NEW.first_response_at IS NULL AND OLD.status IS DISTINCT FROM NEW.status AND coalesce(OLD.status, 'New') = 'New' THEN
    NEW.first_response_at := now();
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_leads_before_update ON leads;
CREATE TRIGGER trg_leads_before_update BEFORE UPDATE ON leads
FOR EACH ROW EXECUTE FUNCTION leads_before_update();

UPDATE leads SET phone_normalized = NULLIF(right(regexp_replace(coalesce(phone, ''), '\D', '', 'g'), 10), '')
WHERE phone_normalized IS NULL AND phone IS NOT NULL;
-- Existing leads count as handled so nobody gets a flood of alerts on rollout.
UPDATE leads SET first_response_at = coalesce(first_response_at, created_at) WHERE sla_due_at IS NULL;

-- Any outbound message marks the lead as responded to.
CREATE OR REPLACE FUNCTION conversations_mark_response() RETURNS TRIGGER AS $$
BEGIN
  IF NEW.direction = 'outbound' AND coalesce(NEW.status, 'sent') <> 'failed' THEN
    UPDATE leads SET first_response_at = coalesce(first_response_at, now()), last_contacted_at = now()
    WHERE id = NEW.lead_id;
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_conversations_response ON conversations;
CREATE TRIGGER trg_conversations_response AFTER INSERT ON conversations
FOR EACH ROW EXECUTE FUNCTION conversations_mark_response();

-- 4. NOTIFICATIONS ------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type TEXT NOT NULL,            -- sla_breach | sla_escalation | task_due | lead_assigned | new_lead
  title TEXT NOT NULL,
  body TEXT,
  lead_id UUID REFERENCES leads(id) ON DELETE CASCADE,
  task_id UUID,
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications (user_id, created_at DESC);
ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Own notifications" ON notifications;
CREATE POLICY "Own notifications" ON notifications FOR SELECT USING (user_id = auth.uid());

-- 5. TASKS (follow-ups) -------------------------------------------------------------
CREATE TABLE IF NOT EXISTS tasks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  lead_id UUID REFERENCES leads(id) ON DELETE CASCADE,
  assigned_to UUID REFERENCES users(id) ON DELETE SET NULL,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  type TEXT NOT NULL DEFAULT 'follow_up' CHECK (type IN ('call','whatsapp','email','meeting','follow_up')),
  title TEXT NOT NULL,
  notes TEXT,
  due_at TIMESTAMPTZ NOT NULL,
  done_at TIMESTAMPTZ,
  reminded_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_tasks_assignee_open ON tasks (assigned_to, due_at) WHERE done_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_tasks_lead ON tasks (lead_id);
ALTER TABLE tasks ENABLE ROW LEVEL SECURITY;

-- 6. Atomic claim functions: safe with several server instances (SKIP LOCKED) -----
-- Stage 1: deadline passed -> alert assignee (or manager if unassigned).
-- Stage 2: deadline + escalate minutes passed -> alert manager.
CREATE OR REPLACE FUNCTION claim_sla_breaches(batch INT DEFAULT 100)
RETURNS TABLE (lead_id UUID, account_id UUID, name TEXT, assigned_to UUID, new_stage SMALLINT, due_at TIMESTAMPTZ)
LANGUAGE sql AS $$
  WITH due AS (
    SELECT l.id,
      CASE WHEN l.sla_stage = 0 THEN 1::smallint ELSE 2::smallint END AS next_stage
    FROM leads l JOIN settings s ON s.account_id = l.account_id
    WHERE l.first_response_at IS NULL AND l.sla_due_at IS NOT NULL AND s.sla_enabled
      AND (
        (l.sla_stage = 0 AND l.sla_due_at <= now()) OR
        (l.sla_stage = 1 AND l.sla_due_at + make_interval(mins => s.sla_escalate_minutes) <= now())
      )
    ORDER BY l.sla_due_at
    LIMIT batch
    FOR UPDATE OF l SKIP LOCKED
  )
  UPDATE leads l SET sla_stage = due.next_stage
  FROM due WHERE l.id = due.id
  RETURNING l.id, l.account_id, l.name, l.assigned_to, l.sla_stage, l.sla_due_at;
$$;

CREATE OR REPLACE FUNCTION claim_due_tasks(batch INT DEFAULT 100)
RETURNS TABLE (task_id UUID, account_id UUID, lead_id UUID, assigned_to UUID, title TEXT, due_at TIMESTAMPTZ)
LANGUAGE sql AS $$
  WITH due AS (
    SELECT t.id FROM tasks t
    WHERE t.done_at IS NULL AND t.reminded_at IS NULL AND t.due_at <= now() + interval '5 minutes'
    ORDER BY t.due_at LIMIT batch
    FOR UPDATE SKIP LOCKED
  )
  UPDATE tasks t SET reminded_at = now() FROM due WHERE t.id = due.id
  RETURNING t.id, t.account_id, t.lead_id, t.assigned_to, t.title, t.due_at;
$$;

-- 7. Realtime: live bell + live inbox ---------------------------------------------
DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE notifications;
EXCEPTION WHEN duplicate_object THEN NULL; WHEN undefined_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE chat_messages;
EXCEPTION WHEN duplicate_object THEN NULL; WHEN undefined_object THEN NULL; END $$;
