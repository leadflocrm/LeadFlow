import React from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import '../ui/StatusPage.css';

export default function AuthSuccess() {
  const { loading, user, mfaRequired } = useAuth();
  if (loading) return <main className="sp-page"><p role="status">Signing you in…</p></main>;
  if (mfaRequired) return <Navigate replace to="/login" state={{ mfa: true }} />;
  if (!user) return <Navigate replace to="/login" state={{ authError: 'Sign-in did not complete. Please try again.' }} />;
  return <Navigate replace to="/app" />;
}
