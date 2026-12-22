# Database setup (Supabase)

**Quickest:** paste all of `setup_all.sql` into Supabase → SQL Editor → New query, and click **Run**.
It contains every file below, in order (tested: creates 32 tables, all with RLS). Run it once;
if it stops with "already exists", the database was already set up.

The individual files, in the order they must run:

| # | File | Creates |
|---|------|---------|
| 1 | `schema.sql` | accounts, users, settings, leads |
| 2 | `expanded_schema.sql` | pipelines, stages, meta_forms, lead_queue |
| 3 | `phase1_migration.sql` | agent_performance |
| 4 | `phase2_migration.sql` | workflows, workflow_jobs |
| 5 | `phase3_migration.sql` | conversations, lead_activities |
| 6 | `campaigns_migration.sql` | campaigns |
| 7 | `campaign_steps_migration.sql` | campaign_steps |
| 8 | `chat_messages_migration.sql` | chat_messages |
| 9 | `workflows_migration.sql` | (no-op if step 4 ran; kept for older databases) |
| 10 | `phase4_migration.sql` | column changes |
| 11 | `phase4_assignment_migration.sql` | lead assignment columns |
| 12 | `phase5_licensing_integrations.sql` | licenses, whatsapp_templates |
| 13 | `phase6_custom_pricing.sql` | pricing_config, license_requests |
| 14 | `phase7_speed_to_lead.sql` | notifications, tasks |
| 15 | `phase8_attribution_roi.sql` | ad_spend_daily, capi_events |
| 16 | `phase9_nurture.sql` | sequences, sequence_enrollments, email_events |
| 17 | `phase10_compliance.sql` | audit_logs, consent_events, suppressions |
| 18 | `phase11_field_sales.sql` | push_subscriptions, calls |
| 19 | `phase12_retire_workflows.sql` | retires workflows in favour of sequences |
| 20 | `phase13_campaign_workspace.sql` | campaign_sends, campaign details, leads.crm_campaign_id |
| 21 | `phase14_employee_removal.sql` | lets a removed employee's login be deleted (chat_messages FK) |

Every table these files create has Row Level Security enabled. The backend uses the
service-role key (which bypasses RLS); the browser only ever gets the anon key.

## After running the SQL

1. **Project Settings → API**: copy the Project URL, `anon` key and `service_role` key into
   `backend/.env` (`SUPABASE_URL`, `SUPABASE_KEY`, `SUPABASE_SERVICE_ROLE_KEY`) and
   `frontend/.env` (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`). Never put the
   service-role key in the frontend.
2. **Authentication → URL Configuration**: set Site URL to your frontend domain and add
   `https://<your-frontend>/reset-password` and `https://<your-frontend>/auth/success` as redirect URLs.
3. Start the backend and open `/health/ready`. It must return `{"status":"ok","db":"ok"}`.
4. Issue your first license from `/platform` using `PLATFORM_ADMIN_KEY`, then sign up with it.

## Keep the project awake

Supabase pauses free-tier projects after about a week without activity, and the database
then stops resolving. Use a paid plan for production.
