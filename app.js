'use strict';

/* ---------- Datoer (lokale, som 'ÅÅÅÅ-MM-DD') ---------- */
const pad = n => String(n).padStart(2, '0');
const toISO = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parse = iso => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (iso, n) => { const d = parse(iso); d.setDate(d.getDate() + n); return toISO(d); };
const todayISO = () => toISO(new Date());
const nowTime = () => { const d = new Date(); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const toMin = t => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
const fromMin = m => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
const fmt = (iso, opts) => parse(iso).toLocaleDateString('nb-NO', opts);
const mondayOf = iso => addDays(iso, -((parse(iso).getDay() + 6) % 7));

function weekNumber(iso) {
  const thursday = parse(addDays(mondayOf(iso), 3));
  const jan1 = new Date(thursday.getFullYear(), 0, 1);
  return 1 + Math.floor(Math.round((thursday - jan1) / 864e5) / 7);
}

const holidayCache = {};
function holidays(year) {
  if (holidayCache[year]) return holidayCache[year];
  // Første påskedag, gregoriansk (Meeus/Jones/Butcher)
  const a = year % 19, b = Math.floor(year / 100), c = year % 100;
  const h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const x = h + l - 7 * m + 114;
  const easter = `${year}-${pad(Math.floor(x / 31))}-${pad((x % 31) + 1)}`;
  const map = {
    [`${year}-01-01`]: 'Første nyttårsdag',
    [`${year}-05-01`]: 'Arbeidernes dag',
    [`${year}-05-17`]: 'Grunnlovsdagen',
    [`${year}-12-25`]: 'Første juledag',
    [`${year}-12-26`]: 'Andre juledag',
  };
  const movable = { '-3': 'Skjærtorsdag', '-2': 'Langfredag', 0: 'Første påskedag', 1: 'Andre påskedag', 39: 'Kristi himmelfartsdag', 49: 'Første pinsedag', 50: 'Andre pinsedag' };
  for (const [offset, name] of Object.entries(movable)) {
    const day = addDays(easter, Number(offset));
    map[day] = map[day] ? `${map[day]} / ${name}` : name;
  }
  return (holidayCache[year] = map);
}
const holiday = iso => holidays(Number(iso.slice(0, 4)))[iso];
const isRed = iso => parse(iso).getDay() === 0 || !!holiday(iso);

/* ---------- Lagring ---------- */
const KEY = 'dagsplanerer.v1';
const COLORS = { blue: 'Blå', green: 'Grønn', yellow: 'Gul', orange: 'Oransje', plum: 'Plomme', grey: 'Grå' };
const ACCENTS = { blue: 'Dyp blå', petrol: 'Petrol', forest: 'Skoggrønn', plum: 'Plomme', neutral: 'Nøytral' };
const REPEATS = ['none', 'daily', 'weekdays', 'weekly', 'monthly', 'yearly'];
const DEFAULTS = { theme: 'system', weekNumbers: true, duration: 60, shiftTitle: 'Jobb', shiftColor: 'green', calendarView: 'month', listView: 'todos', accent: 'blue', name: '' };
const RULE_DAYS = { all: 'Alle dager', weekdays: 'Mandag–fredag', saturday: 'Lørdag', red: 'Søn- og helligdag' };
const isDate = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && toISO(parse(v)) === v;
const isTime = v => typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

const amount = v => (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v < 1e6 ? v : 0);
function cleanPay(p) {
  return {
    rate: amount(p?.rate), // kroner per time
    pause: [0, 15, 20, 30, 45, 60].includes(p?.pause) ? p.pause : 0, // ubetalte minutter per vakt
    pauseOver: amount(p?.pauseOver ?? 5.5), // gjelder vakter lengre enn så mange timer
    rules: (Array.isArray(p?.rules) ? p.rules : []).filter(r => r && Object.hasOwn(RULE_DAYS, r.days) && isTime(r.from) && isTime(r.to))
      .map(r => ({ days: r.days, from: r.from, to: r.to, amount: amount(r.amount), unit: r.unit === 'percent' ? 'percent' : 'kr' })),
  };
}
function cleanEvent(e) {
  if (!e || typeof e.title !== 'string' || !e.title.trim() || !isDate(e.date)) return null;
  const allDay = !!e.allDay || !isTime(e.start);
  return {
    id: typeof e.id === 'string' && e.id ? e.id : newId(),
    title: e.title.trim(), date: e.date, allDay,
    start: allDay ? '' : e.start,
    end: !allDay && isTime(e.end) && e.end > e.start ? e.end : '',
    repeat: REPEATS.includes(e.repeat) ? e.repeat : 'none',
    until: isDate(e.until) ? e.until : '',
    skip: Array.isArray(e.skip) ? e.skip.filter(isDate) : [],
    color: Object.hasOwn(COLORS, e.color) ? e.color : 'blue',
    note: typeof e.note === 'string' ? e.note : '',
    imported: e.imported === true, // hentet fra skjermbilde
    endsNext: !allDay && e.end === '23:59' && isTime(e.endsNext) ? e.endsNext : '', // egentlig sluttid når vakten går over midnatt
  };
}
const TODO_MINUTES = [15, 30, 45, 60, 90, 120];
function cleanTodo(t) {
  if (!t || typeof t.text !== 'string' || !t.text.trim() || !isDate(t.date)) return null;
  return { id: typeof t.id === 'string' && t.id ? t.id : newId(), text: t.text.trim(), date: t.date, done: isDate(t.done) ? t.done : '',
    time: isTime(t.time) ? t.time : '', minutes: TODO_MINUTES.includes(t.minutes) ? t.minutes : 0, // valgfritt klokkeslett og varighet
    moved: isMinutes(t.moved, 9999) ? t.moved : 0, asked: isMinutes(t.asked, 9999) ? t.asked : 0 }; // ganger utsatt, og hvor mange det var da appen sist spurte
}
const cleanTicks = t => (isDate(t?.date) && Array.isArray(t.ids) ? { date: t.date, ids: t.ids.filter(id => typeof id === 'string') } : { date: '', ids: [] });
function cleanState(raw) {
  const s = raw?.settings ?? {};
  return {
    events: (Array.isArray(raw?.events) ? raw.events : []).map(cleanEvent).filter(Boolean),
    todos: (Array.isArray(raw?.todos) ? raw.todos : []).map(cleanTodo).filter(Boolean),
    // Hva som er krysset av på huskelisten og morgenrutinen, bare for én dag om gangen
    packed: cleanTicks(raw?.packed),
    routineDone: cleanTicks(raw?.routineDone),
    learn: cleanLearn(raw?.learn),
    chores: cleanChores(raw?.chores),
    birthdays: cleanBirthdays(raw?.birthdays),
    packing: cleanPacking(raw?.packing),
    routes: cleanRoutes(raw?.routes),
    calendar: cleanCalendar(raw?.calendar),
    food: cleanFood(raw?.food),
    habitLog: cleanHabitLog(raw?.habitLog),
    settings: {
      theme: ['system', 'light', 'dark'].includes(s.theme) ? s.theme : DEFAULTS.theme,
      weekNumbers: typeof s.weekNumbers === 'boolean' ? s.weekNumbers : DEFAULTS.weekNumbers,
      calendarView: ['month', 'week'].includes(s.calendarView) ? s.calendarView : DEFAULTS.calendarView,
      listView: Object.hasOwn(LIST_VIEWS, s.listView) ? s.listView : DEFAULTS.listView,
      name: typeof s.name === 'string' ? s.name.trim().slice(0, 30) : '',
      accent: Object.hasOwn(ACCENTS, s.accent) ? s.accent : DEFAULTS.accent,
      pay: cleanPay(s.pay),
      travel: cleanTravel(s.travel),
      routine: cleanRoutine(s.routine),
      habits: cleanHabits(s.habits),
      checklist: (Array.isArray(s.checklist) ? s.checklist : []).filter(c => c && typeof c.text === 'string' && c.text.trim())
        .map(c => ({ id: typeof c.id === 'string' && c.id ? c.id : newId(), text: c.text.trim() })),
      shiftTitle: typeof s.shiftTitle === 'string' && s.shiftTitle.trim() ? s.shiftTitle : DEFAULTS.shiftTitle,
      shiftColor: Object.hasOwn(COLORS, s.shiftColor) ? s.shiftColor : DEFAULTS.shiftColor,
      duration: [15, 30, 45, 60, 90, 120].includes(s.duration) ? s.duration : DEFAULTS.duration,
    },
  };
}
function load() {
  try { return cleanState(JSON.parse(localStorage.getItem(KEY))); }
  catch { return cleanState(null); }
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); return true; }
  catch { toast('Kunne ikke lagre. Nettleseren blokkerer lagring eller er full.'); return false; }
}

