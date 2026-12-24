import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts';
import { TrendingUp, TrendingDown, Minus, Plus, SlidersHorizontal, Table2, BarChart3 } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { API } from '../engage/utils';
import '../engage/engage.css';
import './MarketingROI.css';
import { useReducedMotion } from '../../utils/motion';
import PageSkeleton from '../ui/PageSkeleton';

const DAY = 86400000;
const ymd = (d) => new Date(d).toISOString().slice(0, 10);
const PRESETS = [
  { id: '7', label: '7 days', days: 7 },
  { id: '30', label: '30 days', days: 30 },
  { id: '90', label: '90 days', days: 90 },
  { id: 'month', label: 'This month' },
];

const rangeFor = (id) => {
  const to = new Date();
  if (id === 'month') return { from: ymd(new Date(Date.UTC(to.getUTCFullYear(), to.getUTCMonth(), 1))), to: ymd(to) };
  const p = PRESETS.find(x => x.id === id);
  return { from: ymd(to.getTime() - (p.days - 1) * DAY), to: ymd(to) };
};

const useMoney = (currency) => useMemo(() => {
  const cur = currency || 'INR';
  const locale = cur === 'INR' ? 'en-IN' : undefined; // lakh/crore grouping for rupees
  const f = new Intl.NumberFormat(locale, { style: 'currency', currency: cur, maximumFractionDigits: 0 });
  const f2 = new Intl.NumberFormat(locale, { style: 'currency', currency: cur, maximumFractionDigits: 2 });
  return (n, precise) => (n == null ? '—' : (precise ? f2 : f).format(n));
}, [currency]);

const pct = (n) => (n == null ? '—' : `${n}%`);
const num = (n) => (n == null ? '—' : n.toLocaleString());
const mins = (n) => (n == null ? '—' : n < 60 ? `${n}m` : `${Math.floor(n / 60)}h ${n % 60}m`);

// ROAS gets an icon + word, never colour alone.
const RoasBadge = ({ v }) => {
  if (v == null) return <span className="roi-muted">—</span>;
  const [tone, Icon, label] = v >= 3 ? ['good', TrendingUp, 'Strong'] : v >= 1 ? ['warn', Minus, 'Break-even+'] : ['bad', TrendingDown, 'Losing'];
  return <span className={`roi-badge ${tone}`} title={label}><Icon size={13} /> {v.toFixed(2)}×</span>;
};

const ChartTip = ({ active, payload, label, fmt }) => {
  if (!active || !payload?.length) return null;
  return (
    <div className="roi-tip">
      <div className="roi-tip-date">{new Date(label).toLocaleDateString([], { day: 'numeric', month: 'short' })}</div>
      {payload.map(p => <div key={p.dataKey}><strong>{fmt(p.value)}</strong> {p.name}</div>)}
    </div>
  );
};

const MiniBars = ({ data, dataKey, name, fmt, tableHead }) => {
  const reduceMotion = useReducedMotion();
  const [asTable, setAsTable] = useState(false);
  return (
    <>
      <div className="roi-chart-tools">
        <button className="eg-btn ghost" onClick={() => setAsTable(t => !t)} aria-pressed={asTable}>
          {asTable ? <><BarChart3 size={14} /> Chart</> : <><Table2 size={14} /> Table</>}
        </button>
      </div>
      {asTable ? (
        <div className="roi-table-wrap" style={{ maxHeight: 220 }}>
          <table className="roi-table"><thead><tr><th>Date</th><th className="n">{tableHead}</th></tr></thead>
            <tbody>{data.filter(d => d[dataKey]).map(d => <tr key={d.date}><td>{d.date}</td><td className="n">{fmt(d[dataKey])}</td></tr>)}</tbody></table>
        </div>
      ) : (
        <div style={{ width: '100%', height: 200 }}>
          <ResponsiveContainer>
            <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }} barCategoryGap={2}>
              <CartesianGrid vertical={false} stroke="var(--app-border)" />
              <XAxis dataKey="date" tickFormatter={d => new Date(d).toLocaleDateString([], { day: 'numeric', month: 'short' })}
                tick={{ fontSize: 11, fill: 'var(--app-muted)' }} axisLine={false} tickLine={false} minTickGap={24} />
              <YAxis tick={{ fontSize: 11, fill: 'var(--app-muted)' }} axisLine={false} tickLine={false} width={48} tickFormatter={fmt} allowDecimals={false} />
              <Tooltip content={<ChartTip fmt={fmt} />} cursor={{ fill: 'var(--app-accent2)' }} />
              <Bar isAnimationActive={!reduceMotion} dataKey={dataKey} name={name} fill="var(--app-accent)" radius={[4, 4, 0, 0]} maxBarSize={18} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </>
  );
};

