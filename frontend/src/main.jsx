import { StrictMode, Component } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import './theme.css';
import './premium.css';
import App from './App.jsx';
import { ToastProvider } from './context/ToastContext.jsx';
import { registerServiceWorker } from './utils/pwa.js';
import { applyTheme } from './utils/theme.js';

applyTheme();

registerServiceWorker();

class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, info) {
    console.error('[ErrorBoundary]', error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div style={{
          minHeight: '100vh', display: 'flex', flexDirection: 'column',
          alignItems: 'center', justifyContent: 'center',
          background: '#0f1117', color: '#f1f5f9', fontFamily: 'sans-serif', padding: '2rem', textAlign: 'center'
        }}>
          <div style={{ fontSize: '3rem', marginBottom: '1rem' }}>⚠️</div>
          <h1 style={{ fontSize: '1.5rem', fontWeight: 700, marginBottom: '0.5rem' }}>Something went wrong</h1>
          <p style={{ color: '#94a3b8', marginBottom: '1.5rem' }}>
            {this.state.error?.message || 'An unexpected error occurred.'}
          </p>
          <button
            onClick={() => window.location.reload()}
            style={{
              background: '#6366f1', color: '#fff', border: 'none',
              borderRadius: '8px', padding: '10px 24px', fontSize: '14px',
              fontWeight: 600, cursor: 'pointer'
            }}
          >
            Reload App
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

const mount = () => createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ErrorBoundary>
      <ToastProvider>
        <App />
      </ToastProvider>
    </ErrorBoundary>
  </StrictMode>,
);

// DEV-only UI preview with sample data (VITE_UI_PREVIEW=1). Dead code in production builds.
if (import.meta.env.DEV && import.meta.env.VITE_UI_PREVIEW === '1') {
  import('./dev/previewApi.js').then((m) => { window.__LF_PREVIEW__ = m; mount(); });
} else {
  mount();
}
