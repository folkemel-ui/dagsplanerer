'use strict';
/* Dagsrytme: når du må opp, morgenrutinen, når du bør legge deg, og alt samlet i en tidslinje. */
const cleanRoutine = r => ({
  on: r?.on === true,
  wake: isTime(r?.wake) ? r.wake : '09:00', // når ingenting krever at du står opp før
  sleep: Number.isInteger(r?.sleep) && r.sleep >= 240 && r.sleep <= 720 ? r.sleep : 480,
  steps: (Array.isArray(r?.steps) ? r.steps : [{ text: 'Dusj', minutes: 15 }, { text: 'Frokost', minutes: 20 }, { text: 'Pakke og kle på meg', minutes: 10 }])
    .filter(s => s && typeof s.text === 'string' && s.text.trim() && Number.isInteger(s.minutes) && s.minutes >= 0 && s.minutes <= 240)
    .map(s => ({ id: typeof s.id === 'string' && s.id ? s.id : newId(), text: s.text.trim(), minutes: s.minutes })),
});

/* ---------- Beregning ---------- */
const timedShifts = iso => eventsOn(iso).filter(e => isShift(e) && !e.allDay);
const hasTravel = () => !!(state.settings.travel.home && state.settings.travel.work);

/** Når du må gå til en vakt. Uten hentet reise brukes gangtid og margin, og svaret merkes som anslag. */
function leaveFor(e, iso) {
  const t = state.settings.travel, start = at(iso, e.start);
  if (!hasTravel()) return { time: start, travel: false, approx: false };
  const plan = plannedTrip(workJourney(e, iso));
  return plan ? { time: plan.dep - t.walkHome * MIN, arrive: plan.arr + t.walkWork * MIN, travel: true, approx: false }
    : { time: start - (t.walkHome + t.walkWork + t.early) * MIN, travel: true, approx: true };
}
function homeAfter(end) {
  const t = state.settings.travel;
  if (!hasTravel()) return { time: end, approx: false };
  const plan = plannedTrip(homeJourney(end));
  return plan ? { time: plan.arr + t.walkHome * MIN, approx: false } : { time: end + (t.walkHome + t.walkWork) * MIN, approx: true };
}

/** Morgenen for en dag: når du må opp, hvorfor, og når du må gå. */
function morningPlan(iso) {
  const r = state.settings.routine, total = r.steps.reduce((sum, s) => sum + s.minutes, 0) * MIN;
  const shift = timedShifts(iso)[0], leave = shift ? leaveFor(shift, iso) : null;
  // Etter en nattevakt sover du ut først
  const night = timedShifts(addDays(iso, -1)).find(e => e.endsNext > '03:00');
  const nightHome = night ? homeAfter(shiftEnd(night, addDays(iso, -1))) : null;
  let wake = nightHome ? Math.max(at(iso, r.wake), nightHome.time + r.sleep * MIN) : at(iso, r.wake), reason = '';
  const need = (time, text) => { if (time - total < wake) { wake = time - total; reason = text; } };
  const first = eventsOn(iso).find(e => !e.allDay && !isShift(e) && e.start >= '04:00' && (!nightHome || at(iso, e.start) > nightHome.time));
  if (first) need(at(iso, first.start), `For å rekke «${first.title}» ${first.start}, uten reisetid`);
  if (leave) need(leave.time, leave.travel ? `For å gå ${leave.approx ? 'ca. ' : ''}${clock(leave.time)}` : `For å være klar til vakten ${shift.start}`);
  return { wake, reason, shift, leave, nightHome, end: wake + total };
}

/** Kvelden for en dag: når du er hjemme fra siste vakt, og når du bør legge deg. */
function eveningPlan(iso) {
  const last = timedShifts(iso).filter(e => e.end).at(-1), overnight = last && last.endsNext > '03:00';
  const home = last && !overnight ? homeAfter(shiftEnd(last, iso)) : null;
  if (overnight) return { home, bed: null };
  const next = morningPlan(addDays(iso, 1)), ideal = next.wake - state.settings.routine.sleep * MIN;
  const bed = Math.max(ideal, home?.time ?? 0);
  return { home, bed, wake: next.wake, sleep: Math.round((next.wake - bed) / MIN), short: bed > ideal };
}

/* ---------- Tidslinje ---------- */
let routineOpen = null; // null = åpen mens rutinen er aktuell
const rhythmRow = (time, title, note, cls = '') => h('li', { class: `rhythm ${cls}` },
  h('span', { class: 'time' }, time), h('span', {}, h('span', { class: 'what' }, title), note && h('small', {}, note)));

