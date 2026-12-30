'use strict';
/* Reise til og fra jobb, med avganger fra Entur.
   Bare holdeplassene og tidspunktet sendes. Gangtid og vakter blir på enheten. */
const TRAVEL_KEY = 'dagsplanerer.reise';
const ENTUR = { 'ET-Client-Name': 'privat-dagsplanerer' };
const MIN = 60000;
const VEHICLES = { tram: 'Bane', bus: 'Buss', coach: 'Buss', rail: 'Tog', metro: 'T-bane', water: 'Båt', air: 'Fly' };

const at = (iso, time) => { const d = parse(iso); d.setHours(0, toMin(time), 0, 0); return d.getTime(); };
const clock = ms => { const d = new Date(ms); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };

const cleanStop = s => (s && /^NSR:StopPlace:\d+$/.test(s.id) && typeof s.name === 'string' ? { id: s.id, name: s.name } : null);
function cleanTravel(t) {
  const minutes = (v, fallback) => (Number.isInteger(v) && v >= 0 && v <= 120 ? v : fallback);
  return { home: cleanStop(t?.home), work: cleanStop(t?.work), walkHome: minutes(t?.walkHome, 5), walkWork: minutes(t?.walkWork, 5), early: minutes(t?.early, 10) };
}

/* ---------- Hvilken reise er aktuell nå? ---------- */
const shiftEnd = (e, iso) => (e.endsNext ? at(addDays(iso, 1), e.endsNext) : e.end === '23:59' ? at(addDays(iso, 1), '00:00') : at(iso, e.end));
/** Hjem fra vakten som pågår (og 90 min etter), ellers til neste vakt den kommende uka. */
function workJourney(e, iso) {
  const t = state.settings.travel;
  return { dir: 'work', shift: at(iso, e.start), from: t.home, to: t.work, before: t.walkHome, after: t.walkWork, early: t.early, shiftEnd: e.end ? shiftEnd(e, iso) : null };
}
function homeJourney(end) {
  const t = state.settings.travel;
  return { dir: 'home', shift: end, from: t.work, to: t.home, before: t.walkWork, after: t.walkHome };
}
function currentJourney(now = Date.now()) {
  const t = state.settings.travel;
  if (!t.home || !t.work) return null;
  const today = toISO(new Date(now));
  for (const iso of [addDays(today, -1), today]) for (const e of state.events.filter(isShift)) {
    if (e.allDay || !e.end || !occursOn(e, iso)) continue;
    const start = at(iso, e.start), end = shiftEnd(e, iso);
    if (start <= now && now < end + 90 * MIN) return homeJourney(end);
  }
  const next = nextShift(today, clock(now));
  if (!next || next.event.allDay || next.days > 7) return null;
  return workJourney(next.event, next.iso);
}
const journeyKey = j => [j.dir, j.shift, j.from.id, j.to.id, j.before, j.after, j.early].join('|');

/* ---------- Entur ---------- */
const TRIP = `{ tripPatterns { legs { mode expectedStartTime aimedStartTime expectedEndTime realtime line { publicCode }
  fromPlace { name quay { publicCode } } toPlace { name } fromEstimatedCall { cancellation destinationDisplay { frontText } } } } }`;

async function fetchTrips(j, searches) {
  const parts = searches.map((s, i) =>
    `s${i}: trip(from: {place: "${j.from.id}"}, to: {place: "${j.to.id}"}, dateTime: "${new Date(s.time).toISOString()}", arriveBy: ${s.arriveBy}, numTripPatterns: 6${s.within ? `, searchWindow: ${s.within}` : ''}) ${TRIP}`);
  const res = await fetch('https://api.entur.io/journey-planner/v3/graphql', {
    method: 'POST', headers: { ...ENTUR, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: `{ ${parts.join(' ')} }` }), signal: AbortSignal.timeout(12000),
  });
  if (!res.ok) throw new Error(`Entur svarte ${res.status}`);
  const { data } = await res.json();
  if (!data) throw new Error('Entur fant ikke reisen');
  const trips = new Map();
  for (const p of Object.values(data).flatMap(s => s?.tripPatterns ?? [])) {
    const rides = p.legs.filter(l => l.line);
    if (!rides.length || rides.some(l => l.fromEstimatedCall?.cancellation)) continue;
    const legs = p.legs.map(l => ({
      name: l.line ? `${VEHICLES[l.mode] ?? 'Linje'} ${l.line.publicCode ?? ''}`.trim() : '',
      from: l.fromPlace.name, to: l.toPlace.name, quay: l.fromPlace.quay?.publicCode ?? '', sign: l.fromEstimatedCall?.destinationDisplay?.frontText ?? '',
      dep: Date.parse(l.expectedStartTime), arr: Date.parse(l.expectedEndTime),
      late: Math.round((Date.parse(l.expectedStartTime) - Date.parse(l.aimedStartTime)) / MIN), live: !!l.realtime,
    }));
    trips.set(rides.map(l => l.line.publicCode + l.aimedStartTime).join(), { dep: legs[0].dep, arr: legs.at(-1).arr, legs });
  }
  return [...trips.values()].sort((a, b) => a.dep - b.dep || a.arr - b.arr);
}

