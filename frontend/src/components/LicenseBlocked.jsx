import React from 'react';
import { Lock, LogOut } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import './ui/StatusPage.css';

const LicenseBlocked = () => {
  const { logout } = useAuth();
  let message = 'Your license is not active.';
  try { message = sessionStorage.getItem('license_message') || message; } catch { /* storage unavailable */ }

  return (
    <div className="sp-page">
      <div className="sp-card">
        <div className="sp-icon"><Lock size={24} /></div>
        <h1 className="sp-title">Access paused</h1>
        <p className="sp-text" style={{ marginBottom: 10, color: 'var(--app-heading)' }}>{message}</p>
        <p className="sp-text">Contact your account representative to renew or reactivate your license. Your data is safe.</p>
        <div className="sp-actions">
          <button className="sp-btn" onClick={async () => { await logout(); window.location.href = '/login'; }}>
            <LogOut size={16} /> Sign out
          </button>
        </div>
      </div>
    </div>
  );
};

export default LicenseBlocked;
