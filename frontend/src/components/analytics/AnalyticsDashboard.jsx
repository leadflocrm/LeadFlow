import React, { useState, useEffect } from 'react';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { useAuth } from '../../context/AuthContext';
import { TrendingUp, TrendingDown } from 'lucide-react';
import AIInsightsWidget from '../ai/AIInsightsWidget';
import PageSkeleton from '../ui/PageSkeleton';
import { CardHead, RankBars } from '../ui/Charts';
import '../engage/engage.css';
import '../ui/Charts.css';
import './AnalyticsDashboard.css';
import { useReducedMotion } from '../../utils/motion';
import { useMoney } from '../../utils/money';
import { tooltipStyle, axisTick, gridStroke } from '../../utils/chartStyle';
import { asArray } from '../../utils/asArray';

const AnalyticsDashboard = () => {
  const reduceMotion = useReducedMotion();
  const money = useMoney();
  const [summary, setSummary] = useState({ total: 0, conversionRate: 0, revenue: 0, funnel: [] });
  const [sources, setSources] = useState([]);
  const [performance, setPerformance] = useState([]);
  const [loading, setLoading] = useState(true);
  const { authFetch } = useAuth();

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    try {
      setLoading(true);
      const [sumRes, srcRes, perfRes] = await Promise.all([
        authFetch('/api/analytics/summary'),
        authFetch('/api/analytics/sources'),
        authFetch('/api/analytics/performance')
      ]);

      if (sumRes.ok) setSummary(await sumRes.json());
      if (srcRes.ok) setSources(asArray(await srcRes.json()));
      if (perfRes.ok) setPerformance(asArray(await perfRes.json()));
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  if (loading) return <PageSkeleton label="Loading analytics" />;

  const sourceTotal = sources.reduce((n, x) => n + (x.value || 0), 0);
  const sourceRows = [...sources]
    .sort((x, y) => (y.value || 0) - (x.value || 0))
    .map(x => ({ label: x.name, value: x.value || 0, note: sourceTotal ? `${Math.round(((x.value || 0) / sourceTotal) * 100)}% of leads` : null }));
  const delta = summary.delta;

  return (
    <div className="eg-page analytics-v2">
      <div className="eg-head">
        <div>
          <h1>Performance analytics</h1>
          <p>How leads move through your pipeline, where they come from, and who works them.</p>
        </div>
      </div>

      <div className="kpi-row an-kpis">
        <div className="eg-stat kpi">
          <div className="k">Total leads</div>
          <div className="v">{Number(summary.total || 0).toLocaleString()}</div>
          <div className={`kpi-delta ${delta == null ? '' : delta >= 0 ? 'good' : 'bad'}`}>
            {delta == null ? 'vs last month' : <>{delta >= 0 ? <TrendingUp size={13} /> : <TrendingDown size={13} />} {Math.abs(delta)}% vs last month</>}
          </div>
        </div>
        <div className="eg-stat kpi">
          <div className="k">Conversion rate</div>
          <div className="v">{summary.conversionRate}%</div>
          <div className="kpi-delta">Leads that closed</div>
        </div>
        <div className="eg-stat kpi">
          <div className="k">Closed revenue</div>
          <div className="v">{money(summary.revenue)}</div>
          <div className="kpi-delta">{summary.total > 0 ? money(summary.revenue / summary.total) : money(0)} per lead</div>
        </div>
      </div>

      <div className="an-grid">
        <section className="eg-card">
          <CardHead title="Conversion funnel" />
          <div className="an-chart" role="img" aria-label="Leads at each pipeline stage">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={summary.funnel} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid vertical={false} stroke={gridStroke} />
                <XAxis dataKey="name" tick={axisTick} tickLine={false} axisLine={false} />
                <YAxis tick={axisTick} tickLine={false} axisLine={false} allowDecimals={false} width={36} />
                <Tooltip cursor={{ fill: 'var(--app-accent2)' }} {...tooltipStyle} formatter={(v) => [Number(v).toLocaleString(), 'Leads']} />
                <Bar isAnimationActive={!reduceMotion} dataKey="value" fill="var(--app-accent)" radius={[4, 4, 0, 0]} maxBarSize={56} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="eg-card">
          <CardHead title="Lead sources" />
          <RankBars rows={sourceRows} empty="No leads yet." />
        </section>
      </div>

      <section className="eg-card an-table-card">
        <CardHead title="Agent performance" />
        <div className="an-table-wrap">
          <table className="an-table">
            <thead>
              <tr><th>Agent</th><th className="num">Leads assigned</th><th>Share of all leads</th></tr>
            </thead>
            <tbody>
              {performance.map((p, i) => {
                const pct = Math.round((p.leads / (summary.total || 1)) * 100);
                return (
                  <tr key={i}>
                    <td>
                      <span className="an-agent">
                        <span className="an-avatar">{(p.name || '?').split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase()}</span>
                        {p.name}
                      </span>
                    </td>
                    <td className="num">{Number(p.leads).toLocaleString()}</td>
                    <td>
                      <div className="an-share">
                        <div className="an-share-track"><div style={{ width: `${Math.min(100, pct)}%` }} /></div>
                        <span>{pct}%</span>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {performance.length === 0 && (
                <tr><td colSpan="3" className="an-empty">No performance data yet.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <AIInsightsWidget />
    </div>
  );
};

export default AnalyticsDashboard;
