'use strict';
/* Det appen sier fra om selv: avtaler som krasjer med vakt eller reise, og et tilbakeblikk på søndag. */

/* ---------- Kollisjoner ---------- */
const spanOf = (e, day) => { const from = at(day, e.start); return { from, to: e.end ? shiftEnd(e, day) : from }; };
/**
 * Hva en avtale krasjer med en dag, som korte setninger uten punktum.
 * «card» gir bare det som skal stå på avtalens eget kort, så samme krasj ikke nevnes på begge.
 */
function clashesOn(x, iso, { quiet = true, card = false } = {}) {
  if (x.allDay) return [];
  const a = spanOf(x, iso), mine = isShift(x), found = [];
  for (const day of [addDays(iso, -1), iso, addDays(iso, 1)]) for (const o of eventsOn(day)) {
    if (o.allDay || o.id === x.id) continue;
    const b = spanOf(o, day), shift = isShift(o);
    if (card && mine && !shift) continue;
    if (card && mine === shift && (b.from > a.from || (b.from === a.from && o.id > x.id))) continue;
    if (a.from === b.from || (a.from < b.to && b.from < a.to)) { found.push(`Krasjer med ${o.title} ${eventTime(o)}`); continue; }
    if (mine === shift || !hasTravel()) continue;
    // Den ene er en vakt: rekker du den andre før du må gå, eller etter at du er hjemme?
    const work = mine ? { e: x, day: iso, ...a } : { e: o, day, ...b }, other = mine ? b : a;
    if (other.from < work.from) {
      const leave = leaveFor(work.e, work.day, quiet);
      if (other.to > leave.time) found.push(`Du må gå til jobb ${approxClock(leave)}${mine ? `, men har ${o.title} ${eventTime(o)}` : ''}`);
    } else if (work.e.end) {
      const home = homeAfter(work.to, quiet);
      if (other.from < home.time) found.push(`Du er ikke hjemme før ${approxClock(home)}${mine ? `, men har ${o.title} ${eventTime(o)}` : ''}`);
    }
  }
  return found;
}
/** Merknaden på et avtalekort. Dager som er over, får ingen. */
const clashNote = (e, iso) => (iso < todayISO() ? '' : clashesOn(e, iso, { card: true }).map(text => `${text}.`).join(' '));

/** Teksten i skjemaet. For en serie sjekkes de neste åtte ukene, og den første dagen nevnes. */
function clashText(event, today = todayISO()) {
  if (event.repeat === 'none') {
    if (event.date < today) return '';
    return clashesOn(event, event.date, { quiet: event.date > addDays(today, 7) }).map(text => `${text}.`).join(' ');
  }
  const from = event.date > today ? event.date : today, days = [];
  for (let n = 0; n < 56; n++) {
    const iso = addDays(from, n), found = occursOn(event, iso) ? clashesOn(event, iso) : [];
    if (found.length) days.push({ iso, text: found[0] });
  }
  if (!days.length) return '';
  const more = days.length - 1;
  return `${capital(fmt(days[0].iso, { weekday: 'long', day: 'numeric', month: 'long' }))}: ${days[0].text}.${more ? ` Det krasjer også ${more} ${more === 1 ? 'dag' : 'dager'} til de neste ukene.` : ''}`;
}
const capital = text => text && text[0].toUpperCase() + text.slice(1);

