import { jest } from '@jest/globals';
import request from 'supertest';
import crypto from 'crypto';

// Env must exist before server.js is imported (it exits when required vars are missing).
process.env.SUPABASE_URL = 'http://127.0.0.1:9'; // unreachable on purpose: these tests must not need a DB
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test';
process.env.SESSION_SECRET = 's'.repeat(32);
process.env.META_WEBHOOK_VERIFY_TOKEN = 'verify123';
process.env.META_APP_SECRET = 'appsecret';
process.env.PLATFORM_ADMIN_KEY = 'p'.repeat(32);

const { app } = await import('../server.js');
const { licenseProblem } = await import('../middleware/auth.js');
const { generateLicenseKey } = await import('../routes/platform.js');
const { normalizePhone } = await import('../services/whatsapp.js');
const { buildQuote, DEFAULT_PRICING } = await import('../services/pricing.js');
const { lockedFeature } = await import('../middleware/auth.js');

jest.setTimeout(20000);

describe('license rules', () => {
  const ok = { status: 'active', expires_at: null };
  it('allows active, unexpired licenses', () => {
    expect(licenseProblem({ status: 'active' }, ok)).toBeNull();
  });
  it('blocks expired licenses', () => {
    const r = licenseProblem({ status: 'active' }, { status: 'active', expires_at: '2020-01-01' });
    expect(r.code).toBe('LICENSE_EXPIRED');
  });
  it('blocks suspended and revoked licenses', () => {
    expect(licenseProblem({ status: 'active' }, { status: 'suspended' }).code).toBe('LICENSE_SUSPENDED');
    expect(licenseProblem({ status: 'active' }, { status: 'revoked' }).code).toBe('LICENSE_SUSPENDED');
  });
  it('blocks inactive accounts and missing licenses', () => {
    expect(licenseProblem({ status: 'inactive' }, ok).code).toBe('ACCOUNT_INACTIVE');
    expect(licenseProblem({ status: 'active' }, null).code).toBe('LICENSE_MISSING');
  });
  it('generates well-formed unique keys', () => {
    const a = generateLicenseKey();
    expect(a).toMatch(/^LF-[A-Z2-9]{4}(-[A-Z2-9]{4}){3}$/);
    expect(generateLicenseKey()).not.toBe(a);
  });
});

describe('phone normalisation', () => {
  it('accepts international formats', () => {
    expect(normalizePhone('+91 98765-43210')).toBe('919876543210');
    expect(normalizePhone('00447911123456')).toBe('447911123456');
  });
  it('rejects junk and too-short numbers', () => {
    expect(normalizePhone('')).toBeNull();
    expect(normalizePhone('12345')).toBeNull();
    expect(normalizePhone('abc')).toBeNull();
  });
});

describe('API access control', () => {
  it('health is public', async () => {
    expect((await request(app).get('/health')).status).toBe(200);
  });
  it('tenant routes require a token', async () => {
    for (const path of ['/api/leads', '/api/auth/users', '/api/settings/whatsapp', '/api/meta/pages', '/api/subscription/current',
      '/api/campaigns', '/api/campaigns/x/summary', '/api/campaigns/x/sends', '/api/campaign-sends/x/queue', '/api/campaigns/x/contacts.vcf']) {
      expect((await request(app).get(path)).status).toBe(401);
    }
  });
  it('team management and lead import require a login', async () => {
    expect((await request(app).post('/api/auth/register').send({ name: 'E', email: 'e@x.co', password: 'Passw0rdX' })).status).toBe(401);
    expect((await request(app).patch('/api/auth/users/x').send({ isActive: false })).status).toBe(401);
    expect((await request(app).delete('/api/auth/users/x')).status).toBe(401);
    expect((await request(app).post('/api/leads/bulk').send({ leads: [] })).status).toBe(401);
    expect((await request(app).post('/api/whatsapp/disconnect')).status).toBe(401);
    expect((await request(app).post('/api/auth/login').send({ email: 'e@x.co', password: 'nope' })).status).toBeGreaterThanOrEqual(400);
  });
  it('platform API rejects missing and wrong keys', async () => {
    expect((await request(app).get('/api/platform/licenses')).status).toBe(401);
    expect((await request(app).get('/api/platform/licenses').set('x-platform-key', 'q'.repeat(32))).status).toBe(401);
  });
  it('signup requires a license key', async () => {
    const r = await request(app).post('/api/auth/signup')
      .send({ companyName: 'Acme', adminName: 'Boss', email: 'boss@acme.co', password: 'Passw0rdX' });
    expect(r.status).toBe(400);
    expect(r.body.message).toMatch(/license/i);
  });
});

