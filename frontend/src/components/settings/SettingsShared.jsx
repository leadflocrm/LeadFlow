import { Save } from 'lucide-react';

/* Re-exported for section files that want raw Tailwind inputs (backward compat) */
export const INPUT_CLS = 'st-input';
export const SELECT_CLS = 'st-select';

export const Field = ({ label, hint, children, action }) => (
  <div className="st-field">
    {label && <label className="st-field-label">{label}</label>}
    <div className="st-field-wrap">
      {children}
      {action && (
        <button type="button" onClick={action.onClick} className="st-field-action">
          {action.label}
        </button>
      )}
    </div>
    {hint && <p className="st-field-hint">{hint}</p>}
  </div>
);

export const ToggleSwitch = ({ checked, onChange, disabled }) => (
  <button
    type="button"
    className={`st-toggle ${checked ? 'on' : ''} ${disabled ? 'disabled' : ''}`}
    onClick={() => !disabled && onChange(!checked)}
    disabled={disabled}
    aria-checked={checked}
    role="switch"
  >
    <span className="st-toggle-knob" />
  </button>
);

export const StatusBadge = ({ connected, label }) => (
  <div className={`st-badge ${connected ? 'st-badge--connected' : 'st-badge--disconnected'}`}>
    <span className="st-badge-dot" />
    {label || (connected ? 'Connected' : 'Disconnected')}
  </div>
);

export const SectionHeader = ({ icon: Icon, title, description, badge }) => (
  <div className="st-section-head">
    <div className="st-section-head-left">
      <div className="st-section-icon">
        {Icon && <Icon size={20} />}
      </div>
      <div>
        <p className="st-section-title">{title}</p>
        <p className="st-section-desc">{description}</p>
      </div>
    </div>
    {badge}
  </div>
);

export const SaveRow = ({ onSave, saving, msg, isError }) => (
  <div className="st-save-row">
    <span className={`st-save-msg ${msg ? (isError ? 'error' : 'ok') : ''}`}>{msg}</span>
    <button type="button" onClick={onSave} disabled={saving} className="st-save-btn">
      {saving ? <span className="st-spinner" /> : <Save size={13} />}
      {saving ? 'Saving…' : 'Save Changes'}
    </button>
  </div>
);
