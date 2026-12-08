import React, { useState } from 'react';
import { Download } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { API } from '../engage/utils';
import '../engage/engage.css';

// Company-wide export. Per-person exports/erasure live on each lead's Privacy tab.
const DataExportSettings = () => {
  const { authFetch } = useAuth();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  const download = async () => {
    setBusy(true); setMsg('');
    try {
      const r = await authFetch(`${API}/api/leads/export/csv`, { responseType: 'blob' });
      if (!r.ok) { setMsg('Export failed.'); return; }
      const url = URL.createObjectURL(await r.blob());
      const a = Object.assign(document.createElement('a'), { href: url, download: `leads-${new Date().toISOString().slice(0, 10)}.csv` });
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setMsg('Downloaded. This export is recorded in the audit log.');
    } finally { setBusy(false); }
  };

  return (
    <div className="eg-page" style={{ padding: 0 }}>
      <div className="eg-head"><div><h1>Data export</h1><p>Download all your leads as a spreadsheet (CSV).</p></div></div>
      <section className="eg-card">
        <p>The file contains personal data. Store it securely and delete it when you no longer need it.</p>
        <button className="eg-btn primary" onClick={download} disabled={busy}><Download size={14} /> {busy ? 'Preparing…' : 'Download all leads (CSV)'}</button>
        {msg && <p role="status" className="eg-task-meta">{msg}</p>}
        <p className="eg-task-meta" style={{ marginTop: 16 }}>
          To answer one person’s request for their data, or to delete it, open the lead and use the <strong>Privacy</strong> tab.
        </p>
      </section>
    </div>
  );
};

export default DataExportSettings;
