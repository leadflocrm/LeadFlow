import { useState } from 'react';
import {
  MessageCircle, Palette, Mail, ClipboardList,
  Users, Shield, Download, Globe,
  Lightbulb, Bell, Smartphone, Search,
  Lock, FileDown, UserCheck,
} from 'lucide-react';
import WhatsAppSettings from './WhatsAppSettings';
import BrandingSettings from './BrandingSettings';
import SmtpSettings from './SmtpSettings';
import LeadRulesSettings from './LeadRulesSettings';
import TeamSettings from './TeamSettings';
import SecuritySettings from './SecuritySettings';
import DataExportSettings from './DataExportSettings';
import MetaAdsSettings from './MetaAdsSettings';
import './Settings.css';

const TABS = [
  { id: 'whatsapp', icon: MessageCircle, label: 'WhatsApp' },
  { id: 'branding', icon: Palette,       label: 'Branding' },
  { id: 'smtp',     icon: Mail,          label: 'Email / SMTP' },
  { id: 'leads',    icon: ClipboardList, label: 'Lead Rules' },
  { id: 'team',     icon: Users,         label: 'Team' },
  { id: 'security', icon: Shield,        label: 'Security' },
  { id: 'export',   icon: Download,      label: 'Data Export' },
  { id: 'meta',     icon: Globe,         label: 'Meta Ads' },
];

const SECTIONS = {
  whatsapp: WhatsAppSettings,
  branding: BrandingSettings,
  smtp:     SmtpSettings,
  leads:    LeadRulesSettings,
  team:     TeamSettings,
  security: SecuritySettings,
  export:   DataExportSettings,
  meta:     MetaAdsSettings,
};

const HelpCard = ({ icon: Icon, iconColor, title, children }) => (
  <div className="st-help-card">
    <div className="st-help-card-head">
      <Icon size={14} style={{ color: iconColor || '#a1a1aa' }} />
      <span className="st-help-card-title">{title}</span>
    </div>
    <div className="st-help-card-body">{children}</div>
  </div>
);

