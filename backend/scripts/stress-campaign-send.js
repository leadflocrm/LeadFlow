// Stress test for campaign sending. Runs the REAL send code (services/campaignSend.js,
// services/email.js, nodemailer) against two local fakes, so nothing leaves this machine:
//   • a fake Supabase (PostgREST) holding test leads in memory, with adjustable latency
//   • a fake SMTP server that accepts mail, with adjustable latency and an optional rate limit
//
//   node scripts/stress-campaign-send.js                 # all scenarios
//   node scripts/stress-campaign-send.js --leads 5000    # bigger lists
//   node scripts/stress-campaign-send.js --only scale    # one scenario
//
// No real database, mailbox or WhatsApp number is touched.
import http from 'http';
import net from 'net';
import crypto from 'crypto';

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : fallback;
};
const LEADS = Number(arg('leads', 1000));
const ONLY = arg('only', null);

// ─── Fake PostgREST ─────────────────────────────────────────────────────────
const db = new Map(); // table -> rows
const tbl = (t) => { if (!db.has(t)) db.set(t, []); return db.get(t); };
let dbLatency = 0;
let dbRequests = 0;

const parseVal = (v) => (v === 'null' ? null : v === 'true' ? true : v === 'false' ? false : v);
const test = (row, col, expr) => {
  const negate = expr.startsWith('not.');
  if (negate) expr = expr.slice(4);
  const dot = expr.indexOf('.');
  const op = expr.slice(0, dot), raw = expr.slice(dot + 1);
  const v = row[col];
  let ok;
  if (op === 'eq') ok = String(v) === String(parseVal(raw)) || v === parseVal(raw);
  else if (op === 'neq') ok = v !== parseVal(raw) && String(v) !== raw;
  else if (op === 'is') ok = v === parseVal(raw) || (raw === 'null' && v === undefined);
  else if (op === 'in') ok = raw.replace(/^\(|\)$/g, '').split(',').map(s => s.replace(/^"|"$/g, '')).includes(String(v));
  else if (op === 'ilike') ok = new RegExp(`^${raw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/%/g, '.*')}$`, 'i').test(v || '');
  else throw new Error(`fake db: unsupported operator ${op}`);
  return negate ? !ok : ok;
};

