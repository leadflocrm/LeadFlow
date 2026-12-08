import React, { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../../context/AuthContext';
import './Subscription.css';
import PageSkeleton from '../ui/PageSkeleton';

const API = import.meta.env.VITE_API_URL || 'http://localhost:5050';

const row = { display: 'flex', justifyContent: 'space-between', padding: '10px 0', borderBottom: '1px solid rgba(128,128,128,.2)' };
const card = { border: '1px solid rgba(128,128,128,.3)', borderRadius: 12, padding: 20 };
const PRESETS = [
  { label: 'Solo', employees: 1, hint: 'Just getting started' },
  { label: 'Small team', employees: 5, hint: 'Up to 5 employees' },
  { label: 'Growing', employees: 15, hint: '10% volume discount' },
  { label: 'Large', employees: 30, hint: '20% volume discount' },
];

const money = (n, cur) => new Intl.NumberFormat(undefined, { style: 'currency', currency: cur || 'USD' }).format(n);

const Subscription = () => {
  const { authFetch } = useAuth();
  const [lic, setLic] = useState(null);
  const [opts, setOpts] = useState(null);
  const [employees, setEmployees] = useState(5);
  const [features, setFeatures] = useState([]);
  const [cycle, setCycle] = useState('monthly');
  const [quote, setQuote] = useState(null);
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const [now] = useState(() => Date.now());

  const load = useCallback(async () => {
    const [a, b] = await Promise.all([authFetch(`${API}/api/subscription/current`), authFetch(`${API}/api/subscription/options`)]);
    if (a.ok) setLic(a.data);
    if (b.ok) {
      setOpts(b.data);
      setEmployees(e => (b.data.current.employees > 0 && e === 5 ? b.data.current.employees : e));
      setFeatures(f => (f.length === 0 ? b.data.current.features : f));
      setCycle(b.data.current.cycle);
    }
  }, [authFetch]);

  useEffect(() => { load(); }, [load]);

  // Live price from the server (the server is the single source of truth for pricing).
  useEffect(() => {
    if (!opts) return undefined;
    const t = setTimeout(async () => {
      const r = await authFetch(`${API}/api/subscription/quote`, { method: 'POST', body: JSON.stringify({ employees, features, cycle }) });
      setQuote(r.ok ? r.data : null);
      if (!r.ok) setMsg({ ok: false, text: r.data?.message });
    }, 250);
    return () => clearTimeout(t);
  }, [opts, employees, features, cycle, authFetch]);

  const toggle = (k) => setFeatures(f => (f.includes(k) ? f.filter(x => x !== k) : [...f, k]));

  const send = async () => {
    setBusy(true); setMsg(null);
    try {
      const r = await authFetch(`${API}/api/subscription/request`, { method: 'POST', body: JSON.stringify({ employees, features, cycle }) });
      setMsg({ ok: r.ok, text: r.data?.message });
      if (r.ok) load();
    } finally { setBusy(false); }
  };

  const cancel = async () => { await authFetch(`${API}/api/subscription/request`, { method: 'DELETE' }); load(); };

  if (!lic || !opts) return <PageSkeleton variant="form" />;

  const cfg = opts.pricing;
  const cur = cfg.currency;
  const expires = lic.renewsAt ? new Date(lic.renewsAt) : null;
  const daysLeft = expires ? Math.ceil((expires - now) / 86400000) : null;
  const active = lic.status === 'active';
  const used = opts.current.employeesUsed;
  const unchanged = employees === opts.current.employees && cycle === opts.current.cycle &&
    features.length === opts.current.features.length && features.every(f => opts.current.features.includes(f));

  return (
    <div className="subscription-container">
      <div className="subscription-header">
        <h1>Build your plan</h1>
        <p>Pay only for the team size and features you need. Managers and employees are priced separately.</p>
      </div>

      {lic.message && <p role="alert" style={{ color: 'var(--app-red)', textAlign: 'center' }}>{lic.message}</p>}

      <div style={{ display: 'grid', gap: 20, gridTemplateColumns: 'repeat(auto-fit,minmax(300px,1fr))', maxWidth: 1000, margin: '0 auto' }}>
        {/* ── Configurator ── */}
        <div style={card}>
          <h3>Team size</h3>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', margin: '10px 0' }}>
            {PRESETS.map(p => (
              <button key={p.label} onClick={() => setEmployees(Math.max(p.employees, used))} title={p.hint}
                style={{ padding: '6px 12px', borderRadius: 999, cursor: 'pointer', color: 'inherit',
                  background: employees === p.employees ? 'rgba(99,102,241,.25)' : 'transparent', border: '1px solid rgba(128,128,128,.4)' }}>
                {p.label}
              </button>
            ))}
          </div>
          <label style={{ display: 'block' }}>
            Employees: <strong>{employees}</strong>
            <input type="range" min={Math.max(cfg.min_employees, used)} max={cfg.max_employees} value={employees}
              onChange={e => setEmployees(Number(e.target.value))} style={{ width: '100%' }} />
          </label>
          <p style={{ opacity: 0.7, fontSize: 13 }}>
            Plus 1 manager (full access). You currently use {used} employee seat{used === 1 ? '' : 's'}.
          </p>

          <h3 style={{ marginTop: 18 }}>Add-ons</h3>
          {Object.entries(cfg.features).map(([k, f]) => (
            <label key={k} style={{ ...row, cursor: 'pointer' }}>
              <span><input type="checkbox" checked={features.includes(k)} onChange={() => toggle(k)} /> {f.label}</span>
              <span>{money(f.price, cur)}/mo</span>
            </label>
          ))}

          <h3 style={{ marginTop: 18 }}>Billing</h3>
          <div style={{ display: 'flex', gap: 8 }}>
            {['monthly', 'annual'].map(c => (
              <button key={c} onClick={() => setCycle(c)} style={{ flex: 1, padding: 10, borderRadius: 8, cursor: 'pointer', color: 'inherit',
                background: cycle === c ? 'rgba(99,102,241,.25)' : 'transparent', border: '1px solid rgba(128,128,128,.4)' }}>
                {c === 'monthly' ? 'Monthly' : `Annual (save ${cfg.annual_discount_percent}%)`}
              </button>
            ))}
          </div>
        </div>

        {/* ── Quote + current ── */}
        <div style={{ display: 'grid', gap: 20, alignContent: 'start' }}>
          <div style={card}>
            <h3>Your price</h3>
            {quote ? (
              <>
                {quote.lines.map(l => <div key={l.key} style={row}><span>{l.label}</span><span>{money(l.amount, cur)}</span></div>)}
                {cycle === 'annual' && <div style={row}><span>Annual discount ({cfg.annual_discount_percent}%)</span><span>−{money(quote.annualSavings / 12, cur)}/mo</span></div>}
                <div style={{ ...row, fontSize: 22, fontWeight: 700, borderBottom: 'none' }}>
                  <span>{money(quote.perMonth, cur)}<small style={{ fontWeight: 400 }}> /month</small></span>
                </div>
                {cycle === 'annual' && <p style={{ opacity: 0.75, margin: 0 }}>Billed {money(quote.total, cur)} per year.</p>}
              </>
            ) : <p>Calculating…</p>}

            {opts.pending ? (
              <div style={{ marginTop: 14 }}>
                <p style={{ color: 'var(--app-amber)' }}>A change to {opts.pending.requested_employees} employees ({money(opts.pending.quote.perMonth, cur)}/mo) is awaiting approval.</p>
                <button onClick={cancel} style={{ padding: '8px 14px', borderRadius: 8, cursor: 'pointer', background: 'transparent', color: 'inherit', border: '1px solid rgba(128,128,128,.4)' }}>Cancel request</button>
              </div>
            ) : (
              <button onClick={send} disabled={busy || !quote || (unchanged && active)}
                style={{ marginTop: 14, width: '100%', padding: 12, borderRadius: 8, border: 'none', cursor: 'pointer', background: 'var(--app-accent)', color: 'var(--app-on-accent)', fontWeight: 600, opacity: busy || !quote || (unchanged && active) ? 0.5 : 1 }}>
                {unchanged && active ? 'This is your current plan' : active ? 'Request this change' : 'Request renewal'}
              </button>
            )}
            {msg && <p role="status" style={{ color: msg.ok ? '#4ade80' : '#f87171' }}>{msg.text}</p>}
          </div>

          <div style={card}>
            <h3>Current subscription</h3>
            <div style={row}><span>Status</span><strong style={{ color: active ? '#4ade80' : '#f87171' }}>{lic.status}</strong></div>
            <div style={row}><span>Valid until</span><strong>{expires ? `${expires.toLocaleDateString()} (${daysLeft > 0 ? `${daysLeft}d left` : 'expired'})` : 'No expiry'}</strong></div>
            <div style={row}><span>Seats</span><strong>1 manager + {used}/{lic.maxEmployees} employees</strong></div>
            <div style={{ ...row, borderBottom: 'none' }}><span>Add-ons</span><strong>{lic.features?.length ? lic.features.join(', ') : 'none'}</strong></div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Subscription;
