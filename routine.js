'use strict';
/* Dagsrytme: morgen- og kveldsrutine, måltider, ledig tid og leggetid, samlet i en tidslinje. */
const DAY_TYPES = { early: 'Tidligvakt', late: 'Senvakt', free: 'Fridag' };
const MEAL_ANCHORS = { clock: 'Fast klokkeslett', leave: 'Før du går', shift: 'Ut i vakten', home: 'Etter at du er hjemme' };
const isMinutes = (n, max = 240) => Number.isInteger(n) && n >= 0 && n <= max;

const cleanSteps = list => (Array.isArray(list) ? list : [])
  .filter(s => s && typeof s.text === 'string' && s.text.trim() && isMinutes(s.minutes))
  .map(s => ({ id: typeof s.id === 'string' && s.id ? s.id : newId(), text: s.text.trim(), minutes: s.minutes }));
const cleanMeals = list => (Array.isArray(list) ? list : [])
  .filter(m => m && typeof m.text === 'string' && m.text.trim())
  .map(m => ({
    id: typeof m.id === 'string' && m.id ? m.id : newId(), text: m.text.trim(),
    days: m.days === 'all' || Object.hasOwn(DAY_TYPES, m.days) ? m.days : 'all',
    anchor: Object.hasOwn(MEAL_ANCHORS, m.anchor) ? m.anchor : 'clock',
    time: isTime(m.time) ? m.time : '17:00', minutes: isMinutes(m.minutes, 720) ? m.minutes : 60,
  }));
const cleanRoutine = r => ({
  on: r?.on === true,
  wake: isTime(r?.wake) ? r.wake : '09:00', // når ingenting krever at du står opp før
  sleep: isMinutes(r?.sleep, 720) && r.sleep >= 240 ? r.sleep : 480,
  steps: cleanSteps(r?.steps ?? [{ text: 'Dusj', minutes: 15 }, { text: 'Frokost', minutes: 20 }, { text: 'Pakke og kle på meg', minutes: 10 }]),
  split: r?.split === true, // egne morgenrutiner for hver type dag
  lateFrom: isTime(r?.lateFrom) ? r.lateFrom : '12:00',
  early: cleanSteps(r?.early), late: cleanSteps(r?.late), free: cleanSteps(r?.free),
  evening: cleanSteps(r?.evening),
  meals: cleanMeals(r?.meals),
  ready: isMinutes(r?.ready) ? r.ready : 15, // gjøre seg klar rett før avgang
  showFree: r?.showFree !== false,
  soft: r?.soft !== false, // legg deg litt før kvelden før en kort natt eller en tidligvakt
});
const SUGGESTED_EVENING = [{ text: 'Legge fram klær', minutes: 5 }, { text: 'Lage matpakke', minutes: 10 }, { text: 'Pusse tenner', minutes: 5 }, { text: 'Lade telefonen', minutes: 0 }];
const SUGGESTED_MEALS = [
  { text: 'Matpakke', days: 'early', anchor: 'shift', minutes: 180 },
  { text: 'Middag', days: 'early', anchor: 'home', minutes: 45 },
  { text: 'Middag', days: 'late', anchor: 'leave', minutes: 75 },
  { text: 'Matpakke', days: 'late', anchor: 'shift', minutes: 240 },
  { text: 'Lunsj', days: 'free', anchor: 'clock', time: '13:00' },
  { text: 'Middag', days: 'free', anchor: 'clock', time: '17:00' },
];

/* ---------- Beregning ---------- */
const timedShifts = iso => eventsOn(iso).filter(e => isShift(e) && !e.allDay);
const hasTravel = () => !!(state.settings.travel.home && state.settings.travel.work);
const sumMinutes = steps => steps.reduce((sum, s) => sum + s.minutes, 0) * MIN;
function dayType(iso) {
  const shift = timedShifts(iso)[0];
  return !shift ? 'free' : shift.start < state.settings.routine.lateFrom ? 'early' : 'late';
}
const morningSteps = iso => { const r = state.settings.routine; return r.split ? r[dayType(iso)] : r.steps; };

