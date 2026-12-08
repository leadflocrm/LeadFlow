import React from 'react';

const shimmer = {
  background: 'linear-gradient(90deg, rgba(255,255,255,0.04) 25%, rgba(255,255,255,0.09) 50%, rgba(255,255,255,0.04) 75%)',
  backgroundSize: '200% 100%',
  animation: 'skeleton-shimmer 1.4s ease-in-out infinite',
  borderRadius: 8,
};

if (typeof document !== 'undefined' && !document.getElementById('skeleton-style')) {
  const style = document.createElement('style');
  style.id = 'skeleton-style';
  style.textContent = `@keyframes skeleton-shimmer { 0%{background-position:200% 0} 100%{background-position:-200% 0} }`;
  document.head.appendChild(style);
}

export const SkeletonBox = ({ width = '100%', height = 20, style = {} }) => (
  <div style={{ width, height, ...shimmer, ...style }} />
);

export const SkeletonCard = () => (
  <div style={{ background: 'var(--app-surface2)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 12, padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: 10 }}>
    <SkeletonBox height={14} width="40%" />
    <SkeletonBox height={28} width="60%" />
    <SkeletonBox height={12} width="30%" />
  </div>
);

export const SkeletonRow = () => (
  <div style={{ display: 'flex', gap: 12, alignItems: 'center', padding: '12px 0', borderBottom: '1px solid rgba(255,255,255,0.04)' }}>
    <SkeletonBox width={32} height={32} style={{ borderRadius: '50%', flexShrink: 0 }} />
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 6 }}>
      <SkeletonBox height={13} width="50%" />
      <SkeletonBox height={11} width="35%" />
    </div>
    <SkeletonBox width={60} height={22} style={{ borderRadius: 20 }} />
  </div>
);

export const SkeletonTable = ({ rows = 5 }) => (
  <div style={{ padding: '0 1rem' }}>
    {Array.from({ length: rows }).map((_, i) => <SkeletonRow key={i} />)}
  </div>
);

export const SkeletonStatGrid = ({ count = 4 }) => (
  <div style={{ display: 'grid', gridTemplateColumns: `repeat(${count}, 1fr)`, gap: '1rem' }}>
    {Array.from({ length: count }).map((_, i) => <SkeletonCard key={i} />)}
  </div>
);

export default SkeletonBox;