describe('webhook security', () => {
  const post = (path, body, secret) => {
    const raw = JSON.stringify(body);
    const req = request(app).post(path).set('content-type', 'application/json');
    if (secret) req.set('x-hub-signature-256', 'sha256=' + crypto.createHmac('sha256', secret).update(raw).digest('hex'));
    return req.send(raw);
  };

  it('meta verification only accepts the platform token', async () => {
    expect((await request(app).get('/webhook/meta?hub.mode=subscribe&hub.verify_token=verify123&hub.challenge=42')).text).toBe('42');
    expect((await request(app).get('/webhook/meta?hub.mode=subscribe&hub.verify_token=bad&hub.challenge=42')).status).toBe(403);
  });
  it('meta events without a valid signature are rejected', async () => {
    const body = { object: 'page', entry: [] };
    expect((await post('/webhook/meta', body)).status).toBe(401);
    expect((await post('/webhook/meta', body, 'wrong')).status).toBe(401);
  });
  it('meta events with a valid signature are accepted', async () => {
    expect((await post('/webhook/meta', { object: 'page', entry: [] }, 'appsecret')).status).toBe(200);
  });
  it('whatsapp ignores non-WhatsApp payloads', async () => {
    expect((await post('/webhook/whatsapp', { object: 'page' })).status).toBe(404);
  });
});

describe('custom pricing', () => {
  it('prices manager + employees + add-ons', () => {
    const q = buildQuote({ employees: 5, features: ['whatsapp'] }, DEFAULT_PRICING);
    // 15 manager + 5*9 employees (no discount under 6) + 20 whatsapp
    expect(q.perMonth).toBe(80);
    expect(q.total).toBe(80);
  });
  it('applies volume discounts by team size', () => {
    expect(buildQuote({ employees: 10, features: [] }, DEFAULT_PRICING).perMonth).toBe(15 + 81);  // 10% off 90
    expect(buildQuote({ employees: 30, features: [] }, DEFAULT_PRICING).perMonth).toBe(15 + 216); // 20% off 270
  });
  it('applies the annual discount and bills the full year', () => {
    const q = buildQuote({ employees: 5, features: ['whatsapp'], cycle: 'annual' }, DEFAULT_PRICING);
    expect(q.perMonth).toBe(64);
    expect(q.total).toBe(768);
    expect(q.annualSavings).toBe(192);
  });
  it('rejects bad input', () => {
    expect(() => buildQuote({ employees: 0, features: [] }, DEFAULT_PRICING)).toThrow();
    expect(() => buildQuote({ employees: 5, features: ['nope'] }, DEFAULT_PRICING)).toThrow(/Unknown feature/);
    expect(() => buildQuote({ employees: 5, features: [], cycle: 'weekly' }, DEFAULT_PRICING)).toThrow();
    expect(() => buildQuote({ employees: 1.5, features: [] }, DEFAULT_PRICING)).toThrow();
  });
});

