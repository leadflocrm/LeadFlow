-- PHASE 12: Workflows are replaced by Sequences. Run after phase11, then:
--   node scripts/migrate-workflows.js --dry-run   (preview)
--   node scripts/migrate-workflows.js             (convert to PAUSED sequences)
ALTER TABLE workflows ADD COLUMN IF NOT EXISTS migrated_to UUID REFERENCES sequences(id) ON DELETE SET NULL;
-- Stop any pending legacy jobs; the worker no longer processes them.
UPDATE workflow_jobs SET status = 'completed' WHERE status IN ('pending', 'running', 'failed');