let state = load();
let tab = 'today';
let selected = todayISO();
let month = selected.slice(0, 7);

/* ---------- Avtaler ---------- */
function occursOn(e, iso) {
  if (iso < e.date || e.skip.includes(iso)) return false;
  if (e.repeat === 'none') return iso === e.date;
  if (e.until && iso > e.until) return false;
  const d = parse(iso), s = parse(e.date);
  // 29.–31. flyttes til månedens siste dag når måneden er kortere
  const sameDay = () => d.getDate() === Math.min(s.getDate(), new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate());
  switch (e.repeat) {
    case 'daily': return true;
    case 'weekdays': return d.getDay() >= 1 && d.getDay() <= 5;
    case 'weekly': return d.getDay() === s.getDay();
    case 'monthly': return sameDay();
    case 'yearly': return d.getMonth() === s.getMonth() && sameDay();
  }
}
const eventsOn = iso => state.events.filter(e => occursOn(e, iso)).concat(birthdayEvents(iso))
  .sort((a, b) => b.allDay - a.allDay || a.start.localeCompare(b.start) || a.title.localeCompare(b.title, 'nb'));

/* ---------- DOM ---------- */
const $ = sel => document.querySelector(sel);
function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'color') el.style.setProperty('--c', `var(--${v})`);
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...children.flat(Infinity).filter(c => c != null && c !== false));
  return el;
}

let toastTimer;
function toast(text, undo) {
  clearTimeout(toastTimer);
  const box = h('div', {}, h('span', {}, text));
  if (undo) box.append(h('button', { type: 'button', onclick: () => { undo(); $('#toast').replaceChildren(); } }, 'Angre'));
  else box.style.paddingRight = '16px';
  $('#toast').replaceChildren(box);
  toastTimer = setTimeout(() => $('#toast').replaceChildren(), undo ? 8000 : 6000);
}
/** Utfører en endring som kan angres. */
function change(text, fn) {
  const before = structuredClone(state);
  fn();
  const ok = save();
  render();
  if (ok) toast(text, () => { state = before; save(); render(); });
}

function remaining(min) {
  const hours = Math.floor(min / 60), rest = min % 60;
  return [hours && `${hours} t`, rest && `${rest} min`].filter(Boolean).join(' ');
}
function eventButton(e, iso, live) {
  const now = nowTime();
  const past = live && !e.allDay && (e.end || e.start) <= now;
  const current = live && !e.allDay && e.end && e.start <= now && now < e.end;
  const clash = !past && clashNote(e, iso);
  return h('li', {}, h('button', {
    type: 'button', color: e.color, class: `event${past ? ' past' : ''}${current ? ' current' : ''}`, onclick: () => openEditor(e, iso),
  },
    h('span', { class: 'time' }, e.allDay ? 'Hele dagen' : e.start, e.end && h('small', {}, `til ${e.end}`)),
    h('span', {},
      h('span', { class: 'title' }, live && isShift(e) ? h('span', { class: 'icon-slot tint', color: e.color }, icon('jobb')) : h('span', { class: 'swatch', color: e.color }), h('span', {}, e.title)),
      current && h('div', { class: 'status' }, `Pågår, ${remaining(toMin(e.end) - toMin(now))} igjen`),
      clash && h('div', { class: 'status warn' }, clash),
      e.note && h('div', { class: 'note' }, e.note))));
}

/* ---------- Timer og lønn ---------- */
/** Vakter er hentet fra skjermbilde, eller har samme tittel som dem. */
const isShift = e => e.imported || e.title.toLowerCase() === state.settings.shiftTitle.trim().toLowerCase();
const DAY = 1440;
function ruleApplies(rule, iso) {
  if (rule.days === 'all') return true;
  if (isRed(iso)) return rule.days === 'red'; // helligdager følger søndagssatsen, ikke hverdag/lørdag
  return rule.days === (parse(iso).getDay() === 6 ? 'saturday' : 'weekdays');
}
/** Minutter og kroner for én vakt, eller null når den mangler sluttid. */
function shiftPay(e, iso, pay = state.settings.pay) {
  if (e.allDay || !e.end) return null;
  const start = toMin(e.start), end = e.endsNext ? DAY + toMin(e.endsNext) : e.end === '23:59' ? DAY : toMin(e.end);
  const pause = end - start > pay.pauseOver * 60 ? Math.min(pay.pause, end - start) : 0;
  let extra = 0;
  for (const r of pay.rules) for (const k of [-1, 0, 1]) { // tillegg kan starte dagen før eller etter
    if (!ruleApplies(r, addDays(iso, k))) continue;
    const from = k * DAY + toMin(r.from), to = k * DAY + toMin(r.to) + (r.to <= r.from ? DAY : 0);
    const overlap = Math.max(0, Math.min(end, to) - Math.max(start, from));
    extra += overlap / 60 * (r.unit === 'percent' ? pay.rate * r.amount / 100 : r.amount);
  }
  const minutes = end - start - pause;
  return { minutes, base: minutes / 60 * pay.rate, extra };
}
function monthPay(prefix) {
  const shifts = state.events.filter(isShift), weeks = new Map();
  const total = { count: 0, minutes: 0, base: 0, extra: 0, incomplete: 0, weeks };
  for (let iso = `${prefix}-01`; iso.startsWith(prefix); iso = addDays(iso, 1)) for (const e of shifts) {
    if (!occursOn(e, iso)) continue;
    const p = shiftPay(e, iso);
    if (!p) { total.incomplete++; continue; }
    const nr = weekNumber(iso), week = weeks.get(nr) ?? { minutes: 0, sum: 0 };
    week.minutes += p.minutes; week.sum += p.base + p.extra;
    weeks.set(nr, week);
    total.count++; total.minutes += p.minutes; total.base += p.base; total.extra += p.extra;
  }
  return total;
}
const kr = n => `${Math.round(n).toLocaleString('nb-NO')} kr`;
function payPanel() {
  const t = monthPay(month), paid = state.settings.pay.rate > 0;
  const scan = text => h('button', { type: 'button', 'data-focus': 'scan', onclick: () => $('#shift-image').click() }, text);
  if (!t.count && !t.incomplete) return h('section', { class: 'pay' },
    h('p', { class: 'muted' }, `Ingen vakter i ${fmt(`${month}-01`, { month: 'long' })}. Du kan hente dem fra et skjermbilde.`), scan('Hent vakter'));
  const row = (name, minutes, sum, cls) => h('tr', { class: cls }, h('th', { scope: 'row' }, name),
    h('td', {}, minutes == null ? '' : remaining(minutes) || '0 min'), paid && h('td', {}, kr(sum)));
  return h('section', { class: 'pay' },
    h('h2', {}, paid ? 'Timer og lønn' : 'Timer'),
    h('p', { class: 'muted' }, `${t.count} ${t.count === 1 ? 'vakt' : 'vakter'} i ${fmt(`${month}-01`, { month: 'long' })}${paid ? ', anslått før skatt' : ''}`),
    h('table', {}, h('tbody', {},
      [...t.weeks].map(([nr, w]) => row(`Uke ${nr}`, w.minutes, w.sum)),
      row('Totalt', t.minutes, t.base + t.extra, 'total'),
      paid && t.extra > 0 && row('Herav tillegg', null, t.extra, 'part'))),
    t.incomplete > 0 && h('p', { class: 'muted' }, `${t.incomplete} ${t.incomplete === 1 ? 'vakt' : 'vakter'} uten sluttid er ikke regnet med.`),
    h('div', { class: 'actions' }, !paid && h('button', { type: 'button', onclick: () => openSettings('pay') }, 'Legg inn timesats'), scan('Hent vakter på nytt')));
}

