# LeadFlow release checks

## Before merging

The hosting integrations may release main automatically. Test a preview against an isolated staging database first. Keep production provider credentials and customer records out of staging.

1. Run npm ci and npm test in backend and frontend on Node 22. In frontend run npm run build with LEADFLOW_RELEASE=1 and staging values from frontend/.env.example. Vercel production builds run the same configuration checks automatically. Preview builds still require their own staging API URL and public Supabase settings to sign in. Only a public Supabase key belongs in the browser.
2. Use one API process for automated campaigns. Drain active jobs before restarting or rolling out. Startup recovery marks queued and running sends interrupted. Multiple instances and overlapping restarts still need a durable worker lease.
3. Back up an existing database. Verify migrations through phase 14, then run backend/supabase/phase15_campaign_guard.sql. For a fresh database use backend/supabase/setup_all.sql. Before phase 15, this query should return no rows.

```sql
select account_id, campaign_id, channel, count(*)
from campaign_sends
where status in ('queued','running') and channel in ('email','whatsapp_api')
group by account_id, campaign_id, channel having count(*) > 1;
```

If duplicate jobs exist, reconcile the delivery logs before resolving them in the CRM. The migration does not delete or rewrite jobs.

4. Configure backend environment variables from backend/.env.example and render.yaml. Keep existing encryption and tracking keys stable. Match the exact frontend origin, public API URL and Meta callback. Check /health and /health/ready. Deploy the API before the UI because the dashboard uses the new reporting fields.
5. Test with an admin and employee in isolated staging accounts. Create and assign a lead, import a duplicate, change the stage, set a follow-up and verify access and report totals. Check seven-day CSV rows against the UTC creation dates. Reports cap each input at 50,000 rows and flag partial results.
6. Run the local simulation with node scripts/stress-campaign-send.js --only ceiling --leads 2000 from backend. Check that eligible sends equal expected and duplicates are zero. Exercise cancel-resume separately. A provider may accept a message just before a crash prevents logging it. Reconcile ambiguous recipients before resuming.
7. Confirm real integrations on owned test recipients only after approval. Verify SMTP delivery, WhatsApp templates and receipts, Meta lead intake, paused ads, and AI output. Verify DNS, backups, restore, logs and alerts before accepting customer traffic.

## Rollback

Stop new jobs and preserve delivery history. Restore the previous UI, then the previous API. The additive index can remain. If an index rollback is required, drain jobs first and run DROP INDEX IF EXISTS campaign_single_active_channel in the affected database. Recheck readiness and CRM login before re-enabling work.

## Authentication and local verification

Allow the frontend origin followed by /auth/success and /reset-password in Supabase Auth redirect settings for each deployed environment. Check both OAuth providers, password recovery and MFA using designated test users. The dashboard and inbox require the matching backend revision.

To check the complete bootstrap SQL locally, run these commands from backend in a disposable checkout. This creates an in-memory PostgreSQL instance with a simulated Supabase Auth schema. No external database connection is used.

```sh
npm install --no-save --package-lock=false @electric-sql/pglite@0.6.4
node scripts/workspace-smoke.mjs
```
