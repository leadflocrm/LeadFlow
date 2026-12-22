import React, { useEffect, useState } from 'react';
import { Save, Trash2 } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import ConfirmDialog from '../ui/ConfirmDialog';
import { toListLead } from '../../utils/leadShape';

const API = import.meta.env.VITE_API_URL || 'http://localhost:5050';
const STATUSES = ['New', 'Contacted', 'In Progress', 'Closed', 'Lost'];
const SOURCES = ['Meta Ads', 'Instagram', 'Google Ads', 'Website', 'WhatsApp', 'IndiaMART', '99acres', 'Manual Entry', 'CSV Import'];

const toForm = (l) => ({
  name: l.name || '', email: l.email || '', phone: l.phone || '', companyName: l.companyName ?? l.company_name ?? '',
  source: l.source || '', status: l.status || 'New', dealValue: l.dealValue ?? l.deal_value ?? 0,
  assignedTo: l.assigned_to || '', crmCampaignId: l.crmCampaignId ?? l.crm_campaign_id ?? '', notes: l.notes || '',
});

// Edit every field of a lead, reassign it, move it to a campaign, or delete it.
const LeadDetailsForm = ({ leadId, onSaved, onDeleted }) => {
  const { authFetch, isAdmin } = useAuth();
  const toast = useToast();
  const [lead, setLead] = useState(null);
  const [form, setForm] = useState(null);
  const [users, setUsers] = useState([]);
  const [campaigns, setCampaigns] = useState([]);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    let alive = true;
    authFetch(`${API}/api/leads/${leadId}`).then(r => {
      if (!alive) return;
      if (r.ok) { setLead(r.data); setForm(toForm(r.data)); } else toast.error(r.data?.message || 'Could not load this lead');
    });
    if (isAdmin) {
      authFetch(`${API}/api/auth/users`).then(r => { if (alive && r.ok) setUsers((r.data || []).filter(u => u.is_active !== false)); });
      authFetch(`${API}/api/campaigns`).then(r => { if (alive && r.ok) setCampaigns(r.data || []); });
    }
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authFetch, leadId, isAdmin]);

  if (!form) return <div className="loading-state">Loading details…</div>;

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const original = toForm(lead);
  const changed = Object.keys(form).filter(k => String(form[k] ?? '') !== String(original[k] ?? ''));

  const save = async () => {
    if (!form.name.trim()) { toast.error('Name is required.'); return; }
    setSaving(true);
    const body = Object.fromEntries(changed.map(k => [k, k === 'dealValue' ? Number(form[k]) || 0 : form[k]]));
    const r = await authFetch(`${API}/api/leads/${leadId}`, { method: 'PATCH', body: JSON.stringify(body) });
    setSaving(false);
    if (!r.ok) { toast.error([r.data?.message || 'Could not save', r.data?.error].filter(Boolean).join(': ')); return; }
    const next = { ...lead, ...r.data, crmCampaignId: r.data.crm_campaign_id ?? null,
      assigned_to_name: users.find(u => u.id === r.data.assigned_to)?.name ?? lead.assigned_to_name };
    setLead(next); setForm(toForm(next));
    toast.success('Lead saved');
    onSaved?.(toListLead(next));
  };

  const remove = async () => {
    setConfirmDelete(false);
    const r = await authFetch(`${API}/api/leads/${leadId}`, { method: 'DELETE' });
    if (r.ok) { toast.success('Lead deleted'); onDeleted?.(leadId); } else toast.error(r.data?.message || 'Could not delete');
  };

  return (
    <div className="lead-form">
      <div className="lead-form-grid">
        <label className="lead-field lead-span"><span>Name</span><input value={form.name} onChange={set('name')} maxLength={200} /></label>
        <label className="lead-field"><span>Email</span><input type="email" value={form.email} onChange={set('email')} /></label>
        <label className="lead-field"><span>Phone</span><input value={form.phone} onChange={set('phone')} placeholder="+91 98765 43210" /></label>
        <label className="lead-field"><span>Company</span><input value={form.companyName} onChange={set('companyName')} /></label>
        <label className="lead-field"><span>Deal value</span><input type="number" min="0" value={form.dealValue} onChange={set('dealValue')} /></label>
        <label className="lead-field"><span>Status</span>
          <select value={form.status} onChange={set('status')}>{STATUSES.map(s => <option key={s}>{s}</option>)}</select>
        </label>
        <label className="lead-field"><span>Source</span>
          <input list="lead-sources" value={form.source} onChange={set('source')} />
          <datalist id="lead-sources">{SOURCES.map(s => <option key={s} value={s} />)}</datalist>
        </label>
        {isAdmin && (
          <>
            <label className="lead-field"><span>Assigned to</span>
              <select value={form.assignedTo} onChange={set('assignedTo')}>
                <option value="">Unassigned</option>
                {users.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
              </select>
            </label>
            <label className="lead-field"><span>Campaign</span>
              <select value={form.crmCampaignId} onChange={set('crmCampaignId')}>
                <option value="">No campaign</option>
                {campaigns.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </label>
          </>
        )}
        <label className="lead-field lead-span"><span>Notes</span><textarea rows={4} value={form.notes} onChange={set('notes')} placeholder="Anything the team should know…" /></label>
      </div>
      <div className="lead-form-actions">
        {isAdmin && <button className="btn-secondary lead-delete" onClick={() => setConfirmDelete(true)}><Trash2 size={14} /> Delete lead</button>}
        <span style={{ flex: 1 }} />
        {changed.length > 0 && <button className="btn-secondary" onClick={() => setForm(original)}>Undo changes</button>}
        <button className="btn-primary" onClick={save} disabled={!changed.length || saving}><Save size={14} /> {saving ? 'Saving…' : 'Save'}</button>
      </div>
      <ConfirmDialog open={confirmDelete} danger title="Delete this lead?" confirmLabel="Delete"
        message={`${lead.name} and their activity history will be removed. This cannot be undone.`}
        onConfirm={remove} onCancel={() => setConfirmDelete(false)} />
    </div>
  );
};

export default LeadDetailsForm;