/* ---------- Fane 1: I dag ---------- */
/** Første vakt som ikke har startet, inntil ett år fram. */
function nextShift(today = todayISO(), now = nowTime()) {
  const shifts = state.events.filter(isShift);
  if (!shifts.length) return null;
  for (let days = 0, iso = today; days <= 366; days++, iso = addDays(iso, 1)) {
    const event = shifts.filter(e => occursOn(e, iso) && (days > 0 || (!e.allDay && e.start > now)))
      .sort((a, b) => a.start.localeCompare(b.start))[0];
    if (event) return { event, iso, days };
  }
  return null;
}
/** Dagens liste: ugjorte til og med i dag, og det som er krysset av i dag. Andre dager viser sine egne. */
function todosOn(iso, today = todayISO()) {
  return state.todos.filter(t => (t.done ? t.done === iso : iso === today ? t.date <= today : iso > today && t.date === iso))
    .sort((a, b) => !!a.done - !!b.done || (a.time || '99').localeCompare(b.time || '99')); // det som er gjort, legges nederst
}
let todoDraft = '', todoDate = '', todoDateOpen = false;

/** Tegner siden på nytt når haken er ferdig tegnet, og lar radene gli til sin nye plass. */
const calm = matchMedia('(prefers-reduced-motion: reduce)');
let settleTimer;
function settle() {
  clearTimeout(settleTimer);
  settleTimer = setTimeout(() => {
    if (document.activeElement?.matches('input:not([type=checkbox], [type=radio]), select, textarea')) return settle(); // ikke mist det som skrives
    const rows = () => [...document.querySelectorAll(`#${tab} li:has(> label input[data-focus])`)].map(li => [li.querySelector('input').dataset.focus, li]);
    const before = new Map(rows().map(([key, li]) => [key, li.getBoundingClientRect().top]));
    render();
    for (const [key, li] of rows()) {
      const moved = before.has(key) ? before.get(key) - li.getBoundingClientRect().top : 0;
      if (moved && !calm.matches) li.animate([{ transform: `translateY(${moved}px)` }, { transform: 'none' }], { duration: 280, easing: 'cubic-bezier(.2, .8, .2, 1)' });
    }
  }, calm.matches ? 0 : 420);
}
/** Ny liste med avkrysninger for dagen. Leses på nytt hver gang, så raske trykk ikke overskriver hverandre. */
const ticked = (ticks, iso, id, on) => ({ date: iso, ids: (ticks.date === iso ? ticks.ids : []).filter(x => x !== id).concat(on ? id : []) });

function checkRow({ text, note, checked, focus, toggle, remove, action, below }) {
  return h('li', { class: checked && 'done' },
    h('label', {},
      h('input', { type: 'checkbox', checked, 'data-focus': focus, onchange: ev => {
        toggle(ev.target.checked);
        save();
        ev.target.closest('li').classList.toggle('done', ev.target.checked);
        settle();
      } }),
      h('span', {}, h('span', { class: 'text' }, text), note && h('small', {}, note))),
    action,
    remove && h('button', { type: 'button', 'aria-label': `Slett ${text}`, title: 'Slett', onclick: remove }, '×'),
    below);
}
function finishTodo(t, on) {
  const today = todayISO(), mine = todosOn(today).includes(t);
  t.done = on ? today : '';
  if (on && mine && todosOn(today).every(x => x.done)) celebrate('gjoeremaal', 'Alt er gjort i dag!');
}
/** «Kl. 10:00, 30 min». Klokkeslettet gjelder bare dagen det ble satt for. */
const todoWhen = t => (t.done ? '' : [t.time && t.date >= todayISO() && `kl. ${t.time}`, t.minutes > 0 && remaining(t.minutes)].filter(Boolean).join(', '));
const todoRow = (t, note) => checkRow({
  text: t.text, note: capital([note, choreOf(t) && 'Husarbeid', todoWhen(t)].filter(Boolean).join(', ')) || null, checked: !!t.done, focus: `todo-${t.id}`, action: todoMenuButton(t), below: todoMenu(t) || stuckNote(t),
  toggle: on => finishTodo(t, on),
});
/** Skjema for nytt gjøremål. Uten fast dag får man velge dato. */
function todoForm(fixedDay) {
  const today = todayISO();
  if (todoDate < today) todoDate = today;
  const input = h('input', {
    type: 'text', maxlength: '200', placeholder: 'Nytt gjøremål', 'aria-label': 'Nytt gjøremål', autocomplete: 'off',
    enterkeyhint: 'done', value: todoDraft, 'data-focus': 'todo-new', oninput: ev => { todoDraft = ev.target.value; },
  });
  const date = !fixedDay && todoDateOpen && h('input', { type: 'date', 'aria-label': 'Dag', min: today, max: '2199-12-31', value: todoDate, 'data-focus': 'todo-date',
    onchange: ev => { todoDate = isDate(ev.target.value) && ev.target.value >= todayISO() ? ev.target.value : todayISO(); ev.target.value = todoDate; } });
  return h('form', { class: 'todo-new', onsubmit: ev => {
    ev.preventDefault();
    const day = fixedDay ?? (todoDate < todayISO() ? todayISO() : todoDate), todo = cleanTodo({ text: input.value, date: day });
    if (todo) {
      state.todos.push(todo);
      if (!save()) return;
      todoDraft = ''; todoDate = ''; todoDateOpen = false;
      render();
      if (!fixedDay && day > todayISO()) toast(`Lagt til ${fmt(day, { weekday: 'long', day: 'numeric', month: 'long' })}`);
    }
    $(`#${tab} [data-focus="todo-new"]`).focus();
  } }, input, date, h('button', { type: 'submit' }, 'Legg til'),
    !fixedDay && !todoDateOpen && h('button', { type: 'button', class: 'quiet', 'data-focus': 'todo-pick',
      onclick: () => { todoDateOpen = true; render(); $(`#${tab} [data-focus="todo-date"]`).focus(); } }, 'Velg en annen dag'));
}
let upcomingOpen = false;
function todoSection(iso) {
  const todos = todosOn(iso), left = todos.filter(t => !t.done).length;
  const from = t => t.done || t.date >= iso ? null
    : `Fra ${t.date === addDays(iso, -1) ? 'i går' : fmt(t.date, t.date > addDays(iso, -7) ? { weekday: 'long' } : { day: 'numeric', month: 'long' })}`;
  const upcoming = state.todos.filter(t => !t.done && t.date > iso).sort((a, b) => a.date.localeCompare(b.date));
  const when = t => t.date === addDays(iso, 1) ? 'I morgen' : fmt(t.date, { weekday: 'long', day: 'numeric', month: 'long' });
  return h('section', { class: 'todos' },
    h('h2', {}, 'Gjøremål', todos.length > 0 && h('small', {}, left ? `${left} igjen` : 'Alt er gjort')),
    todos.length > 0 ? h('ul', {}, todos.map(t => todoRow(t, from(t)))) : h('div', { class: 'empty' }, picture('gjoeremaal'), h('p', {}, 'Ingen gjøremål i dag.')),
    todoForm(),
    upcoming.length > 0 && h('details', { open: upcomingOpen, ontoggle: ev => { upcomingOpen = ev.target.open; } },
      h('summary', { 'data-focus': 'todo-upcoming' }, `Kommende (${upcoming.length})`),
      h('ul', { class: 'cap-notes' }, upcoming.map(t => todoRow(t, when(t))))));
}

