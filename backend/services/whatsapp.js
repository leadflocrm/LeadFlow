import supabase from '../config/supabaseClient.js';
import { dec } from './secrets.js';
import { graphUrl } from './metaGraph.js';

// WhatsApp Business Cloud API (Meta). Each tenant brings its own WABA credentials:
//   settings.whatsapp_api_key          -> permanent System User access token
//   settings.whatsapp_phone_number_id  -> sender phone number id
//   settings.whatsapp_waba_id          -> WhatsApp Business Account id (for templates)
const GRAPH = graphUrl();

export const getWhatsAppConfig = async (accountId) => {
  const { data } = await supabase
    .from('settings')
    .select('whatsapp_enabled, whatsapp_api_key, whatsapp_phone_number_id, whatsapp_waba_id, whatsapp_verify_token')
    .eq('account_id', accountId)
    .maybeSingle();
  if (!data) return null;
  return {
    enabled: !!data.whatsapp_enabled,
    token: dec(data.whatsapp_api_key),
    phoneNumberId: data.whatsapp_phone_number_id,
    wabaId: data.whatsapp_waba_id,
    verifyToken: data.whatsapp_verify_token,
  };
};

export const isConfigured = (cfg) => !!(cfg?.enabled && cfg.token && cfg.phoneNumberId);

// E.164 digits without '+'. Numbers with a national prefix of 0 or no country code
// can't be guessed safely, so callers get null and surface "invalid phone".
export const normalizePhone = (raw, defaultCountryCode = process.env.DEFAULT_COUNTRY_CODE) => {
  if (!raw) return null;
  let digits = String(raw).replace(/[^\d+]/g, '');
  if (digits.startsWith('+')) digits = digits.slice(1);
  else if (digits.startsWith('00')) digits = digits.slice(2);
  else if (defaultCountryCode && digits.length <= 11) {
    digits = defaultCountryCode.replace(/\D/g, '') + digits.replace(/^0+/, '');
  }
  return /^\d{8,15}$/.test(digits) ? digits : null;
};

const callGraph = async (cfg, path, body, method = 'POST') => {
  const res = await fetch(`${GRAPH}${path}`, {
    method,
    headers: { Authorization: `Bearer ${cfg.token}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.error) {
    const err = new Error(json.error?.message || `WhatsApp API error (${res.status})`);
    err.code = json.error?.code;
    throw err;
  }
  return json;
};

// Verify credentials and return the display number / verified name.
export const verifyCredentials = (cfg) =>
  callGraph(cfg, `/${cfg.phoneNumberId}?fields=display_phone_number,verified_name,quality_rating`, null, 'GET');

export const sendText = async (cfg, to, body) => {
  const r = await callGraph(cfg, `/${cfg.phoneNumberId}/messages`, {
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    to,
    type: 'text',
    text: { preview_url: true, body },
  });
  return r.messages?.[0]?.id;
};

export const sendTemplate = async (cfg, to, name, language = 'en', bodyParams = []) => {
  const r = await callGraph(cfg, `/${cfg.phoneNumberId}/messages`, {
    messaging_product: 'whatsapp',
    to,
    type: 'template',
    template: {
      name,
      language: { code: language },
      components: bodyParams.length
        ? [{ type: 'body', parameters: bodyParams.map(t => ({ type: 'text', text: String(t) })) }]
        : [],
    },
  });
  return r.messages?.[0]?.id;
};

export const fetchTemplates = async (cfg) => {
  const out = [];
  let url = `/${cfg.wabaId}/message_templates?fields=name,language,status,category,components&limit=100`;
  for (let page = 0; page < 10 && url; page++) {
    const r = await callGraph(cfg, url, null, 'GET');
    out.push(...(r.data || []));
    const next = r.paging?.next;
    url = next ? next.replace(GRAPH, '') : null;
  }
  return out;
};

// Send to one lead and record it everywhere the UI reads from.
// opts: { text } or { template: { name, language, params } }
export const sendToLead = async (accountId, lead, opts, userId = null) => {
  const { data: consent } = await supabase.from('leads').select('whatsapp_opt_out').eq('id', lead.id).maybeSingle();
  if (consent?.whatsapp_opt_out) {
    throw Object.assign(new Error(`"${lead.name}" opted out of WhatsApp messages.`), { status: 422, skip: true });
  }
  const cfg = await getWhatsAppConfig(accountId);
  if (!isConfigured(cfg)) throw Object.assign(new Error('WhatsApp is not connected. Configure it in Settings.'), { status: 400 });

  const to = normalizePhone(lead.phone);
  if (!to) throw Object.assign(new Error(`Lead "${lead.name}" has no valid phone number.`), { status: 422 });

  const content = opts.template
    ? (opts.template.preview || `[Template: ${opts.template.name}]`)
    : opts.text;

  let waId = null;
  let failure = null;
  try {
    waId = opts.template
      ? await sendTemplate(cfg, to, opts.template.name, opts.template.language, opts.template.params || [])
      : await sendText(cfg, to, opts.text);
  } catch (e) {
    failure = e;
  }

  await supabase.from('conversations').insert([{
    account_id: accountId, lead_id: lead.id, channel: 'whatsapp', direction: 'outbound',
    content, status: failure ? 'failed' : 'sent', wa_message_id: waId, error: failure?.message || null,
    enrollment_id: opts.enrollmentId || null,
    ...(opts.campaignSendId ? { campaign_send_id: opts.campaignSendId } : {}),
    sent_at: new Date().toISOString(),
  }]);

  if (!failure) {
    await supabase.from('chat_messages').insert([{
      account_id: accountId, lead_id: lead.id, user_id: userId, content: content.slice(0, 4000), direction: 'outbound',
    }]);
    await supabase.from('lead_activities').insert([{
      account_id: accountId, lead_id: lead.id, type: 'message_sent',
      metadata: { channel: 'whatsapp', by: userId },
    }]);
  }

  if (failure) {
    // 131047 = outside the 24h customer-service window: a template is required.
    if (failure.code === 131047) {
      failure.message = 'This contact has not messaged you in the last 24 hours. Send an approved template instead.';
      failure.status = 422;
    }
    throw failure;
  }
  return { waMessageId: waId };
};

// Match an inbound phone number to a lead by its last 9 digits (formats vary).
export const findLeadByPhone = async (accountId, waPhone) => {
  const tail = waPhone.slice(-9);
  const { data } = await supabase
    .from('leads').select('id, name, phone, assigned_to')
    .eq('account_id', accountId).ilike('phone', `%${tail.split('').join('%')}%`).limit(25);
  return (data || []).find(l => (normalizePhone(l.phone) || String(l.phone).replace(/\D/g, '')).endsWith(tail)) || null;
};
