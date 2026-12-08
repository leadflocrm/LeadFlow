-- ==============================================================================
-- PHASE 11: Field sales — push notifications, calling, lead portals
-- Run after phase10. Idempotent.
-- ==============================================================================

-- 1. Team phone numbers (needed for click-to-call: your phone rings first) ----------
ALTER TABLE users ADD COLUMN IF NOT EXISTS phone TEXT;

-- 2. Web push subscriptions (one per device/browser) ---------------------------------
CREATE TABLE IF NOT EXISTS push_subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  endpoint TEXT NOT NULL UNIQUE,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  user_agent TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  last_used_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_push_user ON push_subscriptions (user_id);
ALTER TABLE push_subscriptions ENABLE ROW LEVEL SECURITY;

-- 3. Calls ------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS calls (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  lead_id UUID REFERENCES leads(id) ON DELETE CASCADE,
  user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  provider TEXT NOT NULL DEFAULT 'manual',      -- manual | exotel
  provider_call_id TEXT,
  direction TEXT NOT NULL DEFAULT 'outbound',
  status TEXT NOT NULL DEFAULT 'initiated',     -- initiated | ringing | completed | no_answer | busy | failed
  outcome TEXT,                                 -- connected | no_answer | busy | wrong_number | call_back | not_interested | interested
  duration_seconds INT,
  recording_url TEXT,
  notes TEXT,
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ended_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_calls_lead ON calls (lead_id, started_at DESC);
CREATE INDEX IF NOT EXISTS idx_calls_user ON calls (user_id, started_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS uniq_calls_provider ON calls (provider, provider_call_id) WHERE provider_call_id IS NOT NULL;
ALTER TABLE calls ENABLE ROW LEVEL SECURITY;

-- Telephony provider (Exotel) per company
ALTER TABLE settings ADD COLUMN IF NOT EXISTS exotel_enabled BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE settings ADD COLUMN IF NOT EXISTS exotel_sid TEXT;
ALTER TABLE settings ADD COLUMN IF NOT EXISTS exotel_api_key TEXT;
ALTER TABLE settings ADD COLUMN IF NOT EXISTS exotel_api_token TEXT;      -- encrypted by the app
ALTER TABLE settings ADD COLUMN IF NOT EXISTS exotel_subdomain TEXT DEFAULT 'api.exotel.com';
ALTER TABLE settings ADD COLUMN IF NOT EXISTS exotel_caller_id TEXT;      -- your ExoPhone
ALTER TABLE settings ADD COLUMN IF NOT EXISTS call_recording BOOLEAN NOT NULL DEFAULT true;

-- 4. Lead portals -----------------------------------------------------------------
ALTER TABLE settings ADD COLUMN IF NOT EXISTS indiamart_key TEXT;           -- encrypted by the app
ALTER TABLE settings ADD COLUMN IF NOT EXISTS indiamart_synced_until TIMESTAMPTZ;
ALTER TABLE settings ADD COLUMN IF NOT EXISTS indiamart_error TEXT;
ALTER TABLE settings ADD COLUMN IF NOT EXISTS indiamart_last_run TIMESTAMPTZ;

-- Atomic claim: IndiaMART allows one pull every 5 minutes per key; we use 10.
CREATE OR REPLACE FUNCTION claim_indiamart_syncs(batch INT DEFAULT 20)
RETURNS TABLE (account_id UUID) LANGUAGE sql AS $$
  WITH due AS (
    SELECT s.account_id FROM settings s
    WHERE s.indiamart_key IS NOT NULL
      AND (s.indiamart_last_run IS NULL OR s.indiamart_last_run < now() - interval '10 minutes')
    LIMIT batch
    FOR UPDATE SKIP LOCKED
  )
  UPDATE settings s SET indiamart_last_run = now()
  FROM due WHERE s.account_id = due.account_id
  RETURNING s.account_id;
$$;
