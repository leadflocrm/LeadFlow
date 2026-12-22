import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search, CornerDownLeft, User } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { visibleNav, HELP } from '../layout/navConfig';
import { API } from '../engage/utils';
import './CommandPalette.css';
import { asArray } from '../../utils/asArray';

// ⌘K / Ctrl+K: jump to any page or find a lead by name, phone or email.
const CommandPalette = ({ open, onClose }) => {
  const { authFetch, isAdmin } = useAuth();
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const [leads, setLeads] = useState(null);
  const [sel, setSel] = useState(0);
  const inputRef = useRef(null);
  const listRef = useRef(null);

  const pages = useMemo(() => [
    ...visibleNav(isAdmin).flatMap(s => (s.children ? s.children.map(c => ({ ...c, group: s.label })) : [{ ...s, group: 'Go to' }])),
    { ...HELP, group: 'Go to' },
  ], [isAdmin]);

  // Load leads lazily the first time the palette opens.
  useEffect(() => {
    if (!open || leads) return undefined;
    let alive = true;
    authFetch(`${API}/api/leads`).then(r => { if (alive) setLeads(r.ok ? asArray(r.data) : []); });
    return () => { alive = false; };
  }, [open, leads, authFetch]);

  useEffect(() => { if (open) setTimeout(() => inputRef.current?.focus(), 0); }, [open]);

  const results = useMemo(() => {
    const term = q.trim().toLowerCase();
    const pageHits = pages.filter(p => !term || p.label.toLowerCase().includes(term)).slice(0, term ? 6 : 8)
      .map(p => ({ key: `p:${p.path}`, kind: 'page', label: p.label, sub: p.group, icon: p.icon, go: p.path }));
    const leadHits = term.length >= 2 ? (leads || []).filter(l => [l.name, l.email, l.phone, l.companyName].some(v => (v || '').toLowerCase().includes(term)))
      .slice(0, 8).map(l => ({ key: `l:${l._id || l.id}`, kind: 'lead', label: l.name, sub: [l.phone, l.source, l.status].filter(Boolean).join(' · '), icon: User, go: `/app/leads?lead=${l._id || l.id}` })) : [];
    return [...leadHits, ...pageHits];
  }, [q, pages, leads]);

  const choose = useCallback((r) => { if (!r) return; onClose(); setQ(''); navigate(r.go); }, [navigate, onClose]);

  const onKey = (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setSel(s => Math.min(results.length - 1, s + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setSel(s => Math.max(0, s - 1)); }
    else if (e.key === 'Enter') { e.preventDefault(); choose(results[sel]); }
    else if (e.key === 'Escape') { onClose(); }
  };

  useEffect(() => { listRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' }); }, [sel]);

  if (!open) return null;
  return (
    <div className="cp-overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="cp-box" role="dialog" aria-modal="true" aria-label="Search">
        <div className="cp-input">
          <Search size={16} />
          <input ref={inputRef} value={q} onChange={e => { setQ(e.target.value); setSel(0); }} onKeyDown={onKey}
            placeholder="Search leads or jump to a page…" aria-label="Search leads or pages" role="combobox" aria-expanded="true" aria-controls="cp-list" />
          <kbd>Esc</kbd>
        </div>
        <ul id="cp-list" className="cp-list" role="listbox" ref={listRef}>
          {results.length === 0 && <li className="cp-empty">{q.trim().length >= 2 && !leads ? 'Searching…' : 'No matches.'}</li>}
          {results.map((r, i) => (
            <li key={r.key} role="option" aria-selected={i === sel} className={`cp-item ${i === sel ? 'sel' : ''}`}
              onMouseEnter={() => setSel(i)} onMouseDown={(e) => { e.preventDefault(); choose(r); }}>
              <span className={`cp-icon ${r.kind}`}><r.icon size={15} /></span>
              <span className="cp-text"><span className="cp-label">{r.label}</span><span className="cp-sub">{r.sub}</span></span>
              {i === sel && <CornerDownLeft size={14} className="cp-enter" />}
            </li>
          ))}
        </ul>
        <div className="cp-foot"><span>↑↓ to move</span><span>↵ to open</span><span>Leads open their details</span></div>
      </div>
    </div>
  );
};

export default CommandPalette;
