import crypto from 'crypto';
import supabase from '../config/supabaseClient.js';
import { decryptSettings } from './secrets.js';

const GRAPH = 'https://graph.facebook.com/v21.0';

const get = async (path, token, params = {}) => {
  const url = new URL(path.startsWith('http') ? path : `${GRAPH}${path}`);
  Object.entries(params).forEach(([k, v]) => url.searchParams.set(k, typeof v === 'string' ? v : JSON.stringify(v)));
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.error) throw Object.assign(new Error(json.error?.message || `Meta API error (${res.status})`), { status: 400 });
  return json;
};

export const listAdAccounts = async (token) => {
  const r = await get('/me/adaccounts', token, { fields: 'id,name,currency,account_status', limit: '100' });
  return (r.data || []).map(a => ({ id: a.id, name: a.name, currency: a.currency, active: a.account_status === 1 }));
};

const ymd = (d) => d.toISOString().slice(0, 10);

// Pull daily campaign spend. First sync backfills 90 days; later syncs refresh the last
// 7 days because Meta keeps adjusting recent numbers.
export async function syncMetaSpend(accountId) {
  const { data: raw } = await supabase.from('settings')
    .select('meta_access_token, meta_ad_account_id, meta_ad_currency').eq('account_id', accountId).single();
  const s = decryptSettings(raw);
  if (!s?.meta_access_token || !s?.meta_ad_account_id) throw Object.assign(new Error('Choose an ad account first.'), { status: 400 });

  const { count } = await supabase.from('ad_spend_daily').select('*', { count: 'exact', head: true })
    .eq('account_id', accountId).eq('platform', 'meta').eq('source', 'sync');
  const days = count ? 7 : 90;
  const until = new Date();
  const since = new Date(Date.now() - days * 86400000);

  try {
    const rows = [];
    let page = await get(`/${s.meta_ad_account_id}/insights`, s.meta_access_token, {
      level: 'campaign', time_increment: '1', limit: '500',
      fields: 'campaign_id,campaign_name,spend,impressions,clicks,date_start',
      time_range: { since: ymd(since), until: ymd(until) },
    });
    for (let i = 0; i < 50; i++) {
      for (const r of page.data || []) {
        rows.push({
          account_id: accountId, platform: 'meta', source: 'sync',
          campaign_key: r.campaign_id, campaign_name: r.campaign_name, date: r.date_start,
          spend: Number(r.spend || 0), impressions: Number(r.impressions || 0), clicks: Number(r.clicks || 0),
          currency: s.meta_ad_currency || null, updated_at: new Date().toISOString(),
        });
      }
      if (!page.paging?.next) break;
      page = await get(page.paging.next, s.meta_access_token);
    }

    for (let i = 0; i < rows.length; i += 500) {
      const { error } = await supabase.from('ad_spend_daily')
        .upsert(rows.slice(i, i + 500), { onConflict: 'account_id,platform,campaign_key,date' });
      if (error) throw error;
    }
    await supabase.from('settings').update({ meta_spend_synced_at: new Date().toISOString(), meta_spend_error: null }).eq('account_id', accountId);
    return { rows: rows.length, days };
  } catch (e) {
    await supabase.from('settings').update({ meta_spend_error: e.message.slice(0, 500) }).eq('account_id', accountId);
    throw e;
  }
}

// ─── Conversions API for CRM ────────────────────────────────────────────────────
const sha256 = (v) => crypto.createHash('sha256').update(v).digest('hex');
export const hashEmail = (e) => (e ? sha256(String(e).trim().toLowerCase()) : null);
export const hashPhone = (p) => {
  const d = String(p || '').replace(/\D/g, '');
  return d.length >= 8 ? sha256(d) : null;
};

// Meta lead ids are 15-17 digits: larger than JS can hold exactly, so they're spliced
// into the JSON as raw integers instead of going through Number().
export const buildCapiBody = (events, currency) => {
  const placeholders = [];
  const data = events.map((e, i) => {
    const user = {};
    if (/^\d{6,20}$/.test(e.metaLeadId || '')) { user.lead_id = `__LEAD_${i}__`; placeholders.push([i, e.metaLeadId]); }
    const em = hashEmail(e.email); if (em) user.em = [em];
    const ph = hashPhone(e.phone); if (ph) user.ph = [ph];
    return {
      event_name: e.eventName,
      event_time: Math.floor(new Date(e.eventTime).getTime() / 1000),
      action_source: 'system_generated',
      user_data: user,
      custom_data: {
        event_source: 'crm', lead_event_source: 'LeadFlow CRM',
        ...(e.value ? { value: Number(e.value), currency: currency || 'USD' } : {}),
      },
    };
  });
  let json = JSON.stringify(data);
  for (const [i, id] of placeholders) json = json.replace(`"__LEAD_${i}__"`, id);
  return json;
};

export async function sendCapiBatch(claimRpc = 'claim_capi_events') {
  const { data: events, error } = await supabase.rpc(claimRpc, { batch: 500 });
  if (error) { console.error('[CAPI claim]', error.message); return; }
  if (!events?.length) return;

  const byAccount = new Map();
  for (const e of events) byAccount.set(e.account_id, [...(byAccount.get(e.account_id) || []), e]);

  for (const [accountId, list] of byAccount) {
    const { data: raw } = await supabase.from('settings')
      .select('capi_enabled, capi_dataset_id, capi_access_token, meta_ad_currency').eq('account_id', accountId).single();
    const s = decryptSettings(raw);
    const ids = list.map(e => e.id);

    if (!s?.capi_enabled || !s.capi_dataset_id || !s.capi_access_token) {
      await supabase.from('capi_events').update({ status: 'failed', last_error: 'Conversions API not configured' }).in('id', ids);
      continue;
    }

    const { data: leads } = await supabase.from('leads').select('id, meta_lead_id, email, phone').in('id', list.map(e => e.lead_id));
    const leadMap = new Map((leads || []).map(l => [l.id, l]));
    const payload = list.map(e => {
      const l = leadMap.get(e.lead_id) || {};
      return { eventName: e.event_name, eventTime: e.event_time, value: e.value, metaLeadId: l.meta_lead_id, email: l.email, phone: l.phone };
    });

    try {
      const body = new URLSearchParams({ data: buildCapiBody(payload, s.meta_ad_currency), access_token: s.capi_access_token });
      const res = await fetch(`${GRAPH}/${s.capi_dataset_id}/events`, { method: 'POST', body });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json.error) throw new Error(json.error?.error_user_msg || json.error?.message || `HTTP ${res.status}`);
      await supabase.from('capi_events').update({ status: 'sent', sent_at: new Date().toISOString(), last_error: null }).in('id', ids);
    } catch (e) {
      // Give up after 5 attempts; otherwise the claim already pushed next_attempt_at out 10 min.
      const done = list.filter(x => x.attempts >= 5).map(x => x.id);
      const retry = list.filter(x => x.attempts < 5).map(x => x.id);
      if (done.length) await supabase.from('capi_events').update({ status: 'failed', last_error: e.message.slice(0, 500) }).in('id', done);
      if (retry.length) await supabase.from('capi_events').update({ last_error: e.message.slice(0, 500) }).in('id', retry);
      console.error('[CAPI send]', accountId, e.message);
    }
  }
}

export async function syncDueSpend() {
  const { data, error } = await supabase.rpc('claim_spend_syncs', { batch: 20 });
  if (error) { console.error('[Spend claim]', error.message); return; }
  for (const { account_id } of data || []) {
    await syncMetaSpend(account_id).catch(e => console.error('[Spend sync]', account_id, e.message));
  }
}
