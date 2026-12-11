/* ES5-compatible Service Worker for old Android WebViews + iOS Safari 12+ + modern browsers */
var CACHE_NAME = 'adjs-ledger-shell-v4';
var CORE_ASSETS = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/icons/logo.svg',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/apple-touch-icon-180.png',
  '/icons/favicon-64.png'
];

function isDevOrHmrUrl(url) {
  return (
    url.indexOf('/src/') !== -1 ||
    url.indexOf('/@vite/') !== -1 ||
    url.indexOf('/@react-refresh') !== -1 ||
    url.indexOf('/@fs/') !== -1 ||
    url.indexOf('/node_modules/') !== -1 ||
    url.indexOf('?t=') !== -1 ||
    url.indexOf('&t=') !== -1
  );
}

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE_NAME).then(function (cache) {
      return Promise.all(
        CORE_ASSETS.map(function (assetUrl) {
          return cache.add(assetUrl).catch(function () {
            return Promise.resolve();
          });
        })
      );
    }).then(function () {
      return self.skipWaiting();
    })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(
        keys.map(function (key) {
          if (key !== CACHE_NAME) {
            return caches.delete(key);
          }
          return Promise.resolve();
        })
      );
    }).then(function () {
      return self.clients.claim();
    })
  );
});

self.addEventListener('fetch', function (event) {
  var req = event.request;
  if (req.method !== 'GET') {
    return;
  }

  var url = req.url || '';
  if (self.location && self.location.origin && url.indexOf(self.location.origin) !== 0) {
    return;
  }
  if (url.indexOf('/api/') !== -1 || isDevOrHmrUrl(url)) {
    return;
  }

  // Navigation requests: network-first with offline index.html fallback
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then(function (res) {
          var copy = res.clone();
          caches.open(CACHE_NAME).then(function (cache) {
            cache.put('/index.html', copy);
          });
          return res;
        })
        .catch(function () {
          return caches.match('/index.html').then(function (cached) {
            return cached || caches.match('/');
          });
        })
    );
    return;
  }

  // Static assets: cache-first, fallback to network and populate cache
  event.respondWith(
    caches.match(req).then(function (cached) {
      if (cached) {
        return cached;
      }
      return fetch(req).then(function (res) {
        if (res && res.status === 200 && res.type === 'basic') {
          var copy = res.clone();
          caches.open(CACHE_NAME).then(function (cache) {
            cache.put(req, copy);
          });
        }
        return res;
      });
    })
  );
});
