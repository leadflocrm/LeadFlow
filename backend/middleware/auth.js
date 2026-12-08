import supabase from '../config/supabaseClient.js';

// Authenticator assurance level from a (already verified) Supabase JWT.
export const tokenAal = (jwt) => {
  try { return JSON.parse(Buffer.from(String(jwt).split('.')[1], 'base64url').toString()).aal || 'aal1'; } catch { return 'aal1'; }
};

// Returns an error descriptor if the tenant's license does not allow access, else null.
export const licenseProblem = (account, license) => {
  if (!account || account.status === 'inactive') {
    return { code: 'ACCOUNT_INACTIVE', message: 'Account is inactive. Please contact support.' };
  }
  if (!license) {
    return { code: 'LICENSE_MISSING', message: 'No license is attached to this account.' };
  }
  if (license.status === 'suspended' || license.status === 'revoked') {
    return { code: 'LICENSE_SUSPENDED', message: `This license has been ${license.status}. Please contact support.` };
  }
  if (license.expires_at && new Date(license.expires_at) < new Date()) {
    return { code: 'LICENSE_EXPIRED', message: 'Your license has expired. Please renew to continue.' };
  }
  return null;
};

// Paid add-ons: URL prefix -> feature key. Read-only status endpoints stay open so the UI
// can render a "locked" state; anything that sends, connects or runs is gated.
const FEATURE_ROUTES = [
  { prefix: '/api/ai', feature: 'ai' },
  { prefix: '/api/workflows', feature: 'workflows' },
  { prefix: '/api/sequences', feature: 'workflows' },
  { prefix: '/api/whatsapp', feature: 'whatsapp' },
  { prefix: '/api/campaigns/send-whatsapp', feature: 'whatsapp' },
  { prefix: '/api/campaigns/whatsapp', feature: 'whatsapp' },
  { prefix: '/api/meta', feature: 'meta' },
  { prefix: '/api/settings/whatsapp', feature: 'whatsapp', writesOnly: true },
  { prefix: '/api/settings/meta', feature: 'meta', writesOnly: true },
  { prefix: '/api/settings/capi', feature: 'meta' },
];

export const lockedFeature = (url, method, license) => {
  const rule = FEATURE_ROUTES.find(r => url.startsWith(r.prefix) && (!r.writesOnly || method !== 'GET'));
  if (!rule) return null;
  const has = Array.isArray(license?.features) && license.features.includes(rule.feature);
  return has ? null : rule.feature;
};

// Verify the Supabase JWT, then load tenant + role + license in one query.
export const auth = async (req, res, next) => {
  try {
    const header = req.headers.authorization;
    if (!header || !header.startsWith('Bearer ')) {
      return res.status(401).json({ message: 'No token provided. Please log in.' });
    }
    const token = header.split(' ')[1];

    const { data: { user }, error } = await supabase.auth.getUser(token);
    if (error || !user) {
      return res.status(401).json({ message: 'Invalid or expired token. Please log in again.' });
    }

    // Two-factor: if this person turned it on, a password-only (aal1) token is not enough.
    // The token was just verified by Supabase above, so reading its claims is safe.
    if (user.factors?.some(f => f.status === 'verified') && tokenAal(token) !== 'aal2') {
      return res.status(401).json({ code: 'MFA_REQUIRED', message: 'Enter the code from your authenticator app to continue.' });
    }

    // Service role bypasses RLS, so tenant context must come from this lookup only.
    const { data: profile, error: profileError } = await supabase
      .from('users')
      .select('account_id, role, is_active, accounts(status, plan)')
      .eq('id', user.id)
      .single();

    if (profileError || !profile || !profile.is_active) {
      return res.status(401).json({ message: 'User mapping not found or deactivated.' });
    }

    const { data: license, error: licenseError } = await supabase
      .from('licenses')
      .select('id, status, expires_at, plan, max_employees, max_leads, features, billing_cycle')
      .eq('account_id', profile.account_id)
      .maybeSingle();
    // A failed lookup is an outage, not "no license": don't lock customers out for it.
    if (licenseError) {
      return res.status(503).json({ code: 'SERVICE_UNAVAILABLE', message: 'Temporary problem checking your license. Please try again in a moment.' });
    }

    // Licensing is enforced on every authenticated request (reads included).
    // /api/auth/me and /api/subscription/current stay reachable so the UI can show why.
    const problem = licenseProblem(profile.accounts, license);
    const allowWhenBlocked = req.originalUrl.startsWith('/api/auth/me') ||
      req.originalUrl.startsWith('/api/subscription');
    if (problem && !allowWhenBlocked) {
      return res.status(402).json(problem);
    }

    const locked = !problem && lockedFeature(req.originalUrl, req.method, license);
    if (locked) {
      return res.status(403).json({
        code: 'FEATURE_LOCKED', feature: locked,
        message: `Your subscription does not include this feature (${locked}). Add it under Subscription.`,
      });
    }

    req.user = {
      _id: user.id,
      id: user.id,
      accountId: profile.account_id,
      role: profile.role,
    };
    req.license = license || null;
    req.licenseProblem = problem;
    next();
  } catch (err) {
    return res.status(500).json({ message: 'Internal Server Error during auth checks.' });
  }
};

// Only the manager (role 'admin') — one per license.
export const adminOnly = (req, res, next) => {
  if (req.user?.role !== 'admin') {
    return res.status(403).json({ message: 'Manager access required.' });
  }
  next();
};
