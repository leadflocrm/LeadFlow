-- Run after phase 14 with automated campaigns stopped. Existing duplicate
-- active rows must be reviewed before this index can be created.
CREATE UNIQUE INDEX IF NOT EXISTS campaign_single_active_channel
  ON campaign_sends (account_id, campaign_id, channel)
  WHERE channel IN ('email', 'whatsapp_api') AND status IN ('queued', 'running');
