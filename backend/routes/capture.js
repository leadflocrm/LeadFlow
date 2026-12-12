import express, { Router } from 'express';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import supabase from '../config/supabaseClient.js';

// PUBLIC lead capture. Mounted BEFORE the app's strict CORS so customers' websites can post.
//   POST /api/capture/:key        website forms (HTML or fetch) and server-to-server API
//   POST /webhook/google-leads    Google Ads lead form extension webhook
// The capture key only allows creating leads; it is safe to embed in a public web page.

const esc = (s) => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const thanksPage = (msg) => `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Thank you</title><body style="font-family:system-ui;display:grid;place-items:center;min-height:90vh;margin:0">
<div style="text-align:center;max-width:420px;padding:24px"><h1>Thank you!</h1><p>${esc(msg)}</p></div></body>`;

const UTM_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'utm_id', 'gclid', 'fbclid'];

export default function captureRoutes({ ingestLead }) {
  const router = Router();
  const parsers = [express.json({ limit: '50kb' }), express.urlencoded({ extended: false, limit: '50kb' })];
  const limiter = rateLimit({ windowMs: 60 * 1000, max: 30, standardHeaders: true, legacyHeaders: false,
    message: { message: 'Too many submissions. Please try again shortly.' } });
  const openCors = cors({ origin: true, methods: ['POST', 'OPTIONS'] });

  router.options('/api/capture/:key', openCors);
  router.post('/api/capture/:key', openCors, limiter, ...parsers, async (req, res) => {
    const wantsHtml = !req.is('application/json') && (req.headers.accept || '').includes('text/html');
    try {
      const b = req.body || {};
      // Honeypot: bots fill hidden fields, humans don't. Pretend success.
      if (b._hp || b.website_url) return wantsHtml ? res.send(thanksPage('We received your details.')) : res.status(201).json({ ok: true });

      const { data: s } = await supabase.from('settings').select('account_id')
        .eq('capture_key', String(req.params.key)).maybeSingle();
      if (!s) return res.status(404).json({ message: 'Unknown form.' });

      const utm = {};
      for (const k of UTM_KEYS) if (b[k]) utm[k] = String(b[k]).slice(0, 200);

      const { created } = await ingestLead(s.account_id, {
        name: b.name || [b.first_name, b.last_name].filter(Boolean).join(' '),
        email: b.email, phone: b.phone, company: b.company, message: b.message,
        source: b.source || (utm.gclid ? 'Google Ads' : utm.fbclid ? 'Meta Ads' : 'Website'),
        utm, landingPage: b.page_url || req.headers.referer,
        // Ads created in the app tag their links with the campaign id, which ties the lead to its ad spend.
        adCampaignId: /^\d+$/.test(utm.utm_id || '') ? utm.utm_id : null,
        consent: ['yes', 'true', 'on', true].includes(b.consent)
          ? { source: 'website_form', text: String(b.consent_text || 'Website form consent').slice(0, 500), ip: (req.headers['x-forwarded-for'] || req.ip || '').toString().split(',')[0].trim().slice(0, 64) }
          : null,
      });

      // Only allow redirects to http(s) URLs (no javascript: etc.).
      const redirect = typeof b.redirect === 'string' && /^https?:\/\//i.test(b.redirect) ? b.redirect : null;
      if (wantsHtml) return redirect ? res.redirect(303, redirect) : res.send(thanksPage('We received your details and will contact you shortly.'));
      res.status(201).json({ ok: true, created });
    } catch (e) {
      const status = e.status || 500;
      const message = status === 400 ? e.message : 'Could not submit the form.';
      if (status >= 500) console.error('[Capture]', e.message);
      if (wantsHtml) return res.status(status).send(thanksPage(message));
      res.status(status).json({ message });
    }
  });

  // Google Ads lead form webhook. Google sends the key we gave it in `google_key`.
  router.post('/webhook/google-leads', limiter, express.json({ limit: '100kb' }), async (req, res) => {
    try {
      const b = req.body || {};
      if (!b.google_key) return res.status(400).json({ message: 'Missing key.' });
      const { data: s } = await supabase.from('settings').select('account_id')
        .eq('google_webhook_key', String(b.google_key)).maybeSingle();
      if (!s) return res.status(403).json({ message: 'Invalid key.' });

      const col = {};
      const extra = [];
      for (const c of b.user_column_data || []) {
        const id = c.column_id || c.column_name;
        col[id] = c.string_value;
        if (!['FULL_NAME', 'FIRST_NAME', 'LAST_NAME', 'EMAIL', 'PHONE_NUMBER', 'COMPANY_NAME'].includes(id)) {
          extra.push(`${c.column_name || id}: ${c.string_value}`);
        }
      }

      await ingestLead(s.account_id, {
        name: col.FULL_NAME || [col.FIRST_NAME, col.LAST_NAME].filter(Boolean).join(' '),
        email: col.EMAIL, phone: col.PHONE_NUMBER, company: col.COMPANY_NAME,
        message: extra.join('\n') || null,
        source: b.is_test ? 'Google Ads (test)' : 'Google Ads',
        consent: { source: 'google_lead_form', text: 'Submitted Google Ads lead form' },
        campaignId: b.campaign_id ? String(b.campaign_id) : null,
        adPlatform: 'google', adCampaignId: b.campaign_id ? String(b.campaign_id) : null,
        formId: b.form_id ? String(b.form_id) : null,
        utm: { gclid: b.gcl_id || undefined, google_lead_id: b.lead_id || undefined, adgroup_id: b.adgroup_id || undefined },
      });
      res.status(200).json({});
    } catch (e) {
      console.error('[Google leads]', e.message);
      res.status(e.status || 500).json({ message: e.status === 400 ? e.message : 'Error' });
    }
  });

  return router;
}
