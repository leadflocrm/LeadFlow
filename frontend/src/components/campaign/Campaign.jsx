import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import CampaignWizard from './CampaignWizard';
import './Campaign.css';

const API = import.meta.env.VITE_API_URL || 'http://localhost:5050';


const STATUS_META = {
  Active:  { dot: '#22c55e', bg: 'rgba(34,197,94,0.1)',  text: '#4ade80' },
  Draft:   { dot: '#a78bfa', bg: 'rgba(167,139,250,0.1)', text: '#c4b5fd' },
  Ended:   { dot: '#6b7280', bg: 'rgba(107,114,128,0.1)', text: '#9ca3af' },
  Paused:  { dot: '#f59e0b', bg: 'rgba(245,158,11,0.1)', text: '#fbbf24' },
};

const TYPE_ICON = { WhatsApp: '📱', Email: '✉️', SMS: '💬' };
const FILTER_OPTIONS = ['All', 'Active', 'Draft', 'Ended', 'Paused'];
const ACCENT_COLORS = ['#6366f1', '#22c55e', '#f59e0b', '#ef4444', '#06b6d4', '#a855f7'];

const StatCard = ({ label, value, sub, icon }) => (
  <div className="camp-stat-card">
    <div className="camp-stat-icon">{icon}</div>
    <div>
      <p className="camp-stat-value">{value}</p>
      <p className="camp-stat-label">{label}</p>
      {sub && <p className="camp-stat-sub">{sub}</p>}
    </div>
  </div>
);

