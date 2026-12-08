import crypto from 'crypto';
import supabase from '../config/supabaseClient.js';

// Encryption at rest for third-party credentials stored in `settings`.
// Format: "enc:v1:<iv b64>:<tag b64>:<ciphertext b64>" (AES-256-GCM).
// Values without the prefix are legacy plaintext and are still readable, so rollout
// is safe; encryptExistingSecrets() converts them on startup.

export const SECRET_FIELDS = [
  'whatsapp_api_key', 'meta_access_token', 'meta_page_access_token', 'meta_app_secret',
  'smtp_password', 'capi_access_token', 'exotel_api_token', 'indiamart_key',
];
const PREFIX = 'enc:v1:';

let cachedKey;
const key = () => {
  if (cachedKey !== undefined) return cachedKey;
  const raw = process.env.ENCRYPTION_KEY || '';
  const buf = /^[0-9a-f]{64}$/i.test(raw) ? Buffer.from(raw, 'hex') : Buffer.from(raw, 'base64');
  cachedKey = buf.length === 32 ? buf : null;
  if (!cachedKey) console.warn('⚠️ ENCRYPTION_KEY missing or not 32 bytes: credentials are stored unencrypted.');
  return cachedKey;
};
export const encryptionEnabled = () => !!key();
export const isEncrypted = (v) => typeof v === 'string' && v.startsWith(PREFIX);

export const enc = (value) => {
  if (value == null || value === '' || isEncrypted(value) || !key()) return value;
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', key(), iv);
  const ct = Buffer.concat([c.update(String(value), 'utf8'), c.final()]);
  return `${PREFIX}${iv.toString('base64')}:${c.getAuthTag().toString('base64')}:${ct.toString('base64')}`;
};

export const dec = (value) => {
  if (!isEncrypted(value)) return value;
  if (!key()) throw new Error('ENCRYPTION_KEY is required to read stored credentials.');
  const [iv, tag, ct] = value.slice(PREFIX.length).split(':').map(x => Buffer.from(x, 'base64'));
  const d = crypto.createDecipheriv('aes-256-gcm', key(), iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(ct), d.final()]).toString('utf8');
};

// Decrypt every secret field present on a settings row (returns a copy).
export const decryptSettings = (row) => {
  if (!row) return row;
  const out = { ...row };
  for (const f of SECRET_FIELDS) if (f in out) out[f] = dec(out[f]);
  return out;
};

// Encrypt any secret fields present on a patch object (returns a copy).
export const encryptPatch = (patch) => {
  const out = { ...patch };
  for (const f of SECRET_FIELDS) if (f in out) out[f] = enc(out[f]);
  return out;
};

// One-time, idempotent conversion of legacy plaintext values.
export async function encryptExistingSecrets() {
  if (!key()) return { converted: 0, skipped: true };
  let converted = 0;
  for (let off = 0; off < 100000; off += 500) {
    const { data, error } = await supabase.from('settings').select(['id', ...SECRET_FIELDS].join(', ')).range(off, off + 499);
    if (error) { console.error('[encryptExistingSecrets]', error.message); break; }
    for (const row of data || []) {
      const patch = {};
      for (const f of SECRET_FIELDS) if (row[f] && !isEncrypted(row[f])) patch[f] = enc(row[f]);
      if (Object.keys(patch).length) {
        await supabase.from('settings').update(patch).eq('id', row.id);
        converted++;
      }
    }
    if (!data || data.length < 500) break;
  }
  if (converted) console.log(`🔐 Encrypted credentials for ${converted} account(s).`);
  return { converted };
}

export async function plaintextSecretCount(accountId) {
  const { data } = await supabase.from('settings').select(SECRET_FIELDS.join(', ')).eq('account_id', accountId).maybeSingle();
  return SECRET_FIELDS.filter(f => data?.[f] && !isEncrypted(data[f])).length;
}
