import React, { useState, useEffect } from 'react';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  PieChart, Pie, Cell, Legend
} from 'recharts';
import { useAuth } from '../../context/AuthContext';
import AIInsightsWidget from '../ai/AIInsightsWidget';
import './AnalyticsDashboard.css';
import { useReducedMotion } from '../../utils/motion';
import { useMoney } from '../../utils/money';
import { tooltipStyle, axisTick, gridStroke } from '../../utils/chartStyle';

const COLORS = ['#4361ee', '#3f37c9', '#4895ef', '#4cc9f0', '#f72585'];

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
      if (srcRes.ok) setSources(await srcRes.json());
      if (perfRes.ok) setPerformance(await perfRes.json());
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  if (loading) return <div className="loading-state">Analyzing data...</div>;

  return (
    <div className="analytics-page animate-fade-in">
      <div className="analytics-header">
        <h1 className="page-title">Performance Analytics</h1>
        <p className="page-subtitle">Real-time insights into your lead conversion pipeline.</p>
      </div>

      <div className="kpi-grid">
        <div className="kpi-card">
          <span className="kpi-label">Total Leads</span>
          <h2 className="kpi-value">{summary.total}</h2>
          <span className={`kpi-trend ${summary.delta != null ? (summary.delta >= 0 ? 'positive' : 'negative') : ''}`}>
            {summary.delta != null
              ? `${summary.delta >= 0 ? '↑' : '↓'} ${Math.abs(summary.delta)}% vs last month`
              : 'vs last month'}
          </span>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">Conversion Rate</span>
          <h2 className="kpi-value">{summary.conversionRate}%</h2>
          <span className="kpi-trend">System Average</span>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">Closed Revenue</span>
          <h2 className="kpi-value">{money(summary.revenue)}</h2>
          <span className="kpi-trend positive">{summary.total > 0 ? money(summary.revenue / summary.total) : money(0)} per lead</span>
        </div>
      </div>

      <div className="charts-grid">
        <div className="chart-container" style={{ height: '400px' }}>
          <h3>Conversion Funnel</h3>
          <div style={{ width: '100%', height: '300px' }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={summary.funnel}>
                <CartesianGrid vertical={false} stroke={gridStroke} />
                <XAxis dataKey="name" tick={axisTick} tickLine={false} axisLine={false} />
                <YAxis tick={axisTick} tickLine={false} axisLine={false} allowDecimals={false} width={36} />
                <Tooltip cursor={{ fill: 'var(--app-accent2)' }} {...tooltipStyle} formatter={(v) => [v, 'Leads']}
                />
                <Bar isAnimationActive={!reduceMotion} dataKey="value" fill="#4f6ef7" radius={[4, 4, 0, 0]} maxBarSize={48} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="chart-container" style={{ height: '400px' }}>
          <h3>Lead Sources</h3>
          <div style={{ width: '100%', height: '300px' }}>
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie isAnimationActive={!reduceMotion}
                  data={sources}
                  cx="50%"
                  cy="50%"
                  innerRadius={60}
                  outerRadius={80}
                  paddingAngle={5}
                  dataKey="value"
                >
                  {sources.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip {...tooltipStyle} />
                <Legend iconType="circle" iconSize={8} formatter={(value) => <span style={{ color: 'var(--app-text)', fontSize: 12 }}>{value}</span>} />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      <div className="performance-section">
        <h3>Agent Performance</h3>
        <div className="performance-table">
          <table>
            <thead>
              <tr>
                <th>Agent Name</th>
                <th>Leads Assigned</th>
                <th>Contribution</th>
              </tr>
            </thead>
            <tbody>
              {performance.map((p, i) => (
                <tr key={i}>
                  <td>{p.name}</td>
                  <td>{p.leads}</td>
                  <td>
                    <div className="contribution-bar">
                      <div 
                        className="contribution-fill" 
                        style={{ width: `${(p.leads / (summary.total || 1)) * 100}%` }}
                      />
                    </div>
                  </td>
                </tr>
              ))}
              {performance.length === 0 && (
                <tr>
                  <td colSpan="3" className="empty-text">No performance data yet.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
      {/* AI Insights Widget (admin only) */}
      <AIInsightsWidget />
    </div>
  );
};

export default AnalyticsDashboard;