// ── Main Campaign Page ───────────────────────────────────────────────────────
const Campaign = () => {
  const navigate = useNavigate();
  const { authFetch } = useAuth();
  const [filter, setFilter] = useState('All');
  const [search, setSearch] = useState('');
  const [view, setView] = useState('grid');
  const [campaigns, setCampaigns] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);

  useEffect(() => {
    loadCampaigns();
  }, []);

  const loadCampaigns = async () => {
    try {
      setLoading(true);
      const r = await authFetch(`${API}/api/campaigns`);
      const d = await r.json();
      if (r.ok) setCampaigns(d);
    } catch (e) {
      console.error('Failed to load campaigns', e);
    } finally {
      setLoading(false);
    }
  };

  const handleCreated = (newCamp) => {
    setCampaigns(prev => [newCamp, ...prev]);
  };

  const filtered = campaigns.filter(c => {
    const matchFilter = filter === 'All' || c.status === filter;
    const matchSearch = (c.name || '').toLowerCase().includes(search.toLowerCase());
    return matchFilter && matchSearch;
  });

  const activeCnt = campaigns.filter(c => c.status === 'Active').length;
  const totalLeads = campaigns.reduce((a, c) => a + (c.lead_count || 0), 0);

  return (
    <div className="camp-page animate-fade-in">
      {showCreate && (
        <CampaignWizard
          onClose={() => setShowCreate(false)}
          onCreated={handleCreated}
          authFetch={authFetch}
        />
      )}

      {/* Header */}
      <div className="camp-page-header">
        <div>
          <h1 className="camp-page-title">Campaigns</h1>
          <p className="camp-page-sub">Launch, track and optimise your marketing operations.</p>
        </div>
        <button className="btn-primary camp-create-btn" onClick={() => setShowCreate(true)}>
          <span>＋</span> New Campaign
        </button>
      </div>

      {/* Stats */}
      <div className="camp-stats-row">
        <StatCard label="Total Campaigns" value={campaigns.length} icon="🚀" />
        <StatCard label="Active Now" value={activeCnt} icon="🟢" />
        <StatCard label="Total Leads" value={totalLeads.toLocaleString()} sub="across all campaigns" icon="👥" />
        <StatCard label="Live" value={campaigns.filter(c => c.status !== 'Draft').length} icon="📊" />
      </div>

      {/* Toolbar */}
      <div className="camp-toolbar">
        <div className="camp-search-wrap">
          <span className="camp-search-icon">🔍</span>
          <input
            type="text"
            className="camp-search"
            placeholder="Search campaigns…"
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
        </div>
        <div className="camp-filters">
          {FILTER_OPTIONS.map(f => (
            <button key={f} className={`camp-filter-btn ${filter === f ? 'active' : ''}`} onClick={() => setFilter(f)}>
              {f}
            </button>
          ))}
        </div>
        <div className="camp-view-toggle">
          <button className={`view-btn ${view === 'grid' ? 'active' : ''}`} onClick={() => setView('grid')} title="Grid view">⊞</button>
          <button className={`view-btn ${view === 'list' ? 'active' : ''}`} onClick={() => setView('list')} title="List view">☰</button>
        </div>
      </div>

      {/* Loading */}
      {loading && (
        <div style={{ textAlign: 'center', padding: '4rem', color: 'var(--app-dim)' }}>
          Loading campaigns…
        </div>
      )}

      {/* Grid View */}
      {!loading && view === 'grid' && (
        <div className="camp-grid">
          {filtered.map((camp, i) => {
            const sm = STATUS_META[camp.status] || STATUS_META.Ended;
            const color = camp.color || ACCENT_COLORS[i % ACCENT_COLORS.length];
            return (
              <div
                key={camp.id}
                className="camp-card"
                style={{ '--accent': color }}
                onClick={() => navigate(`/app/campaign/${camp.id}`)}
              >
                <div className="camp-card-glow" />
                <div className="camp-card-top">
                  <div className="camp-type-chip">
                    <span>{TYPE_ICON[camp.type] || '📢'}</span>
                    <span>{camp.type}</span>
                  </div>
                  <span className="camp-status-badge" style={{ background: sm.bg, color: sm.text }}>
                    <span className="camp-dot" style={{ background: sm.dot }} />
                    {camp.status}
                  </span>
                </div>
                <h3 className="camp-card-name">{camp.name}</h3>
                {camp.source && <p className="camp-card-dates">Source: {camp.source}</p>}
                <div className="camp-card-metrics">
                  <div className="camp-metric">
                    <span className="camp-metric-val">{camp.lead_count || 0}</span>
                    <span className="camp-metric-lbl">Leads</span>
                  </div>
                </div>
                <div className="camp-card-footer">
                  <span className="camp-budget-info" style={{ color: 'var(--app-dim)', fontSize: '12px' }}>
                    {new Date(camp.created_at).toLocaleDateString()}
                  </span>
                  <button className="camp-open-btn" onClick={e => { e.stopPropagation(); navigate(`/app/campaign/${camp.id}`); }}>
                    Open →
                  </button>
                </div>
              </div>
            );
          })}

          {campaigns.length === 0 && (
            <div className="camp-empty" style={{ gridColumn: '1 / -1', padding: '6rem', background: 'var(--app-surface)', borderRadius: '1rem' }}>
              <span style={{ fontSize: '3rem', opacity: 0.5 }}>🚀</span>
              <h3>No campaigns yet</h3>
              <p style={{ color: 'var(--app-muted)' }}>Click "New Campaign" to launch your first one.</p>
              <button className="btn-primary" style={{ marginTop: '1.5rem' }} onClick={() => setShowCreate(true)}>
                + Create Campaign
              </button>
            </div>
          )}
          {campaigns.length > 0 && filtered.length === 0 && (
            <div className="camp-empty" style={{ gridColumn: '1 / -1' }}>
              <span>🔍</span><p>No campaigns match your search.</p>
            </div>
          )}
        </div>
      )}

      {/* List View */}
      {!loading && view === 'list' && (
        <div className="camp-list-wrap clean-surface">
          <table className="camp-table">
            <thead>
              <tr><th>Campaign</th><th>Type</th><th>Status</th><th>Leads</th><th>Created</th><th></th></tr>
            </thead>
            <tbody>
              {filtered.map((camp, i) => {
                const sm = STATUS_META[camp.status] || STATUS_META.Ended;
                const color = camp.color || ACCENT_COLORS[i % ACCENT_COLORS.length];
                return (
                  <tr key={camp.id} className="camp-table-row" onClick={() => navigate(`/app/campaign/${camp.id}`)}>
                    <td className="camp-table-name">
                      <span className="camp-table-dot" style={{ background: color }} />
                      {camp.name}
                    </td>
                    <td><span className="camp-type-chip small">{TYPE_ICON[camp.type] || '📢'} {camp.type}</span></td>
                    <td>
                      <span className="camp-status-badge" style={{ background: sm.bg, color: sm.text }}>
                        <span className="camp-dot" style={{ background: sm.dot }} />{camp.status}
                      </span>
                    </td>
                    <td>{camp.lead_count || 0}</td>
                    <td>{new Date(camp.created_at).toLocaleDateString()}</td>
                    <td><button className="camp-open-btn" onClick={e => { e.stopPropagation(); navigate(`/app/campaign/${camp.id}`); }}>Open →</button></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {campaigns.length === 0 && (
            <div className="camp-empty" style={{ padding: '4rem' }}>
              <span style={{ fontSize: '2rem', opacity: 0.5 }}>🚀</span>
              <p>No campaigns yet. Get started!</p>
              <button className="btn-primary" style={{ marginTop: '1rem' }} onClick={() => setShowCreate(true)}>
                + Create Campaign
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default Campaign;
