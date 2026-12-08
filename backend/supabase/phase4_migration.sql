-- ==============================================================================
-- PHASE 4 MIGRATION: Expanding Business Details on Accounts
-- ==============================================================================

-- Adding additional business context fields to the accounts table
ALTER TABLE accounts
ADD COLUMN IF NOT EXISTS business_type TEXT,
ADD COLUMN IF NOT EXISTS website TEXT,
ADD COLUMN IF NOT EXISTS phone TEXT,
ADD COLUMN IF NOT EXISTS team_size TEXT;
