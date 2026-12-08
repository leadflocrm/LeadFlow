import { Router } from 'express';
import supabase from '../config/supabaseClient.js';
import { auth } from '../middleware/auth.js';
import { adminOnly } from '../middleware/role.js';
import { leadAccess } from '../middleware/leadAccess.js';
import { enc } from '../services/secrets.js';
import { verifyToken } from '../services/email.js';
import { pushConfigured, publicKey, pushToUser } from '../services/push.js';
import { getTelephony, exotelReady, exotelConnect, mapExotelStatus } from '../services/telephony.js';
import { syncIndiaMart, mapPortalPayload } from '../services/portals.js';

const safe = (e) => (e.status ? e.message : 'An unexpected error occurred.');
const OUTCOMES = ['connected', 'interested', 'call_back', 'not_interested', 'no_answer', 'busy', 'wrong_number'];
const OUTCOME_LABEL = {
  connected: 'Spoke to them', interested: 'Interested', call_back: 'Asked to call back', not_interested: 'Not interested',
  no_answer: 'No answer', busy: 'Busy', wrong_number: 'Wrong number',
};
const validPhone = (p) => String(p || '').replace(/\D/g, '').length >= 8;

export default function fieldSalesRoutes({ ingestLead, logLeadActivity }) {
  const router = Router();

  // ─── Push notifications ────────────────────────────────────────────────────
  router.get('/api/push/key', auth, (_req, res) => res.json({ enabled: pushConfigured(), publicKey: publicKey() }));

  router.post('/api/push/subscribe', auth, async (req, res) => {
    try {
      const s = req.body?.subscription;
      if (!s?.endpoint || !/^https:\/\//.test(s.endpoint) || !s.keys?.p256dh || !s.keys?.auth) return res.status(400).json({ message: 'Invalid subscription.' });
      const { error } = await supabase.from('push_subscriptions').upsert({
        account_id: req.user.accountId, user_id: req.user._id, endpoint: s.endpoint, p256dh: s.keys.p256dh, auth: s.keys.auth,
        user_agent: (req.headers['user-agent'] || '').slice(0, 300),
      }, { onConflict: 'endpoint' });
      if (error) throw error;
      res.json({ message: 'Notifications turned on for this device.' });
    } catch (e) { res.status(500).json({ message: safe(e) }); }
  });

  router.post('/api/push/unsubscribe', auth, async (req, res) => {
    await supabase.from('push_subscriptions').delete().eq('user_id', req.user._id).eq('endpoint', String(req.body?.endpoint || ''));
    res.json({ message: 'Notifications turned off for this device.' });
  });

  router.post('/api/push/test', auth, async (req, res) => {
    if (!pushConfigured()) return res.status(503).json({ message: 'Push notifications are not configured on the server.' });
    await pushToUser(req.user._id, { title: 'Notifications are working', body: 'You will be alerted here when a lead needs you.', url: '/app/today' });
    res.json({ message: 'Test notification sent.' });
  });

  // ─── My profile (phone is needed for click-to-call) ───────────────────────
  router.get('/api/me', auth, async (req, res) => {
    const { data } = await supabase.from('users').select('id, name, email, phone, role').eq('id', req.user._id).single();
    res.json(data);
  });
  router.patch('/api/me', auth, async (req, res) => {
    try {
      const patch = {};
      if (req.body.phone !== undefined) {
        if (req.body.phone && !validPhone(req.body.phone)) return res.status(400).json({ message: 'Enter a valid phone number with country code.' });
        patch.phone = req.body.phone ? String(req.body.phone).trim().slice(0, 20) : null;
      }
      if (req.body.name) patch.name = String(req.body.name).trim().slice(0, 100);
      const { error } = await supabase.from('users').update(patch).eq('id', req.user._id);
      if (error) throw error;
      res.json({ message: 'Profile saved.' });
    } catch (e) { res.status(500).json({ message: safe(e) }); }
  });

  // ─── Calling ──────────────────────────────────────────────────────────────
  // Start a call. Exotel when configured (your phone rings first), otherwise a tracked
  // manual call (the app opens your phone's dialer and asks for the outcome after).
  router.post('/api/leads/:id/call', auth, leadAccess, async (req, res) => {
    try {
      const { data: lead } = await supabase.from('leads').select('id, name, phone, assigned_to').eq('id', req.params.id).eq('account_id', req.user.accountId).single();
      if (!validPhone(lead?.phone)) return res.status(422).json({ message: 'This lead has no valid phone number.' });

      const t = await getTelephony(req.user.accountId);
      const { data: me } = await supabase.from('users').select('phone').eq('id', req.user._id).single();
      const useExotel = exotelReady(t) && validPhone(me?.phone) && req.body?.mode !== 'manual';

      const { data: call, error } = await supabase.from('calls').insert([{
        account_id: req.user.accountId, lead_id: lead.id, user_id: req.user._id, provider: useExotel ? 'exotel' : 'manual',
        status: useExotel ? 'initiated' : 'ringing',
      }]).select().single();
      if (error) throw error;

      // Claim unassigned leads for whoever calls them.
      if (!lead.assigned_to) await supabase.from('leads').update({ assigned_to: req.user._id }).eq('id', lead.id);

      if (!useExotel) {
        return res.json({ mode: 'manual', callId: call.id, dial: lead.phone,
          hint: exotelReady(t) && !validPhone(me?.phone) ? 'Add your phone number in My profile to call through the company line.' : null });
      }
      try {
        const sid = await exotelConnect(t, { agentPhone: me.phone, leadPhone: lead.phone, callId: call.id });
        await supabase.from('calls').update({ provider_call_id: sid }).eq('id', call.id);
        res.json({ mode: 'exotel', callId: call.id, message: 'Your phone will ring now. Pick up to be connected.' });
      } catch (e) {
        await supabase.from('calls').update({ status: 'failed', notes: e.message.slice(0, 300), ended_at: new Date().toISOString() }).eq('id', call.id);
        throw e;
      }
    } catch (e) { res.status(e.status || 500).json({ message: safe(e) }); }
  });

  // Log what happened. Every logged attempt counts as a response to the lead.
  router.post('/api/calls/:id/outcome', auth, async (req, res) => {
    try {
      const { outcome, notes, followUpInHours, durationSeconds } = req.body;
      if (!OUTCOMES.includes(outcome)) return res.status(400).json({ message: 'Choose what happened on the call.' });
      const { data: call } = await supabase.from('calls').select('*').eq('id', req.params.id).eq('account_id', req.user.accountId).maybeSingle();
      if (!call) return res.status(404).json({ message: 'Call not found.' });
      if (req.user.role !== 'admin' && call.user_id !== req.user._id) return res.status(403).json({ message: 'Not your call.' });

      const connected = ['connected', 'interested', 'call_back', 'not_interested', 'wrong_number'].includes(outcome);
      const patch = { outcome, notes: notes ? String(notes).slice(0, 2000) : call.notes, ended_at: call.ended_at || new Date().toISOString() };
      if (call.provider === 'manual') {
        patch.status = connected ? 'completed' : outcome === 'busy' ? 'busy' : 'no_answer';
        const d = Number(durationSeconds);
        if (Number.isInteger(d) && d >= 0 && d < 36000) patch.duration_seconds = d;
      }
      await supabase.from('calls').update(patch).eq('id', call.id);

      if (call.lead_id) {
        // Outbound conversation row → stops the response clock (DB trigger) and shows in history.
        await supabase.from('conversations').insert([{
          account_id: req.user.accountId, lead_id: call.lead_id, channel: 'call', direction: 'outbound',
          content: `📞 ${OUTCOME_LABEL[outcome]}${notes ? ` — ${String(notes).slice(0, 500)}` : ''}`, status: 'sent', sent_at: new Date().toISOString(),
        }]);
        await logLeadActivity(req.user.accountId, call.lead_id, 'call_logged', { outcome, by: req.user._id, duration: patch.duration_seconds ?? call.duration_seconds });

        if (outcome === 'wrong_number' || outcome === 'not_interested') {
          // Stop automated follow-ups to people who said no / the wrong person.
          await supabase.from('sequence_enrollments').update({ status: 'stopped', stop_reason: outcome === 'wrong_number' ? 'wrong_number' : 'not_interested', finished_at: new Date().toISOString() })
            .eq('lead_id', call.lead_id).eq('status', 'active');
        }
      }

      let task = null;
      const hrs = Number(followUpInHours);
      if (call.lead_id && hrs > 0 && hrs <= 24 * 90) {
        const { data: lead } = await supabase.from('leads').select('name').eq('id', call.lead_id).single();
        const { data } = await supabase.from('tasks').insert([{
          account_id: req.user.accountId, lead_id: call.lead_id, assigned_to: req.user._id, created_by: req.user._id, type: 'call',
          title: `${outcome === 'no_answer' || outcome === 'busy' ? 'Try calling' : 'Call back'} ${lead?.name || ''}`.trim(),
          due_at: new Date(Date.now() + hrs * 3600000).toISOString(),
        }]).select().single();
        task = data;
      }
      res.json({ message: 'Call logged.', task });
    } catch (e) { res.status(500).json({ message: safe(e) }); }
  });

  router.get('/api/leads/:id/calls', auth, leadAccess, async (req, res) => {
    try {
      const { data, error } = await supabase.from('calls').select('id, provider, status, outcome, duration_seconds, recording_url, notes, started_at, user_id, users(name)')
        .eq('lead_id', req.params.id).eq('account_id', req.user.accountId).order('started_at', { ascending: false }).limit(50);
      if (error) throw error;
      res.json(data || []);
    } catch (e) { res.status(500).json({ message: safe(e) }); }
  });

  // Exotel status callback (signed token in the URL identifies our call row).
  const exotelCallback = async (req, res) => {
    const t = verifyToken(req.params.token);
    if (!t?.call) return res.status(400).send('bad token');
    const b = { ...req.query, ...(req.body || {}) };
    try {
      const status = mapExotelStatus(b.Status || b.CallStatus);
      const duration = Number(b.ConversationDuration ?? b.DialCallDuration ?? b.Duration);
      const { data: call } = await supabase.from('calls').update({
        status, ended_at: new Date().toISOString(),
        ...(Number.isFinite(duration) ? { duration_seconds: Math.round(duration) } : {}),
        ...(b.RecordingUrl ? { recording_url: String(b.RecordingUrl).slice(0, 1000) } : {}),
      }).eq('id', t.call).select('account_id, user_id, lead_id, outcome').single();

      // Remind the caller to log the outcome if they haven't yet.
      if (call && !call.outcome && call.user_id) {
        const { notify } = await import('../services/notify.js');
        await notify(call.account_id, call.user_id, {
          type: 'call_ended', leadId: call.lead_id,
          title: status === 'completed' ? 'How did the call go?' : `Call ${status.replace('_', ' ')}`,
          body: 'Log the outcome so the lead gets the right follow-up.',
        });
      }
    } catch (e) { console.error('[exotel callback]', e.message); }
    res.status(200).send('ok');
  };
  router.post('/webhook/exotel/:token', exotelCallback);
  router.get('/webhook/exotel/:token', exotelCallback);

  // ─── Telephony settings ────────────────────────────────────────────────────
  router.get('/api/settings/telephony', auth, adminOnly, async (req, res) => {
    const t = await getTelephony(req.user.accountId);
    const { data: team } = await supabase.from('users').select('id, name, phone, is_active').eq('account_id', req.user.accountId);
    res.json({
      enabled: !!t?.exotel_enabled, sid: t?.exotel_sid || '', apiKey: t?.exotel_api_key || '', hasToken: !!t?.exotel_api_token,
      subdomain: t?.exotel_subdomain || 'api.exotel.com', callerId: t?.exotel_caller_id || '', recording: t?.call_recording ?? true,
      teamWithoutPhone: (team || []).filter(u => u.is_active && !validPhone(u.phone)).map(u => u.name),
    });
  });
  router.post('/api/settings/telephony', auth, adminOnly, async (req, res) => {
    try {
      const { enabled, sid, apiKey, apiToken, subdomain, callerId, recording } = req.body;
      const patch = {
        exotel_enabled: !!enabled, exotel_sid: String(sid || '').trim() || null, exotel_api_key: String(apiKey || '').trim() || null,
        exotel_subdomain: String(subdomain || 'api.exotel.com').trim(), exotel_caller_id: String(callerId || '').trim() || null, call_recording: recording !== false,
      };
      if (apiToken?.trim()) patch.exotel_api_token = enc(apiToken.trim());
      if (patch.exotel_enabled && (!patch.exotel_sid || !patch.exotel_api_key || !patch.exotel_caller_id)) {
        return res.status(400).json({ message: 'Account SID, API key and your ExoPhone number are required.' });
      }
      if (!/^[a-z0-9.-]+\.exotel\.com$/i.test(patch.exotel_subdomain)) return res.status(400).json({ message: 'Subdomain must be like api.exotel.com or api.in.exotel.com.' });
      const { error } = await supabase.from('settings').update(patch).eq('account_id', req.user.accountId);
      if (error) throw error;
      res.json({ message: enabled ? 'Calling through Exotel is on.' : 'Exotel turned off. Calls will use the phone’s dialer.' });
    } catch (e) { res.status(500).json({ message: safe(e) }); }
  });

  // ─── Lead portals ──────────────────────────────────────────────────────────
  router.get('/api/settings/portals', auth, adminOnly, async (req, res) => {
    const { data: s } = await supabase.from('settings').select('indiamart_key, indiamart_synced_until, indiamart_error, capture_key').eq('account_id', req.user.accountId).single();
    res.json({ indiamart: { connected: !!s?.indiamart_key, syncedUntil: s?.indiamart_synced_until, error: s?.indiamart_error }, captureKey: s?.capture_key || null });
  });
  router.post('/api/settings/portals/indiamart', auth, adminOnly, async (req, res) => {
    try {
      const key = String(req.body.key || '').trim();
      if (key && !/^[A-Za-z0-9+/=_-]{10,200}$/.test(key)) return res.status(400).json({ message: 'That does not look like an IndiaMART CRM key.' });
      await supabase.from('settings').update({ indiamart_key: key ? enc(key) : null, indiamart_error: null, indiamart_synced_until: null, indiamart_last_run: key ? new Date().toISOString() : null })
        .eq('account_id', req.user.accountId);
      if (!key) return res.json({ message: 'IndiaMART disconnected.' });
      const r = await syncIndiaMart(req.user.accountId, ingestLead);
      res.json({ message: `IndiaMART connected. Imported ${r.imported} enquiries from the last 24 hours. New ones arrive every 10 minutes.` });
    } catch (e) { res.status(400).json({ message: `IndiaMART: ${e.message}` }); }
  });

  // Universal portal webhook: /webhook/portal/<portal>/<capture key>, GET or POST, JSON or form.
  const portalHook = async (req, res) => {
    try {
      const portal = String(req.params.portal || '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 30);
      const { data: s } = await supabase.from('settings').select('account_id').eq('capture_key', String(req.params.key)).maybeSingle();
      if (!s) return res.status(404).json({ message: 'Unknown key.' });
      const lead = mapPortalPayload({ ...req.query, ...(req.body && typeof req.body === 'object' ? req.body : {}) }, portal);
      const { created } = await ingestLead(s.account_id, { ...lead, consent: { source: `${portal}_enquiry`, text: `Sent an enquiry on ${lead.source}` } });
      res.status(200).json({ ok: true, created });
    } catch (e) {
      res.status(e.status || 500).json({ message: e.status === 400 ? e.message : 'Error' });
    }
  };
  router.get('/webhook/portal/:portal/:key', portalHook);
  router.post('/webhook/portal/:portal/:key', portalHook);

  return router;
}
