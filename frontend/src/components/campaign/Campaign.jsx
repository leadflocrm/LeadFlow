import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { Plus, Rocket, Activity, Users, FilePen, Search, SearchX, LayoutGrid, List, ArrowRight, Megaphone } from 'lucide-react';
import './Campaign.css';
import './workspace.css';
import { asArray } from '../../utils/asArray';

const API = import.meta.env.VITE_API_URL || 'http://localhost:5050';


const STATUS_META = {
  Active:  { dot: '#22c55e', bg: 'rgba(34,197,94,0.1)',  text: '#4ade80' },
  Draft:   { dot: '#a78bfa', bg: 'rgba(167,139,250,0.1)', text: '#c4b5fd' },
  Ended:   { dot: '#6b7280', bg: 'rgba(107,114,128,0.1)', text: '#9ca3af' },
  Paused:  { dot: '#f59e0b', bg: 'rgba(245,158,11,0.1)', text: '#fbbf24' },
};

const FILTER_OPTIONS = ['All', 'Active', 'Draft', 'Ended', 'Paused'];
const ACCENT_COLORS = ['#6366f1', '#22c55e', '#f59e0b', '#ef4444', '#06b6d4', '#a855f7'];

const StatCard = ({ label, value, sub, icon }) => (
  <div className="camp-stat-card">
    <div className="camp-stat-icon">{icon && React.createElement(icon, { size: 18 })}</div>
    <div>
      <p className="camp-stat-value">{value}</p>
      <p className="camp-stat-label">{label}</p>
      {sub && <p className="camp-stat-sub">{sub}</p>}
    </div>
  </div>
);

// Only a name is needed. Leads, team, messages and every other detail are set up inside.
const NewCampaign = ({ onClose, onCreated }) => {
  const { authFetch } = useAuth();
  const toast = useToast();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);
  const create = async (e) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    const r = await authFetch(`${API}/api/campaigns`, { method: 'POST', body: JSON.stringify({ name, description }) });
    setSaving(false);
    if (r.ok) onCreated(r.data); else toast.error(r.data?.message || 'Could not create the campaign');
  };
  return (
    <div className="cw-overlay" onClick={onClose}>
      <form className="cw-modal" onClick={e => e.stopPropagation()} onSubmit={create}>
        <h3>New campaign</h3>
        <label className="cw-field"><span>Name</span>
          <input className="cw-input" autoFocus value={name} onChange={e => setName(e.target.value)} placeholder="e.g. Diwali 2BHK offer" maxLength={200} />
        </label>
        <label className="cw-field"><span>Description (optional)</span>
          <textarea className="cw-textarea" style={{ minHeight: 70 }} rows={3} value={description} onChange={e => setDescription(e.target.value)} placeholder="What is this campaign for?" maxLength={2000} />
        </label>
        <p className="cw-hint" style={{ margin: 0 }}>You'll add leads, assign your team and send email, WhatsApp or SMS from inside the campaign.</p>
        <div className="cw-row" style={{ justifyContent: 'flex-end' }}>
          <button type="button" className="cw-btn" onClick={onClose}>Cancel</button>
          <button type="submit" className="cw-btn cw-btn-primary" disabled={!name.trim() || saving}>{saving ? 'Creating…' : 'Create campaign'}</button>
        </div>
      </form>
    </div>
  );
};

