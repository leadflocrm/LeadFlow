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
  if (!res.ok || json.error) throw waError(json.error, res.status);
  return json;
};

// ─── Errors ──────────────────────────────────────────────────────────────────
// Meta's own messages ("(#100) Invalid parameter") don't say what to do. These do.
const WA_ERRORS = {
  0: 'Meta could not log in with the saved access token. Paste a new token in Settings → WhatsApp.',
  10: 'The access token is missing the whatsapp_business_messaging permission. Create a new System User token with it.',
  190: 'The WhatsApp access token has expired or was revoked. Paste a new permanent token in Settings → WhatsApp.',
  200: 'The access token is missing a WhatsApp permission. Create a new System User token with whatsapp_business_messaging and whatsapp_business_management.',
  80007: 'Meta\'s rate limit for this WhatsApp Business Account was reached. Wait a few minutes, then press Resume.',
  130429: 'Meta\'s sending rate limit was reached. Wait a few minutes, then press Resume.',
  131026: 'Could not be delivered: this number may not use WhatsApp, or the person has not accepted WhatsApp\'s latest terms.',
  131030: 'This number is not on your test recipient list. While you use Meta\'s test number, add each recipient in Meta → WhatsApp → API Setup → "To", or connect your real business number.',
  131031: 'Your WhatsApp Business Account is locked or restricted by Meta. Check Meta Business Support.',
  131042: 'Meta refused because of a payment problem. Add a valid payment method to your WhatsApp Business Account in Meta Business Settings.',
  131047: 'This person has not messaged you in the last 24 hours, so WhatsApp only allows an approved template.',
  131048: 'Meta is limiting sends because many recent messages were blocked or reported as spam. Wait, and make the message more relevant.',
  131049: 'Meta held back this marketing message because this person already got many recently. Try again later.',
  131050: 'This person has stopped marketing messages from your business.',
  131056: 'Too many messages to this number in a short time. Try again in a moment.',
  132000: 'The number of filled-in variables doesn\'t match the template. Sync templates again and fill every variable.',
  132001: 'This template doesn\'t exist in that language or isn\'t approved yet. Sync templates in Settings → WhatsApp.',
  132005: 'The template is too long once the variables are filled in.',
  132007: 'The filled-in template breaks Meta\'s format rules (for example a variable with line breaks).',
  132012: 'A template variable has the wrong format. A media header needs a public https link to the file.',
  132015: 'This template is paused by Meta because of low quality. Check it in WhatsApp Manager.',
  132016: 'This template was disabled by Meta. Create a new one in WhatsApp Manager.',
  133010: 'Your business phone number is not registered with the Cloud API. Register it in Meta → WhatsApp → API Setup.',
};
// Errors that hit every lead the same way: stop the whole send instead of failing each one.
const FATAL = new Set([0, 10, 190, 200, 80007, 130429, 131031, 131042, 131048, 132000, 132001, 132005, 132007, 132012, 132015, 132016, 133010]);

const waError = (e = {}, status) => {
  const code = e.code;
  const raw = e.message || `WhatsApp API error (${status})`;
  const details = e.error_data?.details || e.error_user_msg || '';
  const friendly = WA_ERRORS[code];
  const meta = `Meta #${code ?? status}: ${raw}${details && !raw.includes(details) ? ` – ${details}` : ''}`;
  const err = new Error(friendly ? `${friendly} (${meta})` : meta);
  err.code = code;
  err.metaMessage = raw;
  // #100 on a send is usually a malformed request (bad template parameters) that will fail
  // for everyone, unless Meta says it's about the recipient's number.
  err.fatal = FATAL.has(code) || (code === 100 && !/\b(to|phone|recipient|wa_?id)\b/i.test(`${raw} ${details}`));
  return err;
};

// ─── Templates ───────────────────────────────────────────────────────────────
const varKeys = (text = '') => [...new Set((text.match(/\{\{\s*\w+\s*\}\}/g) || []).map(x => x.replace(/[{}\s]/g, '')))];

