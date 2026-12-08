import React, { useState } from 'react';
import './DashboardComponents.css';
import { useMoney } from '../../utils/money';

// ── Helpers ────────────────────────────────────────────────────────────────
const timeAgo = (iso) => {
  if (!iso) return '—';
  const diff = Date.now() - new Date(iso).getTime();
  const m = Math.floor(diff / 60000);
  if (m < 1)  return 'just now';
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
};

const PRIORITY_COLOR = {
  high:   '#22d3a5',
  medium: '#f6a623',
  low:    '#7c6cfc',
};

const STATUS_COLOR = {
  Won:         '#22d3a5',
  Lost:        '#f87171',
  New:         '#7c6cfc',
  Contacted:   '#60a5fa',
  Qualified:   '#f6a623',
  Proposal:    '#a78bfa',
  Negotiation: '#fb923c',
  'In Progress': '#f6a623',
  Closed:      '#22d3a5',
};

// ── Lead List Panel ────────────────────────────────────────────────────────
export const LeadListPanel = ({ leads = [] }) => {
  const money = useMoney();
  const recent = [...leads]
    .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
    .slice(0, 10);

  return (
    <div className="dc-leads-table">
      <div className="dc-table-head">
        <span>Name</span>
        <span>Source</span>
        <span>Status</span>
        <span>Value</span>
        <span>When</span>
      </div>
      {recent.map((l, i) => {
        const priColor = PRIORITY_COLOR[l.priority] || '#7c6cfc';
        const stColor  = STATUS_COLOR[l.status]    || '#6b6b96';
        return (
          <div key={i} className="dc-table-row">
            <div className="dc-row-name">
              <div
                className="dc-avatar-xs"
                style={{ background: `${priColor}18`, color: priColor }}
              >
                {(l.name || '??').slice(0, 2).toUpperCase()}
              </div>
              <span className="dc-name-text">{l.name}</span>
            </div>
            <span className="dc-source-chip">{l.source || '—'}</span>
            <span className="dc-status-dot" style={{ color: stColor }}>
              ● {l.status}
            </span>
            <span className="dc-deal-val">
              {money(l.deal_value || 0)}
            </span>
            <span className="dc-time-ago">{timeAgo(l.created_at)}</span>
          </div>
        );
      })}
      {recent.length === 0 && (
        <p className="dc-empty">No leads yet. Add your first lead to get started.</p>
      )}
    </div>
  );
};

// ── Pipeline Panel — real data passed from Dashboard ───────────────────────
export const PipelinePanel = ({ data = [] }) => (
  <div className="dc-pipeline">
    {data.map((s, i) => (
      <div key={i} className="dc-pipe-row">
        <span className="dc-pipe-label">{s.status}</span>
        <div className="dc-pipe-track">
          <div
            className="dc-pipe-fill"
            style={{ width: `${s.pct}%`, background: s.color }}
          />
        </div>
        <span className="dc-pipe-count">{s.count}</span>
        <span className="dc-pipe-pct">{s.pct}%</span>
      </div>
    ))}
    {data.length === 0 && (
      <p className="dc-empty">No leads in pipeline yet.</p>
    )}
  </div>
);

// ── Source Panel — real data passed from Dashboard ─────────────────────────
export const SourcePanel = ({ data = [] }) => (
  <div className="dc-sources">
    {data.slice(0, 8).map((s, i) => (
      <div key={i} className="dc-src-row">
        <span className="dc-src-name">{s.source}</span>
        <div className="dc-src-track">
          <div className="dc-src-fill" style={{ width: `${s.pct}%` }} />
        </div>
        <span className="dc-src-count">{s.count}</span>
      </div>
    ))}
    {data.length === 0 && (
      <p className="dc-empty">No source data yet.</p>
    )}
  </div>
);

// ── Team Performance — mock data (no team API yet) ────────────────────────
export const TeamPerformance = () => {
  const data = [
    { name: 'Vikram Singh', leads: 82, closed: 24, trend: 'up' },
    { name: 'Ananya Rao',   leads: 68, closed: 18, trend: 'up' },
    { name: 'Karthik N',   leads: 52, closed: 12, trend: 'up' },
    { name: 'Meera Joshi', leads: 41, closed:  9, trend: 'down' },
  ];
  return (
    <div className="dc-team-table">
      {data.map((m, i) => (
        <div key={i} className="dc-team-row">
          <span className="dc-rank">{i + 1}</span>
          <div className="dc-avatar-sm">{m.name[0]}</div>
          <div className="dc-info">
            <p className="dc-name">{m.name}</p>
            <p className="dc-sub">{m.leads} leads</p>
          </div>
          <div className="dc-bar-wrap">
            <div
              className="dc-bar-fill"
              style={{ width: `${Math.round((m.closed / 30) * 100)}%` }}
            />
          </div>
          <p className={`dc-trend ${m.trend}`}>
            {m.trend === 'up' ? '↑' : '↓'} {m.closed}
          </p>
        </div>
      ))}
    </div>
  );
};

// ── Activity Snapshot — real computed metrics from leads ───────────────────
export const ActivitySnapshot = ({ leads = [] }) => {
  const money = useMoney();
  const [weekAgo] = useState(() => Date.now() - 7 * 24 * 60 * 60 * 1000);

  const wonTotal    = leads.filter(l => ['Won', 'Closed'].includes(l.status)).length;
  const wonThisWeek = leads.filter(l => ['Won', 'Closed'].includes(l.status) && new Date(l.created_at).getTime() > weekAgo).length;
  const hotActive   = leads.filter(l => l.priority === 'high' && !['Won', 'Closed', 'Lost'].includes(l.status)).length;

  const dealsWithValue = leads.filter(l => (l.deal_value || 0) > 0);
  const avgDeal = dealsWithValue.length > 0
    ? Math.round(dealsWithValue.reduce((s, l) => s + (l.deal_value || 0), 0) / dealsWithValue.length)
    : 0;

  return (
    <div className="db-activity-strip">
      <div className="db-activity-cell">
        <span className="db-activity-label">Won Total</span>
        <span className="db-activity-val">{wonTotal}</span>
        <span className="db-activity-sub">{wonThisWeek} this week</span>
      </div>
      <div className="db-activity-cell">
        <span className="db-activity-label">Hot &amp; Active</span>
        <span className="db-activity-val">{hotActive}</span>
        <span className="db-activity-sub">High priority leads</span>
      </div>
      <div className="db-activity-cell">
        <span className="db-activity-label">Avg Deal Value</span>
        <span className="db-activity-val">{money(avgDeal)}</span>
        <span className="db-activity-sub">across all leads</span>
      </div>
    </div>
  );
};

// ── Kept for any remaining import compatibility ────────────────────────────
export const MetricsBar     = () => null;
export const PipelineFunnel = () => null;
export const TaskList       = () => null;
