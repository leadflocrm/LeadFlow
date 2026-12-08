import React from 'react';
import { useNavigate } from 'react-router-dom';

const NotFound = () => {
  const navigate = useNavigate();
  return (
    <div style={{
      minHeight: '100vh', display: 'flex', flexDirection: 'column',
      alignItems: 'center', justifyContent: 'center',
      background: 'var(--app-bg)', gap: 16,
    }}>
      <div style={{ fontSize: 80, lineHeight: 1 }}>🔍</div>
      <h1 style={{ fontSize: 64, fontWeight: 800, color: 'var(--app-surface2)', letterSpacing: -2, margin: 0 }}>404</h1>
      <h2 style={{ fontSize: 22, fontWeight: 700, color: 'var(--app-heading)', margin: 0 }}>Page not found</h2>
      <p style={{ color: 'var(--app-dim)', fontSize: 15, textAlign: 'center', maxWidth: 340 }}>
        The page you're looking for doesn't exist or you don't have permission to view it.
      </p>
      <div style={{ display: 'flex', gap: 12, marginTop: 8 }}>
        <button
          onClick={() => navigate(-1)}
          style={{ background: 'transparent', border: '1px solid rgba(255,255,255,0.1)', color: 'var(--app-muted)', borderRadius: 8, padding: '10px 20px', fontSize: 14, cursor: 'pointer' }}
        >
          ← Go Back
        </button>
        <button
          onClick={() => navigate('/app')}
          style={{ background: 'var(--app-accent)', border: 'none', color: '#fff', borderRadius: 8, padding: '10px 20px', fontSize: 14, fontWeight: 600, cursor: 'pointer' }}
        >
          Go to Dashboard
        </button>
      </div>
    </div>
  );
};

export default NotFound;
