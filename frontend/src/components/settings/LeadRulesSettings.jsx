import React, { useState } from 'react';
import { ClipboardList, Save, Book } from 'lucide-react';
import './LeadRulesSettings.css';

const LeadRulesSettings = () => {
  const [formData, setFormData] = useState({
    defaultStatus: 'new',
    autoAssign: true
  });

  const handleChange = (e) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  return (
    <div className="rules-container">
      {/* Header */}
      <div className="rules-section-header">
        <div className="rules-title-group">
          <div className="rules-icon-box">
            <ClipboardList size={24} />
          </div>
          <div>
            <h2 className="rules-title">Lead Rules</h2>
            <p className="rules-subtitle">Configure how leads are handled and assigned.</p>
          </div>
        </div>
      </div>

      {/* Form Fields */}
      <div className="rules-form">
        <div className="rules-field">
          <label className="rules-label">Default Lead Status</label>
          <select 
            name="defaultStatus"
            className="rules-input" 
            value={formData.defaultStatus}
            onChange={handleChange}
          >
            <option value="new">New</option>
            <option value="contacted">Contacted</option>
            <option value="qualified">Qualified</option>
          </select>
        </div>

        <div className="rules-toggle-card">
          <div>
            <h4 className="rules-card-title">Auto-assign Leads</h4>
            <p className="rules-card-subtitle">Automatically assign new leads to team members.</p>
          </div>
          <button 
            className={`rules-toggle-switch ${formData.autoAssign ? 'active' : ''}`}
            onClick={() => setFormData({ ...formData, autoAssign: !formData.autoAssign })}
          >
            <span className="rules-toggle-thumb" />
          </button>
        </div>
      </div>

      {/* Guide Card */}
      <div className="rules-guide-card">
        <div className="rules-guide-left">
          <div className="rules-guide-icon">
            <Book size={20} />
          </div>
          <div>
            <h4 className="rules-guide-title">Lead Rules Guide</h4>
            <p className="rules-guide-subtitle">Learn how to optimize lead distribution.</p>
          </div>
        </div>
        <button className="rules-guide-btn">
          View Guide
        </button>
      </div>

      {/* Save Button */}
      <div className="rules-footer">
        <button className="rules-save-btn">
          <Save size={16} />
          Save Changes
        </button>
      </div>
    </div>
  );
};

export default LeadRulesSettings;