/* «quiet» bruker bare reiser som alt er hentet, så dager lenger fram ikke gir mange oppslag. */
/** Når du må gå til en vakt. Uten hentet reise brukes gangtid og margin, og svaret merkes som anslag. */
function leaveFor(e, iso, quiet) {
  const t = state.settings.travel, start = at(iso, e.start);
  if (!hasTravel()) return { time: start, travel: false, approx: false };
  const plan = plannedTrip(workJourney(e, iso), quiet);
  return plan ? { time: plan.dep - t.walkHome * MIN, arrive: plan.arr + t.walkWork * MIN, travel: true, approx: false }
    : { time: start - (t.walkHome + t.walkWork + t.early) * MIN, travel: true, approx: true };
}
function homeAfter(end, quiet) {
  const t = state.settings.travel;
  if (!hasTravel()) return { time: end, approx: false };
  const plan = plannedTrip(homeJourney(end), quiet);
  return plan ? { time: plan.arr + t.walkHome * MIN, approx: false } : { time: end + (t.walkHome + t.walkWork) * MIN, approx: true };
}

/** Morgenen for en dag: når du må opp, hvorfor, og når du må gå. */
function morningPlan(iso, quiet) {
  const r = state.settings.routine, steps = morningSteps(iso), total = sumMinutes(steps);
  const shift = timedShifts(iso)[0], leave = shift ? leaveFor(shift, iso, quiet) : null;
  // Etter en nattevakt sover du ut først
  const night = timedShifts(addDays(iso, -1)).find(e => e.endsNext > '03:00');
  const nightHome = night ? homeAfter(shiftEnd(night, addDays(iso, -1)), quiet) : null;
  let wake = nightHome ? Math.max(at(iso, r.wake), nightHome.time + r.sleep * MIN) : at(iso, r.wake), reason = '', note = '';
  const need = (time, why, text) => { if (time - total < wake) { wake = time - total; reason = why; note = text; } }; // bare det som ikke alt ses i tidslinjen, får en merknad
  const first = eventsOn(iso).find(e => !e.allDay && !isShift(e) && e.start >= '04:00' && (!nightHome || at(iso, e.start) > nightHome.time));
  if (first) need(at(iso, first.start), 'event', `Før ${first.title}, uten reisetid`);
  if (leave) need(leave.time, 'shift', '');
  const end = wake + total, ready = leave && r.ready > 0 && leave.time - r.ready * MIN >= end ? leave.time - r.ready * MIN : null;
  return { wake, reason, note, shift, leave, nightHome, steps, end, ready };
}

/** Kvelden for en dag: når du er hjemme fra siste vakt, kveldsrutinen, og når du bør legge deg. */
function eveningBase(iso, quiet) {
  const r = state.settings.routine, total = sumMinutes(r.evening);
  const last = timedShifts(iso).filter(e => e.end).at(-1), overnight = !!last && last.endsNext > '03:00';
  const home = last && !overnight ? homeAfter(shiftEnd(last, iso), quiet) : null;
  if (overnight) return { home, bed: null };
  const next = morningPlan(addDays(iso, 1), quiet), ideal = next.wake - r.sleep * MIN;
  const bed = Math.max(ideal, home ? home.time + total : 0);
  return { home, last, start: bed - total, bed, wake: next.wake, sleep: Math.round((next.wake - bed) / MIN), short: bed > ideal };
}