describe('feature gating', () => {
  const basic = { features: [] };
  const full = { features: ['whatsapp', 'meta', 'ai', 'workflows'] };
  it('locks paid routes when the add-on is missing', () => {
    expect(lockedFeature('/api/ai/score-lead', 'POST', basic)).toBe('ai');
    expect(lockedFeature('/api/workflows', 'GET', basic)).toBe('workflows');
    expect(lockedFeature('/api/campaigns/send-whatsapp', 'POST', basic)).toBe('whatsapp');
    expect(lockedFeature('/api/meta/pages', 'GET', basic)).toBe('meta');
  });
  it('keeps read-only status endpoints open', () => {
    expect(lockedFeature('/api/settings/whatsapp', 'GET', basic)).toBeNull();
    expect(lockedFeature('/api/settings/whatsapp', 'POST', basic)).toBe('whatsapp');
  });
  it('allows everything when included, and unrelated routes always', () => {
    expect(lockedFeature('/api/ai/score-lead', 'POST', full)).toBeNull();
    expect(lockedFeature('/api/leads', 'GET', basic)).toBeNull();
  });
});

describe('public lead capture', () => {
  it('accepts cross-origin preflight from any website', async () => {
    const r = await request(app).options('/api/capture/cf_abc')
      .set('Origin', 'https://client-site.example').set('Access-Control-Request-Method', 'POST');
    expect(r.status).toBeLessThan(300);
    expect(r.headers['access-control-allow-origin']).toBe('https://client-site.example');
  });
  it('silently swallows bot submissions (honeypot)', async () => {
    const r = await request(app).post('/api/capture/cf_abc').send({ name: 'bot', _hp: 'filled' });
    expect(r.status).toBe(201);
  });
  it('google webhook requires a key', async () => {
    expect((await request(app).post('/webhook/google-leads').send({})).status).toBe(400);
  });
  it('new engagement routes require login', async () => {
    for (const path of ['/api/today', '/api/tasks', '/api/notifications', '/api/settings/capture']) {
      expect((await request(app).get(path)).status).toBe(401);
    }
  });
});

describe('attribution & conversions API', () => {
  let attr, meta;
  beforeAll(async () => {
    attr = await import('../services/attribution.js');
    meta = await import('../services/metaAds.js');
  });
  it('derives the ad platform from click ids and UTM tags', () => {
    expect(attr.derivePlatform({ utm: { gclid: 'x' } })).toBe('google');
    expect(attr.derivePlatform({ utm: { fbclid: 'x' } })).toBe('meta');
    expect(attr.derivePlatform({ utm: { utm_source: 'Instagram' } })).toBe('meta');
    expect(attr.derivePlatform({ utm: { utm_source: 'newsletter' } })).toBe('other');
    expect(attr.derivePlatform({})).toBeNull();
  });
  it('groups leads by campaign id, then name, then source', () => {
    expect(attr.campaignKeyOf({ ad_platform: 'meta', ad_campaign_id: '123' })).toBe('meta:123');
    expect(attr.campaignKeyOf({ ad_platform: 'google', ad_campaign_name: ' Diwali Sale ' })).toBe('google:name:diwali sale');
    expect(attr.campaignKeyOf({ source: 'Walk-in' })).toBe('source:walk-in');
  });
  it('keeps 17-digit Meta lead ids exact in the CAPI payload', () => {
    const body = meta.buildCapiBody([{ eventName: 'Qualified', eventTime: '2026-10-01T00:00:00Z', metaLeadId: '12345678901234567', email: ' A@B.com ' }], 'INR');
    expect(body).toContain('"lead_id":12345678901234567');
    expect(body).not.toContain('12345678901234568'); // what Number() would have produced
    const parsed = JSON.parse(body.replace(/"lead_id":(\d+)/, '"lead_id":"$1"'));
    expect(parsed[0].user_data.em[0]).toBe(crypto.createHash('sha256').update('a@b.com').digest('hex'));
    expect(parsed[0].action_source).toBe('system_generated');
  });
  it('marketing routes require login', async () => {
    expect((await request(app).get('/api/marketing/roi')).status).toBe(401);
  });
});

