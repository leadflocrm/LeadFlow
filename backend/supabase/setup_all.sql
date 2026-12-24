-- LeadFlow: complete database setup for an EMPTY Supabase project.
-- Paste this whole file into Supabase → SQL Editor → New query → Run. Run it once.
-- Generated from the individual migration files in this folder, in order.


-- ════════ schema.sql ════════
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
  currency TEXT DEFAULT 'INR',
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


-- ════════ expanded_schema.sql ════════
-- ==============================================================================
-- MK STUDIO CRM - SUPABASE EXPANDED POSTGRESQL SCHEMA
-- Built for Meta Ads Webhook Queue, Pipelines, and OAuth Triggers
-- ==============================================================================

-- ==============================================================================
-- 1. OAUTH TRIGGER: AUTO-CREATE ACCOUNT WHEN USERS SIGNUP VIA FACEBOOK
-- ==============================================================================
-- Because Facebook OAuth runs on GoTrue without triggering our custom backend,
-- we must catch the record insertion natively to initialize their Company!
CREATE OR REPLACE FUNCTION public.handle_new_oauth_user() 
RETURNS TRIGGER AS $$
DECLARE
  new_account_id UUID;
BEGIN
  -- We only fire auto-account creation if the user logged in via OAuth
  -- and they don't already exist in our custom users table.
  IF (NEW.raw_app_meta_data->>'provider' != 'email') THEN
    
    -- Insert new generic company account
    INSERT INTO public.accounts (name, plan, status)
    VALUES (COALESCE(NEW.raw_user_meta_data->>'full_name', 'My Company'), 'free', 'active')
    RETURNING id INTO new_account_id;

    -- Link the profile to our custom tracking schema
    INSERT INTO public.users (id, account_id, name, email, role, is_active)
    VALUES (
      NEW.id,
      new_account_id,
      COALESCE(NEW.raw_user_meta_data->>'full_name', 'OAuth User'),
      NEW.email,
      'admin',
      true
    );

    -- Pre-initialize Settings
    INSERT INTO public.settings (account_id) VALUES (new_account_id);
    
    -- Pre-initialize default Pipeline
    INSERT INTO public.pipelines (account_id, name, is_default) VALUES (new_account_id, 'Sales Pipeline', true);

  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Map the trigger directly to the auth.users system table
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE PROCEDURE public.handle_new_oauth_user();


-- ==============================================================================
-- 2. PIPELINES AND STAGES
-- ==============================================================================
CREATE TABLE pipelines (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  is_default BOOLEAN DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE stages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  pipeline_id UUID NOT NULL REFERENCES pipelines(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  stage_order INT DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE leads 
  ADD CONSTRAINT fk_leads_pipeline FOREIGN KEY (pipeline_id) REFERENCES pipelines(id) ON DELETE SET NULL,
  ADD CONSTRAINT fk_leads_stage FOREIGN KEY (stage_id) REFERENCES stages(id) ON DELETE SET NULL;


-- ==============================================================================
-- 3. META FORMS & QUEUE SYSTEM (Worker Architecture)
-- ==============================================================================
CREATE TABLE meta_forms (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  form_id TEXT NOT NULL,
  ad_account_id TEXT,
  form_name TEXT,
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(account_id, form_id)
);

CREATE TABLE lead_queue (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  meta_lead_id TEXT NOT NULL,
  payload JSONB NOT NULL,
  status TEXT DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'completed', 'failed')),
  attempts INT DEFAULT 0,
  last_error TEXT,
  next_run_at TIMESTAMPTZ DEFAULT NOW(),
  locked_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(account_id, meta_lead_id)
);


-- ==============================================================================
-- 4. ENABLE ROW LEVEL SECURITY
-- ==============================================================================
ALTER TABLE pipelines ENABLE ROW LEVEL SECURITY;
ALTER TABLE stages ENABLE ROW LEVEL SECURITY;
ALTER TABLE meta_forms ENABLE ROW LEVEL SECURITY;
ALTER TABLE lead_queue ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Isolate pipelines" ON pipelines FOR ALL USING (account_id = get_auth_account_id());
CREATE POLICY "Isolate stages" ON stages FOR ALL USING (account_id = get_auth_account_id());
CREATE POLICY "Isolate meta forms" ON meta_forms FOR ALL USING (account_id = get_auth_account_id());
CREATE POLICY "Isolate lead_queue" ON lead_queue FOR ALL USING (account_id = get_auth_account_id());


-- ════════ phase1_migration.sql ════════
-- ==============================================================================
-- PHASE 1 MIGRATION: Lead Scoring, Follow-up Tracking & Agent Performance
-- Run this in your Supabase SQL Editor (Dashboard → SQL Editor → New Query)
-- ==============================================================================

-- 1. Add scoring fields to leads table
ALTER TABLE leads
  ADD COLUMN IF NOT EXISTS score INT DEFAULT 0,
  ADD COLUMN IF NOT EXISTS priority TEXT DEFAULT 'low',
  ADD COLUMN IF NOT EXISTS last_contacted_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS next_follow_up_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS follow_up_status TEXT DEFAULT 'pending';