/* Huskeliste: vises på vaktdager til vakten er ferdig */
function checklistSection(iso) {
  const items = state.settings.checklist, now = nowTime();
  const active = e => isShift(e) && (e.allDay || !e.end || !!e.endsNext || e.end > now);
  if (!items.length || !eventsOn(iso).some(active)) return null;
  const packed = state.packed.date === iso ? state.packed.ids : [];
  const left = items.filter(c => !packed.includes(c.id)).length;
  return h('section', { class: 'todos' },
    h('h2', {}, 'Husk til vakten', h('small', {}, left ? `${left} igjen` : 'Alt er med')),
    h('ul', {}, items.map(c => checkRow({
      text: c.text, checked: packed.includes(c.id), focus: `pack-${c.id}`,
      toggle: on => { state.packed = ticked(state.packed, iso, c.id, on); },
    }))));
}
let pastOpen = false;
function renderToday() {
  const active = document.activeElement, focus = $('#today').contains(active) && active.dataset.focus;
  const iso = todayISO(), events = eventsOn(iso), now = nowTime();
  const list = h('ul', { class: 'agenda' });
  let marked = false;
  const mark = () => { list.append(h('li', { class: 'now' }, `Nå ${now}`)); marked = true; };
  const items = events.map(e => ({ time: e.allDay ? 0 : at(iso, e.start), label: e.allDay ? '' : e.title, el: eventButton(e, iso, true) }))
    .concat(rhythmItems(iso), todoItems(iso)).sort((a, b) => a.time - b.time);
  // Det som er over, samles bak én linje når det er mer enn én ting
  const over = items.filter(({ el }) => el.matches('.past') || el.querySelector(':scope > .past')), fold = over.length > 1;
  if (fold) for (const item of items) if (item.time === 0) list.append(item.el);
  if (fold) list.append(h('li', { class: 'over' }, h('details', { open: pastOpen, ontoggle: ev => { pastOpen = ev.target.open; } },
    h('summary', { 'data-focus': 'past' }, `Tidligere i dag (${over.length})`), h('ul', { class: 'agenda' }, over.map(item => item.el)))));
  for (const item of items) {
    if (fold && (item.time === 0 || over.includes(item))) continue;
    if (!marked && item.time > Date.now()) mark();
    list.append(item.el);
  }
  if (!marked && items.some(item => item.time > 0)) mark();

  $('#today').replaceChildren(
    h('header', { class: 'day-sheet' }, dayScene(iso),
      h('div', { class: `day-number${isRed(iso) ? ' red' : ''}`, 'aria-hidden': 'true' }, String(parse(iso).getDate())),
      h('div', {},
        h('h1', {}, fmt(iso, { weekday: 'long' })),
        h('p', {}, fmt(iso, { day: 'numeric', month: 'long', year: 'numeric' })),
        state.settings.weekNumbers && h('p', { class: 'muted' }, `Uke ${weekNumber(iso)}`),
        holiday(iso) && h('p', { class: 'red' }, holiday(iso)))),
    h('div', {}, greeting(iso), nextUp(items, iso), dayStripe(iso), topCard(), weekReview(iso, now), calendarNote(), giftNotes(), learnNote(), shortNightNotes(), items.length ? list : h('div', { class: 'empty' }, picture('fri-dag'),
      h('p', {}, 'Ingenting er planlagt i dag.'),
      h('button', { type: 'button', onclick: () => { select(iso); showTab('calendar'); } }, 'Åpne kalenderen')),
      checklistSection(iso), tripSection(false), listSummary(iso)));
  if (focus) $('#today').querySelector(`[data-focus="${focus}"]`)?.focus({ preventScroll: true });
}

/* ---------- Fane 2: Kalender ---------- */
function select(iso) { selected = iso; month = iso.slice(0, 7); }
/** Bla en måned eller en uke, etter hvilken visning som er valgt. */
function movePeriod(n) {
  if (state.settings.calendarView === 'week') { select(addDays(selected, 7 * n)); return renderCalendar(); }
  const d = parse(`${month}-01`);
  d.setMonth(d.getMonth() + n);
  const iso = toISO(d);
  select(todayISO().startsWith(iso.slice(0, 7)) ? todayISO() : iso);
  renderCalendar();
}
function monthGrid() {
  const weeks = state.settings.weekNumbers, today = todayISO();
  const grid = h('div', { class: `grid${weeks ? ' weeks' : ''}` });
  if (weeks) grid.append(h('div', { class: 'dow' }, 'Uke'));
  for (const d of ['man', 'tir', 'ons', 'tor', 'fre', 'lør', 'søn']) grid.append(h('div', { class: 'dow' }, d));

  let iso = mondayOf(`${month}-01`);
  do {
    if (weeks) grid.append(h('div', { class: 'week' }, String(weekNumber(iso))));
    for (let i = 0; i < 7; i++, iso = addDays(iso, 1)) {
      const day = iso, events = eventsOn(day), todos = todosOn(day).filter(t => !t.done).length;
      const label = [fmt(day, { weekday: 'long', day: 'numeric', month: 'long' }), holiday(day),
        events.length ? `${events.length} ${events.length === 1 ? 'avtale' : 'avtaler'}` : '', todos ? `${todos} gjøremål` : ''].filter(Boolean).join(', ');
      grid.append(h('button', {
        type: 'button', 'data-focus': day, 'aria-label': label, title: holiday(day), 'aria-pressed': String(day === selected),
        'aria-current': day === today && 'date',
        class: `day${day.startsWith(month) ? '' : ' outside'}${day === today ? ' is-today' : ''}`,
        onclick: () => { select(day); renderCalendar(); },
        ondblclick: () => openEditor(null, day),
      },
        h('span', { class: `n${isRed(day) ? ' red' : ''}` }, String(parse(day).getDate())),
        h('span', { class: 'chips' },
          events.slice(0, 4).map(e => h('span', { class: 'chip', color: e.color }, e.title)),
          events.length > 3 && h('span', { class: 'more' }, `+${events.length - 2} til`),
          todos > 0 && h('span', { class: 'todo-mark' }, `${todos} gjøremål`))));
    }
  } while (iso.startsWith(month));
  return grid;
}
function renderCalendar() {
  const focus = document.activeElement?.dataset?.focus, week = state.settings.calendarView === 'week', today = todayISO();
  const events = eventsOn(selected), todos = todosOn(selected);
  $('#calendar').replaceChildren(
    h('header', { class: 'cal-head' },
      h('h1', { class: 'cap' }, week ? weekTitle() : fmt(`${month}-01`, { month: 'long', year: 'numeric' })),
      h('button', { type: 'button', class: 'icon', 'data-focus': 'prev', 'aria-label': week ? 'Forrige uke' : 'Forrige måned', onclick: () => movePeriod(-1) }, '‹'),
      h('button', { type: 'button', class: 'icon', 'data-focus': 'next', 'aria-label': week ? 'Neste uke' : 'Neste måned', onclick: () => movePeriod(1) }, '›'),
      h('button', { type: 'button', 'data-focus': 'today', onclick: () => { select(todayISO()); renderCalendar(); } }, 'I dag'),
      viewSwitch()),
    h('div', { class: 'cal-body' }, week ? weekView() : monthGrid(),
      h('div', { class: 'day-panel' },
        h('h2', { class: 'cap' }, fmt(selected, { weekday: 'long', day: 'numeric', month: 'long' }),
          holiday(selected) && h('small', { class: 'red' }, holiday(selected))),
        events.length ? h('ul', { class: 'agenda' }, events.map(e => eventButton(e, selected, false)))
          : h('div', { class: 'empty' }, picture('fri-dag'), h('p', {}, 'Ingen avtaler denne dagen.')),
        (todos.length > 0 || selected >= today) && h('section', { class: 'todos' },
          h('h3', {}, 'Gjøremål'),
          todos.length > 0 && h('ul', {}, todos.map(t => todoRow(t))),
          selected >= today && todoForm(selected))),
      !week && payPanel()));
  if (focus) $('#calendar').querySelector(`[data-focus="${focus}"]`)?.focus({ preventScroll: true });
}