/** Kvelden, med leggetiden flyttet inntil en time fram når neste natt blir kort eller neste kveld må starte mye tidligere. */
function eveningPlan(iso, quiet) {
  const plan = eveningBase(iso, quiet), r = state.settings.routine;
  if (!r.soft || !plan.bed || plan.short) return plan;
  const next = eveningBase(addDays(iso, 1), quiet);
  if (!next.bed) return plan;
  const lost = next.short ? r.sleep - next.sleep : 0;
  const jump = (plan.bed - at(iso, '00:00') - (next.wake - r.sleep * MIN - at(addDays(iso, 1), '00:00'))) / MIN;
  const wanted = lost >= 30 ? lost : jump >= 90 ? jump / 2 : 0, total = plan.bed - plan.start;
  const bed = Math.max(plan.bed - Math.min(60, Math.round(wanted / 5) * 5) * MIN, plan.home ? plan.home.time + total : 0);
  const earlier = Math.round((plan.bed - bed) / MIN);
  if (earlier < 15) return plan;
  return { ...plan, bed, start: bed - total, sleep: plan.sleep + earlier, earlier, why: lost >= 30 ? 'neste natt blir kort' : 'du må tidligere i seng i morgen' };
}

function mealTimes(iso, m, e) {
  const type = dayType(iso), start = m.shift ? at(iso, m.shift.start) : null, end = m.shift?.end ? shiftEnd(m.shift, iso) : null;
  return state.settings.routine.meals.filter(x => (x.days === 'all' || x.days === type) && !(/middag/i.test(x.text) && menuOn(iso)?.plan === 'away')).map(x => {
    const ms = x.minutes * MIN;
    const time = x.anchor === 'clock' ? at(iso, x.time) : x.anchor === 'leave' ? m.leave && m.leave.time - ms
      : x.anchor === 'shift' ? start && start + ms : e.home && e.home.time + ms;
    if (!time || (x.anchor === 'shift' && end && time >= end)) return null;
    // Middagen må lages først, og etter en vakt kan du ikke begynne før du er hjemme
    const cook = /middag/i.test(x.text) ? (dishOn(iso)?.minutes ?? 0) * MIN : 0;
    if (cook && x.anchor === 'home') return { text: x.text, time: Math.max(time, e.home.time + cook), cook, approx: e.home.approx };
    return { text: x.text, cook, time: Math.max(time, m.wake), approx: (x.anchor === 'leave' && m.leave.approx) || (x.anchor === 'home' && e.home.approx) };
  }).filter(Boolean);
}

/** Ledige perioder på minst «shortest» minutter mellom morgenrutinen og kvelden. «skip» er et gjøremål som ikke skal telle med. */
function freeTime(iso, m, e, meals, shortest = 60, skip = '') {
  const busy = [];
  const add = (from, to, label) => busy.push({ from, to, label });
  for (const ev of eventsOn(iso)) if (!ev.allDay) add(at(iso, ev.start), ev.end ? shiftEnd(ev, iso) : at(iso, ev.start) + 60 * MIN, ev.title);
  for (const t of plannedTodos(iso)) if (t.id !== skip) add(at(iso, t.time), at(iso, t.time) + (t.minutes || 30) * MIN, t.text);
  if (m.leave) add(m.ready ?? m.leave.time, at(iso, m.shift.start), m.ready ? 'du må gjøre deg klar' : m.leave.travel ? 'du må gå' : m.shift.title);
  if (e.home) add(shiftEnd(e.last, iso), e.home.time, 'du er hjemme');
  for (const x of meals) add(Math.max(x.time - (x.cook ?? 0), m.wake), x.time + 30 * MIN, x.cook ? 'du skal lage middag' : x.text.toLowerCase());
  add(e.bed ? e.start : at(addDays(iso, 1), '00:00'), Infinity, !e.bed ? 'dagen er over' : e.start < e.bed ? 'kveldsrutinen' : 'du bør legge deg');
  busy.sort((a, b) => a.from - b.from);
  const gaps = [];
  let from = m.end;
  for (const b of busy) {
    if (b.from - from >= shortest * MIN) gaps.push({ from, to: b.from, label: b.label });
    from = Math.max(from, b.to);
  }
  return gaps;
}

/** Netter den neste uka med minst en halvtime mindre søvn enn ønsket. Kvelden i dag står alt i tidslinjen. */
function shortNights(today = todayISO()) {
  if (!state.settings.routine.on) return [];
  return [1, 2, 3, 4, 5, 6].map(n => addDays(today, n)).map(iso => ({ iso, ...eveningPlan(iso, true) }))
    .filter(e => e.home && e.short && state.settings.routine.sleep - e.sleep >= 30);
}

