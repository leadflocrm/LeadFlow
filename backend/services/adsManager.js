import supabase from '../config/supabaseClient.js';
import { decryptSettings } from './secrets.js';
import { metaGraph } from './metaGraph.js';

// Creates and manages Facebook/Instagram ads on the company's own ad account.
// Meta is the source of truth: nothing about campaigns is stored locally, so edits made in
// Meta Ads Manager always show up here too.

const bad = (message, status = 400) => Object.assign(new Error(message), { status });

export const AD_PERMISSIONS = ['ads_management', 'pages_manage_ads', 'leads_retrieval'];
export const CTAS = ['LEARN_MORE', 'SIGN_UP', 'GET_QUOTE', 'APPLY_NOW', 'SUBSCRIBE', 'DOWNLOAD'];
export const SPECIAL_CATEGORIES = ['HOUSING', 'EMPLOYMENT', 'FINANCIAL_PRODUCTS_SERVICES'];

// Budgets are sent in the currency's smallest unit, except for currencies without one.
const WHOLE_UNIT = new Set(['CLP', 'COP', 'CRC', 'HUF', 'ISK', 'IDR', 'JPY', 'KRW', 'PYG', 'TWD', 'VND']);
export const minorFactor = (currency) => (WHOLE_UNIT.has(currency) ? 1 : 100);
export const toMinor = (amount, currency) => Math.round(Number(amount) * minorFactor(currency));
export const fromMinor = (v, currency) => (v == null || v === '' || Number(v) === 0 ? null : Number(v) / minorFactor(currency));

const text = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const httpsUrl = (v) => {
  try { const u = new URL(String(v).trim()); return /^https?:$/.test(u.protocol) ? u.toString() : null; } catch { return null; }
};

// Check and normalise what the wizard sends. Throws a message the user can act on.
export function validateAd(input = {}, { currency = 'INR', minDailyBudget = 0, now = Date.now() } = {}) {
  const goal = input.goal;
  if (!['leads', 'traffic'].includes(goal)) throw bad('Choose a goal for the ad.');
  const name = text(input.name, 200);
  if (!name) throw bad('Give the campaign a name.');

  const special = input.specialCategory || null;
  if (special && !SPECIAL_CATEGORIES.includes(special)) throw bad('Unknown special ad category.');

  const a = input.audience || {};
  const countries = (Array.isArray(a.countries) ? a.countries : []).filter(c => /^[A-Z]{2}$/.test(c));
  const places = (Array.isArray(a.places) ? a.places : [])
    .filter(p => p && ['city', 'region'].includes(p.type) && /^\w+$/.test(String(p.key)))
    .map(p => ({ type: p.type, key: String(p.key), country: /^[A-Z]{2}$/.test(p.country) ? p.country : null }));
  if (!countries.length && !places.length) throw bad('Choose at least one location.');

  const ageMin = Number(a.ageMin ?? 18); const ageMax = Number(a.ageMax ?? 65);
  if (!Number.isInteger(ageMin) || !Number.isInteger(ageMax) || ageMin < 18 || ageMax > 65 || ageMin > ageMax) throw bad('Age range must be between 18 and 65.');
  const interests = (Array.isArray(a.interests) ? a.interests : []).filter(i => /^\d+$/.test(String(i?.id)))
    .slice(0, 25).map(i => ({ id: String(i.id), name: text(i.name, 100) }));

  const dailyBudget = Number(input.dailyBudget);
  if (!Number.isFinite(dailyBudget) || dailyBudget <= 0 || dailyBudget > 1e7) throw bad('Enter a daily budget.');
  if (dailyBudget < minDailyBudget) throw bad(`Meta's minimum daily budget for this ad account is ${minDailyBudget} ${currency}.`);

  const start = input.startAt ? Date.parse(input.startAt) : null;
  const end = input.endAt ? Date.parse(input.endAt) : null;
  if (Number.isNaN(start) || Number.isNaN(end)) throw bad('Check the start and end dates.');
  if (end && end - Math.max(start || 0, now) < 24 * 3600 * 1000) throw bad('The ad must run for at least 24 hours.');

  const c = input.creative || {};
  const message = text(c.message, 2000);
  const headline = text(c.headline, 255);
  if (!message) throw bad('Write the main text of the ad.');
  if (!headline) throw bad('Write a headline.');
  if (!/^[a-f0-9]{16,64}$/i.test(c.imageHash || '')) throw bad('Upload an image for the ad.');
  const cta = CTAS.includes(c.cta) ? c.cta : 'LEARN_MORE';

  const link = goal === 'traffic' ? httpsUrl(c.link) : null;
  if (goal === 'traffic' && !link) throw bad('Enter the website address people should land on, starting with https://');
  const formId = goal === 'leads' ? String(input.formId || '') : null;
  if (goal === 'leads' && !/^\d+$/.test(formId)) throw bad('Choose a lead form.');

  return {
    goal, name, special, dailyBudget, formId,
    startAt: start && start > now ? new Date(start).toISOString() : null,
    endAt: end ? new Date(end).toISOString() : null,
    audience: { countries, places, ageMin, ageMax, gender: ['male', 'female'].includes(a.gender) ? a.gender : 'all', interests, expand: !!a.expand },
    creative: { message, headline, description: text(c.description, 255), imageHash: c.imageHash, cta, link },
  };
}