-- 2. Add index for fast overdue follow-up queries
CREATE INDEX IF NOT EXISTS idx_leads_follow_up ON leads(account_id, next_follow_up_at, follow_up_status);
CREATE INDEX IF NOT EXISTS idx_leads_priority ON leads(account_id, priority, score DESC);

-- 3. Create Agent Performance table
CREATE TABLE IF NOT EXISTS agent_performance (
  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  total_leads INT DEFAULT 0,
  contacted INT DEFAULT 0,
  closed INT DEFAULT 0,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_agent_perf_account ON agent_performance(account_id);

-- 4. Enable RLS on agent_performance
ALTER TABLE agent_performance ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'agent_performance' AND policyname = 'Agents view own account performance'
  ) THEN
    CREATE POLICY "Agents view own account performance" ON agent_performance
      FOR SELECT USING (account_id = get_auth_account_id());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'agent_performance' AND policyname = 'Admins manage account performance'
  ) THEN
    CREATE POLICY "Admins manage account performance" ON agent_performance
      FOR ALL USING (account_id = get_auth_account_id());
  END IF;
END $$;

-- 5. Backfill score on existing leads (optional, runs scoring on existing data)
-- +30 for Meta Ads, +20 if phone present
UPDATE leads SET
  score = (
    CASE WHEN source = 'Meta Ads' THEN 30 ELSE 0 END +
    CASE WHEN phone IS NOT NULL AND phone != '' THEN 20 ELSE 0 END
  ),
  priority = CASE
    WHEN (
      CASE WHEN source = 'Meta Ads' THEN 30 ELSE 0 END +
      CASE WHEN phone IS NOT NULL AND phone != '' THEN 20 ELSE 0 END
    ) >= 60 THEN 'high'
    WHEN (
      CASE WHEN source = 'Meta Ads' THEN 30 ELSE 0 END +
      CASE WHEN phone IS NOT NULL AND phone != '' THEN 20 ELSE 0 END
    ) >= 30 THEN 'medium'
    ELSE 'low'
  END
WHERE score = 0;

-- Verification query - run this to confirm changes
-- SELECT id, name, score, priority, follow_up_status FROM leads LIMIT 10;


-- ════════ phase2_migration.sql ════════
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


-- ════════ phase3_migration.sql ════════
-- ==============================================================================
-- PHASE 3 MIGRATION: Communication & Timeline
-- Run this in Supabase SQL Editor
-- ==============================================================================

-- 1. Conversations table (Messaging history)
CREATE TABLE IF NOT EXISTS conversations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  lead_id UUID NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  channel TEXT NOT NULL,          -- 'whatsapp' | 'email'
  direction TEXT NOT NULL,        -- 'outbound' | 'inbound'
  content TEXT NOT NULL,
  status TEXT DEFAULT 'sent',     -- 'sent' | 'delivered' | 'read' | 'failed'
  sent_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_conversations_lead ON conversations(lead_id, sent_at DESC);
CREATE INDEX IF NOT EXISTS idx_conversations_account ON conversations(account_id);

-- 2. Lead Activities table (Timeline events)
CREATE TABLE IF NOT EXISTS lead_activities (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  lead_id UUID NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  type TEXT NOT NULL,             -- 'created' | 'message_sent' | 'replied' | 'stage_changed' | 'assigned' | 'scored'
  metadata JSONB DEFAULT '{}',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_lead_activities_lead ON lead_activities(lead_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_lead_activities_account ON lead_activities(account_id);

-- 3. Enable RLS
ALTER TABLE conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE lead_activities ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename='conversations' AND policyname='Isolate conversations by account') THEN
    CREATE POLICY "Isolate conversations by account" ON conversations FOR ALL USING (account_id = get_auth_account_id());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename='lead_activities' AND policyname='Isolate lead activities by account') THEN
    CREATE POLICY "Isolate lead activities by account" ON lead_activities FOR ALL USING (account_id = get_auth_account_id());
  END IF;
END $$;

-- Verification
-- SELECT * FROM conversations LIMIT 5;
-- SELECT * FROM lead_activities LIMIT 5;


