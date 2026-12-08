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