/* ---------- Tidslinje ---------- */
const routineOpen = { morning: null, evening: null }; // null = åpen mens rutinen er aktuell
const rhythmRow = (time, title, note, cls = '', name = '') => h('li', { class: `rhythm ${cls}` },
  h('span', { class: 'time' }, time), h('span', { class: 'icon-slot' }, icon(name)), h('span', {}, h('span', { class: 'what' }, title), note && h('small', {}, note)));

function routineRow(kind, title, steps, start, iso, now) {
  const done = state.routineDone.date === iso ? state.routineDone.ids : [], end = start + sumMinutes(steps);
  let time = start;
  const rows = steps.map(s => {
    const from = clock(time);
    time += s.minutes * MIN;
    return checkRow({ text: s.text, note: s.minutes ? `${from}, ${s.minutes} min` : from, checked: done.includes(s.id), focus: `step-${s.id}`,
      toggle: on => { state.routineDone = ticked(state.routineDone, iso, s.id, on); if (kind === 'morning') learnStep(steps, s.id, on); } });
  });
  return h('li', { class: `routine ${end < now ? 'past' : ''}` },
    h('details', { open: routineOpen[kind] ?? (now > start - 60 * MIN && now < end + 30 * MIN) },
      h('summary', { 'data-focus': `routine-${kind}`, onclick: ev => { routineOpen[kind] = !ev.currentTarget.parentElement.open; } },
        icon(kind === 'morning' ? 'morgenrutine' : 'kveldsrutine'), h('span', {}, title), h('small', {}, `${clock(start)}–${clock(end)}${steps.every(s => done.includes(s.id)) ? ', alt er gjort' : ''}`)),
      h('ul', {}, rows)));
}

