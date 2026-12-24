// DEV-ONLY UI preview: realistic sample data so every screen can be reviewed without a
// backend or login. Enabled only when `vite` runs with VITE_UI_PREVIEW=1 (never in builds:
// the guard in AuthContext is a compile-time constant, so this module is tree-shaken out).

const now = Date.now();
const ago = (min) => new Date(now - min * 60000).toISOString();
const ahead = (min) => new Date(now + min * 60000).toISOString();
const day = (d) => new Date(now - d * 86400000).toISOString().slice(0, 10);

export const previewRole = () => {
  try { return new URLSearchParams(location.search).get('role') || localStorage.getItem('preview_role') || 'admin'; } catch { return 'admin'; }
};

export const previewUser = () => {
  const admin = previewRole() !== 'agent';
  return {
    id: admin ? 'u-mgr' : 'u-emp1', account_id: 'acc-1', name: admin ? 'Priya Sharma' : 'Rahul Verma',
    email: admin ? 'priya@acmerealty.in' : 'rahul@acmerealty.in', role: admin ? 'admin' : 'agent', is_active: true,
    account_name: 'Acme Realty', plan: 'pro',
  };
};

const TEAM = [
  { id: 'u-mgr', name: 'Priya Sharma', email: 'priya@acmerealty.in', phone: '+91 98200 11111', role: 'admin', is_active: true, created_at: ago(90000) },
  { id: 'u-emp1', name: 'Rahul Verma', email: 'rahul@acmerealty.in', phone: '+91 98200 22222', role: 'agent', is_active: true, created_at: ago(60000) },
  { id: 'u-emp2', name: 'Sneha Iyer', email: 'sneha@acmerealty.in', phone: null, role: 'agent', is_active: true, created_at: ago(40000) },
  { id: 'u-emp3', name: 'Arjun Mehta', email: 'arjun@acmerealty.in', phone: '+91 98200 44444', role: 'agent', is_active: false, created_at: ago(20000) },
];

const NAMES = ['Ananya Gupta', 'Vikram Singh', 'Meera Nair', 'Karan Malhotra', 'Divya Reddy', 'Rohit Kapoor', 'Ishita Bose', 'Aditya Rao',
  'Pooja Desai', 'Siddharth Jain', 'Neha Kulkarni', 'Farhan Sheikh', 'Lakshmi Pillai', 'Manish Agarwal', 'Tanvi Shah', 'Harsh Patel'];
const SOURCES = ['Meta Ads', 'Website', 'Google Ads', 'IndiaMART', '99acres', 'Manual Entry'];
const STATUSES = ['New', 'Contacted', 'In Progress', 'Closed', 'Lost'];

const LEADS = NAMES.map((name, i) => ({
  _id: `lead-${i + 1}`, id: `lead-${i + 1}`, accountId: 'acc-1', name,
  email: `${name.split(' ')[0].toLowerCase()}@example.com`, phone: `+91 9${String(8765400000 + i * 1371).slice(0, 9)}`,
  source: SOURCES[i % SOURCES.length], status: STATUSES[i % 5 === 4 ? 4 : i % 4],
  dealValue: [250000, 1200000, 85000, 4500000, 600000][i % 5], companyName: i % 3 === 0 ? 'Self' : ['Infosys', 'Tata Steel', 'Zomato', 'HDFC'][i % 4],
  createdAt: ago(i * 410 + 6), assigned_to: i % 4 === 0 ? null : TEAM[1 + (i % 2)].id,
  assigned_to_name: i % 4 === 0 ? null : TEAM[1 + (i % 2)].name,
  score: [92, 74, 55, 38, 81, 20][i % 6], priority: ['high', 'high', 'medium', 'low', 'high', 'low'][i % 6],
  lastContactedAt: i % 3 ? ago(i * 100) : null, nextFollowUpAt: ahead(i * 60), followUpStatus: 'pending',
  pipeline_id: 'p1', stage_id: null,
}));

