import { Router } from 'express';
import supabase from '../config/supabaseClient.js';
import { auth } from '../middleware/auth.js';
import { adminOnly, agentOnly } from '../middleware/role.js';
import { leadScopeFilter, employeeVisibility } from '../middleware/leadAccess.js';
import { renderVars, sendRaw } from '../services/email.js';
import { getWhatsAppConfig, isConfigured, normalizePhone, getTemplate, templatePlan } from '../services/whatsapp.js';
import { notify } from '../services/notify.js';
import { clearCampaignCache } from '../services/campaigns.js';
import {
  campaignLeads, reachedLeadIds, startSend, cancelSend, sendActive, waLink, smsLink, toVCard, EMAIL_DEFAULTS,
} from '../services/campaignSend.js';

// A campaign is created with just a name. Everything else — details, leads, the team
// that works them, and every channel — is managed inside it through these routes.

// Sync scope function for campaignLeads from the employee visibility rule.
const scopeFor = async (req) => { const f = await leadScopeFilter(req); return f ? (q) => q.or(f) : undefined; };
const safe = (e) => (process.env.NODE_ENV === 'production' && !e.status ? 'An unexpected error occurred.' : e.message);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const STATUSES = ['Draft', 'Active', 'Paused', 'Ended'];
const LEAD_STATUSES = ['New', 'Contacted', 'In Progress', 'Closed', 'Won', 'Lost'];
const AUTOMATED = ['email', 'whatsapp_api'];
const MANUAL = ['whatsapp_manual', 'sms_manual'];
const CHUNK = 200; // ids per .in() filter, keeps URLs short

const chunks = (arr, n = CHUNK) => Array.from({ length: Math.ceil(arr.length / n) }, (_, i) => arr.slice(i * n, i * n + n));
const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const dateOrNull = (v) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
const ids = (v) => (Array.isArray(v) ? [...new Set(v.filter(x => typeof x === 'string' && UUID.test(x)))] : []);

const cleanFilter = (f = {}) => ({
  statuses: Array.isArray(f.statuses) ? f.statuses.filter(s => LEAD_STATUSES.includes(s)) : [],
  assigned: f.assigned === 'unassigned' || f.assigned === 'any' || UUID.test(f.assigned || '') ? f.assigned : 'any',
});

const cleanContent = (c = {}) => {
  const out = {};
  if (c.email) out.email = { subject: str(c.email.subject, 250), body: str(c.email.body, 20000) };
  if (c.whatsapp) out.whatsapp = { text: str(c.whatsapp.text, 4000), link: str(c.whatsapp.link, 500), templateName: str(c.whatsapp.templateName, 200) };
  if (c.sms) out.sms = { text: str(c.sms.text, 1000) };
  return out;
};

