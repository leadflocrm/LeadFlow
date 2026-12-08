-- ==============================================================================
-- PHASE 1 MIGRATION: Lead Scoring, Follow-up Tracking & Agent Performance
-- Run this in your Supabase SQL Editor (Dashboard → SQL Editor → New Query)
-- ==============================================================================

-- 1. Add scoring fields to leads table
ALTER TABLE leads
  ADD COLUMN IF NOT EXISTS score INT DEFAULT 0,
  ADD COLUMN IF NOT EXISTS priority TEXT DEFAULT 'low',
  ADD COLUMN IF NOT EXISTS last_contacted_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS next_follow_up_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS follow_up_status TEXT DEFAULT 'pending';

-- 2. Add index for fast overdue follow-up queries
CREATE INDEX IF NOT EXISTS idx_leads_follow_up ON leads(account_id, next_follow_up_at, follow_up_status);
CREATE INDEX IF NOT EXISTS idx_leads_priority ON leads(account_id, priority, score DESC);

-- 3. Create Agent Performance table
CREATE TABLE IF NOT EXISTS agent_performance (
  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  total_leads INT DEFAULT 0,
  contacted INT DEFAULT 0,
  closed INT DEFAULT 0,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_agent_perf_account ON agent_performance(account_id);

-- 4. Enable RLS on agent_performance
ALTER TABLE agent_performance ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'agent_performance' AND policyname = 'Agents view own account performance'
  ) THEN
    CREATE POLICY "Agents view own account performance" ON agent_performance
      FOR SELECT USING (account_id = get_auth_account_id());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'agent_performance' AND policyname = 'Admins manage account performance'
  ) THEN
    CREATE POLICY "Admins manage account performance" ON agent_performance
      FOR ALL USING (account_id = get_auth_account_id());
  END IF;
END $$;

-- 5. Backfill score on existing leads (optional, runs scoring on existing data)
-- +30 for Meta Ads, +20 if phone present
UPDATE leads SET
  score = (
    CASE WHEN source = 'Meta Ads' THEN 30 ELSE 0 END +
    CASE WHEN phone IS NOT NULL AND phone != '' THEN 20 ELSE 0 END
  ),
  priority = CASE
    WHEN (
      CASE WHEN source = 'Meta Ads' THEN 30 ELSE 0 END +
      CASE WHEN phone IS NOT NULL AND phone != '' THEN 20 ELSE 0 END
    ) >= 60 THEN 'high'
    WHEN (
      CASE WHEN source = 'Meta Ads' THEN 30 ELSE 0 END +
      CASE WHEN phone IS NOT NULL AND phone != '' THEN 20 ELSE 0 END
    ) >= 30 THEN 'medium'
    ELSE 'low'
  END
WHERE score = 0;

-- Verification query - run this to confirm changes
-- SELECT id, name, score, priority, follow_up_status FROM leads LIMIT 10;
