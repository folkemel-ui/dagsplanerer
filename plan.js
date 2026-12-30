'use strict';
/* I morgen-kort om kvelden, ukesvisning i kalenderen, og flytting av gjøremål. */
const TOMORROW_FROM = '18:00';
const eventTime = e => (e.allDay ? 'Hele dagen' : `${e.start}${e.end ? `–${e.endsNext || e.end}` : ''}`);
const approxClock = p => `${p.approx ? 'ca. ' : ''}${clock(p.time)}`;

/* ---------- I morgen ---------- */
function tomorrowCard(today = todayISO(), now = nowTime()) {
  if (now < TOMORROW_FROM) return null;
  const iso = addDays(today, 1), events = eventsOn(iso), todos = todosOn(iso, today).filter(t => !t.done), { travel, routine } = state.settings;
  const shift = timedShifts(iso)[0], leave = shift && hasTravel() ? leaveFor(shift, iso) : null;
  const morning = routine.on ? morningPlan(iso) : null;
  const plan = [morning && `Stå opp ${approxClock({ time: morning.wake, approx: morning.leave?.approx && !!morning.reason })}`, leave && `gå ${approxClock(leave)}`].filter(Boolean).join(', ');

  // Været når du går, ellers midt på dagen
  const time = leave?.time ?? at(iso, '12:00');
  if (travel.home) refreshWeather(travel.home);
  const w = travel.home && forecastAt(travel.home, time), dish = dishOn(iso);
  const row = (label, ...content) => h('div', {}, h('dt', {}, label), h('dd', {}, content));
  return h('section', { class: 'tomorrow' },
    h('h2', {}, 'I morgen', h('small', {}, fmt(iso, { weekday: 'long', day: 'numeric', month: 'long' }))),
    holiday(iso) && h('p', { class: 'red' }, holiday(iso)),
    events.length ? h('ul', {}, events.map(e => h('li', {}, h('span', { class: 'swatch', color: e.color }), h('span', {}, `${eventTime(e)} `, h('strong', {}, e.title)))))
      : h('p', {}, 'Ingen avtaler.'),
    (plan || w || todos.length > 0 || dish) && h('dl', {},
      plan && row('Morgen', plan.charAt(0).toUpperCase() + plan.slice(1)),
      w && row('Vær', `${leave ? 'Når du går' : 'Midt på dagen'}: ${Math.round(w.temp) || 0}°, ${weatherText(w.code)}`, h('small', { class: 'muted' }, 'Fra MET Norge')),
      todos.length > 0 && row('Gjøremål', todos.slice(0, 3).map(t => t.text).join(', '), todos.length > 3 && ` og ${todos.length - 3} til`),
      dish && row('Middag', dish.name)),
    h('button', { type: 'button', 'data-focus': 'tomorrow-open', onclick: () => { select(iso); showTab('calendar'); } }, 'Åpne dagen'));
}