const DAILY = Array.from({ length: 30 }, (_, i) => ({ date: day(29 - i), leads: [3, 5, 2, 8, 6, 4, 9, 7, 5, 6][i % 10] + (i > 20 ? 3 : 0), won: i % 6 === 0 ? 1 : 0, spend: [1800, 2200, 1500, 2600, 2400, 1900, 3100][i % 7] }));
const camp = (key, label, platform, spend, leads, contacted, qualified, won, revenue, resp) => ({
  key, label, platform, platformLabel: { meta: 'Meta', google: 'Google', other: 'Other' }[platform] || null,
  leads, contacted, qualified, won, lost: Math.round(leads * 0.2), revenue, spend, clicks: leads * 14, impressions: leads * 900,
  cpl: spend && leads ? Math.round((spend / leads) * 100) / 100 : null, costPerQualified: spend && qualified ? Math.round(spend / qualified) : null,
  costPerWon: spend && won ? Math.round(spend / won) : null, roas: spend ? Math.round((revenue / spend) * 100) / 100 : null,
  conversionRate: leads ? Math.round((won / leads) * 1000) / 10 : null, contactRate: leads ? Math.round((contacted / leads) * 1000) / 10 : null,
  avgResponseMinutes: resp,
});
const CAMPAIGNS = [
  camp('meta:1', 'Diwali Offer — 2 & 3 BHK', 'meta', 42000, 96, 88, 34, 6, 7800000, 7),
  camp('google:2', 'Search — Luxury Villas Pune', 'google', 28500, 41, 39, 18, 3, 5400000, 12),
  camp('meta:3', 'Retargeting — Site Visitors', 'meta', 9800, 22, 19, 6, 0, 0, 25),
  camp('source:indiamart', 'IndiaMART', null, 0, 18, 15, 5, 1, 450000, 34),
  camp('source:website', 'Website', null, 0, 27, 21, 9, 2, 1300000, 18),
];

const TEMPLATES = [
  { id: 't1', name: 'welcome_offer', language: 'en', status: 'APPROVED', category: 'MARKETING', body: 'Hi {{1}}! Thanks for your interest in Acme Realty. Our team will call you shortly. Reply STOP to opt out.' },
  { id: 't2', name: 'site_visit_reminder', language: 'en', status: 'APPROVED', category: 'UTILITY', body: 'Hi {{1}}, a reminder about your site visit tomorrow at 11:00.' },
];

const SEQUENCES = [
  { id: 'sq1', name: 'New lead welcome', is_active: true, trigger: 'lead_created', trigger_sources: ['Meta Ads', 'Website'], stop_on_reply: true, quiet_start: 21, quiet_end: 9, skip_weekends: false,
    steps: [
      { id: 's1', channel: 'whatsapp', delayMinutes: 0, templateName: 'welcome_offer', language: 'en', category: 'marketing' },
      { id: 's2', channel: 'task', delayMinutes: 60, title: 'Call {{name}}' },
      { id: 's3', channel: 'email', delayMinutes: 1440, subject: 'Floor plans for you, {{first_name}}', body: 'Hi {{first_name}},\n\nAttached are the floor plans…' },
      { id: 's4', channel: 'whatsapp', delayMinutes: 4320, templateName: 'site_visit_reminder', language: 'en', category: 'utility' },
    ], stats: { active: 38, completed: 112, replied: 47, won: 9, stopped: 61, total: 211 } },
  { id: 'sq2', name: 'Re-engage cold leads', is_active: false, trigger: 'manual', trigger_sources: [], stop_on_reply: true, quiet_start: 21, quiet_end: 9, skip_weekends: true,
    steps: [{ id: 'r1', channel: 'whatsapp', delayMinutes: 0, templateName: 'welcome_offer' }, { id: 'r2', channel: 'email', delayMinutes: 2880, subject: 'Still looking?', body: 'Hi' }],
    stats: { active: 0, completed: 24, replied: 5, won: 1, stopped: 3, total: 27 } },
];

const NOTIFS = [
  { id: 'n1', type: 'sla_breach', title: 'Respond now: Vikram Singh', body: 'Response deadline passed 4 min ago.', lead_id: 'lead-2', created_at: ago(4), read_at: null },
  { id: 'n2', type: 'lead_assigned', title: 'New lead assigned: Meera Nair', body: 'Respond quickly — the response clock is running.', lead_id: 'lead-3', created_at: ago(12), read_at: null },
  { id: 'n3', type: 'task_due', title: 'Due now: Call back Karan Malhotra', body: 'Scheduled for 15:30.', lead_id: 'lead-4', created_at: ago(55), read_at: ago(40) },
];

