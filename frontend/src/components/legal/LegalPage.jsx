import React, { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { BRAND } from '../../config/brand';
import './Legal.css';

// Shared shell for the public Terms and Privacy pages.
const LegalPage = ({ title, children }) => {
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
          <Link to="/terms">Terms</Link>
          <Link to="/privacy">Privacy</Link>
          <Link to="/login">Log in</Link>
        </div>
      </nav>
      <main className="legal-body">
        <h1>{title}</h1>
        <p className="legal-updated">Last updated: {BRAND.legalUpdated}</p>
        {children}
        <hr />
        <p>
          Questions? Contact us at{' '}
          <a href={`mailto:${BRAND.supportEmail}`}>{BRAND.supportEmail}</a>.
        </p>
      </main>
    </div>
  );
};

export default LegalPage;