export function buildTargeting({ audience: a, special }) {
  const geo = {};
  // A city or state inside a chosen country would be redundant (Meta rejects overlaps), so places win.
  const covered = new Set(a.places.map(p => p.country).filter(Boolean));
  const countries = a.countries.filter(c => !covered.has(c));
  if (countries.length) geo.countries = countries;
  const cities = a.places.filter(p => p.type === 'city');
  const regions = a.places.filter(p => p.type === 'region');
  // 25 km also satisfies the wider minimum radius Meta enforces for special categories.
  if (cities.length) geo.cities = cities.map(p => ({ key: p.key, radius: 25, distance_unit: 'kilometer' }));
  if (regions.length) geo.regions = regions.map(p => ({ key: p.key }));
  const t = { geo_locations: geo };

  // Housing, jobs and finance ads may not be narrowed by age, gender or interests.
  if (special) return { ...t, age_min: 18, age_max: 65, targeting_automation: { advantage_audience: 0 } };

  if (a.interests.length) t.flexible_spec = [{ interests: a.interests }];
  if (a.gender !== 'all') t.genders = [a.gender === 'male' ? 1 : 2];
  if (a.expand) {
    // With Advantage+ audience Meta treats age as a suggestion and refuses hard limits above 25.
    t.age_range = [a.ageMin, a.ageMax];
    t.targeting_automation = { advantage_audience: 1 };
  } else {
    t.age_min = a.ageMin; t.age_max = a.ageMax;
    t.targeting_automation = { advantage_audience: 0 };
  }
  return t;
}

// The Graph calls for one ad. The campaign is created PAUSED and everything under it ACTIVE,
// so the campaign status is the single on/off switch and nothing can spend until it is flipped.
export function buildAdRequests(ad, { pageId, currency }) {
  const leads = ad.goal === 'leads';
  const countries = [...new Set([...ad.audience.countries, ...ad.audience.places.map(p => p.country).filter(Boolean)])];
  const cta = leads ? { type: ad.creative.cta, value: { lead_gen_form_id: ad.formId } } : { type: ad.creative.cta, value: { link: ad.creative.link } };
  return {
    campaign: {
      name: ad.name, objective: leads ? 'OUTCOME_LEADS' : 'OUTCOME_TRAFFIC', buying_type: 'AUCTION', status: 'PAUSED',
      special_ad_categories: ad.special ? [ad.special] : ['NONE'],
      ...(ad.special && countries.length ? { special_ad_category_country: countries } : {}),
      is_adset_budget_sharing_enabled: false,
    },
    adset: {
      name: `${ad.name} — ad set`, status: 'ACTIVE', billing_event: 'IMPRESSIONS', bid_strategy: 'LOWEST_COST_WITHOUT_CAP',
      daily_budget: String(toMinor(ad.dailyBudget, currency)),
      optimization_goal: leads ? 'LEAD_GENERATION' : 'LINK_CLICKS',
      destination_type: leads ? 'ON_AD' : 'WEBSITE',
      ...(leads ? { promoted_object: { page_id: pageId } } : {}),
      targeting: buildTargeting(ad),
      ...(ad.startAt ? { start_time: ad.startAt } : {}),
      ...(ad.endAt ? { end_time: ad.endAt } : {}),
    },
    creative: {
      name: `${ad.name} — creative`,
      object_story_spec: {
        page_id: pageId,
        link_data: {
          link: leads ? 'https://fb.me/' : ad.creative.link,
          message: ad.creative.message, name: ad.creative.headline,
          ...(ad.creative.description ? { description: ad.creative.description } : {}),
          image_hash: ad.creative.imageHash, call_to_action: cta,
        },
      },
      // Website visitors who fill a form carry these tags, so the lead is credited to this campaign.
      ...(leads ? {} : { url_tags: 'utm_source=facebook&utm_medium=paid_social&utm_campaign={{campaign.name}}&utm_id={{campaign.id}}&utm_content={{ad.name}}' }),
    },
    ad: { name: `${ad.name} — ad`, status: 'ACTIVE' },
  };
}

