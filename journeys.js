'use strict';
/* Egne reiser: fra, til og tidspunkt gir avganger fra Entur, og den du velger blir en vanlig avtale.
   Bare holdeplassene og tidspunktet sendes. Navnet på reisen blir på enheten. */
const cleanRoutes = list => (Array.isArray(list) ? list : []).map(r => ({ from: cleanStop(r?.from), to: cleanStop(r?.to), walk: isMinutes(r?.walk, 240) ? r.walk : 0,
  id: idOf(r ?? {}), name: typeof r?.name === 'string' ? r.name.trim().slice(0, 60) : '' })).filter(r => r.from && r.to);
const routeName = r => r.name || `Reise til ${r.to.name.split(',')[0]}`;

const planner = document.querySelector('#planner');
let trip = null, tripSearch = 0; // det som er fylt ut, og hvilket søk som er det siste
function openPlanner(date = todayISO(), name = '') {
  const { home, walkHome } = state.settings.travel, today = todayISO();
  trip = { name, from: home, to: null, walk: home ? walkHome : 10, date: date < today ? today : date, time: date > today ? '09:00' : nowTime(), arrive: false, save: true, found: null, open: '', busy: false, error: '' };
  drawPlanner();
  planner.showModal();
  planner.scrollTop = 0;
}
const tripChanged = values => { Object.assign(trip, values, { found: null, error: '', busy: false }); tripSearch++; drawPlanner(); };

/** Endring i et felt. Skjemaet tegnes ikke på nytt, ellers ville trykket på neste knapp gått tapt. */
function tripEdited(values) {
  Object.assign(trip, values, { found: null, error: '', busy: false });
  tripSearch++;
  planner.querySelector('.trip-list')?.remove();
  planner.querySelector('.error').textContent = '';
  const button = planner.querySelector('[type=submit]');
  button.disabled = false; button.className = 'primary'; button.textContent = 'Finn avganger';
}

/** which: '' for et nytt søk, 'before' og 'after' for flere avganger rundt dem som vises. */
async function searchTrips(which = '') {
  const t = trip, id = ++tripSearch;
  const fail = text => { t.error = text; t.busy = false; drawPlanner(); };
  if (!t.from || !t.to) return fail('Velg både hvor du reiser fra og til.');
  if (t.from.id === t.to.id) return fail('Fra og til er samme holdeplass.');
  if (!isDate(t.date) || !isTime(t.time)) return fail('Velg dag og klokkeslett.');
  const old = which ? t.found : [], walk = t.walk * MIN;
  const search = which === 'before' ? { time: old[0].arr - MIN, arriveBy: true } : which === 'after' ? { time: old.at(-1).dep + MIN, arriveBy: false }
    : { time: at(t.date, t.time) + (t.arrive ? 0 : walk), arriveBy: t.arrive };
  Object.assign(t, { busy: true, error: '' });
  drawPlanner();
  try {
    // Entur ser bare noen timer fram av seg selv. Går det sjelden, letes det gjennom et helt døgn.
    const find = within => fetchTrips({ from: t.from, to: t.to }, [{ ...search, within }]);
    let trips = await find(720);
    if (!trips.length) trips = await find(1440);
    if (id !== tripSearch || t !== trip) return;
    const all = new Map([...old, ...trips].map(x => [tripKey(x), x]));
    const added = all.size - old.length;
    t.found = [...all.values()].sort((a, b) => a.dep - b.dep || a.arr - b.arr);
    t.busy = false;
    t.error = added ? '' : which ? 'Fant ikke flere avganger.' : 'Fant ingen reiser. Prøv et annet tidspunkt, eller en holdeplass i nærheten.';
    drawPlanner();
  } catch { if (id === tripSearch && t === trip) fail('Får ikke kontakt med Entur. Sjekk at du har nett, og prøv igjen.'); }
}
const tripKey = x => x.legs.map(l => `${l.name}${l.from}${l.dep}`).join('|');
const dayMark = (ms, date) => { const iso = toISO(new Date(ms)); return iso === date ? '' : ` ${fmt(iso, { weekday: 'short' }).replace('.', '')}`; };

