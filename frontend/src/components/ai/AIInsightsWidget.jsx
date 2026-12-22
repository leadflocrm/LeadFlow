import { useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { Sparkles, RefreshCw } from 'lucide-react';
import './AIInsightsWidget.css';

const API = import.meta.env.VITE_API_URL || 'http://localhost:5050';

const TYPE_COLORS = {
  timing:     { bg: 'rgba(251,191,36,0.08)',  border: 'rgba(251,191,36,0.2)',  dot: '#fbbf24' },
  channel:    { bg: 'rgba(99,102,241,0.08)',  border: 'rgba(99,102,241,0.2)',  dot: '#818cf8' },
  conversion: { bg: 'rgba(52,211,153,0.08)',  border: 'rgba(52,211,153,0.2)',  dot: '#34d399' },
  info:       { bg: 'rgba(156,163,175,0.08)', border: 'rgba(156,163,175,0.2)', dot: '#9ca3af' },
};

const AIInsightsWidget = () => {
  const { authFetch, isAdmin } = useAuth();
  const [insights, setInsights] = useState([]);
  const [loading, setLoading] = useState(false);
  const [generated, setGenerated] = useState(false);
  const [error, setError] = useState('');

  if (!isAdmin) return null;

  const generate = async () => {
    setLoading(true);
    setError('');
    try {
      const r = await authFetch(`${API}/api/ai/lead-insights`, { method: 'POST' });
      if (!r.ok) throw new Error((await r.json()).message || 'Failed');
      const data = await r.json();
      setInsights(data.insights || []);
      setGenerated(true);
    } catch (e) {
      setError(e.message || 'Failed to generate insights. Try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="aiw-card">
      <div className="aiw-header">
        <div className="aiw-title-row">
          <span className="aiw-icon"><Sparkles size={16} /></span>
          <h3 className="aiw-title">AI Lead Insights</h3>
        </div>
        <p className="aiw-sub">Gemini analyzes your lead data and surfaces key patterns.</p>
      </div>

      {!generated && !loading && (
        <button className="aiw-generate-btn" onClick={generate}>
          Generate AI Insights
        </button>
      )}

      {loading && (
        <div className="aiw-loading">
          <span className="aiw-spinner" />
          <span>Analyzing your lead data…</span>
        </div>
      )}

      {error && <p className="aiw-error">{error}</p>}

      {generated && insights.length > 0 && (
        <div className="aiw-insights">
          {insights.map((item, i) => {
            const style = TYPE_COLORS[item.type] || TYPE_COLORS.info;
            return (
              <div
                key={i}
                className="aiw-insight-item"
                style={{ background: style.bg, borderColor: style.border }}
              >
                <span className="aiw-insight-dot" style={{ background: style.dot }} />
                <div>
                  <p className="aiw-insight-text">{item.insight}</p>
                  <span className="aiw-insight-type">{item.type}</span>
                </div>
              </div>
            );
          })}
          <button className="aiw-refresh-btn" onClick={generate} disabled={loading}>
            {loading ? 'Refreshing…' : <><RefreshCw size={13} /> Refresh</>}
          </button>
        </div>
      )}
    </div>
  );
};

export default AIInsightsWidget;
