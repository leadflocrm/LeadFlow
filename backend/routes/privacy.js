import { Router } from 'express';
import supabase from '../config/supabaseClient.js';
import { auth } from '../middleware/auth.js';
import { adminOnly } from '../middleware/role.js';
import { leadAccess } from '../middleware/leadAccess.js';
import { audit } from '../middleware/audit.js';
import { exportLead, eraseLead, recordConsent } from '../services/privacy.js';
import { encryptionEnabled, plaintextSecretCount, SECRET_FIELDS } from '../services/secrets.js';

const safe = (e) => (e.status ? e.message : 'An unexpected error occurred.');

export default function privacyRoutes() {
  const router = Router();

  // ─── Company privacy settings ──────────────────────────────────────────────
  router.get('/api/settings/privacy', auth, adminOnly, async (req, res) => {
    try {
      const { data } = await supabase.from('settings').select('consent_text, employee_lead_visibility').eq('account_id', req.user.accountId).single();
      res.json({
        consentText: data?.consent_text || '',
        visibility: data?.employee_lead_visibility || 'own',
        encryption: { enabled: encryptionEnabled(), plaintextFields: await plaintextSecretCount(req.user.accountId), totalFields: SECRET_FIELDS.length },
      });
    } catch (e) { res.status(500).json({ message: safe(e) }); }
  });

  router.post('/api/settings/privacy', auth, adminOnly, async (req, res) => {
    try {
      const { consentText, visibility } = req.body;
      const patch = {};
      if (consentText !== undefined) {
        const t = String(consentText).trim();
        if (t.length < 10 || t.length > 500) return res.status(400).json({ message: 'Consent wording must be 10–500 characters.' });
        patch.consent_text = t;
      }
      if (visibility !== undefined) {
        if (!['own', 'all'].includes(visibility)) return res.status(400).json({ message: 'Invalid visibility.' });
        patch.employee_lead_visibility = visibility;
      }
      const { error } = await supabase.from('settings').update(patch).eq('account_id', req.user.accountId);
      if (error) throw error;
      res.json({ message: 'Privacy settings saved.' });
    } catch (e) { res.status(500).json({ message: safe(e) }); }
  });

  // ─── Per-lead privacy ──────────────────────────────────────────────────────
  router.get('/api/leads/:id/privacy', auth, leadAccess, async (req, res) => {
    try {
      const [{ data: lead }, { data: events }] = await Promise.all([
        supabase.from('leads').select('consent_at, consent_source, consent_text, email_opt_out, whatsapp_opt_out')
          .eq('id', req.params.id).eq('account_id', req.user.accountId).maybeSingle(),
        supabase.from('consent_events').select('channel, action, source, text, created_at')
          .eq('lead_id', req.params.id).eq('account_id', req.user.accountId).order('created_at', { ascending: false }).limit(50),
      ]);
      if (!lead) return res.status(404).json({ message: 'Lead not found.' });
      res.json({ ...lead, events: events || [] });
    } catch (e) { res.status(500).json({ message: safe(e) }); }
  });

  // Record a consent change the lead told us about (phone call, email request...).
  router.post('/api/leads/:id/consent', auth, leadAccess, async (req, res) => {
    try {
      const { channel, action, note } = req.body;
      if (!['email', 'whatsapp', 'all'].includes(channel) || !['granted', 'withdrawn'].includes(action)) {
        return res.status(400).json({ message: 'Invalid consent change.' });
      }
      const optOut = action === 'withdrawn';
      const patch = {};
      if (channel !== 'whatsapp') patch.email_opt_out = optOut;
      if (channel !== 'email') patch.whatsapp_opt_out = optOut;
      if (!optOut) { patch.consent_at = new Date().toISOString(); patch.consent_source = 'manual'; }
      const { error } = await supabase.from('leads').update(patch).eq('id', req.params.id).eq('account_id', req.user.accountId);
      if (error) throw error;
      await recordConsent(req.user.accountId, req.params.id, { channel, action, source: 'manual', text: note ? String(note).slice(0, 500) : null, actorId: req.user._id });
      if (optOut) {
        // Withdrawal stops automated messaging immediately.
        await supabase.from('sequence_enrollments').update({ status: 'stopped', stop_reason: 'opted_out', finished_at: new Date().toISOString() })
          .eq('lead_id', req.params.id).eq('account_id', req.user.accountId).eq('status', 'active');
      }
      res.json({ message: optOut ? 'Opt-out recorded. Automated messages stopped.' : 'Consent recorded.' });
    } catch (e) { res.status(500).json({ message: safe(e) }); }
  });

  // Data access request: everything about one person, as JSON.
  router.get('/api/leads/:id/export', auth, adminOnly, async (req, res) => {
    try {
      const data = await exportLead(req.user.accountId, req.params.id);
      if (!data) return res.status(404).json({ message: 'Lead not found.' });
      audit(req, 'privacy.lead_exported', { targetType: 'lead', targetId: req.params.id, summary: 'Personal data exported' });
      res.setHeader('Content-Disposition', `attachment; filename="lead-${req.params.id}.json"`);
      res.json(data);
    } catch (e) { res.status(500).json({ message: safe(e) }); }
  });

  // Erasure request: permanent. Requires typing the lead's name.
  router.post('/api/leads/:id/erase', auth, adminOnly, async (req, res) => {
    try {
      const { data: lead } = await supabase.from('leads').select('name').eq('id', req.params.id).eq('account_id', req.user.accountId).maybeSingle();
      if (!lead) return res.status(404).json({ message: 'Lead not found.' });
      if (String(req.body.confirm || '').trim().toLowerCase() !== String(lead.name || '').trim().toLowerCase()) {
        return res.status(400).json({ message: 'Type the lead’s name exactly to confirm.' });
      }
      const result = await eraseLead(req.user.accountId, req.params.id);
      // Log without personal data: only an opaque reference.
      audit(req, 'privacy.lead_erased', { targetType: 'lead', targetId: null, summary: `Erasure completed (ref ${result.ref})`, metadata: { ref: result.ref } });
      res.json({ message: 'All data about this person has been permanently deleted. They won’t be re-imported unless they contact you again.', ref: result.ref });
    } catch (e) { res.status(500).json({ message: safe(e) }); }
  });

  // ─── Audit log ─────────────────────────────────────────────────────────────
  router.get('/api/audit-logs', auth, adminOnly, async (req, res) => {
    try {
      const { actor, action, before } = req.query;
      let q = supabase.from('audit_logs').select('id, actor_id, action, target_type, target_id, summary, metadata, ip, created_at')
        .eq('account_id', req.user.accountId).order('id', { ascending: false }).limit(100);
      if (actor) q = q.eq('actor_id', actor);
      if (action) q = q.like('action', `${String(action).replace(/[%_]/g, '')}%`);
      if (before && /^\d+$/.test(before)) q = q.lt('id', before);
      const { data, error } = await q;
      if (error) throw error;
      const ids = [...new Set((data || []).map(r => r.actor_id).filter(Boolean))];
      const { data: users } = ids.length ? await supabase.from('users').select('id, name').in('id', ids) : { data: [] };
      const names = new Map((users || []).map(u => [u.id, u.name]));
      res.json({
        items: (data || []).map(r => ({ ...r, actor: r.actor_id ? (names.get(r.actor_id) || 'Former member') : 'System' })),
        next: data?.length === 100 ? data[data.length - 1].id : null,
      });
    } catch (e) { res.status(500).json({ message: safe(e) }); }
  });

  return router;
}
