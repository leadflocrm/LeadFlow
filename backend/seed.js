/**
 * Seed script — creates the keerthi@gmail.com account and injects
 * 50 sample leads spread across all lead sources, statuses, and priorities.
 *
 * Usage: node seed.js
 * (run from the backend/ directory while the server is running on port 5050)
 */

const API = 'http://localhost:5050';

const HEADERS = { 'Content-Type': 'application/json' };

// ── helpers ────────────────────────────────────────────────────────────────
const post = (url, body, token) =>
  fetch(url, {
    method: 'POST',
    headers: token ? { ...HEADERS, Authorization: `Bearer ${token}` } : HEADERS,
    body: JSON.stringify(body),
  });

const rand = (arr) => arr[Math.floor(Math.random() * arr.length)];
const randInt = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;

// ── sample data pools ──────────────────────────────────────────────────────
const SOURCES = [
  'Meta Ads',
  'Instagram',
  'Google Ads',
  'LinkedIn',
  'WhatsApp',
  'Manual Entry',
  'CSV Import',
  'Referral',
  'Website Form',
  'Cold Call',
];

const STATUSES = ['New', 'Contacted', 'Qualified', 'Proposal', 'Negotiation', 'Won', 'Lost'];

const COMPANIES = [
  'TechNova Pvt Ltd', 'Greenleaf Solutions', 'BrightPath Consulting',
  'Skyline Ventures', 'Nexus Digital', 'Prime Analytics', 'BlueStar Realty',
  'SwiftLogix', 'Pinnacle Health', 'Ember Studios', 'Coastal Traders',
  'Apex Fintech', 'Horizon Media', 'RapidScale', 'Orbit Technologies',
  'ClearView Corp', 'Sunrise Exports', 'RedMark Agency', 'Sterling Group', 'NovaBridge',
];

const FIRST_NAMES = [
  'Arjun', 'Priya', 'Rohan', 'Sneha', 'Vikram', 'Anjali', 'Rahul', 'Kavya',
  'Suresh', 'Deepa', 'Amit', 'Neha', 'Kiran', 'Pooja', 'Ravi', 'Shweta',
  'Manish', 'Divya', 'Sanjay', 'Meera', 'Aditya', 'Lakshmi', 'Naveen', 'Shreya',
  'Varun', 'Nidhi', 'Kartik', 'Swati', 'Tarun', 'Ananya',
];

const LAST_NAMES = [
  'Sharma', 'Reddy', 'Patel', 'Nair', 'Kumar', 'Singh', 'Mehta', 'Joshi',
  'Iyer', 'Verma', 'Gupta', 'Pillai', 'Bose', 'Das', 'Rao',
];

// ── lead generator ─────────────────────────────────────────────────────────
function makeLead(index) {
  const firstName = rand(FIRST_NAMES);
  const lastName  = rand(LAST_NAMES);
  const name      = `${firstName} ${lastName}`;
  const source    = SOURCES[index % SOURCES.length]; // guarantee all sources appear
  const status    = rand(STATUSES);
  const company   = rand(COMPANIES);
  const phone     = `+91 ${randInt(70000, 99999)} ${randInt(10000, 99999)}`;
  const dealValue = randInt(5000, 250000);

  return {
    name,
    email:      `${firstName.toLowerCase()}.${lastName.toLowerCase()}${index}@${company.toLowerCase().replace(/\s+/g, '')}.com`,
    phone,
    source,
    status,
    companyName: company,
    dealValue,
  };
}

// ── main ───────────────────────────────────────────────────────────────────
async function main() {
  console.log('\n🌱  LeadFlow — Seed Script');
  console.log('════════════════════════════════════════\n');

  // 1. Sign up (ignore 400 if already exists, then login)
  console.log('① Creating account for keerthi@gmail.com …');
  const signupRes = await post(`${API}/api/auth/signup`, {
    companyName:  'Keerthi Enterprises',
    adminName:    'Keerthi',
    email:        'keerthi@gmail.com',
    password:     'Keerthi@123',
    businessType: 'Marketing Agency',
    website:      'https://keerthienterprises.com',
    phone:        '+91 98765 43210',
    teamSize:     '5-20',
  });

  const signupBody = await signupRes.json();
  if (signupRes.status === 201) {
    console.log('   ✅  Account created successfully.');
  } else {
    console.log(`   ℹ️   Signup response: ${signupBody.message} — will try logging in.`);
  }

  // 2. Login to get token
  console.log('\n② Logging in …');
  const loginRes  = await post(`${API}/api/auth/login`, {
    email:    'keerthi@gmail.com',
    password: 'Keerthi@123',
  });
  const loginBody = await loginRes.json();

  if (!loginRes.ok || !loginBody.token) {
    console.error('   ❌  Login failed:', loginBody.message || loginBody);
    process.exit(1);
  }
  const token = loginBody.token;
  console.log('   ✅  Logged in. Token acquired.\n');

  // 3. Inject leads
  console.log('③ Injecting 50 sample leads across all sources …\n');

  const results = { ok: 0, fail: 0, duplicate: 0 };
  const sourceTally = {};

  for (let i = 0; i < 50; i++) {
    const lead = makeLead(i);
    const res  = await post(`${API}/api/leads`, lead, token);
    const body = await res.json();

    if (res.status === 201) {
      results.ok++;
      sourceTally[lead.source] = (sourceTally[lead.source] || 0) + 1;
      process.stdout.write(`   ✅  [${String(i + 1).padStart(2, '0')}] ${lead.name.padEnd(28)} | ${lead.source.padEnd(14)} | ${lead.status}\n`);
    } else if (res.status === 409) {
      results.duplicate++;
      process.stdout.write(`   ⚠️   [${String(i + 1).padStart(2, '0')}] Duplicate skipped: ${lead.email}\n`);
    } else {
      results.fail++;
      process.stdout.write(`   ❌  [${String(i + 1).padStart(2, '0')}] Failed: ${body.message || JSON.stringify(body)}\n`);
    }
  }

  // 4. Summary
  console.log('\n════════════════════════════════════════');
  console.log('📊  Seed Summary');
  console.log('════════════════════════════════════════');
  console.log(`   ✅  Created   : ${results.ok}`);
  console.log(`   ⚠️   Duplicates: ${results.duplicate}`);
  console.log(`   ❌  Failed    : ${results.fail}`);
  console.log('\n   Leads by Source:');
  Object.entries(sourceTally)
    .sort((a, b) => b[1] - a[1])
    .forEach(([src, count]) => {
      const bar = '█'.repeat(count);
      console.log(`   ${src.padEnd(16)} ${bar} ${count}`);
    });
  console.log('\n🎉  Done! Log in at http://localhost:5173\n');
  console.log('   Email   : keerthi@gmail.com');
  console.log('   Password: Keerthi@123\n');
}

main().catch(console.error);
