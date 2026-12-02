const CACHE_NAME = 'ai-money-maker-shell-v1';
const ASSET_DESTINATIONS = new Set(['script', 'style', 'image', 'font']);
const scopeUrl = new URL(self.registration.scope);
const appRoot = scopeUrl.pathname.endsWith('/')
  ? scopeUrl.pathname
  : `${scopeUrl.pathname}/`;
const shellUrl = new URL(appRoot, self.location.origin).toString();
const staticUrls = [
  shellUrl,
  new URL('manifest.webmanifest', shellUrl).toString(),
  new URL('logo.svg', shellUrl).toString(),
  new URL('favicon.svg', shellUrl).toString(),
  new URL('pwa-icon-192.png', shellUrl).toString(),
  new URL('pwa-icon-512.png', shellUrl).toString(),
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(staticUrls))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith('ai-money-maker-shell-') && key !== CACHE_NAME)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET' || request.headers.has('authorization')) return;

  const requestUrl = new URL(request.url);
  if (requestUrl.origin !== self.location.origin) return;
  if (requestUrl.pathname.startsWith(`${appRoot}api/`)) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then(async (response) => {
          if (
            response.ok &&
            response.headers.get('content-type')?.includes('text/html')
          ) {
            const cache = await caches.open(CACHE_NAME);
            await cache.put(shellUrl, response.clone());
          }
          return response;
        })
        .catch(async () => {
          const cache = await caches.open(CACHE_NAME);
          return (await cache.match(shellUrl)) || Response.error();
        }),
    );
    return;
  }

  if (!ASSET_DESTINATIONS.has(request.destination)) return;

  event.respondWith(
    fetch(request)
      .then(async (response) => {
        if (response.ok && response.type === 'basic') {
          const cache = await caches.open(CACHE_NAME);
          await cache.put(request, response.clone());
        }
        return response;
      })
      .catch(async () => {
        const cache = await caches.open(CACHE_NAME);
        return (await cache.match(request)) || Response.error();
      }),
  );
});