const SpendDialog = ({ campaigns, onClose, onSaved, range }) => {
  const { authFetch } = useAuth();
  const [pick, setPick] = useState('');
  const [name, setName] = useState('');
  const [platform, setPlatform] = useState('google');
  const [from, setFrom] = useState(range.from);
  const [to, setTo] = useState(range.to);
  const [amount, setAmount] = useState('');
  const [err, setErr] = useState('');
  const known = campaigns.filter(c => !c.key.startsWith('meta:') || c.key.includes(':name:'));

  const save = async (e) => {
    e.preventDefault(); setErr('');
    const chosen = known.find(c => c.key === pick);
    const r = await authFetch(`${API}/api/marketing/spend`, {
      method: 'POST',
      body: JSON.stringify({
        campaignKey: chosen?.key, campaignName: chosen ? chosen.label : name,
        platform: chosen?.platform || platform, from, to, amount: Number(amount),
      }),
    });
    if (!r.ok) return setErr(r.data?.message || 'Could not save.');
    onSaved(r.data.message);
  };

  return (
    <div className="eg-overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <form className="eg-dialog" onSubmit={save} role="dialog" aria-modal="true" aria-label="Add ad spend">
        <h3>Add ad spend</h3>
        <p className="sub">For Google Ads, print, influencers or anything not synced automatically. The amount is spread evenly across the dates.</p>
        <div className="eg-form">
          <label className="eg-label">Campaign
            <select className="eg-input" value={pick} onChange={e => setPick(e.target.value)}>
              <option value="">New campaign name…</option>
              {known.map(c => <option key={c.key} value={c.key}>{c.label}{c.platformLabel ? ` (${c.platformLabel})` : ''}</option>)}
            </select>
          </label>
          {!pick && (
            <div className="eg-form-row">
              <label className="eg-label">Campaign name
                <input className="eg-input" value={name} onChange={e => setName(e.target.value)} required placeholder="Must match utm_campaign to link leads" />
              </label>
              <label className="eg-label">Channel
                <select className="eg-input" value={platform} onChange={e => setPlatform(e.target.value)}>
                  <option value="google">Google</option><option value="meta">Meta</option><option value="other">Other</option>
                </select>
              </label>
            </div>
          )}
          <div className="eg-form-row">
            <label className="eg-label">From<input type="date" className="eg-input" value={from} onChange={e => setFrom(e.target.value)} required /></label>
            <label className="eg-label">To<input type="date" className="eg-input" value={to} onChange={e => setTo(e.target.value)} required /></label>
          </div>
          <label className="eg-label">Total spent
            <input type="number" min="0.01" step="0.01" className="eg-input" value={amount} onChange={e => setAmount(e.target.value)} required />
          </label>
        </div>
        {err && <p role="alert" style={{ color: 'var(--app-red)' }}>{err}</p>}
        <div className="eg-dialog-foot">
          <button type="button" className="eg-btn" onClick={onClose}>Cancel</button>
          <button className="eg-btn primary">Save spend</button>
        </div>
      </form>
    </div>
  );
};

