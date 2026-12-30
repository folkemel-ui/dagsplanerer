'use strict';
// Appen brukes alltid i én hel versjon. En ny versjon lastes ned ved siden av, kontrolleres fil for fil,
// og tas først i bruk når alt er på plass. Kontrollsummene fylles inn av versjon.sh.
const FILES = {
  './': 'sha256-VHCnaAHnMhdzIuD9XWJfdslKCNqs5Pz3Z5eietreyNY=',
  'style.css': 'sha256-oGoX9t5zdn9ZsOsaX3s9fzMzieQywZyAr7skCbK6KqA=',
  'icons.js': 'sha256-hnHmcSP9CwIdLHUC+pOBLx72Vuh2Dzn+Covyu1ciCF0=',
  'tegninger.js': 'sha256-orf1PZ0PHRNBPqtf9k44DeKdYIEymcLm88SH27SIseM=',
  'scan.js': 'sha256-sxdN3qDJX8ACRnTm0eQBXkky9v1WDc1KXXEe0qgJzOA=',
  'travel.js': 'sha256-y7Dgjby6o2f9EmacGUSl6geSQFmoyNgoaxZlASJvYNk=',
  'weather.js': 'sha256-0eZrhXPjhKlUNgl4LVlfUD9YUaPDn+bdP0OfI7xdpeg=',
  'routine.js': 'sha256-a5GgNLuO4WG5L1fXQ/bk/KzaBbNykyR8G3+0/wgzb/A=',
  'food.js': 'sha256-IC+kwytGiv4aNPGVxW1uif5H228FdtW7LVKI/xFE44k=',
  'meals.js': 'sha256-MYuuDEXI6cEeDtbYS4fe6DHXCQl53uybbLXUQEvs1QA=',
  'plan.js': 'sha256-ErXp3aPAZPUN43J1O39i84BlCE/PB1jpKOF+TVXVL3M=',
  'smart.js': 'sha256-YVL/Wh0QKAmBVfzlIOzOLkB1CRi5NfjNDHIfq7MOsZw=',
  'learn.js': 'sha256-glOzWvVYyMXZnsbhaYBp05VIsBQQ9GLKbbtS92LhPgk=',
  'calendar.js': 'sha256-2RKA5reznST7OshWOdmDcGfZ8S2UP62wqTClOQauWQA=',
  'chores.js': 'sha256-iVS+Prdo03Ksud5kGnPr3pqPc2A65tldu/X5VIUWqeA=',
  'birthdays.js': 'sha256-mJ5nQBsk+ITV57ymM4jrLdvcTJqRfxKbk0KH/2+ngo0=',
  'packing.js': 'sha256-iAHlrByw6aWsPqsQhlrVBakBqie3aSchrAbPc1fvjvI=',
  'journeys.js': 'sha256-EskUTGxHNjNfo7/LJtQexBTOdywl3hhEa+ArBUUZ3ss=',
  'backup.js': 'sha256-MsQzlgUIVldzWD2RhqxQsqmuyf4XFzTXtSz+qmqkofA=',
  'app.js': 'sha256-qOF8NTEGvxHaPM7uN87gQpEQ7OihK5d35UB4uvLHg4s=',
  'manifest.webmanifest': 'sha256-pZ4VDNafZgO1My2CxCU4H0HTKs34ZWS9pbb7WzyRPhY=',
  'icons/icon-192.png': 'sha256-RTBQi/XfRep+y1f0paDj6Nb6S4XCAPI8UAOMz3qLfOo=',
};
const CACHE = 'dagsplanerer-1833507b14bc';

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
