// One-time setup: create the business owner's company and manager login with full access
// (enterprise plan, every feature, unlimited leads, max seats, never expires).
//
// Usage (from backend/):
//   node scripts/create-owner.js --email you@example.com --name "Your Name" --company "Your Business"
// Optional: --password "..."  (otherwise a strong one is generated and printed once)
//
// Safe to re-run: it stops if the email already has an account.
import crypto from 'crypto';
import dotenv from 'dotenv';
import { createClient } from '@supabase/supabase-js';
import { generateLicenseKey } from '../routes/platform.js';

dotenv.config();

const arg = (name) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : undefined;
};

const email = arg('email')?.trim().toLowerCase();
const name = arg('name')?.trim();
const company = arg('company')?.trim();
let password = arg('password');

if (!email || !name || !company) {
  console.error('Usage: node scripts/create-owner.js --email you@example.com --name "Your Name" --company "Your Business" [--password "..."]');
  process.exit(1);
}
if (!password) {
  // 20 chars, always includes an uppercase letter and a digit (the app's password rule).
  password = 'Lf' + crypto.randomBytes(12).toString('base64url') + '7';
} else if (password.length < 8 || !/[A-Z]/.test(password) || !/[0-9]/.test(password)) {
  console.error('Password must be at least 8 characters with an uppercase letter and a number.');
  process.exit(1);
}

const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } = process.env;
if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
  console.error('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set in backend/.env');
  process.exit(1);
}
const db = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });

const fail = (step, err) => {
  console.error(`✘ ${step}: ${err?.message || err}`);
  process.exit(1);
};

const { data: existing, error: lookupErr } = await db.from('users').select('id').eq('email', email).maybeSingle();
if (lookupErr) fail('Database check (is Supabase running and are the migrations applied?)', lookupErr);
if (existing) {
  console.log(`An account for ${email} already exists. Nothing to do.`);
  process.exit(0);
}

const created = { authUserId: null, accountId: null, licenseId: null };
const rollback = async () => {
  if (created.licenseId) await db.from('licenses').delete().eq('id', created.licenseId);
  if (created.accountId) await db.from('accounts').delete().eq('id', created.accountId);
  if (created.authUserId) await db.auth.admin.deleteUser(created.authUserId);
};

try {
  const { data: authData, error: authErr } = await db.auth.admin.createUser({ email, password, email_confirm: true });
  if (authErr) throw new Error(`login: ${authErr.message}`);
  created.authUserId = authData.user.id;

  const { data: account, error: accErr } = await db.from('accounts')
    .insert([{ name: company, plan: 'enterprise' }]).select().single();
  if (accErr) throw new Error(`company: ${accErr.message}`);
  created.accountId = account.id;

  const { data: license, error: licErr } = await db.from('licenses').insert([{
    license_key: generateLicenseKey(),
    plan: 'enterprise',
    max_employees: 200,
    max_leads: null,                       // unlimited
    features: ['whatsapp', 'meta', 'ai', 'workflows'],
    issued_to: company,
    notes: 'Owner account (full access)',
    status: 'active',
    expires_at: null,                      // never expires
    account_id: account.id,
    activated_at: new Date().toISOString(),
  }]).select().single();
  if (licErr) throw new Error(`license: ${licErr.message}`);
  created.licenseId = license.id;

  const { error: userErr } = await db.from('users').insert([{
    id: created.authUserId, account_id: account.id, name, email, role: 'admin',
  }]);
  if (userErr) throw new Error(`profile: ${userErr.message}`);

  await db.from('settings').insert([{ account_id: account.id, currency: 'INR' }]);
} catch (e) {
  await rollback();
  fail('Account creation failed and was rolled back', e);
}

console.log('\n✔ Owner account created (full access, no expiry)\n');
console.log(`  Company : ${company}`);
console.log(`  Login   : ${email}`);
console.log(`  Password: ${password}`);
console.log('\n  Save this password in a password manager. To change it later, use "Forgot password" on the login page.\n');
