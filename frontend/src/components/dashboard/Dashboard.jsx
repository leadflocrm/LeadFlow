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
  const [leads, setLeads] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    const roi = (from, to) => authFetch(`${API}/api/marketing/roi?from=${ymd(from)}&to=${ymd(to)}`);
    const now = Date.now();
    Promise.all([roi(now - (days - 1) * DAY, now), roi(now - (2 * days - 1) * DAY, now - days * DAY)]).then(([a, b]) => {
      if (!alive) return;
      if (!a.ok) return setError(a.data?.message || 'Could not load your numbers.');
      setError('');
      setReport({ now: a.data, before: b.ok ? b.data.totals : {} });
    }).catch(() => alive && setError('Could not reach the server. Check that it is running, then reload.'));
    return () => { alive = false; };
  }, [authFetch, days]);

  useEffect(() => {
    let alive = true;
    // The leads API returns camelCase; the lead list reads snake_case.
    authFetch(`${API}/api/leads`).then(r => {
      if (alive) setLeads(r.ok ? r.data.map(l => ({ ...l, created_at: l.created_at || l.createdAt, deal_value: l.deal_value ?? l.dealValue ?? 0 })) : []);
    }).catch(() => alive && setLeads([]));
    return () => { alive = false; };
  }, [authFetch]);

  if (error && !report) return <div className="dash"><div className="eg-page"><p role="alert">{error}</p></div></div>;
  if (!report || !leads) return <div className="dash"><PageSkeleton label="Loading dashboard" /></div>;

  const { now: data, before } = report;
  const t = data.totals;
  const money = (v, opts) => formatMoney(v, data.currency, opts);
  const short = (v) => money(v, { compact: true, decimals: 1 });

  const today = new Date().toDateString();
  const newToday = leads.filter(l => new Date(l.created_at).toDateString() === today).length;
  const hot = leads.filter(l => l.priority === 'high' && l.status === 'New').length;

  const statuses = Object.entries(leads.reduce((m, l) => ({ ...m, [l.status || 'New']: (m[l.status || 'New'] || 0) + 1 }), {}))
    .map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value);
  const funnel = data.funnel.map((f, i) => ({
    label: f.stage, value: f.count,
    note: i && data.funnel[i - 1].count ? `${Math.round((f.count / data.funnel[i - 1].count) * 100)}% of ${data.funnel[i - 1].stage.toLowerCase()}` : null,
  }));
  const adCampaigns = data.campaigns.filter(c => c.spend > 0).slice(0, 5);

  return (
    <div className="dash">
      <div className="eg-page dash-page">
        <div className="eg-head">
          <div>
            <h1>{greeting()}{user?.name ? `, ${user.name.split(' ')[0]}` : ''}</h1>
            <p>{newToday} new lead{newToday === 1 ? '' : 's'} today{hot ? ` · ${hot} high-priority not contacted yet` : ''}</p>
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
              <CardHead title="All leads by status" />
              <RankBars rows={statuses} empty="No leads yet." />
            </section>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Dashboard;
