import express, { Router } from 'express';
import rateLimit from 'express-rate-limit';
import supabase from '../config/supabaseClient.js';
import { verifyToken } from '../services/email.js';
import { recordConsent } from '../services/privacy.js';

// PUBLIC endpoints embedded in emails: open pixel, click redirect, unsubscribe.
// Every link carries an HMAC-signed token, so ids can't be guessed and the click
// redirect can't be abused as an open redirect.

const PIXEL = Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64');
const page = (title, body) => `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}</title><body style="font-family:system-ui;display:grid;place-items:center;min-height:90vh;margin:0;padding:16px">
<div style="max-width:420px;text-align:center">${body}</div></body>`;

export default function trackingRoutes() {
  const router = Router();
  const limiter = rateLimit({ windowMs: 60 * 1000, max: 120, standardHeaders: true, legacyHeaders: false });

  router.get('/t/o/:token.gif', limiter, async (req, res) => {
    // Webmail loads this from its own origin; helmet's same-origin CORP would block it.
    res.set({ 'Content-Type': 'image/gif', 'Cache-Control': 'no-store, max-age=0', 'Cross-Origin-Resource-Policy': 'cross-origin' }).send(PIXEL);
    const t = verifyToken(req.params.token);
    if (!t?.c) return;
    try {
      const { data } = await supabase.from('conversations').update({ opened_at: new Date().toISOString(), status: 'read' })
        .eq('id', t.c).eq('account_id', t.a).is('opened_at', null).select('id');
      if (data?.length) await supabase.from('email_events').insert([{ account_id: t.a, lead_id: t.l, conversation_id: t.c, type: 'open' }]);
    } catch (e) { console.error('[open]', e.message); }
  });

  router.get('/t/c/:token', limiter, async (req, res) => {
    const t = verifyToken(req.params.token);
    if (!t?.u || !/^https?:\/\//i.test(t.u)) return res.status(400).send(page('Link expired', '<p>This link is not valid.</p>'));
    res.redirect(302, t.u);
    try {
      await supabase.from('conversations').update({ clicked_at: new Date().toISOString() }).eq('id', t.c).eq('account_id', t.a).is('clicked_at', null);
      await supabase.from('email_events').insert([{ account_id: t.a, lead_id: t.l, conversation_id: t.c, type: 'click', url: t.u.slice(0, 1000) }]);
    } catch (e) { console.error('[click]', e.message); }
  });

  const unsubscribe = async (t) => {
    await supabase.from('leads').update({ email_opt_out: true }).eq('id', t.l).eq('account_id', t.a);
    await supabase.from('email_events').insert([{ account_id: t.a, lead_id: t.l, type: 'unsubscribe' }]);
    await supabase.from('lead_activities').insert([{ account_id: t.a, lead_id: t.l, type: 'opted_out', metadata: { channel: 'email' } }]);
    await recordConsent(t.a, t.l, { channel: 'email', action: 'withdrawn', source: 'unsubscribe_link' });
  };

  // GET shows a confirm button (mail scanners prefetch links; they must not unsubscribe people).
  router.get('/u/:token', limiter, (req, res) => {
    const t = verifyToken(req.params.token);
    if (!t?.l) return res.status(400).send(page('Invalid link', '<p>This unsubscribe link is not valid.</p>'));
    res.send(page('Unsubscribe', `<h1>Unsubscribe?</h1><p>You will stop receiving marketing emails from us.</p>
<form method="POST"><button style="padding:12px 20px;font-size:16px;border-radius:8px;border:0;background:#4f6ef7;color:#fff;cursor:pointer">Unsubscribe</button></form>`));
  });

  // POST: the button above, and RFC 8058 one-click from mail clients.
  router.post('/u/:token', limiter, express.urlencoded({ extended: false, limit: '2kb' }), async (req, res) => {
    const t = verifyToken(req.params.token);
    if (!t?.l) return res.status(400).send(page('Invalid link', '<p>This unsubscribe link is not valid.</p>'));
    try { await unsubscribe(t); } catch (e) { console.error('[unsub]', e.message); }
    res.send(page('Unsubscribed', '<h1>You are unsubscribed</h1><p>You will not receive further marketing emails.</p>'));
  });

  return router;
}
