import { supabase } from '../supabaseClient';

// Two-factor (authenticator app / TOTP) helpers on top of Supabase Auth MFA.

// { required: true } when the account has 2FA but this session hasn't passed it yet.
export async function mfaState() {
  const { data, error } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (error || !data?.currentLevel || !data?.nextLevel) throw new Error('Could not verify your sign-in. Please retry.');
  return { required: data.currentLevel === 'aal1' && data.nextLevel === 'aal2', enabled: data.nextLevel === 'aal2' };
}

export async function verifiedTotpFactor() {
  const { data } = await supabase.auth.mfa.listFactors();
  return (data?.totp || []).find(f => f.status === 'verified') || null;
}

export async function verifyLoginCode(code) {
  const factor = await verifiedTotpFactor();
  if (!factor) throw new Error('Two-factor is not set up for this account.');
  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: factor.id, code: code.trim() });
  if (error) throw new Error(error.message.includes('Invalid') ? 'That code is not correct. Try the newest code in your app.' : error.message);
}

// Start setup: returns { factorId, qr (svg data URL), secret }.
export async function startEnrollment() {
  // Remove half-finished setups from earlier attempts.
  const { data: list } = await supabase.auth.mfa.listFactors();
  for (const f of list?.all || []) if (f.status === 'unverified') await supabase.auth.mfa.unenroll({ factorId: f.id });
  const { data, error } = await supabase.auth.mfa.enroll({ factorType: 'totp', friendlyName: `Authenticator ${new Date().toISOString().slice(0, 10)}` });
  if (error) throw error;
  return { factorId: data.id, qr: data.totp.qr_code, secret: data.totp.secret };
}

export async function confirmEnrollment(factorId, code) {
  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code: code.trim() });
  if (error) throw new Error(error.message.includes('Invalid') ? 'That code is not correct. Check the time on your phone and try the newest code.' : error.message);
}

export async function disableTwoFactor() {
  const factor = await verifiedTotpFactor();
  if (!factor) return;
  const { error } = await supabase.auth.mfa.unenroll({ factorId: factor.id });
  if (error) throw error;
}