describe('nurture engine', () => {
  let seq, email, cost;
  beforeAll(async () => {
    seq = await import('../services/sequences.js');
    email = await import('../services/email.js');
    cost = await import('../services/waCost.js');
  });

  it('validates steps', () => {
    expect(seq.validateSteps([])).toMatch(/at least one/);
    expect(seq.validateSteps([{ channel: 'sms', delayMinutes: 0 }])).toMatch(/Step 1/);
    expect(seq.validateSteps([{ channel: 'email', delayMinutes: 0, subject: 'Hi' }])).toMatch(/subject and a message/);
    expect(seq.validateSteps([{ channel: 'whatsapp', delayMinutes: 60, templateName: 'welcome' }, { channel: 'task', delayMinutes: 1440, title: 'Call' }])).toBeNull();
  });

  it('respects quiet hours across midnight and timezones', () => {
    const s = { quiet_start: 21, quiet_end: 9, skip_weekends: false };
    // 22:30 in Kolkata (17:00 UTC) is quiet; 10:00 Kolkata (04:30 UTC) is not.
    expect(seq.isQuiet(new Date('2026-10-21T17:00:00Z'), s, 'Asia/Kolkata')).toBe(true);
    expect(seq.isQuiet(new Date('2026-10-21T04:30:00Z'), s, 'Asia/Kolkata')).toBe(false);
    const next = seq.nextSendable(new Date('2026-10-21T17:00:00Z'), s, 'Asia/Kolkata');
    expect(seq.isQuiet(next, s, 'Asia/Kolkata')).toBe(false);
    expect(next.toISOString()).toBe('2026-10-22T03:30:00.000Z'); // 09:00 IST next morning
  });

  it('skips weekends when asked', () => {
    const s = { quiet_start: 0, quiet_end: 0, skip_weekends: true };
    expect(seq.isQuiet(new Date('2026-10-24T10:00:00Z'), s, 'UTC')).toBe(true);  // Saturday
    expect(seq.nextSendable(new Date('2026-10-24T10:00:00Z'), s, 'UTC').getUTCDay()).toBe(1); // Monday
  });

  it('signs tracking tokens and rejects tampering', () => {
    const t = email.signToken({ l: 'lead1', a: 'acc1', u: 'https://example.com' });
    expect(email.verifyToken(t)).toEqual({ l: 'lead1', a: 'acc1', u: 'https://example.com' });
    const forged = Buffer.from(JSON.stringify({ l: 'lead1', a: 'acc1', u: 'https://evil.example' })).toString('base64url') + '.' + t.split('.')[1];
    expect(email.verifyToken(forged)).toBeNull();
  });

  it('builds safe HTML with tracked links and unsubscribe', () => {
    const { html } = email.buildHtml({ text: 'Hi <b>there</b>\nSee https://example.com/a?x=1&y=2', convId: 'c', leadId: 'l', accountId: 'a', company: 'Acme' });
    expect(html).toContain('&lt;b&gt;');
    expect(html).toContain('/t/c/');
    expect(html).toContain('/u/');
    expect(html).toContain('/t/o/');
  });

  it('estimates WhatsApp cost by country and category', () => {
    const r = cost.estimateWhatsAppCost(['+919876543210', '+919876543211', '+14155550100', 'abc'], 'marketing');
    expect(r.messages).toBe(3);
    expect(r.invalidPhones).toBe(1);
    expect(r.total).toBe(0.05); // 0.049 rounded to cents
  });

  it('tracking endpoints reject bad tokens', async () => {
    expect((await request(app).get('/t/c/garbage')).status).toBe(400);
    expect((await request(app).get('/u/garbage')).status).toBe(400);
    const pix = await request(app).get('/t/o/garbage.gif');
    expect(pix.status).toBe(200);
    expect(pix.headers['content-type']).toMatch(/gif/);
  });

  it('click redirect follows a valid signed link', async () => {
    const t = email.signToken({ c: 'c1', l: 'l1', a: 'a1', u: 'https://example.com/x' });
    const r = await request(app).get(`/t/c/${t}`);
    expect(r.status).toBe(302);
    expect(r.headers.location).toBe('https://example.com/x');
  });
});

