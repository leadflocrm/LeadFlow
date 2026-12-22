import crypto from 'crypto';
import nodemailer from 'nodemailer';
import supabase from '../config/supabaseClient.js';
import { decryptSettings } from './secrets.js';

// Tenant SMTP sending with open/click tracking and one-click unsubscribe.

const PUBLIC_URL = () => (process.env.PUBLIC_API_URL || 'http://localhost:5050').replace(/\/$/, '');
const secret = () => process.env.TRACKING_SECRET || process.env.SESSION_SECRET;

// Signed, tamper-proof tokens: base64url(json).sig
export const signToken = (payload) => {
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', secret()).update(body).digest('base64url').slice(0, 22);
  return `${body}.${sig}`;
};
export const verifyToken = (token) => {
  const [body, sig] = String(token || '').split('.');
  if (!body || !sig) return null;
  const expected = crypto.createHmac('sha256', secret()).update(body).digest('base64url').slice(0, 22);
  if (sig.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  try { return JSON.parse(Buffer.from(body, 'base64url').toString()); } catch { return null; }
};

const esc = (s) => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const renderVars = (text, lead, company) => String(text || '')
  .replace(/\{\{\s*name\s*\}\}/gi, lead.name || 'there')
  .replace(/\{\{\s*first_name\s*\}\}/gi, (lead.name || 'there').split(' ')[0])
  .replace(/\{\{\s*company\s*\}\}/gi, lead.company_name || '')
  .replace(/\{\{\s*source\s*\}\}/gi, lead.source || '')
  .replace(/\{\{\s*my_company\s*\}\}/gi, company || '');

// Plain text -> safe HTML with tracked links, pixel and unsubscribe footer.
export const buildHtml = ({ text, convId, leadId, accountId, company }) => {
  const base = PUBLIC_URL();
  const linkified = esc(text).replace(/https?:\/\/[^\s<]+/g, (url) => {
    const raw = url.replace(/&amp;/g, '&');
    const t = signToken({ c: convId, l: leadId, a: accountId, u: raw });
    return `<a href="${base}/t/c/${t}">${url}</a>`;
  }).replace(/\n/g, '<br>');
  const unsub = `${base}/u/${signToken({ l: leadId, a: accountId, k: 'email' })}`;
  const pixel = `${base}/t/o/${signToken({ c: convId, l: leadId, a: accountId })}.gif`;
  return {
    html: `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.5;color:#1e2035">${linkified}</div>
<p style="font-family:Arial,sans-serif;font-size:12px;color:#8a8fa3;margin-top:32px">${esc(company || '')} · <a href="${unsub}" style="color:#8a8fa3">Unsubscribe</a></p>
<img src="${pixel}" width="1" height="1" alt="" style="display:block;border:0">`,
    unsubscribeUrl: unsub,
  };
};

const transports = new Map(); // accountId -> { key, transport }
const getTransport = (s) => {
  const key = `${s.smtp_host}|${s.smtp_port}|${s.smtp_user}|${s.smtp_password}`;
  const hit = transports.get(s.account_id);
  if (hit?.key === key) return hit.transport;
  const port = Number(s.smtp_port) || 587;
  const transport = nodemailer.createTransport({
    host: s.smtp_host, port, secure: port === 465,
    auth: s.smtp_user ? { user: s.smtp_user, pass: s.smtp_password } : undefined,
    // Parallel SMTP connections; matches the campaign send concurrency (default 3).
    pool: true, maxConnections: Math.max(1, Number(process.env.CAMPAIGN_EMAIL_CONCURRENCY) || 3),
  });
  transports.set(s.account_id, { key, transport });
  return transport;
};

// Settings are read for every email; a short cache keeps bulk sends off the database.
const smtpCache = new Map(); // accountId -> { at, value }
const SMTP_CACHE_MS = 30000;
export const clearSmtpCache = (accountId) => smtpCache.delete(accountId);

const loadSmtp = async (accountId) => {
  const hit = smtpCache.get(accountId);
  if (hit && Date.now() - hit.at < SMTP_CACHE_MS) return hit.value;
  const { data } = await supabase.from('settings')
    .select('account_id, smtp_enabled, smtp_host, smtp_port, smtp_user, smtp_password, smtp_from, smtp_from_name, company_name')
    .eq('account_id', accountId).single();
  const value = decryptSettings(data);
  smtpCache.set(accountId, { at: Date.now(), value });
  return value;
};

// SMTP replies that mean "try again later" (rate limits, greylisting, dropped connection).
export const isTransientMailError = (e) =>
  (e?.responseCode >= 400 && e?.responseCode < 500)
  || ['ECONNECTION', 'ETIMEDOUT', 'ESOCKET', 'ECONNRESET'].includes(e?.code);

export const verifySmtp = async (s) => {
  const port = Number(s.smtp_port) || 587;
  const t = nodemailer.createTransport({ host: s.smtp_host, port, secure: port === 465, auth: s.smtp_user ? { user: s.smtp_user, pass: s.smtp_password } : undefined });
  await t.verify();
  return t;
};

export const sendRaw = async (accountId, { to, subject, text, html, headers }) => {
  const s = await loadSmtp(accountId);
  if (!s?.smtp_enabled || !s.smtp_host || !s.smtp_from) throw Object.assign(new Error('Email is not set up. Configure SMTP in Settings.'), { status: 400 });
  await getTransport(s).sendMail({
    from: `"${(s.smtp_from_name || s.company_name || '').replace(/"/g, '')}" <${s.smtp_from}>`,
    to, subject, text, html, headers,
  });
  return s;
};

// Send to a lead, record it as a conversation, honour opt-outs.
export const sendEmailToLead = async (accountId, leadId, { subject, body, enrollmentId = null, userId = null, campaignSendId = null, retries = 0 }) => {
  const { data: lead } = await supabase.from('leads').select('id, name, email, company_name, source, email_opt_out')
    .eq('id', leadId).eq('account_id', accountId).single();
  if (!lead?.email) throw Object.assign(new Error('Lead has no email address.'), { status: 422, skip: true });
  if (lead.email_opt_out) throw Object.assign(new Error('Lead unsubscribed from email.'), { status: 422, skip: true });

  const s = await loadSmtp(accountId);
  const company = s?.smtp_from_name || s?.company_name || '';
  const subj = renderVars(subject, lead, company).slice(0, 250);
  const text = renderVars(body, lead, company);

  const { data: conv, error } = await supabase.from('conversations').insert([{
    account_id: accountId, lead_id: lead.id, channel: 'email', direction: 'outbound', subject: subj,
    content: text.slice(0, 10000), status: 'sending', enrollment_id: enrollmentId, sent_at: new Date().toISOString(),
    ...(campaignSendId ? { campaign_send_id: campaignSendId } : {}),
  }]).select('id').single();
  if (error) throw error;

  const { html, unsubscribeUrl } = buildHtml({ text, convId: conv.id, leadId: lead.id, accountId, company });
  try {
    const mail = {
      to: lead.email, subject: subj, text: `${text}\n\n—\nUnsubscribe: ${unsubscribeUrl}`, html,
      headers: { 'List-Unsubscribe': `<${unsubscribeUrl}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
    };
    // Bulk sends retry "slow down" replies instead of failing the lead outright.
    for (let attempt = 0; ; attempt++) {
      try { await sendRaw(accountId, mail); break; } catch (e) {
        if (attempt >= retries || !isTransientMailError(e)) throw e;
        await new Promise(r => setTimeout(r, 2000 * (attempt + 1)));
      }
    }
    await supabase.from('conversations').update({ status: 'sent' }).eq('id', conv.id);
    await supabase.from('lead_activities').insert([{ account_id: accountId, lead_id: lead.id, type: 'message_sent', metadata: { channel: 'email', subject: subj, by: userId } }]);
    return { conversationId: conv.id };
  } catch (e) {
    await supabase.from('conversations').update({ status: 'failed', error: e.message.slice(0, 500) }).eq('id', conv.id);
    throw e;
  }
};
