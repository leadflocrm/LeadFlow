import React from 'react';
import { useNavigate } from 'react-router-dom';

const NotFound = () => {
  const navigate = useNavigate();
  return (
    <div style={{
      minHeight: '100vh', display: 'flex', flexDirection: 'column',
      alignItems: 'center', justifyContent: 'center',
      background: '#0f1117', gap: 16,
    }}>
      <div style={{ fontSize: 80, lineHeight: 1 }}>🔍</div>
      <h1 style={{ fontSize: 64, fontWeight: 800, color: '#1e2130', letterSpacing: -2, margin: 0 }}>404</h1>
      <h2 style={{ fontSize: 22, fontWeight: 700, color: '#f1f5f9', margin: 0 }}>Page not found</h2>
      <p style={{ color: '#64748b', fontSize: 15, textAlign: 'center', maxWidth: 340 }}>
        The page you're looking for doesn't exist or you don't have permission to view it.
      </p>
      <div style={{ display: 'flex', gap: 12, marginTop: 8 }}>
        <button
          onClick={() => navigate(-1)}
          style={{ background: 'transparent', border: '1px solid rgba(255,255,255,0.1)', color: '#94a3b8', borderRadius: 8, padding: '10px 20px', fontSize: 14, cursor: 'pointer' }}
        >
          ← Go Back
        </button>
        <button
          onClick={() => navigate('/app')}
          style={{ background: '#6366f1', border: 'none', color: '#fff', borderRadius: 8, padding: '10px 20px', fontSize: 14, fontWeight: 600, cursor: 'pointer' }}
        >
          Go to Dashboard
        </button>
      </div>
    </div>
  );
};

export default NotFound;