/** Dagsrytmen som { time, el }, klar til å flettes med avtalene. */
function rhythmItems(iso) {
  const r = state.settings.routine;
  if (!r.on) return [];
  const now = Date.now(), m = morningPlan(iso), e = eveningPlan(iso), items = [];
  const add = (time, title, note, approx, cls) => items.push({ time, el: rhythmRow(`${approx ? 'ca. ' : ''}${clock(time)}`, title, note, `${time < now ? 'past' : ''} ${cls ?? ''}`) });
  if (m.nightHome) {
    add(m.nightHome.time, 'Hjemme fra nattevakt', '', m.nightHome.approx);
    add(m.nightHome.time, 'Legg deg', `${remaining(Math.max(0, Math.round((m.wake - m.nightHome.time) / MIN)))} søvn`, m.nightHome.approx);
  }
  add(m.wake, 'Stå opp', m.reason, m.leave?.approx && !!m.reason);
  if (r.steps.length) {
    const done = state.routineDone.date === iso ? state.routineDone.ids : [];
    const open = routineOpen ?? (now > m.wake - 60 * MIN && now < m.end + 30 * MIN);
    let time = m.wake;
    const steps = r.steps.map(s => {
      const from = clock(time);
      time += s.minutes * MIN;
      return checkRow({ text: s.text, note: `${from}, ${s.minutes} min`, checked: done.includes(s.id), focus: `step-${s.id}`,
        toggle: on => { state.routineDone = { date: iso, ids: done.filter(id => id !== s.id).concat(on ? s.id : []) }; } });
    });
    const left = r.steps.filter(s => !done.includes(s.id)).length;
    items.push({ time: m.wake + 1, el: h('li', { class: `routine ${m.end < now ? 'past' : ''}` },
      h('details', { open },
        h('summary', { 'data-focus': 'routine', onclick: ev => { routineOpen = !ev.currentTarget.parentElement.open; } },
          h('span', {}, 'Morgenrutine'), h('small', {}, `ferdig ${clock(m.end)}${left ? '' : ', alt er gjort'}`)),
        h('ul', {}, steps))) });
  }
  if (m.leave?.travel) add(m.leave.time, 'Gå til jobb', m.leave.approx ? 'Reisen er ikke hentet, så tiden er et anslag' : `På jobb ${clock(m.leave.arrive)}`, m.leave.approx);
  if (e.home && hasTravel()) add(e.home.time, 'Hjemme', e.home.approx ? 'Reisen er ikke hentet, så tiden er et anslag' : '', e.home.approx);
  if (e.bed) add(e.bed, 'Legg deg', `${remaining(Math.max(0, e.sleep))} søvn, opp ${clock(e.wake)}${e.short ? '. Mindre søvn enn du ønsker' : ''}`, e.short && e.home?.approx, e.short ? 'short' : '');
  return items;
}

/* ---------- Innstillinger ---------- */
function routineSettings() {
  const r = state.settings.routine;
  const minutes = (value, label, onset) => h('input', { type: 'text', inputmode: 'numeric', autocomplete: 'off', class: 'min', 'aria-label': label, value,
    onchange: ev => {
      const n = Number(ev.target.value.trim() || NaN);
      if (Number.isInteger(n) && n >= 0 && n <= 240) onset(n); else { toast('Skriv inn hele minutter, fra 0 til 240.'); ev.target.value = value; }
    } });
  const redraw = () => { save(); renderSettings(); };
  const text = h('input', { type: 'text', maxlength: '100', placeholder: 'Nytt steg', 'aria-label': 'Nytt steg', autocomplete: 'off' });
  const length = h('input', { type: 'text', inputmode: 'numeric', autocomplete: 'off', class: 'min', 'aria-label': 'Minutter', value: '10' });
  const total = r.steps.reduce((sum, s) => sum + s.minutes, 0);
  return h('div', { class: 'group', id: 'routine-settings' },
    h('label', { class: 'setting' }, h('span', {}, 'Vis dagsrytme på I dag', h('small', {}, 'Når du må opp, morgenrutine og når du bør legge deg')),
      h('input', { type: 'checkbox', checked: r.on, onchange: ev => { r.on = ev.target.checked; redraw(); } })),
    r.on && [
      h('label', { class: 'setting' }, h('span', {}, 'Stå opp senest', h('small', {}, 'Brukes på fridager og før sene vakter. Må du opp tidligere, regner appen det ut.')),
        h('input', { type: 'time', class: 'fit', value: r.wake, onchange: ev => { if (isTime(ev.target.value)) { r.wake = ev.target.value; save(); } else ev.target.value = r.wake; } })),
      h('label', { class: 'setting' }, h('span', {}, 'Ønsket søvn'),
        h('select', { onchange: ev => { r.sleep = Number(ev.target.value); save(); } },
          [...Array(9)].map((_, i) => 360 + i * 30).map(n => h('option', { value: n, selected: n === r.sleep }, remaining(n))))),
      h('div', { class: 'setting' }, h('span', {}, 'Morgenrutine', h('small', {}, `${remaining(total) || '0 min'} til sammen`))),
      r.steps.map((s, i) => h('div', { class: 'setting step' }, h('span', {}, s.text),
        minutes(s.minutes, `Minutter til ${s.text}`, n => { s.minutes = n; redraw(); }), h('span', { class: 'unit' }, 'min'),
        h('button', { type: 'button', 'aria-label': `Flytt ${s.text} opp`, title: 'Flytt opp', disabled: i === 0,
          onclick: () => { r.steps.splice(i - 1, 0, ...r.steps.splice(i, 1)); redraw(); } }, '↑'),
        h('button', { type: 'button', class: 'danger', 'aria-label': `Fjern ${s.text}`, title: 'Fjern',
          onclick: () => change('Steget er fjernet', () => { state.settings.routine.steps = state.settings.routine.steps.filter(x => x.id !== s.id); }) }, '×'))),
      h('form', { class: 'setting step', onsubmit: ev => {
        ev.preventDefault();
        const n = Number(length.value.trim() || NaN);
        if (!text.value.trim()) return text.focus();
        if (!Number.isInteger(n) || n < 0 || n > 240) { toast('Skriv inn hele minutter, fra 0 til 240.'); return length.focus(); }
        r.steps.push({ id: newId(), text: text.value.trim(), minutes: n });
        redraw();
        $('#routine-settings form input').focus();
      } }, text, length, h('span', { class: 'unit' }, 'min'), h('button', { type: 'submit' }, 'Legg til')),
    ]);
}
