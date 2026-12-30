'use strict';
/* Avtaler over i iPhone-kalenderen, så telefonen kan varsle. En snarvei på telefonen får teksten direkte,
   tømmer kalenderen «Dagsplanerer» framover og legger inn alt på nytt. Ingenting sendes ut på nettet. */
const SHORTCUT = 'Dagsplanerer', CAL_DAYS = 30;
const CAL_PARTS = {
  events: ['Vakter og avtaler', 'Heldagsavtaler legges kl. 09:00'],
  birthdays: ['Bursdager og gaver', 'På dagen og to uker før, kl. 09:00'],
  packing: ['Pakking til tur', 'Kvelden før avreise, kl. 18:00'],
  leave: ['Når du må gå til jobb', 'Reisetiden er et anslag til avgangene er hentet'],
  todos: ['Gjøremål med klokkeslett', ''],
  cook: ['Start middagen', 'Følger ukemenyen og dagsrytmen'],
  bed: ['Når du bør legge deg', 'Følger dagsrytmen'],
};
const cleanCalendar = c => ({
  parts: Object.fromEntries(Object.keys(CAL_PARTS).map(k => [k, typeof c?.parts?.[k] === 'boolean' ? c.parts[k] : !['cook', 'bed'].includes(k)])),
  until: Number.isFinite(c?.until) ? c.until : 0, // hvor langt fram som ble sendt sist, 0 når det aldri er gjort
  sent: cleanTexts(c?.sent), // det faste som ble sendt sist, for å se om noe er endret
});
const localStamp = ms => `${toISO(new Date(ms))} ${clock(ms)}`;

/** Alt som skal i kalenderen den neste måneden, sortert på tid. «fixed» er det som bare endres når du endrer det. */
function calendarItems(now = Date.now()) {
  const { parts } = state.calendar, today = toISO(new Date(now)), items = [], routine = state.settings.routine.on;
  const add = (title, start, end, fixed) => { if (start > now) items.push({ title, start, end: Math.max(end, start + 5 * MIN), fixed }); };
  for (let n = 0; n < CAL_DAYS; n++) {
    const iso = addDays(today, n);
    if (parts.birthdays) for (const title of birthdayAlerts(iso)) add(title, at(iso, '09:00'), at(iso, '09:30'), true);
    if (parts.events) for (const e of eventsOn(iso)) {
      if (e.birthday) continue;
      const start = at(iso, e.allDay ? '09:00' : e.start);
      add(e.allDay ? `${e.title} (hele dagen)` : e.title, start, e.end ? shiftEnd(e, iso) : start + 30 * MIN, true);
    }
    if (parts.packing) for (const x of tripsNow(today)) if (addDays(x.date, -1) === iso) add(`Pakk til tur: ${x.name}`, at(iso, '18:00'), at(iso, '18:30'), true);
    if (parts.leave && hasTravel()) for (const e of timedShifts(iso).slice(0, 1)) {
      const leave = leaveFor(e, iso, true);
      add(`Gå til jobb${leave.approx ? ' (ca.)' : ''}`, leave.time, leave.time + 5 * MIN);
    }
    if (parts.todos) for (const t of plannedTodos(iso)) add(t.text, at(iso, t.time), at(iso, t.time) + (t.minutes || 30) * MIN, true);
    if (!routine || !(parts.cook || parts.bed)) continue;
    const e = eveningPlan(iso, true);
    if (parts.cook) for (const x of mealTimes(iso, morningPlan(iso, true), e)) if (x.cook) add(`Start middagen: ${dishOn(iso).name}`, x.time - x.cook, x.time);
    if (parts.bed && e.bed) add('Legg deg', e.bed, e.bed + 5 * MIN);
  }
  return items.sort((a, b) => a.start - b.start);
}
/** Én linje per hendelse, så snarveien kan dele teksten og lese hver linje som en ordbok. */
const shortcutUrl = items => `shortcuts://run-shortcut?name=${encodeURIComponent(SHORTCUT)}&input=text&text=${encodeURIComponent(items.map(x =>
  JSON.stringify({ tittel: x.title, start: localStamp(x.start), slutt: localStamp(x.end) })).join('\n'))}`;
const calendarKey = x => `${x.start}|${x.end}|${x.title}`;

