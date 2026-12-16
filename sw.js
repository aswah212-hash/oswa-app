/* ==========================================================================
   sw.js — Oswa Offline-First Service Worker (Relative Paths for GitHub Pages)
   ========================================================================== */

const CACHE_NAME = 'oswa-pwa-v1.2.0';
const FONT_CACHE = 'oswa-fonts-v1';

const PRECACHE_ASSETS = [
  './',
  './index.html',
  './styles.css',
  './manifest.json',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png',
  './js/utils.js',
  './js/db.js',
  './js/store.js',
  './js/youtube.js',
  './js/workspace.js',
  './js/sections.js',
  './js/app.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) =>
        Promise.all(
          PRECACHE_ASSETS.map((asset) =>
            fetch(new Request(asset, { cache: 'reload' }))
              .then((res) => {
                if (res && res.ok) return cache.put(asset, res);
              })
          )
        )
      )
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_NAME && key !== FONT_CACHE)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);

  // Runtime cache for Google Fonts (optional enhancement, never blocks offline)
  if (url.origin === 'https://fonts.googleapis.com' || url.origin === 'https://fonts.gstatic.com') {
    event.respondWith(
      caches.open(FONT_CACHE).then((cache) =>
        cache.match(req).then((cached) => {
          const networkFetch = fetch(req)
            .then((res) => {
              if (res && res.ok) cache.put(req, res.clone());
              return res;
            })
            .catch(() => cached);
          return cached || networkFetch;
        })
      )
    );
    return;
  }

  // Same-origin app shell & assets
  if (url.origin === self.location.origin) {
    const isCodeOrHtml =
      req.mode === 'navigate' ||
      url.pathname.endsWith('/') ||
      url.pathname.endsWith('.html') ||
      url.pathname.endsWith('.js') ||
      url.pathname.endsWith('.css') ||
      url.pathname.endsWith('.json');

    // Network-First with cache:no-cache when online so GitHub Pages updates appear immediately,
    // with instant Cache fallback when offline (100% offline guaranteed)
    if (isCodeOrHtml) {
      event.respondWith(
        fetch(new Request(req, { cache: 'no-cache' }))
          .then((res) => {
            if (res && res.ok && res.type === 'basic') {
              const copy = res.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
            }
            return res;
          })
          .catch(() =>
            caches.match(req, { ignoreSearch: true }).then((cached) => {
              if (cached) return cached;
              if (req.mode === 'navigate') return caches.match('./index.html');
              return new Response('', { status: 503, statusText: 'Offline' });
            })
          )
      );
      return;
    }

    // Static images/icons: Cache-First with network fallback
    event.respondWith(
      caches.match(req).then((cached) => {
        if (cached) return cached;
        return fetch(req)
          .then((res) => {
            if (res && res.ok && res.type === 'basic') {
              const copy = res.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
            }
            return res;
          })
          .catch(() => new Response('', { status: 503, statusText: 'Offline' }));
      })
    );
  }
});
