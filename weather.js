'use strict';
/* Vær ved holdeplassene, fra MET Norge. Bare omtrentlig posisjon (ca. 1 km) sendes. */
const WEATHER_KEY = 'dagsplanerer.vaer';
let weatherCache = {};
try { weatherCache = JSON.parse(localStorage.getItem(WEATHER_KEY)) ?? {}; } catch { /* starter tomt */ }
const weatherBusy = new Set(), weatherFailed = {};

/** Symbolkoden fra MET som norsk tekst, f.eks. «lightrainshowers_day» → «lette regnbyger». */
function weatherText(code) {
  const c = code.split('_')[0];
  const sky = { clearsky: 'klart', fair: 'lettskyet', partlycloudy: 'delvis skyet', cloudy: 'skyet', fog: 'tåke' }[c];
  if (sky) return sky;
  const kind = c.includes('sleet') ? 'sludd' : c.includes('snow') ? 'snø' : 'regn', showers = c.includes('showers');
  const strength = c.startsWith('light') ? (showers ? 'lette ' : 'lett ') : c.startsWith('heavy') ? (showers ? 'kraftige ' : 'kraftig ') : '';
  return `${strength}${kind}${showers ? 'byger' : ''}${c.includes('thunder') ? ' og torden' : ''}`;
}

/** Ikonet til været. Sterk vind vises når det ellers er opphold. */
function weatherIcon({ code, wind }) {
  const c = code.split('_')[0], time = code.endsWith('_night') ? 'natt' : 'dag';
  if (c.includes('thunder')) return icon('torden');
  if (c.includes('sleet')) return icon('sludd');
  if (c.includes('snow')) return icon('snoe');
  if (c.includes('rain')) return icon(c.includes('showers') ? 'regnbyger' : 'regn');
  if (wind >= 8) return icon('vind');
  return icon({ clearsky: `klart-${time}`, fair: `lettskyet-${time}`, partlycloudy: `lettskyet-${time}`, fog: 'taake' }[c] ?? 'skyet');
}

async function refreshWeather(stop) {
  const now = Date.now(), old = weatherCache[stop.id];
  if (weatherBusy.has(stop.id) || (old && now < old.expires) || now - (weatherFailed[stop.id] ?? 0) < 5 * MIN) return;
  weatherBusy.add(stop.id);
  try {
    let pos = old?.pos;
    if (!pos) {
      const res = await fetch('https://api.entur.io/journey-planner/v3/graphql', {
        method: 'POST', headers: { ...ENTUR, 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(12000),
        body: JSON.stringify({ query: `{ stopPlace(id: "${stop.id}") { latitude longitude } }` }),
      });
      const place = (await res.json()).data.stopPlace;
      pos = { lat: place.latitude.toFixed(2), lon: place.longitude.toFixed(2) };
    }
    const res = await fetch(`https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=${pos.lat}&lon=${pos.lon}`, { signal: AbortSignal.timeout(12000) });
    if (!res.ok) throw new Error(`MET svarte ${res.status}`);
    const hours = (await res.json()).properties.timeseries.map(({ time, data }) => {
      const next = data.next_1_hours ?? data.next_6_hours;
      return next && { time: Date.parse(time), hours: data.next_1_hours ? 1 : 6, temp: data.instant.details.air_temperature,
        wind: data.instant.details.wind_speed, code: next.summary.symbol_code };
    }).filter(Boolean);
    const expires = Math.max(Date.parse(res.headers.get('expires')) || 0, now + 30 * MIN);
    const used = [state.settings.travel.home?.id, state.settings.travel.work?.id];
    weatherCache = Object.fromEntries(Object.entries({ ...weatherCache, [stop.id]: { pos, fetched: now, expires, hours } }).filter(([id]) => used.includes(id)));
    delete weatherFailed[stop.id];
    try { localStorage.setItem(WEATHER_KEY, JSON.stringify(weatherCache)); } catch { /* vises likevel nå */ }
  } catch { weatherFailed[stop.id] = now; }
  weatherBusy.delete(stop.id);
  refreshToday();
}

function forecastAt(stop, time) {
  const hit = weatherCache[stop.id]?.hours.findLast(h => h.time <= time);
  return hit && time < hit.time + hit.hours * 60 * MIN ? hit : null;
}

/** Været hjemme akkurat nå, til tegningen øverst på I dag. Null når holdeplassen eller været ikke er kjent. */
function weatherNow() {
  const { home } = state.settings.travel;
  if (!home) return null;
  refreshWeather(home);
  return forecastAt(home, Date.now());
}

/** Vind nevnes bare når den merkes. */
const weatherShort = w => `${Math.round(w.temp) || 0}°, ${weatherText(w.code)}${w.wind >= 8 ? ` og vind ${Math.round(w.wind)} m/s` : ''}`;

/** Været når du går, og når du skal hjem hvis du er på vei til jobb. */
function weatherSection(j, leave) {
  const points = [{ label: 'når du går', stop: j.from, time: leave }];
  if (j.dir === 'work' && j.shiftEnd) points.push({ label: `når du skal hjem ${clock(j.shiftEnd)}`, stop: j.to, time: j.shiftEnd });
  for (const p of points) refreshWeather(p.stop);
  const found = points.map(p => ({ ...p, w: forecastAt(p.stop, p.time) })).filter(p => p.w);
  if (!found.length) return points.some(p => weatherFailed[p.stop.id]) ? h('p', { class: 'muted weather' }, 'Får ikke hentet været nå.') : null;

  const wet = found.some(p => /rain|sleet/.test(p.w.code)), snow = found.some(p => /snow/.test(p.w.code));
  const icy = found.some(p => /rain|sleet|snow/.test(p.w.code) && p.w.temp <= 1);
  const advice = [wet ? 'Ta med regnjakke.' : snow ? 'Kle deg for snø.' : '', icy ? 'Det kan være glatt.' : ''].filter(Boolean).join(' ');
  const oldest = Math.min(...found.map(p => weatherCache[p.stop.id].fetched));
  return h('div', { class: 'weather' },
    advice && h('strong', {}, advice),
    found.map(p => h('p', { class: 'with-icon' }, weatherIcon(p.w), h('span', {}, `${weatherShort(p.w)} ${p.label}`))),
    h('small', { class: 'muted' }, [
      'Vær fra MET Norge',
      Date.now() - oldest > 6 * 60 * MIN && `hentet ${fmt(toISO(new Date(oldest)), { day: 'numeric', month: 'long' })} kl. ${clock(oldest)}`,
      found.some(p => p.w.hours > 1) && 'blir mer nøyaktig nærmere vakten',
    ].filter(Boolean).join(', ')));
}
