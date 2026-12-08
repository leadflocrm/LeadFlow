import React, { useState, useEffect, useMemo } from 'react';
import { NavLink, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { Search, Command, LogOut, Settings, CreditCard, HelpCircle, Sun, Moon, Monitor } from 'lucide-react';
import { useTheme } from '../../utils/theme';
import CommandPalette from './CommandPalette';
import NotificationBell from './NotificationBell';
import { visibleNav, titleFor } from '../layout/navConfig';
import './Header.css';

const Header = () => {
  const { user, logout, isAdmin } = useAuth();
  const navigate = useNavigate();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const { preference, theme, setTheme } = useTheme();
  const { pathname } = useLocation();
  const title = useMemo(() => titleFor(pathname, visibleNav(isAdmin)), [pathname, isAdmin]);

  // ⌘K / Ctrl+K anywhere opens search
  useEffect(() => {
    const onKey = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setPaletteOpen(o => !o); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const isMac = typeof navigator !== 'undefined' && /mac/i.test(navigator.platform);
  const [showProfileMenu, setShowProfileMenu] = useState(false);

  const initials = user?.name
    ? user.name.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2)
    : (user?.email || '?').slice(0, 2).toUpperCase();

  const orgName = user?.account_name || 'Your company';
  const plan = user?.plan ? user.plan.toUpperCase() : null;

  return (
    <header className="header-modern">
      {/* ── Left: Logo + Org breadcrumb ── */}
      <div className="header-left">
        {/* Desktop: where you are. The sidebar carries the brand. */}
        <div className="header-title">
          {title.section && <><span className="header-crumb">{title.section}</span><span className="header-crumb-sep">›</span></>}
          <h1 className="header-page">{title.page}</h1>
        </div>
        {/* Phones (no sidebar): brand and company */}
        <NavLink to="/app" className="header-logo" title="LeadFlow Home">
          <span className="header-logo-text">LF</span>
        </NavLink>
        <span className="header-sep">/</span>
        <div className="header-org" title={orgName}>
          <span className="header-org-name">{orgName}</span>
          {plan && <span className="header-plan-badge">{plan}</span>}
        </div>
      </div>

      {/* ── Right: actions ── */}
      <div className="header-right">
        <button className="header-search" onClick={() => setPaletteOpen(true)} aria-label="Search leads and pages" aria-keyshortcuts="Control+K Meta+K">
          <Search className="header-search-icon" size={15} />
          <span className="header-search-text">Search leads, pages…</span>
          <span className="header-search-kbd">{isMac ? <Command size={11} /> : <span>Ctrl</span>}<span>K</span></span>
        </button>
        <button className="header-icon-btn header-search-mobile" onClick={() => setPaletteOpen(true)} aria-label="Search"><Search size={18} /></button>

        <button className="header-icon-btn" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
          aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'} title={theme === 'dark' ? 'Light theme' : 'Dark theme'}>
          {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
        </button>
        <NavLink to="/app/help" className="header-icon-btn header-help" title="Help & Support" aria-label="Help and support">
          <HelpCircle size={18} />
        </NavLink>
        <NotificationBell />

        <div className="header-user-wrapper"
             onMouseEnter={() => setShowProfileMenu(true)}
             onMouseLeave={() => setShowProfileMenu(false)}>
          <button className="header-avatar" onClick={() => setShowProfileMenu(v => !v)} aria-haspopup="menu" aria-expanded={showProfileMenu} aria-label="Account menu">{initials}</button>

          {showProfileMenu && (
            <div className="profile-dropdown">
              <div className="dropdown-header">
                <p className="dropdown-name">{user?.name}</p>
                <p className="dropdown-email">{user?.email}</p>
              </div>
              <div className="dropdown-divider"></div>
              <div className="dropdown-label">Theme</div>
              <div className="theme-seg" role="radiogroup" aria-label="Theme">
                {[{ v: 'system', I: Monitor, label: 'Auto' }, { v: 'light', I: Sun, label: 'Light' }, { v: 'dark', I: Moon, label: 'Dark' }].map(o => (
                  <button key={o.v} role="radio" aria-checked={preference === o.v} onClick={() => setTheme(o.v)}><o.I size={13} />{o.label}</button>
                ))}
              </div>
              {isAdmin && (<>
                <button className="dropdown-item" onClick={() => navigate('/app/settings/team')}><Settings size={16} /> Settings</button>
                <button className="dropdown-item" onClick={() => navigate('/app/subscription')}><CreditCard size={16} /> Subscription</button>
              </>)}
              <div className="dropdown-divider"></div>
              <button className="dropdown-item danger" onClick={logout}>
                <LogOut size={16} /> Sign out
              </button>
            </div>
          )}
        </div>
      </div>
      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
    </header>
  );
};

export default Header;
