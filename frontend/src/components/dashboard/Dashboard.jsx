import React, { useState, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import AcquisitionChart from './AcquisitionChart';
import { LeadListPanel, PipelinePanel, SourcePanel, ActivitySnapshot } from './DashboardComponents';
import './Dashboard.css';
import { useMoney } from '../../utils/money';

const API = import.meta.env.VITE_API_URL || 'http://localhost:5050';

// Colour per known status; any custom status a company adds falls back to grey.
const PIPELINE_STAGES = [
  { status: 'New',         color: '#7c6cfc' },
  { status: 'Contacted',   color: '#60a5fa' },
  { status: 'In Progress', color: '#f6a623' },
  { status: 'Qualified',   color: '#f6a623' },
  { status: 'Proposal',    color: '#a78bfa' },
  { status: 'Negotiation', color: '#fb923c' },
  { status: 'Closed',      color: '#22d3a5' },
  { status: 'Won',         color: '#22d3a5' },
  { status: 'Lost',        color: '#f87171' },
];

const Dashboard = () => {
  const money = useMoney();
  const [leads,   setLeads]   = useState([]);
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('7D');
  const { authFetch } = useAuth();

  const fetchLeads = async () => {
    try {
      const r = await authFetch(`${API}/api/leads`);
      // The leads API returns camelCase; dashboard widgets read snake_case.
      if (r.ok) setLeads((await r.json()).map(l => ({ ...l, created_at: l.created_at || l.createdAt, deal_value: l.deal_value ?? l.dealValue ?? 0 })));
    } catch { /* widgets show their empty state */ }
  };

  const fetchSummary = async () => {
    try {
      const r = await authFetch(`${API}/api/analytics/summary`);
      if (r.ok) setSummary(await r.json());
    } catch { /* widgets show their empty state */ }
  };

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- state is only set after the requests resolve
    Promise.all([fetchLeads(), fetchSummary()]).finally(() => setLoading(false));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps -- load once on mount


  // ── Chart data ─────────────────────────────────────────────────────────
  const getChartData = (days) => {
    const result = [];
    for (let i = days - 1; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const dayStr = d.toISOString().slice(0, 10);
      const count  = leads.filter(l => (l.created_at || '').slice(0, 10) === dayStr).length;
      result.push({ label: d.toLocaleDateString('en-US', { weekday: 'short' }), count });
    }
    return result;
  };

  // ── KPI values ─────────────────────────────────────────────────────────
  const totalLeads     = summary?.total     ?? leads.length;
  const newToday       = summary?.newToday  ?? 0;
  const conversionRate = summary ? `${summary.conversionRate}%` : '0%';
  const revenue        = money(summary ? summary.revenue : 0);
  const thisMonth      = summary?.thisMonth ?? 0;
  const trendUp        = summary?.delta != null && summary.delta >= 0;

  // ── Pipeline data from real leads ─────────────────────────────────────
  const known = new Set(PIPELINE_STAGES.map(s => s.status));
  const extra = [...new Set(leads.map(l => l.status).filter(st => st && !known.has(st)))].map(status => ({ status, color: '#94a3b8' }));
  const pipelineData = [...PIPELINE_STAGES, ...extra].map(s => {
    const count = leads.filter(l => l.status === s.status).length;
    const pct   = totalLeads > 0 ? Math.round((count / totalLeads) * 100) : 0;
    return { ...s, count, pct };
  }).filter(s => s.count > 0);

  // ── Source breakdown from real leads ──────────────────────────────────
  const sourceMap = {};
  leads.forEach(l => {
    const k = l.source || 'Unknown';
    sourceMap[k] = (sourceMap[k] || 0) + 1;
  });
  const sourceCounts = Object.entries(sourceMap)
    .map(([source, count]) => ({
      source,
      count,
      pct: Math.round((count / (totalLeads || 1)) * 100),
    }))
    .sort((a, b) => b.count - a.count);

  if (loading) {
    return (
      <div className="db-shell" style={{ alignItems: 'center', justifyContent: 'center' }}>
        <div className="db-loading">
          <div className="db-spinner" />
          Loading dashboard…
        </div>
      </div>
    );
  }

  return (
    <div className="db-shell">

      {/* ── KPI Strip ── */}
      <div className="db-kpi-strip">
        <div className="db-kpi">
          <span className="db-kpi-label">Total Leads</span>
          <span className="db-kpi-val">{totalLeads.toLocaleString()}</span>
          {summary?.delta != null && (
            <span className={`db-kpi-delta ${trendUp ? 'up' : 'dn'}`}>
              {trendUp ? '↑' : '↓'} {Math.abs(summary.delta)}% vs last month
            </span>
          )}
        </div>
        <div className="db-kpi">
          <span className="db-kpi-label">New Today</span>
          <span className="db-kpi-val">{newToday}</span>
        </div>
        <div className="db-kpi">
          <span className="db-kpi-label">Conversion</span>
          <span className="db-kpi-val">{conversionRate}</span>
        </div>
        <div className="db-kpi">
          <span className="db-kpi-label">Revenue</span>
          <span className="db-kpi-val">{revenue}</span>
        </div>
        <div className="db-kpi">
          <span className="db-kpi-label">This Month</span>
          <span className="db-kpi-val">{thisMonth}</span>
        </div>
      </div>

      {/* ── Two-Column Grid ── */}
      <div className="db-grid">

        {/* Left Column */}
        <div className="db-left">

          {/* Chart */}
          <section className="db-section db-section--chart">
            <div className="db-section-hd">
              <span className="db-section-title">Lead Acquisition</span>
              <div className="db-tab-switch">
                {['7D', '30D'].map(t => (
                  <button
                    key={t}
                    className={`db-tab-btn ${activeTab === t ? 'active' : ''}`}
                    onClick={() => setActiveTab(t)}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>
            <AcquisitionChart
              data={getChartData(activeTab === '7D' ? 7 : 30)}
              activeTab={activeTab}
              onTabChange={setActiveTab}
            />
          </section>

          {/* Recent Leads */}
          <section className="db-section db-section--leads">
            <div className="db-section-hd">
              <span className="db-section-title">Recent Leads</span>
              <button className="db-link-btn">View All →</button>
            </div>
            <LeadListPanel leads={leads} />
          </section>

        </div>

        {/* Right Column */}
        <div className="db-right">

          {/* Pipeline */}
          <section className="db-section db-section--pipeline">
            <div className="db-section-hd">
              <span className="db-section-title">Pipeline Stages</span>
              <span className="db-section-count">{totalLeads} total</span>
            </div>
            <PipelinePanel data={pipelineData} />
          </section>

          {/* Source Breakdown */}
          <section className="db-section db-section--sources">
            <div className="db-section-hd">
              <span className="db-section-title">Lead Sources</span>
            </div>
            <SourcePanel data={sourceCounts} />
          </section>

          {/* Activity Snapshot */}
          <section className="db-section db-section--activity">
            <div className="db-section-hd">
              <span className="db-section-title">Activity Snapshot</span>
            </div>
            <ActivitySnapshot leads={leads} />
          </section>

        </div>
      </div>
    </div>
  );
};

export default Dashboard;
