import { Router } from 'express';
import supabase from '../config/supabaseClient.js';
import { auth } from '../middleware/auth.js';
import { adminOnly } from '../middleware/role.js';
import { leadAccess } from '../middleware/leadAccess.js';
import { validateSteps, enrollLeads } from '../services/sequences.js';
import { estimateWhatsAppCost, loadWaRates } from '../services/waCost.js';
import { verifySmtp, sendRaw, clearSmtpCache } from '../services/email.js';
import { dec, enc } from '../services/secrets.js';

const safe = (e) => (e.status ? e.message : 'An unexpected error occurred.');

const cleanSteps = (steps) => steps.map((s, i) => ({
  id: s.id || `s${i + 1}`,
  channel: s.channel,
  delayMinutes: Number(s.delayMinutes) || 0,
  ...(s.channel === 'whatsapp' ? {
    templateName: s.templateName || null, language: s.language || 'en', category: s.category || null,
    preview: s.preview ? String(s.preview).slice(0, 1000) : null, text: s.text ? String(s.text).slice(0, 4000) : null,
    params: Array.isArray(s.params) ? s.params.slice(0, 10).map(p => String(p).slice(0, 200)) : [],
  } : {}),
  ...(s.channel === 'email' ? { subject: String(s.subject).slice(0, 250), body: String(s.body).slice(0, 10000) } : {}),
  ...(s.channel === 'task' ? { title: String(s.title).slice(0, 200), taskType: s.taskType || 'call' } : {}),
  ...(s.channel === 'status' ? { status: String(s.status).slice(0, 60) } : {}),
  ...(s.channel === 'notify' ? { title: String(s.title).slice(0, 200), notifyWho: s.notifyWho === 'owner' ? 'owner' : 'manager' } : {}),
}));

const readBody = (b) => {
  const out = {};
  if (b.name !== undefined) out.name = String(b.name).trim().slice(0, 120);
  if (b.isActive !== undefined) out.is_active = !!b.isActive;
  if (b.trigger !== undefined) {
    if (!['manual', 'lead_created'].includes(b.trigger)) throw Object.assign(new Error('Invalid trigger.'), { status: 400 });
    out.trigger = b.trigger;
  }
  if (b.triggerSources !== undefined) out.trigger_sources = (Array.isArray(b.triggerSources) ? b.triggerSources : []).map(String).slice(0, 20);
  if (b.stopOnReply !== undefined) out.stop_on_reply = !!b.stopOnReply;
  for (const [k, col] of [['quietStart', 'quiet_start'], ['quietEnd', 'quiet_end']]) {
    if (b[k] !== undefined) {
      const h = Number(b[k]);
      if (!Number.isInteger(h) || h < 0 || h > 23) throw Object.assign(new Error('Quiet hours must be 0–23.'), { status: 400 });
      out[col] = h;
    }
  }
  if (b.skipWeekends !== undefined) out.skip_weekends = !!b.skipWeekends;
  if (b.steps !== undefined) {
    const err = validateSteps(b.steps);
    if (err) throw Object.assign(new Error(err), { status: 400 });
    out.steps = cleanSteps(b.steps);
  }
  return out;
};

// Resolve an audience: explicit lead ids, or a filter.
const audience = async (accountId, { leadIds, filter = {} }) => {
  if (Array.isArray(leadIds) && leadIds.length) {
    const { data } = await supabase.from('leads').select('id, phone, email').eq('account_id', accountId).in('id', leadIds.slice(0, 5000));
    return data || [];
  }
  let q = supabase.from('leads').select('id, phone, email').eq('account_id', accountId).limit(5000);
  if (filter.source) q = q.eq('source', filter.source);
  if (filter.status) q = q.eq('status', filter.status);
  if (filter.campaign && !/^[\w .:-]{1,200}$/.test(filter.campaign)) throw Object.assign(new Error('Invalid campaign filter.'), { status: 400 });
  if (filter.campaign) q = q.or(`ad_campaign_id.eq.${filter.campaign},ad_campaign_name.eq.${filter.campaign}`);
  if (filter.createdFrom) q = q.gte('created_at', filter.createdFrom);
  const { data, error } = await q;
  if (error) throw error;
  return data || [];
};

