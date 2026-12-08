import { Router } from 'express';
import crypto from 'crypto';
import supabase from '../config/supabaseClient.js';
import { dec, enc, decryptSettings } from '../services/secrets.js';

import { auth } from '../middleware/auth.js';
import { adminOnly } from '../middleware/role.js';

export const META_GRAPH = 'https://graph.facebook.com/v21.0';
const SCOPES = ['pages_show_list', 'pages_read_engagement', 'pages_manage_metadata', 'leads_retrieval', 'business_management', 'ads_read'];

const safe = (e) => (process.env.NODE_ENV === 'production' && !e.status ? 'An unexpected error occurred.' : e.message);

const graph = async (path, { token, method = 'GET', params = {} } = {}) => {
  const url = new URL(`${META_GRAPH}${path}`);
  const init = { method, headers: {} };
  if (token) init.headers.Authorization = `Bearer ${token}`;
  if (method === 'GET') Object.entries(params).forEach(([k, v]) => url.searchParams.set(k, v));
  else { init.headers['Content-Type'] = 'application/x-www-form-urlencoded'; init.body = new URLSearchParams(params).toString(); }
  const res = await fetch(url, init);
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.error) throw Object.assign(new Error(json.error?.message || `Meta API error (${res.status})`), { status: 400 });
  return json;
};
export { graph as metaGraph };

const getSettings = async (accountId) => {
  const { data } = await supabase.from('settings').select('*').eq('account_id', accountId).maybeSingle();
  return decryptSettings(data);
};

// Platform app credentials by default; a tenant can override with its own Meta app.
const appCreds = (c) => ({
  appId: c?.meta_app_id || process.env.META_APP_ID,
  secret: c?.meta_app_secret || process.env.META_APP_SECRET,
});

