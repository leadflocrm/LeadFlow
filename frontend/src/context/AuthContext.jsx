import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import api from '../utils/api';
import { supabase } from '../supabaseClient';
import { mfaState } from '../utils/mfa';

const AuthContext = createContext(null);

// DEV-only preview (see src/dev/previewApi.js): fake signed-in user + sample data.
const previewModule = () => (import.meta.env.DEV ? window.__LF_PREVIEW__ : null);

const PreviewAuthProvider = ({ children, preview }) => {
  const [user] = useState(() => preview.previewUser());
  const value = {
    user, token: 'preview', loading: false, mfaRequired: false, refreshMfa: async () => false, login: async () => {}, logout: async () => {},
    authFetch: preview.previewFetch, authFetchForm: preview.previewFetch, isAdmin: user.role === 'admin',
  };
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const AuthProvider = ({ children }) => {
  const preview = previewModule();
  if (preview) return <PreviewAuthProvider preview={preview}>{children}</PreviewAuthProvider>;
  if (!supabase) {
    const publicPaths = ['/', '/terms', '/privacy', '/privacy-policy', '/data-deletion'];
    if (publicPaths.includes(window.location.pathname)) {
      return <AuthContext.Provider value={{ user: null, loading: false }}>{children}</AuthContext.Provider>;
    }
    return <main className="sp-page"><div className="sp-card">
      <h1 className="sp-title">Workspace unavailable</h1>
      <p className="sp-text">Sign-in is not configured for this deployment. Contact your workspace administrator.</p>
      <a href="/">Back to LeadFlow</a>
    </div></main>;
  }
  return <RealAuthProvider>{children}</RealAuthProvider>;
};

const RealAuthProvider = ({ children }) => {
  const [user, setUserState] = useState(null);
  // Mirror of `user` for the auth listener, which is registered once and would otherwise see a stale value.
  const userRef = useRef(null);
  const setUser = (u) => { userRef.current = u; setUserState(u); };
  // True when the account uses 2FA and this session has only passed the password step.
  const [mfaRequired, setMfaRequired] = useState(false);
  const refreshMfa = async () => {
    const st = await mfaState();
    setMfaRequired(st.required);
    return st.required;
  };
  const [token, setToken] = useState(null);
  const [loading, setLoading] = useState(true);

  const [profileError, setProfileError] = useState('');
  const revision = useRef(0);

  useEffect(() => {
    let pending;
    // The SDK emits INITIAL_SESSION on startup. Defer other SDK calls until
    // this callback returns, and discard work from older sign-in events.
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      clearTimeout(pending);
      const generation = ++revision.current;
      const id = session?.user?.id;
      setToken(session?.access_token || null);
      setProfileError('');
      if (!id) {
        setUser(null);
        setMfaRequired(false);
        setLoading(false);
        return;
      }
      if (userRef.current?.id !== id) {
        setUser(null);
        setLoading(true);
      }
      pending = setTimeout(async () => {
        try {
          const assurance = await mfaState();
          if (generation !== revision.current) return;
          setMfaRequired(assurance.required);
          if (assurance.required) {
            setUser(null);
            return;
          }
          const { data: profile, error } = await supabase.from('users')
            .select('*, accounts(name, plan)').eq('id', id).single();
          if (generation !== revision.current) return;
          if (error || !profile || !profile.is_active) throw new Error();
          const { accounts, ...rest } = profile;
          setUser({ ...rest, account_name: accounts?.name || null, plan: accounts?.plan || null });
        } catch {
          if (generation === revision.current) {
            setUser(null);
            setProfileError('Could not verify your workspace. Sign in again or contact your manager.');
          }
        } finally {
          if (generation === revision.current) setLoading(false);
        }
      }, 0);
    });
    return () => { revision.current++; clearTimeout(pending); subscription.unsubscribe(); };
  }, []);

  const login = async (email, password) => {
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw new Error(error.message);
    return data;
  };

  const logout = async () => {
    await supabase.auth.signOut();
    setMfaRequired(false);
    setUser(null);
    setToken(null);
  };

  // Attach token to all fetch calls automatically and return Fetch-compatible response
  const authFetch = async (url, opts = {}) => {
    try {
      const res = await api({
        url,
        method: opts.method || 'GET',
        data: opts.body ? (typeof opts.body === 'string' ? JSON.parse(opts.body) : opts.body) : undefined,
        headers: opts.headers,
        // Decide responseType: if URL contains 'export', default to blob
        responseType: opts.responseType || (url.includes('export') ? 'blob' : 'json')
      });

      return {
        ok: true,
        status: res.status,
        data: res.data,
        json: async () => res.data,
        blob: async () => res.data,
        text: async () => (typeof res.data === 'object' ? JSON.stringify(res.data) : res.data),
        headers: {
          get: (n) => res.headers[n.toLowerCase()]
        }
      };
    } catch (err) {
      if (err.response) {
        return {
          ok: false,
          status: err.response.status,
          data: err.response.data,
          json: async () => err.response.data,
          text: async () => JSON.stringify(err.response.data)
        };
      }
      throw err;
    }
  };

  // For multipart form data
  const authFetchForm = async (url, opts = {}) => {
    try {
      const res = await api({
        url,
        method: opts.method || 'POST',
        data: opts.body,
        headers: { ...opts.headers, 'Content-Type': 'multipart/form-data' }
      });
      return {
        ok: true,
        status: res.status,
        data: res.data,
        json: async () => res.data,
        blob: async () => res.data,
        text: async () => JSON.stringify(res.data)
      };
    } catch (err) {
      if (err.response) {
        return {
          ok: false,
          status: err.response.status,
          data: err.response.data,
          json: async () => err.response.data
        };
      }
      throw err;
    }
  };

  return (
    <AuthContext.Provider value={{ user, token, loading, profileError, mfaRequired, refreshMfa, login, logout, authFetch, authFetchForm, isAdmin: user?.role === 'admin' }}>
      {children}
    </AuthContext.Provider>
  );
};

// eslint-disable-next-line react-refresh/only-export-components -- hook lives beside its provider
export const useAuth = () => useContext(AuthContext);
