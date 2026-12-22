import React, { useState, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import { LeadScorePanel, NextBestAction, ConversationSummary } from '../ai/AIPanel';
import LeadTasks from '../engage/LeadTasks';
import LeadSequences from '../sequences/LeadSequences';
import LeadPrivacy from './LeadPrivacy';
import LeadCalls from './LeadCalls';
import { CheckCircle2, Mail, MessageCircle, Sparkles, UserCheck, Send, Target, TrendingUp, MessagesSquare, MapPin } from 'lucide-react';
import CallButton from '../engage/CallButton';
import { ContactedDialog } from '../engage/shared';
import LeadDetailsForm from './LeadDetailsForm';
import './LeadDetailPanel.css';
import { asArray } from '../../utils/asArray';

const API = import.meta.env.VITE_API_URL || 'http://localhost:5050';

const LeadTimeline = ({ activities }) => {
  const getIcon = (type) => {
    const icons = { created: Sparkles, assigned: UserCheck, message_sent: Send, stage_changed: Target, scored: TrendingUp, replied: MessagesSquare };
    const Icon = icons[type] || MapPin;
    return <Icon size={14} />;
  };
  return (
    <div className="timeline">
      {activities.map((a, i) => (
        <div key={a.id} className="timeline-item">
          <div className="timeline-icon">{getIcon(a.type)}</div>
          <div className="timeline-content">
            <p className="timeline-title">
              {a.type.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase())}
            </p>
            {a.metadata?.content && <p className="timeline-meta">"{a.metadata.content}"</p>}
            {a.metadata?.agentId && <p className="timeline-meta">To: {a.metadata.agentId}</p>}
            <span className="timeline-time">{new Date(a.created_at).toLocaleString()}</span>
          </div>
          {i < activities.length - 1 && <div className="timeline-line" />}
        </div>
      ))}
      {activities.length === 0 && <p className="empty-text">No activity yet.</p>}
    </div>
  );
};

