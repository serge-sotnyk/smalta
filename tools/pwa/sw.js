// Service worker of the built site (written into dist/ by tools/pwa/plugin.ts,
// which fills in VERSION and FILES). It keeps the whole game in the browser's
// cache, so that it starts and plays without a network.
//
// A build is one cache, filled completely before it is used: a page never
// mixes files of two versions. A new version waits until the page asks for it
// (src/platform/app.ts: at the next start, or "Update" in the settings).
//
// The site shares its origin with other projects. Cache storage is common to
// the whole origin, so only caches named "smalta-..." are ever touched.

const VERSION = '__VERSION__';
/** Every file of the build, relative to this script, which lies at the site's base. */
const FILES = __FILES__;
const PREFIX = 'smalta-';
const CACHE = PREFIX + VERSION;

self.addEventListener('install', (event) => {
  // cache: 'reload' goes past the HTTP cache, which may still hold the files of the previous version.
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const old = (await caches.keys()).filter((key) => key.startsWith(PREFIX) && key !== CACHE);
      await Promise.all(old.map((key) => caches.delete(key)));
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('message', (event) => {
  if (event.data === 'update') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || !request.url.startsWith(self.registration.scope)) return;
  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      // ignoreSearch: a shared board (?seed=...) is the same page. ignoreVary: servers that answer with
      // "Vary: Origin" would hide the scripts from the page that asks for them.
      return (await cache.match(request, { ignoreSearch: true, ignoreVary: true })) ?? fetch(request);
    })(),
  );
});
