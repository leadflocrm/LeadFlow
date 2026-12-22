import React from 'react';
import { Flame, Zap, Snowflake } from 'lucide-react';
import './LeadScoreBadge.css';

/**
 * LeadScoreBadge — Visual indicator for lead score and priority
 * Used in the Lead Management table columns
 */
const LeadScoreBadge = ({ score = 0, priority = 'low', compact = false }) => {
  const config = {
    high:   { label: 'High',   color: 'var(--app-green)', bg: 'var(--app-green-bg)', glow: 'none', icon: Flame },
    medium: { label: 'Medium', color: 'var(--app-amber)', bg: 'var(--app-amber-bg)', glow: 'none', icon: Zap },
    low:    { label: 'Low',    color: 'var(--app-muted)', bg: 'rgba(var(--ink), .06)', glow: 'none', icon: Snowflake },
  };
  const c = config[priority] || config.low;

  if (compact) {
    return (
      <span className="score-badge-compact" style={{ color: c.color, background: c.bg, boxShadow: c.glow }}>
        <c.icon size={12} strokeWidth={2.4} /> {score}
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
        <c.icon size={12} strokeWidth={2.4} /> {c.label}
      </span>
      <span className="score-number" style={{ color: c.color }}>{score}</span>
    </div>
  );
};

export default LeadScoreBadge;
