import React, { useEffect, useMemo, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import LeadManage from '../lead-manage/LeadManage';
import CampaignOverview from './tabs/CampaignOverview';
import CampaignEmail from './tabs/CampaignEmail';
import CampaignWhatsApp from './tabs/CampaignWhatsApp';
import CampaignSms from './tabs/CampaignSms';
import { API } from './tabs/campaignUtils';
import './CampaignDetail.css';
import './workspace.css';

const STATUS_COLORS = {
  Active:  { color: '#4ade80', bg: 'rgba(74,222,128,0.1)',  border: 'rgba(74,222,128,0.3)' },
  Draft:   { color: '#a78bfa', bg: 'rgba(167,139,250,0.1)', border: 'rgba(167,139,250,0.3)' },
  Paused:  { color: '#fbbf24', bg: 'rgba(251,191,36,0.1)',  border: 'rgba(251,191,36,0.3)' },
  Ended:   { color: '#9ca3af', bg: 'rgba(156,163,175,0.1)', border: 'rgba(156,163,175,0.3)' },
};

const TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'leads', label: 'Leads' },
  { id: 'email', label: 'Email' },
  { id: 'whatsapp', label: 'WhatsApp' },
  { id: 'sms', label: 'SMS' },
];

// Pick leads that are not in any campaign yet.
const AddExistingLeads = ({ campaignId, onClose, onAdded }) => {
  const { authFetch } = useAuth();
  const toast = useToast();
  const [leads, setLeads] = useState(null);
  const [q, setQ] = useState('');
  const [picked, setPicked] = useState(new Set());
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    authFetch(`${API}/api/leads?noCampaign=1`).then(r => setLeads(r.ok ? r.data : []));
  }, [authFetch]);

  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (leads || []).filter(l => !s || [l.name, l.email, l.phone, l.source].some(v => String(v || '').toLowerCase().includes(s)));
  }, [leads, q]);
  const allShownPicked = shown.length > 0 && shown.every(l => picked.has(l._id));
  const toggle = (id) => setPicked(p => { const n = new Set(p); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const toggleAll = () => setPicked(p => {
    const n = new Set(p);
    shown.forEach(l => (allShownPicked ? n.delete(l._id) : n.add(l._id)));
    return n;
  });

  const add = async () => {
    setSaving(true);
    const r = await authFetch(`${API}/api/campaigns/${campaignId}/leads`, { method: 'POST', body: JSON.stringify({ leadIds: [...picked] }) });
    setSaving(false);
    if (r.ok) { toast.success(r.data.message); onAdded(); onClose(); } else toast.error(r.data?.message || 'Could not add leads');
  };

  return (
    <div className="cw-overlay" onClick={onClose}>
      <div className="cw-modal wide" onClick={e => e.stopPropagation()}>
        <h3>Add existing leads</h3>
        <p className="cw-hint" style={{ margin: 0 }}>Leads that aren't in any campaign yet.</p>
        <div className="cw-row">
          <input className="cw-input" style={{ flex: 1, minWidth: 200 }} placeholder="Search name, email, phone or source…" value={q} onChange={e => setQ(e.target.value)} autoFocus />
          <button className="cw-btn" onClick={toggleAll} disabled={!shown.length}>{allShownPicked ? 'Unselect shown' : `Select ${shown.length} shown`}</button>
        </div>
        <div className="cw-pick-list">
          {leads === null ? <div className="cw-empty">Loading…</div>
            : shown.length === 0 ? <div className="cw-empty">{leads.length ? 'No leads match.' : 'Every lead is already in a campaign.'}</div>
              : shown.slice(0, 500).map(l => (
                <label key={l._id} className="cw-pick">
                  <input type="checkbox" checked={picked.has(l._id)} onChange={() => toggle(l._id)} />
                  <span>{l.name}<br /><small>{[l.email, l.phone].filter(Boolean).join(' · ')}</small></span>
                  <small>{l.source}</small>
                </label>
              ))}
        </div>
        {shown.length > 500 && <span className="cw-hint">Showing the first 500. Search to narrow down, or use "Select shown" to pick all {shown.length}.</span>}
        <div className="cw-row" style={{ justifyContent: 'flex-end' }}>
          <button className="cw-btn" onClick={onClose}>Cancel</button>
          <button className="cw-btn cw-btn-primary" onClick={add} disabled={!picked.size || saving}>{saving ? 'Adding…' : `Add ${picked.size || ''} lead${picked.size === 1 ? '' : 's'}`}</button>
        </div>
      </div>
    </div>
  );
};

const CampaignDetail = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const { authFetch, isAdmin } = useAuth();
  const toast = useToast();
  const [campaign, setCampaign] = useState(null);
  const [summary, setSummary] = useState(null);
  const [users, setUsers] = useState([]);
  const [notFound, setNotFound] = useState(false);
  const [tab, setTab] = useState(() => new URLSearchParams(location.search).get('tab') || 'overview');
  const [leadsKey, setLeadsKey] = useState(0);
  const [showAdd, setShowAdd] = useState(false);

  // Bumping summaryTick refetches the overview numbers (after leads are added, shared…).
  const [summaryTick, setSummaryTick] = useState(0);
  const loadSummary = () => setSummaryTick(n => n + 1);
  useEffect(() => {
    authFetch(`${API}/api/campaigns/${id}/summary`).then(r => { if (r.ok) setSummary(r.data); });
  }, [authFetch, id, summaryTick]);

  useEffect(() => {
    authFetch(`${API}/api/campaigns/${id}`).then(r => { if (r.ok) setCampaign(r.data); else setNotFound(true); });
    if (isAdmin) authFetch(`${API}/api/auth/users`).then(r => { if (r.ok) setUsers(r.data || []); });
  }, [authFetch, id, isAdmin]);

  const switchTab = (t) => {
    setTab(t);
    const u = new URL(location.href);
    u.searchParams.set('tab', t);
    history.replaceState(null, '', u);
    if (t === 'overview') loadSummary();
  };

  const leadsChanged = () => { loadSummary(); setLeadsKey(k => k + 1); };
  const leadsEdited = () => loadSummary();

  const setStatus = async (status) => {
    const r = await authFetch(`${API}/api/campaigns/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) });
    if (r.ok) setCampaign(r.data); else toast.error(r.data?.message || 'Could not change status');
  };

  const remove = async () => {
    if (!window.confirm(`Delete campaign "${campaign.name}"? Its leads stay in your CRM.`)) return;
    const r = await authFetch(`${API}/api/campaigns/${id}`, { method: 'DELETE' });
    if (r.ok) navigate('/app/campaign'); else toast.error(r.data?.message || 'Could not delete');
  };

  if (notFound) return (
    <div className="cd-not-found">
      <h2>Campaign not found</h2>
      <button className="cd-back-btn" onClick={() => navigate('/app/campaign')}>← Back to campaigns</button>
    </div>
  );
  if (!campaign) return <div className="cd-loading">Loading campaign…</div>;

  const sc = STATUS_COLORS[campaign.status] || STATUS_COLORS.Ended;
  // The team list for filters: people who hold leads here, plus the campaign team.
  const team = (() => {
    const map = new Map((summary?.byAgent || []).map(a => [a.id, { id: a.id, name: a.name }]));
    users.filter(u => (campaign.team || []).includes(u.id)).forEach(u => map.set(u.id, { id: u.id, name: u.name }));
    return [...map.values()];
  })();
  const props = { campaign, summary, team, onCampaignChange: setCampaign };

  return (
    <div className="cd-page">
      {showAdd && <AddExistingLeads campaignId={id} onClose={() => setShowAdd(false)} onAdded={leadsChanged} />}

      <div className="cd-header">
        <button className="cd-back" onClick={() => navigate('/app/campaign')}>← Campaigns</button>
        <div className="cd-header-center">
          <h1 className="cd-title">{campaign.name}</h1>
          <div className="cd-header-meta">
            <span className="cd-status-badge" style={{ color: sc.color, background: sc.bg, borderColor: sc.border }}>
              <span className="cd-dot" style={{ background: sc.color }} />{campaign.status}
            </span>
            <span className="cd-source-chip">{(summary?.total ?? campaign.lead_count ?? 0).toLocaleString()} leads</span>
            {campaign.source && <span className="cd-source-chip">Auto-adds {campaign.source}</span>}
          </div>
        </div>
        {isAdmin && (
          <div className="cd-header-actions">
            {campaign.status === 'Active'
              ? <button className="cd-btn-outline" onClick={() => setStatus('Paused')}>Pause</button>
              : campaign.status !== 'Ended' && <button className="cd-btn-primary" onClick={() => setStatus('Active')}>Activate</button>}
            <button className="cd-btn-outline cd-btn-danger" onClick={remove}>Delete</button>
          </div>
        )}
      </div>

      <div className="cd-tabs">
        {TABS.map(t => (
          <button key={t.id} className={`cd-tab ${tab === t.id ? 'active' : ''}`} onClick={() => switchTab(t.id)}>{t.label}</button>
        ))}
      </div>

      <div className="cd-content">
        {tab === 'overview' && <CampaignOverview {...props} users={users} onLeadsChanged={leadsChanged} />}
        {tab === 'leads' && <LeadManage key={leadsKey} campaignId={id} onChanged={leadsEdited} onAddExisting={() => setShowAdd(true)} />}
        {tab === 'email' && <CampaignEmail {...props} />}
        {tab === 'whatsapp' && <CampaignWhatsApp {...props} />}
        {tab === 'sms' && <CampaignSms {...props} />}
      </div>
    </div>
  );
};

export default CampaignDetail;
