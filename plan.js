'use strict';
/* I morgen-kort om kvelden, ukesvisning i kalenderen, og flytting av gjøremål. */
const TOMORROW_FROM = '18:00';
const eventTime = e => (e.allDay ? 'Hele dagen' : `${e.start}${e.end ? `–${e.endsNext || e.end}` : ''}`);
const approxClock = p => `${p.approx ? 'ca. ' : ''}${clock(p.time)}`;

/* ---------- Det neste du skal ---------- */
/** Første ting som ikke har begynt, stort øverst. «items» er dagens tidslinje, sortert på tid. */
/** Hilsen etter klokka, og hvor lenge du har fri. */
function greeting(iso, now = Date.now()) {
  const hour = new Date(now).getHours(), { name } = state.settings, evening = hour >= 18;
  const shifts = [addDays(iso, -1), iso].flatMap(day => timedShifts(day).map(e => ({ start: at(day, e.start), end: e.end ? shiftEnd(e, day) : null })));
  const working = shifts.some(s => s.start <= now && now < s.end), events = eventsOn(iso), timed = events.filter(e => !e.allDay);
  const next = timed.filter(e => at(iso, e.start) > now).sort((a, b) => a.start.localeCompare(b.start))[0];
  const busy = timed.some(e => at(iso, e.start) <= now && (!e.end || now < shiftEnd(e, iso)));
  let status = '';
  if (working) status = 'God vakt!';
  else if (busy) status = '';
  else if (next) {
    const until = isShift(next) ? leaveFor(next, iso, true) : { time: at(iso, next.start) };
    if (until.time > now) status = `Du har fri til ${approxClock(until)}.`;
  } else if (shifts.some(s => s.end > at(iso, '00:00') && s.end <= now)) status = 'Du er ferdig på jobb for i dag.';
  else if (evening) status = 'Kvelden er fri.';
  else if (timed.length) status = 'Resten av dagen er fri.';
  else if (!events.length) status = 'Du har fri i dag.';
  if (!status && !name) return null;
  const hello = hour >= 5 && hour < 10 ? 'God morgen' : evening ? 'God kveld' : 'Hei';
  return h('p', { class: 'greeting' }, `${hello}${name && `, ${name}`}. ${status}`.trim());
}

function nextUp(items, iso, now = Date.now()) {
  const leave = currentLeave(now), near = leave && leave.time < at(addDays(iso, 1), '04:00');
  const list = items.filter(x => x.label && x.time > now && !(near && leave.work && x.label === 'Gå hjemmefra'));
  if (near) list.push({ time: Math.max(leave.time, now), label: leave.work ? 'Gå hjemmefra' : 'Gå fra jobb', note: leave.note });
  const next = list.reduce((a, b) => (!a || b.time < a.time ? b : a), null);
  const nowText = clock(now), current = eventsOn(iso).find(e => !e.allDay && e.end && e.start <= nowText && nowText < e.end);
  if (!next && !current) return null;
  const wait = next && Math.ceil((next.time - now) / MIN), soon = wait <= 180;
  const running = current && `${current.title} til ${current.endsNext || current.end}`;
  if (!next) return h('section', { class: 'next-up' }, h('small', {}, 'Nå'), h('p', {}, running));
  return h('section', { class: 'next-up' },
    h('small', {}, running ? `Nå: ${running}. Neste:` : 'Neste'),
    h('p', {}, wait <= 0 ? 'Gå nå' : `${next.label} ${soon ? `om ${next.approx ? 'ca. ' : ''}${remaining(wait)}` : `kl. ${approxClock(next)}`}`),
    (soon || next.note) && h('small', {}, [soon && `Kl. ${approxClock(next)}`, next.note].filter(Boolean).join(', ')),
    // Den siste timen krymper linjen mot null
    wait > 0 && wait <= 60 && h('div', { class: 'countdown', 'aria-hidden': 'true' }, h('span', { style: `width:${(wait / 60 * 100).toFixed(1)}%` })));
}

