import React from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Compass, LayoutGrid } from 'lucide-react';
import './ui/StatusPage.css';

const NotFound = () => {
  const navigate = useNavigate();
  return (
    <div className="sp-page">
      <div className="sp-card">
        <div className="sp-icon"><Compass size={26} /></div>
        <p className="sp-code">Error 404</p>
        <h1 className="sp-title">Page not found</h1>
        <p className="sp-text">The page you're looking for doesn't exist, or you don't have permission to view it.</p>
        <div className="sp-actions">
          <button className="sp-btn" onClick={() => navigate(-1)}><ArrowLeft size={16} /> Go back</button>
          <button className="sp-btn primary" onClick={() => navigate('/app')}><LayoutGrid size={16} /> Go to dashboard</button>
        </div>
      </div>
    </div>
  );
};

export default NotFound;
