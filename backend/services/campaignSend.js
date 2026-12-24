import supabase from '../config/supabaseClient.js';
import { sendEmailToLead, renderVars } from './email.js';
import { sendToLead, normalizePhone, buildTemplateComponents, templatePreview } from './whatsapp.js';

// Background sends for campaigns. A send is a row in campaign_sends; the work runs in
// this process and writes progress back every couple of seconds, so the page can show
// a live bar and a restart only loses the in-flight batch: "Resume" skips every lead
// that already has a sent conversation for this send. Provider acceptance before logging remains ambiguous.

const PAGE = 1000; // PostgREST returns at most 1000 rows per request
const running = new Map(); // sendId -> { cancelled }

export const sendActive = id => running.has(id);

const envInt = (name, fallback) => {
  const v = Number(process.env[name]);
  return Number.isFinite(v) && v >= 0 ? v : fallback;
};

// Defaults suit a normal business mailbox; raise them for SES/SendGrid/Brevo-type providers.
export const EMAIL_DEFAULTS = () => ({
  concurrency: Math.max(1, envInt('CAMPAIGN_EMAIL_CONCURRENCY', 3)),
  perMinute: envInt('CAMPAIGN_EMAIL_PER_MINUTE', 120), // 0 = no limit
});
const WA_DEFAULTS = () => ({ concurrency: 1, perMinute: envInt('CAMPAIGN_WA_PER_MINUTE', 600) });

// Stop after this many failures in a row: the provider is refusing (daily cap, bad login).
const MAX_CONSECUTIVE_FAILURES = 25;

// ─── Audience ────────────────────────────────────────────────────────────────
// filter: { statuses?: string[], assigned?: 'any' | 'unassigned' | <userId> }
export const applyAudienceFilter = (q, filter = {}) => {
  if (Array.isArray(filter.statuses) && filter.statuses.length) q = q.in('status', filter.statuses);
  if (filter.assigned === 'unassigned') q = q.is('assigned_to', null);
  else if (filter.assigned && filter.assigned !== 'any') q = q.eq('assigned_to', filter.assigned);
  return q;
};

// All campaign leads matching the filter, paged past the 1000-row cap.
export async function campaignLeads(accountId, campaignId, { columns = 'id', filter, channel, scope } = {}) {
  const out = [];
  for (let from = 0; ; from += PAGE) {
    let q = supabase.from('leads').select(columns)
      .eq('account_id', accountId).eq('crm_campaign_id', campaignId)
      .order('id', { ascending: true }).range(from, from + PAGE - 1);
    q = applyAudienceFilter(q, filter);
    if (channel === 'email') q = q.not('email', 'is', null).eq('email_opt_out', false);
    if (channel === 'whatsapp') q = q.not('phone', 'is', null).eq('whatsapp_opt_out', false);
    if (channel === 'sms') q = q.not('phone', 'is', null);
    if (scope) q = scope(q); // must be synchronous (see leadScopeFilter)
    const { data, error } = await q;
    if (error) throw error;
    out.push(...(data || []));
    if (!data || data.length < PAGE) break;
  }
  return out;
}

// Lead ids this send already reached (to skip on resume / mark as done in a manual queue).
export async function reachedLeadIds(sendId) {
  const ids = new Set();
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase.from('conversations').select('lead_id')
      .eq('campaign_send_id', sendId).in('status', ['sent', 'delivered', 'read'])
      .order('id', { ascending: true }).range(from, from + PAGE - 1);
    if (error) throw error;
    (data || []).forEach(r => ids.add(r.lead_id));
    if (!data || data.length < PAGE) break;
  }
  return ids;
}

// ─── Runner ──────────────────────────────────────────────────────────────────
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

