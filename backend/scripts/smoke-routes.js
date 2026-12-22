// Smoke test against the REAL database in backend/.env, acting as a company's admin.
// Only the login check is faked (Supabase auth.getUser); every query is real.
//
//   node scripts/smoke-routes.js "<company or campaign name>"
//
// Reads the main screens' endpoints, then creates a clearly named test lead, edits it,
// moves it into and out of a campaign, imports two more, and deletes all of them again.
import 'dotenv/config';

process.env.NODE_ENV = 'test'; // load the app without starting the server or workers
const supabase = (await import('../config/supabaseClient.js')).default;
const request = (await import('supertest')).default;

const needle = process.argv[2] || '';
let accountId, campaignId;
if (needle) {
  const { data: camp } = await supabase.from('campaigns').select('id, account_id, name').ilike('name', `%${needle}%`).limit(1);
  if (camp?.[0]) { accountId = camp[0].account_id; campaignId = camp[0].id; }
  if (!accountId) {
    const { data: acc } = await supabase.from('accounts').select('id').ilike('name', `%${needle}%`).limit(1);
    accountId = acc?.[0]?.id;
  }
}
const q = supabase.from('users').select('id, name, account_id').eq('role', 'admin').eq('is_active', true).limit(1);
const { data: admins } = accountId ? await q.eq('account_id', accountId) : await q;
const admin = admins?.[0];
if (!admin) { console.error('No active admin found.'); process.exit(1); }
accountId = admin.account_id;
console.log(`Acting as admin "${admin.name}" of account ${accountId}\n`);

supabase.auth.getUser = async () => ({ data: { user: { id: admin.id, factors: [] } }, error: null });
const { app } = await import('../server.js');
const H = { Authorization: 'Bearer smoke-test' };

let failures = 0;
const check = async (label, method, path, body, expect = (r) => r.status < 400) => {
  const r = await request(app)[method](path).set(H).send(body);
  const ok = expect(r);
  if (!ok) failures++;
  const info = Array.isArray(r.body) ? `${r.body.length} rows` : (r.body?.message || r.body?.error || '').toString().slice(0, 120);
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${String(r.status).padEnd(3)} ${method.toUpperCase().padEnd(6)} ${path}  ${label}${info ? ` — ${info}` : ''}`);
  return r;
};

// ── Reads ──────────────────────────────────────────────────────────────────
const all = await check('all leads', 'get', '/api/leads');
const { count: dbCount } = await supabase.from('leads').select('id', { count: 'exact', head: true }).eq('account_id', accountId);
if (all.body.length !== dbCount) { failures++; console.log(`FAIL  list shows ${all.body.length} leads, database has ${dbCount}`); }
else console.log(`PASS  list matches database (${dbCount} leads)`);
await check('leads not in a campaign', 'get', '/api/leads?noCampaign=1');
await check('campaigns', 'get', '/api/campaigns');
await check('team', 'get', '/api/auth/users');
await check('pipelines', 'get', '/api/pipelines');
await check('sequences', 'get', '/api/sequences');
await check('whatsapp settings', 'get', '/api/settings/whatsapp');
await check('whatsapp templates', 'get', '/api/whatsapp/templates');
await check('notifications', 'get', '/api/notifications');
await check('marketing roi', 'get', '/api/marketing/roi');
if (all.body[0]) await check('one lead', 'get', `/api/leads/${all.body[0]._id}`);

if (!campaignId) {
  const { data: c } = await supabase.from('campaigns').select('id').eq('account_id', accountId).limit(1);
  campaignId = c?.[0]?.id;
}
if (campaignId) {
  const inCamp = await check('campaign leads', 'get', `/api/leads?campaignId=${campaignId}`);
  const sum = await check('campaign summary', 'get', `/api/campaigns/${campaignId}/summary`);
  if (sum.body.total !== inCamp.body.length) { failures++; console.log(`FAIL  summary says ${sum.body.total}, list shows ${inCamp.body.length}`); }
  await check('campaign', 'get', `/api/campaigns/${campaignId}`);
  await check('campaign sends', 'get', `/api/campaigns/${campaignId}/sends`);
  await check('email audience', 'post', `/api/campaigns/${campaignId}/audience`, { channel: 'email' });
  await check('whatsapp audience', 'post', `/api/campaigns/${campaignId}/audience`, { channel: 'whatsapp_manual' });
  await check('contacts export', 'get', `/api/campaigns/${campaignId}/contacts.vcf`);
}

// ── Write cycle (cleaned up at the end) ────────────────────────────────────
console.log('');
const tag = Date.now();
const created = [];
const add = await check('create test lead', 'post', '/api/leads', { name: `ZZ Smoke Test ${tag}`, email: `smoke-${tag}@example.invalid`, source: 'Manual Entry' });
const id = add.body?.id;
if (id) {
  created.push(id);
  await check('read it', 'get', `/api/leads/${id}`);
  await check('edit phone, notes, status', 'patch', `/api/leads/${id}`, { phone: '+919000000001', notes: 'smoke test', status: 'Contacted', dealValue: 1000 },
    (r) => r.status === 200 && r.body.phone === '+919000000001' && r.body.notes === 'smoke test');
  await check('clear phone', 'patch', `/api/leads/${id}`, { phone: '' }, (r) => r.status === 200 && r.body.phone === null);
  await check('reject bad email', 'patch', `/api/leads/${id}`, { email: 'nope' }, (r) => r.status === 400);
  if (campaignId) {
    await check('add to campaign', 'post', `/api/campaigns/${campaignId}/leads`, { leadIds: [id] }, (r) => r.body.added === 1);
    const inCamp = await check('shows in campaign list', 'get', `/api/leads?campaignId=${campaignId}`, null, (r) => r.body.some(l => l._id === id));
    void inCamp;
    await check('remove from campaign', 'post', `/api/campaigns/${campaignId}/leads/remove`, { leadIds: [id] }, (r) => r.body.removed === 1);
    await check('move via edit', 'patch', `/api/leads/${id}`, { crmCampaignId: campaignId }, (r) => r.body.crm_campaign_id === campaignId);
  }
}
const imp = await check('import 2 leads into campaign', 'post', '/api/leads/bulk', {
  campaignId, leads: [1, 2].map(i => ({ name: `ZZ Smoke Import ${tag}-${i}`, email: `smoke-${tag}-${i}@example.invalid` })),
}, (r) => r.status === 201 && r.body.count === 2);
const { data: imported } = await supabase.from('leads').select('id, crm_campaign_id').eq('account_id', accountId).ilike('name', `ZZ Smoke Import ${tag}-%`);
created.push(...(imported || []).map(l => l.id));
if (campaignId && imported?.length && !imported.every(l => l.crm_campaign_id === campaignId)) { failures++; console.log('FAIL  imported leads did not join the campaign'); }
void imp;

// Cleanup: one through the single delete, the rest through bulk delete.
if (id) await check('delete test lead', 'delete', `/api/leads/${id}`);
const rest = created.filter(x => x !== id);
if (rest.length) await check('bulk delete imports', 'post', '/api/leads/bulk-delete', { leadIds: rest }, (r) => r.body.deleted === rest.length);
const { count: left } = await supabase.from('leads').select('id', { count: 'exact', head: true }).eq('account_id', accountId).ilike('name', `ZZ Smoke % ${tag}%`);
console.log(left ? `FAIL  ${left} test leads left behind` : 'PASS  all test leads removed');
if (left) failures++;

console.log(`\n${failures ? `${failures} FAILED` : 'ALL PASSED'}`);
process.exit(failures ? 1 : 0);
