import React, { useState, useEffect, useCallback } from 'react';
import { ShieldCheck, Eye, FileText, History, Lock, CheckCircle2, Clock, AlertTriangle } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { API } from '../engage/utils';
import '../engage/engage.css';
import '../marketing/MarketingROI.css';
import PageSkeleton from '../ui/PageSkeleton';
import TwoFactorCard from './TwoFactorCard';

const ACTION_LABELS = {
  'team.member_added': 'Added a team member', 'team.member_updated': 'Updated a team member', 'team.member_removed': 'Removed a team member',
  'lead.created': 'Created a lead', 'lead.bulk_imported': 'Imported leads', 'lead.updated': 'Updated a lead', 'lead.deleted': 'Deleted a lead',
  'lead.assigned': 'Assigned leads', 'data.exported': 'Exported all leads', 'settings.updated': 'Changed settings',
  'integration.meta': 'Changed the Meta connection', 'sequence.changed': 'Changed a sequence', 'campaign.broadcast_sent': 'Sent a WhatsApp broadcast',
  'subscription.change_requested': 'Requested a plan change', 'privacy.lead_exported': 'Exported a person’s data', 'privacy.lead_erased': 'Erased a person’s data',
};
const FILTERS = [
  ['', 'Everything'], ['privacy.', 'Privacy requests'], ['team.', 'Team changes'], ['settings.', 'Settings'],
  ['lead.', 'Lead changes'], ['data.', 'Exports'], ['integration.', 'Integrations'],
];

