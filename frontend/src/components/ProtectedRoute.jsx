import React from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

const ProtectedRoute = ({ children, adminOnly = false }) => {
  const { user, loading, profileError, mfaRequired } = useAuth();

  if (loading) {
    return (
      <div style={{
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        height: '100vh', background: 'var(--app-bg)', color: 'var(--app-muted)', fontSize: '0.9rem'
      }}>
        Loading…
      </div>
    );
  }


  // Password accepted but the authenticator code hasn't been entered yet.
  if (mfaRequired) return <Navigate to="/login" replace state={{ mfa: true }} />;

  if (!user) return <Navigate to="/login" replace state={{ authError: profileError }} />;
  if (adminOnly && user.role !== 'admin') {
    return <Navigate to="/app" replace />;
  }

  return children;
};

export default ProtectedRoute;
