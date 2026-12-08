import supabase from '../config/supabaseClient.js';
import { sendToLead as sendWhatsApp } from './whatsapp.js';
import { sendEmailToLead, renderVars } from './email.js';
import { getManagerId, notify } from './notify.js';

// Nurture sequence engine.
// Each enrollment walks the sequence's steps. Before every step it re-checks the stop rules
// (reply, won/lost, opt-out) and shifts the send time out of quiet hours.

export const CHANNELS = ['whatsapp', 'email', 'task', 'status', 'notify'];
const MAX_STEPS = 20;
const MAX_DELAY = 60 * 24 * 90; // 90 days

export const validateSteps = (steps) => {
  if (!Array.isArray(steps) || steps.length === 0) return 'Add at least one step.';
  if (steps.length > MAX_STEPS) return `A sequence can have at most ${MAX_STEPS} steps.`;
  for (const [i, s] of steps.entries()) {
    const n = i + 1;
    if (!CHANNELS.includes(s.channel)) return `Step ${n}: choose WhatsApp, email or task.`;
    const d = Number(s.delayMinutes);
    if (!Number.isInteger(d) || d < 0 || d > MAX_DELAY) return `Step ${n}: wait must be between 0 minutes and 90 days.`;
    if (s.channel === 'whatsapp' && !s.templateName && !s.text?.trim()) return `Step ${n}: pick a WhatsApp template (or enter text for contacts who messaged in the last 24h).`;
    if (s.channel === 'email' && (!s.subject?.trim() || !s.body?.trim())) return `Step ${n}: email needs a subject and a message.`;
    if (s.channel === 'task' && !s.title?.trim()) return `Step ${n}: task needs a title.`;
    if (s.channel === 'status' && !s.status?.trim()) return `Step ${n}: choose the status to move the lead to.`;
    if (s.channel === 'notify' && !s.title?.trim()) return `Step ${n}: alert needs a message.`;
    if (s.channel === 'notify' && s.notifyWho && !['owner', 'manager'].includes(s.notifyWho)) return `Step ${n}: choose who to alert.`;
  }
  return null;
};

// ─── Quiet hours in the company's timezone ───────────────────────────────────
const localParts = (date, tz) => {
  const p = new Intl.DateTimeFormat('en-US', { timeZone: tz || 'UTC', hour: 'numeric', hourCycle: 'h23', weekday: 'short' }).formatToParts(date);
  return { hour: Number(p.find(x => x.type === 'hour').value), weekday: p.find(x => x.type === 'weekday').value };
};

export const isQuiet = (date, seq, tz) => {
  const { hour, weekday } = localParts(date, tz);
  if (seq.skip_weekends && (weekday === 'Sat' || weekday === 'Sun')) return true;
  const { quiet_start: s, quiet_end: e } = seq;
  if (s === e) return false;                       // no quiet window
  return s < e ? hour >= s && hour < e : hour >= s || hour < e; // window may wrap midnight
};

// Earliest moment >= `date` outside quiet hours (15-minute steps, DST-safe, max 4 days).
export const nextSendable = (date, seq, tz) => {
  let t = new Date(date);
  for (let i = 0; i < 4 * 24 * 4 && isQuiet(t, seq, tz); i++) {
    t = new Date(t.getTime() + 15 * 60000);
    t.setUTCMinutes(Math.floor(t.getUTCMinutes() / 15) * 15, 0, 0);
  }
  return t;
};

const loadContext = async (accountId) => {
  const { data } = await supabase.from('settings').select('timezone, won_statuses, lost_statuses').eq('account_id', accountId).single();
  return {
    tz: data?.timezone || 'UTC',
    won: new Set(data?.won_statuses || ['Closed', 'Won']),
    lost: new Set(data?.lost_statuses || ['Lost']),
  };
};

// ─── Enrolment ──────────────────────────────────────────────────────────────
export async function enrollLeads(accountId, sequence, leadIds, enrolledBy = null) {
  const ctx = await loadContext(accountId);
  const first = Number(sequence.steps?.[0]?.delayMinutes || 0);
  const runAt = nextSendable(new Date(Date.now() + first * 60000), sequence, ctx.tz).toISOString();

  const { data: leads } = await supabase.from('leads').select('id, status').eq('account_id', accountId).in('id', leadIds.slice(0, 5000));
  const eligible = (leads || []).filter(l => !ctx.won.has(l.status) && !ctx.lost.has(l.status)).map(l => l.id);
  if (!eligible.length) return { enrolled: 0, skipped: leadIds.length };

  const { data: active } = await supabase.from('sequence_enrollments').select('lead_id')
    .eq('sequence_id', sequence.id).eq('status', 'active').in('lead_id', eligible);
  const already = new Set((active || []).map(a => a.lead_id));
  const rows = eligible.filter(id => !already.has(id)).map(lead_id => ({
    account_id: accountId, sequence_id: sequence.id, lead_id, next_run_at: runAt, enrolled_by: enrolledBy,
  }));
  for (let i = 0; i < rows.length; i += 500) {
    const { error } = await supabase.from('sequence_enrollments').insert(rows.slice(i, i + 500));
    if (error && error.code !== '23505') throw error;
  }
  return { enrolled: rows.length, skipped: leadIds.length - rows.length };
}

// Called for every newly created lead.
export async function autoEnrollNewLead(accountId, lead) {
  try {
    const { data: seqs } = await supabase.from('sequences').select('*')
      .eq('account_id', accountId).eq('is_active', true).eq('trigger', 'lead_created');
    for (const s of seqs || []) {
      const srcs = (s.trigger_sources || []).map(x => x.toLowerCase());
      if (srcs.length && !srcs.includes(String(lead.source || '').toLowerCase())) continue;
      await enrollLeads(accountId, s, [lead.id], null);
    }
  } catch (e) { console.error('[autoEnroll]', e.message); }
}

