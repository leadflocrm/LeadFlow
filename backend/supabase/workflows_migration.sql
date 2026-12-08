-- ════════════════════════════════════════════════════════════════
-- WORKFLOWS TABLE MIGRATION
-- Run this in Supabase SQL Editor
-- ════════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS workflows (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id   UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  name         TEXT NOT NULL,
  trigger      TEXT NOT NULL,        -- lead_created | lead_status_change | follow_up_overdue | etc.
  steps        JSONB NOT NULL DEFAULT '[]',
  is_active    BOOLEAN NOT NULL DEFAULT false,
  run_count    INTEGER NOT NULL DEFAULT 0,
  last_run_at  TIMESTAMPTZ,
  created_by   UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Index for fast per-account queries
CREATE INDEX IF NOT EXISTS idx_workflows_account_id ON workflows(account_id);
CREATE INDEX IF NOT EXISTS idx_workflows_trigger ON workflows(trigger);

-- Enable Row Level Security
ALTER TABLE workflows ENABLE ROW LEVEL SECURITY;

-- Policy: users can only access their own account's workflows
CREATE POLICY "workflows_account_isolation"
  ON workflows
  FOR ALL
  USING (account_id = (
    SELECT account_id FROM users WHERE id = auth.uid()
  ));
