-- ==============================================================================
-- MK STUDIO CRM - SUPABASE POSTGRESQL SCHEMA
-- Built for True Tenant Isolation & Perfect Reliability
-- ==============================================================================

-- 1. Create Enums for strict data integrity
CREATE TYPE account_plan AS ENUM ('free', 'pro', 'enterprise');
CREATE TYPE account_status AS ENUM ('active', 'inactive');
CREATE TYPE user_role AS ENUM ('admin', 'agent');

-- 2. Create timestamp update trigger function
CREATE OR REPLACE FUNCTION trigger_set_timestamp()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- ==============================================================================
-- ACCOUNTS (Top Level Organization/Tenant)
-- ==============================================================================
CREATE TABLE accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  plan account_plan DEFAULT 'free',
  status account_status DEFAULT 'active',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TRIGGER set_timestamp_accounts
BEFORE UPDATE ON accounts
FOR EACH ROW EXECUTE PROCEDURE trigger_set_timestamp();

-- ==============================================================================
-- USERS (Maps precisely to Supabase's native auth.users)
-- ==============================================================================
CREATE TABLE users (
  -- Primary key perfectly maps to Supabase Authentication UUID
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  role user_role DEFAULT 'agent',
  is_active BOOLEAN DEFAULT true,
  onboarding_completed BOOLEAN DEFAULT false,
  google_id TEXT UNIQUE,
  facebook_id TEXT UNIQUE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Indexing for speed and tenant lookups
CREATE INDEX idx_users_account_id ON users(account_id);

CREATE TRIGGER set_timestamp_users
BEFORE UPDATE ON users
FOR EACH ROW EXECUTE PROCEDURE trigger_set_timestamp();

-- ==============================================================================
-- CONSOLIDATED SETTINGS (WhatsApp, Facebook/Meta, Branding, SMTP)
-- ==============================================================================
CREATE TABLE settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL UNIQUE REFERENCES accounts(id) ON DELETE CASCADE,
  
  -- WhatsApp API
  whatsapp_enabled BOOLEAN DEFAULT false,
  whatsapp_api_key TEXT,
  whatsapp_session_id TEXT,
  
  -- Facebook / Meta Connection
  meta_enabled BOOLEAN DEFAULT false,
  meta_app_id TEXT,
  meta_app_secret TEXT,
  meta_verify_token TEXT,
  meta_access_token TEXT,
  meta_token_expires_at TIMESTAMPTZ,
  meta_selected_ad_account_id TEXT,
  meta_selected_form_id TEXT,
  
  -- Branding
  company_name TEXT,
  company_website TEXT,
  company_address TEXT,
  company_logo_url TEXT,
  currency TEXT DEFAULT 'USD',
  timezone TEXT DEFAULT 'UTC',
  
  -- SMTP
  smtp_enabled BOOLEAN DEFAULT false,
  smtp_host TEXT,
  smtp_port INT DEFAULT 587,
  smtp_user TEXT,
  smtp_password TEXT,
  smtp_from TEXT,
  smtp_from_name TEXT,

  -- Lead Config
  lead_auto_assign BOOLEAN DEFAULT false,
  lead_assign_to TEXT,
  lead_duplicate_prevention BOOLEAN DEFAULT true,
  custom_statuses TEXT[] DEFAULT ARRAY['New', 'Contacted', 'In Progress', 'Closed', 'Lost'],

  api_token TEXT,

  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TRIGGER set_timestamp_settings
BEFORE UPDATE ON settings
FOR EACH ROW EXECUTE PROCEDURE trigger_set_timestamp();

-- ==============================================================================
-- LEADS
-- ==============================================================================
CREATE TABLE leads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  source TEXT DEFAULT 'Manual Entry',
  status TEXT,
  deal_value NUMERIC DEFAULT 0,
  company_name TEXT,
  notes TEXT,
  phone TEXT,
  
  -- Assignments & Tracking
  assigned_to UUID REFERENCES users(id) ON DELETE SET NULL,
  pipeline_id UUID, -- Will ref pipeline table if created
  stage_id UUID,    -- Will ref stage table if created
  
  -- Advertising Metadata
  form_id TEXT,
  campaign_id TEXT,
  meta_lead_id TEXT,

  -- Phase 1: Lead Scoring & Follow-up Tracking
  score INT DEFAULT 0,
  priority TEXT DEFAULT 'low',         -- 'low' | 'medium' | 'high'
  last_contacted_at TIMESTAMPTZ,
  next_follow_up_at TIMESTAMPTZ,
  follow_up_status TEXT DEFAULT 'pending', -- 'pending' | 'done' | 'overdue'
  
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Essential Performance & Idempotency Indexes
CREATE UNIQUE INDEX idx_leads_account_email ON leads(account_id, email);
CREATE UNIQUE INDEX idx_leads_account_meta_id ON leads(account_id, meta_lead_id) WHERE meta_lead_id IS NOT NULL;
CREATE INDEX idx_leads_account_id_status ON leads(account_id, status);

CREATE TRIGGER set_timestamp_leads
BEFORE UPDATE ON leads
FOR EACH ROW EXECUTE PROCEDURE trigger_set_timestamp();


-- ==============================================================================
-- ROW LEVEL SECURITY (RLS) - ENFORCING TENANT ISOLATION AT THE CORE
-- ==============================================================================

-- Enable RLS on all tables
ALTER TABLE accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE leads ENABLE ROW LEVEL SECURITY;

-- 1. Function to get current user's account_id securely directly from the auth mapping
CREATE OR REPLACE FUNCTION get_auth_account_id()
RETURNS UUID AS $$
  SELECT account_id FROM public.users WHERE id = auth.uid() LIMIT 1;
$$ LANGUAGE sql SECURITY DEFINER STABLE;

-- 2. ACCOUNTS RLS: Users can only see and update their own company's account record
CREATE POLICY "Users can view their own account" ON accounts
  FOR SELECT USING (id = get_auth_account_id());

CREATE POLICY "Admins can update their account" ON accounts
  FOR UPDATE USING (id = get_auth_account_id());

-- 3. USERS RLS: Users can only see co-workers in the same account
CREATE POLICY "Users view colleagues in same account" ON users
  FOR SELECT USING (account_id = get_auth_account_id());

CREATE POLICY "Admins update colleagues in same account" ON users
  FOR UPDATE USING (account_id = get_auth_account_id() AND (SELECT role FROM users WHERE id = auth.uid()) = 'admin');

-- 4. SETTINGS RLS: Users can strictly only interact with their organization's config!
CREATE POLICY "Users view config for their account" ON settings
  FOR SELECT USING (account_id = get_auth_account_id());

CREATE POLICY "Admins update config for their account" ON settings
  FOR ALL USING (account_id = get_auth_account_id() AND (SELECT role FROM users WHERE id = auth.uid()) = 'admin');

-- 5. LEADS RLS: Agents can strictly only view/modify leads assigned to their account!
CREATE POLICY "Isolate leads by account perfectly" ON leads
  FOR ALL USING (account_id = get_auth_account_id());

-- ==============================================================================
-- AUTOMATIC AUTH USER TRIGGER (Creates user when someone signs up)
-- ==============================================================================
-- To be fully configured later based on exactly how you pass the account_id during signup.