const reachable = (j, t, now) => t.dep - j.before * MIN >= now - MIN;
/** Reisene som er aktuelle nå, og den planlagte reisen uavhengig av klokka (til tidslinjen). */
async function findTrips(j, now = Date.now()) {
  // Første som går: både de du rekker å gå til, og de som går mens du eventuelt er på vei
  const soon = [{ time: now, arriveBy: false }, { time: now + j.before * MIN, arriveBy: false }];
  const first = trips => trips.reduce((a, b) => (!a || b.arr < a.arr ? b : a), null);
  if (j.dir === 'home') {
    if (now > j.shift) return { trips: await fetchTrips(j, soon), plan: null };
    const trips = await fetchTrips(j, [{ time: j.shift + j.before * MIN, arriveBy: false }]);
    return { trips, plan: first(trips) };
  }
  const arrive = j.shift - j.after * MIN;
  const trips = await fetchTrips(j, [{ time: arrive - j.early * MIN, arriveBy: true }, { time: arrive, arriveBy: true }]);
  const plan = trips.filter(t => t.arr <= arrive - j.early * MIN).at(-1) ?? null;
  // For sent ute til å rekke vakten: vis det første som går
  return { trips: now > j.shift || trips.some(t => reachable(j, t, now)) ? trips : await fetchTrips(j, soon), plan };
}

/** Beste reise du rekker å gå til: siste som er framme i god tid, ellers den som er først framme. */
function pickTrip(j, trips, now = Date.now()) {
  const left = trips.filter(t => reachable(j, t, now));
  const inTime = j.dir === 'work' ? left.filter(t => t.arr + j.after * MIN <= j.shift - j.early * MIN) : [];
  const best = inTime.at(-1) ?? left.reduce((a, b) => (!a || b.arr < a.arr ? b : a), null);
  if (!best) return null;
  const i = left.indexOf(best);
  return {
    best,
    others: j.dir === 'work' ? left.slice(Math.max(0, i - 1), i + 3).filter(t => t !== best) : left.slice(i + 1, i + 4),
    // Går snart, men bare innen rekkevidde hvis du alt har begynt å gå
    underway: trips.filter(t => t.dep >= now && !reachable(j, t, now)).slice(0, 3),
  };
}

/* ---------- Hurtiglager, så siste svar vises uten nett ---------- */
let travelCache = {}; // nøkkel → { time, shift, trips, plan }
try {
  travelCache = Object.fromEntries(Object.entries(JSON.parse(localStorage.getItem(TRAVEL_KEY)) ?? {}).filter(([, v]) => Array.isArray(v?.trips)));
} catch { /* starter tomt */ }
const travelBusy = new Set(), travelFailed = {};

async function refreshTravel(j) {
  const key = journeyKey(j), now = Date.now(), old = travelCache[key];
  // Ferske tider tett på reisen, ellers holder det med noen timer. En vakt som har startet, trenger ikke ny reise.
  const near = Math.abs(j.shift - now) < 3 * 60 * MIN && !(j.dir === 'work' && now > j.shift);
  if (travelBusy.has(key) || (old && now - old.time < (near ? MIN - 5000 : 6 * 60 * MIN)) || now - (travelFailed[key] ?? 0) < MIN - 5000) return;
  travelBusy.add(key);
  try {
    const { trips, plan } = await findTrips(j);
    travelCache[key] = { time: Date.now(), shift: j.shift, trips, plan: plan ?? old?.plan ?? null };
    travelCache = Object.fromEntries(Object.entries(travelCache).filter(([, v]) => v.shift > now - 36 * 60 * MIN)
      .sort(([, a], [, b]) => b.time - a.time).slice(0, 8));
    delete travelFailed[key];
    try { localStorage.setItem(TRAVEL_KEY, JSON.stringify(travelCache)); } catch { /* vises likevel nå */ }
  } catch { travelFailed[key] = now; }
  travelBusy.delete(key);
  refreshToday();
}
/** Planlagt avgang for en reise, eller null til den er hentet. */
function plannedTrip(j, quiet) {
  if (!quiet) refreshTravel(j);
  return travelCache[journeyKey(j)]?.plan ?? null;
}