const FunnelDialog = ({ onClose, onSaved }) => {
  const { authFetch } = useAuth();
  const [f, setF] = useState(null);
  const [err, setErr] = useState('');

  useEffect(() => {
    let alive = true;
    authFetch(`${API}/api/settings/funnel`).then(r => { if (alive && r.ok) setF(r.data); });
    return () => { alive = false; };
  }, [authFetch]);

  const roleOf = (s) => (f.won.includes(s) ? 'won' : f.lost.includes(s) ? 'lost' : f.qualified.includes(s) ? 'qualified' : 'open');
  const setRole = (s, role) => {
    const strip = (a) => a.filter(x => x !== s);
    setF({ ...f, won: role === 'won' ? [...strip(f.won), s] : strip(f.won), lost: role === 'lost' ? [...strip(f.lost), s] : strip(f.lost),
      qualified: role === 'qualified' ? [...strip(f.qualified), s] : strip(f.qualified) });
  };
  const save = async () => {
    setErr('');
    const r = await authFetch(`${API}/api/settings/funnel`, { method: 'POST', body: JSON.stringify(f) });
    if (!r.ok) return setErr(r.data?.message || 'Could not save.');
    onSaved();
  };

  return (
    <div className="eg-overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="eg-dialog" role="dialog" aria-modal="true" aria-label="Funnel stages">
        <h3>What counts as a result?</h3>
        <p className="sub">Tell the report which of your lead statuses mean qualified, won (a sale) or lost.</p>
        {!f ? <p>Loading…</p> : f.statuses.map(s => (
          <div key={s} className="roi-funnel-row">
            <span>{s}</span>
            <select className="eg-input" style={{ width: 140 }} value={roleOf(s)} onChange={e => setRole(s, e.target.value)} aria-label={`${s} counts as`}>
              <option value="open">In progress</option><option value="qualified">Qualified</option>
              <option value="won">Won (sale)</option><option value="lost">Lost</option>
            </select>
          </div>
        ))}
        {err && <p role="alert" style={{ color: 'var(--app-red)' }}>{err}</p>}
        <div className="eg-dialog-foot">
          <button className="eg-btn" onClick={onClose}>Cancel</button>
          <button className="eg-btn primary" onClick={save} disabled={!f}>Save</button>
        </div>
      </div>
    </div>
  );
};

const SORTS = {
  spend: (a, b) => b.spend - a.spend, leads: (a, b) => b.leads - a.leads, won: (a, b) => b.won - a.won,
  cpl: (a, b) => (a.cpl ?? Infinity) - (b.cpl ?? Infinity), roas: (a, b) => (b.roas ?? -1) - (a.roas ?? -1),
};