/* ---------- Fane 3: Innstillinger ---------- */
function checklistSettings() {
  const list = state.settings.checklist;
  const input = h('input', { type: 'text', maxlength: '100', placeholder: 'For eksempel nøkler', 'aria-label': 'Ny ting på huskelisten', autocomplete: 'off', enterkeyhint: 'done' });
  return h('div', { class: 'group', id: 'checklist-settings' },
    h('p', { class: 'setting hint' }, 'Vises på I dag-fanen når du har vakt, med ny avkryssing hver gang.'),
    list.map(c => h('div', { class: 'setting' }, h('span', {}, c.text),
      h('button', { type: 'button', class: 'danger', 'aria-label': `Fjern ${c.text}`,
        onclick: () => change('Fjernet fra huskelisten', () => { state.settings.checklist = state.settings.checklist.filter(x => x.id !== c.id); }) }, 'Fjern'))),
    h('form', { class: 'setting todo-new', onsubmit: ev => {
      ev.preventDefault();
      const text = input.value.trim();
      if (text) { list.push({ id: newId(), text }); save(); renderSettings(); }
      $('#checklist-settings input').focus();
    } }, input, h('button', { type: 'submit' }, 'Legg til')));
}
function paySettings() {
  const pay = state.settings.pay;
  /** Tallfelt som godtar både komma og punktum. */
  const number = (obj, key, label) => h('input', {
    type: 'text', inputmode: 'decimal', autocomplete: 'off', 'aria-label': label, placeholder: '0',
    value: obj[key] ? String(obj[key]).replace('.', ',') : '',
    onchange: ev => {
      const text = ev.target.value.replace(/\s/g, '').replace(',', '.');
      const valid = /^\d*\.?\d*$/.test(text) && amount(Number(text)) === Number(text);
      if (valid) { obj[key] = Number(text); save(); } else toast('Skriv inn et tall, for eksempel 199,50.');
      ev.target.value = obj[key] ? String(obj[key]).replace('.', ',') : '';
    },
  });
  const pick = (obj, key, options, label, convert = String, after) => h('select', {
    'aria-label': label, onchange: ev => { obj[key] = convert(ev.target.value); save(); after?.(); },
  }, options.map(([v, text]) => h('option', { value: v, selected: v === obj[key] }, text)));
  const time = (obj, key, label) => h('input', { type: 'time', value: obj[key], 'aria-label': label,
    onchange: ev => { if (isTime(ev.target.value)) { obj[key] = ev.target.value; save(); } else ev.target.value = obj[key]; } });

  return h('div', { class: 'group', id: 'pay-settings' },
    h('label', { class: 'setting' }, h('span', {}, 'Timesats', h('small', {}, 'Kroner per time, før skatt')), number(pay, 'rate', 'Timesats i kroner')),
    h('label', { class: 'setting' }, h('span', {}, 'Ubetalt pause per vakt'),
      pick(pay, 'pause', [[0, 'Ingen'], [15, '15 min'], [20, '20 min'], [30, '30 min'], [45, '45 min'], [60, '1 time']], 'Ubetalt pause', Number, renderSettings)),
    pay.pause > 0 && h('label', { class: 'setting' }, h('span', {}, 'Trekk pause på vakter over', h('small', {}, 'Antall timer')), number(pay, 'pauseOver', 'Timer før pause trekkes')),
    h('div', { class: 'setting rules' },
      h('span', {}, 'Tillegg', h('small', {}, 'Kommer i tillegg til timesatsen. Tillegg som overlapper, legges sammen. 00:00 til 00:00 betyr hele døgnet.')),
      pay.rules.map((r, i) => h('div', { class: 'rule', role: 'group', 'aria-label': `Tillegg ${i + 1}` },
        pick(r, 'days', Object.entries(RULE_DAYS), 'Dager'),
        h('div', { class: 'pair' }, time(r, 'from', 'Fra'), h('span', {}, 'til'), time(r, 'to', 'Til')),
        h('div', { class: 'pair' }, number(r, 'amount', 'Tillegg per time'),
          pick(r, 'unit', [['kr', 'kr per time'], ['percent', '% av timesats']], 'Enhet')),
        h('button', { type: 'button', class: 'danger', onclick: () => change('Tillegget er fjernet', () => { state.settings.pay.rules.splice(i, 1); }) }, 'Fjern'))),
      h('button', { type: 'button', onclick: () => {
        pay.rules.push({ days: 'weekdays', from: '18:00', to: '00:00', amount: 0, unit: 'kr' });
        save(); renderSettings();
      } }, 'Nytt tillegg')));
}
let settingsPage = '';
function openSettings(page) { settingsPage = page; showTab('settings'); }
const count = (n, one, many) => `${n || 'Ingen'} ${n === 1 ? one : many}`;
/** Sidene i Innstillinger: tittel, kort status til menyen, og innhold. */
function settingsPages() {
  const s = state.settings, r = s.routine, { home, work } = s.travel;
  const sum = steps => remaining(sumMinutes(steps) / MIN) || '0 min';
  return {
    routine: ['Dagsrytme', r.on ? `Opp senest ${r.wake}, ${remaining(r.sleep)} søvn` : 'Av', routineSettings],
    steps: ['Morgen- og kveldsrutine', `Morgen ${r.split ? 'etter type vakt' : sum(r.steps)}, kveld ${sum(r.evening)}`, stepSettings],
    food: ['Mat', `${count(state.food.dishes.length, 'rett', 'retter')}, ${count(r.meals.length, 'måltid', 'måltider').toLowerCase()} i tidslinjen`,
      () => [h('h2', {}, 'Retter'), foodSettings(), h('h2', {}, 'Har hjemme'), pantrySettings(), h('h2', {}, 'Matbudsjett'), budgetSettings(), h('h2', {}, 'Rekkefølge i butikken'), aisleSettings(), h('h2', {}, 'Måltider'), mealEditor()]],
    habits: ['Vaner', count(s.habits.length, 'vane', 'vaner'), habitSettings],
    chores: ['Husarbeid', state.chores.length ? `${state.chores.length} på rundgang` : 'Ikke satt opp', choreSettings],
    birthdays: ['Bursdager', count(state.birthdays.length, 'bursdag', 'bursdager'), birthdaySettings],
    packing: ['Pakkelister', count(state.packing.lists.length, 'liste', 'lister'), packingSettings],
    travel: ['Reise til jobb', home && work ? `${home.name} til ${work.name}` : 'Ikke satt opp', travelSettings],
    pay: ['Lønn', s.pay.rate > 0 ? `${s.pay.rate.toLocaleString('nb-NO')} kr i timen` : 'Timesats mangler', paySettings],
    checklist: ['Huskeliste for vakter', count(s.checklist.length, 'ting', 'ting'), checklistSettings],
    calendar: ['Varsler på iPhone', calendarStale() ? 'Bør oppdateres' : state.calendar.until ? 'Oppdatert' : 'Ikke satt opp', calendarSettings],
    general: ['Utseende og kalender', { system: 'Følger systemet', light: 'Lyst', dark: 'Mørkt' }[s.theme], generalSettings],
    data: ['Data', 'Sikkerhetskopi og sletting', dataSettings],
  };
}
function renderSettings() {
  const pages = settingsPages(), page = pages[settingsPage];
  if (page) return $('#settings').replaceChildren(
    h('button', { type: 'button', class: 'back', onclick: () => { const from = settingsPage; openSettings(''); $(`[data-page="${from}"]`).focus({ preventScroll: true }); } }, '‹ Innstillinger'),
    h('h1', {}, page[0]), ...[page[2]()].flat().filter(Boolean));
  $('#settings').replaceChildren(h('h1', {}, 'Innstillinger'),
    h('ul', { class: 'link-list' }, Object.entries(pages).map(([key, [title, status]]) => h('li', {},
      h('button', { type: 'button', 'data-page': key, onclick: () => openSettings(key) }, h('span', {}, h('strong', {}, title), h('small', {}, status)), h('span', { class: 'until', 'aria-hidden': 'true' }, '›'))))));
}
function generalSettings() {
  const s = state.settings, set = (key, value) => { s[key] = value; save(); applyTheme(); };
  const choice = (key, options, convert = String) => h('select', { onchange: ev => set(key, convert(ev.target.value)) },
    options.map(([v, text]) => h('option', { value: v, selected: v === s[key] }, text)));
  return h('div', { class: 'group' },
    h('label', { class: 'setting' }, h('span', {}, 'Utseende'),
      choice('theme', [['system', 'Følg systemet'], ['light', 'Lyst'], ['dark', 'Mørkt']])),
    h('fieldset', { class: 'setting colors accents' }, h('legend', {}, 'Hovedfarge'), Object.entries(ACCENTS).map(([key, name]) =>
      h('label', { class: 'color', color: `accent-${key}`, title: name },
        h('input', { type: 'radio', name: 'accent', value: key, 'aria-label': name, checked: key === s.accent, onchange: () => set('accent', key) }), h('span')))),
    h('label', { class: 'setting' }, h('span', {}, 'Navn i hilsenen'),
      h('input', { type: 'text', class: 'fit', maxlength: '30', autocomplete: 'off', placeholder: 'Valgfritt', value: s.name, onchange: ev => set('name', ev.target.value.trim()) })),
    h('label', { class: 'setting' }, h('span', {}, 'Vis ukenummer'),
      h('input', { type: 'checkbox', checked: s.weekNumbers, onchange: ev => set('weekNumbers', ev.target.checked) })),
    h('label', { class: 'setting' }, h('span', {}, 'Varighet på nye avtaler'),
      choice('duration', [[15, '15 min'], [30, '30 min'], [45, '45 min'], [60, '1 time'], [90, '1,5 timer'], [120, '2 timer']], Number)));
}
function dataSettings() {
  const file = h('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: importFile });
  return h('div', { class: 'group' },
    h('div', { class: 'setting' },
      h('span', {}, 'Lagre sikkerhetskopi', h('small', {}, 'Alt du har lagt inn, finnes bare i denne nettleseren. Last ned en kopi for å ta vare på det eller flytte det.')),
      h('button', { type: 'button', onclick: exportFile }, 'Last ned')),
    h('div', { class: 'setting' },
      h('span', {}, 'Hent sikkerhetskopi', h('small', {}, 'Erstatter alt som ligger i appen nå.')),
      h('button', { type: 'button', onclick: () => file.click() }, 'Velg fil'), file),
    h('div', { class: 'setting' },
      h('span', {}, 'Slett alle avtaler', h('small', {}, `${state.events.length} lagret. Gjentatte avtaler telles én gang.`)),
      h('button', { type: 'button', class: 'danger', disabled: !state.events.length, onclick: () => {
        if (confirm('Slette alle avtalene i kalenderen?')) change('Alle avtaler er slettet', () => { state.events = []; });
      } }, 'Slett alle')));
}
function exportFile() {
  const file = new File([JSON.stringify(state, null, 2)], `dagsplanerer-${todayISO()}.json`, { type: 'application/json' });
  // På mobil er delemenyen tryggest (iPhone laster ikke alltid ned filer fra hjemskjerm-apper)
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    navigator.share({ files: [file] }).catch(err => { if (err.name !== 'AbortError') toast('Kunne ikke dele sikkerhetskopien.'); });
    return;
  }
  const url = URL.createObjectURL(file);
  h('a', { href: url, download: file.name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
async function importFile(ev) {
  const file = ev.target.files[0];
  ev.target.value = '';
  if (!file) return;
  let raw;
  try { raw = JSON.parse(await file.text()); } catch { /* håndteres under */ }
  if (!Array.isArray(raw?.events)) return toast('Filen er ikke en sikkerhetskopi fra Dagsplanerer.');
  const next = cleanState(raw);
  const lost = raw.events.length - next.events.length;
  change(`Hentet ${next.events.length} ${next.events.length === 1 ? 'avtale' : 'avtaler'}${lost ? `, hoppet over ${lost} med feil` : ''}`, () => { state = next; });
}
function applyTheme() {
  document.documentElement.dataset.accent = state.settings.accent;
  if (state.settings.theme === 'system') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = state.settings.theme;
}

/* ---------- Ny / rediger avtale ---------- */
const dialog = $('#editor'), form = $('#event-form'), f = form.elements;
let editing = null, editingDay = null, lastStart = '';

const colorOptions = () => Object.entries(COLORS).map(([key, name]) =>
  h('label', { class: 'color', color: key, title: name },
    h('input', { type: 'radio', name: 'color', value: key, 'aria-label': name }), h('span')));
$('#color-options').append(...colorOptions());

const endFor = (start, minutes) => fromMin(Math.min(toMin(start) + minutes, 1439));
function syncForm() {
  $('#time-row').hidden = f.allDay.checked;
  $('#until-field').hidden = f.repeat.value === 'none';
  $('#date-label').textContent = f.repeat.value === 'none' ? 'Dato' : 'Første dag';
  checkClash();
}
/** Sier fra mens avtalen fylles ut, men hindrer ikke lagring. */
function checkClash() {
  const value = key => f[key].value;
  const event = !f.allDay.checked && value('start') && cleanEvent({ id: editing?.id, title: value('title').trim() || 'Ny avtale', date: value('date'), start: value('start'), end: value('end'),
    repeat: value('repeat'), until: value('until'), skip: editing?.skip, imported: value('repeat') === 'none' && editing?.imported, endsNext: editing && value('start') === editing.start ? editing.endsNext : '' });
  const text = event ? clashText(event) : '', box = $('#clash');
  if (box.textContent !== text) box.textContent = text;
}
form.addEventListener('input', checkClash);
form.addEventListener('change', checkClash);
function openEditor(event, iso) {
  if (event?.birthday) return openBirthday(event.birthday);
  editing = event; editingDay = iso;
  const start = fromMin(Math.min(new Date().getHours() + 1, 23) * 60);
  const e = event ?? { title: '', date: iso, allDay: false, start, end: endFor(start, state.settings.duration), repeat: 'none', until: '', color: 'blue', note: '' };
  for (const key of ['title', 'date', 'repeat', 'until', 'color', 'note']) f[key].value = e[key];
  f.allDay.checked = e.allDay;
  f.start.value = e.allDay ? start : e.start;
  f.end.value = e.allDay ? endFor(start, state.settings.duration) : e.end;
  lastStart = f.start.value;
  const series = !!event && event.repeat !== 'none';
  $('#editor-title').textContent = event ? 'Rediger avtale' : 'Ny avtale';
  $('#series-hint').hidden = !series;
  $('#delete-actions').hidden = !event;
  $('#delete-one').hidden = !series;
  $('#delete-all').textContent = series ? 'Slett hele serien' : 'Slett';
  $('#form-error').textContent = '';
  syncForm();
  dialog.showModal();
  dialog.scrollTop = 0;
  if (!event) f.title.focus();
}
f.allDay.addEventListener('change', syncForm);
f.repeat.addEventListener('change', syncForm);
// Flytt sluttid sammen med starttid, så varigheten beholdes
f.start.addEventListener('change', () => {
  if (f.start.value && lastStart && f.end.value > lastStart)
    f.end.value = endFor(f.start.value, toMin(f.end.value) - toMin(lastStart));
  if (f.start.value) lastStart = f.start.value;
});
$('#cancel').addEventListener('click', () => dialog.close());

form.addEventListener('submit', ev => {
  ev.preventDefault();
  const fail = (text, field) => { $('#form-error').textContent = text; field.focus(); };
  const v = Object.fromEntries(['title', 'date', 'start', 'end', 'repeat', 'until', 'color', 'note'].map(k => [k, f[k].value]));
  v.allDay = f.allDay.checked;
  if (!v.title.trim()) return fail('Skriv inn en tittel.', f.title);
  if (!isDate(v.date)) return fail('Velg en gyldig dato.', f.date);
  if (!v.allDay && !v.start) return fail('Velg når avtalen starter, eller kryss av for hele dagen.', f.start);
  if (!v.allDay && v.end && v.end <= v.start) return fail('Sluttiden må være senere enn starttiden.', f.end);
  if (v.repeat === 'none') v.until = '';
  if (v.until && v.until < v.date) return fail('Siste dag kan ikke være før første dag.', f.until);

  const old = editing;
  // En enkeltavtale skal ikke arve datoer som ble hoppet over i en serie
  const event = cleanEvent({ ...v, id: old?.id, skip: v.repeat === 'none' ? [] : old?.skip, imported: v.repeat === 'none' && old?.imported,
    endsNext: old && v.start === old.start ? old.endsNext : '' });
  dialog.close();
  if (!old || v.repeat === 'none') select(event.date);
  change(old ? 'Avtalen er endret' : 'Avtalen er lagt til', () => {
    state.events = state.events.filter(e => e.id !== event.id).concat(event);
  });
});
$('#delete-all').addEventListener('click', () => {
  dialog.close();
  change(editing.repeat === 'none' ? 'Avtalen er slettet' : 'Serien er slettet', () => { state.events = state.events.filter(e => e.id !== editing.id); });
});
$('#delete-one').addEventListener('click', () => {
  dialog.close();
  change('Avtalen er slettet denne dagen', () => {
    state.events = state.events.map(e => e.id === editing.id ? { ...e, skip: [...e.skip, editingDay] } : e);
  });
});

/* ---------- Pluss-knappen ---------- */
const adder = $('#adder'), addFields = $('#add-form').elements;
/** I kalenderen foreslås dagen du ser på, og avtale kommer først. Ellers i dag og gjøremål. */
const addKind = () => (tab === 'calendar' ? 'event' : 'todo');
let addDateOpen = false;
function syncAdder() {
  const today = todayISO(), date = addFields.date.value;
  $('#add-days').replaceChildren(...[['I dag', today], ['I morgen', addDays(today, 1)], ['Annen dag', '']].map(([text, iso]) => h('button', {
    type: 'button', 'aria-pressed': String(iso ? !addDateOpen && date === iso : addDateOpen),
    onclick: () => { addDateOpen = !iso; if (iso) addFields.date.value = iso; syncAdder(); },
  }, text)));
  addFields.date.hidden = !addDateOpen;
}
$('#add').addEventListener('click', () => {
  const today = todayISO(), date = tab === 'calendar' ? selected : today;
  addFields.text.value = '';
  addFields.date.value = date;
  addDateOpen = date !== today && date !== addDays(today, 1);
  const buttons = [...$('#add-actions').children].sort((a, b) => (b.dataset.kind === addKind()) - (a.dataset.kind === addKind()));
  for (const b of buttons) b.className = b.dataset.kind === addKind() ? 'primary' : '';
  $('#add-actions').append(...buttons);
  syncAdder();
  adder.showModal();
  addFields.text.focus();
});
function addSubmit(kind) {
  const text = addFields.text.value.trim(), date = addFields.date.value, today = todayISO();
  if (!isDate(date)) return addFields.date.focus();
  if (kind === 'event') {
    adder.close();
    openEditor(null, date);
    f.title.value = text;
    return;
  }
  if (!text) return addFields.text.focus();
  adder.close();
  const day = date < today ? today : date;
  state.todos.push(cleanTodo({ text, date: day }));
  if (save()) toast(`Gjøremål lagt til ${day === today ? 'i dag' : day === addDays(today, 1) ? 'i morgen' : fmt(day, { weekday: 'long', day: 'numeric', month: 'long' })}`);
  render();
}
for (const b of $('#add-actions').children) b.addEventListener('click', () => addSubmit(b.dataset.kind));
$('#add-form').addEventListener('submit', ev => { ev.preventDefault(); addSubmit(addKind()); });
$('#add-trip').addEventListener('click', () => {
  const { text, date } = addFields;
  adder.close();
  openPlanner(isDate(date.value) ? date.value : undefined, text.value.trim());
});
$('#add-cancel').addEventListener('click', () => adder.close());

/* ---------- Hent vakter fra skjermbilde ---------- */
const importer = $('#importer'), importForm = $('#import-form');
let scanned = null;
$('#import-colors').append(...colorOptions());

$('#shift-image').addEventListener('change', async ev => {
  const file = ev.target.files[0];
  ev.target.value = '';
  if (!file) return;
  let result;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 1400 / bitmap.width);
    const canvas = h('canvas', { width: Math.round(bitmap.width * scale), height: Math.round(bitmap.height * scale) });
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    result = Scan.read(ctx.getImageData(0, 0, canvas.width, canvas.height));
  } catch { return toast('Kunne ikke åpne bildet. Prøv et vanlig skjermbilde.'); }
  if (result.error) return toast(result.error);
  openImporter(result);
});

function openImporter({ year, month: m, shifts, unread }) {
  const prefix = `${year}-${pad(m)}`, name = fmt(`${prefix}-01`, { month: 'long', year: 'numeric' });
  if (!shifts.length && !unread.length) return toast(`Fant ingen vakter i ${name}.`);
  scanned = { prefix, unread: unread.map(d => `${prefix}-${pad(d)}`) };
  $('#importer-title').textContent = `Vakter i ${name}`;
  $('#import-unread').textContent = unread.length
    ? `Klarte ikke å lese ${unread.map(d => `${d}.`).join(', ')} ${fmt(`${prefix}-01`, { month: 'long' })}. Legg inn ${unread.length === 1 ? 'den dagen' : 'de dagene'} selv.` : '';
  $('#import-rows').replaceChildren(...shifts.map(s => {
    const iso = `${prefix}-${pad(s.day)}`, day = fmt(iso, { weekday: 'short', day: 'numeric' });
    return h('li', { 'data-date': iso },
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: true, onchange: syncImporter }), day),
      h('input', { type: 'time', value: s.start, 'aria-label': `${day} fra` }),
      h('input', { type: 'time', value: s.end, 'aria-label': `${day} til` }));
  }));
  importForm.elements.title.value = state.settings.shiftTitle;
  importForm.elements.color.value = state.settings.shiftColor;
  $('#import-replace').textContent = state.events.some(replaceable)
    ? 'Du har hentet vakter for denne måneden før. De oppdateres, slik at ingen blir dobbelt.' : '';
  $('#import-error').textContent = '';
  syncImporter();
  importer.showModal();
  importer.scrollTop = 0;
}
// Vakter fra et tidligere bilde av samme måned. Dager som ikke lot seg lese, røres ikke.
const replaceable = e => e.imported && e.date.startsWith(scanned.prefix) && !scanned.unread.includes(e.date);
const importRows = () => [...$('#import-rows').children].map(li => {
  const [use, start, end] = li.querySelectorAll('input');
  return { date: li.dataset.date, use: use.checked, start: start.value, end: end.value, field: start };
}).filter(r => r.use);
function syncImporter() {
  const n = importRows().length;
  $('#import-submit').textContent = `Legg til ${n} ${n === 1 ? 'vakt' : 'vakter'}`;
  $('#import-submit').disabled = !n;
}
$('#import-cancel').addEventListener('click', () => importer.close());