/* ---------- Visning ---------- */
let travelOpen = false;
function legText(l) {
  if (!l.name) return `Gå til ${l.to}, ${remaining(Math.max(1, Math.round((l.arr - l.dep) / MIN)))}`;
  return `${l.name}${l.sign ? ` mot ${l.sign}` : ''} ${clock(l.dep)} fra ${l.from}${l.quay ? ` (plattform ${l.quay})` : ''}, framme ${l.to} ${clock(l.arr)}`;
}
/** Når du må gå på reisen som er aktuell nå, eller null når du trolig alt er på vei eller hjemme. */
function currentLeave(now = Date.now()) {
  const j = currentJourney(now), entry = j && travelCache[journeyKey(j)], pick = entry && pickTrip(j, entry.trips, now);
  if (!pick || pick.underway.length || (j.dir === 'home' && now > j.shift + 20 * MIN)) return null;
  const ride = pick.best.legs.find(l => l.name);
  return { work: j.dir === 'work', time: pick.best.dep - j.before * MIN, note: ride ? `${ride.name} ${clock(ride.dep)} fra ${ride.from}` : '' };
}

/** Reisen til toppkortet. «brief» er for vakter lenger fram: bare når du må gå, resten bak et trykk. */
const legIcon = l => icon(!l.name ? 'gaa' : l.name.startsWith('Buss') ? 'buss' : /^(Bane|T-bane|Trikk|Tog)/.test(l.name) ? 'bane' : '');
function travelBody(j, brief) {
  refreshTravel(j);
  const key = journeyKey(j), entry = travelCache[key], failed = !!travelFailed[key];
  if (!entry) return h('p', { class: 'muted' }, failed ? 'Får ikke kontakt med Entur. Prøver igjen om litt.' : 'Henter avganger …');

  const now = Date.now(), pick = pickTrip(j, entry.trips, now), fetched = toISO(new Date(entry.time));
  const stale = failed && h('p', { class: 'muted' }, `Uten kontakt med Entur. Tidene ble hentet ${fetched === todayISO() ? '' : `${fmt(fetched, { day: 'numeric', month: 'long' })} `}kl. ${clock(entry.time)}.`);
  if (!pick) return [h('p', {}, 'Fant ingen avganger som passer.'), stale];

  const { best, others, underway } = pick, leave = best.dep - j.before * MIN, arrive = best.arr + j.after * MIN, work = j.dir === 'work';
  // Dagen står alt på kortet, så den nevnes bare når du må gå en annen dag enn vakten
  const iso = toISO(new Date(leave)), day = iso === toISO(new Date(work ? j.shift : now)) ? '' : iso === todayISO() ? 'i dag ' : iso === addDays(todayISO(), 1) ? 'i morgen ' : `${fmt(iso, { weekday: 'long' })} `;
  const wait = Math.floor((leave - now) / MIN), soon = wait < 90, where = work ? 'hjemmefra' : 'fra jobb';
  const margin = Math.floor((j.shift - arrive) / MIN);
  const warning = !work ? '' : margin < 0 ? `${remaining(-margin)} for sent til vakten` : margin < j.early ? margin ? `Bare ${remaining(margin)} før vakten` : 'Akkurat når vakten starter' : '';
  const rides = best.legs.filter(l => l.name), late = rides.find(l => l.late > 0), legs = h('ol', {}, best.legs.map(l => h('li', { class: 'with-icon' }, legIcon(l), h('span', {}, legText(l)))));
  const target = `${work ? 'På jobb' : 'Hjemme'} ${clock(arrive)}`;
  return [
    brief ? h('p', {}, `Gå ${where} ${day}${clock(leave)}. ${target}.`) : h('div', { class: 'travel-head' },
      h('strong', {}, wait <= 0 ? 'Gå nå' : `Gå ${where} ${day}${clock(leave)}`)),
    soon ? [legs, h('p', {}, target)]
      : !brief && h('p', {}, rides.length ? `${rides[0].name} ${clock(rides[0].dep)} fra ${rides[0].from}${rides.length > 1 ? `, ${rides.length - 1} bytte${rides.length > 2 ? 'r' : ''}` : ''}. ${target}.` : `${target}.`),
    warning && h('p', { class: 'warn' }, `${warning}.`),
    underway.length > 0 && h('p', { class: 'muted' }, `Allerede på vei? Fra ${rides[0].from}: ${underway.map(t => { const l = t.legs.find(x => x.name); return `${l.name} ${clock(l.dep)}`; }).join(', ')}.`),
    late && h('p', { class: 'warn' }, `${late.name} er ${late.late} min forsinket. Tidene over er oppdatert.`),
    !brief && weatherSection(j, leave),
    stale,
    (!soon || others.length > 0) && h('details', { open: travelOpen, ontoggle: ev => { travelOpen = ev.target.open; } },
      h('summary', { 'data-focus': 'travel-more' }, soon ? 'Andre avganger' : 'Vis reisen'),
      !soon && legs,
      others.length > 0 && [!soon && h('p', { class: 'muted' }, 'Andre avganger'), h('ul', {}, others.map(t => h('li', {},
        `Gå ${clock(t.dep - j.before * MIN)} · ${t.legs.filter(l => l.name).map(l => `${l.name} ${clock(l.dep)}`).join(', ')} · ${work ? 'på jobb' : 'hjemme'} ${clock(t.arr + j.after * MIN)}`)))]),
  ];
}