/* ---------- Ukeoppsummering på søndag ---------- */
const listed = words => (words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} og ${words.at(-1)}`);
function weekReview(today = todayISO(), now = nowTime()) {
  if (parse(today).getDay() !== 0 || now < '12:00') return null;
  const { habits, routine } = state.settings, week = weekOf(today), next = weekOf(addDays(today, 1));
  const long = iso => fmt(iso, { weekday: 'long' }), hasShift = iso => eventsOn(iso).some(isShift);
  const row = (label, content) => content && content.length > 0 && h('div', {}, h('dt', {}, label), h('dd', {}, content));

  const nights = routine.on ? week.map(iso => eveningPlan(iso, true)).filter(e => e.bed) : [];
  const sleep = nights.length && Math.round(nights.reduce((sum, e) => sum + Math.max(0, e.sleep), 0) / nights.length / 5) * 5;
  const done = state.todos.filter(t => week.includes(t.done)).length;

  const free = next.filter(iso => !hasShift(iso)), busy = free.length < 7;
  const mornings = routine.on ? next.map(iso => ({ iso, ...morningPlan(iso, true) })).filter(m => m.reason) : [];
  const early = mornings.reduce((a, b) => (!a || b.wake - at(b.iso, '00:00') < a.wake - at(a.iso, '00:00') ? b : a), null);
  const notes = next.flatMap(iso => [
    holiday(iso) && `${capital(long(iso))}: ${holiday(iso)}.`,
    ...eventsOn(iso).map(e => { const text = clashNote(e, iso); return text && `${capital(long(iso))}, ${e.title}: ${text}`; }),
  ]).filter(Boolean);
  const waiting = state.todos.filter(t => !t.done && next.includes(t.date)).length;

  return h('section', { class: 'travel', 'aria-label': 'Ukeoppsummering' },
    h('div', { class: 'tomorrow' }, h('strong', {}, 'Denne uka'), h('dl', {},
      row('Jobb', weekSummary(week)),
      row('Søvn', sleep > 0 && `Rundt ${remaining(sleep)} per natt etter planen`),
      row('Vaner', habits.map(x => h('div', {}, `${x.text}: ${habitCount(x.id, week)} av ${x.goal}${habitCount(x.id, week) >= x.goal ? ', målet er nådd' : ''}`))),
      row('Gjøremål', done > 0 && `${done} gjort`),
      row('Mat', spentWeek(today) > 0 && `Handlet for ${kr(spentWeek(today))}`))),
    h('div', { class: 'tomorrow' }, h('strong', {}, 'Neste uke'), h('dl', {},
      row('Jobb', weekSummary(next)),
      row('Fri', busy && capital(listed(free.map(long)) || 'ingen dager')),
      row('Tidligst opp', early && `${capital(long(early.iso))} ${approxClock({ time: early.wake, approx: early.reason === 'shift' && early.leave?.approx })}`),
      row('Gjøremål', waiting > 0 && `${waiting} planlagt`),
      row('Merk deg', notes.map(text => h('div', {}, text)))),
      h('button', { type: 'button', class: 'review-open', 'data-focus': 'review-open', onclick: () => { state.settings.calendarView = 'week'; save(); select(next[0]); showTab('calendar'); } }, 'Se neste uke')));
}

/* ---------- Forslag til når ---------- */
const plannedTodos = iso => state.todos.filter(t => t.date === iso && t.time && !t.done);
/** Ledige perioder som passer til noe som tar «minutes», innenfor vanlige tider på dagen. */
function freeSlots(iso, minutes, { from = '08:00', to = '21:00', now = Date.now(), skip = '' } = {}) {
  const shifts = eventsOn(iso).filter(isShift), open = shifts.find(e => !e.allDay && !e.end), quarter = 15 * MIN;
  if (shifts.some(e => e.allDay)) return [];
  const m = morningPlan(iso, true), e = eveningPlan(iso, true);
  const first = Math.max(at(iso, from), now + 10 * MIN), last = Math.min(at(iso, to), open ? leaveFor(open, iso, true).time : Infinity); // uten sluttid vet vi ikke når du er ferdig
  return freeTime(iso, m, e, mealTimes(iso, m, e), minutes, skip)
    .map(g => ({ from: Math.ceil(Math.max(g.from, first) / quarter) * quarter, to: Math.min(g.to, last) }))
    .filter(g => g.to - g.from >= minutes * MIN);
}
/** Inntil tre forslag den neste uka: to i dag, ellers ett per dag. */
function suggestTimes(t, today = todayISO(), now = Date.now()) {
  const start = t.date > today ? t.date : today, found = [];
  for (let n = 0; n < 7 && found.length < 3; n++) {
    const iso = addDays(start, n);
    for (const g of freeSlots(iso, t.minutes || 30, { now, skip: t.id }).slice(0, iso === today ? 2 : 1)) found.push({ iso, time: clock(g.from) });
  }
  return found.slice(0, 3);
}
function planFields(t) {
  const set = (text, values) => { movingTodo = ''; change(text, () => { Object.assign(state.todos.find(x => x.id === t.id), values); }); };
  const slots = suggestTimes(t);
  return h('div', { class: 'slots' },
    h('label', {}, 'Tar omtrent', h('select', { 'data-focus': 'todo-minutes', onpointerdown: () => { dishPickedAt = Date.now(); },
      onchange: ev => { dishPickedAt = 0; t.minutes = Number(ev.target.value); save(); render(); } },
      h('option', { value: 0 }, 'Ikke valgt'), TODO_MINUTES.map(n => h('option', { value: n, selected: n === t.minutes }, remaining(n))))),
    h('small', {}, slots.length ? 'Da har du ledig tid:' : 'Fant ingen ledig tid den neste uka.'),
    slots.map(s => h('button', { type: 'button', 'data-focus': `slot-${s.iso}-${s.time}`, onclick: () => set(`Planlagt ${dayName(s.iso)} kl. ${s.time}`, { ...movedTo(t, s.iso), time: s.time }) },
      `${capital(dayName(s.iso))} ${s.time}`)),
    t.time && h('button', { type: 'button', 'data-focus': 'slot-clear', onclick: () => set('Klokkeslettet er fjernet', { time: '' }) }, 'Fjern klokkeslett'));
}
/** Gjøremål med klokkeslett, til tidslinjen på I dag. */
const todoItems = iso => plannedTodos(iso).map(t => {
  const time = at(iso, t.time), past = time + (t.minutes || 30) * MIN < Date.now();
  return { time: time + 5, label: t.text, el: h('li', { class: `rhythm ${past ? 'past' : ''}` },
    h('span', { class: 'time' }, t.time),
    h('span', { class: 'icon-slot' }, h('input', { type: 'checkbox', 'aria-label': `${t.text} er gjort`, 'data-focus': `plan-${t.id}`,
      onchange: ev => { finishTodo(t, ev.target.checked); save(); ev.target.closest('li').classList.toggle('done', ev.target.checked); settle(); } })),
    h('span', {}, h('span', { class: 'what text' }, t.text), t.minutes > 0 && h('small', {}, remaining(t.minutes)))) };
});

/* ---------- Handledag ---------- */
/** Når butikkene regnes som åpne. Søn- og helligdager er stengt. */
const shopsClose = iso => (isRed(iso) ? null : iso.endsWith('-12-24') ? '13:00' : iso.endsWith('-12-31') ? '15:00' : parse(iso).getDay() === 6 ? '18:00' : '21:00');
function shoppingPlan(today = todayISO(), now = Date.now()) {
  const open = shoppingItems().filter(x => !x.done), own = state.food.extra.filter(x => !x.done);
  if (!open.length && !own.length && !state.food.pantry.some(p => p.out)) return null;
  const planned = state.todos.find(t => !t.done && t.date >= today && t.text.trim().toLowerCase() === 'handle');
  if (planned) return { planned };
  const need = open.flatMap(x => x.left.map(u => u.iso)).filter(Boolean).sort()[0];
  const dish = need && dishOn(need).name, options = [];
  for (let iso = today; iso <= (need ?? addDays(today, 6)); iso = addDays(iso, 1)) {
    const close = shopsClose(iso), to = iso === need && close > '16:00' ? '16:00' : close; // samme dag må du rekke å lage maten
    const slot = close && freeSlots(iso, 60, { from: '09:00', to, now })[0];
    if (slot) options.push({ iso, slot, work: eventsOn(iso).some(isShift) });
  }
  return { need, dish, ...(options.find(x => !x.work) ?? options[0]) }; // helst en fridag, ellers den første dagen med tid
}
function shoppingNote() {
  const p = shoppingPlan();
  if (!p) return null;
  if (p.planned) return h('div', { class: 'shop-note' }, `Handling er planlagt ${dayName(p.planned.date)}${p.planned.time ? ` kl. ${p.planned.time}` : ''}.`);
  const meal = p.need && `${p.dish} ${dayName(p.need)}`;
  if (!p.slot) return h('div', { class: 'shop-note warn' }, p.need ? `Du mangler varer til ${meal}, men appen finner ikke ledig tid til å handle før det.` : 'Appen finner ikke ledig tid til å handle den neste uka.');
  return h('div', { class: 'shop-note' },
    h('p', {}, h('strong', {}, `Handle ${dayName(p.iso)} mellom ${clock(p.slot.from)} og ${clock(p.slot.to)}.`), meal && ` Da har du varene til ${meal}.`),
    h('button', { type: 'button', 'data-focus': 'shop-plan', onclick: () => change(`Handling er lagt inn ${dayName(p.iso)}`, () => {
      state.todos.push(cleanTodo({ text: 'Handle', date: p.iso, time: clock(p.slot.from), minutes: 60 }));
    }) }, 'Legg inn som gjøremål'));
}
