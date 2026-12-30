'use strict';
/* Husarbeid som går på rundgang. Når noe nærmer seg, blir det et vanlig gjøremål på en dag du har tid. */
const CHORE_EVERY = { 3: 'Hver 3. dag', 7: 'Hver uke', 14: 'Hver 14. dag', 21: 'Hver 3. uke', 30: 'Hver måned', 61: 'Annenhver måned', 91: 'Hver 3. måned', 182: 'Hvert halvår', 365: 'Hvert år' };
const CHORE_AHEAD = 6; // så mange dager fram legges det inn
const SUGGESTED_CHORES = [
  { text: 'Støvsuge', every: 7, minutes: 30 }, { text: 'Vaske badet', every: 14, minutes: 45 }, { text: 'Bytte sengetøy', every: 14, minutes: 15 },
  { text: 'Vaske gulvene', every: 14, minutes: 45 }, { text: 'Rydde kjøleskapet', every: 30, minutes: 30 }, { text: 'Vaske vinduer', every: 182, minutes: 120 },
];
const cleanChores = list => (Array.isArray(list) ? list : []).filter(c => c && typeof c.text === 'string' && c.text.trim()).map(c => ({
  id: idOf(c), text: c.text.trim().slice(0, 80), every: Object.hasOwn(CHORE_EVERY, c.every) ? Number(c.every) : 7, minutes: TODO_MINUTES.includes(c.minutes) ? c.minutes : 30,
  last: isDate(c.last) ? c.last : '', // sist gjort eller hoppet over, før det gjøremålet som ligger inne nå
  todo: typeof c.todo === 'string' ? c.todo : '', // gjøremålet som ligger inne nå
}));
const choreTodo = c => state.todos.find(t => t.id === c.todo);
const choreOf = t => state.chores.find(c => c.todo === t.id);
const choreLast = c => choreTodo(c)?.done || c.last;

/** Dagen som passer best fra «due» og litt framover: ledig tid, helst en fridag, og ikke alt husarbeidet på en gang. */
function choreDay(c, due, today = todayISO(), now = Date.now()) {
  const start = due > today ? due : today, slack = c.last ? Math.min(CHORE_AHEAD, Math.max(1, Math.floor(c.every / 4))) : CHORE_AHEAD;
  let best = null;
  for (let n = 0; n <= slack; n++) {
    const iso = addDays(start, n);
    if (!freeSlots(iso, c.minutes, { now })[0]) continue;
    const others = state.chores.filter(x => x.id !== c.id && choreTodo(x) && !choreTodo(x).done && choreTodo(x).date === iso).length;
    const score = (eventsOn(iso).some(isShift) ? 2 : 0) + others * 1.5 + n * 0.3;
    if (!best || score < best.score) best = { iso, score };
  }
  return best?.iso ?? start;
}
/** Legger inn det som nærmer seg. Slettes gjøremålet, regnes runden som hoppet over. Svarer om noe ble endret. */
function planChores(today = todayISO(), now = Date.now()) {
  let changed = false;
  for (const c of state.chores) {
    const t = choreTodo(c);
    if (t && (!t.done || t.done >= today)) continue; // ligger inne, eller ble gjort i dag og kan fortsatt angres
    if (c.todo) { c.last = t ? t.done : today; c.todo = ''; changed = true; }
    const due = c.last ? addDays(c.last, c.every) : today;
    if (due > addDays(today, CHORE_AHEAD)) continue;
    const todo = cleanTodo({ text: c.text, date: choreDay(c, due, today, now), minutes: c.minutes });
    state.todos.push(todo);
    c.todo = todo.id;
    changed = true;
  }
  return changed;
}

function choreStatus(c) {
  const t = choreTodo(c), last = choreLast(c), day = iso => fmt(iso, { day: 'numeric', month: 'long' });
  if (t && !t.done) return `Ligger inne ${t.date <= todayISO() ? 'i dag' : dayName(t.date)}`;
  return last ? `Neste gang rundt ${day(addDays(last, c.every))}` : '';
}
function choreSettings() {
  const { chores } = state, redraw = () => { save(); render(); };
  const every = (value, props) => h('select', props, Object.entries(CHORE_EVERY).sort(([a], [b]) => a - b).map(([n, text]) => h('option', { value: n, selected: Number(n) === value }, text)));
  const length = (value, props) => h('select', props, TODO_MINUTES.map(n => h('option', { value: n, selected: n === value }, remaining(n))));
  const input = h('input', { type: 'text', maxlength: '80', placeholder: 'For eksempel vaske badet', 'aria-label': 'Nytt husarbeid', autocomplete: 'off', enterkeyhint: 'done' });
  const newEvery = every(14, { 'aria-label': 'Hvor ofte' }), newLength = length(30, { 'aria-label': 'Tar omtrent' });
  return h('div', { class: 'group', id: 'chore-settings' },
    h('p', { class: 'setting hint' }, 'Når noe nærmer seg, legges det i Gjøremål på en dag du har tid. Neste runde regnes fra dagen du krysser det av. Sletter du gjøremålet, hoppes runden over.'),
    chores.map(c => h('div', { class: 'setting chore' },
      h('span', {}, c.text, h('small', {}, choreStatus(c))),
      h('button', { type: 'button', class: 'danger', 'aria-label': `Fjern ${c.text}`, title: 'Fjern', onclick: () => change('Husarbeidet er fjernet', () => {
        const x = state.chores.find(y => y.id === c.id), t = choreTodo(x);
        if (t && !t.done) state.todos = state.todos.filter(y => y.id !== t.id);
        state.chores = state.chores.filter(y => y.id !== c.id);
      }) }, '×'),
      h('div', { class: 'pair' },
        every(c.every, { 'aria-label': `Hvor ofte: ${c.text}`, onchange: ev => { c.every = Number(ev.target.value); redraw(); } }),
        length(c.minutes, { 'aria-label': `Hvor lang tid: ${c.text}`, onchange: ev => { c.minutes = Number(ev.target.value); const t = choreTodo(c); if (t && !t.done) t.minutes = c.minutes; redraw(); } })))),
    h('form', { class: 'setting todo-new chore-new', onsubmit: ev => {
      ev.preventDefault();
      if (!input.value.trim()) return input.focus();
      chores.push(...cleanChores([{ text: input.value, every: Number(newEvery.value), minutes: Number(newLength.value) }]));
      redraw();
      $('#chore-settings form input').focus();
    } }, input, newEvery, newLength, h('button', { type: 'submit' }, 'Legg til')),
    !chores.length && h('div', { class: 'setting' }, h('button', { type: 'button', onclick: () => change('Forslagene er lagt inn', () => { state.chores = cleanChores(SUGGESTED_CHORES); }) }, 'Bruk forslag til husarbeid')));
}
