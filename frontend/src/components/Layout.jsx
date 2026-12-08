import React from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import AppSidebar from './layout/appsidebar/AppSidebar';
import MobileNav from './layout/MobileNav';
import Header from './header/Header';
import './Layout.css';

// Screens that manage their own scrolling / full height.
const FULL_BLEED = [/^\/app\/?$/, /^\/app\/chat/, /^\/app\/leads$/, /^\/app\/campaign/];

const Layout = () => {
  const { pathname } = useLocation();
  const isFullBleed = FULL_BLEED.some(r => r.test(pathname));

  return (
    <div className="modern-layout">
      <a href="#main" className="skip-link">Skip to content</a>
      <div className="layout-body">
        <AppSidebar />
        <div className="layout-main">
          <Header />
          <main id="main" className="main-viewport" style={isFullBleed ? { overflow: 'hidden' } : undefined}>
          <div className={`page-content${isFullBleed ? ' full-bleed' : ''}`}>
            {/* Keyed by path so each screen gets a gentle entrance */}
            <div key={pathname} className="route-enter" style={isFullBleed ? { height: '100%', display: 'flex', flexDirection: 'column', minHeight: 0 } : undefined}>
              <Outlet />
            </div>
          </div>
          </main>
        </div>
      </div>
      <MobileNav />
    </div>
  );
};

export default Layout;