// ─── Account context ───────────────────────────────────────────────────────────
export async function adContext(accountId) {
  const { data, error } = await supabase.from('settings')
    .select('meta_app_id, meta_access_token, meta_token_expires_at, meta_page_id, meta_page_name, meta_page_access_token, meta_ad_account_id, meta_ad_currency')
    .eq('account_id', accountId).maybeSingle();
  if (error) throw error;
  const s = decryptSettings(data) || {};
  const expired = !!s.meta_token_expires_at && new Date(s.meta_token_expires_at) < new Date();
  return {
    ownApp: !!s.meta_app_id, token: expired ? null : s.meta_access_token || null, expired,
    pageId: s.meta_page_id || null, pageName: s.meta_page_name || null, pageToken: s.meta_page_access_token || null,
    adAccountId: s.meta_ad_account_id || null, currency: s.meta_ad_currency || 'INR',
  };
}

export const requireContext = async (accountId, { page = false } = {}) => {
  const c = await adContext(accountId);
  if (!c.token) throw bad(c.expired ? 'Your Facebook connection expired. Reconnect it in Settings → Meta Connection.' : 'Connect Facebook first.');
  if (!c.adAccountId) throw bad('Choose an ad account first.');
  if (page && !c.pageId) throw bad('Choose a Facebook Page first.');
  return c;
};

const adAccountInfo = (c) => metaGraph(`/${c.adAccountId}`, { token: c.token, params: { fields: 'id,name,currency,account_status,min_daily_budget' } });

export async function setupStatus(accountId, { platformApp }) {
  const c = await adContext(accountId);
  const appConfigured = platformApp || c.ownApp;
  const out = {
    appConfigured, connected: !!c.token, expired: c.expired, missingPermissions: [],
    page: c.pageId ? { id: c.pageId, name: c.pageName } : null, adAccount: null, error: null, ready: false,
  };
  if (!c.token) return out;
  try {
    const perms = await metaGraph('/me/permissions', { token: c.token });
    const granted = new Set((perms.data || []).filter(p => p.status === 'granted').map(p => p.permission));
    out.missingPermissions = AD_PERMISSIONS.filter(p => !granted.has(p));
    if (c.adAccountId) {
      const a = await adAccountInfo(c);
      out.adAccount = {
        id: a.id, name: a.name, currency: a.currency, active: a.account_status === 1,
        minDailyBudget: fromMinor(a.min_daily_budget, a.currency) || 0,
      };
    }
  } catch (e) { out.error = e.message; }
  out.ready = appConfigured && !out.error && !out.missingPermissions.length && !!out.page && !!out.adAccount?.active;
  return out;
}

