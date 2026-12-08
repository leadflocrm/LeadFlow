-- ==============================================================================
-- PHASE 2 MIGRATION: Workflow Automation Engine
-- Run this in Supabase SQL Editor
-- ==============================================================================

-- 1. Workflows table
CREATE TABLE IF NOT EXISTS workflows (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  trigger TEXT NOT NULL DEFAULT 'lead_created',  -- 'lead_created' | 'stage_changed'
  steps JSONB NOT NULL DEFAULT '[]',
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_workflows_account ON workflows(account_id, is_active);

-- 2. Drop and Recreate trigger (PostgreSQL doesn't support IF NOT EXISTS for triggers)
DROP TRIGGER IF EXISTS set_timestamp_workflows ON workflows;
CREATE TRIGGER set_timestamp_workflows
BEFORE UPDATE ON workflows
FOR EACH ROW EXECUTE PROCEDURE trigger_set_timestamp();

-- 2. Workflow jobs queue
CREATE TABLE IF NOT EXISTS workflow_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  workflow_id UUID NOT NULL REFERENCES workflows(id) ON DELETE CASCADE,
  lead_id UUID NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  current_step INT DEFAULT 0,
  status TEXT DEFAULT 'pending',   -- 'pending' | 'running' | 'completed' | 'failed'
  run_at TIMESTAMPTZ DEFAULT NOW(),
  attempts INT DEFAULT 0,
  last_error TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_workflow_jobs_pending ON workflow_jobs(status, run_at) WHERE status IN ('pending', 'running');
CREATE INDEX IF NOT EXISTS idx_workflow_jobs_account ON workflow_jobs(account_id, lead_id);

-- 3. Enable RLS
ALTER TABLE workflows ENABLE ROW LEVEL SECURITY;
ALTER TABLE workflow_jobs ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename='workflows' AND policyname='Isolate workflows by account') THEN
    CREATE POLICY "Isolate workflows by account" ON workflows FOR ALL USING (account_id = get_auth_account_id());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename='workflow_jobs' AND policyname='Isolate workflow jobs by account') THEN
    CREATE POLICY "Isolate workflow jobs by account" ON workflow_jobs FOR ALL USING (account_id = get_auth_account_id());
  END IF;
END $$;

-- Verification
-- SELECT * FROM workflows;
-- SELECT * FROM workflow_jobs ORDER BY created_at DESC LIMIT 10;