const MarketingROI = () => {
  const { authFetch } = useAuth();
  const [preset, setPreset] = useState('30');
  const [range, setRange] = useState(() => rangeFor('30'));
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [view, setView] = useState('campaigns');
  const [sort, setSort] = useState('spend');
  const [dialog, setDialog] = useState(null);
  const [notice, setNotice] = useState('');
  const [tick, setTick] = useState(0);
  const money = useMoney(data?.currency);

  const fetchRoi = useCallback(() => authFetch(`${API}/api/marketing/roi?from=${range.from}&to=${range.to}`), [authFetch, range]);
  useEffect(() => {
    let alive = true;
    fetchRoi().then(r => {
      if (!alive) return;
      if (r.ok) { setData(r.data); setError(''); } else setError(r.data?.message || 'Could not load the report.');
    });
    return () => { alive = false; };
  }, [fetchRoi, tick]);

  const choose = (id) => { setPreset(id); setRange(rangeFor(id)); };
  const reload = (msg) => { setDialog(null); if (msg) setNotice(msg); setTick(t => t + 1); };

  if (error) return <div className="eg-page"><p role="alert">{error}</p></div>;
  if (!data) return <PageSkeleton label="Loading marketing report" />;

  const t = data.totals;
  const rows = [...(view === 'campaigns' ? data.campaigns : data.sources)].sort(SORTS[sort]);
  const maxFunnel = Math.max(1, data.funnel[0].count);
  const noSpend = !t.spend;

  return (
    <div className="eg-page">
      <div className="eg-head">
        <div>
          <h1><TrendingUp size={22} style={{ verticalAlign: '-3px' }} /> Marketing ROI</h1>
          <p>Which campaigns bring customers, and what each one costs. Results are for leads that arrived {data.range.from} → {data.range.to}.</p>
        </div>
        <div className="eg-actions">
          <button className="eg-btn" onClick={() => setDialog('funnel')}><SlidersHorizontal size={14} /> Funnel stages</button>
          <button className="eg-btn primary" onClick={() => setDialog('spend')}><Plus size={14} /> Add spend</button>
        </div>
      </div>

      {/* Filters: one row above everything they control */}
      <div className="roi-filters" role="group" aria-label="Date range">
        {PRESETS.map(p => <button key={p.id} className={`eg-chip ${preset === p.id ? 'on' : ''}`} onClick={() => choose(p.id)}>{p.label}</button>)}
        <span className="roi-custom">
          <input type="date" className="eg-input" value={range.from} max={range.to} onChange={e => { setPreset(''); setRange(r => ({ ...r, from: e.target.value })); }} aria-label="From" />
          <span>→</span>
          <input type="date" className="eg-input" value={range.to} min={range.from} onChange={e => { setPreset(''); setRange(r => ({ ...r, to: e.target.value })); }} aria-label="To" />
        </span>
      </div>

      {notice && <p role="status" className="roi-notice">{notice}</p>}
      {noSpend && (
        <p className="roi-notice">No ad spend recorded for this period, so cost metrics are blank. Connect your Meta ad account in <a href="/app/settings/meta-ads">Settings → Meta Connection</a>, or click <strong>Add spend</strong>.</p>
      )}
      {data.truncated && <p className="roi-notice">Partial results. A report limit was reached. Choose a shorter date range.</p>}

      <div className="eg-stats roi-kpis">
        <div className="eg-stat"><div className="k">Ad spend</div><div className="v">{money(t.spend)}</div></div>
        <div className="eg-stat"><div className="k">Leads</div><div className="v">{num(t.leads)}</div></div>
        <div className="eg-stat"><div className="k">Cost per lead</div><div className="v">{money(t.cpl, true)}</div></div>
        <div className="eg-stat"><div className="k">Sales won</div><div className="v">{num(t.won)}</div></div>
        <div className="eg-stat"><div className="k">Cost per sale</div><div className="v">{money(t.costPerWon)}</div></div>
        <div className="eg-stat"><div className="k">Revenue</div><div className="v">{money(t.revenue)}</div></div>
        <div className="eg-stat"><div className="k">Return on ad spend</div><div className="v"><RoasBadge v={t.roas} /></div></div>
        <div className="eg-stat"><div className="k">Avg. first response</div><div className="v">{mins(t.avgResponseMinutes)}</div></div>
      </div>

      <div className="eg-grid" style={{ marginBottom: 20 }}>
        <section className="eg-card" aria-labelledby="funnel-h">
          <h2 id="funnel-h">Funnel</h2>
          {data.funnel.map((f, i) => {
            const prev = i ? data.funnel[i - 1].count : null;
            return (
              <div key={f.stage} className="roi-funnel">
                <div className="roi-funnel-label"><span>{f.stage}</span><strong>{num(f.count)}</strong></div>
                <div className="roi-funnel-track" title={`${f.count} ${f.stage.toLowerCase()}`}>
                  <div className="roi-funnel-bar" style={{ width: `${Math.max(f.count ? 2 : 0, (f.count / maxFunnel) * 100)}%` }} />
                </div>
                {prev ? <div className="roi-funnel-step">{Math.round((f.count / prev) * 100)}% of previous step</div> : null}
              </div>
            );
          })}
        </section>
        <section className="eg-card" aria-labelledby="trend-h">
          <h2 id="trend-h">New leads per day</h2>
          <MiniBars data={data.daily} dataKey="leads" name="leads" fmt={num} tableHead="Leads" />
          {!noSpend && (<>
            <h2 style={{ marginTop: 16 }}>Ad spend per day</h2>
            <MiniBars data={data.daily} dataKey="spend" name="spent" fmt={(v) => money(v)} tableHead="Spend" />
          </>)}
        </section>
      </div>

      <section className="eg-card" style={{ marginBottom: 20 }}>
        <div className="roi-table-head">
          <div className="eg-chips" role="tablist">
            <button role="tab" aria-selected={view === 'campaigns'} className={`eg-chip ${view === 'campaigns' ? 'on' : ''}`} onClick={() => setView('campaigns')}>By campaign</button>
            <button role="tab" aria-selected={view === 'sources'} className={`eg-chip ${view === 'sources' ? 'on' : ''}`} onClick={() => setView('sources')}>By source</button>
          </div>
          <label className="eg-label" style={{ flexDirection: 'row', alignItems: 'center', display: 'flex', gap: 6 }}>Sort
            <select className="eg-input" style={{ width: 'auto' }} value={sort} onChange={e => setSort(e.target.value)}>
              <option value="spend">Highest spend</option><option value="leads">Most leads</option><option value="won">Most sales</option>
              <option value="cpl">Cheapest lead</option><option value="roas">Best return</option>
            </select>
          </label>
        </div>
        <div className="roi-table-wrap">
          <table className="roi-table">
            <thead><tr>
              <th>{view === 'campaigns' ? 'Campaign' : 'Source'}</th><th className="n">Spend</th><th className="n">Leads</th><th className="n">Cost / lead</th>
              <th className="n">Contacted</th><th className="n">Qualified</th><th className="n">Won</th><th className="n">Cost / sale</th>
              <th className="n">Revenue</th><th className="n">ROAS</th>
            </tr></thead>
            <tbody>
              {rows.length === 0 && <tr><td colSpan={10} className="eg-empty">No leads or spend in this period.</td></tr>}
              {rows.map(c => (
                <tr key={c.key}>
                  <td><div className="roi-name">{c.label}</div>{c.platformLabel && <div className="roi-muted">{c.platformLabel}</div>}</td>
                  <td className="n">{money(c.spend)}</td><td className="n">{num(c.leads)}</td><td className="n">{money(c.cpl, true)}</td>
                  <td className="n">{pct(c.contactRate)}</td><td className="n">{num(c.qualified)}</td><td className="n">{num(c.won)}</td>
                  <td className="n">{money(c.costPerWon)}</td><td className="n">{money(c.revenue)}</td><td className="n"><RoasBadge v={c.roas} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="eg-card">
        <h2>Team leaderboard</h2>
        <div className="roi-table-wrap">
          <table className="roi-table">
            <thead><tr><th>#</th><th>Person</th><th className="n">Leads</th><th className="n">Replied on time</th><th className="n">Avg. response</th>
              <th className="n">Qualified</th><th className="n">Won</th><th className="n">Conversion</th><th className="n">Revenue</th></tr></thead>
            <tbody>
              {data.leaderboard.length === 0 && <tr><td colSpan={9} className="eg-empty">No leads in this period.</td></tr>}
              {data.leaderboard.map((p, i) => (
                <tr key={p.key}>
                  <td>{p.userId ? i + 1 : ''}</td>
                  <td><div className="roi-name">{p.name}</div>{p.role && <div className="roi-muted">{p.role}</div>}</td>
                  <td className="n">{num(p.leads)}</td><td className="n">{pct(p.onTimeRate)}</td><td className="n">{mins(p.avgResponseMinutes)}</td>
                  <td className="n">{num(p.qualified)}</td><td className="n">{num(p.won)}</td><td className="n">{pct(p.conversionRate)}</td><td className="n">{money(p.revenue)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {dialog === 'spend' && <SpendDialog campaigns={data.campaigns} range={data.range} onClose={() => setDialog(null)} onSaved={reload} />}
      {dialog === 'funnel' && <FunnelDialog onClose={() => setDialog(null)} onSaved={() => reload('Funnel stages saved.')} />}
    </div>
  );
};

export default MarketingROI;