// ─── Publish ───────────────────────────────────────────────────────────────────
export async function createAd(accountId, input) {
  const c = await requireContext(accountId, { page: true });
  const acct = await adAccountInfo(c);
  const ad = validateAd(input, { currency: acct.currency, minDailyBudget: fromMinor(acct.min_daily_budget, acct.currency) || 0 });
  const req = buildAdRequests(ad, { pageId: c.pageId, currency: acct.currency });
  const post = (edge, params) => metaGraph(`/${c.adAccountId}/${edge}`, { token: c.token, method: 'POST', params });

  // Creative first: it is the step Meta rejects most often, and it leaves nothing to clean up.
  const creative = await post('adcreatives', req.creative);
  const campaign = await post('campaigns', req.campaign);
  let adset; let adRow;
  try {
    adset = await post('adsets', { ...req.adset, campaign_id: campaign.id });
    adRow = await post('ads', { ...req.ad, adset_id: adset.id, creative: { creative_id: creative.id } });
  } catch (e) {
    // Don't leave a half-built campaign in the customer's ad account.
    const cleaned = await metaGraph(`/${campaign.id}`, { token: c.token, method: 'DELETE' }).then(() => true, () => false);
    if (!cleaned) e.message += ` (An unfinished, paused campaign "${ad.name}" was left in your ad account; you can delete it there.)`;
    throw e;
  }

  const ids = { campaignId: campaign.id, adsetId: adset.id, adId: adRow.id };
  if (!input.publish) return { ...ids, live: false, message: 'Ad created and paused. Turn it on when you are ready.' };
  try {
    await metaGraph(`/${campaign.id}`, { token: c.token, method: 'POST', params: { status: 'ACTIVE' } });
    return { ...ids, live: true, message: 'Ad submitted. Meta reviews it before it starts showing, usually within 24 hours.' };
  } catch (e) {
    // The ad exists: report that instead of an error, or a retry would create it twice.
    return { ...ids, live: false, warning: true, message: `Ad created but still paused, because Meta refused to start it: ${e.message}` };
  }
}

// ─── Manage ────────────────────────────────────────────────────────────────────
export async function updateCampaign(accountId, campaignId, { status, dailyBudget }) {
  if (!/^\d+$/.test(campaignId)) throw bad('Campaign not found.', 404);
  if (status === undefined && dailyBudget === undefined) throw bad('Nothing to change.');
  if (status !== undefined && !['ACTIVE', 'PAUSED'].includes(status)) throw bad('Status must be ACTIVE or PAUSED.');
  const budget = dailyBudget === undefined ? null : Number(dailyBudget);
  if (budget !== null && (!Number.isFinite(budget) || budget <= 0 || budget > 1e7)) throw bad('Enter a daily budget.');

  const c = await requireContext(accountId);
  const camp = await metaGraph(`/${campaignId}`, { token: c.token, params: { fields: 'id,account_id,daily_budget,adsets.limit(2){id,daily_budget}' } });
  // The Facebook login may reach other ad accounts; only the connected one may be changed here.
  if (`act_${camp.account_id}` !== c.adAccountId) throw bad('Campaign not found.', 404);

  if (budget !== null) {
    const sets = camp.adsets?.data || [];
    const target = Number(camp.daily_budget) ? camp.id : (sets.length === 1 && Number(sets[0].daily_budget) ? sets[0].id : null);
    if (!target) throw bad('This campaign splits its budget across several ad sets. Change it in Meta Ads Manager.');
    await metaGraph(`/${target}`, { token: c.token, method: 'POST', params: { daily_budget: String(toMinor(budget, c.currency)) } });
  }
  if (status) await metaGraph(`/${campaignId}`, { token: c.token, method: 'POST', params: { status } });
  return { message: status === 'ACTIVE' ? 'Campaign is on.' : status === 'PAUSED' ? 'Campaign paused.' : 'Budget updated.' };
}

// ─── Reporting ─────────────────────────────────────────────────────────────────
const n = (v) => Number(v || 0);
const ratio = (a, b, d = 2) => (b ? Math.round((a / b) * 10 ** d) / 10 ** d : null);