/** Dagsrytmen som { time, el }, klar til å flettes med avtalene. */
function rhythmItems(iso, now = Date.now()) {
  const r = state.settings.routine;
  if (!r.on) return [];
  const m = morningPlan(iso), e = eveningPlan(iso), meals = mealTimes(iso, m, e), items = [];
  const add = (time, title, note, approx, name, cls, label = title) => items.push({ time, label, approx, el: rhythmRow(`${approx ? 'ca. ' : ''}${clock(time)}`, title, note, `${time < now ? 'past' : ''} ${cls ?? ''}`, name) });
  const addEvening = (plan, day) => {
    if (plan.home && hasTravel()) add(plan.home.time, 'Hjemme', '', plan.home.approx, 'hjemme', '', '');
    const thaw = thawFor(addDays(day, 1));
    if (thaw) add(plan.bed ? plan.start : Math.max(at(day, '20:00'), plan.home?.time ?? 0), thaw.text, `Til ${thaw.dish} i morgen`, false, '', 'meal');
    if (!plan.bed) return;
    if (r.evening.length) items.push({ time: plan.start + 1, label: 'Kveldsrutine', el: routineRow('evening', 'Kveldsrutine', r.evening, plan.start, day, now) });
    add(plan.bed + 2, 'Legg deg', `${remaining(Math.max(0, plan.sleep))} søvn, opp ${clock(plan.wake)}${plan.earlier ? `. ${remaining(plan.earlier)} før vanlig, fordi ${plan.why}` : ''}`, plan.short && plan.home?.approx, 'legg-deg', plan.short ? 'short' : '');
  };

  // Rett etter midnatt hører kvelden fortsatt til dagen før
  const yesterday = addDays(iso, -1), midnight = at(iso, '00:00');
  if (now < at(iso, '06:00')) {
    const late = eveningPlan(yesterday);
    if (late.bed > midnight && now < late.bed + 60 * MIN) addEvening(late, yesterday);
  }
  if (m.nightHome) {
    add(m.nightHome.time, 'Hjemme fra nattevakt', '', m.nightHome.approx, 'hjemme', '', '');
    add(m.nightHome.time, 'Legg deg', `${remaining(Math.max(0, Math.round((m.wake - m.nightHome.time) / MIN)))} søvn`, m.nightHome.approx, 'legg-deg');
  }
  add(m.wake, 'Stå opp', m.note, m.leave?.approx && !!m.reason, 'staa-opp');
  if (m.steps.length) items.push({ time: m.wake + 1, el: routineRow('morning', r.split ? `Morgenrutine, ${DAY_TYPES[dayType(iso)].toLowerCase()}` : 'Morgenrutine', m.steps, m.wake, iso, now) });
  if (m.ready) add(m.ready, 'Gjør deg klar', '', m.leave.approx, 'gjoer-deg-klar');
  if (m.leave?.travel) add(m.leave.time, 'Gå til jobb', m.leave.approx ? '' : `På jobb ${clock(m.leave.arrive)}`, m.leave.approx, 'gaa', '', 'Gå hjemmefra');
  const atWork = time => timedShifts(iso).some(s => time >= at(iso, s.start) && (!s.end || time < shiftEnd(s, iso)));
  for (const x of meals) {
    const start = Math.max(x.time - (x.cook ?? 0), m.wake);
    if (x.cook && x.time - start >= 5 * MIN && !atWork(start)) add(start + 2, 'Start middagen', dishLink(iso, 'cook', `, ${remaining(dishOn(iso).minutes)}`), x.approx, 'maaltid', 'meal');
  }
  for (const x of meals) add(x.time + 3, x.text, /middag/i.test(x.text) ? dishLink(iso, 'dinner') : /matpakke/i.test(x.text) && mealPick('lunch')?.name, x.approx, /matpakke/i.test(x.text) ? 'matpakke' : 'maaltid', 'meal');
  if (r.showFree) for (const g of freeTime(iso, m, e, meals)) {
    if (g.to - now < 15 * MIN) continue;
    const current = g.from <= now, from = current ? now : g.from, length = remaining(Math.ceil((g.to - from) / MIN));
    items.push({ time: from + 4, el: rhythmRow(current ? '' : clock(from), Number.isFinite(g.to) ? `Ledig til ${clock(g.to)}, ${length}` : 'Ledig resten av dagen', '', 'free') });
  }
  addEvening(e, iso);
  return items;
}
function shortNightNotes() {
  return shortNights().slice(0, 2).map(e => h('p', { class: 'short-night' },
    h('strong', {}, `Kort natt til ${fmt(addDays(e.iso, 1), { weekday: 'long' })}.`),
    ` Hjemme ca. ${clock(e.home.time)}, opp ca. ${clock(e.wake)}. Det gir rundt ${remaining(Math.max(0, Math.round(e.sleep / 5) * 5))} søvn.`));
}

