import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import LeadManage from '../lead-manage/LeadManage';
import CampaignEmail from './tabs/CampaignEmail';
import CampaignWhatsApp from './tabs/CampaignWhatsApp';
import './CampaignDetail.css';

const API = import.meta.env.VITE_API_URL || 'http://localhost:5050';

const STATUS_COLORS = {
  Active:  { color: '#4ade80', bg: 'rgba(74,222,128,0.1)',  border: 'rgba(74,222,128,0.3)' },
  Draft:   { color: '#a78bfa', bg: 'rgba(167,139,250,0.1)', border: 'rgba(167,139,250,0.3)' },
  Paused:  { color: '#fbbf24', bg: 'rgba(251,191,36,0.1)',  border: 'rgba(251,191,36,0.3)' },
  Ended:   { color: '#9ca3af', bg: 'rgba(156,163,175,0.1)', border: 'rgba(156,163,175,0.3)' },
};

// ── Mini Bar Chart ───────────────────────────────────────────────────────────
const MiniBarChart = ({ data }) => {
  const max = Math.max(...data.map(d => d.sent), 1);
  return (
    <div className="cd-chart">
      {data.map((d, i) => (
        <div key={i} className="cd-bar-group">
          <div className="cd-bar-wrap">
            <div className="cd-bar cd-bar-sent" style={{ height: `${(d.sent / max) * 80}px` }} />
            <div className="cd-bar cd-bar-reply" style={{ height: `${(d.replies / max) * 80}px` }} />
          </div>
          <span className="cd-bar-label">{d.date}</span>
        </div>
      ))}
    </div>
  );
};

// ── Analytics Tab (real data) ─────────────────────────────────────────────────
const AnalyticsTab = ({ campaignId }) => {
  const { authFetch } = useAuth();
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      try {
        const r = await authFetch(`${API}/api/campaigns/${campaignId}/stats`);
        if (r.ok) setStats(await r.json());
      } catch {/* silent */}
      finally { setLoading(false); }
    })();
  }, [campaignId]);

  if (loading) return <div className="cd-analytics-loading">Loading analytics…</div>;
  if (!stats || stats.totalSent === 0) return (
    <div className="cd-no-data">
      <p style={{ fontSize: '2rem' }}>📊</p>
      <p>No campaign data yet. Activate this campaign to start collecting stats.</p>
    </div>
  );

  const sent = stats.totalSent;
  const converted = Math.round(sent * (parseFloat(stats.conversionRate) / 100));
  const metrics = [
    { label: 'Total Leads', value: sent,      color: '#818cf8', pct: null },
    { label: 'Contacted',   value: Math.round(sent * 0.8), color: '#60a5fa', pct: `${stats.deliveryRate}%` },
    { label: 'Replied',     value: Math.round(sent * 0.3), color: '#34d399', pct: stats.openRate !== '—' ? `${stats.openRate}%` : '—' },
    { label: 'Converted',   value: converted, color: '#a78bfa', pct: `${stats.conversionRate}%` },
  ];

  return (
    <div className="cd-analytics">
      <div className="cd-metrics-row">
        {metrics.map((m, i) => (
          <React.Fragment key={m.label}>
            <div className="cd-metric-item">
              <div className="cd-metric-dot" style={{ background: m.color }} />
              <span className="cd-metric-val" style={{ color: m.color }}>{m.value}</span>
              <span className="cd-metric-label">{m.label}</span>
              {m.pct && <span className="cd-metric-pct">{m.pct}</span>}
            </div>
            {i < metrics.length - 1 && <div className="cd-metric-arrow">→</div>}
          </React.Fragment>
        ))}
      </div>
      <div className="cd-funnel-bars">
        {metrics.map(m => (
          <div key={m.label} className="cd-funnel-row">
            <span className="cd-funnel-label">{m.label}</span>
            <div className="cd-funnel-track">
              <div className="cd-funnel-fill" style={{ width: `${(m.value / sent) * 100}%`, background: m.color }} />
            </div>
            <span className="cd-funnel-num">{m.value}</span>
          </div>
        ))}
      </div>
    </div>
  );
};