/** Avtalen starter når du må gå, så varselet på telefonen kommer før det. */
function tripEvent(t, x) {
  const leave = x.dep - t.walk * MIN, date = toISO(new Date(leave)), end = toISO(new Date(x.arr)), next = end > date;
  const day = next ? ` ${fmt(end, { weekday: 'long' })}` : '';
  return cleanEvent({
    title: t.name.trim() || routeName({ name: '', to: t.to }), date, start: clock(leave), color: 'orange',
    end: next ? '23:59' : clock(x.arr), endsNext: end === addDays(date, 1) ? clock(x.arr) : '',
    note: [t.walk > 0 && `Gå ${clock(leave)} til ${x.legs[0].from}`, ...x.legs.map(legText), `Framme ${clock(x.arr)}${day}`,
      `Tidene er fra Entur ${fmt(todayISO(), { day: 'numeric', month: 'long' })} kl. ${nowTime()}. Sjekk dem før du drar.`].filter(Boolean).join('\n'),
  });
}
function takeTrip(x) {
  const t = trip, event = tripEvent(t, x);
  planner.close();
  select(event.date);
  change('Reisen er lagt i kalenderen', () => {
    state.events.push(event);
    if (!t.save) return;
    const same = r => r.from.id === t.from.id && r.to.id === t.to.id;
    state.routes = [...cleanRoutes([{ id: state.routes.find(same)?.id, name: t.name.trim() || state.routes.find(same)?.name, from: t.from, to: t.to, walk: t.walk }]), ...state.routes.filter(r => !same(r))].slice(0, 12);
  });
  showTab('calendar');
}
function tripOption(x) {
  const rides = x.legs.filter(l => l.name), key = tripKey(x), clash = clashText(tripEvent(trip, x));
  return h('details', { class: 'trip-option', open: trip.open === key, ontoggle: ev => { if (ev.target.open) trip.open = key; else if (trip.open === key) trip.open = ''; } },
    h('summary', {}, h('span', {}, h('strong', {}, `${clock(x.dep)}${dayMark(x.dep, trip.date)} – ${clock(x.arr)}${dayMark(x.arr, trip.date)}`),
      h('small', {}, `${remaining(Math.round((x.arr - x.dep) / MIN))}, ${rides.length > 1 ? count(rides.length - 1, 'bytte', 'bytter') : 'uten bytte'}. ${rides.map(l => l.name).join(', ')}`)), h('span', { class: 'until', 'aria-hidden': 'true' }, '›')),
    trip.walk > 0 && h('p', {}, h('strong', {}, `Gå ${clock(x.dep - trip.walk * MIN)}${dayMark(x.dep - trip.walk * MIN, trip.date)}`)),
    h('ol', {}, x.legs.map(l => h('li', { class: 'with-icon' }, legIcon(l), h('span', {}, legText(l))))),
    clash && h('p', { class: 'warn' }, clash),
    h('button', { type: 'button', class: 'primary', onclick: () => takeTrip(x) }, 'Legg i kalenderen'));
}
function drawPlanner() {
  const t = trip, top = planner.scrollTop, side = (key, label) => stopSearch(label, t[key], stop => tripChanged({ [key]: stop, name: state.routes.some(r => r.name && r.name === t.name) ? '' : t.name, ...(key === 'from' && stop && { walk: stop.id === state.settings.travel.home?.id ? state.settings.travel.walkHome : t.walk }) }));
  const choose = (arrive, text) => h('button', { type: 'button', 'aria-pressed': String(t.arrive === arrive), onclick: () => tripChanged({ arrive }) }, text);
  planner.replaceChildren(h('form', { novalidate: true, onsubmit: ev => { ev.preventDefault(); searchTrips(); } },
    h('h2', { id: 'planner-title' }, 'Planlegg reise'),
    state.routes.length > 0 && !t.to && h('div', {}, h('h3', {}, 'Lagrede reiser'), h('ul', { class: 'routes' }, state.routes.map(r => h('li', {},
      h('button', { type: 'button', onclick: () => tripChanged({ from: r.from, to: r.to, walk: r.walk, name: r.name }) }, routeName(r), h('small', {}, `${r.from.name} til ${r.to.name}`)),
      h('button', { type: 'button', class: 'danger', 'aria-label': `Glem ${routeName(r)}`, title: 'Glem', onclick: () => { state.routes = state.routes.filter(y => y.id !== r.id); save(); drawPlanner(); } }, '×'))))),
    h('div', { class: 'trip-ends' }, side('from', 'Fra'), side('to', 'Til'),
      (t.from || t.to) && h('button', { type: 'button', onclick: () => tripChanged({ from: t.to, to: t.from, name: '', walk: t.to && t.to.id === state.settings.travel.home?.id ? state.settings.travel.walkHome : 10 }) }, 'Bytt retning')),
    h('div', { class: 'view-switch', role: 'group', 'aria-label': 'Tidspunkt' }, choose(false, 'Dra etter'), choose(true, 'Framme før')),
    h('div', { class: 'row' },
      h('label', { class: 'field' }, 'Dag', h('input', { type: 'date', min: todayISO(), max: '2199-12-31', value: t.date, onchange: ev => tripEdited({ date: ev.target.value }) })),
      h('label', { class: 'field' }, 'Klokka', h('input', { type: 'time', value: t.time, onchange: ev => tripEdited({ time: ev.target.value }) }))),
    h('label', { class: 'field' }, 'Minutter å gå til holdeplassen', h('input', { type: 'text', inputmode: 'numeric', autocomplete: 'off', value: t.walk, onchange: ev => {
      const n = Number(ev.target.value.trim() || NaN);
      if (isMinutes(n, 240)) return tripEdited({ walk: n });
      ev.target.value = t.walk;
      planner.querySelector('.error').textContent = 'Skriv inn hele minutter, fra 0 til 240.';
    } })),
    h('label', { class: 'field' }, 'Navn (valgfritt)', h('input', { type: 'text', maxlength: '60', autocomplete: 'off', placeholder: 'For eksempel hjem til mamma', value: t.name, oninput: ev => { t.name = ev.target.value; } })),
    h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: t.save, onchange: ev => { t.save = ev.target.checked; } }), 'Husk reisen til neste gang'),
    h('p', { class: 'error', role: 'alert' }, t.error),
    h('div', { class: 'actions' }, h('button', { type: 'submit', class: t.found?.length ? '' : 'primary', disabled: t.busy }, t.busy ? 'Henter avganger …' : 'Finn avganger'), h('button', { type: 'button', onclick: () => planner.close() }, 'Avbryt')),
    t.found?.length > 0 && h('div', { class: 'trip-list' }, h('h3', {}, 'Avganger'),
      h('button', { type: 'button', disabled: t.busy, onclick: () => searchTrips('before') }, 'Tidligere'),
      t.found.map(tripOption),
      h('button', { type: 'button', disabled: t.busy, onclick: () => searchTrips('after') }, 'Senere')),
    h('p', { class: 'hint' }, 'Holdeplassene og tidspunktet sendes til Entur. Noen fly og ekspressbusser kan mangle. Appen kjøper ikke billetter.')));
  planner.scrollTop = top;
}
