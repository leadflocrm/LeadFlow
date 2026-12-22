import React, { useState, useEffect, useCallback } from 'react';
import { Users, Plus, Book, Trash2, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import './TeamSettings.css';
import { asArray } from '../../utils/asArray';

const API = import.meta.env.VITE_API_URL || 'http://localhost:5050';
const roleLabel = (r) => (r === 'admin' ? 'Manager' : 'Employee');

const TeamSettings = () => {
  const { authFetch, user } = useAuth();
  const toast = useToast?.();
  const notify = (type, msg) => (toast?.[type] ? toast[type](msg) : window.alert(msg));

  const [members, setMembers] = useState([]);
  const [license, setLicense] = useState(null);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ name: '', email: '', password: '', phone: '' });
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    const [u, s] = await Promise.all([
      authFetch(`${API}/api/auth/users`), authFetch(`${API}/api/subscription/current`),
    ]);
    if (u.ok) setMembers(asArray(await u.json()));
    if (s.ok) setLicense(await s.json());
  }, [authFetch]);

  useEffect(() => { load(); }, [load]);

  const seatsFull = license && license.employees >= license.maxEmployees;

  const addEmployee = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const r = await authFetch(`${API}/api/auth/register`, { method: 'POST', body: JSON.stringify(form) });
      const d = await r.json();
      if (!r.ok) return notify('error', d.message || 'Could not add employee.');
      notify('success', 'Employee added.');
      setForm({ name: '', email: '', password: '', phone: '' });
      setShowForm(false);
      load();
    } finally { setSaving(false); }
  };

  const toggleActive = async (m) => {
    const r = await authFetch(`${API}/api/auth/users/${m.id}`, { method: 'PATCH', body: JSON.stringify({ isActive: !m.is_active }) });
    if (!r.ok) return notify('error', (await r.json()).message || 'Update failed.');
    load();
  };

  const remove = async (m) => {
    if (!window.confirm(`Remove ${m.name}? Their login will be deleted. Their leads become unassigned.`)) return;
    const r = await authFetch(`${API}/api/auth/users/${m.id}`, { method: 'DELETE' });
    if (!r.ok) return notify('error', (await r.json()).message || 'Delete failed.');
    load();
  };

  return (
    <div className="team-container">
      <div className="team-section-header">
        <div className="team-title-group">
          <div className="team-icon-box"><Users size={24} /></div>
          <div>
            <h2 className="team-title">Team</h2>
            <p className="team-subtitle">
              One manager and up to {license?.maxEmployees ?? '–'} employees on your license
              {license ? ` (${license.employees} used)` : ''}.
            </p>
          </div>
        </div>
        <button className="team-add-btn" onClick={() => setShowForm(s => !s)} disabled={seatsFull}
          title={seatsFull ? 'Employee limit reached — contact us to upgrade' : ''}>
          {showForm ? <X size={16} /> : <Plus size={16} />}
          {showForm ? 'Cancel' : 'Add Employee'}
        </button>
      </div>

      {showForm && (
        <form onSubmit={addEmployee} className="team-table-container" style={{ padding: 16, display: 'grid', gap: 10, gridTemplateColumns: 'repeat(auto-fit,minmax(200px,1fr))', alignItems: 'end' }}>
          <input className="team-input" placeholder="Full name" value={form.name} required
            onChange={e => setForm({ ...form, name: e.target.value })} style={inputStyle} />
          <input className="team-input" type="email" placeholder="Work email" value={form.email} required
            onChange={e => setForm({ ...form, email: e.target.value })} style={inputStyle} />
          <input className="team-input" type="tel" placeholder="Mobile (for calling)" value={form.phone}
            onChange={e => setForm({ ...form, phone: e.target.value })} style={inputStyle} />
          <input className="team-input" type="password" placeholder="Temporary password (8+, A-Z, 0-9)" value={form.password} required minLength={8}
            onChange={e => setForm({ ...form, password: e.target.value })} style={inputStyle} />
          <button className="team-add-btn" disabled={saving}>{saving ? 'Adding…' : 'Create Employee'}</button>
        </form>
      )}

      <div className="team-table-container">
        <table className="team-table">
          <thead>
            <tr><th>Name</th><th>Email</th><th>Mobile</th><th>Role</th><th>Status</th><th></th></tr>
          </thead>
          <tbody>
            {members.map(m => (
              <tr key={m.id}>
                <td>{m.name}</td>
                <td>{m.email}</td>
                <td>{m.phone || <span style={{ opacity: .6 }}>—</span>}</td>
                <td><span className={`team-role-badge ${m.role === 'admin' ? 'admin' : 'member'}`}>{roleLabel(m.role)}</span></td>
                <td>{m.is_active ? 'Active' : 'Disabled'}</td>
                <td style={{ whiteSpace: 'nowrap' }}>
                  {m.role !== 'admin' && m.id !== user?.id && (
                    <>
                      <button className="team-edit-btn" onClick={() => toggleActive(m)}>{m.is_active ? 'Disable' : 'Enable'}</button>{' '}
                      <button className="team-edit-btn" onClick={() => remove(m)} aria-label={`Remove ${m.name}`}><Trash2 size={14} /></button>
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="team-guide-card">
        <div className="team-guide-left">
          <div className="team-guide-icon"><Book size={20} /></div>
          <div>
            <h4 className="team-guide-title">Roles</h4>
            <p className="team-guide-subtitle">The Manager has full access. Employees see and work on their own leads, campaigns and chat.</p>
          </div>
        </div>
      </div>
    </div>
  );
};

const inputStyle = { padding: '10px 12px', borderRadius: 8, border: '1px solid rgba(128,128,128,.35)', background: 'transparent', color: 'inherit' };

export default TeamSettings;
