import React, { useState, useEffect, useMemo } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { Sun, Users, MessageSquare, LayoutGrid, Menu, X, LogOut } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { visibleNav, HELP, matches } from './navConfig';
import './MobileNav.css';

// Phone navigation: 4 primary tabs + "More" sheet with every other page.
const TABS = [
  { label: 'My Day', path: '/app/today', icon: Sun },
  { label: 'Leads', path: '/app/leads', icon: Users },
  { label: 'Chat', path: '/app/chat', icon: MessageSquare },
  { label: 'Home', path: '/app', icon: LayoutGrid, exact: true },
];

const MobileNav = () => {
  const { isAdmin, logout, user } = useAuth();
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const nav = useMemo(() => visibleNav(isAdmin), [isAdmin]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = ''; };
  }, [open]);

  const inTabs = TABS.some(t => matches(pathname, t.path, t.exact));

  return (
    <>
      <nav className="mn-bar" aria-label="Main navigation">
        {TABS.map(t => (
          <NavLink key={t.path} to={t.path} end={t.exact} className={({ isActive }) => `mn-tab ${isActive ? 'active' : ''}`}>
            <t.icon size={20} /><span>{t.label}</span>
          </NavLink>
        ))}
        <button className={`mn-tab ${open || !inTabs ? 'active' : ''}`} onClick={() => setOpen(true)} aria-haspopup="dialog" aria-expanded={open}>
          <Menu size={20} /><span>More</span>
        </button>
      </nav>

      {open && (
        <div className="mn-overlay" onMouseDown={(e) => e.target === e.currentTarget && setOpen(false)}>
          <div className="mn-sheet" role="dialog" aria-modal="true" aria-label="All pages">
            <div className="mn-sheet-head">
              <div>
                <strong>{user?.name}</strong>
                <span>{isAdmin ? 'Manager' : 'Employee'}</span>
              </div>
              <button className="mn-close" onClick={() => setOpen(false)} aria-label="Close"><X size={20} /></button>
            </div>
            {nav.map(s => (
              <section key={s.id} className="mn-group">
                {s.children ? (
                  <>
                    <h3>{s.label}</h3>
                    <div className="mn-grid">
                      {s.children.map(c => (
                        <NavLink key={c.path} to={c.path} className={({ isActive }) => `mn-link ${isActive ? 'active' : ''}`} onClick={() => setOpen(false)}>
                          <c.icon size={18} /><span>{c.label}</span>
                        </NavLink>
                      ))}
                    </div>
                  </>
                ) : (
                  <NavLink to={s.path} end={s.exact} className={({ isActive }) => `mn-link wide ${isActive ? 'active' : ''}`} onClick={() => setOpen(false)}>
                    <s.icon size={18} /><span>{s.label}</span>
                  </NavLink>
                )}
              </section>
            ))}
            <section className="mn-group">
              <NavLink to={HELP.path} className={({ isActive }) => `mn-link wide ${isActive ? 'active' : ''}`} onClick={() => setOpen(false)}>
                <HELP.icon size={18} /><span>{HELP.label}</span>
              </NavLink>
              <button className="mn-link wide danger" onClick={logout}><LogOut size={18} /><span>Sign out</span></button>
            </section>
          </div>
        </div>
      )}
    </>
  );
};

export default MobileNav;
