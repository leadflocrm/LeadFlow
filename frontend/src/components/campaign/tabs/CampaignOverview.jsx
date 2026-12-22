import React, { useState } from 'react';
import { useAuth } from '../../../context/AuthContext';
import { useToast } from '../../../context/ToastContext';
import { useMoney } from '../../../utils/money';
import { API } from './campaignUtils';

const SOURCES = ['Meta Ads', 'Instagram', 'Google Ads', 'Website', 'WhatsApp', 'IndiaMART', '99acres', 'Manual Entry', 'CSV Import'];
const STATUSES = ['Draft', 'Active', 'Paused', 'Ended'];
const STAGE_COLORS = { New: 'var(--app-accent)', Contacted: 'var(--app-blue)', 'In Progress': 'var(--app-amber)', Closed: 'var(--app-green)', Won: 'var(--app-green)', Lost: 'var(--app-red)' };

const pick = (c) => ({
  name: c.name || '', description: c.description || '', status: c.status || 'Draft', source: c.source || '',
  start_date: c.start_date || '', end_date: c.end_date || '', budget: c.budget ?? '',
});

const Details = ({ campaign, onCampaignChange, onLeadsChanged }) => {
  const { authFetch, isAdmin } = useAuth();
  const toast = useToast();
  const [form, setForm] = useState(pick(campaign));
  const [saving, setSaving] = useState(false);
  const dirty = JSON.stringify(form) !== JSON.stringify(pick(campaign));
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const save = async () => {
    setSaving(true);
    const r = await authFetch(`${API}/api/campaigns/${campaign.id}`, { method: 'PATCH', body: JSON.stringify(form) });
    setSaving(false);
    if (r.ok) { onCampaignChange(r.data); toast.success('Campaign saved'); } else toast.error(r.data?.message || 'Could not save');
  };

  const pullSource = async () => {
    const r = await authFetch(`${API}/api/campaigns/${campaign.id}/leads/by-source`, { method: 'POST', body: JSON.stringify({ source: campaign.source }) });
    if (r.ok) { toast.success(r.data.message); onLeadsChanged(); } else toast.error(r.data?.message || 'Failed');
  };

  const ro = !isAdmin;
  return (
    <div className="cw-card">
      <div className="cw-card-head">
        <div>
          <h3 className="cw-card-title">Details</h3>
          <p className="cw-card-sub">All optional, and you can change them any time.</p>
        </div>
        {isAdmin && <button className="cw-btn cw-btn-primary" onClick={save} disabled={!dirty || saving}>{saving ? 'Saving…' : dirty ? 'Save changes' : 'Saved'}</button>}
      </div>
      <div className="cw-form-grid">
        <label className="cw-field"><span>Name</span><input className="cw-input" value={form.name} onChange={set('name')} disabled={ro} maxLength={200} /></label>
        <label className="cw-field"><span>Status</span>
          <select className="cw-select" value={form.status} onChange={set('status')} disabled={ro}>{STATUSES.map(s => <option key={s}>{s}</option>)}</select>
        </label>
        <label className="cw-field cw-span"><span>Description / goal</span>
          <textarea className="cw-textarea" style={{ minHeight: 70 }} rows={3} value={form.description} onChange={set('description')} disabled={ro}
            placeholder="e.g. Diwali offer on 2BHK flats in Whitefield, target 40 site visits" maxLength={2000} />
        </label>
        <label className="cw-field"><span>Starts</span><input type="date" className="cw-input" value={form.start_date} onChange={set('start_date')} disabled={ro} /></label>
        <label className="cw-field"><span>Ends</span><input type="date" className="cw-input" value={form.end_date} onChange={set('end_date')} disabled={ro} /></label>
        <label className="cw-field"><span>Budget</span><input type="number" min="0" className="cw-input" value={form.budget} onChange={set('budget')} disabled={ro} placeholder="Optional" /></label>
        <label className="cw-field"><span>Add new leads from this source automatically</span>
          <input className="cw-input" list="cw-sources" value={form.source} onChange={set('source')} disabled={ro} placeholder="None: add leads by hand" />
          <datalist id="cw-sources">{SOURCES.map(s => <option key={s} value={s} />)}</datalist>
        </label>
      </div>
      {isAdmin && campaign.source && !dirty && (
        <div className="cw-row" style={{ marginTop: 12 }}>
          <span className="cw-hint">New "{campaign.source}" leads join this campaign automatically.</span>
          <button className="cw-btn" onClick={pullSource}>Also add existing "{campaign.source}" leads</button>
        </div>
      )}
    </div>
  );
};

