-- ==============================================================================
-- PHASE 4 MIGRATION: Reliable Lead → Worker Assignment & Performance Sync
-- Run this in your Supabase SQL Editor (Dashboard → SQL Editor → New Query)
-- ==============================================================================

-- 1. Index for fast "leads assigned to agent X" lookups (workload queries)
CREATE INDEX IF NOT EXISTS idx_leads_assigned_to ON leads(account_id, assigned_to);

-- 2. Source-of-truth recompute function.
--    Recounts an agent's stats DIRECTLY from the leads table so the cached
--    counters in agent_performance can never drift out of sync.
CREATE OR REPLACE FUNCTION recompute_agent_performance(p_account_id UUID, p_user_id UUID)
RETURNS VOID AS $$
BEGIN
  IF p_user_id IS NULL THEN RETURN; END IF;

  INSERT INTO agent_performance (user_id, account_id, total_leads, contacted, closed, updated_at)
  SELECT
    p_user_id,
    p_account_id,
    COUNT(*) FILTER (WHERE assigned_to = p_user_id),
    COUNT(*) FILTER (WHERE assigned_to = p_user_id AND status IS NOT NULL AND status <> 'New'),
    COUNT(*) FILTER (WHERE assigned_to = p_user_id AND status IN ('Closed', 'Won')),
    NOW()
  FROM leads
  WHERE account_id = p_account_id
  ON CONFLICT (user_id) DO UPDATE SET
    total_leads = EXCLUDED.total_leads,
    contacted   = EXCLUDED.contacted,
    closed      = EXCLUDED.closed,
    updated_at  = NOW();
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 3. Convenience: recompute every agent in an account in one shot
--    (useful after bulk operations or as a nightly reconciliation job).
CREATE OR REPLACE FUNCTION recompute_account_performance(p_account_id UUID)
RETURNS VOID AS $$
DECLARE
  agent RECORD;
BEGIN
  FOR agent IN
    SELECT id FROM users WHERE account_id = p_account_id AND role = 'agent'
  LOOP
    PERFORM recompute_agent_performance(p_account_id, agent.id);
  END LOOP;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 4. (Optional) One-time reconciliation for existing data — fixes any drift
--    accumulated before this migration. Replace with your account_id or run
--    the account-wide helper for every account.
-- SELECT recompute_account_performance('<your-account-id>');

-- Verification:
-- SELECT u.name, ap.total_leads, ap.contacted, ap.closed
-- FROM agent_performance ap JOIN users u ON u.id = ap.user_id
-- ORDER BY ap.total_leads DESC;
