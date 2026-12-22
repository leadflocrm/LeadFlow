import React, { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../../context/AuthContext';
import { Check, Users, Puzzle, CalendarClock, Receipt, ShieldCheck, Clock } from 'lucide-react';
import './Subscription.css';
import PageSkeleton from '../ui/PageSkeleton';

const API = import.meta.env.VITE_API_URL || 'http://localhost:5050';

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

  const featureName = (k) => cfg.features?.[k]?.label || k;
  const disabled = busy || !quote || (unchanged && active);

  return (
    <div className="sub-page">
      <div className="eg-head sub-head">
        <div>
          <h1>Build your plan</h1>
          <p>Pay only for the team size and features you need. Managers and employees are priced separately.</p>
        </div>
      </div>

      {lic.message && <p role="alert" className="sub-alert">{lic.message}</p>}

      <div className="sub-grid">
        {/* Configurator */}
        <section className="sub-card">
          <h2 className="sub-card-title"><Users size={17} /> Team size</h2>
          <div className="sub-presets" role="group" aria-label="Team size presets">
            {PRESETS.map(p => (
              <button key={p.label} type="button" className={`sub-chip${employees === p.employees ? ' on' : ''}`}
                onClick={() => setEmployees(Math.max(p.employees, used))} title={p.hint} aria-pressed={employees === p.employees}>
                {p.label}
              </button>
            ))}
          </div>
          <label className="sub-range">
            <span className="sub-range-top"><span>Employees</span><strong>{employees}</strong></span>
            <input type="range" min={Math.max(cfg.min_employees, used)} max={cfg.max_employees} value={employees}
              onChange={e => setEmployees(Number(e.target.value))} />
          </label>
          <p className="sub-hint">Plus 1 manager (full access). You currently use {used} employee seat{used === 1 ? '' : 's'}.</p>

          <h2 className="sub-card-title sub-gap"><Puzzle size={17} /> Add-ons</h2>
          <div className="sub-addons">
            {Object.entries(cfg.features).map(([k, f]) => {
              const on = features.includes(k);
              return (
                <label key={k} className={`sub-addon${on ? ' on' : ''}`}>
                  <input type="checkbox" checked={on} onChange={() => toggle(k)} />
                  <span className="sub-check" aria-hidden="true">{on && <Check size={13} strokeWidth={3} />}</span>
                  <span className="sub-addon-name">{f.label}</span>
                  <span className="sub-addon-price">{money(f.price, cur)}<small>/mo</small></span>
                </label>
              );
            })}
          </div>

          <h2 className="sub-card-title sub-gap"><CalendarClock size={17} /> Billing</h2>
          <div className="sub-seg" role="radiogroup" aria-label="Billing cycle">
            {['monthly', 'annual'].map(c => (
              <button key={c} type="button" role="radio" aria-checked={cycle === c} className={cycle === c ? 'on' : ''} onClick={() => setCycle(c)}>
                {c === 'monthly' ? 'Monthly' : <>Annual <span className="sub-save">Save {cfg.annual_discount_percent}%</span></>}
              </button>
            ))}
          </div>
        </section>

        {/* Quote + current */}
        <div className="sub-side">
          <section className="sub-card sub-quote">
            <h2 className="sub-card-title"><Receipt size={17} /> Your price</h2>
            {quote ? (
              <>
                <div className="sub-lines">
                  {quote.lines.map(l => (
                    <div key={l.key} className="sub-line"><span>{cfg.features?.[l.key]?.label || l.label}</span><span>{money(l.amount, cur)}</span></div>
                  ))}
                  {cycle === 'annual' && (
                    <div className="sub-line discount"><span>Annual discount ({cfg.annual_discount_percent}%)</span><span>−{money(quote.annualSavings / 12, cur)}/mo</span></div>
                  )}
                </div>
                <div className="sub-total">
                  <span className="sub-total-amount">{money(quote.perMonth, cur)}</span>
                  <span className="sub-total-unit">/ month</span>
                </div>
                {cycle === 'annual' && <p className="sub-hint">Billed {money(quote.total, cur)} per year.</p>}
              </>
            ) : <p className="sub-hint">Calculating…</p>}

            {opts.pending ? (
              <div className="sub-pending">
                <p><Clock size={15} /> A change to {opts.pending.requested_employees} employees ({money(opts.pending.quote.perMonth, cur)}/mo) is awaiting approval.</p>
                <button type="button" className="sub-btn" onClick={cancel}>Cancel request</button>
              </div>
            ) : (
              <button type="button" className="sub-btn primary" onClick={send} disabled={disabled}>
                {unchanged && active ? 'This is your current plan' : active ? 'Request this change' : 'Request renewal'}
              </button>
            )}
            {msg && <p role="status" className={`sub-msg ${msg.ok ? 'ok' : 'err'}`}>{msg.text}</p>}
          </section>

          <section className="sub-card">
            <h2 className="sub-card-title"><ShieldCheck size={17} /> Current subscription</h2>
            <div className="sub-lines">
              <div className="sub-line"><span>Status</span><span className={`sub-status ${active ? 'ok' : 'err'}`}>{lic.status}</span></div>
              <div className="sub-line"><span>Valid until</span><strong>{expires ? `${expires.toLocaleDateString()} (${daysLeft > 0 ? `${daysLeft} days left` : 'expired'})` : 'No expiry'}</strong></div>
              <div className="sub-line"><span>Seats</span><strong>1 manager + {used}/{lic.maxEmployees} employees</strong></div>
              <div className="sub-line"><span>Add-ons</span><strong>{lic.features?.length ? lic.features.map(featureName).join(', ') : 'None'}</strong></div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};

export default Subscription;
