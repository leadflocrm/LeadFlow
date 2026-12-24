import React, { useEffect, useState } from 'react';
import { Download, RefreshCw } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { formatMoney } from '../../utils/money';
import AIInsightsWidget from '../ai/AIInsightsWidget';
import PageSkeleton from '../ui/PageSkeleton';
import { CardHead, RangeChips, RankBars, TrendChart } from '../ui/Charts';
import '../engage/engage.css';
import '../ui/Charts.css';
import './AnalyticsDashboard.css';

function exportDaily({ daily, range }) {
  const rows = daily.map(d => [d.date, Number(d.leads), Number(d.won)].join(','));
  const url = URL.createObjectURL(new Blob([['Created (UTC),Leads,Won', ...rows].join('\r\n')], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `leadflow-${range.from}-${range.to}.csv`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function AnalyticsDashboard() {
  const { authFetch } = useAuth();
  const [days, setDays] = useState(30);
  const [reload, refresh] = useState(0);
  const [report, setReport] = useState(null);
  const [failed, setFailed] = useState(false);
  const [sort, setSort] = useState('won');

  useEffect(() => {
    let active = true;
    setFailed(false);
    setReport(null);
    const now = Date.now();
    const date = offset => new Date(now - offset * 86400000).toISOString().slice(0, 10);
    authFetch(`/api/marketing/roi?from=${date(days - 1)}&to=${date(0)}`).then(({ ok, data }) => {
      if (!active) return;
      if (!ok || !data?.totals || !data.range || !['daily','leaderboard','sources','funnel'].every(k => Array.isArray(data[k]))) {
        setFailed(true);
      } else setReport(data);
    }).catch(() => active && setFailed(true));
    return () => { active = false; };
  }, [authFetch, days, reload]);

  const retry = () => refresh(n => n + 1);
  if (failed) return <section className="eg-page"><p role="alert">Could not load analytics. Check your connection and permissions.</p>
    <button className="eg-btn" onClick={retry}>Try again</button></section>;
  if (!report) return <PageSkeleton label="Loading analytics" />;

  const { daily, totals: t, sources, leaderboard, funnel, range, currency } = report;
  const percent = (n, total) => total ? (100 * n / total).toFixed(1) + '%' : '—';
  const money = n => formatMoney(n, currency);
  const team = [...leaderboard].sort((a, b) => b[sort] - a[sort]);
  return (
    <div className="eg-page analytics-v2">
      <div className="eg-head">
        <div><h1>Performance analytics</h1>
          <p>Leads created {range.from} to {range.to} (UTC) and their current outcomes.</p>
        </div>
        <div className="eg-actions">
          <RangeChips value={days} onChange={setDays} />
          <button className="eg-btn" onClick={retry} aria-label="Refresh report"><RefreshCw size={15} /></button>
          <button className="eg-btn primary" disabled={report.truncated} onClick={() => exportDaily(report)}><Download size={15} /> Daily CSV</button>
        </div>
      </div>
      {report.truncated && <p role="alert">Partial results. Select a shorter period before exporting.</p>}
      <div className="kpi-row an-kpis">
        {[
          ['New leads', t.leads.toLocaleString(), t.contacted + ' contacted'],
          ['Win rate', percent(t.won, t.leads), t.won + ' won'],
          ['Won revenue', money(t.revenue), t.won ? money(t.revenue / t.won) + ' per win' : 'No wins yet']
        ].map(([title, value, detail]) => <div className="eg-stat kpi" key={title}>
          <div className="k">{title}</div><div className="v">{value}</div><div className="kpi-delta">{detail}</div>
        </div>)}
      </div>
      <div className="an-grid">
        <TrendChart title="Leads per day" data={daily} dataKey="leads" name="leads" kind="area" />
        <TrendChart title="Wins by lead creation date" data={daily} dataKey="won" name="won" />
        <section className="eg-card">
          <CardHead title="Sales funnel" />
          <RankBars rows={funnel.map(f => ({ label: f.stage, value: f.count, note: t.leads ? percent(f.count, t.leads) + ' of leads' : null }))} />
        </section>
        <section className="eg-card">
          <CardHead title="Lead sources" />
          <RankBars rows={sources.map(s => ({ label: s.label, value: s.leads, note: s.won + ' won' }))} />
        </section>
      </div>
      <section className="eg-card an-table-card">
        <div className="an-team-head"><h2>Agent performance</h2>
          <label>Sort by <select className="eg-btn" value={sort} onChange={e => setSort(e.target.value)}>
            <option value="won">Wins</option><option value="leads">Leads</option><option value="revenue">Revenue</option>
          </select></label>
        </div>
        <div className="an-table-wrap" tabIndex={0} role="region" aria-label="Agent performance">
          <table className="an-table">
            <thead><tr><th>Agent</th>{['Leads','Won','Win rate','Revenue'].map(k => <th key={k} className="num">{k}</th>)}</tr></thead>
            <tbody>{team.map(p => <tr key={p.key}>
              <td>{p.name}</td><td className="num">{p.leads}</td><td className="num">{p.won}</td>
              <td className="num">{percent(p.won, p.leads)}</td><td className="num">{money(p.revenue)}</td>
            </tr>)}
            {!team.length && <tr><td className="an-empty" colSpan="5">No leads in this period.</td></tr>}</tbody>
          </table>
        </div>
      </section>
      <AIInsightsWidget />
    </div>
  );
}
