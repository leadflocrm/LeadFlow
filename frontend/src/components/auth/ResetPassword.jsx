import React, { useState, useEffect } from 'react';
import { AlertCircle, CheckCircle2 } from 'lucide-react';
import './Login.css';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../../supabaseClient';

const ResetPassword = () => {
  const navigate = useNavigate();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [status, setStatus] = useState('checking');
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    const check = async () => {
      try {
        const { data, error } = await supabase.auth.getSession();
        if (active) setStatus(!error && data.session ? 'idle' : 'invalid');
      } catch { if (active) setStatus('invalid'); }
    };
    check();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (status !== 'success') return;
    const timer = setTimeout(() => navigate('/login', { replace: true }), 2200);
    return () => clearTimeout(timer);
  }, [status, navigate]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (password.length < 8) { setError('Password must be at least 8 characters.'); return; }
    if (password !== confirm) { setError('Passwords do not match.'); return; }

    setStatus('saving');
    const { error: err } = await supabase.auth.updateUser({ password }).catch(() => ({ error: new Error('Connection interrupted. Please try again.') }));
    if (err) {
      setError(err.message);
      setStatus('error');
    } else {
      setStatus('success');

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

        {status === 'checking' ? <p role="status">Checking your link…</p> :
          status === 'invalid' ? <div className="login-form">
            <p role="alert">This reset link is missing or expired. Request another link from the sign-in page.</p>
            <button className="login-btn" onClick={() => navigate('/login', { replace: true })}>Back to sign in</button>
          </div> : status === 'success' ? (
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
