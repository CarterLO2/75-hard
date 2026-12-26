// Keeps a copy of the app files so it opens offline. Never touches personal data.
// Raise VERSION here and in js/version.js for every release, or phones will not
// see the new files.
const VERSION = '1.6.0';
const PREFIX = '75-hard-app-';
const CACHE = PREFIX + VERSION;
const FILES = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/style.css',
  './js/ai.js',
  './js/app.js',
  './js/ask-ai.js',
  './js/backup.js',
  './js/barcode.js',
  './js/brands.js',
  './js/db.js',
  './js/dom.js',
  './js/food-screens.js',
  './js/food-search.js',
  './js/food.js',
  './js/logic.js',
  './js/match.js',
  './js/meal.js',
  './js/scanner.js',
  './js/screens.js',
  './js/themes.js',
  './js/version.js',
  './data/basic-foods.json',
  './vendor/zxing-wasm/share.js',
  './vendor/zxing-wasm/reader/index.js',
  './vendor/zxing-wasm/reader/zxing_reader.wasm',
  './icons/apple-touch-icon.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
];

self.addEventListener('install', (event) => {
  // 'reload' skips the browser's own cache, so a new version is never half old.
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))));
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith(PREFIX) && key !== CACHE) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

// A new version waits until the user taps "Update available".
self.addEventListener('message', (event) => {
  if (event.data === 'activate-update') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    return (await cache.match(event.request, { ignoreSearch: true })) ?? fetch(event.request);
  })());
});
