import supabase from '../config/supabaseClient.js';

// New leads join the campaign whose "auto-add source" matches their source
// (e.g. every "Meta Ads" lead lands in the Diwali campaign). Ended campaigns stop collecting.
const cache = new Map(); // accountId -> { at, list: [{ id, source }] }
const TTL = 60000;

export const clearCampaignCache = (accountId) => cache.delete(accountId);

export async function campaignForSource(accountId, source) {
  if (!accountId || !source) return null;
  let hit = cache.get(accountId);
  if (!hit || Date.now() - hit.at > TTL) {
    const { data } = await supabase.from('campaigns').select('id, source, status, created_at')
      .eq('account_id', accountId).neq('status', 'Ended').not('source', 'is', null)
      .order('created_at', { ascending: false });
    hit = { at: Date.now(), list: (data || []).filter(c => c.source?.trim()) };
    cache.set(accountId, hit);
  }
  const s = String(source).trim().toLowerCase();
  return hit.list.find(c => c.source.trim().toLowerCase() === s)?.id || null;
}

// The campaign id a new lead should carry: an explicit one (checked) or a source match.
export async function resolveLeadCampaign(accountId, { campaignId, source } = {}) {
  if (campaignId) {
    const { data } = await supabase.from('campaigns').select('id')
      .eq('id', campaignId).eq('account_id', accountId).maybeSingle();
    if (data) return data.id;
  }
  try { return await campaignForSource(accountId, source); } catch { return null; }
}
