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
