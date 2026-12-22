import React, { useState, useEffect } from 'react';
import { AlertCircle, CheckCircle2 } from 'lucide-react';
import './Login.css';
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
    <div className="login-page">
      <div className="login-blob blob-1" />
      <div className="login-blob blob-2" />
      <div className="login-card">
        <div className="login-logo">
          <div className="login-logo-mark">LF</div>
          <span className="login-logo-text">LeadFlow</span>
        </div>
        <div className="login-heading">
          <h1>Set a new password</h1>
          <p>Choose a strong password for your account.</p>
        </div>

        {status === 'success' ? (
          <div className="login-success" role="status">
            <CheckCircle2 size={16} />
            <span><strong>Password updated.</strong> Taking you to sign in…</span>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="login-form">
            {error && <div className="login-error" role="alert"><AlertCircle size={16} /> <span>{error}</span></div>}
            <div className="login-field">
              <label htmlFor="new-password">New password</label>
              <input
                id="new-password"
                className="login-input"
                type="password"
                autoComplete="new-password"
                value={password}
                onChange={e => setPassword(e.target.value)}
                placeholder="At least 8 characters"
                required
                autoFocus
              />
            </div>
            <div className="login-field">
              <label htmlFor="confirm-password">Confirm password</label>
              <input
                id="confirm-password"
                className="login-input"
                type="password"
                autoComplete="new-password"
                value={confirm}
                onChange={e => setConfirm(e.target.value)}
                placeholder="Repeat your password"
                required
              />
            </div>
            <button type="submit" disabled={status === 'saving'} className="login-btn">
              {status === 'saving' ? <span className="login-spinner" /> : 'Update password'}
            </button>
            <button type="button" onClick={() => navigate('/login')} className="login-link-btn">
              Back to sign in
            </button>
          </form>
        )}
      </div>
    </div>
  );
};

export default ResetPassword;
