import supabase from '../config/supabaseClient.js';
import { pushToUser } from './push.js';

// In-app notifications. Rows are pushed to browsers via Supabase Realtime.
export const notify = async (accountId, userId, { type, title, body = null, leadId = null, taskId = null }) => {
  if (!userId) return;
  const { error } = await supabase.from('notifications').insert([{
    account_id: accountId, user_id: userId, type, title, body, lead_id: leadId, task_id: taskId,
  }]);
  if (error) console.error('[notify]', error.message);
  // Mirror to the user's phone / desktop as a push notification.
  pushToUser(userId, {
    title, body: body || '', tag: leadId || taskId || type,
    url: ['task_due', 'task_assigned', 'sla_breach', 'sla_escalation'].includes(type) || !leadId ? '/app/today' : `/app/chat?lead=${leadId}`,
    urgent: type === 'sla_breach' || type === 'sla_escalation',
  }).catch(e => console.error('[notify push]', e.message));
};

export const getManagerId = async (accountId) => {
  const { data } = await supabase.from('users').select('id')
    .eq('account_id', accountId).eq('role', 'admin').eq('is_active', true).maybeSingle();
  return data?.id || null;
};

export const notifyManager = async (accountId, payload) => notify(accountId, await getManagerId(accountId), payload);
