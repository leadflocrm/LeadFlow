import React from 'react';

// Shape-of-the-page placeholder shown while data loads (instead of "Loading…").
// variant: 'page' (title + tiles + cards) | 'form' (settings page) | 'list' (rows)
const PageSkeleton = ({ variant = 'page', rows = 4, label = 'Loading' }) => (
  <div className="eg-page" role="status" aria-live="polite" aria-label={label} style={{ animation: 'lf-fade-in 300ms 120ms both' }}>
    {variant !== 'list' && (<>
      <span className="skel skel-title" style={{ width: '32%' }} />
      <span className="skel skel-line" style={{ width: '52%', marginBottom: 24 }} />
    </>)}
    {variant === 'page' && (
      <div className="eg-stats">{Array.from({ length: 4 }, (_, i) => <span key={i} className="skel skel-card" />)}</div>
    )}
    {variant === 'form' ? (
      <div className="eg-card">
        {Array.from({ length: rows }, (_, i) => (
          <div key={i} style={{ marginBottom: 18 }}>
            <span className="skel skel-line" style={{ width: 120 }} />
            <span className="skel" style={{ height: 38 }} />
          </div>
        ))}
      </div>
    ) : (
      <div className="eg-card">
        {Array.from({ length: rows }, (_, i) => (
          <div key={i} style={{ display: 'flex', gap: 12, alignItems: 'center', padding: '10px 0' }}>
            <span className="skel" style={{ width: 36, height: 36, borderRadius: '50%' }} />
            <div style={{ flex: 1 }}>
              <span className="skel skel-line" style={{ width: `${60 - (i % 3) * 12}%` }} />
              <span className="skel skel-line" style={{ width: `${35 + (i % 2) * 10}%` }} />
            </div>
          </div>
        ))}
      </div>
    )}
    <span className="sr-only">{label}…</span>
  </div>
);

export default PageSkeleton;
