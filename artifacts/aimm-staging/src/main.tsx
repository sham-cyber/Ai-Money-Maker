import './staging/network';
import { createRoot } from 'react-dom/client';

import App from './App';
import PrivateBossApp from './private-boss/PrivateBossApp';
import { ErrorBoundary } from '@/components/error-boundary';

import './index.css';

// STAGING: service worker registration and PWA install are intentionally disabled.
// Unregister any worker scoped to the staging path left over from earlier visits.
if ('serviceWorker' in navigator) {
  void navigator.serviceWorker.getRegistrations().then((regs) => {
    regs.filter((r) => r.scope.includes(import.meta.env.BASE_URL)).forEach((r) => void r.unregister());
  }).catch(() => undefined);
}

createRoot(document.getElementById('root')!, {
  onCaughtError: (error, errorInfo) => {
    console.error(error, errorInfo.componentStack);
  },
}).render(
  <ErrorBoundary>
    {window.location.pathname === `${import.meta.env.BASE_URL}boss`
      || window.location.pathname.startsWith(`${import.meta.env.BASE_URL}boss/`)
      ? <PrivateBossApp /> : <App />}
  </ErrorBoundary>,
);
