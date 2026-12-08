/**
 * Direct Supabase seed — bypasses the Express API and auth rate limits.
 * Creates the keerthi@gmail.com admin account + 50 leads across all sources.
 *
 * Usage: node seed-direct.js
 */

import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';
dotenv.config();

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY,
  { auth: { autoRefreshToken: false, persistSession: false } }
);

// ── helpers ────────────────────────────────────────────────────────────────
const rand  = (arr) => arr[Math.floor(Math.random() * arr.length)];
const randInt = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;

// ── pools ──────────────────────────────────────────────────────────────────
const SOURCES = [
  'Meta Ads', 'Instagram', 'Google Ads', 'LinkedIn',
  'WhatsApp', 'Manual Entry', 'CSV Import', 'Referral',
  'Website Form', 'Cold Call',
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

// ── lead score calculator (mirrors server.js logic) ────────────────────────
function calculateLeadScore(lead) {
  let score = 50;
  if ((lead.source || '').toLowerCase().includes('meta')) score += 30;
  else if (['google ads', 'linkedin'].includes((lead.source || '').toLowerCase())) score += 20;
  else if (['referral', 'website form'].includes((lead.source || '').toLowerCase())) score += 15;

  const dv = lead.deal_value || 0;
  if (dv > 100000) score += 20;
  else if (dv > 50000) score += 10;
  else if (dv > 10000) score += 5;

  if (lead.company_name) score += 5;
  if (lead.phone)        score += 5;

  score = Math.min(100, Math.max(0, score));

  let priority = 'low';
  if (score >= 75) priority = 'high';
  else if (score >= 50) priority = 'medium';

  const now = new Date();
  const daysUntilFollowUp = priority === 'high' ? 1 : priority === 'medium' ? 3 : 7;
  const next_follow_up_at = new Date(now.getTime() + daysUntilFollowUp * 86400000).toISOString();

  return { score, priority, next_follow_up_at, follow_up_status: 'upcoming' };
}

// ── make lead ──────────────────────────────────────────────────────────────
function makeLead(index, accountId) {
  const firstName = rand(FIRST_NAMES);
  const lastName  = rand(LAST_NAMES);
  const name      = `${firstName} ${lastName}`;
  const source    = SOURCES[index % SOURCES.length];
  const status    = rand(STATUSES);
  const company   = rand(COMPANIES);
  const phone     = `+91 ${randInt(70000, 99999)} ${randInt(10000, 99999)}`;
  const deal_value = randInt(5000, 250000);

  const payload = {
    account_id:   accountId,
    name,
    email:        `${firstName.toLowerCase()}.${lastName.toLowerCase()}${index}@${company.toLowerCase().replace(/[^a-z0-9]/g, '')}.com`,
    phone,
    source,
    status,
    company_name: company,
    deal_value,
  };

  const scoring = calculateLeadScore(payload);
  return { ...payload, ...scoring };
}

// ── main ───────────────────────────────────────────────────────────────────
async function main() {
  console.log('\n🌱  LeadFlow — Direct Supabase Seed');
  console.log('════════════════════════════════════════\n');

  // ── 1. Create or find the auth user ───────────────────────────────────────
  console.log('① Setting up auth user keerthi@gmail.com …');

  let authUserId;

  // Check if user exists in auth
  const { data: existingList } = await supabase.auth.admin.listUsers({ perPage: 1000 });
  const existingAuth = existingList?.users?.find(u => u.email === 'keerthi@gmail.com');

  if (existingAuth) {
    authUserId = existingAuth.id;
    // Update password to make sure it matches
    await supabase.auth.admin.updateUserById(authUserId, { password: 'Keerthi@123' });
    console.log(`   ✅  Auth user found (id: ${authUserId}). Password reset to Keerthi@123.`);
  } else {
    const { data: newAuth, error: authErr } = await supabase.auth.admin.createUser({
      email: 'keerthi@gmail.com',
      password: 'Keerthi@123',
      email_confirm: true,
    });
    if (authErr) { console.error('   ❌  Auth create failed:', authErr.message); process.exit(1); }
    authUserId = newAuth.user.id;
    console.log(`   ✅  Auth user created (id: ${authUserId}).`);
  }

  // ── 2. Find or create account ─────────────────────────────────────────────
  console.log('\n② Setting up account …');

  let accountId;

  // Check if a users record already maps this auth user
  const { data: existingUser } = await supabase.from('users')
    .select('id, account_id, email').eq('id', authUserId).maybeSingle();

  if (existingUser?.account_id) {
    accountId = existingUser.account_id;
    console.log(`   ✅  Existing account found (id: ${accountId}).`);
  } else {
    // Create account
    const { data: acc, error: accErr } = await supabase.from('accounts')
      .insert([{
        name: 'Keerthi Enterprises',
        business_type: 'Marketing Agency',
        website: 'https://keerthienterprises.com',
        phone: '+91 98765 43210',
        team_size: '5-20',
      }])
      .select().single();

    if (accErr) { console.error('   ❌  Account create failed:', accErr.message); process.exit(1); }
    accountId = acc.id;

    // Create user record
    const { error: userErr } = await supabase.from('users').insert([{
      id:         authUserId,
      account_id: accountId,
      name:       'Keerthi',
      email:      'keerthi@gmail.com',
      role:       'admin',
    }]);
    if (userErr) { console.error('   ❌  User record create failed:', userErr.message); process.exit(1); }

    // Create settings record
    await supabase.from('settings').insert([{ account_id: accountId }]);
    console.log(`   ✅  New account created (id: ${accountId}).`);
  }

  // ── 3. Inject leads ───────────────────────────────────────────────────────
  console.log('\n③ Injecting 50 sample leads …\n');

  const results     = { ok: 0, skip: 0, fail: 0 };
  const sourceTally = {};

  // Fetch existing emails to avoid duplicates
  const { data: existingLeads } = await supabase.from('leads')
    .select('email').eq('account_id', accountId);
  const existingEmails = new Set((existingLeads || []).map(l => l.email));

  for (let i = 0; i < 50; i++) {
    const lead = makeLead(i, accountId);

    if (existingEmails.has(lead.email)) {
      console.log(`   ⚠️   [${String(i + 1).padStart(2, '0')}] Duplicate skipped: ${lead.email}`);
      results.skip++;
      continue;
    }

    const { error } = await supabase.from('leads').insert([lead]);

    if (error) {
      console.log(`   ❌  [${String(i + 1).padStart(2, '0')}] Failed: ${error.message}`);
      results.fail++;
    } else {
      sourceTally[lead.source] = (sourceTally[lead.source] || 0) + 1;
      console.log(`   ✅  [${String(i + 1).padStart(2, '0')}] ${lead.name.padEnd(26)} | ${lead.source.padEnd(14)} | ${lead.status.padEnd(14)} | ₹${lead.deal_value.toLocaleString()}`);
      results.ok++;
    }
  }

  // ── 4. Summary ────────────────────────────────────────────────────────────
  console.log('\n════════════════════════════════════════');
  console.log('📊  Results');
  console.log('════════════════════════════════════════');
  console.log(`   ✅  Created   : ${results.ok}`);
  console.log(`   ⚠️   Skipped   : ${results.skip} (already existed)`);
  console.log(`   ❌  Failed    : ${results.fail}`);

  console.log('\n   Leads by Source:');
  Object.entries(sourceTally)
    .sort((a, b) => b[1] - a[1])
    .forEach(([src, count]) => {
      const bar = '█'.repeat(count);
      console.log(`   ${src.padEnd(16)} ${bar} ${count}`);
    });

  console.log('\n   Leads by Status:');
  const byStatus = {};
  for (const [, count] of Object.entries(sourceTally)) { void count; }
  // quick status re-query
  const { data: allLeads } = await supabase.from('leads').select('status').eq('account_id', accountId);
  (allLeads || []).forEach(l => { byStatus[l.status] = (byStatus[l.status] || 0) + 1; });
  Object.entries(byStatus).sort((a, b) => b[1] - a[1]).forEach(([s, c]) => {
    console.log(`   ${s.padEnd(14)} ${'█'.repeat(c)} ${c}`);
  });

  console.log('\n🎉  Seed complete!');
  console.log('────────────────────────────────────────');
  console.log('   URL      : http://localhost:5173');
  console.log('   Email    : keerthi@gmail.com');
  console.log('   Password : Keerthi@123');
  console.log('────────────────────────────────────────\n');
}

main().catch(e => { console.error(e); process.exit(1); });