// Runs deliver(lead) over the leads with a worker pool and an optional rate cap.
// Returns counters; calls onProgress(counters) at most every `flushMs`.
export async function runPool(leads, deliver, { concurrency = 3, perMinute = 0, isCancelled = () => false, onProgress = () => {}, flushMs = 2000 } = {}) {
  const c = { sent: 0, failed: 0, skipped: 0, lastError: null, aborted: null };
  let next = 0;
  let consecutive = 0;
  const gap = perMinute > 0 ? 60000 / perMinute : 0;
  let nextSlot = Date.now();
  let lastFlush = Date.now();

  const worker = async () => {
    while (next < leads.length && !c.aborted) {
      // Reserve synchronously. Another worker can finish the queue during an await.
      const lead = leads[next++];
      if (await isCancelled()) { c.aborted = 'cancelled'; return; }
      if (c.aborted) return;
      if (gap) {
        const wait = nextSlot - Date.now();
        nextSlot = Math.max(nextSlot, Date.now()) + gap;
        const until = Date.now() + wait;
        while (Date.now() < until && !c.aborted) {
          await sleep(Math.min(250, until - Date.now()));
          if (await isCancelled()) { c.aborted = 'cancelled'; return; }
        }
        if (c.aborted) return;
      }
      try {
        await deliver(lead);
        c.sent++; consecutive = 0;
      } catch (e) {
        if (e.skip) { c.skipped++; continue; }
        c.failed++; consecutive++;
        c.lastError = String(e.message || e).slice(0, 500);
        // A problem that hits every lead (bad template, expired token): stop now, not after 25.
        if (e.fatal) { c.aborted = 'fatal'; return; }
        if (consecutive >= MAX_CONSECUTIVE_FAILURES) c.aborted = 'failed';
      }
      if (Date.now() - lastFlush >= flushMs) { lastFlush = Date.now(); await onProgress(c); }
    }
  };
  const workers = Array.from({ length: Math.min(concurrency, leads.length || 1) }, () =>
    worker().catch(error => { c.aborted = 'failed'; throw error; }));
  const failure = (await Promise.allSettled(workers)).find(result => result.status === 'rejected');
  if (failure) throw failure.reason;
  return c;
}

async function patchSend(id, patch) {
  const { error } = await supabase.from('campaign_sends').update(patch).eq('id', id).eq('status', 'running');
  if (error) throw error;
}