export default function metaRoutes({ triggerWorker }) {
  const router = Router();

  // ─── Connect: OAuth start ──────────────────────────────────────────────────
  // Returns the Facebook login URL with a signed `state` bound to this account.
  router.get('/api/meta/auth-url', auth, adminOnly, async (req, res) => {
    try {
      const c = await getSettings(req.user.accountId);
      const { appId } = appCreds(c);
      if (!appId || !process.env.META_REDIRECT_URI) return res.status(503).json({ message: 'Meta app is not configured on the server.' });

      const nonce = crypto.randomBytes(12).toString('hex');
      const sig = crypto.createHmac('sha256', process.env.SESSION_SECRET).update(`${req.user.accountId}.${nonce}`).digest('hex').slice(0, 32);
      const state = `${nonce}.${sig}`;

      const url = new URL('https://www.facebook.com/v21.0/dialog/oauth');
      url.searchParams.set('client_id', appId);
      url.searchParams.set('redirect_uri', process.env.META_REDIRECT_URI);
      url.searchParams.set('scope', SCOPES.join(','));
      url.searchParams.set('state', state);
      url.searchParams.set('response_type', 'code');
      res.json({ url: url.toString(), state });
    } catch (e) { res.status(500).json({ message: safe(e) }); }
  });

  // ─── Connect: code -> long-lived user token ────────────────────────────────
  router.post('/api/meta/exchange-token', auth, adminOnly, async (req, res) => {
    try {
      const { code, state } = req.body;
      if (!code) return res.status(400).json({ message: 'Authorization code is required.' });

      const [nonce, sig] = String(state || '').split('.');
      const expected = crypto.createHmac('sha256', process.env.SESSION_SECRET).update(`${req.user.accountId}.${nonce}`).digest('hex').slice(0, 32);
      if (!nonce || !sig || sig.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) {
        return res.status(400).json({ message: 'Invalid OAuth state. Please start the connection again.' });
      }

      const c = await getSettings(req.user.accountId);
      const { appId, secret } = appCreds(c);

      const short = await graph('/oauth/access_token', { params: {
        client_id: appId, client_secret: secret, redirect_uri: process.env.META_REDIRECT_URI, code,
      } });
      const long = await graph('/oauth/access_token', { params: {
        grant_type: 'fb_exchange_token', client_id: appId, client_secret: secret, fb_exchange_token: short.access_token,
      } });

      await supabase.from('settings').update({
        meta_access_token: enc(long.access_token),
        meta_token_expires_at: long.expires_in ? new Date(Date.now() + long.expires_in * 1000).toISOString() : null,
        updated_at: new Date().toISOString(),
      }).eq('account_id', req.user.accountId);

      res.json({ success: true, message: 'Facebook account connected.' });
    } catch (e) { res.status(e.status || 500).json({ message: safe(e) }); }
  });

  // ─── Status ────────────────────────────────────────────────────────────────
  router.get('/api/settings/meta', auth, adminOnly, async (req, res) => {
    try {
      const c = await getSettings(req.user.accountId);
      const expired = c?.meta_token_expires_at && new Date() > new Date(c.meta_token_expires_at);
      const { data: forms } = await supabase.from('meta_forms').select('form_id, form_name, is_active, page_id')
        .eq('account_id', req.user.accountId).order('form_name');
      res.json({
        connected: !!(c?.meta_access_token && !expired),
        tokenExpired: !!expired,
        tokenExpiresAt: c?.meta_token_expires_at || null,
        pageId: c?.meta_page_id || null,
        pageName: c?.meta_page_name || null,
        metaEnabled: !!c?.meta_enabled,
        forms: forms || [],
      });
    } catch (e) { res.status(500).json({ message: safe(e) }); }
  });

  router.post('/api/meta/disconnect', auth, adminOnly, async (req, res) => {
    try {
      const c = await getSettings(req.user.accountId);
      if (c?.meta_page_id && c?.meta_page_access_token) {
        await graph(`/${c.meta_page_id}/subscribed_apps`, { token: c.meta_page_access_token, method: 'DELETE' }).catch(() => {});
      }
      await supabase.from('settings').update({
        meta_enabled: false, meta_access_token: null, meta_token_expires_at: null,
        meta_page_id: null, meta_page_name: null, meta_page_access_token: null,
      }).eq('account_id', req.user.accountId);
      await supabase.from('meta_forms').update({ is_active: false }).eq('account_id', req.user.accountId);
      res.json({ message: 'Disconnected.' });
    } catch (e) { res.status(500).json({ message: safe(e) }); }
  });

  // ─── Pages the user manages ────────────────────────────────────────────────
  const loadPages = async (token) => {
    const r = await graph('/me/accounts', { token, params: { fields: 'id,name,access_token', limit: 100 } });
    return r.data || [];
  };

  router.get('/api/meta/pages', auth, adminOnly, async (req, res) => {
    try {
      const c = await getSettings(req.user.accountId);
      if (!c?.meta_access_token) return res.status(401).json({ message: 'Facebook is not connected.' });
      const pages = await loadPages(c.meta_access_token);
      res.json(pages.map(p => ({ id: p.id, name: p.name }))); // never expose page tokens
    } catch (e) { res.status(e.status || 500).json({ message: safe(e) }); }
  });

  // Select the Page, store its (non-expiring) token and subscribe it to leadgen.
  router.post('/api/meta/connect-page', auth, adminOnly, async (req, res) => {
    try {
      const { pageId } = req.body;
      const c = await getSettings(req.user.accountId);
      if (!c?.meta_access_token) return res.status(401).json({ message: 'Facebook is not connected.' });

      const page = (await loadPages(c.meta_access_token)).find(p => p.id === pageId);
      if (!page) return res.status(404).json({ message: 'You do not manage that Page.' });

      // A Page can feed only one company, or leads would be routed ambiguously.
      const { data: taken } = await supabase.from('settings').select('account_id')
        .eq('meta_page_id', page.id).neq('account_id', req.user.accountId).maybeSingle();
      if (taken) return res.status(409).json({ message: 'This Page is already connected to another company.' });

      await graph(`/${page.id}/subscribed_apps`, { token: page.access_token, method: 'POST', params: { subscribed_fields: 'leadgen' } });

      await supabase.from('settings').update({
        meta_page_id: page.id, meta_page_name: page.name, meta_page_access_token: enc(page.access_token),
        meta_enabled: true, updated_at: new Date().toISOString(),
      }).eq('account_id', req.user.accountId);

      res.json({ message: `Connected to ${page.name}.`, pageId: page.id, pageName: page.name });
    } catch (e) { res.status(e.status || 500).json({ message: safe(e) }); }
  });

  // ─── Lead forms on the connected Page ──────────────────────────────────────
  router.post('/api/meta/forms/sync', auth, adminOnly, async (req, res) => {
    try {
      const c = await getSettings(req.user.accountId);
      if (!c?.meta_page_id || !c?.meta_page_access_token) return res.status(400).json({ message: 'Select a Facebook Page first.' });

      const r = await graph(`/${c.meta_page_id}/leadgen_forms`, {
        token: c.meta_page_access_token, params: { fields: 'id,name,status', limit: 100 },
      });
      const { data: existing } = await supabase.from('meta_forms').select('form_id, is_active').eq('account_id', req.user.accountId);
      const known = new Map((existing || []).map(f => [f.form_id, f.is_active]));

      const rows = (r.data || []).map(f => ({
        account_id: req.user.accountId, form_id: f.id, page_id: c.meta_page_id, form_name: f.name,
        is_active: known.has(f.id) ? known.get(f.id) : true, // new forms start enabled
        updated_at: new Date().toISOString(),
      }));
      if (rows.length) {
        const { error } = await supabase.from('meta_forms').upsert(rows, { onConflict: 'account_id,form_id' });
        if (error) throw error;
      }
      res.json({ synced: rows.length });
    } catch (e) { res.status(e.status || 500).json({ message: safe(e) }); }
  });

  router.patch('/api/meta/forms/:formId', auth, adminOnly, async (req, res) => {
    try {
      const { isActive } = req.body;
      const { data, error } = await supabase.from('meta_forms').update({ is_active: !!isActive, updated_at: new Date().toISOString() })
        .eq('account_id', req.user.accountId).eq('form_id', req.params.formId).select('form_id');
      if (error) throw error;
      if (!data?.length) return res.status(404).json({ message: 'Form not found.' });
      res.json({ message: 'Form updated.' });
    } catch (e) { res.status(500).json({ message: safe(e) }); }
  });

  // ─── Webhook ───────────────────────────────────────────────────────────────
  router.get('/webhook/meta', async (req, res) => {
    const { 'hub.mode': mode, 'hub.verify_token': token, 'hub.challenge': challenge } = req.query;
    // Single platform-level verify token: one Meta app serves all tenants.
    if (mode === 'subscribe' && token && token === process.env.META_WEBHOOK_VERIFY_TOKEN) {
      return res.status(200).send(String(challenge));
    }
    res.status(403).json({ message: 'Webhook verification failed.' });
  });

  const signatureOk = (req, secrets) => {
    const sig = req.headers['x-hub-signature-256'];
    if (!sig || !req.rawBody) return false;
    return secrets.filter(Boolean).some(s => {
      const expected = 'sha256=' + crypto.createHmac('sha256', s).update(req.rawBody).digest('hex');
      return sig.length === expected.length && crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected));
    });
  };

  router.post('/webhook/meta', async (req, res) => {
    try {
      if (req.body?.object !== 'page') return res.sendStatus(404);

      // Signature is mandatory. Per-tenant app secrets are tried too, so reject only
      // when neither the platform secret nor any tenant secret matches.
      let verified = signatureOk(req, [process.env.META_APP_SECRET]);
      if (!verified) {
        const pageIds = (req.body.entry || []).map(e => e.id).filter(Boolean);
        const { data: tenants } = await supabase.from('settings').select('meta_app_secret').in('meta_page_id', pageIds);
        verified = signatureOk(req, (tenants || []).map(t => dec(t.meta_app_secret)));
      }
      if (!verified) return res.status(401).json({ message: 'Invalid signature.' });
      res.sendStatus(200);

      for (const entry of req.body.entry || []) {
        for (const change of entry.changes || []) {
          if (change.field !== 'leadgen') continue;
          const { leadgen_id, form_id } = change.value || {};
          const pageId = change.value?.page_id || entry.id;
          if (!leadgen_id || !form_id) continue;

          // Route by Page (unique to one company), then require the form to be enabled.
          const { data: tenant } = await supabase.from('settings')
            .select('account_id, meta_enabled').eq('meta_page_id', pageId).maybeSingle();
          if (!tenant?.meta_enabled) continue;

          const { data: form } = await supabase.from('meta_forms').select('is_active')
            .eq('account_id', tenant.account_id).eq('form_id', form_id).maybeSingle();
          if (form && !form.is_active) continue; // explicitly switched off
          if (!form) {
            await supabase.from('meta_forms').insert([{ account_id: tenant.account_id, form_id, page_id: pageId, form_name: `Form ${form_id}`, is_active: true }]);
          }

          await supabase.from('lead_queue').upsert({
            account_id: tenant.account_id,
            meta_lead_id: leadgen_id,
            payload: change.value,
            status: 'pending',
            next_run_at: new Date().toISOString(),
            expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
          }, { onConflict: 'account_id,meta_lead_id', ignoreDuplicates: true });
        }
      }
      triggerWorker();
    } catch (e) {
      console.error('[Meta Webhook ERROR]', e.message);
      if (!res.headersSent) res.sendStatus(200);
    }
  });

  return router;
}