const PrivacySettings = () => {
  const { authFetch } = useAuth();
  const [cfg, setCfg] = useState(null);
  const [consentText, setConsentText] = useState('');
  const [msg, setMsg] = useState(null);
  const [logs, setLogs] = useState([]);
  const [next, setNext] = useState(null);
  const [filter, setFilter] = useState('');

  const fetchCfg = useCallback(() => authFetch(`${API}/api/settings/privacy`), [authFetch]);
  useEffect(() => {
    let alive = true;
    fetchCfg().then(r => { if (alive && r.ok) { setCfg(r.data); setConsentText(r.data.consentText); } });
    return () => { alive = false; };
  }, [fetchCfg]);

  const fetchLogs = useCallback((before) => authFetch(`${API}/api/audit-logs?action=${encodeURIComponent(filter)}${before ? `&before=${before}` : ''}`), [authFetch, filter]);
  useEffect(() => {
    let alive = true;
    fetchLogs().then(r => { if (alive && r.ok) { setLogs(r.data.items); setNext(r.data.next); } });
    return () => { alive = false; };
  }, [fetchLogs]);
  const more = async () => { const r = await fetchLogs(next); if (r.ok) { setLogs(l => [...l, ...r.data.items]); setNext(r.data.next); } };

  const save = async (patch) => {
    setMsg(null);
    const r = await authFetch(`${API}/api/settings/privacy`, { method: 'POST', body: JSON.stringify(patch) });
    setMsg({ ok: r.ok, text: r.data?.message });
    if (r.ok) setCfg(c => ({ ...c, ...(patch.visibility ? { visibility: patch.visibility } : {}) }));
  };

  if (!cfg) return <PageSkeleton variant="form" />;
  const enc = cfg.encryption;

  return (
    <div className="eg-page" style={{ padding: 0 }}>
      <div className="eg-head">
        <div>
          <h1><ShieldCheck size={22} style={{ verticalAlign: '-3px' }} /> Privacy &amp; security</h1>
          <p>Control who sees what, keep a record of consent, and see every important change.</p>
        </div>
      </div>
      {msg && <p role="status" style={{ color: msg.ok ? 'var(--app-green)' : 'var(--app-red)' }}>{msg.text}</p>}

      <div className="eg-grid" style={{ marginBottom: 20 }}>
        <section className="eg-card">
          <h2><Eye size={16} /> Who can see leads</h2>
          {[['own', 'Employees see only their own leads', 'Plus unassigned leads waiting to be picked up. Recommended.'],
            ['all', 'Employees see every lead', 'Useful for small teams that share all customers.']].map(([v, t, d]) => (
            <label key={v} className="eg-task" style={{ cursor: 'pointer' }}>
              <input type="radio" name="vis" checked={cfg.visibility === v} onChange={() => save({ visibility: v })} />
              <div className="eg-task-body"><div className="eg-task-title">{t}</div><div className="eg-task-meta">{d}</div></div>
            </label>
          ))}
          <p className="eg-task-meta">The manager always sees everything.</p>
        </section>

        <section className="eg-card">
          <h2><Lock size={16} /> Stored credentials</h2>
          {enc.enabled ? (
            enc.plaintextFields === 0
              ? <p className="ps-note ok"><CheckCircle2 size={15} /> Your WhatsApp, Meta and email passwords/tokens are encrypted at rest (AES-256).</p>
              : <p className="ps-note"><Clock size={15} /> {enc.plaintextFields} credential(s) will be encrypted automatically on the next server restart.</p>
          ) : (
            <p className="ps-note warn"><AlertTriangle size={15} /> Encryption key not configured on the server. Ask your administrator to set <code>ENCRYPTION_KEY</code>.</p>
          )}
          <p className="eg-task-meta">Passwords and tokens are never shown again after saving, and never appear in the audit log.</p>
        </section>
      </div>

      <TwoFactorCard />

      <section className="eg-card" style={{ marginBottom: 20 }}>
        <h2><FileText size={16} /> Consent wording</h2>
        <p className="eg-task-meta" style={{ marginTop: -4 }}>
          Shown next to the checkbox on your website form. We store this exact text, the time and the IP address with every lead who agrees,
          as proof of consent (India's DPDP Act, GDPR).
        </p>
        <textarea className="eg-input" rows={2} value={consentText} onChange={e => setConsentText(e.target.value)} maxLength={500} />
        <div style={{ marginTop: 8 }}><button className="eg-btn primary" onClick={() => save({ consentText })}>Save wording</button></div>
        <p className="eg-task-meta">People can withdraw at any time: replying STOP on WhatsApp, the unsubscribe link in emails, or by asking your team (record it on the lead’s Privacy tab).</p>
      </section>

      <section className="eg-card">
        <div className="roi-table-head">
          <h2 style={{ margin: 0 }}><History size={16} /> Audit log</h2>
          <select className="eg-input" style={{ width: 'auto' }} value={filter} onChange={e => setFilter(e.target.value)} aria-label="Filter audit log">
            {FILTERS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </div>
        <div className="roi-table-wrap" style={{ maxHeight: 480 }}>
          <table className="roi-table">
            <thead><tr><th>When</th><th>Who</th><th>What</th><th>Details</th></tr></thead>
            <tbody>
              {logs.length === 0 && <tr><td colSpan={4} className="eg-empty">Nothing recorded yet.</td></tr>}
              {logs.map(l => (
                <tr key={l.id}>
                  <td style={{ whiteSpace: 'nowrap' }}>{new Date(l.created_at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}</td>
                  <td>{l.actor}</td>
                  <td>{ACTION_LABELS[l.action] || l.summary}</td>
                  <td className="roi-muted">
                    {l.metadata?.fields?.length ? `Fields: ${l.metadata.fields.join(', ')}` : ''}
                    {l.metadata?.credentials_changed ? ' · credentials changed' : ''}
                    {l.metadata?.count ? ` · ${l.metadata.count} rows` : ''}
                    {l.action.startsWith('privacy') ? l.summary : ''}
                    {l.ip ? ` · IP ${l.ip}` : ''}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {next && <button className="eg-btn" style={{ marginTop: 10 }} onClick={more}>Load older</button>}
      </section>
    </div>
  );
};

export default PrivacySettings;
