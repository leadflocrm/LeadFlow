import supabase from '../config/supabaseClient.js';
import { decryptSettings } from './secrets.js';

// ─── IndiaMART Lead Manager (pull API) ──────────────────────────────────────
// https://mapi.indiamart.com/wservce/crm/crmListing/v2/?glusr_crm_key=KEY&start_time=..&end_time=..
// IndiaMART allows one call per 5 minutes and a window of at most 7 days.

const fmtIM = (d) => {
  // IndiaMART wants "DD-Mon-YYYY HH:MM:SS" in IST.
  const ist = new Date(d.getTime() + 330 * 60000);
  const mon = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][ist.getUTCMonth()];
  const p = (n) => String(n).padStart(2, '0');
  return `${p(ist.getUTCDate())}-${mon}-${ist.getUTCFullYear()} ${p(ist.getUTCHours())}:${p(ist.getUTCMinutes())}:${p(ist.getUTCSeconds())}`;
};

export const mapIndiaMart = (r) => ({
  name: r.SENDER_NAME, phone: r.SENDER_MOBILE || r.SENDER_PHONE, email: r.SENDER_EMAIL,
  company: r.SENDER_COMPANY,
  message: [r.SUBJECT, r.QUERY_MESSAGE, r.QUERY_PRODUCT_NAME && `Product: ${r.QUERY_PRODUCT_NAME}`, r.SENDER_CITY && `City: ${r.SENDER_CITY}`]
    .filter(Boolean).join('\n').slice(0, 2000),
  source: 'IndiaMART',
  utm: { utm_source: 'indiamart', indiamart_query_id: r.UNIQUE_QUERY_ID, query_type: r.QUERY_TYPE },
  createdAt: r.QUERY_TIME ? new Date(`${r.QUERY_TIME.replace(' ', 'T')}+05:30`).toISOString() : undefined,
});

export async function syncIndiaMart(accountId, ingestLead) {
  const { data: raw } = await supabase.from('settings').select('indiamart_key, indiamart_synced_until').eq('account_id', accountId).single();
  const s = decryptSettings(raw);
  if (!s?.indiamart_key) return { imported: 0 };

  const end = new Date();
  const since = s.indiamart_synced_until ? new Date(s.indiamart_synced_until) : new Date(end.getTime() - 24 * 3600000);
  const start = new Date(Math.max(since.getTime() - 5 * 60000, end.getTime() - 7 * 24 * 3600000)); // overlap 5 min, max 7 days

  const url = new URL('https://mapi.indiamart.com/wservce/crm/crmListing/v2/');
  url.searchParams.set('glusr_crm_key', s.indiamart_key);
  url.searchParams.set('start_time', fmtIM(start));
  url.searchParams.set('end_time', fmtIM(end));

  try {
    const res = await fetch(url);
    const json = await res.json().catch(() => ({}));
    // CODE 200 = data, 204 = no leads in window; anything else is an error message.
    if (json.CODE && ![200, 204].includes(Number(json.CODE))) throw new Error(json.MESSAGE || `IndiaMART error ${json.CODE}`);
    let imported = 0;
    for (const r of json.RESPONSE || []) {
      try {
        const { created } = await ingestLead(accountId, { ...mapIndiaMart(r), consent: { source: 'indiamart_enquiry', text: 'Sent an enquiry on IndiaMART' } });
        if (created) imported++;
      } catch (e) { if (e.status !== 400) console.error('[IndiaMART lead]', e.message); }
    }
    await supabase.from('settings').update({ indiamart_synced_until: end.toISOString(), indiamart_error: null }).eq('account_id', accountId);
    return { imported };
  } catch (e) {
    await supabase.from('settings').update({ indiamart_error: e.message.slice(0, 300) }).eq('account_id', accountId);
    throw e;
  }
}

export async function syncDueIndiaMart(ingestLead) {
  const { data, error } = await supabase.rpc('claim_indiamart_syncs', { batch: 20 });
  if (error) { console.error('[IndiaMART claim]', error.message); return; }
  for (const { account_id } of data || []) {
    await syncIndiaMart(account_id, ingestLead).catch(e => console.error('[IndiaMART sync]', account_id, e.message));
  }
}

// ─── Universal portal webhook mapping ───────────────────────────────────────
// Portals (JustDial, 99acres, MagicBricks, Housing, Sulekha, TradeIndia…) post leads with
// different field names. We accept the common aliases, case-insensitively.
const ALIASES = {
  name: ['name', 'leadname', 'lead_name', 'customer_name', 'customername', 'sender_name', 'full_name', 'fullname', 'contact_name', 'buyer_name', 'prefix_name'],
  phone: ['mobile', 'phone', 'mobile_no', 'mobileno', 'phone_number', 'contact', 'contact_no', 'sender_mobile', 'customer_mobile', 'buyer_mobile', 'mob'],
  email: ['email', 'email_id', 'emailid', 'sender_email', 'customer_email', 'buyer_email'],
  company: ['company', 'company_name', 'sender_company', 'organisation', 'organization'],
  message: ['message', 'query', 'requirement', 'enquiry', 'inquiry', 'remarks', 'comments', 'description', 'query_message', 'subject'],
  city: ['city', 'location', 'area', 'locality', 'sender_city'],
  category: ['category', 'product', 'property', 'project', 'project_name', 'service', 'listing'],
  id: ['leadid', 'lead_id', 'enquiry_id', 'query_id', 'unique_query_id', 'id'],
};

export const mapPortalPayload = (raw, portal) => {
  const flat = {};
  for (const [k, v] of Object.entries(raw || {})) if (v != null && typeof v !== 'object') flat[k.toLowerCase().replace(/[\s-]/g, '_')] = String(v).trim();
  const pick = (field) => ALIASES[field].map(a => flat[a]).find(Boolean) || null;
  const extra = [pick('message'), pick('category') && `Interested in: ${pick('category')}`, pick('city') && `City: ${pick('city')}`].filter(Boolean);
  const label = { justdial: 'JustDial', '99acres': '99acres', magicbricks: 'MagicBricks', housing: 'Housing.com', sulekha: 'Sulekha', tradeindia: 'TradeIndia' }[portal] || (portal ? portal[0].toUpperCase() + portal.slice(1) : 'Portal');
  return {
    name: pick('name'), phone: pick('phone'), email: pick('email'), company: pick('company'),
    message: extra.join('\n') || null, source: label,
    utm: { utm_source: (portal || 'portal').toLowerCase(), portal_lead_id: pick('id') || undefined },
  };
};
