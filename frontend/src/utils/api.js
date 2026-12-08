import axios from 'axios';
import { supabase } from '../supabaseClient';

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || 'http://localhost:5050',
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json'
  }
});

// Request Interceptor: Attach Supabase Access Token Dynamically
api.interceptors.request.use(
  async (config) => {
    // Intercept every outgoing request and securely inject the latest Supabase session
    const { data } = await supabase.auth.getSession();
    
    if (data?.session?.access_token) {
      config.headers.Authorization = `Bearer ${data.session.access_token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// Response Interceptor: Basic Error Pass-Through
api.interceptors.response.use(
  (response) => response,
  (error) => {
    // If the backend firmly throws a 401 Unauthorized, automatically redirect to login
    // 402 = license expired / suspended / missing: show the blocked screen once.
    if (error.response?.status === 402 && window.location.pathname !== '/license-blocked') {
      try { sessionStorage.setItem('license_message', error.response.data?.message || ''); } catch { /* ignore */ }
      window.location.href = '/license-blocked';
      return Promise.reject(error);
    }
    if (error.response?.status === 401) {
      const publicPages = ['/login', '/signup'];
      if (!publicPages.includes(window.location.pathname)) {
        window.location.href = '/login';
      }
    }
    return Promise.reject(error);
  }
);

export default api;