export default function campaignRoutes({ recomputeAgentPerformance, resolveAgentNames }) {
  const router = Router();

  const loadCampaign = async (req, res) => {
    if (!UUID.test(req.params.id || '')) { res.status(404).json({ message: 'Campaign not found.' }); return null; }
    const { data } = await supabase.from('campaigns').select('*')
      .eq('id', req.params.id).eq('account_id', req.user.accountId).maybeSingle();
    if (!data) { res.status(404).json({ message: 'Campaign not found.' }); return null; }
    return data;
  };

  const loadSend = async (req, res) => {
    if (!UUID.test(req.params.sid || '')) { res.status(404).json({ message: 'Send not found.' }); return null; }
    const { data } = await supabase.from('campaign_sends').select('*')
      .eq('id', req.params.sid).eq('account_id', req.user.accountId).maybeSingle();
    if (!data) { res.status(404).json({ message: 'Send not found.' }); return null; }
    return data;
  };

  const leadCount = async (accountId, campaignId) => {
    const { count } = await supabase.from('leads').select('id', { count: 'exact', head: true })
      .eq('account_id', accountId).eq('crm_campaign_id', campaignId);
    return count || 0;
  };

  // ─── CRUD ────────────────────────────────────────────────────────────────
  router.get('/api/campaigns', auth, agentOnly, async (req, res) => {
    try {
      const { data, error } = await supabase.from('campaigns').select('*')
        .eq('account_id', req.user.accountId).order('created_at', { ascending: false });
      if (error) throw error;
      const counts = await Promise.all((data || []).map(c => leadCount(req.user.accountId, c.id)));
      res.json((data || []).map((c, i) => ({ ...c, lead_count: counts[i] })));
    } catch (e) { res.status(500).json({ message: safe(e) }); }
  });

  // Only a name is needed; everything else is filled in later inside the campaign.
  router.post('/api/campaigns', auth, adminOnly, async (req, res) => {
    try {
      const name = str(req.body.name, 200);
      if (!name) return res.status(400).json({ message: 'Campaign name is required.' });
      const { data, error } = await supabase.from('campaigns').insert([{
        account_id: req.user.accountId, name, type: null, status: 'Draft',
        description: str(req.body.description, 2000) || null,
      }]).select().single();
      if (error) throw error;
      res.status(201).json({ ...data, lead_count: 0 });
    } catch (e) { res.status(500).json({ message: safe(e) }); }
  });

  router.get('/api/campaigns/:id', auth, agentOnly, async (req, res) => {
    try {
      const c = await loadCampaign(req, res);
      if (c) res.json({ ...c, lead_count: await leadCount(req.user.accountId, c.id) });
    } catch (e) { res.status(500).json({ message: safe(e) }); }
  });

  router.patch('/api/campaigns/:id', auth, adminOnly, async (req, res) => {
    try {
      const c = await loadCampaign(req, res);
      if (!c) return;
      const b = req.body || {};
      const p = {};
      if (b.name !== undefined) {
        p.name = str(b.name, 200);
        if (!p.name) return res.status(400).json({ message: 'Campaign name cannot be empty.' });
      }
      if (b.description !== undefined) p.description = str(b.description, 2000) || null;
      if (b.status !== undefined) {
        if (!STATUSES.includes(b.status)) return res.status(400).json({ message: 'Invalid status.' });
        p.status = b.status;
      }
      if (b.source !== undefined) p.source = str(b.source, 100) || null;
      if (b.start_date !== undefined) p.start_date = dateOrNull(b.start_date);
      if (b.end_date !== undefined) p.end_date = dateOrNull(b.end_date);
      if (p.start_date && p.end_date && p.end_date < p.start_date) return res.status(400).json({ message: 'End date is before the start date.' });
      if (b.budget !== undefined) {
        const n = b.budget === '' || b.budget === null ? null : Number(b.budget);
        if (n !== null && (!Number.isFinite(n) || n < 0)) return res.status(400).json({ message: 'Budget must be a positive number.' });
        p.budget = n;
      }
      if (b.team !== undefined) {
        const team = ids(b.team);
        if (team.length) {
          const { data: users } = await supabase.from('users').select('id').eq('account_id', req.user.accountId).in('id', team);
          const valid = new Set((users || []).map(u => u.id));
          p.team = team.filter(id => valid.has(id));
        } else p.team = [];
      }
      if (b.content !== undefined) p.content = { ...(c.content || {}), ...cleanContent(b.content) };
      if (!Object.keys(p).length) return res.status(400).json({ message: 'Nothing to update.' });
      p.updated_at = new Date().toISOString();

      const { data, error } = await supabase.from('campaigns').update(p)
        .eq('id', c.id).eq('account_id', req.user.accountId).select().single();
      if (error) throw error;
      clearCampaignCache(req.user.accountId);
      res.json({ ...data, lead_count: await leadCount(req.user.accountId, c.id) });
    } catch (e) { res.status(500).json({ message: safe(e) }); }
  });

  // Kept for older clients; same as PATCH { status }.
  router.post('/api/campaigns/:id/status', auth, adminOnly, async (req, res) => {
    try {
      if (!STATUSES.includes(req.body?.status)) return res.status(400).json({ message: 'Invalid status. Use: Draft, Active, Paused, or Ended.' });
      const { data, error } = await supabase.from('campaigns')
        .update({ status: req.body.status, updated_at: new Date().toISOString() })
        .eq('id', req.params.id).eq('account_id', req.user.accountId).select().maybeSingle();
      if (error) throw error;
      if (!data) return res.status(404).json({ message: 'Campaign not found.' });
      clearCampaignCache(req.user.accountId);
      res.json(data);
    } catch (e) { res.status(500).json({ message: safe(e) }); }
  });

  // Leads stay in the CRM; they just stop belonging to the campaign.
  router.delete('/api/campaigns/:id', auth, adminOnly, async (req, res) => {
    try {
      const c = await loadCampaign(req, res);
      if (!c) return;
      const { error } = await supabase.from('campaigns').delete().eq('id', c.id).eq('account_id', req.user.accountId);
      if (error) throw error;
      clearCampaignCache(req.user.accountId);
      res.json({ message: 'Campaign deleted. Its leads are still in your CRM.' });
    } catch (e) { res.status(500).json({ message: safe(e) }); }
  });

  // ─── Summary: everything the overview needs in one call ───────────────────
  router.get('/api/campaigns/:id/summary', auth, agentOnly, async (req, res) => {
    try {
      const c = await loadCampaign(req, res);
      if (!c) return;
      const leads = await campaignLeads(req.user.accountId, c.id, {
        columns: 'id, status, assigned_to, email, phone, email_opt_out, whatsapp_opt_out, deal_value',
        scope: await scopeFor(req),
      });
      const byStatus = {};
      const byAgent = {};
      let unassigned = 0, emailable = 0, whatsappable = 0, wonValue = 0;
      for (const l of leads) {
        byStatus[l.status || 'New'] = (byStatus[l.status || 'New'] || 0) + 1;
        if (l.assigned_to) byAgent[l.assigned_to] = (byAgent[l.assigned_to] || 0) + 1; else unassigned++;
        if (l.email && !l.email_opt_out) emailable++;
        if (normalizePhone(l.phone) && !l.whatsapp_opt_out) whatsappable++;
        if (['Closed', 'Won'].includes(l.status)) wonValue += Number(l.deal_value) || 0;
      }
      const names = await resolveAgentNames(req.user.accountId, Object.keys(byAgent));
      const { data: sends } = await supabase.from('campaign_sends')
        .select('id, channel, status, subject, total, sent, failed, skipped, last_error, created_at, finished_at')
        .eq('campaign_id', c.id).eq('account_id', req.user.accountId)
        .order('created_at', { ascending: false }).limit(30);
      const wa = await getWhatsAppConfig(req.user.accountId).catch(() => null);
      res.json({
        total: leads.length, unassigned, emailable, whatsappable, withPhone: leads.filter(l => normalizePhone(l.phone)).length,
        won: (byStatus.Closed || 0) + (byStatus.Won || 0), wonValue, byStatus,
        byAgent: Object.entries(byAgent).map(([id, count]) => ({ id, name: names[id] || 'Unknown', count })).sort((a, b) => b.count - a.count),
        sends: sends || [],
        whatsappApi: isConfigured(wa),
        emailDefaults: EMAIL_DEFAULTS(),
      });
    } catch (e) { res.status(500).json({ message: safe(e) }); }
  });

  // ─── Membership ──────────────────────────────────────────────────────────
  router.post('/api/campaigns/:id/leads', auth, adminOnly, async (req, res) => {
    try {
      const c = await loadCampaign(req, res);
      if (!c) return;
      const leadIds = ids(req.body.leadIds);
      if (!leadIds.length) return res.status(400).json({ message: 'Choose at least one lead.' });
      let added = 0;
      for (const part of chunks(leadIds)) {
        const { data, error } = await supabase.from('leads').update({ crm_campaign_id: c.id })
          .eq('account_id', req.user.accountId).in('id', part).select('id');
        if (error) throw error;
        added += data?.length || 0;
      }
      res.json({ added, message: `${added} lead${added === 1 ? '' : 's'} added to the campaign.` });
    } catch (e) { res.status(500).json({ message: safe(e) }); }
  });

  router.post('/api/campaigns/:id/leads/remove', auth, adminOnly, async (req, res) => {
    try {
      const c = await loadCampaign(req, res);
      if (!c) return;
      const leadIds = ids(req.body.leadIds);
      if (!leadIds.length) return res.status(400).json({ message: 'Choose at least one lead.' });
      let removed = 0;
      for (const part of chunks(leadIds)) {
        const { data, error } = await supabase.from('leads').update({ crm_campaign_id: null })
          .eq('account_id', req.user.accountId).eq('crm_campaign_id', c.id).in('id', part).select('id');
        if (error) throw error;
        removed += data?.length || 0;
      }
      res.json({ removed, message: `${removed} lead${removed === 1 ? '' : 's'} removed from the campaign (still in your CRM).` });
    } catch (e) { res.status(500).json({ message: safe(e) }); }
  });

  // Pull in existing leads by source; leads already in another campaign are left alone.
  router.post('/api/campaigns/:id/leads/by-source', auth, adminOnly, async (req, res) => {
    try {
      const c = await loadCampaign(req, res);
      if (!c) return;
      const source = str(req.body.source, 100);
      if (!source) return res.status(400).json({ message: 'Choose a source.' });
      const { data, error } = await supabase.from('leads').update({ crm_campaign_id: c.id })
        .eq('account_id', req.user.accountId).is('crm_campaign_id', null).ilike('source', source.replace(/[%_]/g, '\\$&'))
        .select('id');
      if (error) throw error;
      const added = data?.length || 0;
      res.json({ added, message: added ? `${added} "${source}" lead${added === 1 ? '' : 's'} added.` : `No unlinked "${source}" leads found.` });
    } catch (e) { res.status(500).json({ message: safe(e) }); }
  });

  // ─── Assignment: share leads evenly across the chosen team ───────────────
  router.post('/api/campaigns/:id/distribute', auth, adminOnly, async (req, res) => {
    try {
      const c = await loadCampaign(req, res);
      if (!c) return;
      const wanted = ids(req.body.agentIds).length ? ids(req.body.agentIds) : (c.team || []);
      if (!wanted.length) return res.status(400).json({ message: 'Choose who should get the leads.' });
      const { data: users } = await supabase.from('users').select('id, name')
        .eq('account_id', req.user.accountId).eq('is_active', true).in('id', wanted);
      const agents = (users || []).map(u => u.id);
      if (!agents.length) return res.status(400).json({ message: 'None of the chosen people are active in your team.' });
      const onlyUnassigned = req.body.onlyUnassigned !== false;

      const all = await campaignLeads(req.user.accountId, c.id, { columns: 'id, assigned_to, created_at' });
      const pool = all.filter(l => (onlyUnassigned ? !l.assigned_to : true))
        .sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)));
      if (!pool.length) return res.json({ assigned: 0, perAgent: [], message: 'Every lead in this campaign already has an owner.' });

      // Start from what each person already holds in this campaign, then always give the
      // next lead to whoever has the fewest, so the split ends up even.
      const load = Object.fromEntries(agents.map(a => [a, 0]));
      if (onlyUnassigned) all.forEach(l => { if (l.assigned_to in load) load[l.assigned_to]++; });
      const plan = Object.fromEntries(agents.map(a => [a, []]));
      for (const l of pool) {
        const a = agents.reduce((best, x) => (load[x] < load[best] ? x : best), agents[0]);
        plan[a].push(l.id); load[a]++;
      }

      const previous = new Set(pool.map(l => l.assigned_to).filter(Boolean));
      for (const [agent, leadIds] of Object.entries(plan)) {
        for (const part of chunks(leadIds)) {
          const { error } = await supabase.from('leads').update({ assigned_to: agent })
            .eq('account_id', req.user.accountId).in('id', part);
          if (error) throw error;
          await supabase.from('lead_activities').insert(part.map(id => ({
            account_id: req.user.accountId, lead_id: id, type: 'assigned',
            metadata: { to: agent, by: req.user._id, campaign: c.id },
          })));
        }
      }
      await Promise.all([...new Set([...agents, ...previous])].map(u => recomputeAgentPerformance(req.user.accountId, u)));
      const names = Object.fromEntries((users || []).map(u => [u.id, u.name]));
      for (const [agent, leadIds] of Object.entries(plan)) {
        if (leadIds.length && agent !== req.user._id) {
          notify(req.user.accountId, agent, { type: 'lead_assigned', title: `${leadIds.length} lead${leadIds.length === 1 ? '' : 's'} from "${c.name}" assigned to you` });
        }
      }
      const perAgent = agents.map(a => ({ id: a, name: names[a], count: plan[a].length }));
      res.json({ assigned: pool.length, perAgent, message: `${pool.length} lead${pool.length === 1 ? '' : 's'} shared between ${agents.length} ${agents.length === 1 ? 'person' : 'people'}.` });
    } catch (e) { res.status(500).json({ message: safe(e) }); }
  });

  // ─── Sending ─────────────────────────────────────────────────────────────
  router.post('/api/campaigns/:id/test-email', auth, adminOnly, async (req, res) => {
    try {
      const c = await loadCampaign(req, res);
      if (!c) return;
      const subject = str(req.body.subject, 250), body = str(req.body.body, 20000);
      if (!subject || !body) return res.status(400).json({ message: 'Write a subject and a message first.' });
      const { data: me } = await supabase.from('users').select('name, email').eq('id', req.user._id).single();
      if (!me?.email) return res.status(400).json({ message: 'Your profile has no email address.' });
      const sample = { name: me.name || 'there', company_name: 'Sample Company', source: c.source || 'Website' };
      await sendRaw(req.user.accountId, {
        to: me.email, subject: `[Test] ${renderVars(subject, sample)}`, text: renderVars(body, sample),
      });
      res.json({ message: `Test email sent to ${me.email}.` });
    } catch (e) { res.status(e.status || 500).json({ message: e.status ? e.message : `Could not send: ${e.message}` }); }
  });

  // Preview how many leads a send would reach, without sending.
  router.post('/api/campaigns/:id/audience', auth, agentOnly, async (req, res) => {
    try {
      const c = await loadCampaign(req, res);
      if (!c) return;
      const channel = { email: 'email', whatsapp_api: 'whatsapp', whatsapp_manual: 'whatsapp', sms_manual: 'sms' }[req.body.channel];
      if (!channel) return res.status(400).json({ message: 'Unknown channel.' });
      const leads = await campaignLeads(req.user.accountId, c.id, {
        columns: 'id, phone', filter: cleanFilter(req.body.filter), channel,
        scope: await scopeFor(req),
      });
      res.json({ count: channel === 'email' ? leads.length : leads.filter(l => normalizePhone(l.phone)).length });
    } catch (e) { res.status(500).json({ message: safe(e) }); }
  });

  router.post('/api/campaigns/:id/sends', auth, adminOnly, async (req, res) => {
    try {
      const c = await loadCampaign(req, res);
      if (!c) return;
      const b = req.body || {};
      const channel = b.channel;
      if (![...AUTOMATED, ...MANUAL].includes(channel)) return res.status(400).json({ message: 'Unknown channel.' });
      const filter = cleanFilter(b.filter);
      const subject = str(b.subject, 250);
      const content = str(b.content, channel === 'email' ? 20000 : 4000);
      const options = { filter };

      if (channel === 'email' && (!subject || !content)) return res.status(400).json({ message: 'An email needs a subject and a message.' });
      if (channel === 'whatsapp_api') {
        const cfg = await getWhatsAppConfig(req.user.accountId);
        if (!isConfigured(cfg)) return res.status(400).json({ message: 'The WhatsApp Business API is not connected. Connect it in Settings → WhatsApp, or use "Send by hand from your WhatsApp".' });
        const templateName = str(b.templateName, 200);
        if (!templateName && !content) return res.status(400).json({ message: 'Choose an approved template or write a message.' });
        if (templateName) {
          // Check the template as Meta has it now, so a send never starts that would fail for everyone.
          let tpl;
          try { tpl = await getTemplate(cfg, templateName, str(b.language, 20) || null); }
          catch (e) { return res.status(400).json({ message: `Could not load the template from Meta. ${e.message}` }); }
          const plan = templatePlan(tpl);
          if (plan.error) return res.status(400).json({ message: plan.error });
          const raw = b.variables && typeof b.variables === 'object' ? b.variables : {};
          const values = Object.fromEntries(plan.vars.map(v => [v.key, str(raw[v.key], 1000)]));
          const missing = plan.vars.filter(v => !values[v.key]);
          if (missing.length) return res.status(400).json({ message: `Fill in every template variable: ${missing.map(v => v.label).join(', ')}.` });
          const media = plan.vars.find(v => v.media);
          if (media && !/^https:\/\/\S+$/i.test(values[media.key])) return res.status(400).json({ message: `The header ${media.media} must be a public https:// link.` });
          options.template = { plan, values };
          options.templateName = plan.name;
          options.language = plan.language;
        }
      }
      if (MANUAL.includes(channel) && !content) return res.status(400).json({ message: 'Write the message first.' });
      if (b.perMinute !== undefined && channel === 'email') {
        const n = Number(b.perMinute);
        if (Number.isFinite(n) && n >= 0) options.perMinute = Math.min(n, 6000);
      }

      if (AUTOMATED.includes(channel)) {
        const { data: busy, error: busyError } = await supabase.from('campaign_sends').select('id')
          .eq('campaign_id', c.id).eq('channel', channel).in('status', ['queued', 'running']).limit(1);
        if (busyError) throw busyError;
        if (busy?.length) return res.status(409).json({ message: 'A send on this channel is already running for this campaign.' });
      }

      const ch = channel === 'email' ? 'email' : channel === 'sms_manual' ? 'sms' : 'whatsapp';
      const audience = await campaignLeads(req.user.accountId, c.id, { columns: 'id, phone', filter, channel: ch });
      const total = ch === 'email' ? audience.length : audience.filter(l => normalizePhone(l.phone)).length;
      if (!total) return res.status(400).json({ message: ch === 'email' ? 'No leads in this campaign have an email address (or they all unsubscribed).' : 'No leads in this campaign have a valid phone number.' });

      const { data: send, error } = await supabase.from('campaign_sends').insert([{
        account_id: req.user.accountId, campaign_id: c.id, channel,
        status: MANUAL.includes(channel) ? 'open' : 'queued',
        subject: subject || null, content: content || null, options, total, created_by: req.user._id,
        ...(MANUAL.includes(channel) ? { started_at: new Date().toISOString() } : {}),
      }]).select().single();
      if (error?.code === '23505') return res.status(409).json({ message: 'There is already an active send on this channel.' });
      if (error) throw error;

      // Keep the latest message as the campaign's saved draft for that channel.
      const draft = channel === 'email' ? { email: { subject, body: content } }
        : channel === 'sms_manual' ? { sms: { text: content } }
          : { whatsapp: { text: content || (c.content?.whatsapp?.text || ''), templateName: options.templateName || '' } };
      await supabase.from('campaigns').update({ content: { ...(c.content || {}), ...cleanContent(draft) }, updated_at: new Date().toISOString() }).eq('id', c.id);

      if (AUTOMATED.includes(channel)) startSend(send.id);
      res.status(201).json(send);
    } catch (e) { res.status(500).json({ message: safe(e) }); }
  });

  router.get('/api/campaigns/:id/sends', auth, agentOnly, async (req, res) => {
    try {
      if (!UUID.test(req.params.id)) return res.status(404).json({ message: 'Campaign not found.' });
      const { data, error } = await supabase.from('campaign_sends')
        .select('id, channel, status, subject, content, options, total, sent, failed, skipped, last_error, created_at, started_at, finished_at')
        .eq('campaign_id', req.params.id).eq('account_id', req.user.accountId)
        .order('created_at', { ascending: false }).limit(50);
      if (error) throw error;
      res.json(data || []);
    } catch (e) { res.status(500).json({ message: safe(e) }); }
  });

  // Who a send failed for, and why (latest attempt per lead; leads reached since are left out).
  router.get('/api/campaign-sends/:sid/failures', auth, agentOnly, async (req, res) => {
    try {
      const s = await loadSend(req, res);
      if (!s) return;
      const { data, error } = await supabase.from('conversations').select('lead_id, status, error, sent_at')
        .eq('campaign_send_id', s.id).order('sent_at', { ascending: false }).limit(2000);
      if (error) throw error;
      const latest = new Map();
      (data || []).forEach(r => { if (!latest.has(r.lead_id)) latest.set(r.lead_id, r); });
      const failed = [...latest.values()].filter(r => r.status === 'failed').slice(0, 500);
      const names = new Map();
      for (const part of chunks(failed.map(r => r.lead_id))) {
        const { data: leads } = await supabase.from('leads').select('id, name, phone, email').eq('account_id', req.user.accountId).in('id', part);
        (leads || []).forEach(l => names.set(l.id, l));
      }
      res.json(failed.map(r => ({
        leadId: r.lead_id, name: names.get(r.lead_id)?.name || 'Deleted lead',
        contact: names.get(r.lead_id)?.phone || names.get(r.lead_id)?.email || '', error: r.error || 'Unknown error', at: r.sent_at,
      })));
    } catch (e) { res.status(500).json({ message: safe(e) }); }
  });

  router.get('/api/campaign-sends/:sid', auth, agentOnly, async (req, res) => {
    try { const s = await loadSend(req, res); if (s) res.json(s); } catch (e) { res.status(500).json({ message: safe(e) }); }
  });

  router.post('/api/campaign-sends/:sid/cancel', auth, adminOnly, async (req, res) => {
    try {
      const s = await loadSend(req, res);
      if (!s) return;
      if (!['queued', 'running', 'open'].includes(s.status)) return res.status(400).json({ message: 'This send has already finished.' });
      const status = s.status === 'open' ? 'done' : 'cancelled';
      const { data, error } = await supabase.from('campaign_sends').update({ status, finished_at: new Date().toISOString() })
        .eq('account_id', req.user.accountId).eq('id', s.id).eq('status', s.status).select('id').maybeSingle();
      if (error) throw error;
      if (!data) return res.status(409).json({ message: 'Send status changed. Refresh and try again.' });
      cancelSend(s.id);
      res.json({ ...s, status, message: status === 'done' ? 'Queue closed.' : 'Stopping… messages already sent stay sent.' });
    } catch (e) { res.status(500).json({ message: safe(e) }); }
  });

  router.post('/api/campaign-sends/:sid/resume', auth, adminOnly, async (req, res) => {
    try {
      const s = await loadSend(req, res);
      if (!s) return;
      // A finished send with failures can be retried: only leads not reached yet get it.
      const retryable = ['interrupted', 'failed', 'cancelled'].includes(s.status) || (s.status === 'done' && s.failed > 0);
      if (!AUTOMATED.includes(s.channel) || !retryable) {
        return res.status(400).json({ message: 'Only a stopped email or WhatsApp API send, or one with failures, can be resumed.' });
      }
      if (sendActive(s.id)) return res.status(409).json({ message: 'Still stopping. Try again shortly.' });
      const { data, error } = await supabase.from('campaign_sends').update({ status: 'queued', last_error: null, finished_at: null })
        .eq('account_id', req.user.accountId).eq('id', s.id).eq('status', s.status).select('id').maybeSingle();
      if (error?.code === '23505') return res.status(409).json({ message: 'Another send is active on this channel.' });
      if (error) throw error;
      if (!data) return res.status(409).json({ message: 'Send status changed. Refresh and try again.' });
      startSend(s.id);
      res.json({ ...s, status: 'queued', message: 'Resuming. Leads already reached are skipped.' });
    } catch (e) { res.status(500).json({ message: safe(e) }); }
  });

  // ─── Hand-sent WhatsApp / SMS queue ──────────────────────────────────────
  // Employees see the leads assigned to them, so a big list can be split across the team.
  router.get('/api/campaign-sends/:sid/queue', auth, agentOnly, async (req, res) => {
    try {
      const s = await loadSend(req, res);
      if (!s) return;
      if (!MANUAL.includes(s.channel)) return res.status(400).json({ message: 'Not a hand-sent queue.' });
      const ch = s.channel === 'sms_manual' ? 'sms' : 'whatsapp';
      // ?mine=1 → only leads assigned to me, so two people never work the same lead.
      const leads = await campaignLeads(req.user.accountId, s.campaign_id, {
        columns: 'id, name, phone, company_name, source, assigned_to', filter: s.options?.filter, channel: ch,
        scope: req.query.mine === '1' ? (q) => q.eq('assigned_to', req.user._id) : await scopeFor(req),
      });
      const done = await reachedLeadIds(s.id);
      const { data: settings } = await supabase.from('settings').select('company_name').eq('account_id', req.user.accountId).maybeSingle();
      const company = settings?.company_name || '';
      const valid = leads.map(l => ({ ...l, digits: normalizePhone(l.phone) })).filter(l => l.digits);
      const remaining = valid.filter(l => !done.has(l.id));
      const names = await resolveAgentNames(req.user.accountId, remaining.map(l => l.assigned_to));
      const limit = Math.min(Number(req.query.limit) || 200, 500);
      res.json({
        send: s,
        counts: { total: valid.length, done: valid.length - remaining.length, remaining: remaining.length },
        items: remaining.slice(0, limit).map(l => {
          const text = renderVars(s.content, l, company);
          return {
            leadId: l.id, name: l.name, phone: `+${l.digits}`, text,
            assignedTo: l.assigned_to ? names[l.assigned_to] || 'Unknown' : null,
            link: ch === 'sms' ? smsLink(l.digits, text) : waLink(l.digits, text),
          };
        }),
      });
    } catch (e) { res.status(500).json({ message: safe(e) }); }
  });

  // Record that a hand-sent message went out (the person pressed send in their app).
  router.post('/api/campaign-sends/:sid/mark', auth, agentOnly, async (req, res) => {
    try {
      const s = await loadSend(req, res);
      if (!s) return;
      if (!MANUAL.includes(s.channel) || s.status !== 'open') return res.status(400).json({ message: 'This queue is closed.' });
      const leadId = req.body.leadId;
      if (!UUID.test(leadId || '')) return res.status(400).json({ message: 'leadId is required.' });
      const { data: lead } = await supabase.from('leads').select('id, name, company_name, source, assigned_to, crm_campaign_id')
        .eq('id', leadId).eq('account_id', req.user.accountId).maybeSingle();
      if (!lead || lead.crm_campaign_id !== s.campaign_id) return res.status(404).json({ message: 'Lead not in this campaign.' });
      if (req.user.role !== 'admin' && lead.assigned_to && lead.assigned_to !== req.user._id
        && (await employeeVisibility(req.user.accountId)) !== 'all') {
        return res.status(403).json({ message: 'This lead is assigned to someone else.' });
      }
      const { data: dup } = await supabase.from('conversations').select('id')
        .eq('campaign_send_id', s.id).eq('lead_id', lead.id).limit(1);
      if (!dup?.length) {
        const { data: settings } = await supabase.from('settings').select('company_name').eq('account_id', req.user.accountId).maybeSingle();
        const text = renderVars(s.content, lead, settings?.company_name || '');
        const channel = s.channel === 'sms_manual' ? 'sms' : 'whatsapp';
        const now = new Date().toISOString();
        const { error } = await supabase.from('conversations').insert([{
          account_id: req.user.accountId, lead_id: lead.id, channel, direction: 'outbound',
          content: text.slice(0, 4000), status: 'sent', campaign_send_id: s.id, sent_at: now,
        }]);
        if (error) throw error;
        if (channel === 'whatsapp') {
          await supabase.from('chat_messages').insert([{ account_id: req.user.accountId, lead_id: lead.id, user_id: req.user._id, content: text.slice(0, 4000), direction: 'outbound' }]);
        }
        await supabase.from('lead_activities').insert([{ account_id: req.user.accountId, lead_id: lead.id, type: 'message_sent', metadata: { channel, via: 'own_app', by: req.user._id, campaign: s.campaign_id } }]);
        await supabase.from('leads').update({ last_contacted_at: now }).eq('id', lead.id).eq('account_id', req.user.accountId);
      }
      const { count } = await supabase.from('conversations').select('id', { count: 'exact', head: true }).eq('campaign_send_id', s.id);
      await supabase.from('campaign_sends').update({ sent: count || 0 }).eq('id', s.id);
      res.json({ ok: true, sent: count || 0 });
    } catch (e) { res.status(500).json({ message: safe(e) }); }
  });

  // Contacts as a vCard file: import into the phone to build WhatsApp Business broadcast lists.
  router.get('/api/campaigns/:id/contacts.vcf', auth, agentOnly, async (req, res) => {
    try {
      const c = await loadCampaign(req, res);
      if (!c) return;
      const leads = await campaignLeads(req.user.accountId, c.id, {
        columns: 'id, name, phone, email, company_name', channel: 'whatsapp',
        scope: await scopeFor(req),
      });
      const name = c.name.replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-') || 'campaign';
      res.setHeader('Content-Type', 'text/vcard; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${name}-contacts.vcf"`);
      res.send(toVCard(leads));
    } catch (e) { res.status(500).json({ message: safe(e) }); }
  });

  return router;
}
