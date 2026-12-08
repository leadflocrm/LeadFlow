// Turn whatever a source gives us (explicit ad ids, UTM tags, click ids) into one
// consistent attribution record on the lead.

const META_SOURCES = ['facebook', 'fb', 'instagram', 'ig', 'meta', 'messenger'];
const GOOGLE_SOURCES = ['google', 'adwords', 'youtube', 'gads'];

export const derivePlatform = (input = {}) => {
  if (input.adPlatform) return input.adPlatform;
  const u = input.utm || {};
  if (input.metaLeadId || u.fbclid) return 'meta';
  if (u.gclid) return 'google';
  const src = String(u.utm_source || '').toLowerCase();
  if (META_SOURCES.includes(src)) return 'meta';
  if (GOOGLE_SOURCES.includes(src)) return 'google';
  return src ? 'other' : null;
};

export const attributionColumns = (input = {}) => {
  const u = input.utm || {};
  const s = (v, n = 200) => (v == null || v === '' ? null : String(v).slice(0, n));
  return {
    ad_platform: derivePlatform(input),
    ad_campaign_id: s(input.adCampaignId),
    ad_campaign_name: s(input.adCampaignName || u.utm_campaign),
    adset_id: s(input.adsetId),
    adset_name: s(input.adsetName),
    ad_id: s(input.adId),
    ad_name: s(input.adName || u.utm_content),
  };
};

// Grouping key used by ROI reports and ad-spend rows.
export const campaignKeyOf = (lead) => {
  const p = lead.ad_platform || 'other';
  if (lead.ad_campaign_id) return `${p}:${lead.ad_campaign_id}`;
  if (lead.ad_campaign_name) return `${p}:name:${lead.ad_campaign_name.trim().toLowerCase()}`;
  return `source:${(lead.source || 'Unknown').trim().toLowerCase()}`;
};
