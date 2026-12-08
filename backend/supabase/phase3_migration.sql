-- ==============================================================================
-- PHASE 3 MIGRATION: Communication & Timeline
-- Run this in Supabase SQL Editor
-- ==============================================================================

-- 1. Conversations table (Messaging history)
CREATE TABLE IF NOT EXISTS conversations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  lead_id UUID NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  channel TEXT NOT NULL,          -- 'whatsapp' | 'email'
  direction TEXT NOT NULL,        -- 'outbound' | 'inbound'
  content TEXT NOT NULL,
  status TEXT DEFAULT 'sent',     -- 'sent' | 'delivered' | 'read' | 'failed'
  sent_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_conversations_lead ON conversations(lead_id, sent_at DESC);
CREATE INDEX IF NOT EXISTS idx_conversations_account ON conversations(account_id);

-- 2. Lead Activities table (Timeline events)
CREATE TABLE IF NOT EXISTS lead_activities (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  lead_id UUID NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  type TEXT NOT NULL,             -- 'created' | 'message_sent' | 'replied' | 'stage_changed' | 'assigned' | 'scored'
  metadata JSONB DEFAULT '{}',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_lead_activities_lead ON lead_activities(lead_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_lead_activities_account ON lead_activities(account_id);

-- 3. Enable RLS
ALTER TABLE conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE lead_activities ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename='conversations' AND policyname='Isolate conversations by account') THEN
    CREATE POLICY "Isolate conversations by account" ON conversations FOR ALL USING (account_id = get_auth_account_id());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename='lead_activities' AND policyname='Isolate lead activities by account') THEN
    CREATE POLICY "Isolate lead activities by account" ON lead_activities FOR ALL USING (account_id = get_auth_account_id());
  END IF;
END $$;

-- Verification
-- SELECT * FROM conversations LIMIT 5;
-- SELECT * FROM lead_activities LIMIT 5;
