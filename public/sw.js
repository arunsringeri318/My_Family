/*
 * My Family service worker.
 *
 * Strategy:
 *  - Navigations (HTML): network-first, falling back to the cached app shell
 *    when offline. This keeps new deployments fresh on the next visit.
 *  - Vite's content-hashed /assets/* files: cache-first (immutable).
 *  - Other same-origin files (manifest, icons): stale-while-revalidate.
 *  - Cross-origin requests (Firebase Auth / Firestore / Google) and non-GET
 *    requests are never intercepted or cached.
 *
 * Bump VERSION whenever this file's caching logic changes.
 */
const VERSION = 'v1';
const CACHE_PREFIX = 'my-family-';
const CACHE_NAME = `${CACHE_PREFIX}${VERSION}`;
const MAX_CACHED_ASSETS = 80;

const ROOT_URL = new URL('./', self.location.href);
const SHELL_URL = ROOT_URL.href;
const SW_PATH = new URL('./sw.js', self.location.href).pathname;
const ASSETS_PREFIX = new URL('./assets/', self.location.href).pathname;

const APP_SHELL = [
  SHELL_URL,
  new URL('./manifest.json', self.location.href).href,
  new URL('./icon.svg', self.location.href).href,
  new URL('./icons/icon-192.png', self.location.href).href,
  new URL('./icons/icon-512.png', self.location.href).href,
  new URL('./icons/apple-touch-icon.png', self.location.href).href,
];

function isInScope(url) {
  return url.origin === ROOT_URL.origin && url.pathname.startsWith(ROOT_URL.pathname);
}

function isCacheable(response) {
  return Boolean(response) && response.ok && response.status === 200 && response.type === 'basic';
}

async function trimCache(cacheName, maxEntries) {
  const cache = await caches.open(cacheName);
  const keys = await cache.keys();
  for (let index = 0; keys.length - index > maxEntries; index += 1) {
    await cache.delete(keys[index]);
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL))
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
            .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

async function networkFirstNavigation(request) {
  const cache = await caches.open(CACHE_NAME);
  try {
    const response = await fetch(request);
    // GitHub Pages serves deep links through 404.html with a 404 status, so
    // only a real 200 response replaces the cached app shell.
    if (response && response.status === 200) {
      await cache.put(SHELL_URL, response.clone());
    }
    return response;
  } catch {
    const cached = await cache.match(SHELL_URL);
    return cached ?? Response.error();
  }
}

async function cacheFirst(request) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(request);
  if (cached) return cached;

  const response = await fetch(request);
  if (isCacheable(response)) {
    await cache.put(request, response.clone());
    await trimCache(CACHE_NAME, MAX_CACHED_ASSETS);
  }
  return response;
}

function staleWhileRevalidate(event, request) {
  const cachePromise = caches.open(CACHE_NAME);
  const networkPromise = cachePromise.then(async (cache) => {
    const response = await fetch(request);
    if (isCacheable(response)) {
      await cache.put(request, response.clone());
      await trimCache(CACHE_NAME, MAX_CACHED_ASSETS);
    }
    return response;
  });

  event.waitUntil(networkPromise.catch(() => undefined));

  return cachePromise.then(async (cache) => {
    const cached = await cache.match(request);
    return cached ?? networkPromise;
  });
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (!isInScope(url)) return;
  if (url.pathname === SW_PATH) return;
  if (request.headers.has('range')) return;

  if (request.mode === 'navigate') {
    event.respondWith(networkFirstNavigation(request));
    return;
  }

  if (url.pathname.startsWith(ASSETS_PREFIX)) {
    event.respondWith(cacheFirst(request));
    return;
  }

  event.respondWith(staleWhileRevalidate(event, request));
});