const today = () => {
  const waiting = LEADS.slice(0, 5).map((l, i) => ({ id: l.id, name: l.name, phone: l.phone, email: l.email, source: l.source, priority: l.priority, score: l.score,
    assigned_to: l.assigned_to, sla_due_at: ahead([-6, -2, 3, 9, 14][i]), sla_stage: i < 2 ? 1 : 0, created_at: ago([21, 17, 12, 6, 1][i]) }));
  const task = (id, title, type, dueMin, leadIdx) => ({ id, title, type, due_at: ahead(dueMin), done_at: null, leads: { id: LEADS[leadIdx].id, name: LEADS[leadIdx].name, phone: LEADS[leadIdx].phone } });
  return {
    respondNow: waiting,
    overdue: [task('t-1', 'Call back Karan Malhotra', 'call', -40, 3)],
    today: [task('t-2', 'Send floor plans to Divya', 'whatsapp', 90, 4), task('t-3', 'Site visit — Rohit Kapoor', 'meeting', 240, 5)],
    upcoming: [task('t-4', 'Follow up with Ishita Bose', 'follow_up', 1600, 6), task('t-5', 'Send price sheet to Aditya', 'email', 3000, 7)],
    stats: { waiting: 5, breached: 2, respondedToday: 14, avgResponseMinutes: 8 },
  };
};

const AD_DAYS = (d) => Array.from({ length: d }, (_, i) => ({ date: day(d - 1 - i), spend: [1800, 2200, 1500, 2600, 2400, 1900, 3100][i % 7], leads: [3, 5, 2, 7, 6, 4, 9][i % 7], clicks: [41, 60, 33, 82, 70, 52, 96][i % 7] }));
const AD_ROWS = [
  { id: '1', name: 'Diwali Offer — 2 & 3 BHK', objective: 'OUTCOME_LEADS', status: 'ACTIVE', state: 'live', stateNote: null, dailyBudget: 1500, budgetEditable: true, spend: 42000, leads: 96, cpl: 437.5, clicks: 1180, ctr: 2.4 },
  { id: '2', name: 'Villa Launch — Pune', objective: 'OUTCOME_LEADS', status: 'ACTIVE', state: 'review', stateNote: null, dailyBudget: 800, budgetEditable: true, spend: 0, leads: 0, cpl: null, clicks: 0, ctr: null },
  { id: '3', name: 'Website — Price List', objective: 'OUTCOME_TRAFFIC', status: 'PAUSED', state: 'paused', stateNote: null, dailyBudget: 500, budgetEditable: false, spend: 9800, leads: 22, cpl: 445, clicks: 640, ctr: 1.9 },
  { id: '4', name: 'Festive Creative B', objective: 'OUTCOME_LEADS', status: 'ACTIVE', state: 'rejected', stateNote: 'The image makes a claim that Meta’s policies don’t allow.', dailyBudget: 600, budgetEditable: true, spend: 0, leads: 0, cpl: null, clicks: 0, ctr: null },
];
const CAMPAIGN_LIST = [
  { id: 'cp1', name: 'Diwali 2BHK Offer', status: 'Active', source: 'Meta Ads', description: 'Diwali offer on 2BHK flats in Whitefield. Target: 40 site visits.', start_date: day(12), end_date: day(-14), budget: 150000, team: ['u-emp1', 'u-emp2'], lead_count: 248, created_at: ago(9000), updated_at: ago(60),
    content: { email: { subject: '{{first_name}}, Diwali prices on Whitefield 2BHKs', body: 'Hi {{first_name}},\n\nThis Diwali, 2BHK homes at our Whitefield project start at ₹78L with 0% brokerage until 3 November.\n\nWould you like a site visit this weekend? Reply to this email and we will book a slot.\n\nWarm regards,\n{{my_company}}' },
      whatsapp: { text: 'Hi {{first_name}} 👋\n\nDiwali offer at {{my_company}}: 2BHK in Whitefield from ₹78L, 0% brokerage till 3 Nov.\nReply YES for a site visit slot.' } } },
  { id: 'cp2', name: 'Villa Launch', status: 'Draft', source: 'Website', description: null, lead_count: 64, team: [], content: {}, created_at: ago(4000) },
  { id: 'cp3', name: 'Q3 Re-engagement', status: 'Ended', source: null, description: 'Old leads from 2025 who went quiet.', lead_count: 1310, team: [], content: {}, created_at: ago(40000) },
];
const CAMPAIGN_SENDS = [
  { id: 'cs3', channel: 'whatsapp_manual', status: 'open', content: CAMPAIGN_LIST[0].content.whatsapp.text, total: 236, sent: 61, failed: 0, skipped: 0, created_at: ago(55), started_at: ago(55) },
  { id: 'cs2', channel: 'email', status: 'running', subject: '{{first_name}}, Diwali prices on Whitefield 2BHKs', total: 191, sent: 118, failed: 3, skipped: 1, created_at: ago(2), started_at: ago(1.1), last_error: 'Mailbox unavailable: user@exmaple.com' },
  { id: 'cs1', channel: 'email', status: 'done', subject: 'Site visits open this Sunday', total: 176, sent: 172, failed: 4, skipped: 0, created_at: ago(2900), started_at: ago(2900), finished_at: ago(2898.5) },
];

