import React from 'react';
import { Rocket, KanbanSquare, Infinity as InfinityIcon } from 'lucide-react';
import { Link, Navigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { BRAND } from '../../config/brand';
import './Landing.css';

// Services LeadFlow connects to. Listed as integrations, not as customers.
const INTEGRATIONS = ['Meta Lead Ads', 'WhatsApp', 'Google Gemini', 'IndiaMART', 'Exotel', 'Email (SMTP)'];
const salesMailto = `mailto:${BRAND.supportEmail}?subject=${encodeURIComponent(`${BRAND.name} license enquiry`)}`;

const Landing = () => {
  const { user } = useAuth();

  if (user) {
    return <Navigate to="/app" replace />;
  }

  return (
    <div className="landing-container">
      {/* Navbar */}
      <nav className="landing-nav">
        <div className="nav-logo">
          <img src="/logo.png" alt="LeadFlow Logo" className="logo-image" />
        </div>
        <div className="nav-links">
          <Link to="/login" className="nav-link">Log In</Link>
          <Link to="/signup" className="btn-get-started">Get Started</Link>
        </div>
      </nav>

      {/* Hero Section */}
      <header className="hero-section">
        <div className="ambient-orb orb-1"></div>
        <div className="ambient-orb orb-2"></div>
        <div className="hero-content">
          <div className="badge">AI-Powered CRM</div>
          <h1>Scale Your Sales with <span>Precision</span></h1>
          <p>
            The all-in-one CRM built for growth. Automate your pipelines, 
            integrate Meta Leads, and close deals faster than ever.
          </p>
          <div className="hero-actions">
            <a href={salesMailto} className="btn-primary-hero">Contact Sales</a>
            <Link to="/signup" className="btn-secondary-hero">I have a license key</Link>
          </div>
        </div>
        <div className="hero-visual">
          <div className="glass-card-hero">
            <div className="card-header">
              <span className="dot"></span>
              <span className="dot"></span>
              <span className="dot"></span>
            </div>
            <div className="card-body">
              <div className="stat-line" style={{ width: '80%' }}></div>
              <div className="stat-line" style={{ width: '60%' }}></div>
              <div className="stat-line" style={{ width: '90%' }}></div>
              <div className="chart-placeholder"></div>
            </div>
          </div>
        </div>
      </header>

      {/* Features Section */}
      <section className="features-section" id="features">
        <div className="section-header">
          <h2>Everything you need to <span>win</span></h2>
          <p>Powerful features designed to simplify your workflow.</p>
        </div>
        <div className="features-grid">
          <div className="feature-card">
            <div className="feature-icon"><Rocket size={22} /></div>
            <h3>Fast Onboarding</h3>
            <p>Get up and running in minutes with our automated setup.</p>
          </div>
          <div className="feature-card">
            <div className="feature-icon"><KanbanSquare size={22} /></div>
            <h3>Sales Pipelines</h3>
            <p>Manage leads efficiently with visual drag-and-drop stages.</p>
          </div>
          <div className="feature-card">
            <div className="feature-icon"><InfinityIcon size={22} /></div>
            <h3>Meta Integration</h3>
            <p>Connect your Facebook ads and sync leads instantly.</p>
          </div>
        </div>
      </section>

      {/* Integrations */}
      <section className="social-proof">
        <p>Works with the tools your team already uses</p>
        <div className="logos-scroll">
          {[...INTEGRATIONS, ...INTEGRATIONS].map((name, i) => (
            <div className="mock-logo" key={i} aria-hidden={i >= INTEGRATIONS.length}>{name}</div>
          ))}
        </div>
      </section>

      {/* Footer */}
      <footer className="landing-footer">
        <div className="footer-content">
          <div className="footer-brand">
            <div className="nav-logo">
              <img src="/logo.png" alt="LeadFlow Logo" className="logo-image" />
            </div>
            <p>Building the future of sales automation.</p>
          </div>
          <div className="footer-links">
            <div className="link-group">
              <h4>Product</h4>
              <a href="#features">Features</a>
              <a href={salesMailto}>Pricing</a>
              <Link to="/login">Log In</Link>
            </div>
            <div className="link-group">
              <h4>Company</h4>
              <a href={`mailto:${BRAND.supportEmail}`}>Contact</a>
              <Link to="/terms">Terms of Service</Link>
              <Link to="/privacy-policy">Privacy Policy</Link>
              <Link to="/data-deletion">Data Deletion</Link>
            </div>
          </div>
        </div>
        <div className="footer-bottom">
          &copy; {new Date().getFullYear()} {BRAND.legalEntity}. All rights reserved.
        </div>
      </footer>
    </div>
  );
};

export default Landing;
