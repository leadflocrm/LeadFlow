import React, { useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { supabase } from '../../supabaseClient';
import { verifyLoginCode } from '../../utils/mfa';
import './Login.css';

const Login = () => {
  const { login, logout, mfaRequired, refreshMfa } = useAuth();
  const location = useLocation();
  // Second step: authenticator code (account has 2FA, password already accepted).
  const [mfaStep, setMfaStep] = useState(() => !!(mfaRequired || location.state?.mfa));
  const [code, setCode] = useState('');
  const navigate = useNavigate();
  const [form, setForm] = useState({ email: '', password: '' });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [showPass, setShowPass] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);

  // Forgot password state
  const [showForgot, setShowForgot] = useState(false);
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotStatus, setForgotStatus] = useState(''); // '' | 'sending' | 'sent' | 'error'
  const [forgotMsg, setForgotMsg] = useState('');

  const handleForgotPassword = async (e) => {
    e.preventDefault();
    if (!forgotEmail.trim()) return;
    setForgotStatus('sending');
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(forgotEmail.trim(), {
        redirectTo: `${window.location.origin}/reset-password`,
      });
      if (error) throw error;
      setForgotStatus('sent');
      setForgotMsg('Check your inbox — a password reset link has been sent.');
    } catch (err) {
      setForgotStatus('error');
      setForgotMsg(err.message || 'Failed to send reset email.');
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await login(form.email, form.password, rememberMe);
      if (await refreshMfa()) { setMfaStep(true); return; }
      navigate('/app');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };


  const handleCode = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await verifyLoginCode(code);
      await refreshMfa();
      navigate('/app');
    } catch (err) {
      setError(err.message);
      setCode('');
    } finally {
      setLoading(false);
    }
  };

  const handleSocialLogin = async (provider) => {
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: provider,
      });
      if (error) throw error;
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div className="login-page">
      {/* Ambient background blobs */}
      <div className="login-blob blob-1" />
      <div className="login-blob blob-2" />

      <div className="login-card">
        {/* Logo */}
        <div className="login-logo">
          <div className="login-logo-mark">LF</div>
          <span className="login-logo-text">LeadFlow</span>
        </div>

        {mfaStep || mfaRequired ? (
          <>
            <div className="login-heading">
              <h1>Enter your code</h1>
              <p>Open your authenticator app and type the 6-digit code for LeadFlow.</p>
            </div>
            <form className="login-form" onSubmit={handleCode}>
              <div className="login-field">
                <label htmlFor="mfa-code">Authentication code</label>
                <input id="mfa-code" className="login-input" value={code} autoFocus required
                  inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} placeholder="123456"
                  onChange={e => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  style={{ letterSpacing: '0.4em', fontSize: '1.25rem', textAlign: 'center' }} />
              </div>
              {error && <div className="login-error" role="alert">{error}</div>}
              <button type="submit" className="login-btn" disabled={loading || code.length !== 6}>
                {loading ? <span className="login-spinner" /> : 'Verify'}
              </button>
              <button type="button" className="login-link-btn" onClick={async () => { await logout(); setMfaStep(false); setCode(''); setError(''); }}
                style={{ marginTop: 12, background: 'none', border: 0, color: 'inherit', opacity: .75, cursor: 'pointer', width: '100%' }}>
                Use a different account
              </button>
            </form>
          </>
        ) : (<>
        <div className="login-heading">
          <h1>Welcome back</h1>
          <p>Sign in to your LeadFlow account</p>
        </div>

        <form className="login-form" onSubmit={handleSubmit}>
          <div className="login-field">
            <label>Email address</label>
            <input
              id="login-email"
              type="email"
              className="login-input"
              placeholder="you@company.com"
              value={form.email}
              onChange={e => setForm({ ...form, email: e.target.value })}
              required
              autoFocus
            />
          </div>

          <div className="login-field">
            <label>Password</label>
            <div className="login-pass-wrap">
              <input
                id="login-password"
                type={showPass ? 'text' : 'password'}
                className="login-input"
                placeholder="••••••••"
                value={form.password}
                onChange={e => setForm({ ...form, password: e.target.value })}
                required
              />
              <button type="button" className="login-eye" onClick={() => setShowPass(!showPass)}>
                {showPass ? '🙈' : '👁️'}
              </button>
            </div>
          </div>

          <div className="login-options">
            <label className="remember-me">
              <input 
                type="checkbox" 
                checked={rememberMe} 
                onChange={(e) => setRememberMe(e.target.checked)} 
              />
              <span>Remember me</span>
            </label>
            <span className="forgot-pass" onClick={() => { setShowForgot(true); setForgotStatus(''); setForgotMsg(''); }}>Forgot password?</span>
          </div>

          {error && (
            <div className="login-error">
              <span>⚠️</span> {error}
            </div>
          )}

          <button type="submit" className="login-btn" disabled={loading}>
            {loading ? (
              <span className="login-spinner" />
            ) : (
              'Sign In'
            )}
          </button>
        </form>

        <div className="login-divider">
          <span>or continue with</span>
        </div>

        <div className="login-social">
          <button className="social-btn google" onClick={() => handleSocialLogin('google')}>
            <span className="social-icon">G</span> Google
          </button>
          <button className="social-btn facebook" onClick={() => handleSocialLogin('facebook')}>
            <span className="social-icon">f</span> Facebook
          </button>
        </div>
        </>)}

        <div className="login-footer">
          Don't have an account? <span className="signup-link" onClick={() => navigate('/signup')}>Create one for free</span>
        </div>
      </div>

      {/* ── Forgot Password Modal ─────────────────────────────── */}
      {showForgot && (
        <div style={modalStyles.overlay} onClick={() => setShowForgot(false)}>
          <div style={modalStyles.card} onClick={e => e.stopPropagation()}>
            <div style={modalStyles.header}>
              <h2 style={modalStyles.title}>Reset your password</h2>
              <button style={modalStyles.close} onClick={() => setShowForgot(false)}>✕</button>
            </div>

            {forgotStatus === 'sent' ? (
              <div style={{ textAlign: 'center', padding: '1rem 0' }}>
                <div style={{ fontSize: '2.5rem', marginBottom: '1rem' }}>📧</div>
                <p style={{ color: '#4ade80', fontWeight: 600, marginBottom: '0.5rem' }}>Email sent!</p>
                <p style={{ color: '#94a3b8', fontSize: '14px' }}>{forgotMsg}</p>
                <button className="login-btn" style={{ marginTop: '1.5rem' }} onClick={() => setShowForgot(false)}>
                  Back to Sign In
                </button>
              </div>
            ) : (
              <form onSubmit={handleForgotPassword}>
                <p style={{ color: '#94a3b8', fontSize: '14px', marginBottom: '1rem' }}>
                  Enter your account email and we'll send you a link to reset your password.
                </p>
                <div className="login-field">
                  <label>Email address</label>
                  <input
                    type="email"
                    className="login-input"
                    placeholder="you@company.com"
                    value={forgotEmail}
                    onChange={e => setForgotEmail(e.target.value)}
                    required
                    autoFocus
                  />
                </div>
                {forgotMsg && forgotStatus === 'error' && (
                  <div className="login-error" style={{ marginBottom: '0.75rem' }}>
                    <span>⚠️</span> {forgotMsg}
                  </div>
                )}
                <button type="submit" className="login-btn" disabled={forgotStatus === 'sending'}>
                  {forgotStatus === 'sending' ? <span className="login-spinner" /> : 'Send Reset Link'}
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

const modalStyles = {
  overlay: {
    position: 'fixed', inset: 0,
    background: 'rgba(0,0,0,0.7)',
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    zIndex: 1000, backdropFilter: 'blur(4px)',
  },
  card: {
    background: '#13141f',
    border: '1px solid rgba(255,255,255,0.08)',
    borderRadius: '16px',
    padding: '2rem',
    width: '100%',
    maxWidth: '420px',
    margin: '1rem',
  },
  header: {
    display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem',
  },
  title: {
    fontSize: '1.2rem', fontWeight: 700, color: '#f1f5f9',
  },
  close: {
    background: 'none', border: 'none', color: '#64748b',
    fontSize: '1rem', cursor: 'pointer', padding: '4px',
  },
};

export default Login;