const AD_SETUP = () => {
  const fresh = new URLSearchParams(location.search).has('setup'); // ?setup=1 shows the checklist
  return { appConfigured: true, connected: true, expired: false, missingPermissions: fresh ? ['ads_management', 'pages_manage_ads'] : [], page: { id: 'pg1', name: 'Acme Realty Pune' },
    adAccount: fresh ? null : { id: 'act_1', name: 'Acme Realty Ads', currency: 'INR', active: true, minDailyBudget: 90 }, error: null, ready: !fresh };
};

const ROUTES = [
  [/\/api\/leads\/lead-[^/]+$/, (_b, _q, path) => { const l = LEADS.find(x => path.endsWith(x.id)) || LEADS[0]; return { ...l, notes: 'Wants a 2BHK near the metro. Call after 6 pm.', crmCampaignId: 'cp1' }; }],
  [/\/api\/meta\/ads\/setup$/, AD_SETUP],
  [/\/api\/meta\/ads\/forms$/, () => [{ id: '11', name: 'Diwali Offer Form', importing: true }, { id: '12', name: 'Villa Enquiry', importing: false }]],
  [/\/api\/meta\/ads\/search$/, (_b, q) => (q.get('kind') === 'interests'
    ? [{ id: '601', name: 'Real estate', size: 210000000 }, { id: '602', name: 'Interior design', size: 98000000 }]
    : [{ key: '1', name: 'Pune', type: 'city', region: 'Maharashtra', country: 'IN', countryName: 'India' }, { key: '2', name: 'Maharashtra', type: 'region', country: 'IN', countryName: 'India' }])],
  [/\/api\/meta\/ads\/overview$/, (_b, q) => ({ currency: 'INR', days: 30, daily: AD_DAYS(Number(q.get('days')) || 30), campaigns: AD_ROWS,
    totals: { spend: 51800, leads: 118, cpl: 438.98, reach: 64200, impressions: 91000, clicks: 1820 }, previous: { spend: 44100, leads: 91, cpl: 484.6, reach: 58800, impressions: 80000, clicks: 1610 },
    platforms: [{ platform: 'instagram', spend: 29400, leads: 71, cpl: 414 }, { platform: 'facebook', spend: 20100, leads: 45, cpl: 446.7 }, { platform: 'audience_network', spend: 2300, leads: 2, cpl: 1150 }] })],
  [/\/api\/today$/, () => today()],
  [/\/api\/leads\/[^/]+\/(activities)$/, () => [
    { id: 'a1', type: 'created', metadata: { source: 'Meta Ads' }, created_at: ago(300) },
    { id: 'a2', type: 'assigned', metadata: {}, created_at: ago(298) },
    { id: 'a3', type: 'message_sent', metadata: { channel: 'whatsapp', content: 'Hi! Thanks for your interest…' }, created_at: ago(290) },
    { id: 'a4', type: 'call_logged', metadata: { outcome: 'interested' }, created_at: ago(120) }]],
  [/\/api\/leads\/[^/]+\/conversations$/, () => [{ id: 'c1', channel: 'whatsapp', direction: 'outbound', content: 'Hi! Thanks for your interest.', sent_at: ago(290) }]],
  [/\/api\/leads\/[^/]+\/calls$/, () => [{ id: 'cl1', provider: 'exotel', status: 'completed', outcome: 'interested', duration_seconds: 254, notes: 'Wants 3BHK, budget 1.2Cr, visit Saturday', started_at: ago(120), users: { name: 'Rahul Verma' } }]],
  [/\/api\/leads\/[^/]+\/enrollments$/, () => [{ id: 'e1', status: 'active', current_step: 1, next_run_at: ahead(45), sequences: { name: 'New lead welcome', steps: SEQUENCES[0].steps } }]],
  [/\/api\/leads\/[^/]+\/privacy$/, () => ({ consent_at: ago(300), consent_source: 'meta_lead_form', consent_text: 'Submitted Meta lead form', email_opt_out: false, whatsapp_opt_out: false,
    events: [{ channel: 'all', action: 'granted', source: 'meta_lead_form', created_at: ago(300) }] })],
  [/\/api\/leads$/, () => (previewRole() === 'agent' ? LEADS.filter(l => !l.assigned_to || l.assigned_to === 'u-emp1') : LEADS)],
  [/\/api\/tasks/, () => today().today],
  [/\/api\/auth\/users$/, () => TEAM.map(u => ({ ...u, _id: u.id }))],
  [/\/api\/notifications$/, () => ({ items: NOTIFS, unread: 2 })],
  [/\/api\/me$/, () => ({ ...TEAM[previewRole() === 'agent' ? 1 : 0] })],
  [/\/api\/analytics\/summary$/, () => ({ total: 214, newToday: 9, thisMonth: 87, lastMonth: 71, delta: 22.5, conversionRate: '5.6', revenue: 14950000,
    funnel: [{ name: 'New', value: 46 }, { name: 'Contacted', value: 71 }, { name: 'In Progress', value: 52 }, { name: 'Closed', value: 12 }] })],
  [/\/api\/analytics\/sources$/, () => SOURCES.map((name, i) => ({ name, value: [96, 27, 41, 18, 22, 10][i] }))],
  [/\/api\/analytics\/performance$/, () => TEAM.slice(1).map((u, i) => ({ name: u.name, leads: [61, 48, 22][i] }))],
  [/\/api\/marketing\/roi/, (_, query) => {
    const from = query.get('from') || day(29);
    const to = query.get('to') || day(0);
    const days = Math.round((Date.parse(to) - Date.parse(from)) / 86400000) + 1;
    const daily = Array.from({ length: days }, (_, i) => ({
      ...DAILY[i % DAILY.length], date: new Date(Date.parse(from) + i * 86400000).toISOString().slice(0,10)
    }));
    const recent = LEADS.map(l => ({ ...l, created_at: l.createdAt, deal_value: l.dealValue }));
    const statuses = STATUSES.map(label => ({ label, value: recent.filter(l => l.status === label).length }));
    const t = CAMPAIGNS.reduce((a, c) => ({ ...a, spend: a.spend + c.spend, leads: a.leads + c.leads, contacted: a.contacted + c.contacted, qualified: a.qualified + c.qualified, won: a.won + c.won, revenue: a.revenue + c.revenue }), { spend: 0, leads: 0, contacted: 0, qualified: 0, won: 0, revenue: 0 });
    return { range: { from, to }, recent, statuses, hot: recent.filter(l => l.priority === 'high' && l.status === 'New').length, currency: 'INR',
      totals: { ...t, cpl: Math.round(t.spend / t.leads), costPerWon: Math.round(t.spend / t.won), roas: Math.round((t.revenue / t.spend) * 100) / 100, avgResponseMinutes: 11 },
      funnel: [{ stage: 'Leads', count: t.leads }, { stage: 'Contacted', count: t.contacted }, { stage: 'Qualified', count: t.qualified }, { stage: 'Won', count: t.won }],
      campaigns: CAMPAIGNS, sources: CAMPAIGNS.map(c => ({ ...c, key: c.label, platformLabel: null })),
      leaderboard: TEAM.slice(0, 3).map((u, i) => ({ key: u.id, userId: u.id, name: u.name, role: u.role === 'admin' ? 'Manager' : 'Employee', leads: [44, 81, 63][i], qualified: [12, 30, 20][i], won: [2, 6, 4][i], revenue: [1800000, 7600000, 3900000][i], conversionRate: [4.5, 7.4, 6.3][i], onTimeRate: [88, 94, 71][i], avgResponseMinutes: [9, 6, 17][i] })),
      daily, truncated: false };
  }],
  [/\/api\/sequences\/[^/]+\/enrollments$/, () => LEADS.slice(0, 6).map((l, i) => ({ id: `en${i}`, status: ['active', 'active', 'completed', 'stopped', 'active', 'stopped'][i], stop_reason: [null, null, null, 'replied', null, 'won'][i], current_step: i % 4, next_run_at: ahead(i * 90), last_error: i === 4 ? 'Lead has no email address.' : null, leads: { id: l.id, name: l.name, phone: l.phone, email: l.email } }))],
  [/\/api\/sequences$/, () => SEQUENCES],
  [/\/api\/whatsapp\/templates$/, () => TEMPLATES],
  [/\/api\/settings\/whatsapp$/, () => ({ whatsappEnabled: true, connected: true, phoneNumberId: '109876543210', bizAccountId: '208765432109', hasToken: true, verifyToken: 'a1b2c3d4e5f6' })],
  [/\/api\/settings\/meta$/, () => ({ connected: true, tokenExpired: false, pageId: 'pg1', pageName: 'Acme Realty Pune', metaEnabled: true,
    forms: [{ form_id: 'f1', form_name: 'Diwali Offer Form', is_active: true }, { form_id: 'f2', form_name: 'Villa Enquiry', is_active: false }] })],
  [/\/api\/meta\/ad-accounts$/, () => ({ accounts: [{ id: 'act_1', name: 'Acme Realty Ads', currency: 'INR', active: true }], selected: 'act_1', syncedAt: ago(35), error: null })],
  [/\/api\/settings\/capi$/, () => ({ enabled: true, datasetId: '1234567890', hasToken: true, last7Days: { sent: 41, failed: 0, pending: 2 }, lastError: null })],
  [/\/api\/settings\/capture$/, () => ({ captureKey: 'cf_demo_key_123', googleKey: 'gk_demo_key_456', sla: { enabled: true, minutes: 15, escalateMinutes: 30 } })],
  [/\/api\/settings\/privacy$/, () => ({ consentText: 'I agree to be contacted about my enquiry by phone, WhatsApp and email.', visibility: 'own', encryption: { enabled: true, plaintextFields: 0, totalFields: 8 } })],
  [/\/api\/settings\/smtp$/, () => ({ smtpEnabled: true, smtpHost: 'smtp.gmail.com', smtpPort: 587, smtpUser: 'sales@acmerealty.in', smtpFrom: 'sales@acmerealty.in', smtpFromName: 'Acme Realty', hasPassword: true })],
  [/\/api\/settings\/telephony$/, () => ({ enabled: true, sid: 'acmerealty1', apiKey: 'key_123', hasToken: true, subdomain: 'api.in.exotel.com', callerId: '08047100000', recording: true, teamWithoutPhone: ['Sneha Iyer'] })],
  [/\/api\/settings\/portals$/, () => ({ indiamart: { connected: true, syncedUntil: ago(7), error: null }, captureKey: 'cf_demo_key_123' })],
  [/\/api\/settings\/funnel$/, () => ({ statuses: STATUSES, qualified: ['In Progress'], won: ['Closed'], lost: ['Lost'] })],
  [/\/api\/settings\/branding$/, () => ({ companyName: 'Acme Realty', companyWebsite: 'https://acmerealty.in', currency: 'INR', timezone: 'Asia/Kolkata' })],
  [/\/api\/settings\/lead-rules$/, () => ({ leadAutoAssign: true, leadAssignTo: '', leadDuplicatePrevention: true, customStatuses: STATUSES })],
  [/\/api\/subscription\/current$/, () => ({ plan: 'pro', status: 'active', renewsAt: ahead(60 * 24 * 41), maxEmployees: 10, employees: 3, features: ['whatsapp', 'meta', 'ai', 'workflows'], billingCycle: 'annual', message: null })],
  [/\/api\/subscription\/options$/, () => ({ pricing: { currency: 'USD', manager_price: 15, employee_price: 9, min_employees: 1, max_employees: 200, annual_discount_percent: 20,
    volume_discounts: [{ from: 1, percent: 0 }, { from: 6, percent: 10 }, { from: 21, percent: 20 }],
    features: { whatsapp: { label: 'WhatsApp messaging & broadcasts', price: 20 }, meta: { label: 'Meta lead forms', price: 15 }, ai: { label: 'AI assistant & lead scoring', price: 25 }, workflows: { label: 'Sequences & automation', price: 10 } } },
    current: { employees: 10, employeesUsed: 3, features: ['whatsapp', 'meta', 'ai', 'workflows'], cycle: 'annual', expiresAt: ahead(60 * 24 * 41) }, pending: null })],
  [/\/api\/subscription\/quote$/, (body) => {
    const e = Number(body?.employees || 5); const f = body?.features || []; const prices = { whatsapp: 20, meta: 15, ai: 25, workflows: 10 };
    const disc = e >= 21 ? 20 : e >= 6 ? 10 : 0; const emp = Math.round(e * 9 * (1 - disc / 100) * 100) / 100;
    const lines = [{ key: 'manager', label: 'Manager (1)', amount: 15 }, { key: 'employees', label: `Employees (${e})${disc ? ` — ${disc}% volume discount` : ''}`, amount: emp }, ...f.map(k => ({ key: k, label: k, amount: prices[k] }))];
    const monthly = lines.reduce((s, l) => s + l.amount, 0); const annual = body?.cycle === 'annual';
    const perMonth = annual ? Math.round(monthly * 0.8 * 100) / 100 : monthly;
    return { currency: 'USD', cycle: body?.cycle, employees: e, features: f, lines, monthlyBeforeDiscount: monthly, perMonth, total: annual ? perMonth * 12 : perMonth, annualSavings: annual ? Math.round(monthly * 12 * 0.2) : 0 };
  }],
  [/\/api\/campaigns$/, () => CAMPAIGN_LIST],
  [/\/api\/campaigns\/[^/]+\/summary$/, () => ({
    total: 248, unassigned: 37, emailable: 191, whatsappable: 236, withPhone: 240, won: 9, wonValue: 10400000,
    byStatus: { New: 96, Contacted: 71, 'In Progress': 52, Closed: 9, Lost: 20 },
    byAgent: [{ id: 'u-emp1', name: 'Rahul Verma', count: 118 }, { id: 'u-emp2', name: 'Sneha Iyer', count: 93 }],
    sends: CAMPAIGN_SENDS, whatsappApi: false, emailDefaults: { concurrency: 3, perMinute: 120 } })],
  [/\/api\/campaigns\/[^/]+\/sends$/, () => CAMPAIGN_SENDS],
  [/\/api\/campaign-sends\/[^/]+\/queue$/, () => ({
    send: CAMPAIGN_SENDS[0], counts: { total: 236, done: 61, remaining: 175 },
    items: LEADS.slice(0, 12).map(l => {
      const text = `Hi ${l.name.split(' ')[0]} 👋\n\nDiwali offer at Acme Realty: 2BHK in Whitefield from ₹78L, 0% brokerage till 3 Nov.\nReply YES for a site visit slot.`;
      return { leadId: l.id, name: l.name, phone: l.phone.replace(/\s/g, ''), text, assignedTo: l.assigned_to ? 'Rahul Verma' : null, link: `https://wa.me/${l.phone.replace(/\D/g, '')}?text=${encodeURIComponent(text)}` };
    }) })],
  [/\/api\/campaigns\/[^/]+$/, () => CAMPAIGN_LIST[0]],
  [/\/api\/auth\/users$/, () => TEAM],
  [/\/api\/pipelines$/, () => [{ id: 'p1', name: 'Sales', is_default: true }]],
  [/\/api\/stages\//, () => STATUSES.map((n, i) => ({ id: `st${i}`, name: n, stage_order: i }))],
  [/\/api\/messages/, () => [
    { id: 'm1', direction: 'inbound', content: 'Hi, I saw your ad for 3BHK in Baner. Is it still available?', created_at: ago(30) },
    { id: 'm2', direction: 'outbound', content: 'Hi! Yes — we have 3 units left on floors 7–11. Would you like the floor plans?', created_at: ago(28) },
    { id: 'm3', direction: 'inbound', content: 'Yes please, and the price for the 9th floor.', created_at: ago(25) }]],
  [/\/api\/workflows$/, () => []],
  [/\/api\/audit-logs/, () => ({ items: [
    { id: 9, actor: 'Priya Sharma', action: 'team.member_added', summary: 'POST /api/auth/register', metadata: { fields: ['name', 'email', 'phone'] }, ip: '49.36.12.8', created_at: ago(30) },
    { id: 8, actor: 'Priya Sharma', action: 'settings.updated', summary: 'POST /api/settings/smtp', metadata: { fields: ['smtpHost', 'smtpUser'], credentials_changed: true }, ip: '49.36.12.8', created_at: ago(300) },
    { id: 7, actor: 'Rahul Verma', action: 'lead.updated', summary: 'PATCH /api/leads/:id', metadata: { fields: ['status'] }, ip: '103.5.1.9', created_at: ago(500) },
    { id: 6, actor: 'Priya Sharma', action: 'privacy.lead_erased', summary: 'Erasure completed (ref 9f1c2a7b)', metadata: {}, ip: '49.36.12.8', created_at: ago(3000) }], next: null })],
  [/\/api\/push\/key$/, () => ({ enabled: true, publicKey: 'BPreviewKeyOnly' })],
];

export async function previewFetch(url, opts = {}) {
  const [path, query] = String(url).replace(/^https?:\/\/[^/]+/, '').split('?');
  const method = (opts.method || 'GET').toUpperCase();
  const body = (() => { try { return typeof opts.body === 'string' ? JSON.parse(opts.body) : opts.body; } catch { return null; } })();
  await new Promise(r => setTimeout(r, 120)); // feel real network latency in the UI

  let data;
  if (method === 'GET' || /\/(quote|enroll|estimate)$/.test(path)) {
    const hit = ROUTES.find(([re]) => re.test(path));
    data = hit ? hit[1](body, new URLSearchParams(query), path) : [];
    if (/\/enroll$/.test(path)) data = { leads: 42, withPhone: 40, withEmail: 31, whatsapp: { perStep: [{ step: 'welcome_offer', total: 0.48 }], total: 0.48, currency: 'USD' }, message: 'Added 42 leads.' };
    if (/\/estimate$/.test(path)) data = { category: 'marketing', messages: 96, invalidPhones: 2, lines: [], total: 1.15, currency: 'USD' };
  } else {
    data = { message: 'Saved (preview mode — nothing was sent).', ok: true };
    if (/\/campaigns\/[^/]+\/audience$/.test(path)) data = { count: body?.channel === 'email' ? 191 - (body?.filter?.statuses?.length || 0) * 23 : 236 - (body?.filter?.statuses?.length || 0) * 27 };
    if (/\/campaigns\/[^/]+\/sends$/.test(path)) data = { ...CAMPAIGN_SENDS[0], id: 'cs-new' };
    if (/\/campaigns$/.test(path) && method === 'POST') data = { ...CAMPAIGN_LIST[0], id: 'cp1', name: body?.name };
    if (/\/campaigns\/[^/]+$/.test(path) && method === 'PATCH') data = { ...CAMPAIGN_LIST[0], ...body, content: { ...CAMPAIGN_LIST[0].content, ...(body?.content || {}) } };
    if (/\/meta\/ads\/image$/.test(path)) data = { hash: 'a'.repeat(32) };
    if (/\/meta\/ads\/forms$/.test(path)) data = { id: '13', name: body?.name || 'New form' };
    if (path === '/api/campaigns/send-whatsapp') data = { success: true, waMessageId: 'preview-' + Date.now() };
    if (path === '/api/ai/generate-message') data = { variants: [{ body: 'Hi {{name}}, would you like to schedule a visit this week?' }], fallback: true };
  }
  return {
    ok: true, status: 200, data,
    json: async () => data, blob: async () => new Blob([JSON.stringify(data)]), text: async () => JSON.stringify(data),
    headers: { get: () => null },
  };
}

// ?debugOverflow=1 → after render, list the outermost elements that stick out past the viewport.
if (typeof window !== 'undefined' && new URLSearchParams(location.search).has('debugOverflow')) {
  setTimeout(() => {
    const vw = document.documentElement.clientWidth;
    const out = [];
    document.querySelectorAll('body *').forEach((el) => {
      const r = el.getBoundingClientRect();
      if (r.width && r.right > vw + 1 && !(el.parentElement && el.parentElement.getBoundingClientRect().right > vw + 1)) {
        out.push(`${el.tagName.toLowerCase()}.${[...el.classList].join('.')} right=${Math.round(r.right)} w=${Math.round(r.width)}`);
      }
    });
    const box = document.createElement('pre');
    box.style.cssText = 'position:fixed;inset:0 0 auto 0;z-index:99999;background:#fff;color:#000;font:11px monospace;padding:6px;white-space:pre-wrap;max-height:60vh;overflow:auto';
    box.textContent = `vw=${vw} scrollW=${document.documentElement.scrollWidth}\n` + (out.slice(0, 30).join('\n') || 'no overflow');
    document.body.appendChild(box);
  }, 2500);
}

// ?theme=dark|light → force a theme for screenshots.
if (typeof window !== 'undefined') {
  const t = new URLSearchParams(location.search).get('theme');
  if (t === 'dark' || t === 'light') {
    try { localStorage.setItem('lf_theme', t); } catch { /* ignore */ }
    document.documentElement.dataset.theme = t;
  }
}
