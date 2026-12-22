import supabase from '../config/supabaseClient.js';

// Employees only see leads assigned to them or unassigned, unless the manager set
// visibility to "all". The manager always sees everything.

export const employeeVisibility = async (accountId) => {
  const { data } = await supabase.from('settings').select('employee_lead_visibility').eq('account_id', accountId).maybeSingle();
  return data?.employee_lead_visibility || 'own';
};

// The rule as a PostgREST `or` filter, or null when the user may see every lead.
// Returns a string, never a query builder: a builder is "thenable", so returning one
// from an async function RUNS the query there and hands back its result instead.
export const leadScopeFilter = async (req) => {
  if (req.user.role === 'admin') return null;
  if ((await employeeVisibility(req.user.accountId)) === 'all') return null;
  return `assigned_to.eq.${req.user._id},assigned_to.is.null`;
};

// Route guard for anything addressing a single lead.
export async function leadAccess(req, res, next) {
  try {
    if (req.user.role === 'admin') return next();
    const leadId = req.params.id || req.params.leadId || req.query.lead_id || req.body?.lead_id || req.body?.leadId;
    if (!leadId) return next();
    const { data: lead } = await supabase.from('leads').select('assigned_to')
      .eq('id', leadId).eq('account_id', req.user.accountId).maybeSingle();
    if (!lead) return res.status(404).json({ message: 'Lead not found.' });
    if (!lead.assigned_to || lead.assigned_to === req.user._id) return next();
    if ((await employeeVisibility(req.user.accountId)) === 'all') return next();
    return res.status(403).json({ message: 'This lead is assigned to someone else.' });
  } catch {
    return res.status(500).json({ message: 'Access check failed.' });
  }
}
