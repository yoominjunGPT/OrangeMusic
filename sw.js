// Keeps every page load on ONE deploy of the site.
//
// GitHub Pages serves files through many CDN servers that may keep a file for 10 minutes
// (Cache-Control: max-age=600). Right after a deploy, some of them still hand out the old
// version, so a page could get new main.js but old config.js → "does not provide an export
// named …" or "Cannot set properties of null", and the app does not start.
// Asking "has it changed?" (no-cache) is not enough: a stale CDN server answers "no".
//
// So:
//  1. The page itself is fetched with a unique ?__sw= query, which no CDN server has cached,
//     so it is always the newest deploy. Its Last-Modified header is the deploy time
//     (GitHub Pages stamps every file of one deploy with the same time) = the version.
//  2. Every script, style and data file is fetched as file?__v=<version>. A CDN server that
//     has not seen that exact address must fetch it fresh, so all files come from the same
//     deploy. Later loads of the same deploy reuse them (fast, browser cache).
// When the version is unknown (e.g. local server without Last-Modified) files are simply
// re-checked with the server, like before.
const FRESH_FILES = /\.(?:html|js|mjs|css|json|webmanifest)$/;
let version = '';
let versionAt = 0;

/** Read the deploy version from a fresh copy of the site's start page. */
async function fetchVersion() {
  const root = new URL(self.registration.scope);
  root.searchParams.set('__sw', Date.now());
  try {
    const r = await fetch(root.href, { method: 'HEAD', cache: 'no-store' });
    if (r.ok) {
      version = r.headers.get('last-modified') || r.headers.get('etag') || '';
      versionAt = Date.now();
    }
  } catch {
    // offline: keep the last known version
  }
  return version;
}

function withVersion(url, v) {
  const u = new URL(url);
  u.searchParams.set('__v', v);
  return u.href;
}

async function loadPage(request) {
  const u = new URL(request.url);
  u.searchParams.set('__sw', Date.now());
  const r = await fetch(u.href, { cache: 'no-store', credentials: 'same-origin' });
  const v = r.headers.get('last-modified') || r.headers.get('etag');
  if (v) {
    version = v;
    versionAt = Date.now();
  }
  return r;
}

async function loadFile(request) {
  // The worker may have been restarted (version forgotten), or a tab stayed open long.
  if (!version || Date.now() - versionAt > 10 * 60_000) await fetchVersion();
  if (!version) return fetch(new Request(request, { cache: 'no-cache' }));
  return fetch(withVersion(request.url, version), {
    credentials: 'same-origin',
    mode: request.mode === 'navigate' ? 'same-origin' : request.mode,
  });
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  const scope = new URL(self.registration.scope).pathname;
  if (url.origin !== self.location.origin || !url.pathname.startsWith(scope)) return;
  const page = request.mode === 'navigate';
  if (!page && !FRESH_FILES.test(url.pathname)) return;
  const fresh = page ? loadPage(request) : loadFile(request);
  event.respondWith(fresh.catch(() => caches.match(request).then((r) => r ?? Response.error())));
});

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));
