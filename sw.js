// Keeps a copy of the app's own files, so it opens with the local server off.
// It never touches requests to Spotify.

const CACHE = 'playlist-organizer';
const FILES = [
  './', 'styles.css', 'icon.svg', 'icon-192.png', 'icon-512.png', 'manifest.webmanifest',
  'fonts/figtree-latin-wght-normal.woff2', 'fonts/figtree-latin-ext-wght-normal.woff2',
  'src/ages.js', 'src/app.js', 'src/arrange.js', 'src/auth.js', 'src/batch-view.js', 'src/csv.js', 'src/dom.js',
  'src/drag.js', 'src/duplicates.js', 'src/i18n.js', 'src/organizer.js', 'src/planner.js', 'src/playlist-view.js',
  'src/pt.js', 'src/search.js', 'src/shortcut.js', 'src/sort.js', 'src/spotify.js', 'src/tint.js', 'src/undo.js',
];
const RETRY = 30_000;
let serverOffUntil = 0; // a refused connection can take seconds, so one is enough
const KNOWN = new Set(FILES.map((file) => new URL(file, self.location).href));

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES.map((file) => new Request(file, { cache: 'reload' })))));
  self.skipWaiting();
});

self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  url.search = ''; // the login comes back with a one-time code, which must not be stored
  url.hash = '';
  if (request.method !== 'GET' || !KNOWN.has(url.href)) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    if (Date.now() < serverOffUntil && request.mode !== 'navigate') {
      const saved = await cache.match(url.href);
      if (saved) return saved;
    }
    try {
      const response = await fetch(request); // the server, when it is on, always wins
      serverOffUntil = 0;
      if (response.ok) await cache.put(url.href, response.clone());
      return response;
    } catch (error) {
      serverOffUntil = Date.now() + RETRY;
      const saved = await cache.match(url.href);
      if (saved) return saved;
      throw error;
    }
  })());
});
