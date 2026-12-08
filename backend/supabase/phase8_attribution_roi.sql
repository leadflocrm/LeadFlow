-- ==============================================================================
-- PHASE 8: Attribution, ad spend, Meta Conversions API for CRM, ROI reporting
-- Run after phase7. Idempotent.
-- ==============================================================================

-- 1. Attribution on every lead ------------------------------------------------------
ALTER TABLE leads ADD COLUMN IF NOT EXISTS ad_platform TEXT;        -- meta | google | other
ALTER TABLE leads ADD COLUMN IF NOT EXISTS ad_campaign_id TEXT;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS ad_campaign_name TEXT;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS adset_id TEXT;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS adset_name TEXT;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS ad_id TEXT;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS ad_name TEXT;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS won_at TIMESTAMPTZ;
CREATE INDEX IF NOT EXISTS idx_leads_account_created ON leads (account_id, created_at);
CREATE INDEX IF NOT EXISTS idx_leads_campaign ON leads (account_id, ad_campaign_id);

-- Backfill from what earlier phases stored.
UPDATE leads SET ad_platform = 'meta', ad_id = coalesce(ad_id, campaign_id)
  WHERE meta_lead_id IS NOT NULL AND ad_platform IS NULL;
UPDATE leads SET ad_campaign_name = utm->>'utm_campaign'
  WHERE ad_campaign_name IS NULL AND utm ? 'utm_campaign';

-- 2. Funnel definition per company (which statuses mean qualified / won / lost) ----
ALTER TABLE settings ADD COLUMN IF NOT EXISTS qualified_statuses TEXT[] NOT NULL DEFAULT ARRAY['In Progress'];
ALTER TABLE settings ADD COLUMN IF NOT EXISTS won_statuses TEXT[] NOT NULL DEFAULT ARRAY['Closed','Won'];
ALTER TABLE settings ADD COLUMN IF NOT EXISTS lost_statuses TEXT[] NOT NULL DEFAULT ARRAY['Lost'];

-- Stamp won_at the first time a lead enters a won status.
CREATE OR REPLACE FUNCTION leads_stamp_won() RETURNS TRIGGER AS $$
DECLARE won TEXT[];
BEGIN
  IF NEW.status IS DISTINCT FROM OLD.status AND NEW.won_at IS NULL THEN
    SELECT won_statuses INTO won FROM settings WHERE account_id = NEW.account_id;
    IF NEW.status = ANY (coalesce(won, ARRAY['Closed','Won'])) THEN NEW.won_at := now(); END IF;
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS trg_leads_stamp_won ON leads;
CREATE TRIGGER trg_leads_stamp_won BEFORE UPDATE ON leads
FOR EACH ROW EXECUTE FUNCTION leads_stamp_won();

-- 3. Ad spend (synced from Meta, or entered manually for other channels) ------------
CREATE TABLE IF NOT EXISTS ad_spend_daily (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  platform TEXT NOT NULL,                -- meta | google | other
  campaign_key TEXT NOT NULL,            -- platform campaign id, or campaign name for manual rows
  campaign_name TEXT,
  date DATE NOT NULL,
  spend NUMERIC(14,2) NOT NULL DEFAULT 0,
  impressions BIGINT DEFAULT 0,
  clicks BIGINT DEFAULT 0,
  currency TEXT,
  source TEXT NOT NULL DEFAULT 'sync',   -- sync | manual
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE (account_id, platform, campaign_key, date)
);
CREATE INDEX IF NOT EXISTS idx_spend_account_date ON ad_spend_daily (account_id, date);
ALTER TABLE ad_spend_daily ENABLE ROW LEVEL SECURITY;

ALTER TABLE settings ADD COLUMN IF NOT EXISTS meta_ad_account_id TEXT;   -- act_123...
ALTER TABLE settings ADD COLUMN IF NOT EXISTS meta_ad_currency TEXT;
ALTER TABLE settings ADD COLUMN IF NOT EXISTS meta_spend_synced_at TIMESTAMPTZ;
ALTER TABLE settings ADD COLUMN IF NOT EXISTS meta_spend_error TEXT;

-- 4. Meta Conversions API for CRM ---------------------------------------------------
ALTER TABLE settings ADD COLUMN IF NOT EXISTS capi_enabled BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE settings ADD COLUMN IF NOT EXISTS capi_dataset_id TEXT;
ALTER TABLE settings ADD COLUMN IF NOT EXISTS capi_access_token TEXT;

CREATE TABLE IF NOT EXISTS capi_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  lead_id UUID NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  event_name TEXT NOT NULL,              -- the CRM stage the lead moved into
  event_time TIMESTAMPTZ NOT NULL DEFAULT now(),
  value NUMERIC(14,2),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','sent','failed')),
  attempts INT NOT NULL DEFAULT 0,
  last_error TEXT,
  next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  sent_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_capi_pending ON capi_events (next_attempt_at) WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS idx_capi_account ON capi_events (account_id, created_at DESC);
ALTER TABLE capi_events ENABLE ROW LEVEL SECURITY;

-- Queue an event whenever a Meta lead changes stage (only Meta leads: we never send
-- other customers' data to Meta).
CREATE OR REPLACE FUNCTION leads_queue_capi() RETURNS TRIGGER AS $$
BEGIN
  IF NEW.meta_lead_id IS NOT NULL AND NEW.status IS DISTINCT FROM OLD.status AND NEW.status IS NOT NULL
     AND EXISTS (SELECT 1 FROM settings s WHERE s.account_id = NEW.account_id AND s.capi_enabled) THEN
    INSERT INTO capi_events (account_id, lead_id, event_name, value)
    VALUES (NEW.account_id, NEW.id, NEW.status, NULLIF(NEW.deal_value, 0));
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS trg_leads_queue_capi ON leads;
CREATE TRIGGER trg_leads_queue_capi AFTER UPDATE ON leads
FOR EACH ROW EXECUTE FUNCTION leads_queue_capi();

-- Atomic claim for the sender (safe with several server instances).
CREATE OR REPLACE FUNCTION claim_capi_events(batch INT DEFAULT 500)
RETURNS SETOF capi_events LANGUAGE sql AS $$
  WITH due AS (
    SELECT id FROM capi_events
    WHERE status = 'pending' AND next_attempt_at <= now()
    ORDER BY created_at LIMIT batch
    FOR UPDATE SKIP LOCKED
  )
  UPDATE capi_events e SET next_attempt_at = now() + interval '10 minutes', attempts = e.attempts + 1
  FROM due WHERE e.id = due.id
  RETURNING e.*;
$$;

-- Accounts whose Meta spend is due for a refresh (hourly).
CREATE OR REPLACE FUNCTION claim_spend_syncs(batch INT DEFAULT 20)
RETURNS TABLE (account_id UUID) LANGUAGE sql AS $$
  WITH due AS (
    SELECT s.account_id FROM settings s
    WHERE s.meta_ad_account_id IS NOT NULL AND s.meta_access_token IS NOT NULL
      AND (s.meta_spend_synced_at IS NULL OR s.meta_spend_synced_at < now() - interval '1 hour')
    LIMIT batch
    FOR UPDATE SKIP LOCKED
  )
  UPDATE settings s SET meta_spend_synced_at = now()
  FROM due WHERE s.account_id = due.account_id
  RETURNING s.account_id;
$$;
