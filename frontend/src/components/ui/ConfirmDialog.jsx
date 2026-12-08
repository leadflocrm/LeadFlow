import React from 'react';

/**
 * Usage:
 *   <ConfirmDialog
 *     open={showConfirm}
 *     title="Delete Campaign"
 *     message="This action cannot be undone."
 *     confirmLabel="Delete"
 *     danger
 *     onConfirm={() => { handleDelete(); setShowConfirm(false); }}
 *     onCancel={() => setShowConfirm(false)}
 *   />
 */
const ConfirmDialog = ({
  open,
  title = 'Are you sure?',
  message = '',
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  danger = false,
  onConfirm,
  onCancel,
}) => {
  if (!open) return null;

  return (
    <div
      style={{
        position: 'fixed', inset: 0, zIndex: 9000,
        background: 'rgba(0,0,0,0.65)', backdropFilter: 'blur(4px)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
      }}
      onClick={onCancel}
    >
      <div
        style={{
          background: 'var(--app-surface2)', border: '1px solid rgba(255,255,255,0.08)',
          borderRadius: 16, padding: '2rem', width: '100%', maxWidth: 420, margin: '1rem',
          animation: 'confirm-in 0.15s ease-out',
        }}
        onClick={e => e.stopPropagation()}
      >
        <div style={{ fontSize: 32, marginBottom: 12 }}>{danger ? '🗑️' : '❓'}</div>
        <h3 style={{ fontSize: 18, fontWeight: 700, color: 'var(--app-heading)', marginBottom: 8 }}>{title}</h3>
        {message && <p style={{ fontSize: 14, color: 'var(--app-muted)', marginBottom: 24, lineHeight: 1.6 }}>{message}</p>}

        <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
          <button
            onClick={onCancel}
            style={{
              background: 'transparent', border: '1px solid rgba(255,255,255,0.1)',
              color: 'var(--app-muted)', borderRadius: 8, padding: '10px 20px', fontSize: 14, cursor: 'pointer',
            }}
          >
            {cancelLabel}
          </button>
          <button
            onClick={onConfirm}
            style={{
              background: danger ? 'var(--app-red)' : 'var(--app-accent)',
              border: 'none', color: '#fff', borderRadius: 8,
              padding: '10px 24px', fontSize: 14, fontWeight: 600, cursor: 'pointer',
            }}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
      <style>{`@keyframes confirm-in { from{opacity:0;transform:scale(0.96)} to{opacity:1;transform:scale(1)} }`}</style>
    </div>
  );
};

export default ConfirmDialog;