/* ---------- Innstillinger ---------- */
let routineTab = 'early';
function minuteInput(value, label, onset, max = 240) {
  return h('input', { type: 'text', inputmode: 'numeric', autocomplete: 'off', class: 'min', 'aria-label': label, value,
    onchange: ev => {
      const n = Number(ev.target.value.trim() || NaN);
      if (isMinutes(n, max)) onset(n); else { toast(`Skriv inn hele minutter, fra 0 til ${max}.`); ev.target.value = value; }
    } });
}
/** Rediger én liste med steg. «key» er navnet på listen i state.settings.routine. */
function stepEditor(key) {
  const list = state.settings.routine[key], redraw = () => { save(); renderSettings(); };
  const text = h('input', { type: 'text', maxlength: '100', placeholder: 'Nytt steg', 'aria-label': 'Nytt steg', autocomplete: 'off' });
  const length = h('input', { type: 'text', inputmode: 'numeric', autocomplete: 'off', class: 'min', 'aria-label': 'Minutter', value: '10' });
  return [
    list.map((s, i) => h('div', { class: 'setting step' }, h('span', {}, s.text),
      minuteInput(s.minutes, `Minutter til ${s.text}`, n => { s.minutes = n; redraw(); }), h('span', { class: 'unit' }, 'min'),
      h('button', { type: 'button', 'aria-label': `Flytt ${s.text} opp`, title: 'Flytt opp', disabled: i === 0,
        onclick: () => { list.splice(i - 1, 0, ...list.splice(i, 1)); redraw(); } }, '↑'),
      h('button', { type: 'button', class: 'danger', 'aria-label': `Fjern ${s.text}`, title: 'Fjern',
        onclick: () => change('Steget er fjernet', () => { state.settings.routine[key] = state.settings.routine[key].filter(x => x.id !== s.id); }) }, '×'))),
    h('form', { class: 'setting step', 'data-list': key, onsubmit: ev => {
      ev.preventDefault();
      const n = Number(length.value.trim() || NaN);
      if (!text.value.trim()) return text.focus();
      if (!isMinutes(n)) { toast('Skriv inn hele minutter, fra 0 til 240.'); return length.focus(); }
      list.push({ id: newId(), text: text.value.trim(), minutes: n });
      redraw();
      $(`#settings form[data-list="${key}"] input`).focus();
    } }, text, length, h('span', { class: 'unit' }, 'min'), h('button', { type: 'submit' }, 'Legg til')),
  ];
}
let openMeal = '';
function mealEditor() {
  const r = state.settings.routine, redraw = () => { save(); renderSettings(); };
  const pick = (x, key, options, label) => h('label', { class: 'field' }, label, h('select', { onchange: ev => { x[key] = ev.target.value; redraw(); } },
    Object.entries(options).map(([v, t]) => h('option', { value: v, selected: v === x[key] }, t))));
  const when = x => ({ clock: `kl. ${x.time}`, leave: `${remaining(x.minutes) || '0 min'} før du går`, shift: `${remaining(x.minutes) || '0 min'} ut i vakten`, home: `${remaining(x.minutes) || '0 min'} etter at du er hjemme` })[x.anchor];
  return h('div', { class: 'group', id: 'meal-settings' },
    h('p', { class: 'setting hint' }, 'Vises i tidslinjen på dagene de gjelder, når dagsrytmen er på. Frokost kan ligge i morgenrutinen.'),
    r.meals.map(x => h('details', { class: 'setting dish', open: x.id === openMeal, ontoggle: ev => { if (ev.target.open) openMeal = x.id; else if (openMeal === x.id) openMeal = ''; } },
      h('summary', {}, h('span', {}, x.text), h('small', {}, `${x.days === 'all' ? 'Alle dager' : DAY_TYPES[x.days]}, ${when(x)}`)),
      h('label', { class: 'field' }, 'Navn', h('input', { type: 'text', maxlength: '60', value: x.text, autocomplete: 'off',
        onchange: ev => { if (ev.target.value.trim()) { x.text = ev.target.value.trim(); redraw(); } else ev.target.value = x.text; } })),
      pick(x, 'days', { all: 'Alle dager', ...DAY_TYPES }, 'Dager'),
      pick(x, 'anchor', MEAL_ANCHORS, 'Når'),
      h('label', { class: 'field' }, x.anchor === 'clock' ? 'Klokkeslett' : 'Minutter', x.anchor === 'clock'
        ? h('input', { type: 'time', value: x.time, onchange: ev => { if (isTime(ev.target.value)) { x.time = ev.target.value; save(); } else ev.target.value = x.time; } })
        : minuteInput(x.minutes, 'Minutter', n => { x.minutes = n; redraw(); }, 720)),
      h('button', { type: 'button', class: 'danger',
        onclick: () => change('Måltidet er fjernet', () => { state.settings.routine.meals = state.settings.routine.meals.filter(y => y.id !== x.id); }) }, 'Fjern måltidet'))),
    h('div', { class: 'setting' },
      h('button', { type: 'button', onclick: () => { const [meal] = cleanMeals([{ text: 'Måltid' }]); r.meals.push(meal); openMeal = meal.id; redraw(); } }, 'Nytt måltid'),
      !r.meals.length && h('button', { type: 'button', onclick: () => { r.meals = cleanMeals(SUGGESTED_MEALS); redraw(); } }, 'Bruk forslag til måltider')));
}
const routineTime = (r, key, label, hint) => h('label', { class: 'setting' }, h('span', {}, label, h('small', {}, hint)),
    h('input', { type: 'time', class: 'fit', value: r[key], onchange: ev => { if (isTime(ev.target.value)) { r[key] = ev.target.value; save(); } else ev.target.value = r[key]; } }));
