import React, { useMemo, useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { ChevronDown, PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { useAuth } from '../../../context/AuthContext';
import { visibleNav, matches, HELP } from '../navConfig';
import './AppSidebar.css';

const COLLAPSE_KEY = 'lf_nav_collapsed';
const readCollapsed = () => { try { return localStorage.getItem(COLLAPSE_KEY) === '1'; } catch { return false; } };

const Item = ({ to, exact, icon: Icon, label, collapsed, nested }) => (
  <NavLink
    to={to}
    end={exact}
    title={collapsed ? label : undefined}
    className={({ isActive }) => `sb-link${nested ? ' nested' : ''}${isActive ? ' active' : ''}`}
  >
    <Icon size={nested ? 16 : 18} className="sb-icon" />
    {!collapsed && <span className="sb-label">{label}</span>}
  </NavLink>
);

// Desktop navigation: one sidebar with labelled, collapsible groups. Hidden on phones (see MobileNav).
const AppSidebar = () => {
  const { user, isAdmin } = useAuth();
  const { pathname } = useLocation();
  const nav = useMemo(() => visibleNav(isAdmin), [isAdmin]);
  const [collapsed, setCollapsedState] = useState(readCollapsed);
  const setCollapsed = (v) => { setCollapsedState(v); try { localStorage.setItem(COLLAPSE_KEY, v ? '1' : '0'); } catch { /* ignore */ } };

  // Groups the user opened or closed by hand; otherwise a group is open when it holds the current page.
  const [toggled, setToggled] = useState({});
  const isOpen = (g) => toggled[g.id] ?? g.children.some(c => matches(pathname, c.path));

  const orgName = user?.account_name || 'Your company';
  const plan = user?.plan ? user.plan.toUpperCase() : null;

  return (
    <aside className={`sb${collapsed ? ' collapsed' : ''}`} aria-label="Main navigation">
      <div className="sb-brand">
        <NavLink to="/app" className="sb-logo" title="LeadFlow home" aria-label="LeadFlow home">LF</NavLink>
        {!collapsed && (
          <div className="sb-brand-text">
            <span className="sb-brand-name">LeadFlow</span>
            <span className="sb-org" title={orgName}>
              {orgName}{plan && <em className="sb-plan">{plan}</em>}
            </span>
          </div>
        )}
      </div>

      <nav className="sb-nav">
        {nav.map((s) => {
          if (!s.children) {
            return <Item key={s.id} to={s.path} exact={s.exact} icon={s.icon} label={s.label} collapsed={collapsed} />;
          }
          if (collapsed) {
            // Icon-only: show each page directly so nothing is two clicks away.
            return (
              <div key={s.id} className="sb-group-icons" role="group" aria-label={s.label}>
                {s.children.map(c => <Item key={c.path} to={c.path} icon={c.icon} label={`${s.label}: ${c.label}`} collapsed />)}
              </div>
            );
          }
          const open = isOpen(s);
          const hasActive = s.children.some(c => matches(pathname, c.path));
          return (
            <div key={s.id} className={`sb-group${hasActive ? ' has-active' : ''}`}>
              <button
                className="sb-group-head"
                onClick={() => setToggled(t => ({ ...t, [s.id]: !open }))}
                aria-expanded={open}
              >
                <s.icon size={18} className="sb-icon" />
                <span className="sb-label">{s.label}</span>
                <ChevronDown size={15} className={`sb-chevron${open ? ' open' : ''}`} />
              </button>
              {open && (
                <div className="sb-children">
                  {s.children.map(c => <Item key={c.path} to={c.path} icon={c.icon} label={c.label} nested />)}
                </div>
              )}
            </div>
          );
        })}
      </nav>

      <div className="sb-footer">
        <Item to={HELP.path} icon={HELP.icon} label={HELP.label} collapsed={collapsed} />
        <button
          className="sb-collapse"
          onClick={() => setCollapsed(!collapsed)}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {collapsed ? <PanelLeftOpen size={18} /> : <><PanelLeftClose size={18} /><span>Collapse</span></>}
        </button>
      </div>
    </aside>
  );
};

export default AppSidebar;
