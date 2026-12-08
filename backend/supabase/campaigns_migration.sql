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