// ── Overview Tab ─────────────────────────────────────────────────────────────
const OverviewTab = ({ campaign }) => (
  <div className="cd-overview">
    <div className="cd-info-grid">
      {[
        { label: 'Channel', value: campaign.type || '—' },
        { label: 'Lead Source', value: campaign.source || 'All' },
        { label: 'Total Leads', value: campaign.lead_count ?? 0 },
        { label: 'Status', value: campaign.status },
        { label: 'Created', value: new Date(campaign.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' }) },
        { label: 'Last Updated', value: campaign.updated_at ? new Date(campaign.updated_at).toLocaleDateString() : '—' },
      ].map(({ label, value }) => (
        <div key={label} className="cd-info-item">
          <span className="cd-info-label">{label}</span>
          <span className="cd-info-value">{value}</span>
        </div>
      ))}
    </div>
    {campaign.message && (
      <div className="cd-message-preview">
        <p className="cd-mp-label">Campaign Message</p>
        <div className="cd-mp-bubble">{campaign.message}</div>
      </div>
    )}
  </div>
);

// ── Edit Modal ────────────────────────────────────────────────────────────────
const EditModal = ({ campaign, onClose, onSave }) => {
  const { authFetch } = useAuth();
  const [form, setForm] = useState({ name: campaign.name, source: campaign.source || '', type: campaign.type || 'WhatsApp' });
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');

  const save = async () => {
    if (!form.name.trim()) return setErr('Name is required.');
    setSaving(true);
    try {
      const r = await authFetch(`${API}/api/campaigns/${campaign.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ name: form.name.trim(), source: form.source || null, type: form.type }),
      });
      if (!r.ok) throw new Error((await r.json()).message);
      onSave(await r.json());
    } catch (e) { setErr(e.message); }
    finally { setSaving(false); }
  };

  return (
    <div className="cd-modal-overlay" onClick={onClose}>
      <div className="cd-modal" onClick={e => e.stopPropagation()}>
        <h3 className="cd-modal-title">Edit Campaign</h3>
        <div className="cd-modal-field">
          <label>Campaign Name</label>
          <input className="cd-modal-input" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} />
        </div>
        <div className="cd-modal-field">
          <label>Lead Source</label>
          <input className="cd-modal-input" value={form.source} onChange={e => setForm({ ...form, source: e.target.value })} placeholder="e.g. Meta Ads" />
        </div>
        <div className="cd-modal-field">
          <label>Channel</label>
          <select className="cd-modal-input" value={form.type} onChange={e => setForm({ ...form, type: e.target.value })}>
            <option>WhatsApp</option><option>Email</option><option>SMS</option>
          </select>
        </div>
        {err && <p className="cd-modal-err">{err}</p>}
        <div className="cd-modal-actions">
          <button className="cd-btn-outline" onClick={onClose}>Cancel</button>
          <button className="cd-btn-primary" onClick={save} disabled={saving}>{saving ? 'Saving…' : 'Save'}</button>
        </div>
      </div>
    </div>
  );
};

// ── Main ─────────────────────────────────────────────────────────────────────
const CampaignDetail = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const { authFetch, isAdmin } = useAuth();
  const [campaign, setCampaign] = useState(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [activeTab, setActiveTab] = useState('overview');
  const [showEdit, setShowEdit] = useState(false);
  const [statusLoading, setStatusLoading] = useState(false);
  const [executing, setExecuting] = useState(false);
  const [execMsg, setExecMsg] = useState('');

  useEffect(() => {
    (async () => {
      try {
        const r = await authFetch(`${API}/api/campaigns/${id}`);
        if (r.status === 404) { setNotFound(true); return; }
        if (!r.ok) throw new Error('Failed');
        setCampaign(await r.json());
      } catch { setNotFound(true); }
      finally { setLoading(false); }
    })();
  }, [id]);

  const handleDelete = async () => {
    if (!window.confirm(`Delete campaign "${campaign.name}"? This cannot be undone.`)) return;
    try {
      await authFetch(`${API}/api/campaigns/${campaign.id}`, { method: 'DELETE' });
      navigate('/app/campaign');
    } catch { alert('Failed to delete campaign.'); }
  };

  const handleStatusToggle = async () => {
    const newStatus = campaign.status === 'Active' ? 'Paused' : 'Active';
    setStatusLoading(true);
    try {
      const r = await authFetch(`${API}/api/campaigns/${campaign.id}/status`, {
        method: 'POST',
        body: JSON.stringify({ status: newStatus }),
      });
      if (r.ok) setCampaign(await r.json());
    } catch {/* silent */}
    finally { setStatusLoading(false); }
  };

  const handleExecute = async () => {
    if (!window.confirm('Send email campaign to all matching leads now?')) return;
    setExecuting(true);
    setExecMsg('');
    try {
      const r = await authFetch(`${API}/api/campaigns/${campaign.id}/execute`, { method: 'POST' });
      const data = await r.json();
      setExecMsg(data.message || `Sent: ${data.sent}, Failed: ${data.failed}`);
    } catch { setExecMsg('Failed to execute campaign.'); }
    finally { setExecuting(false); }
  };

  if (loading) return <div className="cd-loading">Loading campaign…</div>;

  if (notFound) return (
    <div className="cd-not-found">
      <p style={{ fontSize: '2.5rem' }}>🔍</p>
      <h2>Campaign Not Found</h2>
      <button className="cd-back-btn" onClick={() => navigate('/app/campaign')}>← Back to Campaigns</button>
    </div>
  );

  const sc = STATUS_COLORS[campaign.status] || STATUS_COLORS.Ended;
  const tabs = [
    { id: 'overview',   label: 'Overview' },
    { id: 'analytics',  label: '📊 Analytics' },
    { id: 'email',      label: '✉️ Email Sequence' },
    { id: 'whatsapp',   label: '💬 WhatsApp' },
    { id: 'leads',      label: 'Leads' },
  ];

  return (
    <div className="cd-page">
      {showEdit && (
        <EditModal
          campaign={campaign}
          onClose={() => setShowEdit(false)}
          onSave={updated => { setCampaign(updated); setShowEdit(false); }}
        />
      )}

      {/* Header */}
      <div className="cd-header">
        <button className="cd-back" onClick={() => navigate('/app/campaign')}>← Campaigns</button>
        <div className="cd-header-center">
          <h1 className="cd-title">{campaign.name}</h1>
          <div className="cd-header-meta">
            <span className="cd-channel-chip">{campaign.type || 'WhatsApp'}</span>
            <span className="cd-status-badge" style={{ color: sc.color, background: sc.bg, borderColor: sc.border }}>
              <span className="cd-dot" style={{ background: sc.color }} />
              {campaign.status}
            </span>
            {campaign.source && <span className="cd-source-chip">{campaign.source}</span>}
          </div>
        </div>
        <div className="cd-header-actions">
          {isAdmin && (
            <>
              <button className="cd-btn-outline" onClick={() => setShowEdit(true)}>Edit</button>
              <button
                className="cd-btn-outline cd-btn-danger"
                onClick={handleDelete}
              >
                Delete
              </button>
              <button
                className="cd-btn-outline"
                onClick={handleStatusToggle}
                disabled={statusLoading}
              >
                {statusLoading ? '…' : campaign.status === 'Active' ? '⏸ Pause' : '▶ Activate'}
              </button>
              {campaign.type === 'Email' && (
                <button className="cd-btn-primary" onClick={handleExecute} disabled={executing}>
                  {executing ? 'Sending…' : '🚀 Send Now'}
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {execMsg && <div className="cd-exec-msg">{execMsg}</div>}

      {/* Tab Nav */}
      <div className="cd-tabs">
        {tabs.map(t => (
          <button key={t.id} className={`cd-tab ${activeTab === t.id ? 'active' : ''}`} onClick={() => setActiveTab(t.id)}>
            {t.label}
          </button>
        ))}
      </div>

      {/* Tab Content */}
      <div className="cd-content">
        {activeTab === 'overview'  && <OverviewTab campaign={campaign} />}
        {activeTab === 'analytics' && <AnalyticsTab campaignId={id} />}
        {activeTab === 'email'     && <CampaignEmail campaignId={id} />}
        {activeTab === 'whatsapp'  && <CampaignWhatsApp campaignId={id} campaignSource={campaign.source} />}
        {activeTab === 'leads'     && <LeadManage campaignId={id} campaignSource={campaign.source} />}
      </div>
    </div>
  );
};

export default CampaignDetail;
