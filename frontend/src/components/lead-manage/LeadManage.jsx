import React, { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AlertTriangle, Flame, Send, ArrowRight, Upload, X, FileText } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import LeadDetailPanel from './LeadDetailPanel';
import ConfirmDialog from '../ui/ConfirmDialog';
import { toListLead } from '../../utils/leadShape';
import MobileLeadList from './MobileLeadList';
import { useIsPhone } from '../../utils/media';
import './LeadManage.css';
import { useMoney, useCurrency } from '../../utils/money';
import { parseLeadCsv } from '../../utils/leadCsv';
import { asArray } from '../../utils/asArray';

const API = import.meta.env.VITE_API_URL || 'http://localhost:5050';

const STATUSES = ['New', 'Contacted', 'In Progress', 'Closed', 'Lost'];

const STATUS_COLORS = {
  'New':         { bg: 'rgba(99,102,241,0.12)',  border: '#6366f1', text: '#818cf8', dot: '#6366f1' },
  'Contacted':   { bg: 'rgba(59,130,246,0.12)',  border: '#3b82f6', text: '#60a5fa', dot: '#3b82f6' },
  'In Progress': { bg: 'rgba(245,158,11,0.12)',  border: '#f59e0b', text: '#fbbf24', dot: '#f59e0b' },
  'Closed':      { bg: 'rgba(16,185,129,0.12)',  border: '#10b981', text: '#34d399', dot: '#10b981' },
  'Lost':        { bg: 'rgba(239,68,68,0.12)',   border: '#ef4444', text: '#f87171', dot: '#ef4444' },
};

const SOURCES = ['All Sources', 'Meta Ads', 'WhatsApp', 'Website', 'Google Ads', 'Instagram', 'Manual', 'Organic'];
const PRIORITIES = ['All Priority', 'high', 'medium', 'low'];
const SCORE_RANGES = ['Any Score', '80-100', '60-79', '40-59', '0-39'];

// ── Score Ring ───────────────────────────────────────────────────────────────
const ScoreRing = ({ score = 0, size = 36 }) => {
  const r = (size - 6) / 2;
  const circ = 2 * Math.PI * r;
  const fill = (score / 100) * circ;
  const color = score >= 70 ? '#10b981' : score >= 40 ? '#f59e0b' : '#ef4444';
  return (
    <svg width={size} height={size} style={{ transform: 'rotate(-90deg)', flexShrink: 0 }}>
      <circle cx={size/2} cy={size/2} r={r} fill="none" stroke="#27272a" strokeWidth={3} />
      <circle cx={size/2} cy={size/2} r={r} fill="none" stroke={color} strokeWidth={3}
        strokeDasharray={`${fill} ${circ}`} strokeLinecap="round" style={{ transition: 'stroke-dasharray 0.5s ease' }} />
      <text x="50%" y="50%" textAnchor="middle" dy="0.35em" fontSize={size * 0.28} fontWeight={700}
        fill={color} style={{ transform: 'rotate(90deg)', transformOrigin: 'center', fontSize: size * 0.28 }}>
      </text>
    </svg>
  );
};

// ── NBA Badge ────────────────────────────────────────────────────────────────
const NBABadge = ({ lead }) => {
  const score = lead.score || 0;
  const isOverdue = lead.followUpStatus === 'overdue';
  if (isOverdue) return <span className="lm-nba overdue"><AlertTriangle size={12} /> Follow up now</span>;
  if (score >= 70 && lead.status === 'Contacted') return <span className="lm-nba hot"><Flame size={12} /> Ready to close</span>;
  if (lead.status === 'New') return <span className="lm-nba new"><Send size={12} /> Send intro</span>;
  return null;
};

// ── Lead Card (Kanban) ───────────────────────────────────────────────────────
const LeadCard = ({ lead, onOpen }) => {
  const money = useMoney();
  const sc = STATUS_COLORS[lead.status] || STATUS_COLORS['New'];
  return (
    <div className="lm-kanban-card" onClick={() => onOpen(lead)}>
      <div className="lm-card-top">
        <div className="lm-card-avatar" style={{ background: sc.bg, color: sc.text }}>
          {(lead.name || 'U')[0].toUpperCase()}
        </div>
        <div className="lm-card-info">
          <p className="lm-card-name">{lead.name || 'Unknown'}</p>
          <p className="lm-card-sub">{lead.email || lead.phone || '—'}</p>
        </div>
        <ScoreRing score={lead.score || 0} size={32} />
      </div>
      <div className="lm-card-meta">
        {lead.source && <span className="lm-card-tag">{lead.source}</span>}
        {lead.dealValue > 0 && <span className="lm-card-value">{money(lead.dealValue)}</span>}
      </div>
      <NBABadge lead={lead} />
    </div>
  );
};

