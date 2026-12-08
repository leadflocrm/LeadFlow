import React from 'react';
import './LeadScoreBadge.css';

/**
 * LeadScoreBadge — Visual indicator for lead score and priority
 * Used in the Lead Management table columns
 */
const LeadScoreBadge = ({ score = 0, priority = 'low', compact = false }) => {
  const config = {
    high:   { label: 'High',   color: '#22c55e', bg: 'rgba(34,197,94,0.12)',   glow: '0 0 8px rgba(34,197,94,0.4)',   icon: '🔥' },
    medium: { label: 'Medium', color: '#f59e0b', bg: 'rgba(245,158,11,0.12)',  glow: '0 0 8px rgba(245,158,11,0.3)',  icon: '⚡' },
    low:    { label: 'Low',    color: '#94a3b8', bg: 'rgba(148,163,184,0.08)', glow: 'none',                          icon: '❄️' },
  };
  const c = config[priority] || config.low;

  if (compact) {
    return (
      <span className="score-badge-compact" style={{ color: c.color, background: c.bg, boxShadow: c.glow }}>
        {c.icon} {score}
      </span>
    );
  }

  return (
    <div className="score-badge-wrapper">
      {/* Score bar */}
      <div className="score-bar-track">
        <div
          className="score-bar-fill"
          style={{ width: `${score}%`, background: c.color, boxShadow: c.glow }}
        />
      </div>
      {/* Priority pill */}
      <span className="priority-pill" style={{ color: c.color, background: c.bg }}>
        {c.icon} {c.label}
      </span>
      <span className="score-number" style={{ color: c.color }}>{score}</span>
    </div>
  );
};

export default LeadScoreBadge;
