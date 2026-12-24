const CACHE_NAME = 'playdeck-v3';
const APP_SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icon.svg',
  './styles/theme.css',
  './styles/hub.css',
  './styles/games/x-and-o.css',
  './styles/games/draughts.css',
  './styles/games/buggy-dash.css',
  './styles/games/word-search.css',
  './src/main.js',
  './src/router.js',
  './src/core/sound.js',
  './src/core/storage.js',
  './src/core/profiles.js',
  './src/core/supabase-config.js',
  './src/core/multiplayer.js',
  './src/views/hub.js',
  './src/games/registry.js',
  './src/games/x-and-o/engine.js',
  './src/games/x-and-o/ai.js',
  './src/games/x-and-o/index.js',
  './src/games/draughts/engine.js',
  './src/games/draughts/ai.js',
  './src/games/draughts/index.js',
  './src/games/buggy-dash/tracks.js',
  './src/games/buggy-dash/engine.js',
  './src/games/buggy-dash/gl3d.js',
  './src/games/buggy-dash/index.js',
  './src/games/word-search/packs.js',
  './src/games/word-search/engine.js',
  './src/games/word-search/index.js',
  './src/games/three-bombs/engine.js',
  './src/games/three-bombs/index.js',
  './styles/games/three-bombs.css',
  './src/games/run-dino-run/engine.js',
  './src/games/run-dino-run/index.js',
  './styles/games/run-dino-run.css',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  event.respondWith(
    caches.match(event.request).then((cached) => {
      const networkFetch = fetch(event.request)
        .then((response) => {
          if (response && response.ok && response.type === 'basic') {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
          }
          return response;
        })
        .catch(() => cached);
      return cached || networkFetch;
    })
  );
});
