// GitHub Pages lets browsers keep every file for 10 minutes (Cache-Control: max-age=600).
// Right after a deploy that can mix a new index.html with old scripts (e.g. old code writing
// into an element the new page no longer has → "Cannot set properties of null").
// So site files (page, scripts, styles) are always re-checked with the server first.
// Unchanged files come back as a quick "304 Not Modified"; offline, the browser cache is used.
// (Same approach as Crossfade's sw.js.)
const FRESH_FILES = /\.(?:html|js|mjs|css|json|webmanifest)$/;

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  const scope = new URL(self.registration.scope).pathname;
  if (url.origin !== self.location.origin || !url.pathname.startsWith(scope)) return;
  const page = request.mode === 'navigate';
  if (!page && !FRESH_FILES.test(url.pathname)) return;
  const fresh = page
    ? fetch(url.href, { cache: 'no-cache', credentials: 'same-origin' })
    : fetch(new Request(request, { cache: 'no-cache' }));
  event.respondWith(fresh.catch(() => caches.match(request).then((r) => r ?? Response.error())));
});

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));
