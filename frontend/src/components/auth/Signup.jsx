import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { supabase } from '../../supabaseClient';
import { AlertCircle, ArrowLeft } from 'lucide-react';
import { GoogleIcon, FacebookIcon } from '../ui/BrandIcons';
import './Login.css';

const Signup = () => {
  const navigate = useNavigate();
  const [step, setStep] = useState(1);
  const [form, setForm] = useState({ 
    adminName: '', email: '', password: '', 
    licenseKey: '', companyName: '', website: '', phone: '',
    businessType: '', teamSize: '' 
  });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleNext = (e) => {
    e.preventDefault();
    if (step === 1) {
      if (!form.adminName || !form.email || !form.password) return setError('Please fill all fields');
    }
    if (step === 2) {
      if (!form.licenseKey.trim()) return setError('Your license key is required');
      if (!form.companyName) return setError('Company name is required');
    }
    setError('');
    setStep(step + 1);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await fetch(`${import.meta.env.VITE_API_URL || 'http://localhost:5050'}/api/auth/signup`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form)
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Signup failed');
      
      // Auto-login or redirect to login
      navigate('/login', { state: { message: 'Account created! Please log in.' } });
    } catch (err) {
      setError(err.message);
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
      <div className="login-blob blob-1" />
      <div className="login-blob blob-2" />

      <div className="login-card">
        <div className="login-logo">
          <div className="login-logo-mark">LF</div>
          <span className="login-logo-text">LeadFlow</span>
        </div>

        <div className="login-heading">
          <h1>{step === 1 ? 'Create your account' : step === 2 ? 'Business details' : 'Final details'}</h1>
          <p>{step === 1 ? 'Start by setting up your admin profile' : step === 2 ? 'Tell us about your company' : 'Customize your CRM experience'}</p>
        </div>

        <div className="login-steps" aria-label={`Step ${step} of 3`}>{[1, 2, 3].map(n => <span key={n} className={n <= step ? 'done' : ''} />)}</div>

        {error && <div className="login-error" role="alert"><AlertCircle size={16} /> <span>{error}</span></div>}

        <form className="login-form" onSubmit={step < 3 ? handleNext : handleSubmit}>
          {step === 1 && (
            <>
              <div className="login-field">
                <label>Your Name</label>
                <input
                  type="text"
                  className="login-input"
                  placeholder="John Doe"
                  value={form.adminName}
                  onChange={e => setForm({ ...form, adminName: e.target.value })}
                  required
                  autoFocus
                />
              </div>
              <div className="login-field">
                <label>Email Address</label>
                <input
                  type="email"
                  className="login-input"
                  placeholder="john@company.com"
                  value={form.email}
                  onChange={e => setForm({ ...form, email: e.target.value })}
                  required
                />
              </div>
              <div className="login-field">
                <label>Password</label>
                <input
                  type="password"
                  className="login-input"
                  placeholder="••••••••"
                  value={form.password}
                  onChange={e => setForm({ ...form, password: e.target.value })}
                  required
                />
              </div>
            </>
          )}
          
          {step === 2 && (
            <>
              <div className="login-field">
                <label>License Key</label>
                <input
                  type="text"
                  className="login-input"
                  placeholder="LF-XXXX-XXXX-XXXX-XXXX"
                  value={form.licenseKey}
                  onChange={e => setForm({ ...form, licenseKey: e.target.value.toUpperCase() })}
                  required
                  autoFocus
                  autoComplete="off"
                />
              </div>
              <div className="login-field">
                <label>Company Name</label>
                <input
                  type="text"
                  className="login-input"
                  placeholder="Acme Inc."
                  value={form.companyName}
                  onChange={e => setForm({ ...form, companyName: e.target.value })}
                  required
                  autoFocus
                />
              </div>
              <div className="login-field">
                <label>Website</label>
                <input
                  type="url"
                  className="login-input"
                  placeholder="https://acme.com"
                  value={form.website}
                  onChange={e => setForm({ ...form, website: e.target.value })}
                />
              </div>
              <div className="login-field">
                <label>Phone Number</label>
                <input
                  type="tel"
                  className="login-input"
                  placeholder="+1 (555) 000-0000"
                  value={form.phone}
                  onChange={e => setForm({ ...form, phone: e.target.value })}
                />
              </div>
            </>
          )}

          {step === 3 && (
            <>
              <div className="login-field">
                <label>Business Type</label>
                <select 
                  className="login-input" 
                  value={form.businessType} 
                  onChange={e => setForm({ ...form, businessType: e.target.value })}
                  required
                  autoFocus
                >
                  <option value="" disabled>Select your industry</option>
                  <option value="Real Estate">Real Estate</option>
                  <option value="Agency / Marketing">Agency / Marketing</option>
                  <option value="B2B SaaS">B2B SaaS</option>
                  <option value="E-commerce">E-commerce</option>
                  <option value="Consulting">Consulting</option>
                  <option value="Other">Other</option>
                </select>
              </div>
              <div className="login-field">
                <label>Team Size</label>
                <select 
                  className="login-input" 
                  value={form.teamSize} 
                  onChange={e => setForm({ ...form, teamSize: e.target.value })}
                  required
                >
                  <option value="" disabled>Select team size</option>
                  <option value="Just me">Just me</option>
                  <option value="2-5 employees">2-5 employees</option>
                  <option value="6-20 employees">6-20 employees</option>
                  <option value="21-50 employees">21-50 employees</option>
                  <option value="50+ employees">50+ employees</option>
                </select>
              </div>
            </>
          )}

          <button type="submit" className="login-btn" disabled={loading}>
            {loading ? <span className="login-spinner" /> : (step < 3 ? 'Continue' : 'Create account')}
          </button>

          {step === 3 && (
            <p style={{ fontSize: 12.5, lineHeight: 1.6, color: 'var(--app-muted)', textAlign: 'center', margin: '4px 0 0' }}>
              By creating an account you agree to the{' '}
              <Link to="/terms" target="_blank" className="signup-link">Terms of Service</Link> and{' '}
              <Link to="/privacy-policy" target="_blank" className="signup-link">Privacy Policy</Link>.
            </p>
          )}
          
          {step > 1 && (
            <button type="button" className="login-secondary-btn" onClick={() => setStep(step - 1)}>
              <ArrowLeft size={16} /> Back
            </button>
          )}
        </form>

        {step === 1 && (
          <>
            <div className="login-divider"><span>or sign up with</span></div>
            <div className="login-social">
              <button className="social-btn google" onClick={() => handleSocialLogin('google')}>
                <GoogleIcon className="social-icon" /> Google
              </button>
              <button className="social-btn facebook" onClick={() => handleSocialLogin('facebook')}>
                <FacebookIcon className="social-icon" /> Facebook
              </button>
            </div>
          </>
        )}

        <div className="login-footer">
          Already have an account? <button type="button" className="signup-link" onClick={() => navigate('/login')}>Sign in</button>
        </div>
      </div>
    </div>
  );
};

export default Signup;
