import supabase from '../config/supabaseClient.js';
import { decryptSettings } from './secrets.js';
import { signToken } from './email.js';

// Exotel "click-to-call": Exotel rings the employee's phone first, then connects the lead.
// The lead sees the company ExoPhone, never the employee's personal number.
// Docs: https://developer.exotel.com/api/make-a-call-api

const PUBLIC_URL = () => (process.env.PUBLIC_API_URL || 'http://localhost:5050').replace(/\/$/, '');

export const getTelephony = async (accountId) => {
  const { data } = await supabase.from('settings')
    .select('exotel_enabled, exotel_sid, exotel_api_key, exotel_api_token, exotel_subdomain, exotel_caller_id, call_recording')
    .eq('account_id', accountId).maybeSingle();
  return decryptSettings(data);
};

export const exotelReady = (t) => !!(t?.exotel_enabled && t.exotel_sid && t.exotel_api_key && t.exotel_api_token && t.exotel_caller_id);

// Exotel expects numbers in national or E.164 form; keep digits with leading +.
const asDial = (p) => {
  const d = String(p || '').replace(/[^\d+]/g, '');
  return d.replace(/^00/, '+');
};

export async function exotelConnect(t, { agentPhone, leadPhone, callId }) {
  const host = (t.exotel_subdomain || 'api.exotel.com').replace(/^https?:\/\//, '').replace(/\/.*$/, '');
  if (!/^[a-z0-9.-]+\.exotel\.com$/i.test(host)) throw Object.assign(new Error('Invalid Exotel subdomain.'), { status: 400 });

  const callback = `${PUBLIC_URL()}/webhook/exotel/${signToken({ call: callId })}`;
  const body = new URLSearchParams({
    From: asDial(agentPhone), To: asDial(leadPhone), CallerId: t.exotel_caller_id,
    Record: t.call_recording ? 'true' : 'false', StatusCallback: callback, 'StatusCallbackEvents[0]': 'terminal',
  });
  const auth = Buffer.from(`${t.exotel_api_key}:${t.exotel_api_token}`).toString('base64');
  const res = await fetch(`https://${host}/v1/Accounts/${encodeURIComponent(t.exotel_sid)}/Calls/connect.json`, {
    method: 'POST', headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/x-www-form-urlencoded' }, body,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = json?.RestException?.Message || `Exotel error (${res.status})`;
    throw Object.assign(new Error(msg), { status: res.status === 401 ? 400 : 502 });
  }
  return json?.Call?.Sid || null;
}

// Map provider status to ours.
export const mapExotelStatus = (s) => ({
  completed: 'completed', 'no-answer': 'no_answer', busy: 'busy', failed: 'failed', canceled: 'failed',
  'in-progress': 'ringing', ringing: 'ringing', queued: 'initiated',
}[String(s || '').toLowerCase()] || 'completed');
