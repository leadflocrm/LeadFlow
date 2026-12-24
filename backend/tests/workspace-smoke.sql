-- Disposable local PostgreSQL only. Load setup_all.sql and a simulated auth
-- schema first. All test data is rolled back.
BEGIN;
DO $$
DECLARE
  manager uuid := gen_random_uuid();
  member uuid := gen_random_uuid();
  tenant uuid;
  prospect uuid;
  job uuid;
BEGIN
  INSERT INTO auth.users(id,email,raw_app_meta_data,raw_user_meta_data)
    VALUES (manager, 'manager@demo.invalid', '{"provider":"google"}', '{"full_name":"Demo Manager"}'),
           (member, 'employee@demo.invalid', '{"provider":"email"}', '{}');
  SELECT account_id INTO STRICT tenant FROM public.users WHERE id=manager AND role='admin';
  IF NOT EXISTS (SELECT 1 FROM settings WHERE account_id=tenant) THEN RAISE EXCEPTION 'Missing workspace'; END IF;
  INSERT INTO public.users(id,account_id,name,email,role) VALUES(member,tenant,'Agent','employee@demo.invalid','agent');
  INSERT INTO leads(account_id,name,email,assigned_to,status) VALUES(tenant,'Example','lead@demo.invalid',member,'New') RETURNING id INTO prospect;
  UPDATE leads SET status='Closed',deal_value=1250 WHERE id=prospect;
  IF NOT EXISTS (SELECT 1 FROM leads WHERE id=prospect AND won_at IS NOT NULL) THEN RAISE EXCEPTION 'Missing win'; END IF;
  INSERT INTO chat_messages(account_id,lead_id,user_id,content,direction)
    VALUES(tenant,prospect,member,'Test reply','outbound');
  DELETE FROM auth.users WHERE id=member;
  IF NOT EXISTS (SELECT 1 FROM chat_messages WHERE lead_id=prospect AND user_id IS NULL)
     OR NOT EXISTS (SELECT 1 FROM leads WHERE id=prospect AND assigned_to IS NULL)
  THEN RAISE EXCEPTION 'Lead or chat was not retained'; END IF;
  INSERT INTO campaigns(account_id,name) VALUES(tenant,'Test campaign') RETURNING id INTO job;
  INSERT INTO campaign_sends(account_id,campaign_id,channel,status) VALUES(tenant,job,'email','queued');
  BEGIN
    INSERT INTO campaign_sends(account_id,campaign_id,channel,status) VALUES(tenant,job,'email','running');
    RAISE EXCEPTION 'Expected duplicate send to be blocked';
  EXCEPTION WHEN unique_violation THEN NULL;
  END;
  UPDATE campaign_sends SET status='done' WHERE campaign_id=job;
  INSERT INTO campaign_sends(account_id,campaign_id,channel,status) VALUES(tenant,job,'email','queued');
END $$;
ROLLBACK;
