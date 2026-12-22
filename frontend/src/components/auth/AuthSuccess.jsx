import { useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import api from '../../utils/api';
import '../ui/StatusPage.css';

const AuthSuccess = () => {
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const token = params.get('token');

    if (token) {
      // 1. Store token
      localStorage.setItem('mk_token', token);
      
      // 2. We don't have user object yet, but the app will fetch it
      // or we can decode the JWT if needed. 
      // For now, let's just save the token and redirect.
      // The AuthContext or App will pick it up.
      
      // OPTIONAL: Since we need the user object in localStorage for AuthContext 
      // as currently implemented in AuthContext.jsx lines 12-21, 
      // we might want to fetch 'me' first.
      
      const fetchUserData = async () => {
        try {
          const res = await api.get('/api/auth/me', {
            headers: { 'Authorization': `Bearer ${token}` }
          });
          const user = res.data;
          localStorage.setItem('mk_user', JSON.stringify(user));
          // Trigger a refresh or redirect
          window.location.href = '/app';
        } catch (err) {
          console.error('Auth success error:', err);
          navigate('/login');
        }
      };

      fetchUserData();
    } else {
      navigate('/login');
    }
  }, [location, navigate]);

  return (
    <div className="sp-page">
      <div className="sp-card">
        <div className="sp-spinner" aria-hidden="true" />
        <h1 className="sp-title">Signing you in</h1>
        <p className="sp-text">One moment…</p>
      </div>
    </div>
  );
};

export default AuthSuccess;
