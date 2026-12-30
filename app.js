'use strict';
/* Fanene I dag og Kalender, og oppstarten av appen. */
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
  if (fold) list.append(h('li', { class: 'over' }, h('details', { ...keepOpen('past') },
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
    h('div', {}, greeting(iso), nextUp(items, iso), dayStripe(iso), topCard(), weekReview(iso, now), calendarNote(), giftNotes(), backupNote(), learnNote(), shortNightNotes(), items.length ? list : h('div', { class: 'empty' }, picture('fri-dag'),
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