/* ---------- Dagen som en stripe ---------- */
/** Dagen fra midnatt til midnatt som felt { kind, from, to }. Senere felt ligger oppå tidligere. */
function dayParts(iso) {
  const r = state.settings.routine, before = addDays(iso, -1), from = at(iso, '00:00'), to = at(addDays(iso, 1), '00:00'), parts = [];
  const add = (kind, start, end, extra) => {
    const a = Math.max(start, from), b = Math.min(end, to);
    if (b > a) parts.push({ kind, from: a, to: b, ...extra });
  };
  if (r.on) {
    const m = morningPlan(iso), e = eveningPlan(iso), late = eveningPlan(before, true);
    if (m.nightHome) add('sleep', m.nightHome.time, m.wake); else add('sleep', late.bed ?? from, m.wake);
    if (late.bed) add('routine', late.start, late.bed);
    add('routine', m.wake, m.end);
    if (e.bed) { add('routine', e.start, e.bed); add('sleep', e.bed, to); }
  }
  for (const day of [before, iso]) for (const e of eventsOn(day)) {
    if (e.allDay) continue;
    const start = at(day, e.start), end = e.end ? shiftEnd(e, day) : start + 60 * MIN;
    if (isShift(e) && hasTravel()) {
      add('travel', leaveFor(e, day, true).time, start);
      if (e.end) add('travel', end, homeAfter(end, true).time);
    }
    add(isShift(e) ? 'work' : 'event', start, end, { color: e.color, title: e.title });
  }
  for (const t of plannedTodos(iso)) add('event', at(iso, t.time), at(iso, t.time) + (t.minutes || 30) * MIN, { color: 'accent', title: t.text });
  return parts;
}
const PART_NAMES = { sleep: 'Søvn', routine: 'Rutiner', travel: 'Reise', work: 'Jobb' };
function dayStripe(iso, now = Date.now()) {
  const parts = dayParts(iso);
  if (!parts.length) return null;
  const from = at(iso, '00:00'), length = at(addDays(iso, 1), '00:00') - from, percent = ms => `${((ms - from) / length * 100).toFixed(2)}%`;
  const legend = new Map(parts.map(p => [p.kind === 'event' ? p.title : PART_NAMES[p.kind], p]));
  const swatch = p => ({ class: `swatch p-${p.kind}`, color: p.color });
  const label = parts.toSorted((a, b) => a.from - b.from).map(p => `${p.title ?? PART_NAMES[p.kind]} ${clock(p.from)} til ${clock(p.to)}`).join(', ');
  return h('div', { class: 'day-stripe' },
    h('div', { class: 'stripe', role: 'img', 'aria-label': `Dagen: ${label}` },
      parts.map(p => h('span', { class: `part p-${p.kind}`, style: `left:${percent(p.from)};width:${((p.to - p.from) / length * 100).toFixed(2)}%`, color: p.color })),
      h('span', { class: 'stripe-now', style: `left:${percent(now)}` })),
    h('div', { class: 'stripe-hours', 'aria-hidden': 'true' }, ['06', '12', '18'].map(t => h('span', { style: `left:${percent(at(iso, `${t}:00`))}` }, t))),
    h('ul', { class: 'stripe-legend', 'aria-hidden': 'true' }, [...legend].map(([name, p]) => h('li', {}, h('span', swatch(p)), name))));
}

/* ---------- Toppkortet på I dag ---------- */
const openDay = iso => { select(iso); showTab('calendar'); };
const cardLink = (focus, iso, small, title, aside) => h('button', { type: 'button', class: 'card-link', 'data-focus': focus, onclick: () => openDay(iso) },
  h('span', {}, h('small', {}, small), h('strong', { class: 'cap' }, title)), aside && h('span', { class: 'until' }, aside));

