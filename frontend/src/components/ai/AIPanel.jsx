import React, { useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { Sparkles, AlertCircle, ArrowRight, BarChart3, Target, MessagesSquare } from 'lucide-react';
import './AIPanel.css';

const API = import.meta.env.VITE_API_URL || 'http://localhost:5050';

// ── AI Message Generator Panel ───────────────────────────────────────────────
export const AIMessageGenerator = ({ channel = 'WhatsApp', onSelect }) => {
  const { authFetch } = useAuth();
  const [generating, setGenerating] = useState(false);
  const [variants, setVariants] = useState([]);
  const [tone, setTone] = useState('professional');
  const [goal, setGoal] = useState('follow-up');
  const [error, setError] = useState('');
  const [isFallback, setIsFallback] = useState(false);

  const generate = async () => {
    setGenerating(true); setError(''); setVariants([]);
    try {
      const r = await authFetch(`${API}/api/ai/generate-message`, {
        method: 'POST',
        body: JSON.stringify({ channel, tone, goal }),
      });
      const data = await r.json();
      setVariants(data.variants || []);
      setIsFallback(!!data.fallback);
    } catch {
      setError('Failed to generate messages. Check your API key.');
    } finally { setGenerating(false); }
  };

  return (
    <div className="ai-panel">
      <div className="ai-panel-header">
        <div className="ai-badge"><Sparkles size={12} /> AI</div>
        <h3 className="ai-panel-title">Generate with AI</h3>
      </div>

      <div className="ai-controls">
        <div className="ai-control-group">
          <label>Tone</label>
          <select value={tone} onChange={e => setTone(e.target.value)}>
            <option value="professional">Professional</option>
            <option value="friendly">Friendly</option>
            <option value="urgent">Urgent</option>
            <option value="casual">Casual</option>
          </select>
        </div>
        <div className="ai-control-group">
          <label>Goal</label>
          <select value={goal} onChange={e => setGoal(e.target.value)}>
            <option value="follow-up">Follow-up</option>
            <option value="introduction">Introduction</option>
            <option value="offer">Special Offer</option>
            <option value="reminder">Reminder</option>
            <option value="close-deal">Close Deal</option>
          </select>
        </div>
        <button className="ai-generate-btn" onClick={generate} disabled={generating}>
          {generating ? (
            <><span className="ai-spinner" />Generating…</>
          ) : (
            <><Sparkles size={14} /> Generate 3 variants</>
          )}
        </button>
      </div>

      {error && <p className="ai-error"><AlertCircle size={14} /> {error}</p>}

      {isFallback && (
        <p className="ai-fallback-note">
          ℹ Using built-in templates. Add GEMINI_API_KEY to .env for AI-generated messages.
        </p>
      )}

      {variants.length > 0 && (
        <div className="ai-variants">
          {variants.map((v, i) => (
            <div key={i} className="ai-variant-card">
              <div className="ai-variant-top">
                <span className="ai-variant-label">{v.label}</span>
                <button className="ai-use-btn" onClick={() => onSelect(v.body)}>Use <ArrowRight size={13} /></button>
              </div>
              <p className="ai-variant-body">{v.body}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

// ── Lead Score Breakdown Panel ───────────────────────────────────────────────
export const LeadScorePanel = ({ lead }) => {
  const { authFetch } = useAuth();
  const [scoring, setScoring] = useState(false);
  const [result, setResult] = useState(null);

  const scoreNow = async () => {
    setScoring(true);
    try {
      const r = await authFetch(`${API}/api/ai/score-lead`, {
        method: 'POST',
        body: JSON.stringify({ lead }),
      });
      setResult(await r.json());
    } catch (e) { console.error(e); }
    finally { setScoring(false); }
  };

  const priorityColors = { high: '#10b981', medium: '#f59e0b', low: '#ef4444' };

  return (
    <div className="ai-panel">
      <div className="ai-panel-header">
        <div className="ai-badge score"><BarChart3 size={12} /> Score</div>
        <h3 className="ai-panel-title">Lead Score Breakdown</h3>
      </div>

      {!result ? (
        <button className="ai-generate-btn" onClick={scoreNow} disabled={scoring}>
          {scoring ? <><span className="ai-spinner" />Analyzing…</> : <><BarChart3 size={14} /> Analyze score</>}
        </button>
      ) : (
        <div className="ai-score-result">
          <div className="ai-score-display">
            <div className="ai-score-circle" style={{ '--score': result.score }}>
              <span className="ai-score-num">{result.score}</span>
              <span className="ai-score-sub">/100</span>
            </div>
            <div>
              <p className="ai-score-priority" style={{ color: priorityColors[result.priority] }}>
                {result.priority.toUpperCase()} PRIORITY
              </p>
              <button className="ai-rescore-btn" onClick={scoreNow}>Recalculate</button>
            </div>
          </div>
          <div className="ai-score-breakdown">
            {(result.breakdown || []).map(b => (
              <div key={b.factor} className="ai-score-row">
                <span className="ai-score-factor">{b.factor}</span>
                <div className="ai-score-bar-track">
                  <div className="ai-score-bar-fill" style={{ width: `${(b.points / b.max) * 100}%` }} />
                </div>
                <span className="ai-score-pts">{b.points}/{b.max}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

// ── Next Best Action Widget ──────────────────────────────────────────────────
export const NextBestAction = ({ lead }) => {
  const { authFetch } = useAuth();
  const [loading, setLoading] = useState(false);
  const [action, setAction] = useState(null);

  const fetchNBA = async () => {
    if (!lead?.id && !lead?._id) return;
    setLoading(true);
    try {
      const id = lead.id || lead._id;
      const r = await authFetch(`${API}/api/ai/next-action/${id}`);
      const data = await r.json();
      setAction(data.action);
    } catch (e) { console.error(e); }
    finally { setLoading(false); }
  };

  const priorityColor = {
    critical: '#f87171',
    high: '#fb923c',
    medium: '#fbbf24',
    low: '#4ade80',
  };

  return (
    <div className="ai-panel nba-panel">
      <div className="ai-panel-header">
        <div className="ai-badge nba"><Target size={12} /> Next step</div>
        <h3 className="ai-panel-title">Next Best Action</h3>
      </div>
      {!action ? (
        <button className="ai-generate-btn" onClick={fetchNBA} disabled={loading}>
          {loading ? <><span className="ai-spinner" />Thinking…</> : <><Target size={14} /> Get recommendation</>}
        </button>
      ) : (
        <div className="nba-result">
          <div className="nba-icon-row">
            <span className="nba-icon">{action.icon}</span>
            <div>
              <p className="nba-label">{action.label}</p>
              {action.channel && <p className="nba-channel">via {action.channel}</p>}
            </div>
            <span className="nba-priority" style={{ color: priorityColor[action.priority], background: `${priorityColor[action.priority]}18` }}>
              {action.priority}
            </span>
          </div>
          <button className="ai-rescore-btn" onClick={fetchNBA}>Refresh</button>
        </div>
      )}
    </div>
  );
};

// ── Conversation Summary Widget ──────────────────────────────────────────────
export const ConversationSummary = ({ messages = [], leadName }) => {
  const { authFetch } = useAuth();
  const [loading, setLoading] = useState(false);
  const [summary, setSummary] = useState('');

  const summarize = async () => {
    setLoading(true);
    try {
      const r = await authFetch(`${API}/api/ai/summarize-conversation`, {
        method: 'POST',
        body: JSON.stringify({ messages, leadName }),
      });
      const data = await r.json();
      setSummary(data.summary);
    } catch (e) { console.error(e); }
    finally { setLoading(false); }
  };

  return (
    <div className="ai-panel">
      <div className="ai-panel-header">
        <div className="ai-badge conv"><MessagesSquare size={12} /> Summary</div>
        <h3 className="ai-panel-title">Conversation AI</h3>
      </div>
      {!summary ? (
        <button className="ai-generate-btn" onClick={summarize} disabled={loading || !messages.length}>
          {loading ? <><span className="ai-spinner" />Summarizing…</> : messages.length ? <><Sparkles size={14} /> Summarize conversation</> : 'No messages yet'}
        </button>
      ) : (
        <div className="ai-summary-result">
          <p className="ai-summary-text">"{summary}"</p>
          <button className="ai-rescore-btn" onClick={summarize}>Refresh</button>
        </div>
      )}
    </div>
  );
};
