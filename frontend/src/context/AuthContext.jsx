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
    const st = await mfaState().catch(() => ({ required: false }));
    setMfaRequired(st.required);
    return st.required;
  };
  const [token, setToken] = useState(null);
  const [loading, setLoading] = useState(true);

  // Securely manage Session through Supabase SDK
  useEffect(() => {
    // Grab initial silent session token
    supabase.auth.getSession().then(({ data: { session } }) => {
      setToken(session?.access_token || null);
      if (session?.user) {
        refreshMfa().finally(() => fetchUserProfile(session.user.id));
      } else {
        setLoading(false);
      }
    });

    // Listen to dynamically pushed token refreshes & tab auth updates
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      setToken(session?.access_token || null);
      if (session?.user && (event === 'MFA_CHALLENGE_VERIFIED' || event === 'SIGNED_IN')) refreshMfa();
      if (session?.user) {
        // Just signed in: treat the app as loading until the profile arrives, so protected
        // pages don't see "no user" and bounce back to /login. Token refreshes keep the current user.
        if (!userRef.current) setLoading(true);
        fetchUserProfile(session.user.id);
      } else {
        setUser(null);
        setLoading(false);
      }
    });

    return () => subscription.unsubscribe();
  }, []);

  const fetchUserProfile = async (authId) => {
    try {
       // Hydrate custom SaaS profile data natively from the public.users postgres bridge
       // Include the company so the header can show its real name and plan.
       const { data: profile, error } = await supabase.from('users').select('*, accounts(name, plan)').eq('id', authId).single();
       if (error) throw error;
       const { accounts, ...rest } = profile;
       setUser({ ...rest, account_name: accounts?.name || null, plan: accounts?.plan || null });
    } catch(err) {
       console.error("Error fetching user profile:", err);
    } finally {
       setLoading(false);
    }
  };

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
    <AuthContext.Provider value={{ user, token, loading, mfaRequired, refreshMfa, login, logout, authFetch, authFetchForm, isAdmin: user?.role === 'admin' }}>
      {children}
    </AuthContext.Provider>
  );
};

// eslint-disable-next-line react-refresh/only-export-components -- hook lives beside its provider
export const useAuth = () => useContext(AuthContext);