export default function sequenceRoutes() {
  const router = Router();

  router.get('/api/sequences', auth, adminOnly, async (req, res) => {
    try {
      const { data: seqs, error } = await supabase.from('sequences').select('*').eq('account_id', req.user.accountId).order('created_at', { ascending: false });
      if (error) throw error;
      const { data: ens } = await supabase.from('sequence_enrollments').select('sequence_id, status, stop_reason')
        .eq('account_id', req.user.accountId).limit(50000);
      const stats = {};
      for (const e of ens || []) {
        const s = (stats[e.sequence_id] ||= { active: 0, completed: 0, replied: 0, won: 0, stopped: 0, total: 0 });
        s.total++;
        if (e.status === 'active') s.active++;
        else if (e.status === 'completed') s.completed++;
        else { s.stopped++; if (e.stop_reason === 'replied') s.replied++; if (e.stop_reason === 'won') s.won++; }
      }
      res.json((seqs || []).map(s => ({ ...s, stats: stats[s.id] || { active: 0, completed: 0, replied: 0, won: 0, stopped: 0, total: 0 } })));
    } catch (e) { res.status(500).json({ message: safe(e) }); }
  });

  router.post('/api/sequences', auth, adminOnly, async (req, res) => {
    try {
      const body = readBody({ trigger: 'manual', ...req.body });
      if (!body.name) return res.status(400).json({ message: 'Give the sequence a name.' });
      if (!body.steps) return res.status(400).json({ message: 'Add at least one step.' });
      const { data, error } = await supabase.from('sequences').insert([{ ...body, account_id: req.user.accountId, created_by: req.user._id }]).select().single();
      if (error) throw error;
      res.status(201).json(data);
    } catch (e) { res.status(e.status || 500).json({ message: safe(e) }); }
  });

  router.patch('/api/sequences/:id', auth, adminOnly, async (req, res) => {
    try {
      const body = readBody(req.body);
      body.updated_at = new Date().toISOString();
      const { data, error } = await supabase.from('sequences').update(body).eq('id', req.params.id).eq('account_id', req.user.accountId).select().maybeSingle();
      if (error) throw error;
      if (!data) return res.status(404).json({ message: 'Sequence not found.' });
      res.json(data);
    } catch (e) { res.status(e.status || 500).json({ message: safe(e) }); }
  });

  router.delete('/api/sequences/:id', auth, adminOnly, async (req, res) => {
    try {
      const { data, error } = await supabase.from('sequences').delete().eq('id', req.params.id).eq('account_id', req.user.accountId).select('id');
      if (error) throw error;
      if (!data?.length) return res.status(404).json({ message: 'Sequence not found.' });
      res.json({ message: 'Sequence deleted.' });
    } catch (e) { res.status(500).json({ message: safe(e) }); }
  });

  // Preview (count + WhatsApp cost) or enroll. Body: { leadIds? , filter?, preview? }
  router.post('/api/sequences/:id/enroll', auth, adminOnly, async (req, res) => {
    try {
      const { data: seq } = await supabase.from('sequences').select('*').eq('id', req.params.id).eq('account_id', req.user.accountId).maybeSingle();
      if (!seq) return res.status(404).json({ message: 'Sequence not found.' });
      const leads = await audience(req.user.accountId, req.body);

      if (req.body.preview) {
        const rates = await loadWaRates();
        const waSteps = seq.steps.filter(s => s.channel === 'whatsapp' && s.templateName);
        const phones = leads.map(l => l.phone).filter(Boolean);
        const perStep = waSteps.map(s => ({ step: s.templateName, ...estimateWhatsAppCost(phones, s.category || 'marketing', rates) }));
        return res.json({
          leads: leads.length, withPhone: phones.length, withEmail: leads.filter(l => l.email).length,
          whatsapp: { perStep, total: Math.round(perStep.reduce((t, s) => t + s.total, 0) * 100) / 100, currency: 'USD' },
        });
      }
      if (!seq.is_active) return res.status(400).json({ message: 'Turn the sequence on before adding leads.' });
      const result = await enrollLeads(req.user.accountId, seq, leads.map(l => l.id), req.user._id);
      res.json({ ...result, message: `Added ${result.enrolled} lead${result.enrolled === 1 ? '' : 's'}${result.skipped ? ` (${result.skipped} skipped: already in it, won or lost)` : ''}.` });
    } catch (e) { res.status(e.status || 500).json({ message: safe(e) }); }
  });

  router.get('/api/sequences/:id/enrollments', auth, adminOnly, async (req, res) => {
    try {
      const { data, error } = await supabase.from('sequence_enrollments').select('*, leads(id, name, phone, email, status)')
        .eq('sequence_id', req.params.id).eq('account_id', req.user.accountId).order('enrolled_at', { ascending: false }).limit(200);
      if (error) throw error;
      res.json(data || []);
    } catch (e) { res.status(500).json({ message: safe(e) }); }
  });

  // Per-lead view (employees see their own leads' enrollments).
  router.get('/api/leads/:id/enrollments', auth, leadAccess, async (req, res) => {
    try {
      const { data, error } = await supabase.from('sequence_enrollments').select('*, sequences(name, steps)')
        .eq('lead_id', req.params.id).eq('account_id', req.user.accountId).order('enrolled_at', { ascending: false }).limit(20);
      if (error) throw error;
      res.json(data || []);
    } catch (e) { res.status(500).json({ message: safe(e) }); }
  });

  router.post('/api/enrollments/:id/stop', auth, async (req, res) => {
    try {
      const { data, error } = await supabase.from('sequence_enrollments')
        .update({ status: 'stopped', stop_reason: 'manual', finished_at: new Date().toISOString() })
        .eq('id', req.params.id).eq('account_id', req.user.accountId).eq('status', 'active').select('id');
      if (error) throw error;
      if (!data?.length) return res.status(404).json({ message: 'Not running.' });
      res.json({ message: 'Stopped.' });
    } catch (e) { res.status(500).json({ message: safe(e) }); }
  });

  // ─── WhatsApp cost estimate (broadcasts) ───────────────────────────────────
  router.post('/api/whatsapp/estimate', auth, adminOnly, async (req, res) => {
    try {
      const { category = 'marketing', campaignSource } = req.body;
      let q = supabase.from('leads').select('phone').eq('account_id', req.user.accountId).eq('whatsapp_opt_out', false).not('phone', 'is', null).limit(5000);
      if (campaignSource) q = q.ilike('source', campaignSource);
      const { data, error } = await q;
      if (error) throw error;
      res.json(estimateWhatsAppCost((data || []).map(l => l.phone), category, await loadWaRates()));
    } catch (e) { res.status(500).json({ message: safe(e) }); }
  });

  // ─── SMTP: save with live verification + test send ─────────────────────────
  router.get('/api/settings/smtp', auth, adminOnly, async (req, res) => {
    try {
      const { data: c } = await supabase.from('settings')
        .select('smtp_enabled, smtp_host, smtp_port, smtp_user, smtp_password, smtp_from, smtp_from_name').eq('account_id', req.user.accountId).single();
      res.json({
        smtpEnabled: !!c?.smtp_enabled, smtpHost: c?.smtp_host || '', smtpPort: c?.smtp_port || 587, smtpUser: c?.smtp_user || '',
        smtpFrom: c?.smtp_from || '', smtpFromName: c?.smtp_from_name || '', hasPassword: !!c?.smtp_password,
      });
    } catch (e) { res.status(500).json({ message: safe(e) }); }
  });

  router.post('/api/settings/smtp', auth, adminOnly, async (req, res) => {
    try {
      const { smtpEnabled, smtpHost, smtpPort, smtpUser, smtpPassword, smtpFrom, smtpFromName } = req.body;
      const { data: cur } = await supabase.from('settings').select('smtp_password').eq('account_id', req.user.accountId).single();
      const next = {
        smtp_enabled: !!smtpEnabled, smtp_host: String(smtpHost || '').trim(), smtp_port: Number(smtpPort) || 587,
        smtp_user: String(smtpUser || '').trim(), smtp_password: smtpPassword || dec(cur?.smtp_password) || null,
        smtp_from: String(smtpFrom || '').trim(), smtp_from_name: String(smtpFromName || '').trim().slice(0, 100),
      };
      if (next.smtp_enabled) {
        if (!next.smtp_host || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(next.smtp_from)) {
          return res.status(400).json({ message: 'SMTP host and a valid "from" email are required.' });
        }
        try { await verifySmtp(next); }
        catch (e) { return res.status(400).json({ message: `Could not log in to the mail server: ${e.message}` }); }
      }
      const { error } = await supabase.from('settings').update({ ...next, smtp_password: enc(next.smtp_password), updated_at: new Date().toISOString() }).eq('account_id', req.user.accountId);
      if (error) throw error;
      clearSmtpCache(req.user.accountId);
      res.json({ message: next.smtp_enabled ? 'Email settings saved and verified.' : 'Email sending turned off.' });
    } catch (e) { res.status(500).json({ message: safe(e) }); }
  });

  router.post('/api/settings/smtp/test', auth, adminOnly, async (req, res) => {
    try {
      const { data: me } = await supabase.from('users').select('email').eq('id', req.user._id).single();
      await sendRaw(req.user.accountId, {
        to: me.email, subject: 'Test email from your CRM',
        text: 'Your email settings work. Leads will receive emails from this address.',
        html: '<p>Your email settings work. Leads will receive emails from this address.</p>',
      });
      res.json({ message: `Test email sent to ${me.email}.` });
    } catch (e) { res.status(e.status || 400).json({ message: e.message }); }
  });

  return router;
}