importForm.addEventListener('submit', ev => {
  ev.preventDefault();
  const fail = (text, field) => { $('#import-error').textContent = text; field.focus(); };
  const rows = importRows(), title = importForm.elements.title.value.trim(), color = importForm.elements.color.value;
  if (!rows.length) return;
  if (!title) return fail('Skriv inn en tittel.', importForm.elements.title);
  const missing = rows.find(r => !r.start || !r.end);
  if (missing) return fail('Fyll inn både start og slutt på alle vaktene.', missing.field);

  const old = state.events.filter(replaceable);
  const next = rows.map(r => {
    // Avtaler kan ikke gå over midnatt, så nattevakter vises ut dagen med sluttiden i notatet
    const overnight = r.end <= r.start;
    const end = overnight ? '23:59' : r.end;
    const same = old.find(e => e.date === r.date && e.start === r.start && e.end === end && e.endsNext === (overnight ? r.end : ''));
    return same ? { ...same, title, color } : cleanEvent({
      title, color, date: r.date, start: r.start, end, imported: true, endsNext: overnight ? r.end : '', note: overnight ? `Slutter kl. ${r.end} neste dag` : '',
    });
  });
  importer.close();
  select(rows[0].date);
  change(`${rows.length} ${rows.length === 1 ? 'vakt' : 'vakter'} er lagt inn`, () => {
    state.settings.shiftTitle = title;
    state.settings.shiftColor = color;
    state.events = state.events.filter(e => !replaceable(e)).concat(next);
  });
});