// Start (or resume) an email / WhatsApp API send in the background.
export async function startSend(sendId) {
  if (running.has(sendId)) return;
  const flag = { cancelled: false };
  running.set(sendId, flag);
  (async () => {
    try {
      const { data: send, error } = await supabase.from('campaign_sends')
        .update({ status: 'running', finished_at: null }).eq('id', sendId).eq('status', 'queued')
        .select('*').maybeSingle();
      if (error) {
        console.error('[campaign send] claim failed', sendId, error.message);
        return;
      }
      if (!send) return;
      const channel = send.channel === 'email' ? 'email' : 'whatsapp';
      const opts = send.options || {};
      const done = await reachedLeadIds(sendId);
      const all = await campaignLeads(send.account_id, send.campaign_id, {
        columns: channel === 'email' ? 'id' : 'id, name, phone, company_name, source', filter: opts.filter, channel,
      });
      const todo = all.filter(l => !done.has(l.id) && (channel === 'email' || normalizePhone(l.phone)));
      const base = { sent: done.size, skipped: 0 };
      await patchSend(sendId, {
        status: 'running', started_at: send.started_at || new Date().toISOString(), finished_at: null,
        total: done.size + todo.length, sent: done.size, failed: 0, skipped: 0, last_error: null,
      });

      const deliver = channel === 'email'
        ? (lead) => sendEmailToLead(send.account_id, lead.id, {
          subject: send.subject, body: send.content, userId: send.created_by, campaignSendId: sendId, retries: 2,
        })
        : (lead) => {
          const render = (t) => renderVars(t, lead);
          const plan = opts.template?.plan;
          const message = plan
            ? { template: { name: plan.name, language: plan.language, components: buildTemplateComponents(plan, opts.template.values, render), preview: templatePreview(plan, opts.template.values, render) } }
            : opts.templateName // sends started before template plans existed
              ? { template: { name: opts.templateName, language: opts.language || 'en', params: opts.paramCount === 0 ? [] : [lead.name || 'there'] } }
              : { text: render(send.content) };
          return sendToLead(send.account_id, lead, { ...message, campaignSendId: sendId }, send.created_by);
        };

      let lastCheck = 0;
      let checking;
      const isCancelled = async () => {
        if (flag.cancelled) return true;
        if (checking) return checking;
        if (Date.now() - lastCheck < 3000) return false;
        checking = (async () => {
          const { data, error } = await supabase.from('campaign_sends').select('status').eq('id', sendId).single();
          if (error) throw error;
          flag.cancelled ||= data?.status !== 'running';
          lastCheck = Date.now();
          return flag.cancelled;
        })();
        try { return await checking; } finally { checking = null; }
      };
      const totals = (c) => ({ sent: base.sent + c.sent, failed: c.failed, skipped: base.skipped + c.skipped, last_error: c.lastError });
      const defaults = channel === 'email' ? EMAIL_DEFAULTS() : WA_DEFAULTS();
      const c = await runPool(todo, deliver, {
        concurrency: defaults.concurrency,
        perMinute: opts.perMinute ?? defaults.perMinute,
        isCancelled,
        onProgress: (x) => patchSend(sendId, totals(x)),
      });
      if (flag.cancelled || c.aborted === 'cancelled') {
        const { error } = await supabase.from('campaign_sends').update(totals(c))
          .eq('id', sendId).eq('status', 'cancelled');
        if (error) throw error;
        return;
      }
      await patchSend(sendId, {
        ...totals(c),
        status: c.aborted ? 'failed' : 'done',
        last_error: c.aborted === 'failed' ? `Stopped after ${MAX_CONSECUTIVE_FAILURES} failures in a row: ${c.lastError}`
          : c.aborted === 'fatal' ? `Stopped: ${c.lastError} Fix this, then press Resume. Leads not tried yet will get it.` : c.lastError,
        finished_at: new Date().toISOString(),
      });
      console.log(`[campaign send] ${sendId} ${send.channel}: sent=${base.sent + c.sent} failed=${c.failed} skipped=${base.skipped + c.skipped}${c.aborted ? ` (${c.aborted})` : ''}`);
    } catch (e) {
      console.error('[campaign send]', sendId, e.message);
      await patchSend(sendId, { status: 'failed', last_error: String(e.message).slice(0, 500), finished_at: new Date().toISOString() });
    } finally {
      running.delete(sendId);
    }
  })().catch(e => console.error('[campaign send] could not persist failure', sendId, e.message));
}

export const cancelSend = (sendId) => {
  const flag = running.get(sendId);
  if (flag) flag.cancelled = true;
};

// After a restart nothing is running any more: let the user resume those sends.
export async function markInterruptedSends() {
  try {
    const { error } = await supabase.from('campaign_sends').update({ status: 'interrupted' }).in('status', ['queued', 'running']);
    if (error) throw error;
  } catch (e) { console.error('[campaign send] could not mark interrupted sends:', e.message); }
}

// ─── Hand-sent WhatsApp / SMS (no API) ──────────────────────────────────────
// The message opens prefilled in the person's own WhatsApp or SMS app; they press send.
export const waLink = (phoneDigits, text) => `https://wa.me/${phoneDigits}?text=${encodeURIComponent(text)}`;
// "sms:+<number>?&body=" works on both Android and iOS.
export const smsLink = (phoneDigits, text) => `sms:+${phoneDigits}?&body=${encodeURIComponent(text)}`;

const vEsc = (s) => String(s || '').replace(/([\\,;])/g, '\\$1').replace(/\n/g, '\\n');
export const toVCard = (leads) => leads.map(l => {
  const phone = normalizePhone(l.phone);
  if (!phone) return '';
  return ['BEGIN:VCARD', 'VERSION:3.0', `FN:${vEsc(l.name || phone)}`, `TEL;TYPE=CELL:+${phone}`,
    l.email ? `EMAIL:${vEsc(l.email)}` : null, l.company_name ? `ORG:${vEsc(l.company_name)}` : null, 'END:VCARD']
    .filter(Boolean).join('\r\n');
}).filter(Boolean).join('\r\n');