const InfoSidebar = ({ tab }) => {
  const content = {
    whatsapp: (
      <div className="st-help-stack">
        <HelpCard icon={Smartphone} iconColor="#4ade80" title="WhatsApp Business API">
          <p>Connect your official WhatsApp Business API account to send messages to leads directly from the CRM.</p>
        </HelpCard>
        <HelpCard icon={Lightbulb} iconColor="#fbbf24" title="Quick Tips">
          <ul>
            <li>Get your API key from the Meta Developer Console.</li>
            <li>Phone Number ID and Business Account ID are in your WhatsApp Business Manager.</li>
            <li>Session ID identifies this connection if you have multiple numbers.</li>
          </ul>
        </HelpCard>
      </div>
    ),
    branding: (
      <div className="st-help-stack">
        <HelpCard icon={Palette} iconColor="#a78bfa" title="Company Identity">
          <p>Your branding appears across email footers, exported reports, and client-facing surfaces.</p>
        </HelpCard>
        <HelpCard icon={Lightbulb} iconColor="#fbbf24" title="Logo Upload">
          <p>Upload a square PNG or SVG logo (min 128×128 px) for best results across all surfaces.</p>
        </HelpCard>
      </div>
    ),
    smtp: (
      <div className="st-help-stack">
        <HelpCard icon={Mail} iconColor="#60a5fa" title="Custom SMTP">
          <p>Route outgoing emails through your own domain so they come from your company address, not a shared sender.</p>
        </HelpCard>
        <HelpCard icon={Lightbulb} iconColor="#fbbf24" title="Common Ports">
          <ul>
            <li><span className="mono">587</span> — STARTTLS (recommended)</li>
            <li><span className="mono">465</span> — SSL/TLS</li>
            <li><span className="mono">25</span>  — Plain (avoid)</li>
          </ul>
        </HelpCard>
      </div>
    ),
    leads: (
      <div className="st-help-stack">
        <HelpCard icon={ClipboardList} iconColor="#4ade80" title="Pipeline Statuses">
          <p>Custom statuses define your sales stages. The order here matches the kanban board columns.</p>
        </HelpCard>
        <HelpCard icon={UserCheck} iconColor="#60a5fa" title="Auto-assign">
          <p>New leads are automatically assigned to the selected team member when this is enabled.</p>
        </HelpCard>
      </div>
    ),
    team: (
      <div className="st-help-stack">
        <HelpCard icon={Users} iconColor="#818cf8" title="Access Levels">
          <ul>
            <li><strong>Admin</strong> — Full access to all settings, leads, and campaigns.</li>
            <li><strong>Agent</strong> — Can manage assigned leads and view campaigns.</li>
          </ul>
        </HelpCard>
        <HelpCard icon={Lightbulb} iconColor="#fbbf24" title="Tip">
          <p>New members should change their temporary password on first login via the Security tab.</p>
        </HelpCard>
      </div>
    ),
    security: (
      <div className="st-help-stack">
        <HelpCard icon={Lock} iconColor="#f87171" title="Password Policy">
          <ul>
            <li>Minimum 8 characters</li>
            <li>At least one uppercase letter</li>
            <li>At least one number</li>
          </ul>
        </HelpCard>
        <HelpCard icon={Shield} iconColor="#fbbf24" title="API Token">
          <p>The token is shown <strong>once only</strong> after generation. Store it in a password manager immediately.</p>
        </HelpCard>
      </div>
    ),
    export: (
      <div className="st-help-stack">
        <HelpCard icon={FileDown} iconColor="#2dd4bf" title="CSV Export">
          <p>The export includes all lead records from your account. Open in Excel, Google Sheets, or any CSV viewer.</p>
        </HelpCard>
        <HelpCard icon={Lightbulb} iconColor="#fbbf24" title="Tip">
          <p>Run exports regularly as backups. Scheduled and filtered exports are on the roadmap.</p>
        </HelpCard>
      </div>
    ),
    meta: (
      <div className="st-help-stack">
        <HelpCard icon={Globe} iconColor="#60a5fa" title="Meta Lead Ads">
          <p>When connected, leads from your Facebook and Instagram ad forms are automatically imported into the CRM.</p>
        </HelpCard>
        <HelpCard icon={Lightbulb} iconColor="#fbbf24" title="Setup Steps">
          <ol>
            <li>Create a Meta App in the developer console.</li>
            <li>Add the Webhook URL to your app's Webhooks settings.</li>
            <li>Enter App ID, Secret, and Verify Token here and save.</li>
            <li>Subscribe to <span className="mono">leadgen</span> events on your page.</li>
          </ol>
        </HelpCard>
      </div>
    ),
  };

  return content[tab] || null;
};

const Settings = () => {
  const [activeTab, setActiveTab] = useState('whatsapp');
  const ActiveComp = SECTIONS[activeTab];

  return (
    <div className="st-shell">
      {/* Header */}
      <header className="st-header">
        <div className="st-header-title">
          <h1>Settings</h1>
          <p>Configure integrations, branding, and security for your CRM.</p>
        </div>
        <div className="st-header-actions">
          <div className="st-search-wrap">
            <span className="st-search-icon"><Search size={13} /></span>
            <input
              type="text"
              className="st-search-input"
              placeholder="Search settings…"
            />
          </div>
          <button className="st-icon-btn"><Bell size={15} /></button>
        </div>
      </header>

      {/* 3-column grid */}
      <div className="st-grid">
        {/* Left nav */}
        <nav className="st-nav">
          <span className="st-nav-section-label">Configuration</span>
          {TABS.map(t => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                className={`st-nav-item ${activeTab === t.id ? 'active' : ''}`}
                onClick={() => setActiveTab(t.id)}
              >
                <Icon size={15} strokeWidth={1.8} />
                {t.label}
              </button>
            );
          })}
        </nav>

        {/* Main content */}
        <div className="st-panel">
          <ActiveComp />
        </div>

        {/* Right sidebar */}
        <div className="st-sidebar">
          <InfoSidebar tab={activeTab} />
        </div>
      </div>
    </div>
  );
};

export default Settings;