/* ---------- Oppstart ---------- */
function render() {
  if (planChores()) save();
  applyTheme();
  ({ today: renderToday, lists: renderLists, calendar: renderCalendar, settings: renderSettings })[tab]();
  colorStatusBar();
}
/** Feltet bak klokka og batteriet på telefonen får samme farge som det øverste på siden. */
function colorStatusBar() {
  const scene = tab === 'today' && !wide.matches && document.querySelector('.scene');
  const color = getComputedStyle(scene || document.body).backgroundColor;
  document.documentElement.style.backgroundColor = color;
  for (const meta of document.querySelectorAll('meta[name="theme-color"]')) meta.content = color;
}
const wide = matchMedia('(min-width: 800px)');
for (const query of [wide, matchMedia('(prefers-color-scheme: dark)')]) query.addEventListener('change', colorStatusBar);
/** Lar noe som nettopp ble åpnet, komme mykt inn. */
function appear(el) {
  if (el && !calm.matches) el.animate([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 220, easing: 'ease-out' });
}
// Bare når noen trykker, ikke når siden tegnes på nytt
document.addEventListener('click', ev => {
  const box = ev.target.closest('summary')?.parentElement;
  if (box && !box.open) requestAnimationFrame(() => { if (box.open) for (const el of box.children) if (!el.matches('summary')) appear(el); });
});
let shownPage = '';
function showTab(name) {
  tab = name;
  for (const s of document.querySelectorAll('main > section')) s.hidden = s.id !== name;
  for (const b of document.querySelectorAll('.tabs button')) {
    if (b.dataset.tab === name) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  }
  $('#add').hidden = name === 'settings';
  render();
  const page = [name, name === 'settings' && settingsPage, name === 'lists' && state.settings.listView].join();
  if (page !== shownPage) appear($(`#${name}`));
  shownPage = page;
  scrollTo(0, 0);
}
for (const b of document.querySelectorAll('.tabs button')) b.addEventListener('click', () => { settingsPage = ''; showTab(b.dataset.tab); });

