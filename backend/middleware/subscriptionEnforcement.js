import supabase from '../config/supabaseClient.js';

// Fallback lead caps by plan when the license has no explicit max_leads.
const PLAN_LEAD_LIMITS = { free: 100, pro: 10000, enterprise: Infinity };

// Remaining lead capacity for an account (Infinity when unlimited).
export const leadCapacity = async (accountId, license) => {
  const cap = license?.max_leads ?? PLAN_LEAD_LIMITS[license?.plan] ?? PLAN_LEAD_LIMITS.free;
  if (cap === Infinity) return Infinity;
  const { count } = await supabase
    .from('leads').select('*', { count: 'exact', head: true }).eq('account_id', accountId);
  return Math.max(0, cap - (count || 0));
};

// Employee seats left (the manager does not consume a seat).
export const seatsLeft = async (accountId, license) => {
  const max = license?.max_employees ?? 0;
  const { count } = await supabase
    .from('users').select('*', { count: 'exact', head: true })
    .eq('account_id', accountId).eq('role', 'agent');
  return Math.max(0, max - (count || 0));
};

// Gate on POST creates. License validity itself is already enforced in `auth`.
export const enforceSubscription = async (req, res, next) => {
  try {
    const { accountId } = req.user;
    const license = req.license;
    if (!license) return res.status(402).json({ code: 'LICENSE_MISSING', message: 'No license attached.' });

    if (req.method === 'POST') {
      if (req.originalUrl.startsWith('/api/leads')) {
        const incoming = req.originalUrl.startsWith('/api/leads/bulk')
          ? (Array.isArray(req.body?.leads) ? req.body.leads.length : 0)
          : 1;
        const remaining = await leadCapacity(accountId, license);
        if (remaining < incoming) {
          return res.status(403).json({
            code: 'LEAD_LIMIT',
            message: `Lead limit reached for your license (${remaining} left). Please upgrade.`,
          });
        }
      }

      if (req.originalUrl.startsWith('/api/auth/register')) {
        const left = await seatsLeft(accountId, license);
        if (left < 1) {
          return res.status(403).json({
            code: 'SEAT_LIMIT',
            message: `Employee limit of ${license.max_employees} reached for your license. Please upgrade.`,
          });
        }
      }
    }

    next();
  } catch (err) {
    res.status(500).json({ message: 'Subscription check failed' });
  }
};
