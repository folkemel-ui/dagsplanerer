'use strict';
// Appen brukes alltid i én hel versjon. En ny versjon lastes ned ved siden av, kontrolleres fil for fil,
// og tas først i bruk når alt er på plass. Kontrollsummene fylles inn av versjon.sh.
const FILES = {
  './': 'sha256-U6bz1vMPC1S3xr13oXF2vUE0GG4d74a0SGMyU96Wo00=',
  'style.css': 'sha256-sXM//LrmrdjOdJ80D516QXe+Cep1hr36Jke91zjcpQM=',
  'icons.js': 'sha256-hnHmcSP9CwIdLHUC+pOBLx72Vuh2Dzn+Covyu1ciCF0=',
  'tegninger.js': 'sha256-orf1PZ0PHRNBPqtf9k44DeKdYIEymcLm88SH27SIseM=',
  'scan.js': 'sha256-sxdN3qDJX8ACRnTm0eQBXkky9v1WDc1KXXEe0qgJzOA=',
  'travel.js': 'sha256-3apb/2ZHsus94pNgIhtlD+aiiZPEwydgC1dHUKpW7Fc=',
  'weather.js': 'sha256-0eZrhXPjhKlUNgl4LVlfUD9YUaPDn+bdP0OfI7xdpeg=',
  'routine.js': 'sha256-a5GgNLuO4WG5L1fXQ/bk/KzaBbNykyR8G3+0/wgzb/A=',
  'food.js': 'sha256-IC+kwytGiv4aNPGVxW1uif5H228FdtW7LVKI/xFE44k=',
  'meals.js': 'sha256-MYuuDEXI6cEeDtbYS4fe6DHXCQl53uybbLXUQEvs1QA=',
  'plan.js': 'sha256-tHye/0jWDoqHoFZNqCwgCcVnyGIPSYpQclEto6Zj0s0=',
  'smart.js': 'sha256-YVL/Wh0QKAmBVfzlIOzOLkB1CRi5NfjNDHIfq7MOsZw=',
  'learn.js': 'sha256-glOzWvVYyMXZnsbhaYBp05VIsBQQ9GLKbbtS92LhPgk=',
  'calendar.js': 'sha256-KcluTrhuUwQUr+wt2gGkwrxPrwrcGM+YGjSQbnawHvg=',
  'chores.js': 'sha256-iVS+Prdo03Ksud5kGnPr3pqPc2A65tldu/X5VIUWqeA=',
  'birthdays.js': 'sha256-mJ5nQBsk+ITV57ymM4jrLdvcTJqRfxKbk0KH/2+ngo0=',
  'app.js': 'sha256-omP84Lyzrxba99yli0ShktAmzYh0w4bpKo9qqQCedPs=',
  'manifest.webmanifest': 'sha256-pZ4VDNafZgO1My2CxCU4H0HTKs34ZWS9pbb7WzyRPhY=',
  'icons/icon-192.png': 'sha256-RTBQi/XfRep+y1f0paDj6Nb6S4XCAPI8UAOMz3qLfOo=',
};
const CACHE = 'dagsplanerer-94b88c008a92';

self.addEventListener('install', e => {
  // Stemmer ikke én av filene, avbrytes alt, og nettleseren prøver igjen neste gang
  e.waitUntil(Promise.all(Object.entries(FILES).map(async ([f, sum]) => {
    const res = await fetch(f, { cache: 'reload', integrity: sum });
    if (!res.ok) throw new Error(f);
    // «no-store», så nettleseren ikke gjenbruker filen fra minnet etter et versjonsbytte
    return [f, new Response(await res.blob(), { headers: { 'Content-Type': res.headers.get('Content-Type') ?? '', 'Cache-Control': 'no-store' } })];
  })).then(async files => { const c = await caches.open(CACHE); await Promise.all(files.map(([f, res]) => c.put(f, res))); }));
});
// Siden sier fra når den er ferdig lastet, så filer fra to versjoner aldri havner i samme innlasting
self.addEventListener('message', e => { if (e.data === 'ta-over') self.skipWaiting(); });
self.addEventListener('activate', e => e.waitUntil(caches.keys()
  .then(keys => Promise.all(keys.filter(k => k.startsWith('dagsplanerer-') && k !== CACHE).map(k => caches.delete(k))))
  .then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.registration.scope)) return;
  e.respondWith(caches.open(CACHE)
    .then(c => c.match(e.request.mode === 'navigate' ? './' : e.request, { ignoreSearch: true }))
    .then(hit => hit ?? fetch(e.request)));
});