// What a template needs filled in before it can be sent, or why it can't be broadcast.
// vars: [{ key: 'body:1' | 'header:1' | 'header:media' | 'button:0', label, example, media? }]
export const templatePlan = (tpl) => {
  if (!tpl) return { error: 'Template not found. Sync templates in Settings → WhatsApp.' };
  if (tpl.status && tpl.status !== 'APPROVED') return { error: `This template is ${String(tpl.status).toLowerCase()}, not approved. Only approved templates can be sent.` };
  if (tpl.category === 'AUTHENTICATION') {
    return { error: 'This is a one-time-code (Authentication) template. Meta only allows those for login codes, not campaigns, and they need a real code. In WhatsApp Manager, create a Marketing or Utility template for this campaign.' };
  }
  const comps = tpl.components || [];
  const header = comps.find(c => c.type === 'HEADER');
  const body = comps.find(c => c.type === 'BODY');
  const buttons = comps.find(c => c.type === 'BUTTONS')?.buttons || [];
  const vars = [];
  let named = false;

  if (header) {
    if (header.format === 'TEXT') {
      varKeys(header.text).forEach((k, i) => {
        if (!/^\d+$/.test(k)) named = true;
        vars.push({ key: `header:${k}`, label: `Header {{${k}}}`, example: header.example?.header_text?.[i] || header.example?.header_text_named_params?.[i]?.example || '' });
      });
    } else if (['IMAGE', 'VIDEO', 'DOCUMENT'].includes(header.format)) {
      const media = header.format.toLowerCase();
      vars.push({ key: 'header:media', label: `Header ${media}: public https link to the file`, example: '', media });
    } else if (header.format === 'LOCATION') {
      return { error: 'Templates with a location header aren\'t supported for campaigns yet. Use one with a text, image, video or document header.' };
    }
  }
  varKeys(body?.text).forEach((k, i) => {
    if (!/^\d+$/.test(k)) named = true;
    vars.push({ key: `body:${k}`, label: `Message {{${k}}}`, example: body.example?.body_text?.[0]?.[i] || body.example?.body_text_named_params?.[i]?.example || '' });
  });
  for (const [i, b] of buttons.entries()) {
    if (b.type === 'URL' && /\{\{/.test(b.url || '')) vars.push({ key: `button:${i}`, label: `Link ending for button "${b.text}" (${b.url})`, example: b.example?.[0] || '' });
    else if (b.type === 'COPY_CODE') vars.push({ key: `button:${i}`, label: `Coupon code for button "${b.text || 'Copy code'}"`, example: b.example || '' });
    else if (['CATALOG', 'MPM', 'OTP'].includes(b.type)) {
      return { error: `Templates with a ${b.type.toLowerCase()} button aren't supported for campaigns yet.` };
    }
  }
  return {
    name: tpl.name, language: tpl.language, category: tpl.category, named, vars,
    headerText: header?.format === 'TEXT' ? header.text : null,
    body: body?.text || '',
    buttonTypes: buttons.map(b => b.type),
  };
};

// The `components` array Meta expects, with each variable filled in for this lead.
// values: { [var.key]: 'text with {{first_name}} etc.' }; render(text) fills lead fields.
export const buildTemplateComponents = (plan, values = {}, render = (t) => t) => {
  const fill = (key) => {
    const v = String(render(values[key] ?? '')).replace(/[\n\t]+/g, ' ').replace(/ {5,}/g, '    ').trim();
    return v || '-'; // Meta rejects empty parameters
  };
  const param = (key) => ({ type: 'text', text: fill(key), ...(plan.named ? { parameter_name: key.split(':')[1] } : {}) });
  const out = [];
  const headerVars = plan.vars.filter(v => v.key.startsWith('header:'));
  if (headerVars.length) {
    const media = headerVars.find(v => v.media);
    out.push({
      type: 'header',
      parameters: media ? [{ type: media.media, [media.media]: { link: String(values[media.key] || '').trim() } }] : headerVars.map(v => param(v.key)),
    });
  }
  const bodyVars = plan.vars.filter(v => v.key.startsWith('body:'));
  if (bodyVars.length) out.push({ type: 'body', parameters: bodyVars.map(v => param(v.key)) });
  for (const v of plan.vars.filter(x => x.key.startsWith('button:'))) {
    const index = v.key.split(':')[1];
    const copy = plan.buttonTypes[Number(index)] === 'COPY_CODE';
    out.push({
      type: 'button', sub_type: copy ? 'copy_code' : 'url', index,
      parameters: [copy ? { type: 'coupon_code', coupon_code: fill(v.key) } : { type: 'text', text: fill(v.key) }],
    });
  }
  return out;
};

// The message as the lead sees it, for the chat history.
export const templatePreview = (plan, values = {}, render = (t) => t) => {
  const sub = (text, part) => String(text || '').replace(/\{\{\s*(\w+)\s*\}\}/g, (_, k) => String(render(values[`${part}:${k}`] ?? '')).trim() || '-');
  return [plan.headerText && sub(plan.headerText, 'header'), sub(plan.body, 'body')].filter(Boolean).join('\n\n') || `[Template: ${plan.name}]`;
};

// Fetch one template live from Meta (structure, category and status as Meta has them now).
export const getTemplate = async (cfg, name, language) => {
  if (!cfg.wabaId) throw Object.assign(new Error('Set the WhatsApp Business Account ID in Settings → WhatsApp first.'), { status: 400 });
  const r = await callGraph(cfg, `/${cfg.wabaId}/message_templates?name=${encodeURIComponent(name)}&fields=name,language,status,category,components&limit=50`, null, 'GET');
  const list = (r.data || []).filter(t => t.name === name);
  return list.find(t => t.language === language) || (language ? null : list[0]) || null;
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

// bodyParams: plain strings for {{1}}, {{2}}… in the body. components: a full prebuilt
// components array (see buildTemplateComponents), used instead when given.
export const sendTemplate = async (cfg, to, name, language = 'en', bodyParams = [], components = null) => {
  const r = await callGraph(cfg, `/${cfg.phoneNumberId}/messages`, {
    messaging_product: 'whatsapp',
    to,
    type: 'template',
    template: {
      name,
      language: { code: language },
      components: components || (bodyParams.length
        ? [{ type: 'body', parameters: bodyParams.map(t => ({ type: 'text', text: String(t) })) }]
        : []),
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
      ? await sendTemplate(cfg, to, opts.template.name, opts.template.language, opts.template.params || [], opts.template.components || null)
      : await sendText(cfg, to, opts.text);
    if (!waId) throw Object.assign(new Error('Send unconfirmed. Check WhatsApp before retrying.'), { fatal: true, status: 502 });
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
    // Per-recipient problems are the lead's, not the server's: show them, don't hide them.
    if (!failure.fatal && failure.code) failure.status = 422;
    if (failure.fatal && failure.code) failure.status = 400;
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
