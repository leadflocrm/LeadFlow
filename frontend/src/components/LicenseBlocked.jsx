import React from 'react';
import { useAuth } from '../context/AuthContext';

const LicenseBlocked = () => {
  const { logout } = useAuth();
  let message = 'Your license is not active.';
  try { message = sessionStorage.getItem('license_message') || message; } catch { /* storage unavailable */ }

  return (
    <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', background: 'var(--app-bg)', color: 'var(--app-heading)', padding: 24 }}>
      <div style={{ maxWidth: 440, textAlign: 'center' }}>
        <h1>Access paused</h1>
        <p style={{ margin: '12px 0 24px' }}>{message}</p>
        <p style={{ opacity: 0.7 }}>Contact your account representative to renew or reactivate your license. Your data is safe.</p>
        <button onClick={async () => { await logout(); window.location.href = '/login'; }}
          style={{ marginTop: 20, padding: '10px 18px', borderRadius: 8, border: '1px solid #555', background: 'transparent', color: 'inherit', cursor: 'pointer' }}>
          Sign out
        </button>
      </div>
    </div>
  );
};

export default LicenseBlocked;