// ── Kanban Column ────────────────────────────────────────────────────────────
const KanbanColumn = ({ status, leads, onOpen, onDrop, onDragOver }) => {
  const sc = STATUS_COLORS[status];
  return (
    <div
      className="lm-kanban-col"
      onDrop={(e) => onDrop(e, status)}
      onDragOver={onDragOver}
    >
      <div className="lm-kanban-col-header">
        <div className="lm-col-dot" style={{ background: sc.dot }} />
        <span className="lm-col-title">{status}</span>
        <span className="lm-col-count">{leads.length}</span>
      </div>
      <div className="lm-kanban-cards">
        {leads.map(lead => (
          <div
            key={lead.id || lead._id}
            draggable
            onDragStart={(e) => e.dataTransfer.setData('leadId', lead.id || lead._id)}
          >
            <LeadCard lead={lead} onOpen={onOpen} />
          </div>
        ))}
        {leads.length === 0 && (
          <div className="lm-col-empty">Drop leads here</div>
        )}
      </div>
    </div>
  );
};

// ── Table Row ────────────────────────────────────────────────────────────────
const TableRow = ({ lead, idx, availableUsers, isAdmin, onOpen, onUpdate, isSelected, onToggleSelect }) => {
  const money = useMoney();
  const sc = STATUS_COLORS[lead.status] || STATUS_COLORS['New'];
  const isOverdue = lead.followUpStatus === 'overdue';
  const leadId = lead.id || lead._id;

  return (
    <tr className={`lm-table-row ${isOverdue ? 'lm-row-overdue' : ''} ${isSelected ? 'lm-row-selected' : ''}`} onClick={() => onOpen(lead)}>
      {isAdmin && (
        <td className="lm-td-check" onClick={e => e.stopPropagation()}>
          <input
            type="checkbox"
            className="lm-checkbox"
            checked={isSelected}
            onChange={() => onToggleSelect(leadId)}
          />
        </td>
      )}
      <td className="lm-td-idx">{idx + 1}</td>
      <td className="lm-td-name" onClick={e => e.stopPropagation()}>
        <div className="lm-name-cell">
          <div className="lm-name-avatar" style={{ background: sc.bg, color: sc.text }}>
            {(lead.name || 'U')[0].toUpperCase()}
          </div>
          <div>
            <input
              className="lm-cell-input lm-bold"
              defaultValue={lead.name}
              onBlur={e => onUpdate(lead.id || lead._id, 'name', e.target.value)}
              onClick={e => e.stopPropagation()}
            />
            <input
              className="lm-cell-input lm-muted"
              defaultValue={lead.email}
              onBlur={e => onUpdate(lead.id || lead._id, 'email', e.target.value)}
              onClick={e => e.stopPropagation()}
            />
          </div>
        </div>
      </td>
      <td onClick={e => e.stopPropagation()}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <ScoreRing score={lead.score || 0} size={28} />
          <span style={{ fontSize: '0.72rem', color: lead.score >= 70 ? '#34d399' : lead.score >= 40 ? '#fbbf24' : '#f87171', fontWeight: 600 }}>
            {lead.score || 0}
          </span>
        </div>
      </td>
      <td onClick={e => e.stopPropagation()}>
        <select
          className="lm-status-select"
          style={{ background: sc.bg, color: sc.text, borderColor: sc.border }}
          defaultValue={lead.status}
          onChange={e => onUpdate(lead.id || lead._id, 'status', e.target.value)}
        >
          {STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
        </select>
      </td>
      <td>
        {isOverdue
          ? <span className="lm-overdue-tag"><AlertTriangle size={12} /> Overdue</span>
          : <span className="lm-followup-date">{lead.nextFollowUpAt ? new Date(lead.nextFollowUpAt).toLocaleDateString() : '—'}</span>
        }
      </td>
      <td className="lm-muted" style={{ fontSize: '0.75rem' }}>
        {lead.source || '—'}
      </td>
      <td className="lm-muted" style={{ fontSize: '0.75rem' }}>
        {lead.companyName || '—'}
      </td>
      <td>
        {isAdmin ? (
          <select
            className="lm-assign-select"
            defaultValue={lead.assigned_to || ''}
            onChange={e => onUpdate(lead.id || lead._id, 'assignedTo', e.target.value)}
            onClick={e => e.stopPropagation()}
          >
            <option value="">Unassigned</option>
            {availableUsers.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
          </select>
        ) : (
          lead.assigned_to_name ? (
            <span className="lm-assignee">
              <span className="lm-assignee-avatar">{lead.assigned_to_name[0]?.toUpperCase()}</span>
              {lead.assigned_to_name}
            </span>
          ) : (
            <span className="lm-muted" style={{ fontSize: '0.75rem' }}>Unassigned</span>
          )
        )}
      </td>
      <td style={{ fontSize: '0.8rem', color: 'var(--app-green)', fontWeight: 600 }}>
        {lead.dealValue > 0 ? money(lead.dealValue) : '—'}
      </td>
      <td>
        <button className="lm-view-btn" onClick={e => { e.stopPropagation(); onOpen(lead); }}>
          View <ArrowRight size={13} />
        </button>
      </td>
    </tr>
  );
};

// ── Main Component ───────────────────────────────────────────────────────────
// Inside a campaign (campaignId set) it shows only that campaign's leads, and new or
// imported leads join the campaign.
const LeadManage = ({ campaignId, onChanged, onAddExisting }) => {
  const money = useMoney();
  const currency = useCurrency();
  const isPhone = useIsPhone();
  const { authFetch, user, isAdmin } = useAuth();
  const toast = useToast();
  // Show the server's reason (e.g. lead limit reached) when a save is rejected.
  const reportFailure = async (r, fallback) => {
    const body = await r.json().catch(() => ({}));
    // Include the server's detail (e.g. a database error) so problems can be diagnosed.
    toast.error([body.message || fallback, body.error].filter(Boolean).join(': '));
  };
  const [leads, setLeads] = useState([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [view, setView] = useState('kanban');
  const [selectedLead, setSelectedLeadState] = useState(null);
  // Deep link: /app/leads?lead=<id> opens that lead (from search, notifications, shared links).
  const [params, setParams] = useSearchParams();
  const linkedId = params.get('lead');
  const setSelectedLead = (lead) => {
    setSelectedLeadState(lead);
    const next = new URLSearchParams(params);
    if (lead) next.set('lead', lead.id || lead._id); else next.delete('lead');
    setParams(next, { replace: true });
  };
  const [showAddModal, setShowAddModal] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);
  const [availableUsers, setAvailableUsers] = useState([]);
  const [csvText, setCsvText] = useState('');
  const [csvFile, setCsvFile] = useState(''); // name of the file loaded into csvText
  const [dragOver, setDragOver] = useState(false);
  const closeImport = () => { setShowImportModal(false); setCsvText(''); setCsvFile(''); };

  const MAX_IMPORT_BYTES = 5 * 1024 * 1024;
  const loadCsvFile = (file) => {
    if (!file) return;
    if (/\.(xlsx?|numbers|ods)$/i.test(file.name)) {
      return toast.error('Excel files can’t be read directly. In Excel choose File → Save As → CSV, then upload that file.');
    }
    if (!/\.(csv|tsv|txt)$/i.test(file.name) && !/csv|text/.test(file.type)) return toast.error('Choose a .csv, .tsv or .txt file.');
    if (file.size > MAX_IMPORT_BYTES) return toast.error('That file is over 5 MB. Split it into smaller files.');
    const reader = new FileReader();
    reader.onload = () => { setCsvText(String(reader.result || '')); setCsvFile(file.name); };
    reader.onerror = () => toast.error('Could not read that file.');
    reader.readAsText(file);
  };
  const csvPreview = csvText.trim() ? parseLeadCsv(csvText) : null;

  // Filters
  const [search, setSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState('All');
  const [filterSource, setFilterSource] = useState('All Sources');
  const [filterPriority, setFilterPriority] = useState('All Priority');
  const [filterScore, setFilterScore] = useState('Any Score');
  const [filterAssign, setFilterAssign] = useState('All');

  // Bulk selection (admin)
  const [selectedIds, setSelectedIds] = useState(new Set());
  const [bulkAgent, setBulkAgent] = useState('');
  const [bulkCampaign, setBulkCampaign] = useState('');
  const [campaigns, setCampaigns] = useState([]);
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);
  useEffect(() => {
    if (!isAdmin || campaignId) return;
    authFetch(`${API}/api/campaigns`).then(r => { if (r.ok) setCampaigns(r.data || []); });
  }, [authFetch, isAdmin, campaignId]);

  const [newLead, setNewLead] = useState({ name: '', email: '', phone: '', companyName: '', source: 'Manual', status: 'New', dealValue: 0, assignedTo: '' });

  useEffect(() => {
    fetchLeads();
    if (isAdmin) fetchUsers();
  }, [campaignId, isAdmin]);

  const fetchLeads = async () => {
    setLoading(true);
    try {
      const url = campaignId ? `${API}/api/leads?campaignId=${campaignId}` : `${API}/api/leads`;
      const r = await authFetch(url);
      if (r.ok) setLeads(asArray(await r.json()));
    } catch (e) { console.error(e); }
    finally { setLoading(false); }
  };

  const fetchUsers = async () => {
    try {
      const r = await authFetch(`${API}/api/auth/users`);
      if (r.ok) setAvailableUsers(asArray(await r.json()));
    } catch { /* team list is optional; the form still works without it */ }
  };

  const handleUpdate = async (id, field, value) => {
    setSyncing(true);
    try {
      await authFetch(`${API}/api/leads/${id}`, { method: 'PATCH', body: JSON.stringify({ [field]: value }) });
      // When the assignee changes, also refresh the displayed name.
      const patch = { [field]: value };
      if (field === 'assignedTo') {
        patch.assigned_to = value || null;
        patch.assigned_to_name = availableUsers.find(u => u.id === value)?.name || null;
      }
      setLeads(prev => prev.map(l => (l.id === id || l._id === id) ? { ...l, ...patch } : l));
    } catch (e) { console.error(e); }
    finally { setSyncing(false); }
  };

  // ── Bulk selection helpers ───────────────────────────────────────────────
  const toggleSelect = (id) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  };

  const clearSelection = () => setSelectedIds(new Set());

  const handleBulkAssign = async () => {
    if (selectedIds.size === 0) return;
    const leadIds = [...selectedIds];
    const agentId = bulkAgent || null;
    setSyncing(true);
    try {
      const r = await authFetch(`${API}/api/leads/bulk-assign`, {
        method: 'POST',
        body: JSON.stringify({ leadIds, agentId }),
      });
      if (r.ok) {
        const name = availableUsers.find(u => u.id === agentId)?.name || null;
        setLeads(prev => prev.map(l =>
          leadIds.includes(l.id || l._id)
            ? { ...l, assigned_to: agentId, assigned_to_name: name }
            : l
        ));
        clearSelection();
        setBulkAgent('');
        onChanged?.();
      }
    } catch (e) { console.error(e); }
    finally { setSyncing(false); }
  };

  const handleBulkCampaign = async () => {
    const leadIds = [...selectedIds];
    const camp = campaigns.find(c => c.id === bulkCampaign);
    if (!leadIds.length || !camp) return;
    setSyncing(true);
    try {
      const r = await authFetch(`${API}/api/campaigns/${camp.id}/leads`, { method: 'POST', body: JSON.stringify({ leadIds }) });
      if (r.ok) {
        setLeads(prev => prev.map(l => (leadIds.includes(l.id || l._id) ? { ...l, crmCampaignId: camp.id } : l)));
        clearSelection(); setBulkCampaign('');
        toast.success(`${r.data.added} lead${r.data.added === 1 ? '' : 's'} added to "${camp.name}".`);
      } else await reportFailure(r, 'Could not add the leads to the campaign.');
    } finally { setSyncing(false); }
  };

  const handleBulkDelete = async () => {
    setConfirmBulkDelete(false);
    const leadIds = [...selectedIds];
    setSyncing(true);
    try {
      const r = await authFetch(`${API}/api/leads/bulk-delete`, { method: 'POST', body: JSON.stringify({ leadIds }) });
      if (r.ok) {
        setLeads(prev => prev.filter(l => !leadIds.includes(l.id || l._id)));
        clearSelection(); toast.success(r.data.message); onChanged?.();
      } else await reportFailure(r, 'Could not delete the leads.');
    } finally { setSyncing(false); }
  };

  const handleRemoveFromCampaign = async () => {
    const leadIds = [...selectedIds];
    if (!leadIds.length || !window.confirm(`Remove ${leadIds.length} lead${leadIds.length === 1 ? '' : 's'} from this campaign? They stay in your CRM.`)) return;
    setSyncing(true);
    try {
      const r = await authFetch(`${API}/api/campaigns/${campaignId}/leads/remove`, { method: 'POST', body: JSON.stringify({ leadIds }) });
      if (r.ok) {
        setLeads(prev => prev.filter(l => !leadIds.includes(l.id || l._id)));
        clearSelection();
        toast.success(r.data.message);
        onChanged?.();
      } else await reportFailure(r, 'Could not remove the leads.');
    } finally { setSyncing(false); }
  };

  const handleDrop = async (e, newStatus) => {
    const leadId = e.dataTransfer.getData('leadId');
    if (!leadId) return;
    handleUpdate(leadId, 'status', newStatus);
  };

  const handleDragOver = (e) => e.preventDefault();

  const handleAddLead = async (e) => {
    e.preventDefault();
    setSyncing(true);
    try {
      const r = await authFetch(`${API}/api/leads`, { method: 'POST', body: JSON.stringify({ ...newLead, campaignId }) });
      if (r.ok) {
        const data = await r.json();
        setLeads(prev => [data, ...prev]);
        onChanged?.();
        setShowAddModal(false);
        setNewLead({ name: '', email: '', phone: '', companyName: '', source: 'Manual', status: 'New', dealValue: 0, assignedTo: '' });
      } else {
        await reportFailure(r, 'Could not add the lead.');
      }
    } catch {
      toast.error('Network error: the lead was not saved.');
    } finally { setSyncing(false); }
  };

  const handleBulkImport = async () => {
    const { leads: rows } = parseLeadCsv(csvText);
    if (!rows.length) return toast.error('No leads found. The first row must be headers, and each lead needs a name.');
    setSyncing(true);
    // The server accepts 1 MB per request, so large files go in batches.
    const BATCH = 500;
    let imported = 0, suppressed = 0;
    try {
      for (let i = 0; i < rows.length; i += BATCH) {
        const r = await authFetch(`${API}/api/leads/bulk`, { method: 'POST', body: JSON.stringify({ leads: rows.slice(i, i + BATCH), campaignId }) });
        if (!r.ok) {
          if (imported) toast.error(`${imported} leads were imported before an error stopped the rest.`);
          return await reportFailure(r, 'Import failed.');
        }
        imported += r.data?.count || 0;
        suppressed += r.data?.suppressed || 0;
      }
      closeImport(); onChanged?.();
      toast.success(`Imported ${imported} lead${imported === 1 ? '' : 's'}${suppressed ? ` (${suppressed} skipped: erased on request)` : ''}.`);
    } catch {
      toast.error(imported ? `${imported} leads were imported before the connection failed.` : 'Network error: the import did not complete.');
    } finally { setSyncing(false); if (imported) fetchLeads(); }
  };

  // ── Filtering ──────────────────────────────────────────────────────────────
  const filtered = leads.filter(l => {
    if (filterStatus !== 'All' && l.status !== filterStatus) return false;
    if (filterSource !== 'All Sources' && l.source !== filterSource) return false;
    if (filterPriority !== 'All Priority' && l.priority !== filterPriority) return false;
    if (filterAssign === 'Mine' && l.assigned_to !== user?.id) return false;
    if (filterAssign === 'Unassigned' && l.assigned_to) return false;
    if (filterScore !== 'Any Score') {
      const [min, max] = filterScore.split('-').map(Number);
      if (l.score < min || l.score > max) return false;
    }
    if (search) {
      const q = search.toLowerCase();
      if (!(l.name || '').toLowerCase().includes(q) && !(l.email || '').toLowerCase().includes(q) && !(l.phone || '').includes(q)) return false;
    }
    return true;
  });

  const grouped = STATUSES.reduce((acc, s) => {
    acc[s] = filtered.filter(l => l.status === s);
    return acc;
  }, {});

  // ── Stats ──────────────────────────────────────────────────────────────────
  const totalValue = leads.reduce((a, l) => a + (Number(l.dealValue) || 0), 0);
  const highScore = leads.filter(l => (l.score || 0) >= 70).length;
  const overdue = leads.filter(l => l.followUpStatus === 'overdue').length;

  return (
    <div className="lm-page">
      {/* ── Top Stats Bar ── */}
      <div className="lm-stats-bar">
        <div className="lm-stat"><span className="lm-stat-label">Total Leads</span><span className="lm-stat-val" style={{ color: 'var(--app-accent)' }}>{leads.length}</span></div>
        <div className="lm-stat-div" />
        <div className="lm-stat"><span className="lm-stat-label">High Score</span><span className="lm-stat-val" style={{ color: 'var(--app-green)' }}>{highScore}</span></div>
        <div className="lm-stat-div" />
        <div className="lm-stat"><span className="lm-stat-label">Pipeline Value</span><span className="lm-stat-val" style={{ color: 'var(--app-heading)' }}>{money(totalValue)}</span></div>
        <div className="lm-stat-div" />
        <div className="lm-stat"><span className="lm-stat-label">Overdue</span><span className="lm-stat-val" style={{ color: overdue > 0 ? '#f87171' : '#4b4b5e' }}>{overdue}</span></div>
        <div className="lm-stat-div" />
        <div className="lm-stat"><span className="lm-stat-label">Closed</span><span className="lm-stat-val" style={{ color: 'var(--app-green)' }}>{leads.filter(l => l.status === 'Closed').length}</span></div>
        <div className="lm-actions-right">
          {syncing && <span className="lm-syncing">Syncing…</span>}
          {campaignId && isAdmin && onAddExisting && <button className="lm-btn-secondary" onClick={onAddExisting}>+ Add existing leads</button>}
          {isAdmin && <button className="lm-btn-secondary" onClick={() => setShowImportModal(true)}><Upload size={15} /> Import CSV</button>}
          <button className="lm-btn-primary" onClick={() => setShowAddModal(true)}>+ Add Lead</button>
        </div>
      </div>

      {/* ── Filter + View Bar ── */}
      <div className="lm-toolbar">
        <div className="lm-search-box">
          <svg width="14" height="14" fill="none" stroke="#52525b" strokeWidth="2" viewBox="0 0 24 24"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
          <input placeholder="Search leads…" value={search} onChange={e => setSearch(e.target.value)} />
        </div>
        <div className="lm-filters">
          <select value={filterStatus} onChange={e => setFilterStatus(e.target.value)}>
            <option>All</option>
            {STATUSES.map(s => <option key={s}>{s}</option>)}
          </select>
          <select value={filterSource} onChange={e => setFilterSource(e.target.value)}>
            {SOURCES.map(s => <option key={s}>{s}</option>)}
          </select>
          <select value={filterPriority} onChange={e => setFilterPriority(e.target.value)}>
            {PRIORITIES.map(s => <option key={s}>{s}</option>)}
          </select>
          <select value={filterScore} onChange={e => setFilterScore(e.target.value)}>
            {SCORE_RANGES.map(s => <option key={s}>{s}</option>)}
          </select>
          <select value={filterAssign} onChange={e => setFilterAssign(e.target.value)}>
            <option value="All">All Owners</option>
            <option value="Mine">My Leads</option>
            <option value="Unassigned">Unassigned</option>
          </select>
        </div>
        {isAdmin && !isPhone && view === 'kanban' && (
          <button className="lm-btn-secondary" onClick={() => setView('table')} title="Switch to the table to tick leads and assign, add to a campaign or delete them in bulk">
            Select leads
          </button>
        )}
        <div className="lm-view-switch">
          <button className={`lm-view-btn ${view === 'kanban' ? 'active' : ''}`} onClick={() => setView('kanban')} title="Kanban">
            <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><rect x="3" y="3" width="5" height="18" rx="1"/><rect x="10" y="3" width="5" height="12" rx="1"/><rect x="17" y="3" width="5" height="15" rx="1"/></svg>
          </button>
          <button className={`lm-view-btn ${view === 'table' ? 'active' : ''}`} onClick={() => setView('table')} title="Table">
            <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path d="M9 3H5a2 2 0 0 0-2 2v4m6-6h10a2 2 0 0 1 2 2v4M9 3v18m0 0h10a2 2 0 0 0 2-2V9M9 21H5a2 2 0 0 1-2-2V9m0 0h18"/></svg>
          </button>
        </div>
      </div>

      {/* ── Bulk Assign Bar (admin) ── */}
      {isAdmin && selectedIds.size > 0 && (
        <div className="lm-bulk-bar">
          <span className="lm-bulk-count">{selectedIds.size} selected</span>
          <div className="lm-bulk-actions">
            <select value={bulkAgent} onChange={e => setBulkAgent(e.target.value)} className="lm-bulk-select">
              <option value="">Unassign</option>
              {availableUsers.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select>
            <button className="lm-btn-primary" onClick={handleBulkAssign}>
              {bulkAgent ? 'Assign Selected' : 'Unassign Selected'}
            </button>
            {!campaignId && campaigns.length > 0 && (
              <>
                <select value={bulkCampaign} onChange={e => setBulkCampaign(e.target.value)} className="lm-bulk-select">
                  <option value="">Add to campaign…</option>
                  {campaigns.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
                <button className="lm-btn-primary" onClick={handleBulkCampaign} disabled={!bulkCampaign}>Add to campaign</button>
              </>
            )}
            {campaignId && <button className="lm-btn-secondary" onClick={handleRemoveFromCampaign}>Remove from campaign</button>}
            <button className="lm-btn-secondary" style={{ color: 'var(--app-red)' }} onClick={() => setConfirmBulkDelete(true)}>Delete</button>
            <button className="lm-btn-secondary" onClick={clearSelection}>Clear</button>
          </div>
        </div>
      )}

      {/* ── Loading ── */}
      {loading && <div className="lm-loading">Loading leads…</div>}

      {/* ── Kanban View ── */}
      {/* ── Phone list ── */}
      {!loading && isPhone && (
        <MobileLeadList leads={filtered} statuses={STATUSES} colors={STATUS_COLORS} onOpen={setSelectedLead} />
      )}

      {!loading && !isPhone && view === 'kanban' && (
        <div className="lm-kanban-board">
          {STATUSES.map(status => (
            <KanbanColumn
              key={status}
              status={status}
              leads={grouped[status] || []}
              onOpen={setSelectedLead}
              onDrop={handleDrop}
              onDragOver={handleDragOver}
            />
          ))}
        </div>
      )}

      {/* ── Table View ── */}
      {!loading && !isPhone && view === 'table' && (
        <div className="lm-table-wrap">
          <table className="lm-table">
            <thead>
              <tr>
                {isAdmin && (
                  <th className="lm-td-check">
                    <input
                      type="checkbox"
                      className="lm-checkbox"
                      checked={filtered.length > 0 && filtered.every(l => selectedIds.has(l.id || l._id))}
                      onChange={e => setSelectedIds(e.target.checked ? new Set(filtered.map(l => l.id || l._id)) : new Set())}
                    />
                  </th>
                )}
                <th>#</th><th>Lead</th><th>Score</th><th>Status</th>
                <th>Follow-up</th><th>Source</th><th>Company</th>
                <th>Assigned</th><th>Value</th><th></th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((lead, i) => (
                <TableRow
                  key={lead.id || lead._id}
                  lead={lead} idx={i}
                  availableUsers={availableUsers}
                  isAdmin={isAdmin}
                  onOpen={setSelectedLead}
                  onUpdate={handleUpdate}
                  isSelected={selectedIds.has(lead.id || lead._id)}
                  onToggleSelect={toggleSelect}
                />
              ))}
            </tbody>
          </table>
          {filtered.length === 0 && (
            <div className="lm-empty">
              <p>No leads found. Try adjusting your filters.</p>
              <button className="lm-btn-primary" onClick={() => setShowAddModal(true)}>+ Add First Lead</button>
            </div>
          )}
        </div>
      )}

      {/* ── Add Lead Modal ── */}
      {showAddModal && (
        <div className="lm-modal-overlay" onClick={() => setShowAddModal(false)}>
          <div className="lm-modal" onClick={e => e.stopPropagation()}>
            <div className="lm-modal-header">
              <h2>New Lead</h2>
              <button className="lm-modal-close" onClick={() => setShowAddModal(false)} aria-label="Close"><X size={18} /></button>
            </div>
            <form onSubmit={handleAddLead} className="lm-modal-form">
              <div className="lm-form-row">
                <div className="lm-form-group">
                  <label>Full Name *</label>
                  <input placeholder="John Smith" value={newLead.name} onChange={e => setNewLead({ ...newLead, name: e.target.value })} required />
                </div>
                <div className="lm-form-group">
                  <label>Email</label>
                  <input type="email" placeholder="john@company.com" value={newLead.email} onChange={e => setNewLead({ ...newLead, email: e.target.value })} />
                </div>
              </div>
              <div className="lm-form-row">
                <div className="lm-form-group">
                  <label>Phone</label>
                  <input placeholder="+91 98765 43210" value={newLead.phone} onChange={e => setNewLead({ ...newLead, phone: e.target.value })} />
                </div>
                <div className="lm-form-group">
                  <label>Company</label>
                  <input placeholder="Acme Corp" value={newLead.companyName} onChange={e => setNewLead({ ...newLead, companyName: e.target.value })} />
                </div>
              </div>
              <div className="lm-form-row">
                <div className="lm-form-group">
                  <label>Source</label>
                  <select value={newLead.source} onChange={e => setNewLead({ ...newLead, source: e.target.value })}>
                    {SOURCES.filter(s => s !== 'All Sources').map(s => <option key={s}>{s}</option>)}
                  </select>
                </div>
                <div className="lm-form-group">
                  <label>Status</label>
                  <select value={newLead.status} onChange={e => setNewLead({ ...newLead, status: e.target.value })}>
                    {STATUSES.map(s => <option key={s}>{s}</option>)}
                  </select>
                </div>
              </div>
              <div className="lm-form-row">
                <div className="lm-form-group">
                  <label>Deal value ({currency})</label>
                  <input type="number" placeholder="0" value={newLead.dealValue} onChange={e => setNewLead({ ...newLead, dealValue: Number(e.target.value) })} />
                </div>
                {isAdmin && availableUsers.length > 0 && (
                  <div className="lm-form-group">
                    <label>Assign To</label>
                    <select value={newLead.assignedTo} onChange={e => setNewLead({ ...newLead, assignedTo: e.target.value })}>
                      <option value="">Unassigned</option>
                      {availableUsers.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
                    </select>
                  </div>
                )}
              </div>
              <div className="lm-modal-footer">
                <button type="button" className="lm-btn-secondary" onClick={() => setShowAddModal(false)}>Cancel</button>
                <button type="submit" className="lm-btn-primary" disabled={syncing}>{syncing ? 'Creating…' : 'Create Lead'}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── Import CSV Modal ── */}
      {showImportModal && (
        <div className="lm-modal-overlay" onClick={closeImport}>
          <div className="lm-modal" onClick={e => e.stopPropagation()}>
            <div className="lm-modal-header">
              <h2>Import Leads (CSV)</h2>
              <button className="lm-modal-close" onClick={closeImport} aria-label="Close"><X size={18} /></button>
            </div>
            <div className="lm-modal-body">
              <p className="lm-import-hint">Upload a CSV file or paste its contents. The first row must be headers: <code>name, email, phone, company, source, status, value</code></p>
              <label
                className={`lm-dropzone${dragOver ? ' over' : ''}`}
                onDragOver={e => { e.preventDefault(); setDragOver(true); }}
                onDragLeave={() => setDragOver(false)}
                onDrop={e => { e.preventDefault(); setDragOver(false); loadCsvFile(e.dataTransfer.files?.[0]); }}
              >
                <input type="file" accept=".csv,.tsv,.txt,text/csv,text/plain" hidden
                  onChange={e => { loadCsvFile(e.target.files?.[0]); e.target.value = ''; }} />
                <strong>{csvFile ? <><FileText size={15} style={{ verticalAlign: -2, marginRight: 6 }} />{csvFile}</> : 'Choose a CSV file'}</strong>
                <span>{csvFile ? 'Click to pick a different file' : 'or drag it here · Excel: Save As → CSV first · max 5 MB'}</span>
              </label>
              <div className="lm-import-or">or paste</div>
              <textarea className="lm-csv-area" placeholder="name,email,phone,company&#10;John Doe,john@acme.com,9876543210,Acme" value={csvText}
                onChange={e => { setCsvText(e.target.value); setCsvFile(''); }} />
              {csvPreview && (
                <p className={`lm-import-summary${csvPreview.leads.length ? '' : ' bad'}`}>
                  {csvPreview.leads.length
                    ? `${csvPreview.leads.length} lead${csvPreview.leads.length === 1 ? '' : 's'} ready to import`
                    : 'No leads found. Check that the first row has headers and each lead has a name.'}
                  {csvPreview.skipped > 0 && ` · ${csvPreview.skipped} row${csvPreview.skipped === 1 ? '' : 's'} without a name will be skipped`}
                  {csvPreview.unknownHeaders.length > 0 && ` · ignored columns: ${csvPreview.unknownHeaders.join(', ')}`}
                </p>
              )}
            </div>
            <div className="lm-modal-footer">
              <button className="lm-btn-secondary" onClick={closeImport}>Cancel</button>
              <button className="lm-btn-primary" onClick={handleBulkImport} disabled={syncing || !csvPreview?.leads.length}>
                {syncing ? 'Importing…' : csvPreview?.leads.length ? `Import ${csvPreview.leads.length}` : 'Import Now'}
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog open={confirmBulkDelete} danger title={`Delete ${selectedIds.size} lead${selectedIds.size === 1 ? '' : 's'}?`} confirmLabel="Delete"
        message="They and their activity history will be removed. This cannot be undone."
        onConfirm={handleBulkDelete} onCancel={() => setConfirmBulkDelete(false)} />

      {/* ── Lead Detail Panel ── */}
      {(selectedLead || (linkedId && leads.find(l => (l.id || l._id) === linkedId))) && (
        <LeadDetailPanel lead={selectedLead || { ...leads.find(l => (l.id || l._id) === linkedId), id: linkedId }} onClose={() => setSelectedLead(null)}
          onLeadUpdated={(u) => {
            const id = u.id || u._id;
            // Erased leads disappear; other updates merge into the list.
            setLeads(prev => u._erased ? prev.filter(l => (l.id || l._id) !== id) : prev.map(l => ((l.id || l._id) === id ? { ...l, ...toListLead(u) } : l)));
            // Moved out of this campaign → drop it from the campaign's list.
            if (campaignId && u.crmCampaignId !== undefined && u.crmCampaignId !== campaignId && !u._erased) setLeads(prev => prev.filter(l => (l.id || l._id) !== id));
            onChanged?.();
          }}
          onLeadDeleted={(id) => { setLeads(prev => prev.filter(l => (l.id || l._id) !== id)); onChanged?.(); }} />
      )}
    </div>
  );
};

export default LeadManage;
