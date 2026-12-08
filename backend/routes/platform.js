import { Router } from 'express';
import crypto from 'crypto';
import supabase from '../config/supabaseClient.js';
import { getPricing, buildQuote } from '../services/pricing.js';

// Platform-owner API: issue and manage licenses for client companies.
// Guarded by a shared secret (PLATFORM_ADMIN_KEY) sent as `x-platform-key`.
// This is the vendor's back office, not a tenant feature.

const router = Router();

const platformAuth = (req, res, next) => {
  const expected = process.env.PLATFORM_ADMIN_KEY;
  if (!expected || expected.length < 24) {
    return res.status(503).json({ message: 'Platform admin is not configured.' });
  }
  const given = Buffer.from(String(req.headers['x-platform-key'] || ''));
  const want = Buffer.from(expected);
  if (given.length !== want.length || !crypto.timingSafeEqual(given, want)) {
    return res.status(401).json({ message: 'Invalid platform key.' });
  }
  next();
};

router.use(platformAuth);

// LF-XXXX-XXXX-XXXX-XXXX, no ambiguous characters.
export const generateLicenseKey = () => {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(16);
  const groups = [];
  for (let g = 0; g < 4; g++) {
    let part = '';
    for (let i = 0; i < 4; i++) part += alphabet[bytes[g * 4 + i] % alphabet.length];
    groups.push(part);
  }
  return `LF-${groups.join('-')}`;
};

const PLANS = ['free', 'pro', 'enterprise'];

// POST /platform/licenses — issue a new key
router.post('/licenses', async (req, res) => {
  try {
    const { plan = 'pro', maxEmployees = 5, maxLeads = null, issuedTo, notes, expiresAt, features, billingCycle = 'monthly' } = req.body;
    const pricing = await getPricing();
    const allFeatures = Object.keys(pricing.features);
    const chosenFeatures = features === undefined ? allFeatures : features;
    if (!Array.isArray(chosenFeatures) || chosenFeatures.some(f => !allFeatures.includes(f))) {
      return res.status(400).json({ message: 'Invalid features.' });
    }
    if (!['monthly', 'annual'].includes(billingCycle)) return res.status(400).json({ message: 'Invalid billing cycle.' });
    if (!PLANS.includes(plan)) return res.status(400).json({ message: 'Invalid plan.' });
    if (!Number.isInteger(maxEmployees) || maxEmployees < 0) {
      return res.status(400).json({ message: 'maxEmployees must be a non-negative integer.' });
    }
    if (expiresAt && Number.isNaN(Date.parse(expiresAt))) {
      return res.status(400).json({ message: 'expiresAt must be a valid date.' });
    }

    const { data, error } = await supabase.from('licenses').insert([{
      license_key: generateLicenseKey(),
      plan,
      max_employees: maxEmployees,
      max_leads: maxLeads,
      issued_to: issuedTo || null,
      notes: notes || null,
      expires_at: expiresAt || null,
      features: chosenFeatures,
      billing_cycle: billingCycle,
    }]).select().single();
    if (error) throw error;
    res.status(201).json(data);
  } catch (e) {
    console.error('[Platform issue license]', e.message);
    res.status(500).json({ message: 'Could not issue license.' });
  }
});

// GET /platform/licenses — all licenses with the company each is bound to
router.get('/licenses', async (_req, res) => {
  try {
    const { data, error } = await supabase
      .from('licenses')
      .select('*, accounts(id, name, created_at)')
      .order('created_at', { ascending: false });
    if (error) throw error;
    res.json(data || []);
  } catch (e) {
    res.status(500).json({ message: 'Could not list licenses.' });
  }
});

// PATCH /platform/licenses/:id — renew, resize seats, suspend, revoke
router.patch('/licenses/:id', async (req, res) => {
  try {
    const map = { plan: 'plan', maxEmployees: 'max_employees', maxLeads: 'max_leads',
      expiresAt: 'expires_at', status: 'status', features: 'features', billingCycle: 'billing_cycle', notes: 'notes', issuedTo: 'issued_to' };
    const updates = {};
    for (const [k, col] of Object.entries(map)) if (req.body[k] !== undefined) updates[col] = req.body[k];

    if (updates.plan && !PLANS.includes(updates.plan)) return res.status(400).json({ message: 'Invalid plan.' });
    if (updates.status && !['unused', 'active', 'suspended', 'revoked'].includes(updates.status)) {
      return res.status(400).json({ message: 'Invalid status.' });
    }
    if (updates.features !== undefined) {
      const all = Object.keys((await getPricing()).features);
      if (!Array.isArray(updates.features) || updates.features.some(f => !all.includes(f))) return res.status(400).json({ message: 'Invalid features.' });
    }
    if (Object.keys(updates).length === 0) return res.status(400).json({ message: 'Nothing to update.' });

    const { data, error } = await supabase.from('licenses')
      .update(updates).eq('id', req.params.id).select().single();
    if (error) throw error;

    // Keep the tenant's displayed plan in sync with its license.
    if (data.account_id && updates.plan) {
      await supabase.from('accounts').update({ plan: data.plan }).eq('id', data.account_id);
    }
    res.json(data);
  } catch (e) {
    res.status(500).json({ message: 'Could not update license.' });
  }
});

