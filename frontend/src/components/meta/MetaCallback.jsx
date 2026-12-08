import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';

const API = import.meta.env.VITE_API_URL || 'http://localhost:5050';

const MetaCallback = () => {
  const { authFetch } = useAuth();
  const navigate = useNavigate();
  // Read the OAuth result once; a missing or denied code is an error from the start.
  const [params] = useState(() => {
    const q = new URLSearchParams(window.location.search);
    return { code: q.get('code'), state: q.get('state'), denied: !!q.get('error') };
  });
  const initialError = params.denied
    ? 'Meta authorization was denied or cancelled.'
    : (!params.code ? 'No authorization code received from Meta.' : '');
  const [status, setStatus] = useState(initialError ? 'error' : 'connecting'); // connecting | success | error
  const [error, setError] = useState(initialError);
  const exchanged = useRef(false); // OAuth codes are single-use: never send one twice

  useEffect(() => {
    if (initialError || exchanged.current) return;
    exchanged.current = true;
    const { code, state } = params;

    authFetch(`${API}/api/meta/exchange-token`, {
      method: 'POST',
      body: JSON.stringify({ code, state }),
    })
      .then(r => r.json())
      .then(d => {
        if (d.success) {
          setStatus('success');
          setTimeout(() => navigate('/app/settings/meta-ads'), 1800);
        } else {
          setStatus('error');
          setError(d.message || 'Token exchange failed.');
        }
      })
      .catch(() => {
        setStatus('error');
        setError('Network error. Could not reach the server.');
      });
  }, []);

  return (
    <div style={styles.container}>
      <div style={styles.card}>
        {status === 'connecting' && (
          <>
            <div style={styles.spinner} />
            <h2 style={styles.title}>Connecting Meta Account…</h2>
            <p style={styles.subtitle}>Please wait while we complete the connection.</p>
          </>
        )}
        {status === 'success' && (
          <>
            <div style={styles.icon}>✅</div>
            <h2 style={styles.title}>Meta Account Connected!</h2>
            <p style={styles.subtitle}>Redirecting you back to Settings…</p>
          </>
        )}
        {status === 'error' && (
          <>
            <div style={styles.icon}>❌</div>
            <h2 style={styles.title}>Connection Failed</h2>
            <p style={{ ...styles.subtitle, color: 'var(--app-red)' }}>{error}</p>
            <button style={styles.btn} onClick={() => navigate('/app/settings/meta-ads')}>
              Back to Settings
            </button>
          </>
        )}
      </div>
    </div>
  );
};

const styles = {
  container: {
    minHeight: '100vh',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    background: '#0f1117',
  },
  card: {
    background: '#1a1d27',
    border: '1px solid #2a2d3a',
    borderRadius: '16px',
    padding: '48px 56px',
    textAlign: 'center',
    maxWidth: '420px',
    width: '100%',
  },
  spinner: {
    width: '48px',
    height: '48px',
    border: '4px solid #2a2d3a',
    borderTop: '4px solid #6366f1',
    borderRadius: '50%',
    animation: 'spin 0.8s linear infinite',
    margin: '0 auto 24px',
  },
  icon: {
    fontSize: '48px',
    marginBottom: '16px',
  },
  title: {
    fontSize: '22px',
    fontWeight: '700',
    color: '#f1f5f9',
    marginBottom: '8px',
  },
  subtitle: {
    fontSize: '14px',
    color: '#94a3b8',
    marginBottom: '24px',
  },
  btn: {
    background: '#6366f1',
    color: '#fff',
    border: 'none',
    borderRadius: '8px',
    padding: '10px 24px',
    fontSize: '14px',
    fontWeight: '600',
    cursor: 'pointer',
  },
};

// Inject spinner keyframes once
if (typeof document !== 'undefined' && !document.getElementById('meta-spinner-style')) {
  const style = document.createElement('style');
  style.id = 'meta-spinner-style';
  style.textContent = '@keyframes spin { to { transform: rotate(360deg); } }';
  document.head.appendChild(style);
}

export default MetaCallback;
