import supabase from '../config/supabaseClient.js';

export const DEFAULT_PRICING = {
  currency: 'USD',
  manager_price: 15,
  employee_price: 9,
  min_employees: 1,
  max_employees: 200,
  annual_discount_percent: 20,
  volume_discounts: [{ from: 1, percent: 0 }, { from: 6, percent: 10 }, { from: 21, percent: 20 }],
  features: {
    whatsapp: { label: 'WhatsApp messaging & broadcasts', price: 20 },
    meta: { label: 'Meta (Facebook/Instagram) lead forms', price: 15 },
    ai: { label: 'AI assistant & lead scoring', price: 25 },
    workflows: { label: 'Workflow automation', price: 10 },
  },
};

export const getPricing = async () => {
  const { data } = await supabase.from('pricing_config').select('config').eq('id', 1).maybeSingle();
  return data?.config || DEFAULT_PRICING;
};

const round2 = (n) => Math.round(n * 100) / 100;

// Pure function: price a configuration. All money is per MONTH unless cycle is annual,
// in which case `total` is the full-year charge and `perMonth` the effective monthly rate.
export const buildQuote = ({ employees, features = [], cycle = 'monthly' }, cfg = DEFAULT_PRICING) => {
  if (!Number.isInteger(employees) || employees < cfg.min_employees || employees > cfg.max_employees) {
    throw Object.assign(new Error(`Employees must be between ${cfg.min_employees} and ${cfg.max_employees}.`), { status: 400 });
  }
  if (!['monthly', 'annual'].includes(cycle)) throw Object.assign(new Error('Invalid billing cycle.'), { status: 400 });

  const known = Object.keys(cfg.features);
  const chosen = [...new Set(features)];
  const unknown = chosen.filter(f => !known.includes(f));
  if (unknown.length) throw Object.assign(new Error(`Unknown feature: ${unknown[0]}`), { status: 400 });

  // Highest volume tier whose threshold the team size reaches.
  const tier = [...cfg.volume_discounts].sort((a, b) => a.from - b.from).filter(t => employees >= t.from).pop() || { percent: 0 };

  const lines = [];
  lines.push({ key: 'manager', label: 'Manager (1)', qty: 1, unit: cfg.manager_price, amount: cfg.manager_price });

  const empGross = employees * cfg.employee_price;
  const empAmount = round2(empGross * (1 - tier.percent / 100));
  lines.push({
    key: 'employees', label: `Employees (${employees})${tier.percent ? ` — ${tier.percent}% volume discount` : ''}`,
    qty: employees, unit: cfg.employee_price, amount: empAmount,
  });

  for (const f of chosen) {
    lines.push({ key: `feature:${f}`, label: cfg.features[f].label, qty: 1, unit: cfg.features[f].price, amount: cfg.features[f].price });
  }

  const monthly = round2(lines.reduce((s, l) => s + l.amount, 0));
  const annualFactor = 1 - cfg.annual_discount_percent / 100;
  const perMonth = cycle === 'annual' ? round2(monthly * annualFactor) : monthly;
  const total = cycle === 'annual' ? round2(perMonth * 12) : monthly;

  return {
    currency: cfg.currency, cycle, employees, features: chosen, lines,
    monthlyBeforeDiscount: monthly, perMonth, total,
    annualSavings: cycle === 'annual' ? round2(monthly * 12 - total) : 0,
  };
};
