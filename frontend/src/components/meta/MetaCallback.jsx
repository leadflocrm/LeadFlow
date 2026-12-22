import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CheckCircle2, XCircle } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import '../ui/StatusPage.css';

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
    <div className="sp-page">
      <div className="sp-card">
        {status === 'connecting' && (
          <>
            <div className="sp-spinner" aria-hidden="true" />
            <h1 className="sp-title">Connecting your Meta account</h1>
            <p className="sp-text">Please wait while we finish the connection.</p>
          </>
        )}
        {status === 'success' && (
          <>
            <div className="sp-icon success"><CheckCircle2 size={26} /></div>
            <h1 className="sp-title">Meta account connected</h1>
            <p className="sp-text">Taking you back to Settings…</p>
          </>
        )}
        {status === 'error' && (
          <>
            <div className="sp-icon danger"><XCircle size={26} /></div>
            <h1 className="sp-title">Connection failed</h1>
            <p className="sp-text">{error}</p>
            <div className="sp-actions">
              <button className="sp-btn primary" onClick={() => navigate('/app/settings/meta-ads')}>Back to Settings</button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};

export default MetaCallback;
