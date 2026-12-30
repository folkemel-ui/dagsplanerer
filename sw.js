'use strict';
// Appen brukes alltid i én hel versjon. En ny versjon lastes ned ved siden av, kontrolleres fil for fil,
// og tas først i bruk når alt er på plass. Kontrollsummene fylles inn av versjon.sh.
const FILES = {
  './': 'sha256-SaMDj9WlejN3c87mcdHPoSxpZxWBsgv0MLLcrtA5qJ8=',
  'style.css': 'sha256-/aOZEifAlORrghWHWgxAGQGHd20svbRS77q3erLjsE8=',
  'dates.js': 'sha256-DVLLlXDrZ6e4b1hSg3QJ/zNANQL/Whajoc/p71a2Z3Q=',
  'ui.js': 'sha256-uZ0BexP+itW5oUz9i15MDFQXchD1zAejLjFzpV1nbgI=',
  'icons.js': 'sha256-Vlt13B+0/TJrIaGARCVuHjLWYscp59+TH3wPixSR+nc=',
  'tegninger.js': 'sha256-orf1PZ0PHRNBPqtf9k44DeKdYIEymcLm88SH27SIseM=',
  'scan.js': 'sha256-sxdN3qDJX8ACRnTm0eQBXkky9v1WDc1KXXEe0qgJzOA=',
  'travel.js': 'sha256-GCdTQbaNZC3Wh1VzqI3n81NsLE96uOwWL3CBfUU5BTY=',
  'weather.js': 'sha256-0eZrhXPjhKlUNgl4LVlfUD9YUaPDn+bdP0OfI7xdpeg=',
  'routine.js': 'sha256-XjFezt0WgEhX4Wpl1IJoDs4Tjs+NdIliuhHKKOq7OyI=',
  'food.js': 'sha256-1sJCLKvphmbP204zX0143sNHNwlsK6Eh/uMoCL5gnmc=',
  'meals.js': 'sha256-ObxxQUVnHQifLmVHqX4rtGvDee7VjCEn8Du6kyte6RM=',
  'plan.js': 'sha256-ErXp3aPAZPUN43J1O39i84BlCE/PB1jpKOF+TVXVL3M=',
  'smart.js': 'sha256-YVL/Wh0QKAmBVfzlIOzOLkB1CRi5NfjNDHIfq7MOsZw=',
  'learn.js': 'sha256-glOzWvVYyMXZnsbhaYBp05VIsBQQ9GLKbbtS92LhPgk=',
  'calendar.js': 'sha256-2RKA5reznST7OshWOdmDcGfZ8S2UP62wqTClOQauWQA=',
  'todos.js': 'sha256-avPboxixomyGn+AWUl2fhQ4EHrHY2dpijD0Lmci8QgU=',
  'chores.js': 'sha256-ivx1iz4RN5nNZeY/ULnUHReGJ0PqiQBocxiSYQonGjw=',
  'birthdays.js': 'sha256-WOJfytznoYq4So8bNKCzEqw9l6XYd6f7sanYzjJeGaM=',
  'packing.js': 'sha256-lS2kzur3Sx8ZgPy8thTvUfonhLoNaeOfSGH5KXhutKg=',
  'journeys.js': 'sha256-XFG5uH2T0++/adLCseK1VLTqjoHj0QoBBRzFazK6dxI=',
  'pay.js': 'sha256-6aww6bfYK2fmdVpIpbCUYH869A9qjIJxht6kFd/lJO0=',
  'backup.js': 'sha256-MsQzlgUIVldzWD2RhqxQsqmuyf4XFzTXtSz+qmqkofA=',
  'state.js': 'sha256-c40q8ozgYcjda9PhRKF7t0PCYqgV6+Zbrk4tprMZrfU=',
  'settings.js': 'sha256-KA1pAnjfm88csKtE+Yq0i/4nOhL7HrUPf18zHSSz/ZA=',
  'editor.js': 'sha256-3qnVoXQQIsuPu4S6mDEGzwzFCbmoMWbnnpBiI2dPOJg=',
  'app.js': 'sha256-Rmc1vDNTRB9uvQW7NVYL4BS2FrCMr/EFfgwYZ8j1WqQ=',
  'manifest.webmanifest': 'sha256-pZ4VDNafZgO1My2CxCU4H0HTKs34ZWS9pbb7WzyRPhY=',
  'icons/icon-192.png': 'sha256-RTBQi/XfRep+y1f0paDj6Nb6S4XCAPI8UAOMz3qLfOo=',
};
const CACHE = 'dagsplanerer-40996ebbc980';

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