// ─── Price list ────────────────────────────────────────────────────────────────
router.get('/pricing', async (_req, res) => {
  try { res.json(await getPricing()); } catch { res.status(500).json({ message: 'Could not load pricing.' }); }
});

router.put('/pricing', async (req, res) => {
  try {
    const c = req.body;
    const num = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0;
    const okFeatures = c?.features && typeof c.features === 'object' && Object.values(c.features).every(f => f && typeof f.label === 'string' && num(f.price));
    const okTiers = Array.isArray(c?.volume_discounts) && c.volume_discounts.every(t => Number.isInteger(t.from) && num(t.percent) && t.percent <= 100);
    if (!c || typeof c.currency !== 'string' || !num(c.manager_price) || !num(c.employee_price) ||
        !Number.isInteger(c.min_employees) || !Number.isInteger(c.max_employees) || c.min_employees > c.max_employees ||
        !num(c.annual_discount_percent) || c.annual_discount_percent > 100 || !okFeatures || !okTiers) {
      return res.status(400).json({ message: 'Invalid pricing configuration.' });
    }
    buildQuote({ employees: c.min_employees, features: Object.keys(c.features) }, c); // sanity check
    const { error } = await supabase.from('pricing_config').upsert({ id: 1, config: c, updated_at: new Date().toISOString() });
    if (error) throw error;
    res.json(c);
  } catch (e) { res.status(e.status || 500).json({ message: e.status ? e.message : 'Could not save pricing.' }); }
});

// ─── Customer change requests ──────────────────────────────────────────────────
router.get('/requests', async (req, res) => {
  try {
    let q = supabase.from('license_requests').select('*, accounts(name), licenses(license_key, max_employees, features)')
      .order('created_at', { ascending: false }).limit(200);
    if (req.query.status) q = q.eq('status', req.query.status);
    const { data, error } = await q;
    if (error) throw error;
    res.json(data || []);
  } catch { res.status(500).json({ message: 'Could not list requests.' }); }
});

// Approve: apply seats + features, and extend validity by one billing period.
router.post('/requests/:id/approve', async (req, res) => {
  try {
    const { data: r } = await supabase.from('license_requests').select('*').eq('id', req.params.id).maybeSingle();
    if (!r || r.status !== 'pending') return res.status(404).json({ message: 'No pending request found.' });

    const { data: lic } = await supabase.from('licenses').select('expires_at').eq('id', r.license_id).single();
    const base = lic.expires_at && new Date(lic.expires_at) > new Date() ? new Date(lic.expires_at) : new Date();
    if (r.billing_cycle === 'annual') base.setFullYear(base.getFullYear() + 1); else base.setMonth(base.getMonth() + 1);

    const { error } = await supabase.from('licenses').update({
      max_employees: r.requested_employees, features: r.requested_features, billing_cycle: r.billing_cycle,
      expires_at: base.toISOString(), status: 'active',
    }).eq('id', r.license_id);
    if (error) throw error;

    await supabase.from('license_requests').update({ status: 'approved', decided_at: new Date().toISOString() }).eq('id', r.id);
    res.json({ message: 'Approved and applied.', expiresAt: base.toISOString() });
  } catch { res.status(500).json({ message: 'Could not approve request.' }); }
});

router.post('/requests/:id/reject', async (req, res) => {
  try {
    const { data, error } = await supabase.from('license_requests')
      .update({ status: 'rejected', decided_at: new Date().toISOString(), note: req.body?.note || null })
      .eq('id', req.params.id).eq('status', 'pending').select('id');
    if (error) throw error;
    if (!data?.length) return res.status(404).json({ message: 'No pending request found.' });
    res.json({ message: 'Rejected.' });
  } catch { res.status(500).json({ message: 'Could not reject request.' }); }
});

export default router;