/** Hvorfor kalenderen på telefonen bør oppdateres, ellers tomt. Tider som regnes ut på nytt hele tiden, teller ikke. */
function calendarStale(now = Date.now()) {
  const { until, sent } = state.calendar;
  if (!until) return '';
  const fixed = calendarItems(now).filter(x => x.fixed && x.start < until).map(calendarKey), before = sent.filter(k => Number(k.split('|')[0]) > now && Number(k.split('|')[0]) < until);
  if (fixed.length !== before.length || fixed.some(k => !before.includes(k))) return 'Noe er endret siden du sist oppdaterte iPhone-kalenderen.';
  return until - now < 10 * 24 * 60 * MIN ? `iPhone-kalenderen er bare fylt ut til ${fmt(toISO(new Date(until)), { day: 'numeric', month: 'long' })}.` : '';
}
function sendCalendar() {
  const now = Date.now(), items = calendarItems(now);
  if (!items.length) return toast('Det er ingenting å sende den neste måneden.');
  state.calendar.until = at(addDays(toISO(new Date(now)), CAL_DAYS), '00:00');
  state.calendar.sent = items.filter(x => x.fixed).map(calendarKey);
  if (!save()) return;
  location.href = shortcutUrl(items);
  render();
}
/** Påminnelsen på I dag. Vises først når du har tatt kalenderen i bruk. */
function calendarNote() {
  const why = calendarStale();
  return why && h('div', { class: 'shop-note' }, h('p', {}, why), h('button', { type: 'button', 'data-focus': 'calendar-send', onclick: sendCalendar }, 'Oppdater kalenderen'));
}

const CAL_GUIDE = [
  ['Del opp teksten', 'Legg til handlingen «Del tekst». Den skal dele Snarvei-inndata ved nye linjer. Dra den opp, så den står rett under «Motta».'],
  ['Gjenta for hver linje', 'Legg til «Gjenta hver enkelt» (kan også hete «Repeter hver enkelt»), og la den bruke den delte teksten. Dra den opp under «Del tekst».'],
  ['Flytt inn det du har', 'Dra «Hent ordbok fra» og så «Legg til» inn mellom starten og slutten på gjentakelsen.'],
  ['Bytt inndata', 'I «Hent ordbok fra» bytter du Snarvei-inndata med Gjenta objekt. «Legg til» skal være som før.'],
  ['Prøv', 'Trykk Ferdig, og så «Oppdater kalenderen» her. Nå skal alle hendelsene komme. Gjør dette bare én gang før neste steg, ellers får du dobbelt opp.'],
  ['Finn det gamle', 'Legg til «Finn kalenderhendelser», og dra den øverst, rett under «Motta». Legg til to filtre: Kalender er Dagsplanerer, og Startdato er i de neste 60 dagene. Slå av grensen for antall hvis den er på.'],
  ['Slett det gamle', 'Sjekk først at filteret på kalenderen Dagsplanerer står der. Uten det kan også dine egne avtaler bli slettet. Legg så til handlingen som fjerner hendelser, rett under, og la den bruke det den fant.'],
];
function calendarSettings() {
  const { calendar } = state, items = calendarItems(), why = calendarStale();
  return [
    h('div', { class: 'group' },
      h('div', { class: 'setting' }, h('span', {}, 'iPhone-kalenderen', h('small', { class: why ? 'warn' : '' }, why || (calendar.until ? 'Er oppdatert.' : 'Er ikke tatt i bruk ennå.'))),
        h('button', { type: 'button', class: 'primary', 'data-focus': 'calendar-send', onclick: sendCalendar }, 'Oppdater kalenderen')),
      h('p', { class: 'setting hint' }, `${count(items.length, 'hendelse', 'hendelser')} de neste ${CAL_DAYS} dagene. Du må trykke på knappen når noe er endret. Appen sier fra på I dag når det trengs.`)),
    h('h2', {}, 'Dette tas med'),
    h('div', { class: 'group' }, Object.entries(CAL_PARTS).map(([k, [label, hint]]) => routineToggle(calendar.parts, k, label, hint, () => {}))),
    h('h2', {}, 'Sett opp snarveien'),
    h('div', { class: 'group' },
      h('p', { class: 'setting hint' }, 'Du bygger videre på snarveien Dagsplanerer som du alt har laget. Du gjør dette bare én gang.'),
      h('ol', { class: 'setting guide' }, CAL_GUIDE.map(([title, text]) => h('li', {}, h('strong', {}, `${title}. `), text)))),
  ];
}
