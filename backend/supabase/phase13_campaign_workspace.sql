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
