import React from 'react';
import ReactDOM from 'react-dom/client';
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
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24, fontFamily: 'Geist, system-ui, sans-serif', background: '#0b0d10', color: '#e5e7eb' }}>
      <div style={{ maxWidth: 420, textAlign: 'center' }}>
        <p style={{ fontSize: 18, fontWeight: 600, margin: '0 0 8px' }}>Something went wrong</p>
        <p style={{ fontSize: 14, color: '#9ca3af', margin: '0 0 20px' }}>Reload the page to carry on. Your work is saved.</p>
        <button onClick={() => window.location.reload()} style={{ height: 40, padding: '0 20px', borderRadius: 999, border: 0, background: '#0d9488', color: 'white', fontWeight: 500, cursor: 'pointer' }}>Reload</button>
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