const finish = (id, status, reason, extra = {}) => supabase.from('sequence_enrollments')
  .update({ status, stop_reason: reason, finished_at: new Date().toISOString(), ...extra }).eq('id', id);

// ─── Worker ─────────────────────────────────────────────────────────────────
export async function runSequences() {
  const { data: due, error } = await supabase.rpc('claim_due_enrollments', { batch: 100 });
  if (error) { console.error('[Sequences claim]', error.message); return; }
  const ctxCache = new Map();

  for (const en of due || []) {
    try {
      const [{ data: seq }, { data: lead }] = await Promise.all([
        supabase.from('sequences').select('*').eq('id', en.sequence_id).maybeSingle(),
        supabase.from('leads').select('id, name, phone, email, status, source, company_name, assigned_to, last_inbound_at, email_opt_out, whatsapp_opt_out')
          .eq('id', en.lead_id).maybeSingle(),
      ]);
      if (!seq) { await finish(en.id, 'stopped', 'sequence_deleted'); continue; }
      if (!lead) { await finish(en.id, 'stopped', 'lead_deleted'); continue; }

      if (!ctxCache.has(en.account_id)) ctxCache.set(en.account_id, await loadContext(en.account_id));
      const ctx = ctxCache.get(en.account_id);

      // Paused sequence: hold the enrollment, check again in an hour.
      if (!seq.is_active) {
        await supabase.from('sequence_enrollments').update({ next_run_at: new Date(Date.now() + 3600000).toISOString() }).eq('id', en.id);
        continue;
      }
      // Stop rules
      if (seq.stop_on_reply && lead.last_inbound_at && new Date(lead.last_inbound_at) > new Date(en.enrolled_at)) { await finish(en.id, 'stopped', 'replied'); continue; }
      if (ctx.won.has(lead.status)) { await finish(en.id, 'stopped', 'won'); continue; }
      if (ctx.lost.has(lead.status)) { await finish(en.id, 'stopped', 'lost'); continue; }
      if (lead.email_opt_out && lead.whatsapp_opt_out) { await finish(en.id, 'stopped', 'opted_out'); continue; }

      // Quiet hours: reschedule without consuming the step.
      if (isQuiet(new Date(), seq, ctx.tz)) {
        await supabase.from('sequence_enrollments').update({ next_run_at: nextSendable(new Date(), seq, ctx.tz).toISOString() }).eq('id', en.id);
        continue;
      }

      const step = seq.steps?.[en.current_step];
      if (!step) { await finish(en.id, 'completed', null); continue; }

      let sent = false;
      let note = null;
      try {
        if (step.channel === 'whatsapp') {
          const opts = step.templateName
            ? { template: { name: step.templateName, language: step.language || 'en', params: step.params?.length ? step.params.map(p => renderVars(p, lead)) : [], preview: renderVars(step.preview || `[Template: ${step.templateName}]`, lead) }, enrollmentId: en.id }
            : { text: renderVars(step.text, lead), enrollmentId: en.id };
          await sendWhatsApp(en.account_id, lead, opts, null);
          sent = true;
        } else if (step.channel === 'email') {
          await sendEmailToLead(en.account_id, lead.id, { subject: step.subject, body: step.body, enrollmentId: en.id });
          sent = true;
        } else if (step.channel === 'task') {
          const owner = lead.assigned_to || await getManagerId(en.account_id);
          await supabase.from('tasks').insert([{
            account_id: en.account_id, lead_id: lead.id, assigned_to: owner, type: step.taskType || 'call',
            title: renderVars(step.title, lead).slice(0, 200), due_at: new Date().toISOString(),
          }]);
          sent = true;
        } else if (step.channel === 'status') {
          const next = String(step.status).slice(0, 60);
          if (lead.status !== next) {
            await supabase.from('leads').update({ status: next }).eq('id', lead.id);
            await supabase.from('lead_activities').insert([{ account_id: en.account_id, lead_id: lead.id, type: 'stage_changed', metadata: { from: lead.status, to: next, by: 'sequence' } }]);
          }
          sent = true;
        } else if (step.channel === 'notify') {
          const to = step.notifyWho === 'owner' && lead.assigned_to ? lead.assigned_to : await getManagerId(en.account_id);
          await notify(en.account_id, to, { type: 'sequence_alert', leadId: lead.id, title: renderVars(step.title, lead).slice(0, 200), body: `From sequence “${seq.name}”` });
          sent = true;
        }
      } catch (e) {
        // Skippable (no phone, opted out, no email): move on. Transient: retry up to 3 times.
        if (e.skip || e.status === 422) note = e.message;
        else if (en.attempts < 2) {
          await supabase.from('sequence_enrollments').update({
            attempts: en.attempts + 1, last_error: e.message.slice(0, 500), next_run_at: new Date(Date.now() + 15 * 60000).toISOString(),
          }).eq('id', en.id);
          continue;
        } else note = `Skipped after 3 attempts: ${e.message}`;
      }

      const nextIdx = en.current_step + 1;
      const next = seq.steps[nextIdx];
      const update = {
        current_step: nextIdx, attempts: 0, last_error: note ? note.slice(0, 500) : null,
        steps_sent: en.steps_sent + (sent ? 1 : 0),
      };
      if (!next) {
        Object.assign(update, { status: 'completed', finished_at: new Date().toISOString() });
      } else {
        update.next_run_at = nextSendable(new Date(Date.now() + Number(next.delayMinutes || 0) * 60000), seq, ctx.tz).toISOString();
      }
      await supabase.from('sequence_enrollments').update(update).eq('id', en.id);
    } catch (e) {
      console.error('[Sequence step]', en.id, e.message);
    }
  }
}
