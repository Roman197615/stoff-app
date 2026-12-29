/*
 * Service Worker der Stoff-App.
 *
 * Ziel: Die installierte App startet immer, auch ohne Netz, und neue
 * Versionen kommen trotzdem sofort an.
 *  - Seitenaufruf (index.html): erst Netz, sonst die zuletzt gemerkte Version.
 *  - Dateien unter assets/ haben einen Fingerabdruck im Namen und ändern sich
 *    nie: aus dem Zwischenspeicher, sonst Netz.
 *  - Alles andere (Icons, Manifest): erst Netz, sonst Zwischenspeicher.
 * Die Nutzerdaten liegen NICHT hier, sondern in IndexedDB. Der Service Worker
 * fasst sie nicht an.
 */
// Auf derselben Adresse liegt auch die App „Unsere Küche“. Darum räumt der
// Service Worker nur Zwischenspeicher weg, die mit diesem Namen beginnen.
const PREFIX = 'stoff-app-';
const CACHE = `${PREFIX}v1`;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(['./', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png']))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith(PREFIX) && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

async function networkFirst(request, cacheKey) {
  const cache = await caches.open(CACHE);
  try {
    const response = await fetch(request);
    if (response.ok) await cache.put(cacheKey ?? request, response.clone());
    return response;
  } catch (err) {
    const cached = await cache.match(cacheKey ?? request);
    if (cached) return cached;
    throw err;
  }
}

async function cacheFirst(request) {
  const cache = await caches.open(CACHE);
  const cached = await cache.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok) await cache.put(request, response.clone());
  return response;
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    // Alle Seitenaufrufe teilen sich einen Eintrag: die Startseite.
    event.respondWith(networkFirst(request, new URL('./', self.registration.scope).href));
  } else if (url.pathname.includes('/assets/')) {
    event.respondWith(cacheFirst(request));
  } else {
    event.respondWith(networkFirst(request));
  }
});
