import React, { useState, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useMoney } from '../../utils/money';
import { X, Users, Sparkles, Zap, CheckCircle2, Search, SearchX, Building2, Wallet, CalendarDays, MessageCircle, StickyNote } from 'lucide-react';
import './EmployeeDashboard.css';
import { Link } from 'react-router-dom';

const API = import.meta.env.VITE_API_URL || 'http://localhost:5050';

const EmployeeDashboard = () => {
  const { user, authFetch } = useAuth();
  const money = useMoney();
  const [leads, setLeads] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [loadError, setLoadError] = useState(false);
  const [statusFilter, setStatusFilter] = useState('All');
  const [search, setSearch] = useState('');
  const [updatingId, setUpdatingId] = useState(null);

  const STATUSES = [...new Set(['All', 'New', 'Contacted', 'In Progress', 'Closed', 'Lost', ...leads.map(l => l.status)])];
  const STATUS_COLORS = {
    New: '#3B82F6', Contacted: '#8B5CF6', 'In Progress': '#F59E0B', Closed: '#10B981', Lost: '#EF4444'
  };

  const [attempt, retry] = useState(0);
  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError(false);
    setError('');
    setLeads([]);
    authFetch(`${API}/api/leads?assignedTo=me`).then(async r => {
      if (!r.ok) throw new Error();
      const rows = await r.json();
      if (!Array.isArray(rows)) throw new Error();
      if (active) setLeads(rows.filter(l => l.assigned_to === user.id).map(l =>
        ({ ...l, _id: l._id || l.id, status: l.status || 'New' })));
    }).catch(() => { if (active) setLoadError(true); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [authFetch, user.id, attempt]);

  const updateStatus = async (id, status) => {
    setUpdatingId(id);
    setError('');
    try {
      const r = await authFetch(`${API}/api/leads/${id}`, {
        method: 'PATCH', body: JSON.stringify({ status })
      });
      if (!r.ok) throw new Error(r.data?.message || 'Status change failed. Try again.');
      setLeads(prev => prev.map(l => l._id === id ? { ...l, status } : l));
    } catch (e) { setError(e.message || 'Could not save the new status.'); }
    finally { setUpdatingId(null); }
  };

  // Derived
  const filtered = leads.filter(l => {
    const matchStatus = statusFilter === 'All' || l.status === statusFilter;
    const matchSearch = [l.name, l.email, l.phone].some(v => String(v || '').toLowerCase().includes(search.trim().toLowerCase()));
    return matchStatus && matchSearch;
  });

  const stats = [
    { label: 'My Leads', value: leads.length, icon: Users, color: '#3B82F6' },
    { label: 'New', value: leads.filter(l => l.status === 'New').length, icon: Sparkles, color: '#8B5CF6' },
    { label: 'In Progress', value: leads.filter(l => l.status === 'In Progress').length, icon: Zap, color: '#F59E0B' },
    { label: 'Closed', value: leads.filter(l => l.status === 'Closed').length, icon: CheckCircle2, color: '#10B981' },
  ];

  const initials = n => n ? n.split(' ').map(w => w[0]).join('').toUpperCase().slice(0,2) : '?';

  return (
    <div className="emp-page">
      {/* Welcome Header */}
      <div className="emp-header">
        <div>
          <h1 className="emp-title">Hi, {user?.name?.split(' ')[0]}</h1>
          <p className="emp-sub">Your assigned leads across all campaigns.</p>
        </div>
        <Link className="emp-badge" to="/app/today">
          <span className="emp-role-dot" />
          My day
        </Link>
      </div>

      {/* Stats Row */}
      <div className="emp-stats">
        {stats.map(s => (
          <div className="emp-stat-card" key={s.label} style={{ '--accent': s.color }}>
            <div className="emp-stat-icon"><s.icon size={20} /></div>
            <div className="emp-stat-body">
              <p className="emp-stat-value">{loading || loadError ? '—' : s.value}</p>
              <p className="emp-stat-label">{s.label}</p>
            </div>
          </div>
        ))}
      </div>

      {/* Toolbar */}
      <div className="emp-toolbar">
        <div className="emp-search-wrap">
          <Search size={16} className="emp-search-icon" />
          <input
            className="emp-search"
            placeholder="Search name, email or phone…"
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
          {search && <button className="emp-clear" onClick={() => setSearch('')} aria-label="Clear search"><X size={14} /></button>}
        </div>
        <div className="emp-status-filters">
          {STATUSES.map(s => (
            <button
              key={s}
              className={`emp-filter-btn ${statusFilter === s ? 'active' : ''}`}
              onClick={() => setStatusFilter(s)}
              style={statusFilter === s && s !== 'All' ? { background: STATUS_COLORS[s] + '22', borderColor: STATUS_COLORS[s], color: STATUS_COLORS[s] } : {}}
            >
              {s}
            </button>
          ))}
        </div>
      </div>

      {error && <p className="emp-notice" role="alert">{error}</p>}
      {loadError && <div className="emp-notice" role="alert">Could not load your assignments. <button onClick={() => retry(n => n+1)}>Try again</button></div>}
      {loading ? (
        <div className="emp-skeleton-grid">
          {[1,2,3,4,5,6].map(i => <div key={i} className="emp-skeleton-card" />)}
        </div>
      ) : loadError ? null : filtered.length === 0 ? (
        <div className="emp-empty">
          <SearchX size={28} className="emp-empty-icon" />
          <p>{leads.length ? 'No matches. Try a different search or stage.' : 'No leads assigned to you yet.'}</p>
        </div>
      ) : (
        <div className="emp-lead-grid">
          {filtered.map(lead => (
            <div className="emp-lead-card" key={lead._id}>
              {/* Card Header */}
              <div className="emp-lead-card-header">
                <div className="emp-lead-avatar" style={{ background: STATUS_COLORS[lead.status] + '22', color: STATUS_COLORS[lead.status] }}>
                  {initials(lead.name)}
                </div>
                <div className="emp-lead-info">
                  <Link className="emp-lead-name" to={`/app/leads?lead=${lead._id}`}>{lead.name || 'Unnamed lead'}</Link>
                  <p className="emp-lead-email">{lead.email || lead.phone || 'No contact details'}</p>
                </div>
                <span className="emp-source-chip">{lead.source}</span>
              </div>

              {/* Details */}
              <div className="emp-lead-details">
                {lead.companyName && (
                  <div className="emp-detail-row">
                    <Building2 size={14} />
                    <span>{lead.companyName}</span>
                  </div>
                )}
                {lead.dealValue > 0 && (
                  <div className="emp-detail-row">
                    <Wallet size={14} />
                    <span className="emp-deal-value">{money(lead.dealValue)}</span>
                  </div>
                )}
                <div className="emp-detail-row">
                  <CalendarDays size={14} />
                  <span>{new Date(lead.createdAt).toLocaleDateString()}</span>
                </div>
              </div>

              {/* Status Picker */}
              <div className="emp-lead-footer">
                <select
                  className={`emp-status-select status-${lead.status.toLowerCase().replace(' ', '-')}`}
                  value={lead.status}
                  onChange={e => updateStatus(lead._id, e.target.value)}
                  aria-label={`Status for ${lead.name}`}
                  disabled={!!updatingId}
                >
                  {STATUSES.filter(s => s !== 'All').map(s => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>

                <Link className="emp-chat-btn" to={`/app/chat?lead=${lead._id}`} aria-label={`Chat with ${lead.name}`}>
                  <MessageCircle size={15} /> Chat
                </Link>
              </div>

              {/* Notes preview */}
              {lead.notes && (
                <div className="emp-lead-notes">
                  <p><StickyNote size={13} className="emp-note-icon" /> {lead.notes}</p>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

    </div>
  );
};

export default EmployeeDashboard;
