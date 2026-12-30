'use strict';
// Henter nyeste versjon fra nett, og bruker den lagrede kopien når nettet mangler eller er tregt.
const CACHE = 'dagsplanerer-app';
const FILES = ['./', 'style.css', 'app.js', 'icons.js', 'tegninger.js', 'scan.js', 'travel.js', 'weather.js', 'routine.js', 'food.js', 'meals.js', 'plan.js', 'smart.js', 'learn.js', 'manifest.webmanifest', 'icons/icon-192.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE)
    .then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.registration.scope)) return;
  const cached = async () => (await caches.match(e.request, { ignoreSearch: true }))
    ?? (e.request.mode === 'navigate' ? caches.match('./') : undefined);
  const network = fetch(e.request, { cache: 'no-cache' }).then(async res => {
    if (res.ok) await (await caches.open(CACHE)).put(e.request, res.clone());
    return res;
  });
  e.waitUntil(network.catch(() => {}));
  const slow = new Promise(resolve => setTimeout(resolve, 3000)).then(cached);
  e.respondWith(Promise.race([network, slow.then(r => r ?? network)])
    .catch(async () => (await cached()) ?? Response.error()));
});
