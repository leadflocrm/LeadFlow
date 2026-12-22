import React, { useEffect } from 'react';
import { Trash2, HelpCircle } from 'lucide-react';
import './ConfirmDialog.css';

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
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') onCancel?.(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onCancel]);

  if (!open) return null;
  const Icon = danger ? Trash2 : HelpCircle;

  return (
    <div className="cfd-overlay" onClick={onCancel}>
      <div className="cfd-box" role="alertdialog" aria-modal="true" aria-labelledby="cfd-title" onClick={e => e.stopPropagation()}>
        <div className={`cfd-icon${danger ? ' danger' : ''}`}><Icon size={20} /></div>
        <h3 id="cfd-title" className="cfd-title">{title}</h3>
        {message && <p className="cfd-msg">{message}</p>}
        <div className="cfd-actions">
          <button className="cfd-btn" onClick={onCancel}>{cancelLabel}</button>
          <button className={`cfd-btn ${danger ? 'danger' : 'primary'}`} onClick={onConfirm} autoFocus>{confirmLabel}</button>
        </div>
      </div>
    </div>
  );
};

export default ConfirmDialog;