const Team = ({ campaign, summary, users, onCampaignChange, onLeadsChanged }) => {
  const { authFetch } = useAuth();
  const toast = useToast();
  const [team, setTeam] = useState(campaign.team || []);
  const [busy, setBusy] = useState('');
  const active = users.filter(u => u.is_active !== false);
  const counts = Object.fromEntries((summary?.byAgent || []).map(a => [a.id, a.count]));
  const dirty = JSON.stringify([...team].sort()) !== JSON.stringify([...(campaign.team || [])].sort());
  const toggle = (id) => setTeam(t => (t.includes(id) ? t.filter(x => x !== id) : [...t, id]));

  const saveTeam = async () => {
    const r = await authFetch(`${API}/api/campaigns/${campaign.id}`, { method: 'PATCH', body: JSON.stringify({ team }) });
    if (r.ok) onCampaignChange(r.data); else toast.error(r.data?.message || 'Could not save team');
    return r.ok;
  };

  const distribute = async (onlyUnassigned) => {
    if (!onlyUnassigned && !window.confirm('Re-share ALL leads in this campaign evenly between the selected people? Leads may move from one person to another.')) return;
    setBusy(onlyUnassigned ? 'share' : 'rebalance');
    if (dirty && !(await saveTeam())) { setBusy(''); return; }
    const r = await authFetch(`${API}/api/campaigns/${campaign.id}/distribute`, { method: 'POST', body: JSON.stringify({ agentIds: team, onlyUnassigned }) });
    setBusy('');
    if (r.ok) { toast.success(r.data.message); onLeadsChanged(); } else toast.error(r.data?.message || 'Could not share leads');
  };

  return (
    <div className="cw-card">
      <div className="cw-card-head">
        <div>
          <h3 className="cw-card-title">Team</h3>
          <p className="cw-card-sub">Pick who works this campaign, then share its leads between them evenly. Each person sees their own leads and their part of the WhatsApp/SMS queue.</p>
        </div>
      </div>
      <div className="cw-team">
        {active.map(u => (
          <label key={u.id} className={`cw-member ${team.includes(u.id) ? 'on' : ''}`}>
            <input type="checkbox" checked={team.includes(u.id)} onChange={() => toggle(u.id)} />
            <span className="cw-avatar">{(u.name || '?')[0].toUpperCase()}</span>
            <span>{u.name}{u.role === 'admin' ? ' (manager)' : ''}</span>
            <span className="cw-member-count">{counts[u.id] || 0} lead{counts[u.id] === 1 ? '' : 's'}</span>
          </label>
        ))}
        {active.length === 0 && <div className="cw-empty">Add employees in Settings → Team first.</div>}
      </div>
      <div className="cw-row" style={{ marginTop: 14 }}>
        <button className="cw-btn cw-btn-primary" disabled={!team.length || !summary?.unassigned || !!busy} onClick={() => distribute(true)}>
          {busy === 'share' ? 'Sharing…' : `Share ${summary?.unassigned ?? 0} unassigned lead${summary?.unassigned === 1 ? '' : 's'}`}
        </button>
        <button className="cw-btn" disabled={!team.length || !summary?.total || !!busy} onClick={() => distribute(false)}>
          {busy === 'rebalance' ? 'Re-sharing…' : 'Re-share all evenly'}
        </button>
        {dirty && <button className="cw-btn" onClick={saveTeam}>Save team</button>}
      </div>
    </div>
  );
};

const CampaignOverview = ({ campaign, summary, users, onCampaignChange, onLeadsChanged }) => {
  const { isAdmin } = useAuth();
  const money = useMoney();
  const s = summary;
  const stats = [
    { label: 'Leads', value: s?.total ?? '—' },
    { label: 'Unassigned', value: s?.unassigned ?? '—' },
    { label: 'Reachable by email', value: s?.emailable ?? '—' },
    { label: 'Reachable on WhatsApp', value: s?.whatsappable ?? '—' },
    { label: 'Won', value: s ? `${s.won}${s.wonValue ? ` · ${money(s.wonValue, { compact: true })}` : ''}` : '—' },
  ];
  if (campaign.budget) stats.push({ label: 'Budget', value: money(campaign.budget, { compact: true }) });
  const stages = Object.entries(s?.byStatus || {}).sort((a, b) => b[1] - a[1]);

  return (
    <div className="cw-pane">
      <div className="cw-stats">
        {stats.map(x => <div key={x.label} className="cw-stat"><div className="cw-stat-val">{x.value}</div><div className="cw-stat-lbl">{x.label}</div></div>)}
      </div>
      <div className="cw-grid-2">
        <Details key={JSON.stringify(pick(campaign))} campaign={campaign} onCampaignChange={onCampaignChange} onLeadsChanged={onLeadsChanged} />
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          {isAdmin && <Team key={(campaign.team || []).join()} campaign={campaign} summary={s} users={users} onCampaignChange={onCampaignChange} onLeadsChanged={onLeadsChanged} />}
          <div className="cw-card">
            <h3 className="cw-card-title" style={{ marginBottom: 12 }}>Leads by stage</h3>
            {stages.length ? (
              <div className="cw-breakdown">
                {stages.map(([st, n]) => (
                  <div key={st} className="cw-breakdown-row">
                    <span>{st}</span>
                    <div className="cw-bar"><i style={{ width: `${(n / s.total) * 100}%`, background: STAGE_COLORS[st] || 'var(--app-accent)' }} /></div>
                    <span>{n}</span>
                  </div>
                ))}
              </div>
            ) : <div className="cw-empty">No leads yet. Add them in the Leads tab.</div>}
          </div>
        </div>
      </div>
    </div>
  );
};

export default CampaignOverview;
