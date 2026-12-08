-- ==============================================================================
-- PHASE 5: Licensing, single-manager rule, WhatsApp Cloud API, Meta Lead Forms
-- Run in the Supabase SQL editor AFTER the earlier migrations. Idempotent.
-- Roles stay 'admin' (shown as "Manager") and 'agent' (shown as "Employee").
-- ==============================================================================

-- 1. LICENSES: issued by the platform owner, one per company ---------------------
CREATE TABLE IF NOT EXISTS licenses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  license_key TEXT NOT NULL UNIQUE,
  plan account_plan NOT NULL DEFAULT 'free',
  max_employees INT NOT NULL DEFAULT 5,       -- seats for role 'agent' (manager is always 1)
  max_leads INT,                              -- NULL = unlimited
  issued_to TEXT,                             -- company / contact the key was sold to
  notes TEXT,
  status TEXT NOT NULL DEFAULT 'unused'
    CHECK (status IN ('unused', 'active', 'suspended', 'revoked')),
  expires_at TIMESTAMPTZ,                     -- NULL = never expires
  account_id UUID UNIQUE REFERENCES accounts(id) ON DELETE SET NULL,
  activated_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE licenses ENABLE ROW LEVEL SECURITY;  -- no policies: service role only

DROP TRIGGER IF EXISTS set_timestamp_licenses ON licenses;
CREATE TRIGGER set_timestamp_licenses BEFORE UPDATE ON licenses
FOR EACH ROW EXECUTE PROCEDURE trigger_set_timestamp();

-- Columns the signup route already writes but older schemas may lack
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS business_type TEXT;
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS website TEXT;
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS phone TEXT;
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS team_size TEXT;

-- 2. ONE MANAGER PER LICENSE ------------------------------------------------------
-- If this fails, an account has >1 admin: demote extras to 'agent' first.
CREATE UNIQUE INDEX IF NOT EXISTS uniq_one_admin_per_account
  ON users (account_id) WHERE role = 'admin';

-- A person belongs to exactly one company (users.email is already UNIQUE).

-- 3. WHATSAPP CLOUD API -----------------------------------------------------------
ALTER TABLE settings ADD COLUMN IF NOT EXISTS whatsapp_phone_number_id TEXT;
ALTER TABLE settings ADD COLUMN IF NOT EXISTS whatsapp_waba_id TEXT;
ALTER TABLE settings ADD COLUMN IF NOT EXISTS whatsapp_verify_token TEXT;
-- whatsapp_api_key now holds the permanent System User access token.

CREATE UNIQUE INDEX IF NOT EXISTS uniq_wa_phone_number_id
  ON settings (whatsapp_phone_number_id) WHERE whatsapp_phone_number_id IS NOT NULL;

ALTER TABLE conversations ADD COLUMN IF NOT EXISTS wa_message_id TEXT;
ALTER TABLE conversations ADD COLUMN IF NOT EXISTS error TEXT;
CREATE INDEX IF NOT EXISTS idx_conversations_wa_msg ON conversations (wa_message_id)
  WHERE wa_message_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS whatsapp_templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  language TEXT NOT NULL DEFAULT 'en',
  status TEXT,
  category TEXT,
  body TEXT,
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE (account_id, name, language)
);
ALTER TABLE whatsapp_templates ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Tenant read templates" ON whatsapp_templates;
CREATE POLICY "Tenant read templates" ON whatsapp_templates
  FOR SELECT USING (account_id = get_auth_account_id());

-- 4. META LEAD FORMS (forms live on a Facebook PAGE, not an ad account) -----------
ALTER TABLE settings ADD COLUMN IF NOT EXISTS meta_page_id TEXT;
ALTER TABLE settings ADD COLUMN IF NOT EXISTS meta_page_name TEXT;
ALTER TABLE settings ADD COLUMN IF NOT EXISTS meta_page_access_token TEXT;
ALTER TABLE meta_forms ADD COLUMN IF NOT EXISTS page_id TEXT;
ALTER TABLE meta_forms ADD COLUMN IF NOT EXISTS field_map JSONB DEFAULT '{}'::jsonb;
