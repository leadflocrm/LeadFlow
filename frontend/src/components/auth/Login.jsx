import React, { useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { supabase } from '../../supabaseClient';
import { verifyLoginCode } from '../../utils/mfa';
import { Eye, EyeOff, AlertCircle, MailCheck, X } from 'lucide-react';
import { GoogleIcon, FacebookIcon } from '../ui/BrandIcons';
import './Login.css';

const readEmail = () => {
  try { return localStorage.getItem('leadflow.loginEmail') || ''; } catch { return ''; }
};

const Login = () => {
  const { login, logout, mfaRequired, refreshMfa } = useAuth();
  const location = useLocation();
  // Second step: authenticator code (account has 2FA, password already accepted).
  const [mfaStep, setMfaStep] = useState(() => !!(mfaRequired || location.state?.mfa));
  const [code, setCode] = useState('');
  const navigate = useNavigate();
  const [form, setForm] = useState(() => ({ email: readEmail(), password: '' }));
  const [error, setError] = useState(location.state?.authError || '');
  const [loading, setLoading] = useState(false);
  const [showPass, setShowPass] = useState(false);
  const [rememberMe, setRememberMe] = useState(() => !!readEmail());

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
      await login(form.email.trim(), form.password);
      try {
        if (rememberMe) localStorage.setItem('leadflow.loginEmail', form.email.trim());
        else localStorage.removeItem('leadflow.loginEmail');
      } catch { /* Email hints are optional on shared or restricted devices. */ }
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
        provider, options: { redirectTo: window.location.origin + '/auth/success' },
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
              {error && <div className="login-error" role="alert"><AlertCircle size={16} /> <span>{error}</span></div>}
              <button type="submit" className="login-btn" disabled={loading || code.length !== 6}>
                {loading ? <span className="login-spinner" /> : 'Verify'}
              </button>
              <button type="button" className="login-link-btn" onClick={async () => { await logout(); setMfaStep(false); setCode(''); setError(''); }}>
                Use a different account
              </button>
            </form>
          </>
        ) : (<>
        <div className="login-heading">
          <h1>Welcome back</h1>
          <p>Sign in to your LeadFlow account</p>
        </div>

        {location.state?.message && <p className="login-success" role="status">{location.state.message}</p>}
        <form className="login-form" onSubmit={handleSubmit}>
          <div className="login-field">
            <label htmlFor="login-email">Email address</label>
            <input
              id="login-email" autoComplete="username"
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
            <label htmlFor="login-password">Password</label>
            <div className="login-pass-wrap">
              <input
                id="login-password" autoComplete="current-password"
                type={showPass ? 'text' : 'password'}
                className="login-input"
                placeholder="••••••••"
                value={form.password}
                onChange={e => setForm({ ...form, password: e.target.value })}
                required
              />
              <button type="button" className="login-eye" onClick={() => setShowPass(!showPass)}
                aria-label={showPass ? 'Hide password' : 'Show password'} title={showPass ? 'Hide password' : 'Show password'}>
                {showPass ? <EyeOff size={18} /> : <Eye size={18} />}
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
              <span>Remember email</span>
            </label>
            <button type="button" className="forgot-pass" onClick={() => { setShowForgot(true); setForgotStatus(''); setForgotMsg(''); }}>Forgot password?</button>
          </div>

          {error && (
            <div className="login-error" role="alert">
              <AlertCircle size={16} /> <span>{error}</span>
            </div>
          )}

          <button type="submit" className="login-btn" disabled={loading}>
            {loading ? (
              <span className="login-spinner" />
            ) : (
              'Sign in'
            )}
          </button>
        </form>

        <div className="login-divider">
          <span>or continue with</span>
        </div>

        <div className="login-social">
          <button className="social-btn google" onClick={() => handleSocialLogin('google')}>
            <GoogleIcon className="social-icon" /> Google
          </button>
          <button className="social-btn facebook" onClick={() => handleSocialLogin('facebook')}>
            <FacebookIcon className="social-icon" /> Facebook
          </button>
        </div>
        </>)}

        <div className="login-footer">
          Have a license key? <button type="button" className="signup-link" onClick={() => navigate('/signup')}>Create your account</button>
        </div>
      </div>

      {/* Forgot-password dialog */}
      {showForgot && (
        <div className="login-modal-overlay" onClick={() => setShowForgot(false)}>
          <div className="login-modal" role="dialog" aria-modal="true" aria-labelledby="forgot-title" onClick={e => e.stopPropagation()}>
            <div className="login-modal-head">
              <h2 id="forgot-title">Reset your password</h2>
              <button className="login-modal-close" onClick={() => setShowForgot(false)} aria-label="Close"><X size={18} /></button>
            </div>

            {forgotStatus === 'sent' ? (
              <div className="login-modal-sent">
                <div className="login-modal-icon"><MailCheck size={24} /></div>
                <strong>Check your inbox</strong>
                <p className="login-modal-text" style={{ margin: 0 }}>{forgotMsg}</p>
                <button className="login-btn" onClick={() => setShowForgot(false)}>Back to sign in</button>
              </div>
            ) : (
              <form onSubmit={handleForgotPassword} className="login-form" style={{ gap: 14 }}>
                <p className="login-modal-text" style={{ margin: 0 }}>
                  Enter your account email and we'll send you a link to reset your password.
                </p>
                <div className="login-field">
                  <label htmlFor="forgot-email">Email address</label>
                  <input
                    id="forgot-email"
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
                  <div className="login-error" role="alert"><AlertCircle size={16} /> <span>{forgotMsg}</span></div>
                )}
                <button type="submit" className="login-btn" disabled={forgotStatus === 'sending'}>
                  {forgotStatus === 'sending' ? <span className="login-spinner" /> : 'Send reset link'}
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default Login;