-- ════════ campaigns_migration.sql ════════
-- campaigns table
CREATE TABLE IF NOT EXISTS public.campaigns (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id  UUID NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  name        TEXT NOT NULL CHECK (char_length(name) BETWEEN 1 AND 200),
  type        TEXT NOT NULL DEFAULT 'WhatsApp' CHECK (type IN ('WhatsApp','Email','SMS')),
  status      TEXT NOT NULL DEFAULT 'Draft'    CHECK (status IN ('Draft','Active','Paused','Ended')),
  source      TEXT,
  lead_count  INT  NOT NULL DEFAULT 0,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS campaigns_account_id_idx ON public.campaigns(account_id);

-- RLS
ALTER TABLE public.campaigns ENABLE ROW LEVEL SECURITY;

-- All authed users in the same account can read
CREATE POLICY "campaigns_select" ON public.campaigns
  FOR SELECT USING (account_id = (
    SELECT account_id FROM public.users WHERE id = auth.uid() LIMIT 1
  ));

-- Only admins can write
CREATE POLICY "campaigns_insert" ON public.campaigns
  FOR INSERT WITH CHECK (account_id = (
    SELECT account_id FROM public.users WHERE id = auth.uid() AND role = 'admin' LIMIT 1
  ));

CREATE POLICY "campaigns_update" ON public.campaigns
  FOR UPDATE USING (account_id = (
    SELECT account_id FROM public.users WHERE id = auth.uid() AND role = 'admin' LIMIT 1
  ));

CREATE POLICY "campaigns_delete" ON public.campaigns
  FOR DELETE USING (account_id = (
    SELECT account_id FROM public.users WHERE id = auth.uid() AND role = 'admin' LIMIT 1
  ));


-- ════════ campaign_steps_migration.sql ════════
-- Campaign Steps table (email/whatsapp sequence builder)
CREATE TABLE IF NOT EXISTS public.campaign_steps (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id  UUID NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  campaign_id UUID NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
  type        TEXT NOT NULL CHECK (type IN ('email','whatsapp','sms','wait')),
  config      JSONB NOT NULL DEFAULT '{}',
  step_order  INT NOT NULL DEFAULT 0,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS campaign_steps_campaign_idx ON public.campaign_steps(campaign_id, step_order);

ALTER TABLE public.campaign_steps ENABLE ROW LEVEL SECURITY;

CREATE POLICY "campaign_steps_select" ON public.campaign_steps
  FOR SELECT USING (account_id = (
    SELECT account_id FROM public.users WHERE id = auth.uid() LIMIT 1
  ));

CREATE POLICY "campaign_steps_insert" ON public.campaign_steps
  FOR INSERT WITH CHECK (account_id = (
    SELECT account_id FROM public.users WHERE id = auth.uid() AND role = 'admin' LIMIT 1
  ));

CREATE POLICY "campaign_steps_delete" ON public.campaign_steps
  FOR DELETE USING (account_id = (
    SELECT account_id FROM public.users WHERE id = auth.uid() AND role = 'admin' LIMIT 1
  ));


-- ════════ chat_messages_migration.sql ════════
-- Chat Messages table (persistent conversation history per lead)
CREATE TABLE IF NOT EXISTS public.chat_messages (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id  UUID NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  lead_id     UUID NOT NULL REFERENCES public.leads(id) ON DELETE CASCADE,
  user_id     UUID REFERENCES auth.users(id),
  content     TEXT NOT NULL CHECK (char_length(content) BETWEEN 1 AND 4000),
  direction   TEXT NOT NULL CHECK (direction IN ('outbound','inbound')),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS chat_messages_lead_idx ON public.chat_messages(lead_id, created_at DESC);
CREATE INDEX IF NOT EXISTS chat_messages_account_idx ON public.chat_messages(account_id);

ALTER TABLE public.chat_messages ENABLE ROW LEVEL SECURITY;

-- All authed users in the same account can read and write messages
CREATE POLICY "chat_messages_select" ON public.chat_messages
  FOR SELECT USING (account_id = (
    SELECT account_id FROM public.users WHERE id = auth.uid() LIMIT 1
  ));

CREATE POLICY "chat_messages_insert" ON public.chat_messages
  FOR INSERT WITH CHECK (account_id = (
    SELECT account_id FROM public.users WHERE id = auth.uid() LIMIT 1
  ));


-- ════════ workflows_migration.sql ════════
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


-- ════════ phase4_migration.sql ════════
-- ==============================================================================
-- PHASE 4 MIGRATION: Expanding Business Details on Accounts
-- ==============================================================================

-- Adding additional business context fields to the accounts table
ALTER TABLE accounts
ADD COLUMN IF NOT EXISTS business_type TEXT,
ADD COLUMN IF NOT EXISTS website TEXT,
ADD COLUMN IF NOT EXISTS phone TEXT,
ADD COLUMN IF NOT EXISTS team_size TEXT;


-- ════════ phase4_assignment_migration.sql ════════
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


-- ════════ phase5_licensing_integrations.sql ════════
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


-- ════════ phase6_custom_pricing.sql ════════
-- ==============================================================================
-- PHASE 6: Customizable subscriptions (per-seat pricing + feature add-ons)
-- Run after phase5. Idempotent.
-- ==============================================================================

-- Feature add-ons a license includes. Existing licenses keep everything.
ALTER TABLE licenses ADD COLUMN IF NOT EXISTS features TEXT[]
  NOT NULL DEFAULT ARRAY['whatsapp','meta','ai','workflows'];
ALTER TABLE licenses ADD COLUMN IF NOT EXISTS billing_cycle TEXT NOT NULL DEFAULT 'monthly'
  CHECK (billing_cycle IN ('monthly','annual'));

-- Single-row price list, editable from the platform console.
CREATE TABLE IF NOT EXISTS pricing_config (
  id INT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  config JSONB NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE pricing_config ENABLE ROW LEVEL SECURITY;  -- service role only

INSERT INTO pricing_config (id, config) VALUES (1, '{
  "currency": "USD",
  "manager_price": 15,
  "employee_price": 9,
  "min_employees": 1,
  "max_employees": 200,
  "annual_discount_percent": 20,
  "volume_discounts": [
    { "from": 1,  "percent": 0  },
    { "from": 6,  "percent": 10 },
    { "from": 21, "percent": 20 }
  ],
  "features": {
    "whatsapp":  { "label": "WhatsApp messaging & broadcasts", "price": 20 },
    "meta":      { "label": "Meta (Facebook/Instagram) lead forms", "price": 15 },
    "ai":        { "label": "AI assistant & lead scoring", "price": 25 },
    "workflows": { "label": "Workflow automation", "price": 10 }
  }
}'::jsonb) ON CONFLICT (id) DO NOTHING;

-- A company asks for a different configuration; the platform owner approves it.
CREATE TABLE IF NOT EXISTS license_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  license_id UUID NOT NULL REFERENCES licenses(id) ON DELETE CASCADE,
  requested_employees INT NOT NULL CHECK (requested_employees >= 0),
  requested_features TEXT[] NOT NULL DEFAULT '{}',
  billing_cycle TEXT NOT NULL DEFAULT 'monthly' CHECK (billing_cycle IN ('monthly','annual')),
  quote JSONB NOT NULL,                      -- full price breakdown at request time
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  note TEXT,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  decided_at TIMESTAMPTZ
);
CREATE UNIQUE INDEX IF NOT EXISTS uniq_pending_request_per_account
  ON license_requests (account_id) WHERE status = 'pending';
ALTER TABLE license_requests ENABLE ROW LEVEL SECURITY;


-- ════════ phase7_speed_to_lead.sql ════════
-- ==============================================================================
-- PHASE 7: Speed-to-lead — capture, dedupe, response SLA, tasks, notifications
-- Run after phase6. Idempotent.
-- ==============================================================================

-- 1. LEADS: email optional (phone-only leads from WhatsApp/Meta/forms) -----------
ALTER TABLE leads ALTER COLUMN email DROP NOT NULL;
UPDATE leads SET email = NULL WHERE email = '';
DROP INDEX IF EXISTS idx_leads_account_email;
CREATE UNIQUE INDEX IF NOT EXISTS idx_leads_account_email
  ON leads (account_id, lower(email)) WHERE email IS NOT NULL;

ALTER TABLE leads ADD COLUMN IF NOT EXISTS phone_normalized TEXT;
CREATE INDEX IF NOT EXISTS idx_leads_account_phone ON leads (account_id, phone_normalized);

-- Attribution (used by capture now, analytics in phase 2)
ALTER TABLE leads ADD COLUMN IF NOT EXISTS utm JSONB DEFAULT '{}'::jsonb;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS landing_page TEXT;

-- Response SLA
ALTER TABLE leads ADD COLUMN IF NOT EXISTS sla_due_at TIMESTAMPTZ;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS first_response_at TIMESTAMPTZ;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS sla_stage SMALLINT NOT NULL DEFAULT 0; -- 0 none, 1 assignee alerted, 2 escalated
CREATE INDEX IF NOT EXISTS idx_leads_sla_open ON leads (sla_due_at)
  WHERE first_response_at IS NULL AND sla_stage < 2;

-- 2. SETTINGS -----------------------------------------------------------------------
ALTER TABLE settings ADD COLUMN IF NOT EXISTS sla_minutes INT NOT NULL DEFAULT 15;
ALTER TABLE settings ADD COLUMN IF NOT EXISTS sla_escalate_minutes INT NOT NULL DEFAULT 30;
ALTER TABLE settings ADD COLUMN IF NOT EXISTS sla_enabled BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE settings ADD COLUMN IF NOT EXISTS capture_key TEXT;
ALTER TABLE settings ADD COLUMN IF NOT EXISTS google_webhook_key TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS uniq_settings_capture_key ON settings (capture_key) WHERE capture_key IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uniq_settings_google_key ON settings (google_webhook_key) WHERE google_webhook_key IS NOT NULL;

-- 3. Normalised phone + SLA deadline on every insert, whatever the source ---------
CREATE OR REPLACE FUNCTION leads_before_insert() RETURNS TRIGGER AS $$
DECLARE s RECORD;
BEGIN
  IF NEW.email = '' THEN NEW.email := NULL; END IF;
  NEW.phone_normalized := NULLIF(right(regexp_replace(coalesce(NEW.phone, ''), '\D', '', 'g'), 10), '');
  IF NEW.sla_due_at IS NULL THEN
    SELECT sla_enabled, sla_minutes INTO s FROM settings WHERE account_id = NEW.account_id;
    IF coalesce(s.sla_enabled, true) THEN
      NEW.sla_due_at := coalesce(NEW.created_at, now()) + make_interval(mins => coalesce(s.sla_minutes, 15));
    END IF;
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_leads_before_insert ON leads;
CREATE TRIGGER trg_leads_before_insert BEFORE INSERT ON leads
FOR EACH ROW EXECUTE FUNCTION leads_before_insert();

CREATE OR REPLACE FUNCTION leads_before_update() RETURNS TRIGGER AS $$
BEGIN
  IF NEW.email = '' THEN NEW.email := NULL; END IF;
  IF NEW.phone IS DISTINCT FROM OLD.phone THEN
    NEW.phone_normalized := NULLIF(right(regexp_replace(coalesce(NEW.phone, ''), '\D', '', 'g'), 10), '');
  END IF;
  -- Moving a lead out of "New" counts as the first response.
  IF NEW.first_response_at IS NULL AND OLD.status IS DISTINCT FROM NEW.status AND coalesce(OLD.status, 'New') = 'New' THEN
    NEW.first_response_at := now();
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_leads_before_update ON leads;
CREATE TRIGGER trg_leads_before_update BEFORE UPDATE ON leads
FOR EACH ROW EXECUTE FUNCTION leads_before_update();

UPDATE leads SET phone_normalized = NULLIF(right(regexp_replace(coalesce(phone, ''), '\D', '', 'g'), 10), '')
WHERE phone_normalized IS NULL AND phone IS NOT NULL;
-- Existing leads count as handled so nobody gets a flood of alerts on rollout.
UPDATE leads SET first_response_at = coalesce(first_response_at, created_at) WHERE sla_due_at IS NULL;

-- Any outbound message marks the lead as responded to.
CREATE OR REPLACE FUNCTION conversations_mark_response() RETURNS TRIGGER AS $$
BEGIN
  IF NEW.direction = 'outbound' AND coalesce(NEW.status, 'sent') <> 'failed' THEN
    UPDATE leads SET first_response_at = coalesce(first_response_at, now()), last_contacted_at = now()
    WHERE id = NEW.lead_id;
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_conversations_response ON conversations;
CREATE TRIGGER trg_conversations_response AFTER INSERT ON conversations
FOR EACH ROW EXECUTE FUNCTION conversations_mark_response();

-- 4. NOTIFICATIONS ------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type TEXT NOT NULL,            -- sla_breach | sla_escalation | task_due | lead_assigned | new_lead
  title TEXT NOT NULL,
  body TEXT,
  lead_id UUID REFERENCES leads(id) ON DELETE CASCADE,
  task_id UUID,
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications (user_id, created_at DESC);
ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Own notifications" ON notifications;
CREATE POLICY "Own notifications" ON notifications FOR SELECT USING (user_id = auth.uid());

-- 5. TASKS (follow-ups) -------------------------------------------------------------
CREATE TABLE IF NOT EXISTS tasks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  lead_id UUID REFERENCES leads(id) ON DELETE CASCADE,
  assigned_to UUID REFERENCES users(id) ON DELETE SET NULL,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  type TEXT NOT NULL DEFAULT 'follow_up' CHECK (type IN ('call','whatsapp','email','meeting','follow_up')),
  title TEXT NOT NULL,
  notes TEXT,
  due_at TIMESTAMPTZ NOT NULL,
  done_at TIMESTAMPTZ,
  reminded_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_tasks_assignee_open ON tasks (assigned_to, due_at) WHERE done_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_tasks_lead ON tasks (lead_id);
ALTER TABLE tasks ENABLE ROW LEVEL SECURITY;

-- 6. Atomic claim functions: safe with several server instances (SKIP LOCKED) -----
-- Stage 1: deadline passed -> alert assignee (or manager if unassigned).
-- Stage 2: deadline + escalate minutes passed -> alert manager.
CREATE OR REPLACE FUNCTION claim_sla_breaches(batch INT DEFAULT 100)
RETURNS TABLE (lead_id UUID, account_id UUID, name TEXT, assigned_to UUID, new_stage SMALLINT, due_at TIMESTAMPTZ)
LANGUAGE sql AS $$
  WITH due AS (
    SELECT l.id,
      CASE WHEN l.sla_stage = 0 THEN 1::smallint ELSE 2::smallint END AS next_stage
    FROM leads l JOIN settings s ON s.account_id = l.account_id
    WHERE l.first_response_at IS NULL AND l.sla_due_at IS NOT NULL AND s.sla_enabled
      AND (
        (l.sla_stage = 0 AND l.sla_due_at <= now()) OR
        (l.sla_stage = 1 AND l.sla_due_at + make_interval(mins => s.sla_escalate_minutes) <= now())
      )
    ORDER BY l.sla_due_at
    LIMIT batch
    FOR UPDATE OF l SKIP LOCKED
  )
  UPDATE leads l SET sla_stage = due.next_stage
  FROM due WHERE l.id = due.id
  RETURNING l.id, l.account_id, l.name, l.assigned_to, l.sla_stage, l.sla_due_at;
$$;

CREATE OR REPLACE FUNCTION claim_due_tasks(batch INT DEFAULT 100)
RETURNS TABLE (task_id UUID, account_id UUID, lead_id UUID, assigned_to UUID, title TEXT, due_at TIMESTAMPTZ)
LANGUAGE sql AS $$
  WITH due AS (
    SELECT t.id FROM tasks t
    WHERE t.done_at IS NULL AND t.reminded_at IS NULL AND t.due_at <= now() + interval '5 minutes'
    ORDER BY t.due_at LIMIT batch
    FOR UPDATE SKIP LOCKED
  )
  UPDATE tasks t SET reminded_at = now() FROM due WHERE t.id = due.id
  RETURNING t.id, t.account_id, t.lead_id, t.assigned_to, t.title, t.due_at;
$$;

-- 7. Realtime: live bell + live inbox ---------------------------------------------
DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE notifications;
EXCEPTION WHEN duplicate_object THEN NULL; WHEN undefined_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE chat_messages;
EXCEPTION WHEN duplicate_object THEN NULL; WHEN undefined_object THEN NULL; END $$;


-- ════════ phase8_attribution_roi.sql ════════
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


-- ════════ phase9_nurture.sql ════════
-- ==============================================================================
-- PHASE 9: Nurture sequences, email tracking, opt-outs
-- Run after phase8. Idempotent.
-- ==============================================================================

-- 1. Opt-outs + reply tracking on leads ----------------------------------------------
ALTER TABLE leads ADD COLUMN IF NOT EXISTS email_opt_out BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS whatsapp_opt_out BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS last_inbound_at TIMESTAMPTZ;

CREATE OR REPLACE FUNCTION conversations_mark_inbound() RETURNS TRIGGER AS $$
BEGIN
  IF NEW.direction = 'inbound' THEN
    UPDATE leads SET last_inbound_at = greatest(coalesce(last_inbound_at, NEW.sent_at), NEW.sent_at) WHERE id = NEW.lead_id;
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS trg_conversations_inbound ON conversations;
CREATE TRIGGER trg_conversations_inbound AFTER INSERT ON conversations
FOR EACH ROW EXECUTE FUNCTION conversations_mark_inbound();

ALTER TABLE conversations ADD COLUMN IF NOT EXISTS subject TEXT;
ALTER TABLE conversations ADD COLUMN IF NOT EXISTS opened_at TIMESTAMPTZ;
ALTER TABLE conversations ADD COLUMN IF NOT EXISTS clicked_at TIMESTAMPTZ;
ALTER TABLE conversations ADD COLUMN IF NOT EXISTS enrollment_id UUID;

-- 2. Sequences ------------------------------------------------------------------------
-- steps: [{ "id": "s1", "delayMinutes": 0, "channel": "whatsapp|email|task",
--           "templateName": "...", "language": "en", "text": "...",      -- whatsapp
--           "subject": "...", "body": "...",                              -- email
--           "title": "..." }]                                             -- task
CREATE TABLE IF NOT EXISTS sequences (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT false,
  trigger TEXT NOT NULL DEFAULT 'manual' CHECK (trigger IN ('manual','lead_created')),
  trigger_sources TEXT[] NOT NULL DEFAULT '{}',   -- empty = every source
  stop_on_reply BOOLEAN NOT NULL DEFAULT true,
  quiet_start SMALLINT NOT NULL DEFAULT 21 CHECK (quiet_start BETWEEN 0 AND 23),
  quiet_end SMALLINT NOT NULL DEFAULT 9 CHECK (quiet_end BETWEEN 0 AND 23),
  skip_weekends BOOLEAN NOT NULL DEFAULT false,
  steps JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_sequences_account ON sequences (account_id);
ALTER TABLE sequences ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS sequence_enrollments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  sequence_id UUID NOT NULL REFERENCES sequences(id) ON DELETE CASCADE,
  lead_id UUID NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','completed','stopped')),
  current_step INT NOT NULL DEFAULT 0,
  next_run_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  attempts INT NOT NULL DEFAULT 0,
  stop_reason TEXT,               -- replied | won | lost | opted_out | manual | sequence_deleted
  last_error TEXT,
  steps_sent INT NOT NULL DEFAULT 0,
  enrolled_by UUID REFERENCES users(id) ON DELETE SET NULL,
  enrolled_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  finished_at TIMESTAMPTZ
);
CREATE UNIQUE INDEX IF NOT EXISTS uniq_active_enrollment ON sequence_enrollments (sequence_id, lead_id) WHERE status = 'active';
CREATE INDEX IF NOT EXISTS idx_enrollments_due ON sequence_enrollments (next_run_at) WHERE status = 'active';
CREATE INDEX IF NOT EXISTS idx_enrollments_lead ON sequence_enrollments (lead_id);
ALTER TABLE sequence_enrollments ENABLE ROW LEVEL SECURITY;

-- Claim due steps; push next_run_at out so a crashed worker's claim retries later.
CREATE OR REPLACE FUNCTION claim_due_enrollments(batch INT DEFAULT 100)
RETURNS SETOF sequence_enrollments LANGUAGE sql AS $$
  WITH due AS (
    SELECT id FROM sequence_enrollments
    WHERE status = 'active' AND next_run_at <= now()
    ORDER BY next_run_at LIMIT batch
    FOR UPDATE SKIP LOCKED
  )
  UPDATE sequence_enrollments e SET next_run_at = now() + interval '10 minutes'
  FROM due WHERE e.id = due.id
  RETURNING e.*;
$$;

-- 3. Email engagement events --------------------------------------------------------
CREATE TABLE IF NOT EXISTS email_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  lead_id UUID REFERENCES leads(id) ON DELETE CASCADE,
  conversation_id UUID,
  type TEXT NOT NULL CHECK (type IN ('open','click','unsubscribe')),
  url TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_email_events_conv ON email_events (conversation_id);
ALTER TABLE email_events ENABLE ROW LEVEL SECURITY;

-- 4. Automated sequence messages must NOT stop the response-time clock (a human must respond).
CREATE OR REPLACE FUNCTION conversations_mark_response() RETURNS TRIGGER AS $$
BEGIN
  IF NEW.direction = 'outbound' AND NEW.enrollment_id IS NULL AND coalesce(NEW.status, 'sent') <> 'failed' THEN
    UPDATE leads SET first_response_at = coalesce(first_response_at, now()), last_contacted_at = now()
    WHERE id = NEW.lead_id;
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;


-- ════════ phase10_compliance.sql ════════
-- ==============================================================================
-- PHASE 10: Compliance & trust — audit log, consent records, erasure, visibility
-- Run after phase9. Idempotent.
-- ==============================================================================

-- 1. Audit log (append-only from the app's point of view) -----------------------------
CREATE TABLE IF NOT EXISTS audit_logs (
  id BIGSERIAL PRIMARY KEY,
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  actor_id UUID,                    -- user who did it (NULL = system / public)
  actor_name TEXT,
  action TEXT NOT NULL,             -- e.g. lead.delete, settings.smtp.update, privacy.erase
  target_type TEXT,
  target_id TEXT,
  summary TEXT,
  metadata JSONB DEFAULT '{}'::jsonb,   -- changed field NAMES only, never values/secrets
  ip TEXT,
  user_agent TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_audit_account_time ON audit_logs (account_id, created_at DESC);
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;  -- service role only

-- Make the log tamper-resistant: no UPDATE/DELETE except account deletion cascade.
CREATE OR REPLACE FUNCTION audit_logs_immutable() RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'audit_logs is append-only';
END $$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS trg_audit_immutable ON audit_logs;
CREATE TRIGGER trg_audit_immutable BEFORE UPDATE ON audit_logs
FOR EACH ROW EXECUTE FUNCTION audit_logs_immutable();

-- 2. Consent ------------------------------------------------------------------------
ALTER TABLE leads ADD COLUMN IF NOT EXISTS consent_at TIMESTAMPTZ;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS consent_source TEXT;     -- website_form | meta_form | whatsapp_inbound | manual | import
ALTER TABLE leads ADD COLUMN IF NOT EXISTS consent_text TEXT;

CREATE TABLE IF NOT EXISTS consent_events (
  id BIGSERIAL PRIMARY KEY,
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  lead_id UUID REFERENCES leads(id) ON DELETE SET NULL,
  channel TEXT NOT NULL CHECK (channel IN ('all','email','whatsapp')),
  action TEXT NOT NULL CHECK (action IN ('granted','withdrawn')),
  source TEXT NOT NULL,               -- website_form | unsubscribe_link | stop_keyword | manual | ...
  text TEXT,                          -- the wording the person agreed to
  ip TEXT,
  actor_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_consent_lead ON consent_events (lead_id, created_at DESC);
ALTER TABLE consent_events ENABLE ROW LEVEL SECURITY;

ALTER TABLE settings ADD COLUMN IF NOT EXISTS consent_text TEXT
  DEFAULT 'I agree to be contacted about my enquiry by phone, WhatsApp and email.';

-- 3. Erasure: hashed tombstones so erased people are not silently re-imported -------
CREATE TABLE IF NOT EXISTS suppressions (
  id BIGSERIAL PRIMARY KEY,
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  email_hash TEXT,
  phone_hash TEXT,
  reason TEXT NOT NULL DEFAULT 'erasure',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_supp_email ON suppressions (account_id, email_hash);
CREATE INDEX IF NOT EXISTS idx_supp_phone ON suppressions (account_id, phone_hash);
ALTER TABLE suppressions ENABLE ROW LEVEL SECURITY;

-- 4. Who can see which leads ---------------------------------------------------------
-- 'own' = employees see leads assigned to them + unassigned; 'all' = whole company.
ALTER TABLE settings ADD COLUMN IF NOT EXISTS employee_lead_visibility TEXT NOT NULL DEFAULT 'own'
  CHECK (employee_lead_visibility IN ('own','all'));


-- ════════ phase11_field_sales.sql ════════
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


-- ════════ phase12_retire_workflows.sql ════════
-- PHASE 12: Workflows are replaced by Sequences. Run after phase11, then:
--   node scripts/migrate-workflows.js --dry-run   (preview)
--   node scripts/migrate-workflows.js             (convert to PAUSED sequences)
ALTER TABLE workflows ADD COLUMN IF NOT EXISTS migrated_to UUID REFERENCES sequences(id) ON DELETE SET NULL;
-- Stop any pending legacy jobs; the worker no longer processes them.
UPDATE workflow_jobs SET status = 'completed' WHERE status IN ('pending', 'running', 'failed');


-- ════════ phase13_campaign_workspace.sql ════════
-- PHASE 13: Campaign workspace. A campaign is created with just a name; its details,
-- leads, team and every channel (email, WhatsApp, SMS) are managed inside it.

-- Campaign details, all optional and editable later.
ALTER TABLE campaigns ADD COLUMN IF NOT EXISTS description TEXT;
ALTER TABLE campaigns ADD COLUMN IF NOT EXISTS start_date DATE;
ALTER TABLE campaigns ADD COLUMN IF NOT EXISTS end_date DATE;
ALTER TABLE campaigns ADD COLUMN IF NOT EXISTS budget NUMERIC(14,2);
-- Team members new campaign leads are shared between (round robin).
ALTER TABLE campaigns ADD COLUMN IF NOT EXISTS team UUID[] NOT NULL DEFAULT '{}';
-- Saved drafts per channel: { email: {subject, body}, whatsapp: {text, link}, sms: {text} }
ALTER TABLE campaigns ADD COLUMN IF NOT EXISTS content JSONB NOT NULL DEFAULT '{}';
-- A campaign is no longer tied to one channel.
ALTER TABLE campaigns DROP CONSTRAINT IF EXISTS campaigns_type_check;
ALTER TABLE campaigns ALTER COLUMN type DROP NOT NULL;

-- Which campaign a lead belongs to. (leads.campaign_id is older and holds Meta ad ids.)
ALTER TABLE leads ADD COLUMN IF NOT EXISTS crm_campaign_id UUID REFERENCES campaigns(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_leads_crm_campaign ON leads (account_id, crm_campaign_id);

-- Existing campaigns matched leads by source: attach those leads once.
UPDATE leads l SET crm_campaign_id = c.id
FROM campaigns c
WHERE l.account_id = c.account_id AND l.crm_campaign_id IS NULL
  AND c.source IS NOT NULL AND c.source <> '' AND lower(l.source) = lower(c.source);

-- One row per send (email blast, WhatsApp API broadcast, or a hand-sent WhatsApp/SMS queue).
CREATE TABLE IF NOT EXISTS campaign_sends (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  campaign_id UUID NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  channel TEXT NOT NULL CHECK (channel IN ('email', 'whatsapp_api', 'whatsapp_manual', 'sms_manual')),
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'running', 'done', 'failed', 'cancelled', 'interrupted', 'open')),
  subject TEXT,
  content TEXT,
  options JSONB NOT NULL DEFAULT '{}',
  total INT NOT NULL DEFAULT 0,
  sent INT NOT NULL DEFAULT 0,
  failed INT NOT NULL DEFAULT 0,
  skipped INT NOT NULL DEFAULT 0,
  last_error TEXT,
  created_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  started_at TIMESTAMPTZ,
  finished_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_campaign_sends_campaign ON campaign_sends (campaign_id, created_at DESC);
ALTER TABLE campaign_sends ENABLE ROW LEVEL SECURITY;

-- Lets a send skip leads it already reached (resume after a restart, no double sends).
ALTER TABLE conversations ADD COLUMN IF NOT EXISTS campaign_send_id UUID REFERENCES campaign_sends(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_conversations_campaign_send ON conversations (campaign_send_id, lead_id) WHERE campaign_send_id IS NOT NULL;

-- ════════ phase14_employee_removal.sql ════════
-- Removing an employee deletes their Supabase login. chat_messages.user_id pointed at
-- auth.users with no ON DELETE rule, so once an employee had sent a message the login
-- could not be deleted: the email stayed taken and could not be given to a new employee.
-- Keep the messages and clear the sender instead.
ALTER TABLE public.chat_messages DROP CONSTRAINT IF EXISTS chat_messages_user_id_fkey;
ALTER TABLE public.chat_messages
  ADD CONSTRAINT chat_messages_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE SET NULL;

-- phase15_campaign_guard.sql
-- Run after phase 14 with automated campaigns stopped. Existing duplicate
-- active rows must be reviewed before this index can be created.
CREATE UNIQUE INDEX IF NOT EXISTS campaign_single_active_channel
  ON campaign_sends (account_id, campaign_id, channel)
  WHERE channel IN ('email', 'whatsapp_api') AND status IN ('queued', 'running');
