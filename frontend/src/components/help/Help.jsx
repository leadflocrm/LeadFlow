import React from 'react';
import { LifeBuoy, Book, MessageCircle, ExternalLink } from 'lucide-react';
import './Help.css';

const Help = () => {
  return (
    <div className="help-container">
      {/* Header */}
      <div className="help-section-header">
        <div className="help-title-group">
          <div className="help-icon-box">
            <LifeBuoy size={24} />
          </div>
          <div>
            <h2 className="help-title">Help & Support</h2>
            <p className="help-subtitle">Find answers, read documentation, or contact support.</p>
          </div>
        </div>
      </div>

      {/* Cards Grid */}
      <div className="help-grid">
        <div className="help-card">
          <div className="help-card-icon">
            <Book size={24} />
          </div>
          <h3 className="help-card-title">Documentation</h3>
          <p className="help-card-desc">Read our detailed guides on how to use the CRM and set up integrations.</p>
          <button className="help-card-btn">
            Browse Docs
            <ExternalLink size={14} />
          </button>
        </div>

        <div className="help-card">
          <div className="help-card-icon">
            <MessageCircle size={24} />
          </div>
          <h3 className="help-card-title">Contact Support</h3>
          <p className="help-card-desc">Need help? Open a ticket or chat with our support team.</p>
          <button className="help-card-btn primary">
            Open Ticket
          </button>
        </div>
      </div>

      {/* FAQ Section or similar */}
      <div className="help-faq-section">
        <h3 className="help-faq-title">Frequently Asked Questions</h3>
        <div className="help-faq-item">
          <h4 className="help-faq-question">How do I connect WhatsApp?</h4>
          <p className="help-faq-answer">Go to Settings &gt; WhatsApp and enter your API key and Account IDs. Follow the step-by-step guide there.</p>
        </div>
        <div className="help-faq-item">
          <h4 className="help-faq-question">Can I export my leads?</h4>
          <p className="help-faq-answer">Yes, go to Settings &gt; Data Export to download your leads in CSV format.</p>
        </div>
        <div className="help-faq-item">
          <h4 className="help-faq-question">How do I manage my subscription?</h4>
          <p className="help-faq-answer">Click on the Credit Card icon in the main sidebar to view your current plan, upgrade, or manage billing.</p>
        </div>
        <div className="help-faq-item">
          <h4 className="help-faq-question">How do I add team members?</h4>
          <p className="help-faq-answer">Go to Settings &gt; Team to view your current team and invite new members.</p>
        </div>
        <div className="help-faq-item">
          <h4 className="help-faq-question">Is my data secure?</h4>
          <p className="help-faq-answer">Yes, we use industry-standard encryption. You can manage your password and 2FA in Settings &gt; Security.</p>
        </div>
      </div>
    </div>
  );
};

export default Help;
