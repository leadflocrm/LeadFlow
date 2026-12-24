import { dashboardReport } from '../../utils/dashboardReport';
import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Megaphone } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { LeadListPanel } from './DashboardComponents';
import { CardHead, Kpi, RangeChips, RankBars, TrendChart } from '../ui/Charts';
import PageSkeleton from '../ui/PageSkeleton';
import { formatMoney } from '../../utils/money';
import '../engage/engage.css';
import './Dashboard.css';

const API = import.meta.env.VITE_API_URL || 'http://localhost:5050';
const DAY = 86400000;
const ymd = (t) => new Date(t).toISOString().slice(0, 10);

const greeting = () => {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
};

const Dashboard = () => {
  const { authFetch, user } = useAuth();
  const [days, setDays] = useState(30);
  const [report, setReport] = useState(null); // { now, before }
  const [attempt, retry] = useState(0);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    setReport(null);
    setError('');
    const roi = (from, to, extra = '') => authFetch(`${API}/api/marketing/roi?from=${ymd(from)}&to=${ymd(to)}${extra}`);
    const now = Date.now();
    Promise.all([
      roi(now - (days - 1) * DAY, now, '&dashboard=1'),
      roi(now - (2 * days - 1) * DAY, now - days * DAY).catch(() => null)
    ]).then(async ([a, b]) => {
      if (!alive) return;
      if (!a.ok) return setError('Dashboard unavailable. Check the API and try again.');
      const current = await dashboardReport(a.data, () => authFetch(`${API}/api/leads`));
      if (!alive) return;
      const compare = b?.ok && b.data?.totals && !b.data.truncated && !current.truncated;
      setReport({ now: current, before: compare ? b.data.totals : {} });
      if (current.truncated) setError('Partial report. Choose a shorter date range.');
      else if (!compare) setError('Previous period unavailable. Comparisons are hidden.');
    }).catch(() => alive && setError('Could not reach the server.'));
    return () => { alive = false; };
  }, [authFetch, days, attempt]);

  if (error && !report) return <div className="dash"><div className="eg-page"><p role="alert">{error}</p>
    <button className="eg-btn" onClick={() => retry(n => n + 1)}>Try again</button></div></div>;
  if (!report) return <div className="dash"><PageSkeleton label="Loading dashboard" /></div>;

  const { now: data, before } = report;
  const { recent: leads, statuses, hot } = data;
  const t = data.totals;
  const money = (v, opts) => formatMoney(v, data.currency, opts);
  const short = (v) => money(v, { compact: true, decimals: 1 });

  const newToday = data.daily.at(-1)?.leads ?? 0;
  const funnel = data.funnel.map((f, i) => ({
    label: f.stage, value: f.count,
    note: i && t.leads ? `${Math.round((f.count / t.leads) * 100)}% of leads` : null,
  }));
  const adCampaigns = data.campaigns.filter(c => c.spend > 0).slice(0, 5);

  return (
    <div className="dash">
      <div className="eg-page dash-page">
        <div className="eg-head">
          <div>
            <h1>{greeting()}{user?.name ? `, ${user.name.split(' ')[0]}` : ''}</h1>
            <p>{newToday} new lead{newToday === 1 ? '' : 's'} today (UTC){hot ? ` · ${hot} high-priority new in this period` : ''}</p>
          </div>
          <div className="eg-actions">
            <RangeChips value={days} onChange={setDays} />
            <Link className="eg-btn primary" to="/app/ads/new"><Megaphone size={14} /> Create ad</Link>
          </div>
        </div>
        {error && <p role="alert" className="dash-error">{error}</p>}

        <div className="kpi-row">
          <Kpi label="New leads" value={t.leads.toLocaleString()} now={t.leads} before={before.leads} spark={data.daily} sparkKey="leads" />
          <Kpi label="Sales won" value={t.won.toLocaleString()} now={t.won} before={before.won} spark={data.daily} sparkKey="won" />
          <Kpi label="Revenue" value={money(t.revenue, { compact: true, decimals: 2 })} now={t.revenue} before={before.revenue} />
          <Kpi label="Ad spend" value={money(t.spend)} now={t.spend} before={before.spend} better={null} spark={data.daily} sparkKey="spend" />
          <Kpi label="Cost per lead" value={money(t.cpl)} now={t.cpl} before={before.cpl} better="down" />
        </div>

        <div className="dash-grid">
          <TrendChart title="Leads per day" total={`${t.leads.toLocaleString()} leads`} data={data.daily} dataKey="leads" name="leads" kind="area" height={240} />
          <section className="eg-card">
            <CardHead title="Sales funnel" to="/app/roi" linkText="Full report" />
            <RankBars rows={funnel} />
          </section>

          <TrendChart title="Ad spend per day" total={money(t.spend)} data={data.daily} dataKey="spend" name="spent" fmt={(v) => money(v)} axisFmt={short} />
          <section className="eg-card">
            <CardHead title="Top ad campaigns" to="/app/ads" linkText="Manage ads" />
            {adCampaigns.length ? (
              <RankBars rows={adCampaigns.map(c => ({ label: c.label, value: c.spend, text: money(c.spend), note: `${c.leads} leads · ${money(c.cpl)} per lead · ${c.won} won` }))} />
            ) : (
              <div className="eg-empty">No ad spend in this period.<br /><Link className="ch-link" to="/app/ads">Set up Facebook & Instagram ads</Link></div>
            )}
          </section>

          <section className="eg-card dash-leads">
            <CardHead title="Recent leads" to="/app/leads" />
            <LeadListPanel leads={leads} />
          </section>
          <div className="dash-stack">
            <section className="eg-card">
              <CardHead title="Where leads come from" />
              <RankBars rows={data.sources.slice(0, 6).map(s => ({ label: s.label, value: s.leads }))} />
            </section>
            <section className="eg-card">
              <CardHead title="Leads by status" />
              <RankBars rows={statuses} empty="No leads yet." />
            </section>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Dashboard;
