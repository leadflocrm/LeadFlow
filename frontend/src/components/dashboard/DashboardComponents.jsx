import React from 'react';
import { TrendingUp, TrendingDown } from 'lucide-react';
import { Link } from 'react-router-dom';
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
          <Link key={l.id || l._id || i} to={`/app/leads?lead=${l.id || l._id}`} className="dc-table-row">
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
              <span className="dc-dot" /> {l.status}
            </span>
            <span className="dc-deal-val">
              {money(l.deal_value || 0)}
            </span>
            <span className="dc-time-ago">{timeAgo(l.created_at)}</span>
          </Link>
        );
      })}
      {recent.length === 0 && (
        <p className="dc-empty">No leads yet. Add your first lead to get started.</p>
      )}
    </div>
  );
};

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
            {m.trend === 'up' ? <TrendingUp size={12} /> : <TrendingDown size={12} />} {m.closed}
          </p>
        </div>
      ))}
    </div>
  );
};

// ── Kept for any remaining import compatibility ────────────────────────────
export const MetricsBar     = () => null;
export const PipelineFunnel = () => null;
export const TaskList       = () => null;
