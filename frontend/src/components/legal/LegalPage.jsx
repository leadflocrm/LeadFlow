import React, { useEffect } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { BRAND } from '../../config/brand';
import './Legal.css';

const LINKS = [
  { to: '/privacy-policy', label: 'Privacy' },
  { to: '/data-deletion', label: 'Data deletion' },
  { to: '/terms', label: 'Terms' },
];

// Shared shell for the public legal pages. No login needed: these are linked from Meta App Review.
const LegalPage = ({ title, intro, children }) => {
  useEffect(() => {
    document.title = `${title} · ${BRAND.name}`;
    window.scrollTo(0, 0);
  }, [title]);

  return (
    <div className="legal-page">
      <nav className="legal-nav">
        <Link to="/" className="legal-home">
          <img src="/logo.png" alt={`${BRAND.name} logo`} />
        </Link>
        <div className="legal-nav-links">
          {LINKS.map(l => <NavLink key={l.to} to={l.to}>{l.label}</NavLink>)}
          <Link to="/login" className="legal-login">Log in</Link>
        </div>
      </nav>
      <main className="legal-body">
        <h1>{title}</h1>
        <p className="legal-updated">Last updated: {BRAND.legalUpdated}</p>
        {intro && <p className="legal-intro">{intro}</p>}
        {children}
        <section className="legal-contact">
          <h2>Contact</h2>
          <p>
            {BRAND.legalEntity}
            {BRAND.legalAddress && <><br />{BRAND.legalAddress}</>}
            <br />
            Email: <a href={`mailto:${BRAND.supportEmail}`}>{BRAND.supportEmail}</a>
          </p>
        </section>
        <footer className="legal-footer">
          {LINKS.map(l => <Link key={l.to} to={l.to}>{l.label}</Link>)}
        </footer>
      </main>
    </div>
  );
};

export default LegalPage;