function shiftLink({ event: e, iso, days }) {
  const day = days === 0 ? 'I dag' : days === 1 ? 'I morgen' : fmt(iso, days < 7 ? { weekday: 'long' } : { weekday: 'long', day: 'numeric', month: 'long' });
  const until = days === 0 ? (e.allDay ? '' : `Om ${remaining(toMin(e.start) - toMin(nowTime()))}`) : days === 1 ? '' : `Om ${days} dager`;
  return cardLink('next-shift', iso, 'Neste vakt', `${day}${e.allDay ? '' : ` ${eventTime(e)}`}`, until);
}
/** Morgendagen, med reisen når det er vakt og reisen er satt opp. */
function tomorrowPart(iso, j) {
  const events = eventsOn(iso), todos = todosOn(iso).filter(t => !t.done), { travel, routine } = state.settings;
  const shift = timedShifts(iso)[0], leave = shift && hasTravel() ? leaveFor(shift, iso) : null, morning = routine.on ? morningPlan(iso) : null;
  const up = morning && `Stå opp ${approxClock({ time: morning.wake, approx: morning.leave?.approx && !!morning.reason })}`;
  if (!j && travel.home) refreshWeather(travel.home);
  const w = !j && travel.home && forecastAt(travel.home, leave?.time ?? at(iso, '12:00')), dish = menuOn(iso);
  const row = (label, ...content) => h('div', {}, h('dt', {}, label), h('dd', {}, content));
  return h('div', { class: 'tomorrow' },
    cardLink('tomorrow-open', iso, 'I morgen', fmt(iso, { weekday: 'long', day: 'numeric', month: 'long' })),
    holiday(iso) && h('p', { class: 'red' }, holiday(iso)),
    events.length ? h('ul', {}, events.map(e => h('li', {}, h('span', { class: 'swatch', color: e.color }), h('span', {}, `${eventTime(e)} `, h('strong', {}, e.title)))))
      : h('p', {}, 'Ingen avtaler.'),
    j && travelBody(j),
    (up || w || todos.length > 0 || dish) && h('dl', {},
      up && row('Morgen', up),
      w && row('Vær', h('span', { class: 'with-icon' }, weatherIcon(w), h('span', {}, `${weatherShort(w)} ${leave ? 'når du går' : 'midt på dagen'}`)), h('small', { class: 'muted' }, 'Fra MET Norge')),
      todos.length > 0 && row('Gjøremål', todos.slice(0, 3).map(t => (t.time ? `${t.time} ${t.text}` : t.text)).join(', '), todos.length > 3 && ` og ${todos.length - 3} til`),
      dish && row('Middag', dishLink(iso, 'tomorrow-dish')),
      thawFor(iso) && row('I kveld', `${thawFor(iso).text}.`)));
}
/** Ett kort med reisen hjem, neste vakt og, om kvelden, morgendagen. */
function topCard(today = todayISO(), now = nowTime()) {
  const j = currentJourney(), next = nextShift(), evening = now >= TOMORROW_FROM;
  const work = j?.dir === 'work' && next && !next.event.allDay && at(next.iso, next.event.start) === j.shift ? j : null;
  const nextTomorrow = evening && next?.days === 1;
  const nextPart = next && !nextTomorrow && h('div', {}, shiftLink(next), work && travelBody(work, next.days > 0));
  const parts = [
    j?.dir === 'home' && h('div', {}, h('small', { class: 'muted' }, 'Reis hjem'), travelBody(j)),
    next?.days === 0 && nextPart,
    walkPart(),
    evening && tomorrowPart(addDays(today, 1), nextTomorrow ? work : null),
    next?.days !== 0 && nextPart,
  ].filter(Boolean);
  return parts.length > 0 && h('section', { class: 'travel', 'aria-label': 'Det neste' }, parts);
}

