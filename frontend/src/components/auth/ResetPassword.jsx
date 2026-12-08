import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../../supabaseClient';

const ResetPassword = () => {
  const navigate = useNavigate();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [status, setStatus] = useState('idle'); // idle | saving | success | error | invalid
  const [error, setError] = useState('');

  useEffect(() => {
    // Supabase embeds the recovery token in the URL hash after the redirect.
    // The client auto-parses it and establishes a session; if no session after a tick,
    // the link is invalid or expired.
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'PASSWORD_RECOVERY') {
        // session is ready — user can now set a new password
        setStatus('idle');
      }
    });
    return () => subscription.unsubscribe();
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (password.length < 8) { setError('Password must be at least 8 characters.'); return; }
    if (password !== confirm) { setError('Passwords do not match.'); return; }

    setStatus('saving');
    const { error: err } = await supabase.auth.updateUser({ password });
    if (err) {
      setError(err.message);
      setStatus('error');
    } else {
      setStatus('success');
      setTimeout(() => navigate('/login'), 2200);
    }
  };

  return (
    <div style={styles.container}>
      <div style={styles.card}>
        <div style={styles.logo}>LF</div>
        <h2 style={styles.title}>Set New Password</h2>
        <p style={styles.sub}>Choose a strong password for your account.</p>

        {status === 'success' ? (
          <div style={{ textAlign: 'center', padding: '1rem 0' }}>
            <div style={{ fontSize: 48, marginBottom: 12 }}>✅</div>
            <p style={{ color: '#4ade80', fontWeight: 600 }}>Password updated!</p>
            <p style={{ color: '#64748b', fontSize: 14, marginTop: 6 }}>Redirecting to login…</p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            {error && (
              <div style={styles.errorBox}>⚠️ {error}</div>
            )}
            <div>
              <label style={styles.label}>New Password</label>
              <input
                type="password"
                value={password}
                onChange={e => setPassword(e.target.value)}
                placeholder="At least 8 characters"
                required
                style={styles.input}
                autoFocus
              />
            </div>
            <div>
              <label style={styles.label}>Confirm Password</label>
              <input
                type="password"
                value={confirm}
                onChange={e => setConfirm(e.target.value)}
                placeholder="Repeat your password"
                required
                style={styles.input}
              />
            </div>
            <button type="submit" disabled={status === 'saving'} style={styles.btn}>
              {status === 'saving' ? 'Updating…' : 'Update Password'}
            </button>
            <button type="button" onClick={() => navigate('/login')} style={styles.linkBtn}>
              Back to Login
            </button>
          </form>
        )}
      </div>
    </div>
  );
};

const styles = {
  container: {
    minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center',
    background: '#0f1117',
  },
  card: {
    background: '#1a1d27', border: '1px solid rgba(255,255,255,0.07)',
    borderRadius: 16, padding: '2.5rem', width: '100%', maxWidth: 400, margin: '1rem',
  },
  logo: {
    width: 48, height: 48, borderRadius: 12, background: 'linear-gradient(135deg,#6366f1,#8b5cf6)',
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    fontWeight: 700, fontSize: 18, color: '#fff', marginBottom: '1.25rem',
  },
  title: { fontSize: 22, fontWeight: 700, color: '#f1f5f9', marginBottom: 6 },
  sub: { fontSize: 14, color: '#64748b', marginBottom: '1.5rem' },
  label: { display: 'block', fontSize: 13, color: '#94a3b8', marginBottom: 6, fontWeight: 500 },
  input: {
    width: '100%', background: '#0f1117', border: '1px solid rgba(255,255,255,0.1)',
    borderRadius: 8, padding: '10px 12px', color: '#f1f5f9', fontSize: 14,
    outline: 'none', boxSizing: 'border-box',
  },
  btn: {
    background: '#6366f1', color: '#fff', border: 'none', borderRadius: 8,
    padding: '12px', fontSize: 14, fontWeight: 600, cursor: 'pointer', width: '100%',
  },
  linkBtn: {
    background: 'transparent', border: 'none', color: '#64748b', fontSize: 13,
    cursor: 'pointer', textDecoration: 'underline', width: '100%',
  },
  errorBox: {
    background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.3)',
    borderRadius: 8, padding: '10px 14px', color: '#f87171', fontSize: 14,
  },
};

export default ResetPassword;