describe('compliance', () => {
  let secrets, privacy;
  beforeAll(async () => {
    process.env.ENCRYPTION_KEY = crypto.randomBytes(32).toString('hex');
    secrets = await import('../services/secrets.js');
    privacy = await import('../services/privacy.js');
  });

  it('encrypts credentials with AES-GCM and decrypts them back', () => {
    const c = secrets.enc('EAAG-super-secret');
    expect(c).toMatch(/^enc:v1:/);
    expect(c).not.toContain('super-secret');
    expect(secrets.dec(c)).toBe('EAAG-super-secret');
    expect(secrets.enc('EAAG-super-secret')).not.toBe(c); // random IV
  });
  it('reads legacy plaintext and never double-encrypts', () => {
    expect(secrets.dec('plain-old-value')).toBe('plain-old-value');
    const c = secrets.enc('x1');
    expect(secrets.enc(c)).toBe(c);
    expect(secrets.enc(null)).toBeNull();
  });
  it('detects tampering', () => {
    const c = secrets.enc('value');
    const parts = c.split(':');
    parts[4] = Buffer.from('tampered').toString('base64');
    expect(() => secrets.dec(parts.join(':'))).toThrow();
  });
  it('decryptSettings / encryptPatch only touch secret fields', () => {
    const p = secrets.encryptPatch({ smtp_password: 'pw', smtp_host: 'smtp.x.com' });
    expect(p.smtp_host).toBe('smtp.x.com');
    expect(secrets.isEncrypted(p.smtp_password)).toBe(true);
    expect(secrets.decryptSettings(p).smtp_password).toBe('pw');
  });
  it('hashes identifiers consistently for suppression', () => {
    expect(privacy.emailHash(' Asha@Example.com ')).toBe(privacy.emailHash('asha@example.com'));
    expect(privacy.phoneHash('+91 98765 43210')).toBe(privacy.phoneHash('09876543210'));
    expect(privacy.phoneHash('123')).toBeNull();
  });
  it('privacy and audit routes require login', async () => {
    for (const [m, p] of [['get', '/api/audit-logs'], ['get', '/api/settings/privacy'], ['get', '/api/leads/x/export'], ['post', '/api/leads/x/erase']]) {
      expect((await request(app)[m](p)).status).toBe(401);
    }
  });
});

describe('field sales', () => {
  let portals, tel;
  beforeAll(async () => {
    portals = await import('../services/portals.js');
    tel = await import('../services/telephony.js');
  });
  it('maps IndiaMART enquiries', () => {
    const l = portals.mapIndiaMart({ SENDER_NAME: 'Ravi', SENDER_MOBILE: '+91-9876543210', SENDER_EMAIL: 'r@x.in', SUBJECT: 'Need pumps',
      QUERY_MESSAGE: '50 units', SENDER_CITY: 'Pune', UNIQUE_QUERY_ID: 'Q1', QUERY_TIME: '2026-10-20 10:15:00' });
    expect(l).toMatchObject({ name: 'Ravi', phone: '+91-9876543210', email: 'r@x.in', source: 'IndiaMART' });
    expect(l.message).toContain('Need pumps');
    expect(l.createdAt).toBe('2026-10-20T04:45:00.000Z');
  });
  it('maps varied portal payloads by field aliases', () => {
    const jd = portals.mapPortalPayload({ leadname: 'Asha', Mobile: '9876543210', category: 'Interior designers', city: 'Mumbai', leadid: 'JD9' }, 'justdial');
    expect(jd).toMatchObject({ name: 'Asha', phone: '9876543210', source: 'JustDial' });
    expect(jd.message).toContain('Interior designers');
    expect(jd.utm.portal_lead_id).toBe('JD9');
    const acres = portals.mapPortalPayload({ 'Customer Name': 'Vik', 'Phone Number': '+91 99999 11111', Project: 'Green Towers' }, '99acres');
    expect(acres).toMatchObject({ name: 'Vik', phone: '+91 99999 11111', source: '99acres' });
  });
  it('maps Exotel call statuses', () => {
    expect(tel.mapExotelStatus('no-answer')).toBe('no_answer');
    expect(tel.mapExotelStatus('completed')).toBe('completed');
    expect(tel.mapExotelStatus('busy')).toBe('busy');
  });
  it('field-sales endpoints are protected; portal webhook rejects unknown keys', async () => {
    expect((await request(app).post('/api/leads/x/call')).status).toBe(401);
    expect((await request(app).get('/api/settings/telephony')).status).toBe(401);
    expect((await request(app).post('/webhook/exotel/garbage')).status).toBe(400);
  });
});