// "lead" already includes on-Facebook form leads; the second type is only a fallback.
export const leadsFrom = (actions) => {
  const get = (t) => (actions || []).find(a => a.action_type === t)?.value;
  return n(get('lead') ?? get('onsite_conversion.lead_grouped'));
};
export const metricsFrom = (r = {}) => {
  const m = { spend: n(r.spend), impressions: n(r.impressions), reach: n(r.reach), clicks: n(r.inline_link_clicks), leads: leadsFrom(r.actions) };
  return { ...m, ctr: ratio(m.clicks * 100, m.impressions), cpl: ratio(m.spend, m.leads), cpc: ratio(m.spend, m.clicks) };
};

const METRICS = 'spend,impressions,reach,inline_link_clicks,actions';
const DAY = 86400000;
const ymd = (t) => new Date(t).toISOString().slice(0, 10);
export const rangeOf = (days, now = Date.now()) => ({ since: ymd(now - (days - 1) * DAY), until: ymd(now) });

// Follow Meta's paging, with a cap so one huge account can't tie up the server.
const all = async (path, c, params, maxPages = 10) => {
  const out = [];
  let page = await metaGraph(path, { token: c.token, params });
  for (let i = 1; ; i++) {
    out.push(...(page.data || []));
    if (!page.paging?.next || i >= maxPages) return out;
    page = await metaGraph(page.paging.next, { token: c.token });
  }
};

export async function adsOverview(accountId, days) {
  const c = await requireContext(accountId);
  const time_range = rangeOf(days);
  const base = `/${c.adAccountId}/insights`;
  const [totals, previous, daily, platforms, campaigns, perCampaign] = await Promise.all([
    all(base, c, { level: 'account', fields: METRICS, time_range }),
    all(base, c, { level: 'account', fields: METRICS, time_range: rangeOf(days, Date.now() - days * DAY) }),
    all(base, c, { level: 'account', fields: METRICS, time_range, time_increment: '1', limit: '100' }),
    all(base, c, { level: 'account', fields: METRICS, time_range, breakdowns: 'publisher_platform' }),
    all(`/${c.adAccountId}/campaigns`, c, {
      fields: 'id,name,objective,status,effective_status,daily_budget,created_time,adsets.limit(5){daily_budget,effective_status},ads.limit(5){effective_status,ad_review_feedback}',
      effective_status: ['ACTIVE', 'PAUSED', 'IN_PROCESS', 'WITH_ISSUES'], limit: '50',
    }, 4),
    all(base, c, { level: 'campaign', fields: `campaign_id,${METRICS}`, time_range, limit: '200' }),
  ]);

  const byDay = new Map(daily.map(r => [r.date_start, metricsFrom(r)]));
  const series = Array.from({ length: days }, (_, i) => {
    const date = ymd(Date.parse(time_range.since) + i * DAY);
    const m = byDay.get(date) || metricsFrom();
    return { date, spend: m.spend, leads: m.leads, clicks: m.clicks };
  });
  const stats = new Map(perCampaign.map(r => [r.campaign_id, metricsFrom(r)]));

  return {
    currency: c.currency, days, range: time_range,
    totals: metricsFrom(totals[0]), previous: metricsFrom(previous[0]), daily: series,
    platforms: platforms.map(r => ({ platform: r.publisher_platform, ...metricsFrom(r) })).sort((a, b) => b.spend - a.spend),
    campaigns: campaigns.map(x => ({
      id: x.id, name: x.name, objective: x.objective, status: x.status, createdAt: x.created_time,
      ...campaignState(x),
      ...budgetOf(x, c.currency),
      ...(stats.get(x.id) || metricsFrom()),
    })),
  };
}

const budgetOf = (x, currency) => {
  if (Number(x.daily_budget)) return { dailyBudget: fromMinor(x.daily_budget, currency), budgetEditable: true };
  const sets = x.adsets?.data || [];
  const sum = sets.reduce((t, a) => t + n(a.daily_budget), 0);
  return { dailyBudget: fromMinor(sum, currency), budgetEditable: sets.length === 1 && sum > 0 };
};