const routineToggle = (r, key, label, hint, after) => h('label', { class: 'setting' }, h('span', {}, label, hint && h('small', {}, hint)),
    h('input', { type: 'checkbox', checked: r[key], onchange: ev => { r[key] = ev.target.checked; after?.(); save(); renderSettings(); } }));
function routineSettings() {
  const r = state.settings.routine;
  return h('div', { class: 'group', id: 'routine-settings' },
    routineToggle(r, 'on', 'Vis dagsrytme på I dag', 'Når du må opp, rutiner, måltider og når du bør legge deg'),
    r.on && [
      routineTime(r, 'wake', 'Stå opp senest', 'Brukes på fridager og før sene vakter. Må du opp tidligere, regner appen det ut.'),
      h('label', { class: 'setting' }, h('span', {}, 'Ønsket søvn'),
        h('select', { onchange: ev => { r.sleep = Number(ev.target.value); save(); } },
          [...Array(9)].map((_, i) => 360 + i * 30).map(n => h('option', { value: n, selected: n === r.sleep }, remaining(n))))),
      h('label', { class: 'setting' }, h('span', {}, 'Gjøre deg klar', h('small', {}, 'Minutter rett før du går')), minuteInput(r.ready, 'Minutter til å gjøre deg klar', n => { r.ready = n; save(); })),
      routineToggle(r, 'soft', 'Mykere overgang til tidligvakt', 'Foreslår leggetid inntil en time før, kvelden før en kort natt eller en tidlig kveld'),
      routineToggle(r, 'showFree', 'Vis ledig tid', 'Perioder på minst en time'),
    ]);
}
function stepSettings() {
  const r = state.settings.routine, list = r.split ? routineTab : 'steps';
  const heading = (text, steps) => h('div', { class: 'setting' }, h('span', {}, h('strong', {}, text), h('small', {}, `${remaining(sumMinutes(steps) / MIN) || '0 min'} til sammen`)));
  return [
    !r.on && h('p', { class: 'muted list-hint' }, 'Rutinene vises når du slår på dagsrytmen.'),
    h('div', { class: 'group' },
      routineToggle(r, 'split', 'Egne morgenrutiner', 'Én for tidligvakt, én for senvakt og én for fridager', () => {
        // Start med den felles rutinen, så ingen begynner tom
        if (r.split && !r.early.length && !r.late.length && !r.free.length) for (const k of Object.keys(DAY_TYPES)) r[k] = cleanSteps(r.steps.map(({ text, minutes }) => ({ text, minutes })));
      }),
      r.split && routineTime(r, 'lateFrom', 'Senvakt starter fra', 'Vakter før dette regnes som tidligvakt'),
      r.split && h('label', { class: 'setting' }, h('span', {}, 'Rutine du endrer'),
        h('select', { onchange: ev => { routineTab = ev.target.value; renderSettings(); } },
          Object.entries(DAY_TYPES).map(([k, t]) => h('option', { value: k, selected: k === routineTab }, t)))),
      heading(r.split ? `Morgenrutine, ${DAY_TYPES[routineTab].toLowerCase()}` : 'Morgenrutine', r[list]), stepEditor(list)),
    h('div', { class: 'group' },
      heading('Kveldsrutine', r.evening), stepEditor('evening'),
      !r.evening.length && h('div', { class: 'setting' }, h('button', { type: 'button', onclick: () => { r.evening = cleanSteps(SUGGESTED_EVENING); save(); renderSettings(); } }, 'Bruk forslag til kveldsrutine'))),
  ];
}
