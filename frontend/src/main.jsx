import { StrictMode, Component } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import './theme.css';
import './premium.css';
import { AlertTriangle, RotateCw } from 'lucide-react';
import './components/ui/StatusPage.css';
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
        <div className="sp-page">
          <div className="sp-card">
            <div className="sp-icon danger"><AlertTriangle size={26} /></div>
            <h1 className="sp-title">Something went wrong</h1>
            <p className="sp-text">{this.state.error?.message || 'An unexpected error occurred.'}</p>
            <div className="sp-actions">
              <button className="sp-btn primary" onClick={() => window.location.reload()}><RotateCw size={16} /> Reload app</button>
            </div>
          </div>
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
