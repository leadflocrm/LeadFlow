import React, { useRef, useState } from 'react';
import { useAuth } from '../../../context/AuthContext';
import { useToast } from '../../../context/ToastContext';
import { AudienceFilter, ManualQueue, SendHistory, VariableChips } from './shared';
import { API, renderSample, useSends } from './campaignUtils';

// WhatsApp or SMS without an API: write once, then go lead by lead with the message
// already filled in. Assign the campaign's leads across the team to send in parallel.
const ManualChannel = ({ campaign, team, channel, onCampaignChange }) => {
  const { authFetch, isAdmin } = useAuth();
  const toast = useToast();
  const sendChannel = channel === 'sms' ? 'sms_manual' : 'whatsapp_manual';
  const saved = channel === 'sms' ? campaign.content?.sms?.text : campaign.content?.whatsapp?.text;
  const [text, setText] = useState(saved || '');
  const [filter, setFilter] = useState({ statuses: [], assigned: 'any' });
  const [count, setCount] = useState(null);
  const [busy, setBusy] = useState(false);
  const ref = useRef(null);
  const { sends, reload } = useSends(campaign.id, [sendChannel]);
  const open = sends.find(s => s.status === 'open');
  // "Back" leaves the queue open (others can keep working it) and shows the composer again.
  const [hiddenId, setHiddenId] = useState(null);
  const showQueue = open && hiddenId !== open.id;

  const start = async () => {
    setBusy(true);
    const r = await authFetch(`${API}/api/campaigns/${campaign.id}/sends`, {
      method: 'POST', body: JSON.stringify({ channel: sendChannel, content: text, filter }),
    });
    setBusy(false);
    if (r.ok) {
      setHiddenId(null);
      reload();
      const key = channel === 'sms' ? 'sms' : 'whatsapp';
      onCampaignChange({ ...campaign, content: { ...campaign.content, [key]: { ...(campaign.content?.[key] || {}), text } } });
    } else toast.error(r.data?.message || 'Could not start');
  };

  const smsParts = Math.max(1, Math.ceil(renderSample(text).length / 160));

  return (
    <>
      {showQueue ? (
        <ManualQueue send={open} channel={channel} onClosed={reload} onBack={() => setHiddenId(open.id)} />
      ) : open && !isAdmin ? (
        <div className="cw-card">
          <div className="cw-row" style={{ justifyContent: 'space-between' }}>
            <span className="cw-hint">A {channel === 'sms' ? 'SMS' : 'WhatsApp'} queue is open for this campaign.</span>
            <button className="cw-btn cw-btn-primary" onClick={() => setHiddenId(null)}>Continue sending</button>
          </div>
        </div>
      ) : open && isAdmin ? (
        <div className="cw-card">
          <div className="cw-row" style={{ justifyContent: 'space-between' }}>
            <span className="cw-hint">A queue is still open. Continue it, or close it below to start a new one.</span>
            <button className="cw-btn cw-btn-primary" onClick={() => setHiddenId(null)}>Continue sending</button>
          </div>
        </div>
      ) : isAdmin ? (
        <div className="cw-grid-2">
          <div className="cw-card">
            <div className="cw-card-head">
              <div>
                <h3 className="cw-card-title">Write the message</h3>
                <p className="cw-card-sub">
                  {channel === 'sms'
                    ? 'Sent from your own phone\'s SMS app, one lead at a time, with the text already filled in.'
                    : 'Sent from your own WhatsApp (app or WhatsApp Web), one lead at a time, with the message already filled in. No API or approval needed.'}
                </p>
              </div>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <textarea ref={ref} className="cw-textarea" rows={7} value={text} onChange={e => setText(e.target.value)}
                maxLength={channel === 'sms' ? 1000 : 4000}
                placeholder={channel === 'sms' ? 'Hi {{first_name}}, site visits this Sunday at {{my_company}}. Reply YES to book.' : 'Hi {{first_name}} 👋\n\nThanks for your interest…'} />
              <VariableChips targetRef={ref} value={text} onChange={setText} />
              {channel === 'sms' && <span className="cw-hint">{renderSample(text).length} characters · about {smsParts} SMS per lead</span>}
              <AudienceFilter campaignId={campaign.id} channel={sendChannel} filter={filter} setFilter={setFilter} team={team} onCount={setCount} />
              <div className="cw-row">
                <button className={`cw-btn cw-btn-lg ${channel === 'sms' ? 'cw-btn-primary' : 'cw-btn-wa'}`} onClick={start} disabled={!text.trim() || !count || busy}>
                  {busy ? 'Preparing…' : `Start sending to ${count?.toLocaleString() ?? '…'} lead${count === 1 ? '' : 's'}`}
                </button>
              </div>
              {team.length > 1 && (
                <span className="cw-hint">Large list? Share the campaign's leads across the team first (Overview → Team). Each person then works only their own leads in this queue, at the same time.</span>
              )}
            </div>
          </div>
          <div className="cw-card">
            <h3 className="cw-card-title" style={{ marginBottom: 12 }}>Preview</h3>
            {text ? <div className={`cw-preview ${channel === 'sms' ? 'sms' : 'wa'}`}>{renderSample(text)}</div> : <div className="cw-empty">Start writing to see the preview.</div>}
          </div>
        </div>
      ) : (
        <div className="cw-card"><div className="cw-empty">No {channel === 'sms' ? 'SMS' : 'WhatsApp'} queue is open for this campaign right now. Your manager starts one, and the leads assigned to you appear here.</div></div>
      )}

      <div className="cw-card">
        <h3 className="cw-card-title" style={{ marginBottom: 12 }}>Queues</h3>
        <SendHistory sends={sends} reload={reload} isAdmin={isAdmin} empty="No messages sent this way yet." onContinue={() => setHiddenId(null)} />
      </div>
    </>
  );
};

export default ManualChannel;
