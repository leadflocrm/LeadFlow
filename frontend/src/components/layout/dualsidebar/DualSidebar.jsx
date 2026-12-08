import React, { useState, useMemo } from 'react';
import { NavLink, useNavigate, useLocation } from 'react-router-dom';
import { ChevronsLeft } from 'lucide-react';
import { useAuth } from '../../../context/AuthContext';
import { visibleNav, sectionFor, HELP } from '../navConfig';
import './DualSidebar.css';

const COLLAPSE_KEY = 'lf_nav_collapsed';
const readCollapsed = () => { try { return localStorage.getItem(COLLAPSE_KEY) === '1'; } catch { return false; } };

// Short labels that fit under rail icons.
const SHORT = { home: 'Home', today: 'My Day', crm: 'CRM', marketing: 'Marketing', chat: 'Chat', subscription: 'Plan', settings: 'Settings', help: 'Help' };

// Desktop navigation: labelled icon rail + collapsible panel for sections with sub-pages.
// Hidden on phones (see MobileNav).
const DualSidebar = () => {
  const { isAdmin } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const nav = useMemo(() => visibleNav(isAdmin), [isAdmin]);
  // The URL decides the active section; a click only overrides it until the URL changes.
  const [picked, setPicked] = useState(null);
  const active = picked && picked.at === pathname ? picked.id : sectionFor(pathname, nav);
  const [collapsed, setCollapsedState] = useState(readCollapsed);
  const setCollapsed = (v) => { setCollapsedState(v); try { localStorage.setItem(COLLAPSE_KEY, v ? '1' : '0'); } catch { /* ignore */ } };

  const section = nav.find(s => s.id === active);
  const showPanel = !!section?.children && !collapsed;

  const open = (s) => {
    if (s.children) {
      // Clicking the section you're already in toggles its panel.
      if (s.id === active && section?.children) { setCollapsed(!collapsed); return; }
      setCollapsed(false);
      setPicked({ id: s.id, at: pathname });
      if (!s.children.some(c => pathname.startsWith(c.path))) navigate(s.children[0].path);
    } else {
      setPicked({ id: s.id, at: pathname });
      navigate(s.path);
    }
  };

  return (
    <div className="ds-container">
      <aside className="ds-rail" aria-label="Main navigation">
        <nav className="ds-nav">
          {nav.map((s) => {
            const Icon = s.icon;
            const isActive = active === s.id;
            return (
              <button key={s.id} className={`ds-item ${isActive ? 'active' : ''}`} onClick={() => open(s)}
                aria-label={s.label} aria-current={isActive ? 'page' : undefined}
                aria-expanded={s.children ? (isActive && !collapsed) : undefined}>
                <span className="ds-item-icon"><Icon size={18} /></span>
                <span className="ds-item-label">{SHORT[s.id] || s.label}</span>
              </button>
            );
          })}
        </nav>
        <div className="ds-bottom">
          <NavLink to={HELP.path} className={({ isActive }) => `ds-item ${isActive ? 'active' : ''}`} aria-label={HELP.label}>
            <span className="ds-item-icon"><HELP.icon size={18} /></span>
            <span className="ds-item-label">{SHORT.help}</span>
          </NavLink>
        </div>
      </aside>

      {showPanel && (
        <aside className="ds-panel" aria-label={`${section.label} pages`}>
          <div className="ds-panel-header">
            <span className="ds-panel-label">{section.label}</span>
            <button className="ds-collapse" onClick={() => setCollapsed(true)} aria-label="Hide this menu" title="Hide menu">
              <ChevronsLeft size={16} />
            </button>
          </div>
          <nav className="ds-panel-nav">
            {section.children.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink key={item.path} to={item.path} className={({ isActive }) => `ds-panel-item ${isActive ? 'active' : ''}`}>
                  <Icon size={16} />
                  <span>{item.label}</span>
                </NavLink>
              );
            })}
          </nav>
        </aside>
      )}
    </div>
  );
};

export default DualSidebar;