// Hold «I dag» oppdatert når klokka går, uten å stjele tastaturfokus unødig
let shownMinute = '';
function tick() {
  const minute = `${todayISO()} ${nowTime()}`;
  if (minute === shownMinute) return;
  shownMinute = minute;
  refreshToday();
}
function refreshToday() {
  if (dialog.open) return checkClash(); // en reise kan ha kommet inn
  if (!['today', 'lists'].includes(tab)) return;
  const active = document.activeElement;
  // Ikke tegn på nytt mens noen skriver, eller når fokus ikke kan settes tilbake
  if ($(`#${tab}`).contains(active) && (pickingDish(active) || !active.dataset.focus || ['text', 'date'].includes(active.type))) return;
  render();
}
setInterval(tick, 5000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) { shownMinute = ''; tick(); } });
// Endringer gjort i et annet vindu
addEventListener('storage', ev => { if (ev.key === KEY) { state = load(); render(); } });

showTab('today');

// Frakoblet bruk og varig lagring når appen kjører fra nett (ikke når filen åpnes direkte)
// På utviklingsmaskinen brukes filene direkte, unntatt med ?sw i adressen
if (location.protocol.startsWith('http') && 'serviceWorker' in navigator && (location.hostname !== 'localhost' || location.search === '?sw')) {
  const worker = navigator.serviceWorker, updating = !!worker.controller;
  let ready = false;
  const takeOver = w => { const go = () => { if (w.state === 'installed') w.postMessage('ta-over'); }; go(); w.addEventListener('statechange', go); };
  const start = () => worker.register('sw.js').then(reg => {
    for (const w of [reg.waiting, reg.installing]) if (w) takeOver(w);
    reg.addEventListener('updatefound', () => takeOver(reg.installing));
    document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); });
  }).catch(() => {});
  if (document.readyState === 'complete') start(); else addEventListener('load', start);
  worker.addEventListener('controllerchange', () => { ready = updating; });
  // Den nye versjonen vises neste gang du kommer tilbake til appen, men ikke midt i noe du skriver
  document.addEventListener('visibilitychange', () => {
    const busy = document.querySelector('dialog[open]') || [...document.querySelectorAll('main input[type=text]')].some(x => x.dataset.focus && x.value);
    if (ready && !document.hidden && !busy) location.reload();
  });
  navigator.storage?.persist?.().catch(() => {});
}
