import React, { useState, useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { supabase } from '../../supabaseClient';
import { MessagesSquare, Search, X, Building2, ArrowLeft, AlertTriangle, Sparkles, SendHorizontal, Smartphone, Zap } from 'lucide-react';
import { useMoney } from '../../utils/money';
import './Chat.css';
import { asArray } from '../../utils/asArray';

const API = import.meta.env.VITE_API_URL || 'http://localhost:5050';

const STATUS_COLORS = {
  New: '#3B82F6',
  Contacted: '#8B5CF6',
  'In Progress': '#F59E0B',
  Closed: '#10B981',
  Lost: '#EF4444',
};

const Chat = () => {
  const money = useMoney();
  const { user, authFetch, isAdmin } = useAuth();
  const [leads, setLeads] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedLead, setSelectedLead] = useState(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [waEnabled, setWaEnabled] = useState(false);
  // 'Mine' | 'All' | 'Unassigned' | <user id>. Managers start with everything, employees with their own.
  const [assignmentFilter, setAssignmentFilter] = useState(() => (isAdmin ? 'All' : 'Mine'));
  const [availableUsers, setAvailableUsers] = useState([]);
  const [aiSuggestion, setAiSuggestion] = useState('');
  const [fallback, setFallback] = useState(false);
  const [suggesting, setSuggesting] = useState(false);
  const [searchParams, setParams] = useSearchParams();
  const [loadError, setLoadError] = useState(false);
  const [notice, setNotice] = useState('');
  const [historyLoading, setHistoryLoading] = useState(false);
  const selection = useRef(0);
  const drafts = useRef(new Map());
  const bottomRef = useRef();
  const inputRef = useRef();

  const STATUSES = ['All', 'New', 'Contacted', 'In Progress', 'Closed', 'Lost'];

  useEffect(() => {
    fetchLeads();
    fetchWaStatus();
    if (isAdmin) fetchUsers();
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  // Deep link from My Day / notifications: /app/chat?lead=<id>
  const deepLinkId = searchParams.get('lead');
  useEffect(() => {
    if (!deepLinkId) {
      selection.current++;
      setSelectedLead(null);
      setNotice('');
      return;
    }
    if (!leads.length || deepLinkId === (selectedLead?.id || selectedLead?._id)) return;
    const found = leads.find(l => (l.id || l._id) === deepLinkId);
    if (found) {
      if (found.assigned_to !== user?.id && !isAdmin) setAssignmentFilter('All');
      selectLead(found);
    } else {
      selection.current++;
      setSelectedLead(null);
      setNotice('This conversation is unavailable.');
    }
  }, [deepLinkId, leads]);

  // Live updates: replies from the lead and messages sent by teammates appear instantly.
  const selectedId = selectedLead ? (selectedLead.id || selectedLead._id) : null;
  useEffect(() => {
    if (!selectedId) return undefined;
    const version = selection.current;
    const channel = supabase
      .channel(`chat-${selectedId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'chat_messages', filter: `lead_id=eq.${selectedId}` }, ({ new: m }) => {
        if (m.lead_id !== selectedId || selection.current !== version) return;
        if (m.direction === 'outbound' && m.user_id === user?.id) return; // confirmed by the send response
        setMessages(prev => prev.some(x => x.id === m.id) ? prev : [...prev, {
          id: m.id, from: m.direction === 'outbound' ? 'me' : 'them', text: m.content, time: m.created_at,
        }]);
      })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [selectedId, user?.id]);

  useEffect(() => {
    if (selectedLead) inputRef.current?.focus();
  }, [selectedLead]);

  const fetchLeads = async () => {
    setLoading(true);
    setLoadError(false);
    try {
      const r = await authFetch(`${API}/api/leads`);
      if (!r.ok) throw new Error();
      setLeads(asArray(await r.json()));
    } catch { setLoadError(true); }
    finally { setLoading(false); }
  };

  const fetchUsers = async () => {
    try {
      const r = await authFetch(`${API}/api/auth/users`);
      if (r.ok) {
        const data = await r.json();
        setAvailableUsers(asArray(data));
      }
    } catch (err) { console.error(err); }
  };

  const fetchWaStatus = async () => {
    try {
      const r = await authFetch(`${API}/api/settings/whatsapp`);
      const d = await r.json();
      setWaEnabled(r.ok && !!d.connected && d.whatsappEnabled !== false);
    } catch { /* treat as not connected */ }
  };

  const selectLead = async (lead) => {
    const request = ++selection.current;
    const id = lead.id || lead._id;
    setSelectedLead(lead);
    setMessages([]);
    setNotice('');
    setAiSuggestion('');
    setInput(drafts.current.get(id) || '');
    setHistoryLoading(true);
    try {
      const r = await authFetch(`${API}/api/messages?lead_id=${id}`);
      if (!r.ok) throw new Error();
      const history = await r.json();
      if (request !== selection.current) return;
      const mapped = history.map(m => ({
        id: m.id, from: m.direction === 'outbound' ? 'me' : 'them', text: m.content, time: m.created_at
      }));
      const ids = new Set(mapped.map(m => m.id));
      setMessages(current => [...mapped, ...current.filter(m => !ids.has(m.id))]);
    } catch {
      if (request === selection.current) setNotice('Could not load message history. Reopen the conversation to retry.');
    } finally { if (request === selection.current) setHistoryLoading(false); }
  };

  const editDraft = value => {
    drafts.current.set(selectedId, value);
    setInput(value);
  };

  const sendMessage = async () => {
    const text = input.trim();
    if (!text || !selectedId || sending || !waEnabled || historyLoading) return;
    const request = selection.current;
    setSending(true);
    setNotice('');
    try {
      const r = await authFetch(`${API}/api/campaigns/send-whatsapp`, {
        method: 'POST', body: JSON.stringify({ leadId: selectedId, message: text })
      });
      const result = await r.json();
      if (!r.ok || !result.success || !result.waMessageId) throw new Error(!r.ok && result.message || 'Send unconfirmed. Check WhatsApp before retrying.');
      drafts.current.delete(selectedId);
      if (request !== selection.current) return;
      setMessages(prev => [...prev, { id: result.waMessageId, from: 'me', text, time: new Date() }]);
      setInput('');
    } catch (e) {
      if (request === selection.current) setNotice(e.message || 'Send unconfirmed. Check history before retrying.');
    } finally { setSending(false); }
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  };

  const fmtTime = (d) =>
    new Date(d).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  const fmtDate = (d) => {
    const now = new Date();
    const date = new Date(d);
    if (date.toDateString() === now.toDateString()) return 'Today';
    const diff = Math.floor((now - date) / 86400000);
    if (diff === 1) return 'Yesterday';
    return date.toLocaleDateString();
  };

  const initials = (n) =>
    n ? n.split(' ').map((w) => w[0]).join('').toUpperCase().slice(0, 2) : '?';

  const contactLabel = lead => lead.phone || lead.email || 'No contact details';

  const fetchAiSuggestion = async () => {
    if (!selectedLead) return;
    const request = selection.current;
    setSuggesting(true);
    try {
      const r = await authFetch(`${API}/api/ai/generate-message`, {
        method: 'POST',
        body: JSON.stringify({ channel: 'WhatsApp', tone: 'friendly', goal: 'follow-up', leadName: selectedLead.name }),
      });
      if (r.ok) {
        const data = await r.json();
        const suggestion = data.variants?.[0]?.body || data.variants?.[0];
        if (typeof suggestion !== 'string') throw new Error();
        if (request === selection.current) {
          setFallback(!!data.fallback);
          const fields = { name: selectedLead.name || 'there', company: selectedLead.companyName || 'your team' };
          setAiSuggestion(suggestion.replace(/{{\s*(name|company)\s*}}/gi, (_, key) => fields[key.toLowerCase()]));
        }
      }
      else throw new Error();
    } catch { if (request === selection.current) setNotice('AI suggestion unavailable. You can still write a reply.'); }
    finally { setSuggesting(false); }
  };

  const filteredLeads = leads.filter((l) => {
    // 1. Assignment Filter
    let passAssignment = true;
    if (assignmentFilter === 'Mine') {
      passAssignment = l.assigned_to === user?.id;
    } else if (assignmentFilter === 'Unassigned') {
      passAssignment = !l.assigned_to;
    } else if (assignmentFilter !== 'All') {
      passAssignment = l.assigned_to === assignmentFilter; // a specific employee's id
    }

    // 2. Status Filter
    const passStatus = statusFilter === 'All' || l.status === statusFilter;

    // 3. Search Filter
    const q = search.trim().toLowerCase();
    const passSearch = !q || [l.name, l.email, l.phone].some(v => (v || '').toLowerCase().includes(q));

    return passAssignment && passStatus && passSearch;
  });

  return (
    <div className={`wa-page${selectedLead ? ' chat-open' : ''}`}>
      {/* ── Left Sidebar ─────────────────────────────────── */}
      <aside className="wa-sidebar">
        {/* Sidebar Header */}
        <div className="wa-sidebar-header">
          <div className="wa-sidebar-title">
            <MessagesSquare size={18} className="wa-title-icon" />
            <h2>Chats</h2>
            <span className="wa-lead-count" title={`${filteredLeads.length} of ${leads.length}`}>{filteredLeads.length}</span>
          </div>
          <div className="wa-sidebar-filters">
            <select
              className="wa-sidebar-dropdown"
              value={assignmentFilter}
              onChange={(e) => setAssignmentFilter(e.target.value)}
            >
              <option value="Mine">My Allotted Leads</option>
              {isAdmin && (
                <>
                  <option value="All">All Leads</option>
                  <option value="Unassigned">Unassigned Leads</option>
                  {availableUsers.map(u => (
                    <option key={u._id || u.id} value={u._id || u.id}>{u.name}'s Leads</option>
                  ))}
                </>
              )}
            </select>
            <select
              className="wa-sidebar-dropdown"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="All">Any Status</option>
              {STATUSES.filter(s => s !== 'All').map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </div>
        </div>

        {/* Search */}
        <div className="wa-search-row">
          <Search size={15} className="wa-search-icon" />
          <input
            className="wa-search"
            placeholder="Search leads…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {search && (
            <button className="wa-search-clear" onClick={() => setSearch('')} aria-label="Clear search">
              <X size={14} />
            </button>
          )}
        </div>

        {/* Lead List */}
        <div className="wa-lead-list">
          {!selectedLead && notice && <p className="wa-service-warn" role="alert">{notice}</p>}
          {loading ? (
            Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="wa-skel-item" />
            ))
          ) : loadError ? <div role="alert">Could not load chats. <button onClick={fetchLeads}>Retry</button></div> : filteredLeads.length === 0 ? (
            <div className="wa-empty-list">No leads found</div>
          ) : (
            filteredLeads.map((lead) => {
              const isActive = selectedLead?._id === lead._id;

              return (
                <div
                  key={lead._id}
                  className={`wa-lead-item ${isActive ? 'active' : ''}`}
                  role="button" tabIndex={0}
                  onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.currentTarget.click(); } }}
                  onClick={() => setParams({ lead: lead.id || lead._id })}
                >
                  <div
                    className="wa-lead-item-avatar"
                    style={{
                      background: STATUS_COLORS[lead.status] + '22',
                      color: STATUS_COLORS[lead.status],
                    }}
                  >
                    {initials(lead.name)}
                  </div>
                  <div className="wa-lead-item-info">
                    <div className="wa-lead-item-top">
                      <span className="wa-lead-item-name">{lead.name}</span>
                      <span className="wa-lead-item-time">{fmtDate(lead.createdAt)}</span>
                    </div>
                    <div className="wa-lead-item-bottom">
                      <span className="wa-lead-item-preview">{contactLabel(lead)}</span>
                      <span
                        className="wa-status-dot"
                        style={{ background: STATUS_COLORS[lead.status] }}
                        title={lead.status}
                      />
                    </div>
                    <div className="wa-lead-item-meta">
                      <span className="wa-lead-source">{lead.source}</span>
                      {lead.companyName && (
                        <span className="wa-lead-company"><Building2 size={11} /> {lead.companyName}</span>
                      )}
                    </div>
                  </div>

                </div>
              );
            })
          )}
        </div>
      </aside>

      {/* ── Right Chat Panel ──────────────────────────────── */}
      <main className="wa-chat-area">
        {selectedLead ? (
          <>
            {/* Chat Header */}
            <div className="wa-chat-header">
              <button type="button" className="wa-return" aria-label="Back to conversations" onClick={() => setParams({}, { replace: true })}><ArrowLeft size={20} /></button>
              <div
                className="wa-chat-avatar"
                style={{
                  background: STATUS_COLORS[selectedLead.status] + '22',
                  color: STATUS_COLORS[selectedLead.status],
                }}
              >
                {initials(selectedLead.name)}
              </div>
              <div className="wa-chat-header-info">
                <p className="wa-chat-name">{selectedLead.name}</p>
                <p className="wa-chat-sub">
                  {selectedLead.email}
                  {selectedLead.companyName && ` · ${selectedLead.companyName}`}
                </p>
              </div>
              <div className="wa-chat-header-meta">
                <span
                  className="wa-status-pill"
                  style={{
                    background: STATUS_COLORS[selectedLead.status] + '22',
                    color: STATUS_COLORS[selectedLead.status],
                    border: `1px solid ${STATUS_COLORS[selectedLead.status]}44`,
                  }}
                >
                  {selectedLead.status}
                </span>
                {selectedLead.dealValue > 0 && (
                  <span className="wa-deal-badge">
                    {money(selectedLead.dealValue)}
                  </span>
                )}
                <span className="wa-source-badge">{selectedLead.source}</span>
              </div>
            </div>

            {/* Messages */}
            <div className="wa-messages">
              {/* WhatsApp watermark */}
              {historyLoading && <p role="status">Loading conversation…</p>}
              {!historyLoading && !messages.length && !notice && <p className="wa-watermark">No messages yet</p>}

              {messages.map((m, i) => {
                const prevMsg = messages[i - 1];
                const showDate =
                  !prevMsg ||
                  new Date(m.time).toDateString() !== new Date(prevMsg.time).toDateString();
                return (
                  <React.Fragment key={m.id}>
                    {showDate && (
                      <div className="wa-date-divider">
                        <span>{fmtDate(m.time)}</span>
                      </div>
                    )}
                    <div className={`wa-msg ${m.from}`}>
                      {m.from === 'system' ? (
                        <div className="wa-msg-system">{m.text}</div>
                      ) : (
                        <div className="wa-msg-bubble">
                          <p className="wa-msg-text">{m.text}</p>
                          <span className="wa-msg-time">
                            {fmtTime(m.time)}
                          </span>
                        </div>
                      )}
                    </div>
                  </React.Fragment>
                );
              })}
              <div ref={bottomRef} />
            </div>

            {notice && <p className="wa-service-warn" role="alert">{notice}</p>}
            {!waEnabled && (
              <div className="wa-service-warn">
                <AlertTriangle size={15} /> WhatsApp is unavailable. {isAdmin ? 'Check WhatsApp settings.' : 'Contact your manager.'}
              </div>
            )}

            {/* AI Suggestion Banner */}
            {aiSuggestion && (
              <div className="wa-ai-suggestion">
                <span className="wa-ai-badge"><Sparkles size={12} /> {fallback ? 'Saved template' : 'AI suggestion'}</span>
                <p className="wa-ai-text">{aiSuggestion}</p>
                <div className="wa-ai-actions">
                  <button className="wa-ai-use-btn" onClick={() => { editDraft(aiSuggestion); setAiSuggestion(''); }}>Use</button>
                  <button className="wa-ai-dismiss-btn" onClick={() => setAiSuggestion('')}>Dismiss</button>
                </div>
              </div>
            )}

            {/* Input Row */}
            <div className="wa-input-row">
              <div className="wa-input-wrap">
                <textarea
                  ref={inputRef}
                  className="wa-textarea"
                  placeholder="Type a message…"
                  rows={1}
                  value={input}
                  onChange={(e) => editDraft(e.target.value)}
                  onKeyDown={handleKeyDown}
                  disabled={sending}
                />
              </div>
              <button
                className="wa-suggest-btn"
                onClick={fetchAiSuggestion}
                disabled={!selectedLead || suggesting}
                title="Get AI reply suggestion"
              >
                {suggesting ? <span className="wa-spin" /> : <Sparkles size={18} />}
              </button>
              <button
                className={`wa-send-btn ${(!input.trim() || sending) ? 'dim' : ''}`}
                onClick={sendMessage}
                disabled={!input.trim() || sending || historyLoading || !waEnabled}
                aria-label="Send message"
              >
                {sending ? <span className="wa-spin" /> : <SendHorizontal size={18} />}
              </button>
            </div>
          </>
        ) : (
          /* Empty State */
          <div className="wa-empty-state">
            <div className="wa-empty-icon"><MessagesSquare size={28} /></div>
            <h3>Team inbox</h3>
            <p>Select a lead from the left panel to start a conversation via WhatsApp.</p>
            <div className="wa-empty-chips">
              <span><Smartphone size={13} /> WhatsApp API</span>
              <span><Zap size={13} /> Real-time</span>
            </div>
          </div>
        )}
      </main>
    </div>
  );
};

export default Chat;