const handleDb = async (req, res) => {
  dbRequests++;
  if (dbLatency) await new Promise(r => setTimeout(r, dbLatency));
  const url = new URL(req.url, 'http://x');
  const m = url.pathname.match(/^\/rest\/v1\/([^/]+)$/);
  if (!m) { res.writeHead(404).end('{}'); return; }
  const table = tbl(m[1]);
  const body = await new Promise(r => { let s = ''; req.on('data', d => { s += d; }); req.on('end', () => r(s ? JSON.parse(s) : null)); });
  const reserved = new Set(['select', 'order', 'offset', 'limit', 'columns', 'on_conflict']);
  const filters = [...url.searchParams].filter(([k]) => !reserved.has(k));
  const match = (row) => filters.every(([col, expr]) => test(row, col, expr));
  const prefer = req.headers.prefer || '';
  const wantsObject = (req.headers.accept || '').includes('vnd.pgrst.object');
  const send = (status, rows, total) => {
    const headers = { 'Content-Type': 'application/json' };
    if (prefer.includes('count=exact')) headers['Content-Range'] = `0-${Math.max(0, (rows?.length || 1) - 1)}/${total ?? rows?.length ?? 0}`;
    if (wantsObject) {
      if (!rows || rows.length !== 1) { res.writeHead(406, headers).end(JSON.stringify({ code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned' })); return; }
      res.writeHead(status, headers).end(JSON.stringify(rows[0])); return;
    }
    res.writeHead(status, headers).end(req.method === 'HEAD' ? undefined : JSON.stringify(rows ?? []));
  };

  if (req.method === 'GET' || req.method === 'HEAD') {
    let rows = table.filter(match);
    const order = url.searchParams.get('order');
    if (order) {
      const keys = order.split(',').map(o => o.split('.'));
      rows = [...rows].sort((a, b) => {
        for (const [k, dir] of keys) {
          if (a[k] === b[k]) continue;
          return (String(a[k]) < String(b[k]) ? -1 : 1) * (dir === 'desc' ? -1 : 1);
        }
        return 0;
      });
    }
    const total = rows.length;
    const off = Number(url.searchParams.get('offset') || 0);
    const lim = url.searchParams.get('limit');
    if (lim) rows = rows.slice(off, off + Number(lim));
    send(200, rows, total);
  } else if (req.method === 'POST') {
    const now = new Date().toISOString();
    const rows = (Array.isArray(body) ? body : [body]).map(r => ({ id: crypto.randomUUID(), created_at: now, ...r }));
    table.push(...rows);
    if (prefer.includes('return=representation')) send(201, rows); else res.writeHead(201).end();
  } else if (req.method === 'PATCH') {
    const rows = table.filter(match);
    rows.forEach(r => Object.assign(r, body));
    if (prefer.includes('return=representation')) send(200, rows); else res.writeHead(204).end();
  } else res.writeHead(405).end();
};

// ─── Fake SMTP ──────────────────────────────────────────────────────────────
const smtp = { latency: 0, perMinuteCap: 0, accepted: [], refused: 0, window: [] };
const startSmtp = () => new Promise(resolve => {
  const server = net.createServer(sock => {
    let data = false, buf = '', rcpt = [];
    const reply = (line) => sock.write(`${line}\r\n`);
    reply('220 fake-smtp ready');
    sock.on('data', async chunk => {
      buf += chunk.toString('latin1');
      let i;
      while ((i = buf.indexOf('\r\n')) >= 0) {
        const line = buf.slice(0, i); buf = buf.slice(i + 2);
        if (data) {
          if (line === '.') {
            data = false;
            if (smtp.latency) await new Promise(r => setTimeout(r, smtp.latency));
            const now = Date.now();
            smtp.window = smtp.window.filter(t => now - t < 60000);
            if (smtp.perMinuteCap && smtp.window.length >= smtp.perMinuteCap) {
              smtp.refused++; reply('421 4.7.0 Too many messages, slow down');
            } else {
              smtp.window.push(now); smtp.accepted.push(...rcpt); reply('250 2.0.0 queued');
            }
            rcpt = [];
          }
          continue;
        }
        const cmd = line.slice(0, 4).toUpperCase();
        if (cmd === 'EHLO' || cmd === 'HELO') reply('250 fake-smtp');
        else if (cmd === 'MAIL') { rcpt = []; reply('250 ok'); }
        else if (cmd === 'RCPT') { rcpt.push(line.match(/<([^>]+)>/)?.[1]); reply('250 ok'); }
        else if (cmd === 'DATA') { data = true; reply('354 go ahead'); }
        else if (cmd === 'RSET') { rcpt = []; reply('250 ok'); }
        else if (cmd === 'NOOP') reply('250 ok');
        else if (cmd === 'QUIT') { reply('221 bye'); sock.end(); }
        else reply('250 ok');
      }
    });
    sock.on('error', () => {});
  });
  server.listen(0, '127.0.0.1', () => resolve(server.address().port));
});

// ─── Setup ──────────────────────────────────────────────────────────────────
const dbServer = http.createServer((req, res) => handleDb(req, res).catch(e => { res.writeHead(500).end(JSON.stringify({ message: e.message })); }));
await new Promise(r => dbServer.listen(0, '127.0.0.1', r));
const smtpPort = await startSmtp();

process.env.SUPABASE_URL = `http://127.0.0.1:${dbServer.address().port}`;
process.env.SUPABASE_SERVICE_ROLE_KEY = 'stress-test';
process.env.SESSION_SECRET ||= 's'.repeat(32);
process.env.TRACKING_SECRET = 't'.repeat(32);

const { startSend, runPool, campaignLeads, reachedLeadIds, waLink } = await import('../services/campaignSend.js');
const { normalizePhone } = await import('../services/whatsapp.js');
const { renderVars } = await import('../services/email.js');

const ACCOUNT = crypto.randomUUID();
const CAMPAIGN = crypto.randomUUID();

const seed = (n) => {
  db.clear();
  tbl('settings').push({ id: crypto.randomUUID(), account_id: ACCOUNT, smtp_enabled: true, smtp_host: '127.0.0.1', smtp_port: smtpPort, smtp_user: null, smtp_password: null, smtp_from: 'offers@example.test', smtp_from_name: 'Acme Realty', company_name: 'Acme Realty' });
  tbl('campaigns').push({ id: CAMPAIGN, account_id: ACCOUNT, name: 'Stress', status: 'Active' });
  const leads = tbl('leads');
  for (let i = 0; i < n; i++) {
    leads.push({
      id: crypto.randomUUID(), account_id: ACCOUNT, crm_campaign_id: CAMPAIGN, name: `Lead ${i}`,
      // ~3% unsubscribed, ~4% without email: these must be skipped, not sent.
      email: i % 25 === 0 ? null : `lead${i}@example.test`, email_opt_out: i % 33 === 0,
      phone: i % 20 === 0 ? '12' : `+9198${String(10000000 + i).padStart(8, '0')}`, whatsapp_opt_out: i % 40 === 0,
      status: ['New', 'Contacted', 'In Progress'][i % 3], assigned_to: null, company_name: 'Co', source: 'Meta Ads',
    });
  }
  smtp.accepted = []; smtp.refused = 0; smtp.window = [];
  dbRequests = 0;
};
const expectedEmails = () => tbl('leads').filter(l => l.email && !l.email_opt_out).length;

const newSend = (options = {}) => {
  const s = { id: crypto.randomUUID(), account_id: ACCOUNT, campaign_id: CAMPAIGN, channel: 'email', status: 'queued', subject: 'Diwali offer for {{first_name}}', content: 'Hi {{first_name}},\n\n2BHK in Whitefield from ₹78L. https://example.test/offer\n\n{{my_company}}', options, total: 0, sent: 0, failed: 0, skipped: 0, created_by: null, started_at: null };
  tbl('campaign_sends').push(s);
  return s;
};
const waitFor = async (send, maxMs = 30 * 60000) => {
  const t0 = Date.now();
  while (['queued', 'running'].includes(send.status)) {
    if (Date.now() - t0 > maxMs) throw new Error('timeout');
    await new Promise(r => setTimeout(r, 200));
  }
};
const dupes = () => {
  const seen = new Set(); let d = 0;
  for (const r of smtp.accepted) { if (seen.has(r)) d++; seen.add(r); }
  return d;
};

const results = [];
const scenario = async (name, desc, fn) => {
  if (ONLY && ONLY !== name) return;
  process.stdout.write(`\n▶ ${name}: ${desc}\n`);
  const t0 = Date.now();
  const mem0 = process.memoryUsage().rss;
  const out = await fn();
  const secs = (Date.now() - t0) / 1000;
  const row = { scenario: name, secs: secs.toFixed(1), ...out, rssMB: Math.round((process.memoryUsage().rss - mem0) / 1048576) };
  results.push(row);
  console.log('  ', JSON.stringify(row));
};

const emailRun = async ({ n = LEADS, concurrency, perMinute = 0, dbMs = 0, smtpMs = 0 }) => {
  seed(n); dbLatency = dbMs; smtp.latency = smtpMs; smtp.perMinuteCap = 0;
  process.env.CAMPAIGN_EMAIL_CONCURRENCY = String(concurrency);
  const send = newSend({ perMinute });
  const t0 = Date.now();
  await startSend(send.id);
  await waitFor(send);
  const secs = (Date.now() - t0) / 1000;
  return {
    status: send.status, sent: send.sent, failed: send.failed, expected: expectedEmails(), duplicates: dupes(),
    perMinute: Math.round(send.sent / (secs / 60)), dbCallsPerEmail: (dbRequests / Math.max(1, send.sent)).toFixed(1),
  };
};

// 1. Raw ceiling of our code with instant DB and mail server.
await scenario('ceiling', `${LEADS} leads, no network delay, 3 parallel`, () => emailRun({ concurrency: 3 }));

// 2. Realistic: Supabase ~40 ms per call from the server, a mail provider ~250 ms per message.
await scenario('realistic', `${LEADS} leads, DB 40ms, SMTP 250ms, 3 parallel (default)`, () => emailRun({ concurrency: 3, dbMs: 40, smtpMs: 250 }));
await scenario('realistic-10', `${LEADS} leads, DB 40ms, SMTP 250ms, 10 parallel`, () => emailRun({ concurrency: 10, dbMs: 40, smtpMs: 250 }));

// 3. Speed limit is respected (120/min default for business mailboxes).
await scenario('rate-limit', '300 leads at the 120/min "Normal" speed', async () => {
  const r = await emailRun({ n: 300, concurrency: 3, perMinute: 120, dbMs: 40, smtpMs: 250 });
  return { ...r, targetPerMinute: 120 };
});

// 4. Provider starts refusing (daily cap / throttling): send must stop by itself, then resume
//    later without emailing anyone twice.
await scenario('provider-cap', `provider refuses after 200 messages/min; send stops, then resumes`, async () => {
  seed(Math.min(LEADS, 600)); dbLatency = 5; smtp.latency = 20; smtp.perMinuteCap = 200;
  process.env.CAMPAIGN_EMAIL_CONCURRENCY = '3';
  const send = newSend({ perMinute: 0 });
  await startSend(send.id); await waitFor(send);
  const first = { status: send.status, sent: send.sent, error: (send.last_error || '').slice(0, 90) };
  // "Tomorrow": the cap resets. Resume.
  smtp.perMinuteCap = 0; smtp.window = [];
  send.status = 'queued';
  await startSend(send.id); await waitFor(send);
  return { firstRun: first, finalStatus: send.status, sent: send.sent, expected: expectedEmails(), duplicates: dupes() };
});

// 5. Stop half-way and resume: nobody gets it twice.
await scenario('cancel-resume', 'stop mid-send, then resume', async () => {
  seed(Math.min(LEADS, 1000)); dbLatency = 5; smtp.latency = 30; smtp.perMinuteCap = 0;
  const send = newSend({ perMinute: 0 });
  await startSend(send.id);
  await new Promise(r => setTimeout(r, 1500));
  send.status = 'cancelled';
  await new Promise(r => setTimeout(r, 4000)); // runner notices within ~3 s
  const atCancel = smtp.accepted.length;
  send.status = 'queued';
  await startSend(send.id); await waitFor(send);
  return { sentBeforeStop: atCancel, finalStatus: send.status, sent: send.sent, expected: expectedEmails(), duplicates: dupes() };
});

// 6. Hand-sent WhatsApp queue: how fast the server can build it for a big campaign.
await scenario('wa-queue', `build the WhatsApp queue for ${LEADS * 5} leads (DB 40ms)`, async () => {
  seed(LEADS * 5); dbLatency = 40;
  const t0 = Date.now();
  const leads = await campaignLeads(ACCOUNT, CAMPAIGN, { columns: 'id, name, phone, company_name, source, assigned_to', channel: 'whatsapp' });
  const done = await reachedLeadIds(crypto.randomUUID());
  const items = leads.map(l => ({ ...l, digits: normalizePhone(l.phone) })).filter(l => l.digits && !done.has(l.id))
    .map(l => waLink(l.digits, renderVars('Hi {{first_name}}, Diwali offer from {{my_company}}', l, 'Acme')));
  return { leads: leads.length, queueable: items.length, buildMs: Date.now() - t0, dbCalls: dbRequests };
});

// 7. The pool itself: 20k no-op deliveries, to show the runner adds no meaningful overhead.
await scenario('pool-overhead', '20,000 instant deliveries through the worker pool', async () => {
  const c = await runPool(Array.from({ length: 20000 }, (_, i) => i), async () => {}, { concurrency: 10 });
  return { sent: c.sent };
});

console.log('\n══ Summary ══');
console.table(results.map(r => ({ scenario: r.scenario, secs: r.secs, status: r.status ?? r.finalStatus ?? '', sent: r.sent ?? '', expected: r.expected ?? '', 'per min': r.perMinute ?? '', dupes: r.duplicates ?? '' })));
dbServer.close();
process.exit(0);