/* ---------- Listene, kort fortalt på I dag ---------- */
function listSummary(iso) {
  const todos = todosOn(iso).filter(t => !t.done), { habits } = state.settings, left = habits.filter(x => !habitDone(x.id, iso)), dish = menuOn(iso);
  const names = list => list.slice(0, 3).join(', ') + (list.length > 3 ? ` og ${list.length - 3} til` : '');
  const inTimeline = state.settings.routine.on && mealTimes(iso, morningPlan(iso), eveningPlan(iso)).some(m => /middag/i.test(m.text));
  const row = (view, title, text, count, open = () => openList(view)) => h('li', {}, h('button', { type: 'button', 'data-focus': `list-${view}`, onclick: open },
    h('span', {}, h('strong', {}, title), h('small', {}, text)), h('span', { class: 'until' }, count || '›')));
  return h('ul', { class: 'link-list' },
    row('todos', 'Gjøremål', todos.length ? names(todos.map(t => t.text)) : 'Ingenting igjen i dag', todos.length),
    habits.length > 0 && row('habits', 'Vaner', left.length ? names(left.map(x => x.text)) : 'Alt er gjort i dag', left.length),
    dish && !inTimeline && row('menu', 'Middag', dish.name, '', dish.dish || dish.from ? () => openRecipe((dish.dish ?? dish.from).id, dish.dish && iso) : undefined));
}

/* ---------- Fane: Lister ---------- */
const LIST_VIEWS = { todos: 'Gjøremål', shopping: 'Handle', menu: 'Ukemeny', habits: 'Vaner' };
function openList(view) { state.settings.listView = view; save(); showTab('lists'); }
function renderLists() {
  const active = document.activeElement, focus = $('#lists').contains(active) && active.dataset.focus, iso = todayISO(), view = state.settings.listView;
  const sections = { todos: () => [todoSection(iso), tripSection(true)].filter(Boolean), shopping: () => [shoppingSection(), budgetSection()], menu: menuSection, habits: () => habitSection(iso) };
  $('#lists').replaceChildren(
    h('h1', {}, 'Lister'),
    h('div', { class: 'view-switch', role: 'group', 'aria-label': 'Liste' }, Object.entries(LIST_VIEWS).map(([v, text]) =>
      h('button', { type: 'button', 'data-focus': `view-${v}`, 'aria-pressed': String(v === view), onclick: () => { openList(v); } }, text))),
    ...[sections[view]()].flat());
  if (focus) $('#lists').querySelector(`[data-focus="${focus}"]`)?.focus({ preventScroll: true });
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
    () => { const x = state.todos.find(x => x.id === t.id); Object.assign(x, movedTo(x, date), { time: '' }); });
}
const todoMenuButton = t => h('button', { type: 'button', 'aria-label': `Flytt eller slett ${t.text}`, title: 'Flytt eller slett', 'aria-expanded': String(movingTodo === t.id), 'data-focus': `move-${t.id}`,
  onclick: () => { movingTodo = movingTodo === t.id ? '' : t.id; movingDate = ''; render(); appear(document.querySelector(`#${tab} .move`)); } }, '⋯');
function todoMenu(t) {
  if (movingTodo !== t.id) return null;
  const today = todayISO(), tomorrow = addDays(today, 1);
  if (!movingDate || movingDate < today) movingDate = t.date > tomorrow ? t.date : addDays(today, 2);
  return h('div', { class: 'move' },
    !t.done && planFields(t),
    !t.done && [
      t.date > today && h('button', { type: 'button', 'data-focus': 'move-today', onclick: () => moveTodo(t, today) }, 'Flytt til i dag'),
      t.date !== tomorrow && h('button', { type: 'button', 'data-focus': 'move-tomorrow', onclick: () => moveTodo(t, tomorrow) }, 'Flytt til i morgen'),
      // Egen knapp, fordi iPhone melder fra om hver dato man blar forbi
      h('div', { class: 'pair' },
        h('input', { type: 'date', 'aria-label': 'Ny dag', min: today, max: '2199-12-31', value: movingDate, 'data-focus': 'move-date', oninput: ev => { movingDate = ev.target.value; } }),
        h('button', { type: 'button', 'data-focus': 'move-ok', onclick: () => {
          if (!isDate(movingDate) || movingDate < todayISO()) return toast('Velg en dag fra i dag og framover.');
          moveTodo(t, movingDate);
        } }, 'Flytt')),
    ],
    h('button', { type: 'button', class: 'danger', 'data-focus': 'move-delete', onclick: () => {
      movingTodo = '';
      change('Gjøremålet er slettet', () => { state.todos = state.todos.filter(x => x.id !== t.id); });
    } }, 'Slett'));
}
