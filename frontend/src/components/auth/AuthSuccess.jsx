import { useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import api from '../../utils/api';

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
    <div style={{ 
      display: 'flex', 
      justifyContent: 'center', 
      alignItems: 'center', 
      height: '100vh', 
      backgroundColor: '#0a0a0c', 
      color: '#fff' 
    }}>
      <div style={{ textAlign: 'center' }}>
        <h2 style={{ marginBottom: '1rem' }}>Authenticating...</h2>
        <div className="spinner"></div>
      </div>
      <style>{`
        .spinner {
          width: 40px;
          height: 40px;
          border: 4px solid rgba(255,255,255,0.1);
          border-left-color: #22c55e;
          border-radius: 50%;
          animation: spin 1s linear infinite;
          margin: 0 auto;
        }
        @keyframes spin {
          to { transform: rotate(360deg); }
        }
      `}</style>
    </div>
  );
};

export default AuthSuccess;
