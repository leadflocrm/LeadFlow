import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { AreaChart, Area, BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts';
import { BarChart3, Table2, TrendingUp, TrendingDown } from 'lucide-react';
import { useReducedMotion } from '../../utils/motion';
import './Charts.css';

// Dates arrive as YYYY-MM-DD; reading them as local time keeps them on the right day everywhere.
const dayLabel = (d) => new Date(`${d}T00:00:00`).toLocaleDateString([], { day: 'numeric', month: 'short' });

const Tip = ({ active, payload, label, fmt, name }) => (active && payload?.length ? (
  <div className="ch-tip"><span>{dayLabel(label)}</span><strong>{fmt(payload[0].value)}</strong> {name}</div>
) : null);

// One measure over time. Two measures with different units get two charts, never two axes.
export const TrendChart = ({ title, total, data, dataKey, name, fmt = (v) => v, axisFmt = fmt, kind = 'bar', height = 210 }) => {
  const still = useReducedMotion();
  const [table, setTable] = useState(false);
  const axes = (
    <>
      <CartesianGrid vertical={false} stroke="var(--app-border)" />
      <XAxis dataKey="date" tickFormatter={dayLabel} tick={{ fontSize: 11, fill: 'var(--app-muted)' }} axisLine={false} tickLine={false} minTickGap={28} />
      <YAxis tick={{ fontSize: 11, fill: 'var(--app-muted)' }} axisLine={false} tickLine={false} width={46} tickFormatter={axisFmt} allowDecimals={false} tickCount={4} />
    </>
  );
  const margin = { top: 8, right: 8, bottom: 0, left: 0 };
  return (
    <section className="eg-card ch-card">
      <header className="ch-head">
        <div><h2>{title}</h2>{total != null && <p className="ch-total">{total}</p>}</div>
        <button className="eg-btn ghost" onClick={() => setTable(t => !t)} aria-pressed={table} aria-label={table ? `Show ${title} as chart` : `Show ${title} as table`}>
          {table ? <BarChart3 size={15} /> : <Table2 size={15} />}
        </button>
      </header>
      {table ? (
        <div className="ch-table" style={{ height }}>
          <table><thead><tr><th>Date</th><th>{title}</th></tr></thead>
            <tbody>{[...data].reverse().map(d => <tr key={d.date}><td>{dayLabel(d.date)}</td><td>{fmt(d[dataKey] || 0)}</td></tr>)}</tbody></table>
        </div>
      ) : !data.some(d => d[dataKey]) ? (
        <div className="ch-empty" style={{ height }}>Nothing recorded in this period yet.</div>
      ) : (
        <div style={{ width: '100%', height }}>
          <ResponsiveContainer>
            {kind === 'area' ? (
              <AreaChart data={data} margin={margin}>
                {axes}
                <Tooltip content={<Tip fmt={fmt} name={name} />} cursor={{ stroke: 'var(--app-border-strong)' }} />
                <Area isAnimationActive={!still} type="monotone" dataKey={dataKey} stroke="var(--app-accent)" strokeWidth={2} fill="var(--app-accent)" fillOpacity={0.12}
                  dot={false} activeDot={{ r: 4, stroke: 'var(--app-surface)', strokeWidth: 2 }} />
              </AreaChart>
            ) : (
              <BarChart data={data} margin={margin} barCategoryGap={2}>
                {axes}
                <Tooltip content={<Tip fmt={fmt} name={name} />} cursor={{ fill: 'var(--app-accent2)' }} />
                <Bar isAnimationActive={!still} dataKey={dataKey} fill="var(--app-accent)" radius={[4, 4, 0, 0]} maxBarSize={18} />
              </BarChart>
            )}
          </ResponsiveContainer>
        </div>
      )}
    </section>
  );
};

// Change against the previous period. `better`: which direction is good news ('up' | 'down' | null = neutral).
export const Kpi = ({ label, value, now, before, better = 'up', spark, sparkKey }) => {
  const still = useReducedMotion();
  const change = now != null && before ? Math.round(((now - before) / before) * 100) : null;
  const tone = !change || !better ? '' : (change > 0) === (better === 'up') ? 'good' : 'bad';
  return (
    <div className="eg-stat kpi">
      <div className="k">{label}</div>
      <div className="v">{value}</div>
      <div className={`kpi-delta ${tone}`}>
        {change == null ? 'No earlier data' : change === 0 ? 'Same as before' : <>{change > 0 ? <TrendingUp size={13} /> : <TrendingDown size={13} />} {Math.abs(change)}% vs previous</>}
      </div>
      {spark?.some(d => d[sparkKey]) && (
        <div className="kpi-spark" aria-hidden="true">
          <ResponsiveContainer>
            <AreaChart data={spark} margin={{ top: 2, right: 0, bottom: 0, left: 0 }}>
              <Area isAnimationActive={!still} type="monotone" dataKey={sparkKey} stroke="var(--app-accent)" strokeWidth={1.5} fill="var(--app-accent)" fillOpacity={0.1} dot={false} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
};

// Ranked horizontal bars: one hue, value always written next to the bar.
export const RankBars = ({ rows, empty = 'No data in this period yet.' }) => {
  const max = Math.max(1, ...rows.map(r => r.value));
  if (!rows.length) return <p className="eg-empty">{empty}</p>;
  return rows.map(r => (
    <div className="rb" key={r.label}>
      <div className="rb-top"><span>{r.label}</span><strong>{r.text ?? r.value.toLocaleString()}</strong></div>
      <div className="rb-track"><div style={{ width: `${r.value ? Math.max(2, (r.value / max) * 100) : 0}%` }} /></div>
      {r.note && <div className="rb-note">{r.note}</div>}
    </div>
  ));
};

export const CardHead = ({ title, to, linkText = 'View all' }) => (
  <header className="ch-head"><h2>{title}</h2>{to && <Link className="ch-link" to={to}>{linkText}</Link>}</header>
);

export const RangeChips = ({ value, onChange }) => (
  <div className="eg-chips" role="group" aria-label="Date range">
    {[7, 30, 90].map(d => <button key={d} type="button" className={`eg-chip ${value === d ? 'on' : ''}`} aria-pressed={value === d} onClick={() => onChange(d)}>{d} days</button>)}
  </div>
);
