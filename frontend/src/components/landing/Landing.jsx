import React, { useState } from 'react';
import { ArrowRight, ArrowUpRight, Layers, CalendarCheck, MessageCircle, ChartNoAxesColumn } from 'lucide-react';
import { Link, Navigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { BRAND } from '../../config/brand';
import './Landing.css';

const sample = [
  ['Meera Nair', 'Meta Ads', 'Share floor plans', '10:30 AM', 'New'],
  ['Kabir Shah', 'Website', 'Confirm site visit', '11:15 AM', 'Contacted'],
  ['Divya Rao', 'WhatsApp', 'Call about pricing', '2:00 PM', 'Contacted'],
  ['Arjun Das', 'IndiaMART', 'Send a quotation', '4:30 PM', 'New']
];
const features = [
  [CalendarCheck, 'Plan the next call', 'Assign each enquiry to a teammate. Keep follow-ups and overdue tasks in My Day.'],
  [MessageCircle, 'Continue the conversation', 'Read the WhatsApp history, draft a reply and review it before sending.'],
  [ChartNoAxesColumn, 'See what converts', 'Compare leads, wins and revenue by campaign, source or teammate.']
];

function Preview() {
  const [stage, change] = useState('All');
  const rows = sample.filter(row => stage === 'All' || row[4] === stage);
  return <section className="lf-preview" aria-label="Sample lead workspace">
    <div className="lf-top"><strong>Today’s follow-ups</strong><span>Sample data</span></div>
    <div className="lf-filters" role="group" aria-label="Filter example leads">
      {['All', 'New', 'Contacted'].map(s => <button key={s} aria-pressed={s === stage} onClick={() => change(s)}>{s}</button>)}
    </div>
    <div aria-live="polite">{rows.map(([name, channel, action, time, status]) =>
      <div className="lf-person" key={name}>
        <span className="lf-avatar">{name.split(' ').map(n => n[0]).join('')}</span>
        <div><b>{name}</b><small>{channel} · {status}</small></div>
        <div className="lf-task">{action}<small>{time}</small></div>
      </div>)}</div>
  </section>;
}

export default function Landing() {
  const { user, loading } = useAuth();
  if (user && !loading) return <Navigate to="/app" replace />;
  const contact = 'mailto:' + BRAND.supportEmail + '?subject=LeadFlow%20demo%20request';
  return <main className="lf-home">
    <nav aria-label="Main"><strong><Layers size={24} /> LeadFlow</strong>
      <a href="/login">Sign in</a><a className="lf-dark" href="/signup">Activate license</a>
    </nav>
    <header>
      <div className="lf-copy">
        <div className="lf-label">Lead management for sales teams</div>
        <h1>Every lead has <em>a next step.</em></h1>
        <p>Bring enquiries from Meta, WhatsApp and your website into one place. See who owns each lead and when to follow up.</p>
        <div className="lf-cta"><a href={contact}>Request a demo <ArrowUpRight size={18}/></a>
          <a href="/login">Open workspace <ArrowRight size={16}/></a></div>
      </div>
      <Preview />
    </header>
    <section id="features" aria-label="Features">{features.map(([Icon, title, detail]) =>
      <article key={title}><Icon size={23}/><h2>{title}</h2><p>{detail}</p></article>)}</section>
    <footer><span>© {new Date().getFullYear()} {BRAND.legalEntity}</span><a href={'mailto:' + BRAND.supportEmail}>Contact</a>
      <Link to="/terms">Terms</Link><Link to="/privacy-policy">Privacy</Link><Link to="/data-deletion">Data deletion</Link></footer>
  </main>;
}
