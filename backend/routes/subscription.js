import { Router } from 'express';
import supabase from '../config/supabaseClient.js';
import { auth } from '../middleware/auth.js';
import { adminOnly } from '../middleware/role.js';
import { getPricing, buildQuote } from '../services/pricing.js';

// Manager-facing subscription configurator. Prices are always computed server-side from the
// platform price list; the client only sends choices. Changes become a request that the
// platform owner approves (no payment gateway is wired in).
const router = Router();
const safe = (e) => (e.status ? e.message : 'An unexpected error occurred.');

const employeeCount = async (accountId) => {
  const { count } = await supabase.from('users').select('*', { count: 'exact', head: true })
    .eq('account_id', accountId).eq('role', 'agent');
  return count || 0;
};

// Price list + the company's current configuration.
router.get('/options', auth, adminOnly, async (req, res) => {
  try {
    const cfg = await getPricing();
    const used = await employeeCount(req.user.accountId);
    const { data: pending } = await supabase.from('license_requests').select('*')
      .eq('account_id', req.user.accountId).eq('status', 'pending').maybeSingle();
    res.json({
      pricing: cfg,
      current: {
        employees: req.license?.max_employees ?? 0, employeesUsed: used,
        features: req.license?.features || [], cycle: req.license?.billing_cycle || 'monthly',
        expiresAt: req.license?.expires_at || null,
      },
      pending: pending || null,
    });
  } catch (e) { res.status(500).json({ message: safe(e) }); }
});

// Live price for any configuration.
router.post('/quote', auth, adminOnly, async (req, res) => {
  try {
    const { employees, features, cycle } = req.body;
    res.json(buildQuote({ employees: Number(employees), features: features || [], cycle }, await getPricing()));
  } catch (e) { res.status(e.status || 500).json({ message: safe(e) }); }
});

// Ask for a new configuration. One open request per company.
router.post('/request', auth, adminOnly, async (req, res) => {
  try {
    const { employees, features, cycle, note } = req.body;
    const n = Number(employees);
    const quote = buildQuote({ employees: n, features: features || [], cycle }, await getPricing());

    const used = await employeeCount(req.user.accountId);
    if (n < used) {
      return res.status(400).json({ message: `You already have ${used} employees. Remove some before choosing fewer seats.` });
    }
    if (!req.license) return res.status(400).json({ message: 'No license attached to this account.' });

    const { data, error } = await supabase.from('license_requests').insert([{
      account_id: req.user.accountId, license_id: req.license.id,
      requested_employees: n, requested_features: quote.features, billing_cycle: quote.cycle,
      quote, note: note ? String(note).slice(0, 500) : null, created_by: req.user._id,
    }]).select().single();
    if (error) {
      if (error.code === '23505') return res.status(409).json({ message: 'You already have a pending request. Wait for it to be reviewed.' });
      throw error;
    }
    res.status(201).json({ message: 'Request sent. You will be activated once it is approved.', request: data });
  } catch (e) { res.status(e.status || 500).json({ message: safe(e) }); }
});

router.delete('/request', auth, adminOnly, async (req, res) => {
  try {
    await supabase.from('license_requests').delete().eq('account_id', req.user.accountId).eq('status', 'pending');
    res.json({ message: 'Request cancelled.' });
  } catch (e) { res.status(500).json({ message: safe(e) }); }
});

export default router;