/* ---------- Innstillinger ---------- */
/** Velg holdeplass med søk. set får holdeplassen, eller null når den skal endres. */
function stopSearch(label, stop, set) {
  if (stop) return h('div', { class: 'setting' }, h('span', {}, label, h('small', {}, stop.name)),
    h('button', { type: 'button', 'aria-label': `Endre ${label.toLowerCase()}`, onclick: () => set(null) }, 'Endre'));
  const results = h('div', { class: 'stops', role: 'status' });
  let timer, latest = 0;
  const search = async text => {
    const id = ++latest;
    if (text.length < 2) return results.replaceChildren();
    let content;
    try {
      const res = await fetch(`https://api.entur.io/geocoder/v1/autocomplete?${new URLSearchParams({ text, lang: 'no', size: 6, layers: 'venue' })}`, { headers: ENTUR, signal: AbortSignal.timeout(10000) });
      if (!res.ok) throw new Error();
      const found = (await res.json()).features.map(f => cleanStop({ id: f.properties.id, name: f.properties.label })).filter(Boolean);
      content = found.length ? found.map(s => h('button', { type: 'button', onclick: () => set(s) }, s.name)) : ['Fant ingen holdeplass med det navnet.'];
    } catch { content = ['Får ikke søkt nå. Sjekk at du har nett.']; }
    if (id === latest) results.replaceChildren(...content);
  };
  return h('div', { class: 'setting stop-search' }, h('label', {}, label,
    h('input', { type: 'text', autocomplete: 'off', placeholder: 'Søk etter holdeplass', onkeydown: ev => { if (ev.key === 'Enter') ev.preventDefault(); }, oninput: ev => {
      clearTimeout(timer);
      timer = setTimeout(search, 350, ev.target.value.trim());
    } })), results);
}
const stopPicker = (key, label) => stopSearch(label, state.settings.travel[key], value => { state.settings.travel[key] = value; save(); renderSettings(); });
function travelSettings() {
  const travel = state.settings.travel;
  const minutes = (key, label, hint) => h('label', { class: 'setting' }, h('span', {}, label, h('small', {}, hint)),
    h('input', { type: 'text', inputmode: 'numeric', autocomplete: 'off', value: travel[key], onchange: ev => {
      const n = Number(ev.target.value.trim() || NaN);
      if (Number.isInteger(n) && n >= 0 && n <= 120) { travel[key] = n; save(); } else toast('Skriv inn hele minutter, fra 0 til 120.');
      ev.target.value = travel[key];
    } }));
  return h('div', { class: 'group', id: 'travel-settings' },
    stopPicker('home', 'Holdeplass hjemme'),
    minutes('walkHome', 'Gangtid hjemme', 'Minutter mellom hjemmet og holdeplassen'),
    stopPicker('work', 'Holdeplass ved jobben'),
    minutes('walkWork', 'Gangtid ved jobben', 'Minutter mellom holdeplassen og jobben'),
    minutes('early', 'Framme før vakten', 'Minutter du vil ha å gå på'),
    h('p', { class: 'setting hint' }, 'Holdeplassene og tidspunktet sendes til Entur for å finne avganger, og omtrentlig posisjon til MET for å hente været. Resten blir på denne enheten.'));
}
