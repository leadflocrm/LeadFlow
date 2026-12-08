import React, { useState } from 'react';
import { useAuth } from '../../context/AuthContext';

const API = import.meta.env.VITE_API_URL || 'http://localhost:5050';

const Register = ({ onCancel, onSuccess }) => {
  const { authFetch } = useAuth();
  const [form, setForm] = useState({ name: '', email: '', password: '', role: 'agent' });
  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setMsg('');
    try {
      const r = await authFetch(`${API}/api/auth/register`, {
        method: 'POST',
        body: JSON.stringify(form)
      });
      const d = await r.json();
      if (r.ok) {
        setMsg('✅ ' + d.message);
        setTimeout(() => onSuccess(), 1500);
      } else {
        setMsg('❌ ' + d.message);
      }
    } catch {
      setMsg('❌ Network error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="clean-surface" style={{ padding: '1.5rem', borderRadius: '12px' }}>
      <div className="section-title mb-4">
        <h3 className="font-semibold text-lg">Add Team Member</h3>
      </div>
      <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
        <div className="input-group-saas">
          <label>Full Name</label>
          <input type="text" className="input-saas" value={form.name} onChange={e => setForm({...form, name: e.target.value})} required />
        </div>
        <div className="input-group-saas">
          <label>Email Address</label>
          <input type="email" className="input-saas" value={form.email} onChange={e => setForm({...form, email: e.target.value})} required />
        </div>
        <div className="input-group-saas">
          <label>Temporary Password</label>
          <input type="password" className="input-saas" value={form.password} onChange={e => setForm({...form, password: e.target.value})} required />
        </div>
        <div className="input-group-saas">
          <label>Role</label>
          <select className="input-saas" value={form.role} onChange={e => setForm({...form, role: e.target.value})}>
            <option value="agent">Agent (Standard access)</option>
            <option value="admin">Admin (Full access)</option>
          </select>
        </div>
        <div className="flex gap-3 mt-2">
          <button type="button" className="btn-secondary" onClick={onCancel} disabled={loading}>Cancel</button>
          <button type="submit" className="btn-primary" disabled={loading}>{loading ? 'Creating...' : 'Create Account'}</button>
        </div>
        {msg && <p className="mt-2 text-sm">{msg}</p>}
      </form>
    </div>
  );
};

export default Register;
