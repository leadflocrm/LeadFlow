import React, { useState } from 'react';
import { Palette, Save, Book } from 'lucide-react';
import './BrandingSettings.css';

const BrandingSettings = () => {
  const [formData, setFormData] = useState({
    companyName: '',
    logoUrl: '',
    primaryColor: '#6366f1'
  });

  const handleChange = (e) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  return (
    <div className="branding-container">
      {/* Header */}
      <div className="branding-section-header">
        <div className="branding-title-group">
          <div className="branding-icon-box">
            <Palette size={24} />
          </div>
          <div>
            <h2 className="branding-title">Branding</h2>
            <p className="branding-subtitle">Customize the look and feel of your workspace.</p>
          </div>
        </div>
      </div>

      {/* Form Fields */}
      <div className="branding-form">
        <div className="branding-field">
          <label className="branding-label">Company Name</label>
          <input 
            type="text" 
            name="companyName"
            className="branding-input" 
            placeholder="Your Company" 
            value={formData.companyName}
            onChange={handleChange}
          />
        </div>

        <div className="branding-field">
          <label className="branding-label">Logo URL</label>
          <input 
            type="text" 
            name="logoUrl"
            className="branding-input" 
            placeholder="https://example.com/logo.png" 
            value={formData.logoUrl}
            onChange={handleChange}
          />
        </div>

        <div className="branding-field">
          <label className="branding-label">Primary Color</label>
          <div className="branding-color-picker-group">
            <input 
              type="color" 
              name="primaryColor"
              className="branding-color-picker" 
              value={formData.primaryColor}
              onChange={handleChange}
            />
            <input 
              type="text" 
              name="primaryColor"
              className="branding-input" 
              value={formData.primaryColor}
              onChange={handleChange}
            />
          </div>
        </div>
      </div>

      {/* Guide Card */}
      <div className="branding-guide-card">
        <div className="branding-guide-left">
          <div className="branding-guide-icon">
            <Book size={20} />
          </div>
          <div>
            <h4 className="branding-guide-title">Branding Guide</h4>
            <p className="branding-guide-subtitle">Learn how to customize your workspace effectively.</p>
          </div>
        </div>
        <button className="branding-guide-btn">
          View Guide
        </button>
      </div>

      {/* Save Button */}
      <div className="branding-footer">
        <button className="branding-save-btn">
          <Save size={16} />
          Save Changes
        </button>
      </div>
    </div>
  );
};

export default BrandingSettings;
