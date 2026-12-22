import React, { useEffect, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { useAuth } from '../../../context/AuthContext';
import { useToast } from '../../../context/ToastContext';
import { AudienceFilter, SendHistory } from './shared';
import { API, renderSample, useSends } from './campaignUtils';
import ManualChannel from './ManualChannel';

// Business API broadcast: only when the company connected a WhatsApp Business Account.
const ApiBroadcast = ({ campaign, team }) => {
  const { authFetch } = useAuth();
  const toast = useToast();
  const [templates, setTemplates] = useState([]);
  const [templateName, setTemplateName] = useState(campaign.content?.whatsapp?.templateName || '');
  const [filter, setFilter] = useState({ statuses: [], assigned: 'any' });
  const [count, setCount] = useState(null);
  const [busy, setBusy] = useState(false);
  const { sends, reload } = useSends(campaign.id, ['whatsapp_api']);
  const tpl = templates.find(t => t.name === templateName);

  useEffect(() => {
    authFetch(`${API}/api/whatsapp/templates`).then(r => { if (r.ok) setTemplates(r.data || []); });
  }, [authFetch]);

  const send = async () => {
    if (!window.confirm(`Send the "${templateName}" template to ${count?.toLocaleString()} lead${count === 1 ? '' : 's'}? Meta bills each message.`)) return;
    setBusy(true);
    const r = await authFetch(`${API}/api/campaigns/${campaign.id}/sends`, {
      method: 'POST', body: JSON.stringify({ channel: 'whatsapp_api', templateName, language: tpl?.language || 'en', filter }),
    });
    setBusy(false);
    if (r.ok) { toast.success('Broadcast started'); reload(); } else toast.error(r.data?.message || 'Could not start');
  };

  return (
    <>
      <div className="cw-card">
        <div className="cw-card-head">
          <div>
            <h3 className="cw-card-title">Broadcast with the WhatsApp Business API</h3>
            <p className="cw-card-sub">Sends automatically. WhatsApp only allows approved templates for people who haven't messaged you in the last 24 hours.</p>
          </div>
        </div>
        <div className="cw-form-grid">
          <label className="cw-field"><span>Approved template</span>
            <select className="cw-select" value={templateName} onChange={e => setTemplateName(e.target.value)}>
              <option value="">Choose…</option>
              {templates.map(t => <option key={t.id} value={t.name}>{t.name} ({t.language})</option>)}
            </select>
            {templates.length === 0 && <span className="cw-hint">No approved templates yet. Sync them in Settings → WhatsApp.</span>}
          </label>
          <div>{tpl?.body && <div className="cw-preview wa">{renderSample(tpl.body.replace(/\{\{1\}\}/g, '{{name}}'))}</div>}</div>
          <div className="cw-span"><AudienceFilter campaignId={campaign.id} channel="whatsapp_api" filter={filter} setFilter={setFilter} team={team} onCount={setCount} /></div>
          <div className="cw-span cw-row">
            <button className="cw-btn cw-btn-wa cw-btn-lg" onClick={send} disabled={!templateName || !count || busy}>
              {busy ? 'Starting…' : `Send to ${count?.toLocaleString() ?? '…'} lead${count === 1 ? '' : 's'}`}
            </button>
          </div>
        </div>
      </div>
      <div className="cw-card">
        <h3 className="cw-card-title" style={{ marginBottom: 12 }}>API broadcasts</h3>
        <SendHistory sends={sends} reload={reload} isAdmin />
      </div>
    </>
  );
};

const CampaignWhatsApp = ({ campaign, team, summary, onCampaignChange }) => {
  const { authFetch, isAdmin } = useAuth();
  const toast = useToast();
  const apiReady = !!summary?.whatsappApi;
  const [mode, setMode] = useState('own');

  const downloadContacts = async () => {
    const r = await authFetch(`${API}/api/campaigns/${campaign.id}/contacts.vcf`, { responseType: 'blob' });
    if (!r.ok) { toast.error('Could not export contacts'); return; }
    const url = URL.createObjectURL(await r.blob());
    const a = Object.assign(document.createElement('a'), { href: url, download: `${campaign.name.replace(/[^\w\- ]+/g, '').trim() || 'campaign'}-contacts.vcf` });
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div className="cw-pane">
      {isAdmin && apiReady && (
        <div className="cw-chips">
          <button className={`cw-chip ${mode === 'own' ? 'on' : ''}`} onClick={() => setMode('own')}>Send from your WhatsApp</button>
          <button className={`cw-chip ${mode === 'api' ? 'on' : ''}`} onClick={() => setMode('api')}>WhatsApp Business API</button>
        </div>
      )}

      {mode === 'api' && apiReady && isAdmin
        ? <ApiBroadcast campaign={campaign} team={team} />
        : <ManualChannel campaign={campaign} team={team} channel="whatsapp" onCampaignChange={onCampaignChange} />}

      <div className="cw-card">
        <div className="cw-card-head">
          <div>
            <h3 className="cw-card-title">Broadcast lists in the WhatsApp Business app</h3>
            <p className="cw-card-sub">
              Free and quick for big lists. Download the campaign's contacts, import them into your phone, then in the WhatsApp Business app
              create broadcast lists of up to 256 contacts each and send one message to the whole list.
            </p>
          </div>
          <button className="cw-btn" onClick={downloadContacts} disabled={!summary?.whatsappable}>Download contacts ({summary?.whatsappable ?? 0})</button>
        </div>
        <div className="cw-note warn">
          <AlertTriangle size={16} />
          <span><strong>Only people who saved your number get broadcast-list messages.</strong> Everyone else simply doesn't receive them, and WhatsApp doesn't tell you who. For new leads, use the sending queue above.</span>
        </div>
      </div>
    </div>
  );
};

export default CampaignWhatsApp;
