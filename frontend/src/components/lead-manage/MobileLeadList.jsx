import React, { useState, useMemo } from 'react';
import { ChevronRight, Flame } from 'lucide-react';
import CallButton from '../engage/CallButton';
import { timeAgo } from '../engage/utils';
import { useMoney } from '../../utils/money';
import './MobileLeadList.css';

// Phone view of the leads board: status tabs + a tappable list (instead of a sideways kanban).
const MobileLeadList = ({ leads, statuses, colors, onOpen }) => {
  const money = useMoney();
  const [tab, setTab] = useState('All');
  const counts = useMemo(() => {
    const c = { All: leads.length };
    for (const l of leads) c[l.status] = (c[l.status] || 0) + 1;
    return c;
  }, [leads]);
  const shown = tab === 'All' ? leads : leads.filter(l => l.status === tab);

  return (
    <div className="mll">
      <div className="mll-tabs" role="tablist" aria-label="Filter by status">
        {['All', ...statuses].map(s => (
          <button key={s} role="tab" aria-selected={tab === s} className={`mll-tab ${tab === s ? 'on' : ''}`} onClick={() => setTab(s)}>
            {s !== 'All' && <span className="mll-dot" style={{ background: colors[s]?.dot || '#94a3b8' }} />}
            {s} <span className="mll-count">{counts[s] || 0}</span>
          </button>
        ))}
      </div>
      {shown.length === 0 ? (
        <p className="mll-empty">No leads here.</p>
      ) : (
        <ul className="mll-list">
          {shown.map(l => {
            const c = colors[l.status] || {};
            return (
              <li key={l._id || l.id} className="mll-row">
                <button className="mll-main" onClick={() => onOpen(l)}>
                  <span className="mll-avatar" style={{ background: c.bg, color: c.border }}>{(l.name || '?').slice(0, 1).toUpperCase()}</span>
                  <span className="mll-text">
                    <span className="mll-name">{l.name}{l.priority === 'high' && <span title="High priority" aria-label="High priority" style={{ color: 'var(--app-red)', marginLeft: 5, verticalAlign: -1 }}><Flame size={13} /></span>}</span>
                    <span className="mll-meta">{[l.source, l.createdAt && timeAgo(l.createdAt), l.assigned_to_name].filter(Boolean).join(' · ')}</span>
                    <span className="mll-tags">
                      <span className="mll-status" style={{ color: c.border, background: c.bg }}>{l.status}</span>
                      {l.dealValue > 0 && <span className="mll-value">{money(l.dealValue)}</span>}
                    </span>
                  </span>
                  <ChevronRight size={16} className="mll-chev" />
                </button>
                <CallButton lead={{ ...l, id: l._id || l.id }} className="mll-call" label="" />
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};

export default MobileLeadList;