describe('workflow → sequence migration', () => {
  let conv, seq;
  beforeAll(async () => {
    conv = await import('../services/workflowMigration.js');
    seq = await import('../services/sequences.js');
  });
  it('converts steps, folds waits into the next step and pauses the result', () => {
    const { sequence, skipped } = conv.convertWorkflow({ name: 'New Lead Welcome', trigger: 'lead_created', steps: [
      { type: 'send_whatsapp', message: 'Hi {{name}}' }, { type: 'wait', delay: 1440 }, { type: 'assign_agent' },
      { type: 'move_status', stage: 'Contacted' }, { type: 'add_tag', tag: 'vip' }] });
    expect(sequence.is_active).toBe(false);
    expect(sequence.trigger).toBe('lead_created');
    expect(sequence.steps.map(s => s.channel)).toEqual(['whatsapp', 'notify', 'status']);
    expect(sequence.steps[1].delayMinutes).toBe(1440);
    expect(skipped[0]).toMatch(/tag/);
    expect(seq.validateSteps(sequence.steps)).toBeNull();
  });
  it('non-supported triggers become manual sequences with a note', () => {
    const { sequence } = conv.convertWorkflow({ name: 'Hot Lead', trigger: 'lead_replied', steps: [{ type: 'notify_admin', notifyMsg: 'Replied!' }] });
    expect(sequence.trigger).toBe('manual');
    expect(sequence.name).toMatch(/when a lead replies/);
  });
  it('validates the new status and alert steps', () => {
    expect(seq.validateSteps([{ channel: 'status', delayMinutes: 0 }])).toMatch(/status/);
    expect(seq.validateSteps([{ channel: 'notify', delayMinutes: 0, title: 'x', notifyWho: 'everyone' }])).toMatch(/who/);
    expect(seq.validateSteps([{ channel: 'notify', delayMinutes: 0, title: 'Call now', notifyWho: 'owner' }])).toBeNull();
  });
  it('legacy workflow writes are refused once retired', async () => {
    expect((await request(app).post('/api/workflows').send({})).status).toBe(401); // auth still first
  });
});

describe('two-factor enforcement', () => {
  it('reads the assurance level from a token', async () => {
    const { tokenAal } = await import('../middleware/auth.js');
    const tok = (claims) => ['x', Buffer.from(JSON.stringify(claims)).toString('base64url'), 'sig'].join('.');
    expect(tokenAal(tok({ aal: 'aal2' }))).toBe('aal2');
    expect(tokenAal(tok({ aal: 'aal1' }))).toBe('aal1');
    expect(tokenAal(tok({}))).toBe('aal1');
    expect(tokenAal('garbage')).toBe('aal1');
  });
});

describe('health checks', () => {
  it('liveness answers without the database', async () => {
    const r = await request(app).get('/health');
    expect(r.status).toBe(200);
    expect(r.body.status).toBe('ok');
  });

  it('readiness reports 503 when the database is unreachable', async () => {
    const r = await request(app).get('/health/ready');
    expect(r.status).toBe(503);
    expect(r.body.db).toBe('unreachable');
  });
});
