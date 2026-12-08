import React, { useState } from 'react';
import { Shield, Save, Book } from 'lucide-react';
import './SecuritySettings.css';

const SecuritySettings = () => {
  const [formData, setFormData] = useState({
    currentPassword: '',
    newPassword: '',
    twoFactor: false
  });

  const handleChange = (e) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  return (
    <div className="security-container">
      {/* Header */}
      <div className="security-section-header">
        <div className="security-title-group">
          <div className="security-icon-box">
            <Shield size={24} />
          </div>
          <div>
            <h2 className="security-title">Security</h2>
            <p className="security-subtitle">Manage your password and account security.</p>
          </div>
        </div>
      </div>

      {/* Form Fields */}
      <div className="security-form">
        <div className="security-field">
          <label className="security-label">Current Password</label>
          <input 
            type="password" 
            name="currentPassword"
            className="security-input" 
            placeholder="••••••••••••" 
            value={formData.currentPassword}
            onChange={handleChange}
          />
        </div>

        <div className="security-field">
          <label className="security-label">New Password</label>
          <input 
            type="password" 
            name="newPassword"
            className="security-input" 
            placeholder="••••••••••••" 
            value={formData.newPassword}
            onChange={handleChange}
          />
        </div>

        <div className="security-toggle-card">
          <div>
            <h4 className="security-card-title">Two-Factor Authentication</h4>
            <p className="security-card-subtitle">Add an extra layer of security to your account.</p>
          </div>
          <button 
            className={`security-toggle-switch ${formData.twoFactor ? 'active' : ''}`}
            onClick={() => setFormData({ ...formData, twoFactor: !formData.twoFactor })}
          >
            <span className="security-toggle-thumb" />
          </button>
        </div>
      </div>

      {/* Guide Card */}
      <div className="security-guide-card">
        <div className="security-guide-left">
          <div className="security-guide-icon">
            <Book size={20} />
          </div>
          <div>
            <h4 className="security-guide-title">Security Guide</h4>
            <p className="security-guide-subtitle">Learn how to keep your account safe.</p>
          </div>
        </div>
        <button className="security-guide-btn">
          View Guide
        </button>
      </div>

      {/* Save Button */}
      <div className="security-footer">
        <button className="security-save-btn">
          <Save size={16} />
          Update Security
        </button>
      </div>
    </div>
  );
};

export default SecuritySettings;
