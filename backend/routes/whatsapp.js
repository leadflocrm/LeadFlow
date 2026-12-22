import { Router } from 'express';
import crypto from 'crypto';
import supabase from '../config/supabaseClient.js';
import { dec, enc } from '../services/secrets.js';
import { recordConsent } from '../services/privacy.js';

import { auth } from '../middleware/auth.js';
import { adminOnly } from '../middleware/role.js';
import {
  getWhatsAppConfig, isConfigured, verifyCredentials, sendToLead,
  fetchTemplates, normalizePhone, findLeadByPhone, getTemplate, templatePlan,
} from '../services/whatsapp.js';

const safe = (e) => (process.env.NODE_ENV === 'production' && !e.status ? 'An unexpected error occurred.' : e.message);

export default function whatsappRoutes({ upload }) {
  const router = Router();

  // ─── Settings ──────────────────────────────────────────────────────────────
  router.get('/api/settings/whatsapp', auth, async (req, res) => {
    try {
      const cfg = await getWhatsAppConfig(req.user.accountId);
      const isAdmin = req.user.role === 'admin';
      res.json({
        whatsappEnabled: !!cfg?.enabled,
        connected: isConfigured(cfg),
        // Only the manager sees identifiers; the token is never returned.
        phoneNumberId: isAdmin ? cfg?.phoneNumberId || '' : undefined,
        bizAccountId: isAdmin ? cfg?.wabaId || '' : undefined,
        hasToken: isAdmin ? !!cfg?.token : undefined,
        verifyToken: isAdmin ? cfg?.verifyToken || '' : undefined,
      });
    } catch (e) { res.status(500).json({ message: safe(e) }); }
  });

  router.post('/api/settings/whatsapp', auth, adminOnly, async (req, res) => {
    try {
      const { whatsappEnabled, whatsappApiKey, phoneNumberId, bizAccountId } = req.body;
      const existing = await getWhatsAppConfig(req.user.accountId);

      const next = {
        enabled: !!whatsappEnabled,
        token: whatsappApiKey?.trim() || existing?.token,
        phoneNumberId: (phoneNumberId || existing?.phoneNumberId || '').trim(),
        wabaId: (bizAccountId || existing?.wabaId || '').trim(),
      };

      let display = null;
      if (next.enabled) {
        if (!next.token || !next.phoneNumberId) {
          return res.status(400).json({ message: 'Access token and Phone Number ID are required.' });
        }
        // Prove the credentials work before enabling.
        try { display = await verifyCredentials(next); }
        catch (e) { return res.status(400).json({ message: `WhatsApp rejected these credentials: ${e.message}` }); }
      }

      const payload = {
        whatsapp_enabled: next.enabled,
        whatsapp_phone_number_id: next.phoneNumberId || null,
        whatsapp_waba_id: next.wabaId || null,
        whatsapp_verify_token: existing?.verifyToken || crypto.randomBytes(16).toString('hex'),
        updated_at: new Date().toISOString(),
      };
      if (whatsappApiKey?.trim()) payload.whatsapp_api_key = enc(whatsappApiKey.trim());

      const { error } = await supabase.from('settings').update(payload).eq('account_id', req.user.accountId);
      if (error) {
        if (error.code === '23505') return res.status(409).json({ message: 'That Phone Number ID is already connected to another company.' });
        throw error;
      }
      res.json({
        message: 'WhatsApp settings saved.',
        number: display?.display_phone_number || null,
        verifiedName: display?.verified_name || null,
        verifyToken: payload.whatsapp_verify_token,
      });
    } catch (e) { res.status(500).json({ message: safe(e) }); }
  });

  // ─── Templates ─────────────────────────────────────────────────────────────
  // Remove the stored credentials and synced templates. Conversations already received stay.
  router.post('/api/whatsapp/disconnect', auth, adminOnly, async (req, res) => {
    try {
      const { error } = await supabase.from('settings').update({
        whatsapp_enabled: false, whatsapp_api_key: null, whatsapp_phone_number_id: null, whatsapp_waba_id: null,
        updated_at: new Date().toISOString(),
      }).eq('account_id', req.user.accountId);
      if (error) throw error;
      await supabase.from('whatsapp_templates').delete().eq('account_id', req.user.accountId);
      res.json({ message: 'WhatsApp disconnected. The access token and IDs were deleted.' });
    } catch (e) { res.status(500).json({ message: safe(e) }); }
  });

  router.post('/api/whatsapp/templates/sync', auth, adminOnly, async (req, res) => {
    try {
      const cfg = await getWhatsAppConfig(req.user.accountId);
      if (!isConfigured(cfg) || !cfg.wabaId) {
        return res.status(400).json({ message: 'Connect WhatsApp and set the Business Account ID first.' });
      }
      let templates;
      try {
        templates = await fetchTemplates(cfg);
      } catch (e) {
        // Meta's reason is safe to show and is the only way to fix the setup.
        const wrongId = e.code === 100 || e.code === 200 || /nonexisting field|business_management/i.test(e.message);
        return res.status(400).json({
          message: wrongId
            ? `Meta did not accept ${cfg.wabaId} as a WhatsApp Business Account ID. It is probably your Business portfolio ID. In Meta → WhatsApp → API Setup, copy the "WhatsApp Business Account ID" shown under your phone number. (Meta: ${e.message})`
            : `Meta: ${e.message}`,
        });
      }
      const rows = templates.map(t => ({
        account_id: req.user.accountId, name: t.name, language: t.language, status: t.status,
        category: t.category, body: t.components?.find(c => c.type === 'BODY')?.text || '',
        updated_at: new Date().toISOString(),
      }));
      if (rows.length) {
        const { error } = await supabase.from('whatsapp_templates').upsert(rows, { onConflict: 'account_id,name,language' });
        if (error) throw error;
      }
      res.json({ synced: rows.length });
    } catch (e) { res.status(500).json({ message: safe(e) }); }
  });

  // What a template needs filled in (header, variables, buttons), read live from Meta.
  router.post('/api/whatsapp/templates/inspect', auth, adminOnly, async (req, res) => {
    try {
      const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
      if (!name) return res.status(400).json({ message: 'Choose a template.' });
      const cfg = await getWhatsAppConfig(req.user.accountId);
      if (!isConfigured(cfg)) return res.status(400).json({ message: 'WhatsApp is not connected. Connect it in Settings → WhatsApp.' });
      let tpl;
      try { tpl = await getTemplate(cfg, name, typeof req.body.language === 'string' ? req.body.language : null); }
      catch (e) { return res.status(400).json({ message: `Could not load the template from Meta. ${e.message}` }); }
      res.json(templatePlan(tpl));
    } catch (e) { res.status(500).json({ message: safe(e) }); }
  });

  router.get('/api/whatsapp/templates', auth, async (req, res) => {
    try {
      const { data, error } = await supabase.from('whatsapp_templates').select('*')
        .eq('account_id', req.user.accountId).eq('status', 'APPROVED').order('name');
      if (error) throw error;
      res.json(data || []);
    } catch (e) { res.status(500).json({ message: safe(e) }); }
  });

  // ─── Send to one lead ──────────────────────────────────────────────────────
  router.post('/api/campaigns/send-whatsapp', auth, async (req, res) => {
    try {
      const { leadId, message, templateName, language, params } = req.body;
      if (!leadId) return res.status(400).json({ message: 'leadId is required.' });
      if (!message?.trim() && !templateName) return res.status(400).json({ message: 'A message or template is required.' });

      const { data: lead } = await supabase.from('leads').select('id, name, phone, assigned_to')
        .eq('id', leadId).eq('account_id', req.user.accountId).maybeSingle();
      if (!lead) return res.status(404).json({ message: 'Lead not found.' });

      // Employees may only message leads assigned to them (or unassigned).
      if (req.user.role !== 'admin' && lead.assigned_to && lead.assigned_to !== req.user._id) {
        return res.status(403).json({ message: 'This lead is assigned to another employee.' });
      }

      const result = await sendToLead(req.user.accountId, lead,
        templateName ? { template: { name: templateName, language, params } } : { text: message.trim() },
        req.user._id);
      res.json({ success: true, message: 'WhatsApp message sent.', ...result });
    } catch (e) { res.status(e.status || 500).json({ message: safe(e) }); }
  });

  // ─── Broadcast (manager only, template required by WhatsApp policy) ────────
  router.post('/api/campaigns/whatsapp/broadcast', auth, adminOnly, upload.single('image'), async (req, res) => {
    try {
      const { campaignSource, templateName, language, text, link } = req.body;
      const cfg = await getWhatsAppConfig(req.user.accountId);
      if (!isConfigured(cfg)) return res.status(400).json({ message: 'WhatsApp is not connected.' });
      if (!templateName && !text?.trim()) {
        return res.status(400).json({ message: 'Choose an approved template. Free text only reaches contacts who messaged you in the last 24 hours.' });
      }

      let q = supabase.from('leads').select('id, name, phone').eq('account_id', req.user.accountId).not('phone', 'is', null);
      if (campaignSource) q = q.ilike('source', campaignSource);
      const { data: leads } = await q.limit(2000);
      const targets = (leads || []).filter(l => normalizePhone(l.phone));
      if (targets.length === 0) return res.status(404).json({ message: 'No leads with a valid phone number found.' });

      const message = `${text || ''}${link ? `\n\n${link}` : ''}`.trim();
      const accountId = req.user.accountId;
      const userId = req.user._id;

      // Respond now; send in the background at ~12 msgs/sec, results land in conversations.
      res.status(202).json({
        success: true,
        message: `Broadcast started for ${targets.length} leads. Delivery results appear in each lead's conversation.`,
        total: targets.length,
      });

      (async () => {
        let ok = 0, failed = 0;
        for (const lead of targets) {
          try {
            await sendToLead(accountId, lead,
              templateName ? { template: { name: templateName, language, params: [lead.name || 'there'] } } : { text: message },
              userId);
            ok++;
          } catch { failed++; }
          await new Promise(r => setTimeout(r, 80));
        }
        console.log(`[WA broadcast] account=${accountId} sent=${ok} failed=${failed}`);
      })();
    } catch (e) { if (!res.headersSent) res.status(500).json({ message: safe(e) }); }
  });

  // ─── Webhook (inbound messages + delivery status) ──────────────────────────
  router.get('/webhook/whatsapp', async (req, res) => {
    const { 'hub.mode': mode, 'hub.verify_token': token, 'hub.challenge': challenge } = req.query;
    if (mode === 'subscribe' && token) {
      const { data } = await supabase.from('settings').select('id').eq('whatsapp_verify_token', String(token)).limit(1);
      if (data?.length) return res.status(200).send(String(challenge));
    }
    res.status(403).json({ message: 'Verification failed.' });
  });

  const validSignature = (req, secrets) => {
    const sig = req.headers['x-hub-signature-256'];
    if (!sig || !req.rawBody) return false;
    return secrets.filter(Boolean).some(secret => {
      const expected = 'sha256=' + crypto.createHmac('sha256', secret).update(req.rawBody).digest('hex');
      return sig.length === expected.length && crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected));
    });
  };

  router.post('/webhook/whatsapp', async (req, res) => {
    try {
      const body = req.body;
      if (body?.object !== 'whatsapp_business_account') return res.sendStatus(404);

      // Resolve tenant by the receiving phone number id, then verify the signature
      // against that tenant's app secret (or the platform secret). No signature, no processing.
      const entries = body.entry || [];
      const firstPhoneId = entries[0]?.changes?.[0]?.value?.metadata?.phone_number_id;
      if (!firstPhoneId) return res.sendStatus(200);

      const { data: cfg } = await supabase.from('settings')
        .select('account_id, meta_app_secret').eq('whatsapp_phone_number_id', firstPhoneId).maybeSingle();
      if (!cfg) return res.sendStatus(200);
      if (!validSignature(req, [dec(cfg.meta_app_secret), process.env.META_APP_SECRET])) {
        return res.status(401).json({ message: 'Invalid signature.' });
      }
      res.sendStatus(200);

      for (const entry of entries) {
        for (const change of entry.changes || []) {
          const v = change.value || {};
          if (v.metadata?.phone_number_id !== firstPhoneId) continue; // one tenant per request
          const accountId = cfg.account_id;

          for (const m of v.messages || []) {
            const dup = await supabase.from('conversations').select('id').eq('wa_message_id', m.id).maybeSingle();
            if (dup.data) continue;

            const content = m.type === 'text' ? m.text?.body
              : m.type === 'button' ? m.button?.text
              : m.type === 'interactive' ? (m.interactive?.button_reply?.title || m.interactive?.list_reply?.title)
              : `[${m.type} message]`;

            let lead = await findLeadByPhone(accountId, m.from);
            if (!lead) {
              const name = v.contacts?.find(c => c.wa_id === m.from)?.profile?.name || `+${m.from}`;
              const { data: created } = await supabase.from('leads').insert([{
                account_id: accountId, name, phone: `+${m.from}`, source: 'WhatsApp', status: 'New',
              }]).select('id, name, phone, assigned_to').single();
              lead = created;
            }
            if (!lead) continue;

            await supabase.from('conversations').insert([{
              account_id: accountId, lead_id: lead.id, channel: 'whatsapp', direction: 'inbound',
              content: content || '', status: 'delivered', wa_message_id: m.id,
              sent_at: new Date(Number(m.timestamp) * 1000).toISOString(),
            }]);
            await supabase.from('chat_messages').insert([{
              account_id: accountId, lead_id: lead.id, content: (content || '[empty]').slice(0, 4000), direction: 'inbound',
            }]);
            await supabase.from('lead_activities').insert([{
              account_id: accountId, lead_id: lead.id, type: 'replied', metadata: { channel: 'whatsapp' },
            }]);

            // Opt-out keywords: stop all WhatsApp marketing to this contact.
            if (/^\s*(stop|unsubscribe|stop all|opt out|cancel)\s*$/i.test(content || '')) {
              await supabase.from('leads').update({ whatsapp_opt_out: true }).eq('id', lead.id);
              await recordConsent(accountId, lead.id, { channel: 'whatsapp', action: 'withdrawn', source: 'stop_keyword', text: content.trim() });
              await supabase.from('lead_activities').insert([{
                account_id: accountId, lead_id: lead.id, type: 'opted_out', metadata: { channel: 'whatsapp', keyword: content.trim() },
              }]);
            }
          }

          for (const s of v.statuses || []) {
            const status = s.status === 'failed' ? 'failed' : s.status; // sent | delivered | read | failed
            await supabase.from('conversations')
              .update({ status, error: s.errors?.[0]?.title || null })
              .eq('wa_message_id', s.id).eq('account_id', accountId);
          }
        }
      }
    } catch (e) {
      console.error('[WhatsApp webhook]', e.message);
      if (!res.headersSent) res.sendStatus(200);
    }
  });

  return router;
}
