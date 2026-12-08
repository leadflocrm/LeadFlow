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
