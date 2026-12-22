import React, { useState, useEffect, useRef } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useMoney } from '../../utils/money';
import { X, SendHorizontal, Loader2, Users, Sparkles, Zap, CheckCircle2, Search, SearchX, Building2, Wallet, CalendarDays, MessageCircle, StickyNote } from 'lucide-react';
import './EmployeeDashboard.css';
import { asArray } from '../../utils/asArray';

const API = import.meta.env.VITE_API_URL || 'http://localhost:5050';

/* ── WhatsApp Chat Panel ─────────────────────────────────── */
const ChatPanel = ({ lead, onClose, authFetch }) => {
  const [messages, setMessages] = useState([
    { id: 1, from: 'system', text: `Chat with ${lead.name} opened. Send a message below.`, time: new Date() }
  ]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const bottomRef = useRef();

  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [messages]);

  const sendMessage = async () => {
    const text = input.trim();
    if (!text) return;
    setSending(true);
    // Optimistic add
    setMessages(p => [...p, { id: Date.now(), from: 'me', text, time: new Date() }]);
    setInput('');
    try {
      await authFetch(`${API}/api/campaigns/send-whatsapp`, {
        method: 'POST',
        body: JSON.stringify({ leadId: lead._id, message: text })
      });
      setMessages(p => [...p, { id: Date.now() + 1, from: 'system', text: 'Message sent via WhatsApp', time: new Date() }]);
    } catch {
      setMessages(p => [...p, { id: Date.now() + 1, from: 'system', text: 'Not sent: failed to send', time: new Date() }]);
    } finally { setSending(false); }
  };

  const fmtTime = d => new Date(d).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  return (
    <div className="chat-overlay">
      <div className="chat-panel">
        {/* Header */}
        <div className="chat-header">
          <div className="chat-avatar">{lead.name[0]}</div>
          <div className="chat-meta">
            <p className="chat-name">{lead.name}</p>
            <p className="chat-sub">{lead.email} · {lead.source}</p>
          </div>
          <button className="chat-close" onClick={onClose} aria-label="Close chat"><X size={18} /></button>
        </div>

        {/* Messages */}
        <div className="chat-body">
          {messages.map(m => (
            <div key={m.id} className={`chat-bubble ${m.from}`}>
              <p>{m.text}</p>
              <span className="chat-time">{fmtTime(m.time)}</span>
            </div>
          ))}
          <div ref={bottomRef} />
        </div>

        {/* Input */}
        <div className="chat-input-row">
          <input
            className="chat-input"
            placeholder="Type a message…"
            value={input}
            onChange={e => setInput(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && !e.shiftKey && sendMessage()}
            disabled={sending}
          />
          <button className="chat-send" onClick={sendMessage} disabled={sending || !input.trim()}>
            {sending ? <Loader2 size={18} className="emp-spin" /> : <SendHorizontal size={18} />}
          </button>
        </div>
      </div>
    </div>
  );
};

/* ── Main Employee Dashboard ─────────────────────────────── */
const EmployeeDashboard = () => {
  const { user, authFetch } = useAuth();
  const money = useMoney();
  const [leads, setLeads] = useState([]);
  const [loading, setLoading] = useState(true);
  const [chatLead, setChatLead] = useState(null);
  const [statusFilter, setStatusFilter] = useState('All');
  const [search, setSearch] = useState('');
  const [updatingId, setUpdatingId] = useState(null);

  const STATUSES = ['All', 'New', 'Contacted', 'In Progress', 'Closed', 'Lost'];
  const STATUS_COLORS = {
    New: '#3B82F6', Contacted: '#8B5CF6', 'In Progress': '#F59E0B', Closed: '#10B981', Lost: '#EF4444'
  };

  useEffect(() => { fetchLeads(); }, []);

  const fetchLeads = async () => {
    try {
      setLoading(true);
      const r = await authFetch(`${API}/api/leads`);
      const data = r.ok ? asArray(await r.json()) : [];
      // Filter to leads assigned to this employee (or show all if none assigned)
      const mine = data.filter(l =>
        !l.assignedTo || l.assignedTo.toLowerCase().includes(user.name.toLowerCase())
      );
      setLeads(mine.length > 0 ? mine : data);
    } catch (err) { console.error(err); }
    finally { setLoading(false); }
  };

  const updateStatus = async (id, status) => {
    setUpdatingId(id);
    try {
      await authFetch(`${API}/api/leads/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status })
      });
      setLeads(p => p.map(l => l._id === id ? { ...l, status } : l));
    } catch (err) { console.error(err); }
    finally { setUpdatingId(null); }
  };

  // Derived
  const filtered = leads.filter(l => {
    const matchStatus = statusFilter === 'All' || l.status === statusFilter;
    const matchSearch = !search || l.name.toLowerCase().includes(search.toLowerCase()) || l.email.toLowerCase().includes(search.toLowerCase());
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
          <p className="emp-sub">Here are your assigned leads and tasks for today.</p>
        </div>
        <div className="emp-badge">
          <span className="emp-role-dot" />
          Employee
        </div>
      </div>

      {/* Stats Row */}
      <div className="emp-stats">
        {stats.map(s => (
          <div className="emp-stat-card" key={s.label} style={{ '--accent': s.color }}>
            <div className="emp-stat-icon"><s.icon size={20} /></div>
            <div className="emp-stat-body">
              <p className="emp-stat-value">{loading ? '—' : s.value}</p>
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
            placeholder="Search leads by name or email…"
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

      {/* Lead Cards */}
      {loading ? (
        <div className="emp-skeleton-grid">
          {[1,2,3,4,5,6].map(i => <div key={i} className="emp-skeleton-card" />)}
        </div>
      ) : filtered.length === 0 ? (
        <div className="emp-empty">
          <SearchX size={28} className="emp-empty-icon" />
          <p>No leads match your search or filter.</p>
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
                  <p className="emp-lead-name">{lead.name}</p>
                  <p className="emp-lead-email">{lead.email}</p>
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
                  disabled={updatingId === lead._id}
                >
                  {STATUSES.filter(s => s !== 'All').map(s => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>

                {/* WhatsApp Chat Button */}
                <button
                  className="emp-chat-btn"
                  onClick={() => setChatLead(lead)}
                  title="Chat on WhatsApp"
                >
                  <MessageCircle size={15} /> Chat
                </button>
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

      {/* WhatsApp Chat Panel */}
      {chatLead && (
        <ChatPanel
          lead={chatLead}
          onClose={() => setChatLead(null)}
          authFetch={authFetch}
        />
      )}
    </div>
  );
};

export default EmployeeDashboard;