// ── Main Campaign Page ───────────────────────────────────────────────────────
const Campaign = () => {
  const navigate = useNavigate();
  const { authFetch, isAdmin } = useAuth();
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
      if (r.ok) setCampaigns(asArray(d));
    } catch (e) {
      console.error('Failed to load campaigns', e);
    } finally {
      setLoading(false);
    }
  };

  const handleCreated = (newCamp) => navigate(`/app/campaign/${newCamp.id}`);

  const filtered = campaigns.filter(c => {
    const matchFilter = filter === 'All' || c.status === filter;
    const matchSearch = (c.name || '').toLowerCase().includes(search.toLowerCase());
    return matchFilter && matchSearch;
  });

  const activeCnt = campaigns.filter(c => c.status === 'Active').length;
  const totalLeads = campaigns.reduce((a, c) => a + (c.lead_count || 0), 0);

  return (
    <div className="camp-page animate-fade-in">
      {showCreate && <NewCampaign onClose={() => setShowCreate(false)} onCreated={handleCreated} />}

      {/* Header */}
      <div className="camp-page-header">
        <div>
          <h1 className="camp-page-title">Campaigns</h1>
          <p className="camp-page-sub">Launch, track and optimise your marketing operations.</p>
        </div>
        {isAdmin && (
          <button className="btn-primary camp-create-btn" onClick={() => setShowCreate(true)}>
            <Plus size={16} /> New campaign
          </button>
        )}
      </div>

      {/* Stats */}
      <div className="camp-stats-row">
        <StatCard label="Total Campaigns" value={campaigns.length} icon={Rocket} />
        <StatCard label="Active Now" value={activeCnt} icon={Activity} />
        <StatCard label="Total Leads" value={totalLeads.toLocaleString()} sub="across all campaigns" icon={Users} />
        <StatCard label="Drafts" value={campaigns.filter(c => c.status === 'Draft').length} icon={FilePen} />
      </div>

      {/* Toolbar */}
      <div className="camp-toolbar">
        <div className="camp-search-wrap">
          <Search size={15} className="camp-search-icon" />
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
          <button className={`view-btn ${view === 'grid' ? 'active' : ''}`} onClick={() => setView('grid')} title="Grid view" aria-label="Grid view"><LayoutGrid size={16} /></button>
          <button className={`view-btn ${view === 'list' ? 'active' : ''}`} onClick={() => setView('list')} title="List view" aria-label="List view"><List size={16} /></button>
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
                  <span className="camp-card-dates">{camp.start_date ? `${new Date(camp.start_date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}${camp.end_date ? ` – ${new Date(camp.end_date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}` : ''}` : ''}</span>
                  <span className="camp-status-badge" style={{ background: sm.bg, color: sm.text }}>
                    <span className="camp-dot" style={{ background: sm.dot }} />
                    {camp.status}
                  </span>
                </div>
                <h3 className="camp-card-name">{camp.name}</h3>
                {camp.description && <p className="camp-card-dates" style={{ overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical' }}>{camp.description}</p>}
                {camp.source && <p className="camp-card-dates">Auto-adds {camp.source} leads</p>}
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
                    Open <ArrowRight size={13} />
                  </button>
                </div>
              </div>
            );
          })}

          {campaigns.length === 0 && (
            <div className="camp-empty" style={{ gridColumn: '1 / -1', padding: '6rem', background: 'var(--app-surface)', borderRadius: '1rem' }}>
              <span className="camp-empty-icon"><Megaphone size={26} /></span>
              <h3>No campaigns yet</h3>
              <p style={{ color: 'var(--app-muted)' }}>Click "New Campaign" to launch your first one.</p>
              {isAdmin && (<button className="btn-primary" style={{ marginTop: '1.5rem' }} onClick={() => setShowCreate(true)}>
                Create campaign
              </button>)}
            </div>
          )}
          {campaigns.length > 0 && filtered.length === 0 && (
            <div className="camp-empty" style={{ gridColumn: '1 / -1' }}>
              <span className="camp-empty-icon"><SearchX size={24} /></span><p>No campaigns match your search.</p>
            </div>
          )}
        </div>
      )}

      {/* List View */}
      {!loading && view === 'list' && (
        <div className="camp-list-wrap clean-surface">
          <table className="camp-table">
            <thead>
              <tr><th>Campaign</th><th>Status</th><th>Leads</th><th>Created</th><th></th></tr>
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
                    <td>
                      <span className="camp-status-badge" style={{ background: sm.bg, color: sm.text }}>
                        <span className="camp-dot" style={{ background: sm.dot }} />{camp.status}
                      </span>
                    </td>
                    <td>{camp.lead_count || 0}</td>
                    <td>{new Date(camp.created_at).toLocaleDateString()}</td>
                    <td><button className="camp-open-btn" onClick={e => { e.stopPropagation(); navigate(`/app/campaign/${camp.id}`); }}>Open <ArrowRight size={13} /></button></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {campaigns.length === 0 && (
            <div className="camp-empty" style={{ padding: '4rem' }}>
              <span className="camp-empty-icon"><Megaphone size={24} /></span>
              <p>No campaigns yet. Get started!</p>
              {isAdmin && (<button className="btn-primary" style={{ marginTop: '1rem' }} onClick={() => setShowCreate(true)}>
                Create campaign
              </button>)}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default Campaign;
