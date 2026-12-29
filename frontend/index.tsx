import React from 'react';
import ReactDOM from 'react-dom/client';
import './styles/index.css';
import App from './App';
import { initMonitoring, reportError } from './services/monitoring';

initMonitoring();

/** Catches a crash anywhere in the app, reports it (when Sentry is on) and offers a reload. */
class ErrorBoundary extends React.Component<{ fallback: React.ReactNode; children: React.ReactNode }, { failed: boolean }> {
  declare props: { fallback: React.ReactNode; children: React.ReactNode };
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error: unknown) { reportError(error); }
  render() { return this.state.failed ? this.props.fallback : this.props.children; }
}

/** Shown if something breaks badly; the error has already been reported when Sentry is on. */
function CrashScreen() {
  return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24, fontFamily: '"Gabarito Variable", system-ui, sans-serif', background: '#191919', color: '#f2f2f2' }}>
      <div style={{ maxWidth: 420, textAlign: 'center' }}>
        <p style={{ fontSize: 18, fontWeight: 600, margin: '0 0 8px' }}>Something went wrong</p>
        <p style={{ fontSize: 14, color: '#b1b1b1', margin: '0 0 20px' }}>Reload the page to carry on. Your work is saved.</p>
        <button onClick={() => window.location.reload()} style={{ height: 40, padding: '0 20px', borderRadius: 999, border: 0, background: '#fe946a', color: '#191919', fontWeight: 500, cursor: 'pointer' }}>Reload</button>
      </div>
    </div>
  );
}

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error("Could not find root element to mount to");
}

const root = ReactDOM.createRoot(rootElement);
root.render(
  <React.StrictMode>
    <ErrorBoundary fallback={<CrashScreen />}>
      <App />
    </ErrorBoundary>
  </React.StrictMode>
);