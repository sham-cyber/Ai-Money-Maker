// STAGING ONLY: confines every fetch/XHR to the staging API prefix.
// Imported first in main.tsx, before the App module is evaluated.
const STAGING_BASE = import.meta.env.BASE_URL.replace(/\/$/, '') || '/aimm-staging';
const STAGING_API = `${STAGING_BASE}/api`;

export class StagingNetworkBlockedError extends Error {
  constructor(url: string) {
    super(`Staging blocked a request outside the staging sandbox: ${url}`);
    this.name = 'StagingNetworkBlockedError';
  }
}

function rewrite(raw: string): string {
  const url = new URL(raw, window.location.href);
  // Only the private Boss entrypoint may contact the existing authentication
  // tenant. It does not grant browser access to AI or any business provider.
  if ((window.location.pathname || "") === `${STAGING_BASE}/boss`
    || (window.location.pathname || "").startsWith(`${STAGING_BASE}/boss/`)) {
    const key = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY;
    try {
      const host = atob((key || "").replace(/^pk_(test|live)_/, "")).replace(/\$$/, "");
      if (host && url.protocol === "https:" && url.hostname === host && !url.port) return url.href;
    } catch { /* malformed auth setup fails closed */ }
  }
  if (url.origin !== window.location.origin) throw new StagingNetworkBlockedError(url.href);
  let path = url.pathname;
  if (path === STAGING_API || path.startsWith(`${STAGING_API}/`)) {
    // already confined
  } else if (path === '/api' || path.startsWith('/api/')) {
    path = `${STAGING_BASE}${path}`;
  } else if (path === STAGING_BASE || path.startsWith(`${STAGING_BASE}/`)) {
    // staging static assets
  } else {
    throw new StagingNetworkBlockedError(url.href);
  }
  return `${path}${url.search}${url.hash}`;
}

export function confineStagingUrl(raw: string): string { return rewrite(raw); }

declare global { interface Window { __aimmStagingNetwork?: boolean } }

if (!window.__aimmStagingNetwork) {
  window.__aimmStagingNetwork = true;
  const originalFetch = window.fetch.bind(window);
  window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    try {
      if (input instanceof Request) {
        const target = rewrite(input.url);
        return originalFetch(new Request(target, input), init);
      }
      const raw = input instanceof URL ? input.href : String(input);
      return originalFetch(rewrite(raw), init);
    } catch (error) {
      return Promise.reject(error);
    }
  };

  const originalOpen = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function open(this: XMLHttpRequest, method: string, url: string | URL, ...rest: unknown[]) {
    const target = rewrite(url instanceof URL ? url.href : String(url));
    return (originalOpen as (...args: unknown[]) => void).call(this, method, target, ...rest);
  } as typeof XMLHttpRequest.prototype.open;

  if (navigator.sendBeacon) {
    const originalBeacon = navigator.sendBeacon.bind(navigator);
    navigator.sendBeacon = (url: string | URL, data?: BodyInit | null) => {
      try { return originalBeacon(rewrite(String(url)), data); } catch { return false; }
    };
  }

  // A native tel:/WhatsApp link does not use fetch. Prevent those copied
  // shortcuts from placing a real call or opening a live messaging client.
  document.addEventListener('click', (event) => {
    const anchor = event.target instanceof Element ? event.target.closest('a[href]') : null;
    const href = anchor?.getAttribute('href') || '';
    if (/^(tel:|sms:|whatsapp:|https?:\/\/(wa\.me|api\.whatsapp\.com|web\.whatsapp\.com))/i.test(href)) {
      event.preventDefault();
      event.stopImmediatePropagation();
      window.alert('Live calls and messaging links are disabled in staging. Test records only.');
    }
  }, true);
}