// What the manager needs to know, not Meta's internal status names.
export const campaignState = (x) => {
  const ads = x.ads?.data || [];
  const rejected = ads.find(a => a.effective_status === 'DISAPPROVED');
  if (rejected) {
    const why = Object.values(rejected.ad_review_feedback?.global || {})[0];
    return { state: 'rejected', stateNote: why || 'Meta rejected an ad in this campaign. Open Meta Ads Manager for the reason.' };
  }
  if (x.status === 'PAUSED') return { state: 'paused', stateNote: null };
  if (ads.some(a => a.effective_status === 'WITH_ISSUES') || x.effective_status === 'WITH_ISSUES') {
    return { state: 'issue', stateNote: 'Meta reports a problem, often a missing payment method. Check Meta Ads Manager.' };
  }
  if (ads.length && ads.every(a => ['PENDING_REVIEW', 'IN_PROCESS', 'PREAPPROVED'].includes(a.effective_status))) return { state: 'review', stateNote: null };
  return { state: 'live', stateNote: null };
};

// ─── Lookups ───────────────────────────────────────────────────────────────────
export async function searchTargeting(accountId, kind, q) {
  const c = await requireContext(accountId);
  if (kind === 'interests') {
    const r = await metaGraph('/search', { token: c.token, params: { type: 'adinterest', q, limit: '12' } });
    return (r.data || []).map(i => ({ id: i.id, name: i.name, size: i.audience_size_upper_bound || null }));
  }
  const r = await metaGraph('/search', { token: c.token, params: { type: 'adgeolocation', location_types: ['city', 'region', 'country'], q, limit: '12' } });
  return (r.data || []).map(p => ({ key: String(p.key), name: p.name, type: p.type, region: p.region || null, country: p.country_code, countryName: p.country_name || null }));
}

export async function uploadAdImage(accountId, buffer) {
  const c = await requireContext(accountId);
  const r = await metaGraph(`/${c.adAccountId}/adimages`, { token: c.token, method: 'POST', params: { bytes: buffer.toString('base64') } });
  const img = Object.values(r.images || {})[0];
  if (!img?.hash) throw bad('Meta did not accept this image. Try another JPG or PNG.');
  return { hash: img.hash, width: img.width || null, height: img.height || null };
}

// ─── Lead forms ────────────────────────────────────────────────────────────────
export function buildLeadForm(input = {}) {
  const name = text(input.name, 200);
  if (!name) throw bad('Give the form a name.');
  const privacy = httpsUrl(input.privacyUrl);
  if (!privacy) throw bad('Meta requires a link to your privacy policy (https://…).');
  const site = input.websiteUrl ? httpsUrl(input.websiteUrl) : null;
  if (input.websiteUrl && !site) throw bad('Check the website address.');
  const custom = (Array.isArray(input.questions) ? input.questions : []).map(q => text(q, 200)).filter(Boolean).slice(0, 5);
  return {
    name,
    questions: [
      { type: 'FULL_NAME', key: 'full_name' },
      { type: 'PHONE', key: 'phone_number' },
      ...(input.askEmail === false ? [] : [{ type: 'EMAIL', key: 'email' }]),
      ...custom.map((label, i) => ({ type: 'CUSTOM', key: `question_${i + 1}`, label })),
    ],
    privacy_policy: { url: privacy, link_text: 'Privacy policy' },
    follow_up_action_url: site || privacy,
  };
}

export async function createLeadForm(accountId, input) {
  const form = buildLeadForm(input);
  const c = await requireContext(accountId, { page: true });
  // Ask for a fresh Page token: the stored one may predate the ads permissions.
  const page = await metaGraph(`/${c.pageId}`, { token: c.token, params: { fields: 'access_token' } }).catch(() => ({}));
  const r = await metaGraph(`/${c.pageId}/leadgen_forms`, { token: page.access_token || c.pageToken || c.token, method: 'POST', params: form });
  const { error } = await supabase.from('meta_forms').upsert(
    { account_id: accountId, form_id: r.id, page_id: c.pageId, form_name: form.name, is_active: true, updated_at: new Date().toISOString() },
    { onConflict: 'account_id,form_id' },
  );
  if (error) console.error('[Lead form save]', error.message); // the webhook registers unknown forms on their first lead
  return { id: r.id, name: form.name };
}
