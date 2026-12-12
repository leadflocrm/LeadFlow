import { jest } from '@jest/globals';

process.env.SUPABASE_URL = 'http://db.test';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test';

const ads = await import('../services/adsManager.js');

const base = {
  goal: 'leads', name: 'Diwali offer', formId: '555', dailyBudget: 500,
  audience: { countries: ['IN'], ageMin: 25, ageMax: 50, gender: 'female', interests: [{ id: '600', name: 'Property' }] },
  creative: { message: 'Book a visit', headline: '3 BHK', imageHash: 'a'.repeat(32), cta: 'SIGN_UP' },
};
const valid = (over = {}) => ads.validateAd({ ...base, ...over });

describe('ad validation', () => {
  it('accepts a complete lead ad', () => expect(valid()).toMatchObject({ goal: 'leads', dailyBudget: 500 }));
  it.each([
    ['goal', { goal: 'x' }, /goal/], ['name', { name: ' ' }, /name/], ['form', { formId: '' }, /form/],
    ['budget', { dailyBudget: 0 }, /budget/], ['location', { audience: { countries: [] } }, /location/],
    ['age', { audience: { countries: ['IN'], ageMin: 16 } }, /18/], ['image', { creative: { ...base.creative, imageHash: '' } }, /image/],
    ['short run', { endAt: new Date(Date.now() + 3600000).toISOString() }, /24 hours/],
    ['unsafe link', { goal: 'traffic', creative: { ...base.creative, link: 'javascript:alert(1)' } }, /website/],
  ])('rejects a bad %s', (_n, over, re) => expect(() => valid(over)).toThrow(re));
  it('enforces the ad account minimum', () => expect(() => ads.validateAd(base, { minDailyBudget: 900 })).toThrow(/minimum/));
});

describe('ad requests', () => {
  it('sends rupees as paise and leaves yen whole', () => {
    expect(ads.toMinor(500, 'INR')).toBe(50000);
    expect(ads.toMinor(500, 'JPY')).toBe(500);
  });
  it('never creates a campaign that can spend by itself', () => {
    const r = ads.buildAdRequests(valid(), { pageId: '9', currency: 'INR' });
    expect(r.campaign.status).toBe('PAUSED');
    expect(r.adset).toMatchObject({ daily_budget: '50000', destination_type: 'ON_AD', promoted_object: { page_id: '9' } });
    expect(r.creative.object_story_spec.link_data.call_to_action.value.lead_gen_form_id).toBe('555');
  });
  it('drops narrowing for special categories', () => {
    const r = ads.buildAdRequests(valid({ specialCategory: 'HOUSING' }), { pageId: '9', currency: 'INR' });
    expect(r.campaign).toMatchObject({ special_ad_categories: ['HOUSING'], special_ad_category_country: ['IN'] });
    expect(r.adset.targeting).toEqual({ geo_locations: { countries: ['IN'] }, age_min: 18, age_max: 65, targeting_automation: { advantage_audience: 0 } });
  });
  it('uses suggested ages with audience expansion and hard limits without', () => {
    expect(ads.buildTargeting(valid())).toMatchObject({ age_min: 25, age_max: 50, genders: [2] });
    const t = ads.buildTargeting(valid({ audience: { ...base.audience, expand: true } }));
    expect(t.age_range).toEqual([25, 50]);
    expect(t.age_max).toBeUndefined();
  });
  it('does not target a whole country together with a city inside it', () => {
    const t = ads.buildTargeting(valid({ audience: { countries: ['IN', 'AE'], places: [{ type: 'city', key: '1', country: 'IN' }] } }));
    expect(t.geo_locations.countries).toEqual(['AE']);
    expect(t.geo_locations.cities).toHaveLength(1);
  });
  it('counts a lead once even when Meta reports it under two names', () => {
    expect(ads.leadsFrom([{ action_type: 'lead', value: '4' }, { action_type: 'onsite_conversion.lead_grouped', value: '4' }])).toBe(4);
  });
  it('lead forms need a privacy policy', () => {
    expect(() => ads.buildLeadForm({ name: 'F' })).toThrow(/privacy/);
    expect(ads.buildLeadForm({ name: 'F', privacyUrl: 'https://x.in/p', questions: ['Budget?', ''] }).questions).toHaveLength(4);
  });
});

describe('publishing against a fake Meta', () => {
  const realFetch = global.fetch;
  let calls; let fail;
  beforeEach(() => {
    calls = []; fail = () => false;
    global.fetch = jest.fn(async (input, init = {}) => {
      const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url);
      const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
      if (url.host === 'db.test') return json([{ meta_access_token: 'tok', meta_page_id: '9', meta_ad_account_id: 'act_1', meta_ad_currency: 'INR' }]);
      const call = { method: init.method || 'GET', path: url.pathname.replace(/^\/v[\d.]+/, ''), body: Object.fromEntries(new URLSearchParams(init.body || '')) };
      calls.push(call);
      if (fail(call)) return json({ error: { message: 'dev text', error_user_title: 'Nope', error_user_msg: 'Fix it' } }, 400);
      if (call.method === 'GET') return json(call.path === '/77' ? { id: '77', account_id: '2' } : { id: 'act_1', currency: 'INR', min_daily_budget: '10000' });
      return json({ id: { '/act_1/campaigns': '100', '/act_1/adsets': '200', '/act_1/adcreatives': '300', '/act_1/ads': '400' }[call.path], success: true });
    });
  });
  afterAll(() => { global.fetch = realFetch; });
  const writes = () => calls.filter(c => c.method !== 'GET').map(c => `${c.method} ${c.path}`);

  it('creates everything paused unless asked to publish', async () => {
    const r = await ads.createAd('acc', base);
    expect(r).toMatchObject({ campaignId: '100', live: false });
    expect(writes()).toEqual(['POST /act_1/adcreatives', 'POST /act_1/campaigns', 'POST /act_1/adsets', 'POST /act_1/ads']);
  });
  it('switches the campaign on only as the last step', async () => {
    expect((await ads.createAd('acc', { ...base, publish: true })).live).toBe(true);
    expect(writes().at(-1)).toBe('POST /100');
    expect(calls.at(-1).body.status).toBe('ACTIVE');
  });
  it('removes the campaign when a later step fails, and shows the readable reason', async () => {
    fail = (c) => c.path === '/act_1/ads';
    await expect(ads.createAd('acc', base)).rejects.toThrow('Nope: Fix it');
    expect(writes().at(-1)).toBe('DELETE /100');
  });
  it('reports a created-but-paused ad instead of inviting a duplicate retry', async () => {
    fail = (c) => c.method === 'POST' && c.path === '/100';
    expect(await ads.createAd('acc', { ...base, publish: true })).toMatchObject({ live: false, warning: true, campaignId: '100' });
  });
  it("refuses to touch another ad account's campaign", async () => {
    await expect(ads.updateCampaign('acc', '77', { status: 'ACTIVE' })).rejects.toThrow(/not found/);
    expect(writes()).toEqual([]);
  });
});
