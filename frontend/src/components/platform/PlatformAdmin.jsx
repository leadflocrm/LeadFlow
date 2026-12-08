import React, { useState } from 'react';
import axios from 'axios';

const API = import.meta.env.VITE_API_URL || 'http://localhost:5050';

// Vendor back office: issue and manage company licenses.
// The platform key lives only in component state (never stored in the browser).
const box = { padding: '10px 12px', borderRadius: 8, border: '1px solid rgba(128,128,128,.35)', background: 'transparent', color: 'inherit' };

const PlatformAdmin = () => {
  const [key, setKey] = useState('');
  const [rows, setRows] = useState(null);
  const [err, setErr] = useState('');
  const [form, setForm] = useState({ issuedTo: '', plan: 'pro', maxEmployees: 5, expiresAt: '' });
  const [created, setCreated] = useState(null);
  const [reqs, setReqs] = useState([]);
  const [pricing, setPricing] = useState('');
  const [pMsg, setPMsg] = useState('');

  const call = (method, url, data) =>
    axios({ method, url: `${API}/api/platform${url}`, data, headers: { 'x-platform-key': key } });

  const load = async () => {
    setErr('');
    try {
      setRows((await call('get', '/licenses')).data);
      setReqs((await call('get', '/requests?status=pending')).data);
      setPricing(JSON.stringify((await call('get', '/pricing')).data, null, 2));
    }
    catch (e) { setRows(null); setErr(e.response?.data?.message || 'Could not connect.'); }
  };

  const issue = async (e) => {
    e.preventDefault();
    try {
      const r = await call('post', '/licenses', {
        issuedTo: form.issuedTo, plan: form.plan, maxEmployees: Number(form.maxEmployees),
        expiresAt: form.expiresAt ? new Date(form.expiresAt).toISOString() : null,
      });
      setCreated(r.data); load();
    } catch (e2) { setErr(e2.response?.data?.message || 'Failed.'); }
  };

  const decide = async (id, action) => { await call('post', `/requests/${id}/${action}`, {}); load(); };
  const savePricing = async () => {
    setPMsg('');
    try { await call('put', '/pricing', JSON.parse(pricing)); setPMsg('Saved.'); }
    catch (e) { setPMsg(e.response?.data?.message || 'Invalid JSON.'); }
  };

  const patch = async (id, body) => { await call('patch', `/licenses/${id}`, body); load(); };
  const extend = (l) => {
    const base = l.expires_at && new Date(l.expires_at) > new Date() ? new Date(l.expires_at) : new Date();
    base.setFullYear(base.getFullYear() + 1);
    patch(l.id, { expiresAt: base.toISOString() });
  };

  return (
    <div style={{ maxWidth: 980, margin: '0 auto', padding: 24, color: '#e5e7eb', minHeight: '100vh', background: '#0B0F14' }}>
      <h1>License Console</h1>
      <div style={{ display: 'flex', gap: 8, margin: '12px 0' }}>
        <input type="password" placeholder="Platform admin key" value={key} onChange={e => setKey(e.target.value)} style={{ ...box, flex: 1 }} />
        <button onClick={load} style={box}>Connect</button>
      </div>
      {err && <p style={{ color: '#f87171' }}>{err}</p>}

      {rows && (
        <>
          <form onSubmit={issue} style={{ display: 'grid', gap: 8, gridTemplateColumns: 'repeat(auto-fit,minmax(150px,1fr))', margin: '16px 0' }}>
            <input placeholder="Company / client" value={form.issuedTo} onChange={e => setForm({ ...form, issuedTo: e.target.value })} style={box} required />
            <select value={form.plan} onChange={e => setForm({ ...form, plan: e.target.value })} style={box}>
              <option value="free">free</option><option value="pro">pro</option><option value="enterprise">enterprise</option>
            </select>
            <input type="number" min="0" value={form.maxEmployees} onChange={e => setForm({ ...form, maxEmployees: e.target.value })} style={box} title="Employee seats" />
            <input type="date" value={form.expiresAt} onChange={e => setForm({ ...form, expiresAt: e.target.value })} style={box} title="Expiry (optional)" />
            <button style={{ ...box, cursor: 'pointer' }}>Issue license</button>
          </form>

          {created && (
            <p style={{ background: 'rgba(34,197,94,.12)', padding: 12, borderRadius: 8 }}>
              New key for {created.issued_to}: <strong style={{ fontFamily: 'monospace', userSelect: 'all' }}>{created.license_key}</strong>
            </p>
          )}

          <h2>Pending change requests ({reqs.length})</h2>
          {reqs.map(r => (
            <div key={r.id} style={{ border: '1px solid rgba(128,128,128,.3)', borderRadius: 8, padding: 12, margin: '8px 0' }}>
              <strong>{r.accounts?.name}</strong> wants {r.requested_employees} employees, add-ons: {r.requested_features.join(', ') || 'none'}, {r.billing_cycle}
              {' '}— <strong>{r.quote.currency} {r.quote.perMonth}/mo</strong>
              <div style={{ marginTop: 8 }}>
                <button onClick={() => decide(r.id, 'approve')} style={box}>Approve & apply</button>{' '}
                <button onClick={() => decide(r.id, 'reject')} style={box}>Reject</button>
              </div>
            </div>
          ))}

          <h2>Licenses</h2>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead><tr style={{ textAlign: 'left' }}>
              <th>Key</th><th>Client</th><th>Plan</th><th>Seats</th><th>Status</th><th>Expires</th><th>Company</th><th></th>
            </tr></thead>
            <tbody>
              {rows.map(l => (
                <tr key={l.id} style={{ borderTop: '1px solid rgba(128,128,128,.2)' }}>
                  <td style={{ fontFamily: 'monospace', fontSize: 12 }}>{l.license_key}</td>
                  <td>{l.issued_to}</td><td>{l.plan}</td><td>{l.max_employees}</td><td>{l.status}</td>
                  <td>{l.expires_at ? new Date(l.expires_at).toLocaleDateString() : '—'}</td>
                  <td>{l.accounts?.name || '—'}</td>
                  <td style={{ whiteSpace: 'nowrap' }}>
                    <button onClick={() => extend(l)} style={box}>+1yr</button>{' '}
                    {l.status === 'active' && <button onClick={() => patch(l.id, { status: 'suspended' })} style={box}>Suspend</button>}
                    {l.status === 'suspended' && <button onClick={() => patch(l.id, { status: 'active' })} style={box}>Resume</button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <h2 style={{ marginTop: 28 }}>Price list</h2>
          <p style={{ opacity: 0.7 }}>Per-seat and add-on prices customers see on the Subscription page.</p>
          <textarea value={pricing} onChange={e => setPricing(e.target.value)} rows={18} style={{ ...box, width: '100%', fontFamily: 'monospace', fontSize: 12 }} />
          <button onClick={savePricing} style={{ ...box, cursor: 'pointer', marginTop: 8 }}>Save price list</button> <span>{pMsg}</span>
        </>
      )}
    </div>
  );
};

export default PlatformAdmin;
