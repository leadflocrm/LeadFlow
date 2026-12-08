import { getPricing } from './pricing.js';
import { normalizePhone } from './whatsapp.js';

// WhatsApp charges per delivered template message, by category and recipient country.
// These defaults are APPROXIMATE (USD) and only for estimates; the platform owner should
// keep them in line with Meta's current rate card via the price list (`whatsapp_rates`).
export const DEFAULT_WA_RATES = {
  default: { marketing: 0.06, utility: 0.02, authentication: 0.02 },
  91: { marketing: 0.012, utility: 0.0016, authentication: 0.0016 },   // India
  1: { marketing: 0.025, utility: 0.004, authentication: 0.0135 },     // US/Canada
  44: { marketing: 0.053, utility: 0.022, authentication: 0.036 },     // UK
  971: { marketing: 0.038, utility: 0.016, authentication: 0.018 },    // UAE
  55: { marketing: 0.0625, utility: 0.008, authentication: 0.0315 },   // Brazil
  62: { marketing: 0.041, utility: 0.025, authentication: 0.03 },      // Indonesia
};

const COUNTRY_NAMES = { 91: 'India', 1: 'US/Canada', 44: 'UK', 971: 'UAE', 55: 'Brazil', 62: 'Indonesia' };

export const countryOf = (phone, rates) => {
  const d = normalizePhone(phone);
  if (!d) return null;
  const codes = Object.keys(rates).filter(k => k !== 'default').sort((a, b) => b.length - a.length);
  return codes.find(c => d.startsWith(c)) || 'default';
};

// phones: array of raw numbers; category: marketing | utility | authentication.
// Free-form (non-template) messages inside the 24h window are free.
export const estimateWhatsAppCost = (phones, category = 'marketing', rates = DEFAULT_WA_RATES) => {
  const cat = String(category || 'marketing').toLowerCase();
  const byCountry = {};
  let invalid = 0;
  for (const p of phones) {
    const c = countryOf(p, rates);
    if (!c) { invalid++; continue; }
    byCountry[c] = (byCountry[c] || 0) + 1;
  }
  let total = 0;
  const lines = Object.entries(byCountry).map(([code, count]) => {
    const rate = (rates[code] || rates.default)[cat] ?? rates.default[cat] ?? 0;
    total += rate * count;
    return { country: code === 'default' ? 'Other countries' : (COUNTRY_NAMES[code] || `+${code}`), count, rate, amount: Math.round(rate * count * 100) / 100 };
  });
  return { category: cat, messages: phones.length - invalid, invalidPhones: invalid, lines, total: Math.round(total * 100) / 100, currency: 'USD' };
};

export const loadWaRates = async () => {
  const cfg = await getPricing();
  return cfg.whatsapp_rates || DEFAULT_WA_RATES;
};