/* ---------- Ukesvisning ---------- */
/** Når du har fri en dag, regnet med reise til og fra jobb. Tidlig avgang og sen hjemkomst gir ingen fritid å vise. */
function freeText(iso) {
  if (eventsOn(iso).some(e => isShift(e) && e.allDay)) return '';
  const shifts = timedShifts(iso), night = timedShifts(addDays(iso, -1)).find(e => e.endsNext > '03:00');
  const nightHome = night && homeAfter(shiftEnd(night, addDays(iso, -1)), true);
  if (!shifts.length) return nightHome ? `Fri fra ${approxClock(nightHome)}` : 'Fri';
  const leave = leaveFor(shifts[0], iso, true), last = shifts.filter(e => e.end).at(-1);
  const home = last && !(last.endsNext > '03:00') ? homeAfter(shiftEnd(last, iso), true) : null;
  const parts = [leave.time >= at(iso, '10:00') && `til ${approxClock(leave)}`, home && home.time <= at(iso, '21:00') && `fra ${approxClock(home)}`].filter(Boolean);
  return parts.length ? `Fri ${parts.join(' og ')}` : '';
}
function weekSummary(days) {
  let count = 0, minutes = 0, sum = 0, incomplete = 0;
  for (const iso of days) for (const e of eventsOn(iso).filter(isShift)) {
    const p = shiftPay(e, iso);
    count++;
    if (p) { minutes += p.minutes; sum += p.base + p.extra; } else incomplete++;
  }
  if (!count) return 'Ingen vakter';
  return [`${count} ${count === 1 ? 'vakt' : 'vakter'}`, minutes > 0 && remaining(minutes), state.settings.pay.rate > 0 && minutes > 0 && `ca. ${kr(sum)} før skatt`,
    incomplete > 0 && `${incomplete} uten sluttid`].filter(Boolean).join(', ');
}
function weekTitle() {
  const days = weekOf(selected), year = days[6].slice(0, 4);
  const same = days[0].slice(0, 7) === days[6].slice(0, 7);
  return [`Uke ${weekNumber(days[0])}`, h('small', {}, `${fmt(days[0], same ? { day: 'numeric' } : { day: 'numeric', month: 'long' })}${same ? '' : ' '}–${same ? '' : ' '}${fmt(days[6], { day: 'numeric', month: 'long' })} ${year}`)];
}
function weekView() {
  const days = weekOf(selected), today = todayISO();
  return h('div', {},
    h('p', { class: 'muted week-sum' }, weekSummary(days)),
    h('ul', { class: 'week-list' }, days.map(iso => {
      const events = eventsOn(iso), todos = todosOn(iso).filter(t => !t.done).length, free = freeText(iso);
      return h('li', {}, h('button', { type: 'button', 'data-focus': iso, 'aria-pressed': String(iso === selected), 'aria-current': iso === today && 'date',
        class: iso === today && 'is-today', ondblclick: () => openEditor(null, iso),
        onclick: () => {
          select(iso); renderCalendar();
          if (innerWidth <= 1050) $('.day-panel').scrollIntoView({ block: 'nearest' });
        } },
        h('span', { class: `week-day${isRed(iso) ? ' red' : ''}` }, h('span', { class: 'n' }, String(parse(iso).getDate())), h('span', {}, fmt(iso, { weekday: 'short' }).replace('.', ''))),
        h('span', { class: 'week-items' },
          holiday(iso) && h('small', { class: 'red' }, holiday(iso)),
          events.map(e => h('span', { class: 'week-event' }, h('span', { class: 'swatch', color: e.color }), h('span', {}, `${eventTime(e)} `, h('strong', {}, e.title)))),
          (free || todos > 0) && h('small', { class: 'muted' }, [free, todos > 0 && `${todos} gjøremål`].filter(Boolean).join(' · ')))));
    })));
}
const viewSwitch = () => h('div', { class: 'view-switch', role: 'group', 'aria-label': 'Visning' }, [['month', 'Måned'], ['week', 'Uke']].map(([v, text]) =>
  h('button', { type: 'button', 'data-focus': `view-${v}`, 'aria-pressed': String(state.settings.calendarView === v),
    onclick: () => { state.settings.calendarView = v; save(); renderCalendar(); } }, text)));

/* ---------- Flytt gjøremål ---------- */
let movingTodo = '', movingDate = '';
function moveTodo(t, date) {
  movingTodo = '';
  change(`Flyttet til ${date === todayISO() ? 'i dag' : date === addDays(todayISO(), 1) ? 'i morgen' : fmt(date, { weekday: 'long', day: 'numeric', month: 'long' })}`,
    () => { state.todos.find(x => x.id === t.id).date = date; });
}
const moveButton = t => !t.done && h('button', { type: 'button', 'aria-label': `Flytt ${t.text}`, title: 'Flytt til en annen dag', 'aria-expanded': String(movingTodo === t.id), 'data-focus': `move-${t.id}`,
  onclick: () => { movingTodo = movingTodo === t.id ? '' : t.id; movingDate = ''; render(); } }, '→');
function movePanel(t) {
  if (t.done || movingTodo !== t.id) return null;
  const today = todayISO(), tomorrow = addDays(today, 1);
  if (!movingDate || movingDate < today) movingDate = t.date > tomorrow ? t.date : addDays(today, 2);
  return h('div', { class: 'move' },
    t.date > today && h('button', { type: 'button', 'data-focus': 'move-today', onclick: () => moveTodo(t, today) }, 'I dag'),
    t.date !== tomorrow && h('button', { type: 'button', 'data-focus': 'move-tomorrow', onclick: () => moveTodo(t, tomorrow) }, 'I morgen'),
    // Egen knapp, fordi iPhone melder fra om hver dato man blar forbi
    h('div', { class: 'pair' },
      h('input', { type: 'date', 'aria-label': 'Ny dag', min: today, max: '2199-12-31', value: movingDate, 'data-focus': 'move-date', oninput: ev => { movingDate = ev.target.value; } }),
      h('button', { type: 'button', 'data-focus': 'move-ok', onclick: () => {
        if (!isDate(movingDate) || movingDate < todayISO()) return toast('Velg en dag fra i dag og framover.');
        moveTodo(t, movingDate);
      } }, 'Flytt')));
}
