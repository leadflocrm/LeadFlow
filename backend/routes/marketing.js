import { parseRange, readRows } from '../services/reporting.js';
import { Router } from 'express';
import supabase from '../config/supabaseClient.js';
import { dec, enc } from '../services/secrets.js';

import { auth } from '../middleware/auth.js';
import { adminOnly } from '../middleware/role.js';
import { campaignKeyOf } from '../services/attribution.js';
import { listAdAccounts, syncMetaSpend } from '../services/metaAds.js';
import { graphUrl } from '../services/metaGraph.js';

const safe = (e) => (e.status ? e.message : 'An unexpected error occurred.');
const DAY = 86400000;
const r2 = (n) => (n == null || !Number.isFinite(n) ? null : Math.round(n * 100) / 100);
const ymd = (d) => new Date(d).toISOString().slice(0, 10);

const PLATFORM_LABEL = { meta: 'Meta', google: 'Google', other: 'Other' };

export default function marketingRoutes() {
  const router = Router();

  // ─── ROI report ────────────────────────────────────────────────────────────
  // Cohort view: leads CREATED in the range, and what they became (contacted/qualified/won).
  router.get('/api/marketing/roi', auth, adminOnly, async (req, res) => {
    try {
      const { from, to } = parseRange(req.query);
      const acc = req.user.accountId;

      const dashboard = req.query.dashboard === '1';
      const [settings, leadPage, spendPage, team] = await Promise.all([
        supabase.from('settings').select('qualified_statuses, won_statuses, lost_statuses, meta_ad_currency, currency').eq('account_id', acc).maybeSingle(),
        readRows(options => supabase.from('leads')
          .select('id, source, status, ad_platform, ad_campaign_id, ad_campaign_name, assigned_to, created_at, first_response_at, sla_due_at, deal_value, won_at' + (dashboard ? ', name, priority' : ''), options)
          .eq('account_id', acc).gte('created_at', from.toISOString()).lt('created_at', new Date(+to + 1).toISOString())),
        readRows(options => supabase.from('ad_spend_daily').select('platform, campaign_key, campaign_name, date, spend, clicks, impressions, source', options)
          .eq('account_id', acc).gte('date', ymd(from)).lte('date', ymd(to))),
        readRows(options => supabase.from('users').select('id, name, role', options).eq('account_id', acc)),
      ]);

      if (settings.error) throw settings.error;
      const { data: s } = settings;
      const { rows: leads } = leadPage;
      const { rows: spendRows } = spendPage;
      const { rows: users } = team;
      const won = new Set(s?.won_statuses || ['Closed', 'Won']);
      const qualified = new Set([...(s?.qualified_statuses || ['In Progress']), ...won]);
      const lost = new Set(s?.lost_statuses || ['Lost']);
      const isWon = (l) => won.has(l.status) || !!l.won_at;

      const blank = (key, label, platform) => ({
        key, label, platform, leads: 0, contacted: 0, qualified: 0, won: 0, lost: 0, revenue: 0,
        spend: 0, clicks: 0, impressions: 0, _respSum: 0, _respN: 0,
      });
      const camps = new Map();
      const sources = new Map();
      const reps = new Map();
      const days = new Map();
      const dayRow = (d) => { if (!days.has(d)) days.set(d, { date: d, leads: 0, won: 0, spend: 0 }); return days.get(d); };

      const add = (m, l) => {
        m.leads++;
        if (l.first_response_at) {
          m.contacted++;
          const mins = (new Date(l.first_response_at) - new Date(l.created_at)) / 60000;
          if (mins >= 0) { m._respSum += mins; m._respN++; }
        }
        if (qualified.has(l.status) || isWon(l)) m.qualified++;
        if (isWon(l)) { m.won++; m.revenue += Number(l.deal_value || 0); }
        if (lost.has(l.status)) m.lost++;
      };

      const statuses = new Map();
      let hot = 0;
      for (const l of leads) {
        if (dashboard) {
          const status = l.status || 'New';
          statuses.set(status, (statuses.get(status) || 0) + 1);
          if (status === 'New' && l.priority === 'high') hot++;
        }
        const key = campaignKeyOf(l);
        if (!camps.has(key)) {
          const label = l.ad_campaign_name || (l.ad_campaign_id ? `Campaign ${l.ad_campaign_id}` : l.source || 'Unknown');
          camps.set(key, blank(key, label, l.ad_platform || (key.startsWith('source:') ? null : 'other')));
        }
        add(camps.get(key), l);

        const src = l.source || 'Unknown';
        if (!sources.has(src)) sources.set(src, blank(src, src, null));
        add(sources.get(src), l);

        const rep = l.assigned_to || 'unassigned';
        if (!reps.has(rep)) reps.set(rep, { ...blank(rep, '', null), onTime: 0, slaTracked: 0 });
        const r = reps.get(rep);
        add(r, l);
        if (l.sla_due_at) {
          r.slaTracked++;
          if (l.first_response_at && new Date(l.first_response_at) <= new Date(l.sla_due_at)) r.onTime++;
        }

        const d = dayRow(ymd(l.created_at));
        d.leads++;
        if (isWon(l)) d.won++;
      }

      for (const row of spendRows) {
        const key = row.source === 'manual' ? row.campaign_key : `${row.platform}:${row.campaign_key}`;
        if (!camps.has(key)) camps.set(key, blank(key, row.campaign_name || row.campaign_key, row.platform));
        const c = camps.get(key);
        if (row.campaign_name && c.label.startsWith('Campaign ')) c.label = row.campaign_name;
        c.spend += Number(row.spend || 0);
        c.clicks += Number(row.clicks || 0);
        c.impressions += Number(row.impressions || 0);
        dayRow(row.date).spend += Number(row.spend || 0);
      }

      const finish = (m) => {
        const { _respSum, _respN, ...rest } = m;
        return {
          ...rest,
          platformLabel: PLATFORM_LABEL[m.platform] || null,
          spend: r2(m.spend), revenue: r2(m.revenue),
          cpl: m.spend && m.leads ? r2(m.spend / m.leads) : null,
          costPerQualified: m.spend && m.qualified ? r2(m.spend / m.qualified) : null,
          costPerWon: m.spend && m.won ? r2(m.spend / m.won) : null,
          roas: m.spend ? r2(m.revenue / m.spend) : null,
          conversionRate: m.leads ? r2((m.won / m.leads) * 100) : null,
          contactRate: m.leads ? r2((m.contacted / m.leads) * 100) : null,
          avgResponseMinutes: _respN ? Math.round(_respSum / _respN) : null,
        };
      };

      const totals = finish([...camps.values()].reduce((t, c) => {
        for (const k of ['leads', 'contacted', 'qualified', 'won', 'lost', 'revenue', 'spend', 'clicks', 'impressions', '_respSum', '_respN']) t[k] += c[k];
        return t;
      }, blank('total', 'All', null)));

      const nameOf = new Map((users || []).map(u => [u.id, u]));
      const leaderboard = [...reps.values()].map(r => {
        const f = finish(r);
        const u = nameOf.get(r.key);
        return {
          ...f, userId: r.key === 'unassigned' ? null : r.key,
          name: r.key === 'unassigned' ? 'Unassigned' : (u?.name || 'Former member'),
          role: u?.role === 'admin' ? 'Manager' : u ? 'Employee' : null,
          onTimeRate: r.slaTracked ? r2((r.onTime / r.slaTracked) * 100) : null,
        };
      }).sort((a, b) => b.won - a.won || b.revenue - a.revenue || b.leads - a.leads);

      // Continuous daily series so gaps show as zero rather than disappearing.
      const daily = [];
      for (let t = Date.parse(ymd(from)); t <= Date.parse(ymd(to)); t += DAY) {
        const d = ymd(t);
        const row = days.get(d) || { date: d, leads: 0, won: 0, spend: 0 };
        daily.push({ ...row, spend: r2(row.spend) });
      }

      res.json({
        ...(dashboard && {
          hot,
          statuses: Array.from(statuses, ([label, value]) => ({ label, value })).sort((a,b) => b.value - a.value),
          recent: leads.sort((a,b) => Date.parse(b.created_at) - Date.parse(a.created_at)).slice(0, 10)
            .map(({ id, name, source, status, priority, deal_value, created_at }) =>
              ({ id, name, source, status, priority, deal_value, created_at })),
        }),
        range: { from: ymd(from), to: ymd(to) },
        currency: s?.meta_ad_currency || s?.currency || 'INR',
        totals,
        funnel: [
          { stage: 'Leads', count: totals.leads },
          { stage: 'Contacted', count: totals.contacted },
          { stage: 'Qualified', count: totals.qualified },
          { stage: 'Won', count: totals.won },
        ],
        campaigns: [...camps.values()].map(finish).sort((a, b) => b.spend - a.spend || b.leads - a.leads),
        sources: [...sources.values()].map(finish).sort((a, b) => b.leads - a.leads),
        leaderboard,
        daily,
        truncated: leadPage.truncated || spendPage.truncated || team.truncated,
      });
    } catch (e) { res.status(e.status || 500).json({ message: safe(e) }); }
  });

  // ─── Manual spend (Google, print, influencers, anything not synced) ────────
  // Spread a total over a date range so partial-range reports stay accurate.
  router.post('/api/marketing/spend', auth, adminOnly, async (req, res) => {
    try {
      const { campaignKey, campaignName, platform = 'other', from, to, amount } = req.body;
      const total = Number(amount);
      if (!campaignKey?.trim() && !campaignName?.trim()) return res.status(400).json({ message: 'Choose or name a campaign.' });
      if (!['meta', 'google', 'other'].includes(platform)) return res.status(400).json({ message: 'Invalid platform.' });
      if (!Number.isFinite(total) || total <= 0 || total > 1e9) return res.status(400).json({ message: 'Enter a positive amount.' });
      const { from: f, to: t } = parseRange({ from, to });
      const n = Math.round((Date.parse(ymd(t)) - Date.parse(ymd(f))) / DAY) + 1;
      if (n > 366) return res.status(400).json({ message: 'Spread spend over 366 days or less.' });

      const key = campaignKey?.trim() || `${platform}:name:${campaignName.trim().toLowerCase()}`;
      const per = Math.floor((total / n) * 100) / 100;
      const rows = [];
      for (let i = 0; i < n; i++) {
        rows.push({
          account_id: req.user.accountId, platform, source: 'manual', campaign_key: key,
          campaign_name: (campaignName || '').trim() || null, date: ymd(Date.parse(ymd(f)) + i * DAY),
          // last day absorbs rounding so the total is exact
          spend: i === n - 1 ? r2(total - per * (n - 1)) : per, updated_at: new Date().toISOString(),
        });
      }
      const { error } = await supabase.from('ad_spend_daily').upsert(rows, { onConflict: 'account_id,platform,campaign_key,date' });
      if (error) throw error;
      res.status(201).json({ message: `Recorded ${total} over ${n} day${n === 1 ? '' : 's'}.` });
    } catch (e) { res.status(e.status || 500).json({ message: safe(e) }); }
  });

  router.delete('/api/marketing/spend', auth, adminOnly, async (req, res) => {
    try {
      const { campaignKey, from, to } = req.query;
      if (!campaignKey) return res.status(400).json({ message: 'campaignKey is required.' });
      const { from: f, to: t } = parseRange({ from, to });
      const { error } = await supabase.from('ad_spend_daily').delete()
        .eq('account_id', req.user.accountId).eq('source', 'manual').eq('campaign_key', campaignKey)
        .gte('date', ymd(f)).lte('date', ymd(t));
      if (error) throw error;
      res.json({ message: 'Manual spend removed for that range.' });
    } catch (e) { res.status(e.status || 500).json({ message: safe(e) }); }
  });

  // ─── Funnel definition ─────────────────────────────────────────────────────
  router.get('/api/settings/funnel', auth, adminOnly, async (req, res) => {
    try {
      const { data } = await supabase.from('settings')
        .select('custom_statuses, qualified_statuses, won_statuses, lost_statuses').eq('account_id', req.user.accountId).single();
      res.json({
        statuses: data?.custom_statuses || ['New', 'Contacted', 'In Progress', 'Closed', 'Lost'],
        qualified: data?.qualified_statuses || [], won: data?.won_statuses || [], lost: data?.lost_statuses || [],
      });
    } catch (e) { res.status(500).json({ message: safe(e) }); }
  });

  router.post('/api/settings/funnel', auth, adminOnly, async (req, res) => {
    try {
      const clean = (a) => (Array.isArray(a) ? [...new Set(a.map(String).map(x => x.slice(0, 60)))].slice(0, 30) : []);
      const { qualified, won, lost } = { qualified: clean(req.body.qualified), won: clean(req.body.won), lost: clean(req.body.lost) };
      if (!won.length) return res.status(400).json({ message: 'Pick at least one “won” status.' });
      if (won.some(w => lost.includes(w))) return res.status(400).json({ message: 'A status cannot be both won and lost.' });
      const { error } = await supabase.from('settings')
        .update({ qualified_statuses: qualified, won_statuses: won, lost_statuses: lost }).eq('account_id', req.user.accountId);
      if (error) throw error;
      res.json({ message: 'Funnel saved.' });
    } catch (e) { res.status(500).json({ message: safe(e) }); }
  });

  // ─── Meta ad account + spend sync ──────────────────────────────────────────
  router.get('/api/meta/ad-accounts', auth, adminOnly, async (req, res) => {
    try {
      const { data: s } = await supabase.from('settings')
        .select('meta_access_token, meta_ad_account_id, meta_spend_synced_at, meta_spend_error').eq('account_id', req.user.accountId).single();
      if (!s?.meta_access_token) return res.status(401).json({ message: 'Connect Facebook first.' });
      res.json({
        accounts: await listAdAccounts(dec(s.meta_access_token)),
        selected: s.meta_ad_account_id, syncedAt: s.meta_spend_synced_at, error: s.meta_spend_error,
      });
    } catch (e) { res.status(e.status || 500).json({ message: e.status ? `${e.message} Reconnect Facebook to grant ad access.` : safe(e) }); }
  });

  router.post('/api/meta/ad-account', auth, adminOnly, async (req, res) => {
    try {
      const { data: s } = await supabase.from('settings').select('meta_access_token').eq('account_id', req.user.accountId).single();
      const acct = (await listAdAccounts(dec(s?.meta_access_token))).find(a => a.id === req.body.adAccountId);
      if (!acct) return res.status(404).json({ message: 'Ad account not found for this Facebook login.' });
      await supabase.from('settings').update({ meta_ad_account_id: acct.id, meta_ad_currency: acct.currency, meta_spend_synced_at: null })
        .eq('account_id', req.user.accountId);
      const result = await syncMetaSpend(req.user.accountId);
      res.json({ message: `Connected ${acct.name}. Imported ${result.rows} days of campaign spend.` });
    } catch (e) { res.status(e.status || 500).json({ message: safe(e) }); }
  });

  router.post('/api/meta/spend/sync', auth, adminOnly, async (req, res) => {
    try {
      const result = await syncMetaSpend(req.user.accountId);
      res.json({ message: `Synced ${result.rows} campaign-days.` });
    } catch (e) { res.status(e.status || 500).json({ message: safe(e) }); }
  });

  // ─── Conversions API for CRM ───────────────────────────────────────────────
  router.get('/api/settings/capi', auth, adminOnly, async (req, res) => {
    try {
      const acc = req.user.accountId;
      const since = new Date(Date.now() - 7 * DAY).toISOString();
      const count = (status) => supabase.from('capi_events').select('*', { count: 'exact', head: true })
        .eq('account_id', acc).eq('status', status).gte('created_at', since);
      const [{ data: s }, sent, failed, pending, { data: lastErr }] = await Promise.all([
        supabase.from('settings').select('capi_enabled, capi_dataset_id, capi_access_token').eq('account_id', acc).single(),
        count('sent'), count('failed'), count('pending'),
        supabase.from('capi_events').select('last_error, created_at').eq('account_id', acc).not('last_error', 'is', null)
          .order('created_at', { ascending: false }).limit(1),
      ]);
      res.json({
        enabled: !!s?.capi_enabled, datasetId: s?.capi_dataset_id || '', hasToken: !!s?.capi_access_token,
        last7Days: { sent: sent.count || 0, failed: failed.count || 0, pending: pending.count || 0 },
        lastError: lastErr?.[0]?.last_error || null,
      });
    } catch (e) { res.status(500).json({ message: safe(e) }); }
  });

  router.post('/api/settings/capi', auth, adminOnly, async (req, res) => {
    try {
      const { enabled, datasetId, accessToken } = req.body;
      const { data: cur } = await supabase.from('settings').select('capi_access_token').eq('account_id', req.user.accountId).single();
      const token = accessToken?.trim() || dec(cur?.capi_access_token);
      const id = String(datasetId || '').trim();

      if (enabled) {
        if (!/^\d{5,25}$/.test(id) || !token) return res.status(400).json({ message: 'Dataset ID and access token are required.' });
        // Prove the dataset + token work before turning it on.
        const r = await fetch(`${graphUrl()}/${id}?fields=id,name`, { headers: { Authorization: `Bearer ${token}` } });
        const j = await r.json().catch(() => ({}));
        if (!r.ok || j.error) return res.status(400).json({ message: `Meta rejected this dataset/token: ${j.error?.message || r.status}` });
      }

      const patch = { capi_enabled: !!enabled, capi_dataset_id: id || null };
      if (accessToken?.trim()) patch.capi_access_token = enc(accessToken.trim());
      const { error } = await supabase.from('settings').update(patch).eq('account_id', req.user.accountId);
      if (error) throw error;
      res.json({ message: enabled ? 'Conversions API is on. Stage changes on Meta leads will be sent to Meta.' : 'Conversions API is off.' });
    } catch (e) { res.status(500).json({ message: safe(e) }); }
  });

  return router;
}
