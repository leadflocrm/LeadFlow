import supabase from '../config/supabaseClient.js';

// Records every successful state-changing API call made by a signed-in user.
// Logs WHAT changed (field names), never the values, so secrets and personal data stay out.

const SKIP = [/^\/api\/notifications\/read/, /^\/api\/subscription\/quote/, /^\/api\/ai\//, /^\/api\/whatsapp\/estimate/];
const SECRETISH = /pass|secret|token|key|api_key/i;

// Readable action names for common routes; anything else falls back to "METHOD /path".
const NAMES = [
  [/^POST \/api\/auth\/register$/, 'team.member_added'],
  [/^PATCH \/api\/auth\/users\/:id$/, 'team.member_updated'],
  [/^DELETE \/api\/auth\/users\/:id$/, 'team.member_removed'],
  [/^POST \/api\/leads$/, 'lead.created'],
  [/^POST \/api\/leads\/bulk$/, 'lead.bulk_imported'],
  [/^PATCH \/api\/leads\/:id$/, 'lead.updated'],
  [/^DELETE \/api\/leads\/:id$/, 'lead.deleted'],
  [/^POST \/api\/leads\/(bulk-)?assign$/, 'lead.assigned'],
  [/^GET \/api\/leads\/export\/csv$/, 'data.exported'],
  [/^POST \/api\/settings\/(\w+)/, 'settings.updated'],
  [/^PATCH \/api\/settings\/(\w+)/, 'settings.updated'],
  [/^POST \/api\/meta\/(connect-page|exchange-token|disconnect|ad-account)$/, 'integration.meta'],
  [/^POST \/api\/meta\/ads$/, 'ad.created'],
  [/^PATCH \/api\/meta\/ads\/campaigns\/:id$/, 'ad.updated'],
  [/^POST \/api\/meta\/ads\/forms$/, 'ad.form_created'],
  [/^(POST|PATCH|DELETE) \/api\/sequences/, 'sequence.changed'],
  [/^POST \/api\/campaigns\/whatsapp\/broadcast$/, 'campaign.broadcast_sent'],
  [/^POST \/api\/subscription\/request$/, 'subscription.change_requested'],
];

const routeOf = (req) => (req.baseUrl || '') + (req.route?.path || req.path);

export function auditTrail(req, res, next) {
  const audited = req.method !== 'GET' || req.path === '/api/leads/export/csv';
  if (!audited || !req.path.startsWith('/api/') || SKIP.some(r => r.test(req.path))) return next();

  res.on('finish', () => {
    if (res.statusCode >= 400 || !req.user?.accountId) return;
    const route = routeOf(req);
    const sig = `${req.method} ${route}`;
    const action = NAMES.find(([re]) => re.test(sig))?.[1] || sig;
    const fields = req.body && typeof req.body === 'object' && !Array.isArray(req.body)
      ? Object.keys(req.body).filter(k => !SECRETISH.test(k)).slice(0, 30) : [];
    const secretsChanged = req.body && typeof req.body === 'object'
      ? Object.keys(req.body).filter(k => SECRETISH.test(k) && req.body[k]).length > 0 : false;

    supabase.from('audit_logs').insert([{
      account_id: req.user.accountId,
      actor_id: req.user._id,
      action,
      target_type: route.split('/')[2] || null,
      target_id: req.params?.id || req.params?.leadId || null,
      summary: sig,
      metadata: { fields, ...(secretsChanged ? { credentials_changed: true } : {}), ...(Array.isArray(req.body?.leads) ? { count: req.body.leads.length } : {}) },
      ip: (req.headers['x-forwarded-for'] || req.ip || '').toString().split(',')[0].trim().slice(0, 64),
      user_agent: (req.headers['user-agent'] || '').slice(0, 300),
    }]).then(({ error }) => { if (error) console.error('[audit]', error.message); });
  });
  next();
}

// Explicit entries for actions that need more context than the generic trail.
export const audit = (req, action, { targetType = null, targetId = null, summary = null, metadata = {} } = {}) =>
  supabase.from('audit_logs').insert([{
    account_id: req.user.accountId, actor_id: req.user._id, action, target_type: targetType, target_id: targetId,
    summary, metadata, ip: (req.headers['x-forwarded-for'] || req.ip || '').toString().split(',')[0].trim().slice(0, 64),
    user_agent: (req.headers['user-agent'] || '').slice(0, 300),
  }]).then(({ error }) => { if (error) console.error('[audit]', error.message); });
