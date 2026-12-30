'use strict';
/* Gjøremål. */
const TODO_MINUTES = [15, 30, 45, 60, 90, 120];
function cleanTodo(t) {
  if (!t || typeof t.text !== 'string' || !t.text.trim() || !isDate(t.date)) return null;
  return { id: typeof t.id === 'string' && t.id ? t.id : newId(), text: t.text.trim(), date: t.date, done: isDate(t.done) ? t.done : '',
    time: isTime(t.time) ? t.time : '', minutes: TODO_MINUTES.includes(t.minutes) ? t.minutes : 0, // valgfritt klokkeslett og varighet
    moved: isMinutes(t.moved, 9999) ? t.moved : 0, asked: isMinutes(t.asked, 9999) ? t.asked : 0 }; // ganger utsatt, og hvor mange det var da appen sist spurte
}
/** Dagens liste: ugjorte til og med i dag, og det som er krysset av i dag. Andre dager viser sine egne. */
function todosOn(iso, today = todayISO()) {
  return state.todos.filter(t => (t.done ? t.done === iso : iso === today ? t.date <= today : iso > today && t.date === iso))
    .sort((a, b) => !!a.done - !!b.done || (a.time || '99').localeCompare(b.time || '99')); // det som er gjort, legges nederst
}
let todoDraft = '', todoDate = '', todoDateOpen = false;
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
    upcoming.length > 0 && h('details', { ...keepOpen('upcoming') },
      h('summary', { 'data-focus': 'todo-upcoming' }, `Kommende (${upcoming.length})`),
      h('ul', { class: 'cap-notes' }, upcoming.map(t => todoRow(t, when(t))))));
}
