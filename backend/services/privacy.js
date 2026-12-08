import crypto from 'crypto';
import supabase from '../config/supabaseClient.js';

const h = (v) => crypto.createHash('sha256').update(v).digest('hex');
export const emailHash = (e) => (e ? h(String(e).trim().toLowerCase()) : null);
export const phoneHash = (p) => { const d = String(p || '').replace(/\D/g, '').slice(-10); return d.length >= 7 ? h(d) : null; };

// True if this person asked to be erased from this company's CRM.
export async function isSuppressed(accountId, { email, phone }) {
  const eh = emailHash(email), ph = phoneHash(phone);
  if (!eh && !ph) return false;
  const ors = [eh && `email_hash.eq.${eh}`, ph && `phone_hash.eq.${ph}`].filter(Boolean).join(',');
  const { data } = await supabase.from('suppressions').select('id').eq('account_id', accountId).or(ors).limit(1);
  return !!data?.length;
}

// The person came back on their own (submitted a form / messaged us): lift the suppression.
export async function liftSuppression(accountId, { email, phone }) {
  const eh = emailHash(email), ph = phoneHash(phone);
  if (eh) await supabase.from('suppressions').delete().eq('account_id', accountId).eq('email_hash', eh);
  if (ph) await supabase.from('suppressions').delete().eq('account_id', accountId).eq('phone_hash', ph);
}

export const recordConsent = (accountId, leadId, { channel = 'all', action, source, text = null, ip = null, actorId = null }) =>
  supabase.from('consent_events').insert([{ account_id: accountId, lead_id: leadId, channel, action, source, text, ip, actor_id: actorId }])
    .then(({ error }) => { if (error) console.error('[consent]', error.message); });

// Everything we hold about one lead, for a data access request.
export async function exportLead(accountId, leadId) {
  const q = (table, col = 'lead_id') => supabase.from(table).select('*').eq('account_id', accountId).eq(col, leadId);
  const [lead, activities, conversations, chat, tasks, enrollments, consent, emailEvents] = await Promise.all([
    supabase.from('leads').select('*').eq('account_id', accountId).eq('id', leadId).maybeSingle(),
    q('lead_activities'), q('conversations'), q('chat_messages'), q('tasks'), q('sequence_enrollments'), q('consent_events'), q('email_events'),
  ]);
  if (!lead.data) return null;
  return {
    exported_at: new Date().toISOString(),
    lead: lead.data,
    consent_history: consent.data || [],
    conversations: conversations.data || [],
    chat_messages: chat.data || [],
    activities: activities.data || [],
    tasks: tasks.data || [],
    sequences: enrollments.data || [],
    email_events: emailEvents.data || [],
  };
}

// Permanently delete a lead and everything linked to it, leaving only a hashed tombstone.
export async function eraseLead(accountId, leadId) {
  const { data: lead } = await supabase.from('leads').select('id, email, phone, meta_lead_id')
    .eq('account_id', accountId).eq('id', leadId).maybeSingle();
  if (!lead) return null;

  await supabase.from('suppressions').insert([{ account_id: accountId, email_hash: emailHash(lead.email), phone_hash: phoneHash(lead.phone) }]);
  // Rows without FK cascades / that keep identity elsewhere.
  await Promise.all([
    supabase.from('chat_messages').delete().eq('account_id', accountId).eq('lead_id', leadId),
    supabase.from('notifications').delete().eq('account_id', accountId).eq('lead_id', leadId),
    supabase.from('email_events').delete().eq('account_id', accountId).eq('lead_id', leadId),
    lead.meta_lead_id ? supabase.from('lead_queue').delete().eq('account_id', accountId).eq('meta_lead_id', lead.meta_lead_id) : null,
  ].filter(Boolean));
  // consent_events keep the record that consent was withdrawn, but lose the link (FK SET NULL).
  const { error } = await supabase.from('leads').delete().eq('account_id', accountId).eq('id', leadId);
  if (error) throw error;
  return { erased: true, ref: h(`${accountId}:${leadId}`).slice(0, 16) };
}