// The list hands leads over with `_id`; some callers use `id`. Accept both.
const LeadDetailPanel = ({ lead: rawLead, onClose, onLeadUpdated, onLeadDeleted }) => {
  const lead = rawLead ? { ...rawLead, id: rawLead.id || rawLead._id } : rawLead;
  const { authFetch } = useAuth();
  const [activities, setActivities] = useState([]);
  const [conversations, setConversations] = useState([]);
  const [activeTab, setActiveTab] = useState('details');
  const [logging, setLogging] = useState(false);
  const [callsKey, setCallsKey] = useState(0);
  const [loading, setLoading] = useState(true);
  const [pipelines, setPipelines] = useState([]);
  const [stages, setStages] = useState([]);
  const [selectedPipelineId, setSelectedPipelineId] = useState(lead?.pipeline_id || '');
  const [selectedStageId, setSelectedStageId] = useState(lead?.stage_id || '');
  const [stageLoading, setStageLoading] = useState(false);

  useEffect(() => {
    if (lead) {
      fetchData();
      fetchPipelines();
    }
    // Refetch only when a different lead is opened (lead is rebuilt every render).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lead?.id]);

  useEffect(() => {
    if (selectedPipelineId) fetchStages(selectedPipelineId);
    else setStages([]);
  }, [selectedPipelineId]);

  const fetchData = async () => {
    try {
      setLoading(true);
      const [actRes, convRes] = await Promise.all([
        authFetch(`${API}/api/leads/${lead.id}/activities`),
        authFetch(`${API}/api/leads/${lead.id}/conversations`),
      ]);
      if (actRes.ok) setActivities(await actRes.json());
      if (convRes.ok) setConversations(await convRes.json());
    } catch (e) { console.error(e); }
    finally { setLoading(false); }
  };

  const fetchPipelines = async () => {
    try {
      const r = await authFetch(`${API}/api/pipelines`);
      if (r.ok) {
        const data = await r.json();
        setPipelines(asArray(data));
        if (lead?.pipeline_id) setSelectedPipelineId(lead.pipeline_id);
      }
    } catch {/* silent */}
  };

  const fetchStages = async (pipelineId) => {
    try {
      const r = await authFetch(`${API}/api/stages/${pipelineId}`);
      if (r.ok) setStages(asArray(await r.json()));
    } catch {/* silent */}
  };

  const handleStageChange = async (stageId) => {
    setSelectedStageId(stageId);
    setStageLoading(true);
    try {
      const r = await authFetch(`${API}/api/leads/${lead.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ pipeline_id: selectedPipelineId, stage_id: stageId || null }),
      });
      if (r.ok && onLeadUpdated) onLeadUpdated(await r.json());
    } catch {/* silent */}
    finally { setStageLoading(false); }
  };

  const handlePipelineChange = (pipelineId) => {
    setSelectedPipelineId(pipelineId);
    setSelectedStageId('');
  };

  if (!lead) return null;

  return (
    <div className="detail-panel-overlay" onClick={onClose}>
      <div className="detail-panel" onClick={e => e.stopPropagation()}>
        <div className="panel-header">
          <div className="panel-lead-info">
            <h2>{lead.name}</h2>
            <span className="panel-subtitle">{lead.email} • {lead.source}</span>
          </div>
          <button className="close-btn" onClick={onClose}>×</button>
        </div>

        {/* Pipeline / Stage assignment */}
        {pipelines.length > 0 && (
          <div className="panel-pipeline-row">
            <select
              className="panel-select"
              value={selectedPipelineId}
              onChange={e => handlePipelineChange(e.target.value)}
            >
              <option value="">— Select Pipeline —</option>
              {pipelines.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
            {stages.length > 0 && (
              <select
                className="panel-select"
                value={selectedStageId}
                onChange={e => handleStageChange(e.target.value)}
                disabled={stageLoading}
              >
                <option value="">— Select Stage —</option>
                {stages.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            )}
          </div>
        )}

        <div className="panel-tabs">
          <button className={`tab-btn ${activeTab === 'details' ? 'active' : ''}`} onClick={() => setActiveTab('details')}>
            Details
          </button>
          <button className={`tab-btn ${activeTab === 'timeline' ? 'active' : ''}`} onClick={() => setActiveTab('timeline')}>
            Activity
          </button>
          <button className={`tab-btn ${activeTab === 'chat' ? 'active' : ''}`} onClick={() => setActiveTab('chat')}>
            Conversations
          </button>
          <button className={`tab-btn ${activeTab === 'tasks' ? 'active' : ''}`} onClick={() => setActiveTab('tasks')}>
            Tasks &amp; sequences
          </button>
          <button className={`tab-btn ${activeTab === 'privacy' ? 'active' : ''}`} onClick={() => setActiveTab('privacy')}>
            Privacy
          </button>
          <button className={`tab-btn ${activeTab === 'ai' ? 'active' : ''}`} onClick={() => setActiveTab('ai')}>
            <Sparkles size={14} style={{ verticalAlign: -2, marginRight: 5 }} />AI Insights
          </button>
        </div>

        <div className="panel-body">
          {activeTab === 'details' ? (
            <LeadDetailsForm leadId={lead.id} onSaved={(u) => onLeadUpdated?.(u)}
              onDeleted={(id) => { onLeadDeleted ? onLeadDeleted(id) : onLeadUpdated?.({ id, _erased: true }); onClose(); }} />
          ) : loading ? <div className="loading-state">Loading details…</div> : (
            <>
              {activeTab === 'timeline' && <><LeadCalls leadId={lead.id} refreshKey={callsKey} /><LeadTimeline activities={activities} /></>}
              {activeTab === 'tasks' && <><LeadTasks lead={lead} /><LeadSequences lead={lead} /></>}
              {activeTab === 'privacy' && <LeadPrivacy lead={lead} onErased={(m) => { window.alert(m); onLeadUpdated?.({ ...lead, _erased: true }); onClose(); }} />}
              {activeTab === 'chat' && (
                <div className="chat-history">
                  {conversations.map(c => (
                    <div key={c.id} className={`msg-bubble ${c.direction}`}>
                      <div className="msg-meta">
                        <span className="msg-channel">{c.channel?.toUpperCase()}</span>
                        <span className="msg-time">{new Date(c.sent_at).toLocaleTimeString()}</span>
                      </div>
                      <p className="msg-text">{c.content}</p>
                    </div>
                  ))}
                  {conversations.length === 0 && <p className="empty-text">No messages sent yet.</p>}
                </div>
              )}
              {activeTab === 'ai' && (
                <div className="ai-insights-tab">
                  <LeadScorePanel lead={lead} />
                  <NextBestAction lead={lead} />
                  <ConversationSummary messages={conversations} leadName={lead.name} />
                </div>
              )}
            </>
          )}
        </div>

        <div className="panel-footer">
          <div className="quick-actions">
            <CallButton lead={lead} className="btn-secondary" label="Call" onLogged={() => { setCallsKey(k => k + 1); fetchData(); }} />
            <button className="btn-secondary" onClick={() => setLogging(true)} title="Log a call, meeting or message">
              <CheckCircle2 size={14} /> Log contact
            </button>
            <button
              className="btn-secondary"
              onClick={() => lead.email && (window.location.href = `mailto:${lead.email}`)}
              title={lead.email || 'No email'}
            >
              <Mail size={14} /> Email
            </button>
            <button
              className="btn-secondary"
              onClick={() => lead.phone && window.open(`https://wa.me/${lead.phone.replace(/\D/g, '')}`, '_blank')}
              title={lead.phone || 'No phone'}
            >
              <MessageCircle size={14} /> WhatsApp
            </button>
            <button
              className="btn-primary"
              onClick={async () => {
                try {
                  const r = await authFetch(`${API}/api/leads/${lead.id}`, {
                    method: 'PATCH',
                    body: JSON.stringify({ status: 'Closed' }),
                  });
                  if (r.ok) {
                    const updated = await r.json();
                    if (onLeadUpdated) onLeadUpdated(updated);
                    onClose();
                  }
                } catch (e) { console.error(e); }
              }}
            >
              Mark Converted
            </button>
          </div>
        </div>
      </div>
      {logging && (
        // Stop clicks bubbling to the panel overlay (React events cross portals/children).
        <div onClick={e => e.stopPropagation()}>
          <ContactedDialog lead={lead} onClose={() => setLogging(false)}
            onDone={() => { setLogging(false); fetchData(); }} />
        </div>
      )}
    </div>
  );
};

export default LeadDetailPanel;
