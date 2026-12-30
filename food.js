'use strict';
/* Retter, ukemeny og handleliste, og faste vaner. */
const cleanTexts = list => (Array.isArray(list) ? list : []).filter(t => typeof t === 'string' && t.trim()).map(t => t.trim());
const idOf = x => (typeof x.id === 'string' && x.id ? x.id : newId());
/** { dato: verdi }, uten ugyldige datoer og eventuelt uten det som er eldre enn «days» dager. */
const cleanByDate = (map, clean, days) => Object.fromEntries(Object.entries(map && typeof map === 'object' ? map : {})
  .filter(([iso, v]) => isDate(iso) && (!days || iso >= addDays(todayISO(), -days)) && clean(v)).map(([iso, v]) => [iso, clean(v)]));
const cleanFood = f => ({
  dishes: (Array.isArray(f?.dishes) ? f.dishes : []).filter(d => d && typeof d.name === 'string' && d.name.trim())
    .map(d => ({ id: idOf(d), name: d.name.trim(), items: cleanTexts(d.items) })),
  menu: cleanByDate(f?.menu, v => (typeof v === 'string' ? v : ''), 60), // dato → rett
  bought: cleanByDate(f?.bought, cleanTexts, 60), // dato → varer som er kjøpt til den dagen
  extra: (Array.isArray(f?.extra) ? f.extra : []).filter(x => x && typeof x.text === 'string' && x.text.trim())
    .map(x => ({ id: idOf(x), text: x.text.trim(), done: isDate(x.done) ? x.done : '' })),
});
const cleanHabits = list => (Array.isArray(list) ? list : []).filter(x => x && typeof x.text === 'string' && x.text.trim())
  .map(x => ({ id: idOf(x), text: x.text.trim(), goal: Number.isInteger(x.goal) && x.goal >= 1 && x.goal <= 7 ? x.goal : 7 }));
const cleanHabitLog = map => cleanByDate(map, cleanTexts);

const SUGGESTED_DISHES = [
  { name: 'Taco', items: ['Kjøttdeig', 'Tacolefser', 'Tacokrydder', 'Mais', 'Paprika', 'Rømme', 'Revet ost'] },
  { name: 'Pasta med kjøttsaus', items: ['Pasta', 'Kjøttdeig', 'Hakkede tomater', 'Løk', 'Hvitløk'] },
  { name: 'Laks med poteter', items: ['Laks', 'Poteter', 'Brokkoli', 'Rømme'] },
  { name: 'Kyllingwok', items: ['Kyllingfilet', 'Wokgrønnsaker', 'Nudler', 'Soyasaus'] },
  { name: 'Omelett', items: ['Egg', 'Revet ost', 'Paprika', 'Brød'] },
  { name: 'Tomatsuppe med egg', items: ['Tomatsuppe', 'Egg', 'Makaroni', 'Brød'] },
];

/* ---------- Ukemeny ---------- */
const menuDays = (today = todayISO()) => [0, 1, 2, 3, 4, 5, 6].map(n => addDays(today, n));
const dishOn = iso => state.food.dishes.find(d => d.id === state.food.menu[iso]);
const dayName = (iso, today = todayISO()) => iso === today ? 'i dag' : iso === addDays(today, 1) ? 'i morgen' : fmt(iso, { weekday: 'long' });

/** Retten det er lengst til eller siden du har på menyen. Den som alt er valgt, foreslås ikke på nytt. */
function suggestDish(iso) {
  const { dishes, menu } = state.food;
  const options = dishes.filter(d => dishes.length === 1 || d.id !== menu[iso]).map(d => ({
    id: d.id, tie: Math.random(),
    gap: Math.min(Infinity, ...Object.keys(menu).filter(day => day !== iso && menu[day] === d.id).map(day => Math.abs(Math.round((parse(day) - parse(iso)) / 864e5)))),
  }));
  return options.reduce((a, b) => (!a || b.gap > a.gap || (b.gap === a.gap && b.tie > a.tie) ? b : a), null)?.id;
}
const suggestFor = days => change(days.length === 1 ? 'Ny rett er foreslått' : 'Menyen er fylt ut', () => { for (const iso of days) state.food.menu[iso] = suggestDish(iso); });

/* ---------- Handleliste ---------- */
/** Varene til menyen de neste sju dagene. Lik tekst slås sammen. */
function shoppingItems() {
  const items = new Map();
  for (const iso of menuDays()) for (const text of dishOn(iso)?.items ?? []) {
    const key = text.toLowerCase();
    if (!items.has(key)) items.set(key, { key, text, uses: [] });
    const { uses } = items.get(key);
    if (!uses.some(u => u.iso === iso)) uses.push({ iso, dish: dishOn(iso).name });
  }
  return [...items.values()].map(x => ({ ...x, done: x.uses.every(u => state.food.bought[u.iso]?.includes(x.key)) }));
}
function setBought(item, on) {
  const { bought } = state.food;
  for (const { iso } of item.uses) bought[iso] = (bought[iso] ?? []).filter(k => k !== item.key).concat(on ? item.key : []);
}

/* ---------- Visning på Lister ---------- */
let shoppingDraft = '', dishPickedAt = 0;
/** Sant mens en nedtrekksliste trolig er åpen, så siden ikke tegnes på nytt under den. */
const pickingDish = el => el?.tagName === 'SELECT' && Date.now() - dishPickedAt < 60000;
const emptyList = (text, button, page, name) => h('div', { class: 'empty' }, picture(name), h('p', {}, text), h('button', { type: 'button', onclick: () => openSettings(page) }, button));

function menuSection() {
  const { dishes, menu } = state.food, today = todayISO(), days = menuDays(today), empty = days.filter(iso => !dishOn(iso));
  if (!dishes.length) return h('section', { class: 'todos' }, h('h2', {}, 'Ukemeny'), emptyList('Legg inn retter du liker, så kan du velge middag for hver dag eller få forslag.', 'Legg inn retter', 'food', 'ukemeny'));
  return h('section', { class: 'todos food' },
    h('h2', {}, 'Ukemeny'),
    h('ul', {}, days.map(iso => h('li', { class: 'menu-day' },
      h('span', { class: 'cap' }, dayName(iso, today)),
      h('select', { 'aria-label': `Middag ${dayName(iso, today)}`, 'data-focus': `menu-${iso}`, onpointerdown: () => { dishPickedAt = Date.now(); },
        onchange: ev => { dishPickedAt = 0; if (ev.target.value) menu[iso] = ev.target.value; else delete menu[iso]; save(); render(); } },
        h('option', { value: '' }, 'Ikke valgt'), dishes.map(d => h('option', { value: d.id, selected: d.id === dishOn(iso)?.id }, d.name))),
      h('button', { type: 'button', 'aria-label': `Foreslå middag ${dayName(iso, today)}`, title: 'Foreslå', 'data-focus': `suggest-${iso}`,
        onclick: () => suggestFor([iso]) }, '↻')))),
    h('div', { class: 'actions' },
      empty.length > 0 && h('button', { type: 'button', 'data-focus': 'suggest-all', onclick: () => suggestFor(empty) }, empty.length === 7 ? 'Foreslå hele uka' : 'Foreslå resten av uka'),
      h('button', { type: 'button', onclick: () => openSettings('food') }, 'Endre retter')));
}

function shoppingSection() {
  const { extra } = state.food, today = todayISO(), items = shoppingItems().sort((a, b) => a.done - b.done),
    own = extra.filter(x => !x.done || x.done === today).sort((a, b) => !!a.done - !!b.done);
  const left = items.filter(x => !x.done).length + own.filter(x => !x.done).length, any = items.length + own.length > 0;
  const input = h('input', { type: 'text', maxlength: '100', placeholder: 'Ny vare', 'aria-label': 'Ny vare', autocomplete: 'off', enterkeyhint: 'done',
    value: shoppingDraft, 'data-focus': 'shopping-new', oninput: ev => { shoppingDraft = ev.target.value; } });
  return h('section', { class: 'todos' },
    h('h2', {}, 'Handleliste', any && h('small', {}, left ? `${left} igjen` : 'Alt er kjøpt')),
    shoppingNote(),
    any ? h('ul', { class: 'cap-notes' },
      items.map(x => checkRow({ text: x.text, note: x.uses.map(u => `${u.dish} ${dayName(u.iso, today)}`).join(', '), checked: x.done,
        focus: `buy-${encodeURIComponent(x.key)}`, toggle: on => setBought(x, on) })),
      own.map(x => checkRow({ text: x.text, checked: !!x.done, focus: `extra-${x.id}`, toggle: on => { x.done = on ? todayISO() : ''; },
        remove: () => change('Varen er slettet', () => { state.food.extra = state.food.extra.filter(y => y.id !== x.id); }) })))
      : h('div', { class: 'empty' }, picture('handleliste'), h('p', {}, 'Listen er tom. Varene til rettene i ukemenyen kommer hit av seg selv.')),
    h('form', { class: 'todo-new', onsubmit: ev => {
      ev.preventDefault();
      const text = input.value.trim();
      if (text) {
        // Rydd bort det som ble kjøpt tidligere dager
        state.food.extra = state.food.extra.filter(x => !x.done || x.done === todayISO()).concat({ id: newId(), text, done: '' });
        if (!save()) return;
        shoppingDraft = '';
        render();
      }
      $('#lists [data-focus="shopping-new"]').focus();
    } }, input, h('button', { type: 'submit' }, 'Legg til')));
}

/* ---------- Vaner ---------- */
let habitsLastWeek = false;
const habitDone = (id, iso) => !!state.habitLog[iso]?.includes(id);
function setHabit(id, iso, on) {
  const x = state.settings.habits.find(y => y.id === id), week = weekOf(todayISO()), before = habitCount(id, week);
  const ids = (state.habitLog[iso] ?? []).filter(x => x !== id).concat(on ? id : []);
  if (ids.length) state.habitLog[iso] = ids; else delete state.habitLog[iso];
  if (x && before < x.goal && habitCount(id, week) >= x.goal) celebrate('ukemaal', `Ukemålet er nådd: ${x.text}`);
}
const weekOf = iso => [0, 1, 2, 3, 4, 5, 6].map(n => addDays(mondayOf(iso), n));
const habitCount = (id, week) => week.filter(iso => habitDone(id, iso)).length;

const ringShown = new Map();
/** Ring som fylles mot ukemålet, med hake når det er nådd. Teksten ved siden av sier det samme. */
function habitRing(id, n, goal) {
  const part = Math.min(1, n / goal), before = ringShown.get(id) ?? part, box = document.createElement('template');
  box.innerHTML = `<svg class="ring" viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="16"/>${part ? `<circle class="full" cx="20" cy="20" r="16" pathLength="100" stroke-dasharray="100" stroke-dashoffset="${100 - part * 100}"/>` : ''}${
    part === 1 ? '<path d="M14 20.5l4.2 4.2 8-9"/>' : `<text x="20" y="20">${n}</text>`}</svg>`;
  ringShown.set(id, part);
  if (part && before !== part && !calm.matches) box.content.querySelector('.full').animate([{ strokeDashoffset: 100 - before * 100 }, { strokeDashoffset: 100 - part * 100 }], { duration: 500, easing: 'ease-out' });
  return box.content.firstChild;
}

function habitSection(iso) {
  const { habits } = state.settings;
  if (!habits.length) return h('section', { class: 'todos' }, h('h2', {}, 'Vaner'), emptyList('Legg inn noe du vil gjøre fast, så ser du hvordan det går fra uke til uke.', 'Legg inn vaner', 'habits', 'vaner'));
  const week = weekOf(iso), shown = habitsLastWeek ? weekOf(addDays(iso, -7)) : week;
  const status = x => { const n = habitCount(x.id, week); return `${n} av ${x.goal} denne uka${n >= x.goal ? ', målet er nådd' : ''}`; };
  return h('section', { class: 'todos' },
    h('h2', {}, 'Vaner'),
    h('ul', {}, habits.map(x => checkRow({ text: x.text, note: status(x), checked: habitDone(x.id, iso), focus: `habit-${x.id}`, action: habitRing(x.id, habitCount(x.id, week), x.goal), toggle: on => setHabit(x.id, iso, on) }))),
    h('div', { class: 'habit-overview' },
      h('table', { class: 'habit-week' },
        h('caption', {}, `Uke ${weekNumber(shown[0])}`),
        h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Vane'), shown.map(day => h('th', { scope: 'col', class: day === iso && 'today' },
          h('abbr', { title: fmt(day, { weekday: 'long' }) }, fmt(day, { weekday: 'long' }).slice(0, 2)))))),
        h('tbody', {}, habits.map(x => h('tr', {}, h('th', { scope: 'row' }, x.text, h('small', {}, `${habitCount(x.id, shown)} av ${x.goal}`)),
          shown.map(day => h('td', {}, h('label', {}, h('input', { type: 'checkbox', checked: habitDone(x.id, day), disabled: day > iso,
            'aria-label': `${x.text} ${fmt(day, { weekday: 'long', day: 'numeric', month: 'long' })}`, 'data-focus': `habit-${x.id}-${day}`,
            onchange: ev => { setHabit(x.id, day, ev.target.checked); save(); settle(); } })))))))),
      h('button', { type: 'button', 'data-focus': 'habit-shift', onclick: () => { habitsLastWeek = !habitsLastWeek; render(); } }, habitsLastWeek ? 'Vis denne uka' : 'Vis forrige uke'),
      h('button', { type: 'button', onclick: () => openSettings('habits') }, 'Endre vaner')));
}

/* ---------- Innstillinger ---------- */
let openDish = '';
function foodSettings() {
  const redraw = () => { save(); renderSettings(); };
  const input = h('input', { type: 'text', maxlength: '80', placeholder: 'Ny rett', 'aria-label': 'Ny rett', autocomplete: 'off', enterkeyhint: 'done' });
  return h('div', { class: 'group', id: 'food-settings' },
    h('p', { class: 'setting hint' }, 'Rettene kan velges i ukemenyen på Lister-fanen, og varene havner på handlelisten.'),
    state.food.dishes.map(d => h('details', { class: 'setting dish', open: d.id === openDish, ontoggle: ev => { if (ev.target.open) openDish = d.id; else if (openDish === d.id) openDish = ''; } },
      h('summary', {}, h('span', {}, d.name), h('small', {}, d.items.length === 1 ? '1 vare' : `${d.items.length} varer`)),
      h('label', { class: 'field' }, 'Navn', h('input', { type: 'text', maxlength: '80', value: d.name, autocomplete: 'off',
        onchange: ev => { if (ev.target.value.trim()) { d.name = ev.target.value.trim(); redraw(); } else ev.target.value = d.name; } })),
      h('label', { class: 'field' }, 'Varer, én på hver linje', h('textarea', { rows: Math.max(4, d.items.length + 1), maxlength: '2000',
        onchange: ev => { d.items = cleanTexts(ev.target.value.split('\n')); redraw(); } }, d.items.join('\n'))),
      h('button', { type: 'button', class: 'danger', onclick: () => change('Retten er fjernet', () => { state.food.dishes = state.food.dishes.filter(x => x.id !== d.id); }) }, 'Fjern retten'))),
    h('form', { class: 'setting todo-new', onsubmit: ev => {
      ev.preventDefault();
      const name = input.value.trim();
      if (!name) return input.focus();
      const dish = { id: newId(), name, items: [] };
      state.food.dishes.push(dish);
      openDish = dish.id;
      redraw();
      $('#food-settings details[open] textarea').focus();
    } }, input, h('button', { type: 'submit' }, 'Legg til')),
    !state.food.dishes.length && h('div', { class: 'setting' },
      h('button', { type: 'button', onclick: () => { state.food.dishes = cleanFood({ dishes: SUGGESTED_DISHES }).dishes; redraw(); } }, 'Bruk forslag til retter')));
}
function habitSettings() {
  const { habits } = state.settings, redraw = () => { save(); renderSettings(); };
  const goal = (value, props) => h('select', { class: 'goal', 'aria-label': 'Mål', ...props },
    [1, 2, 3, 4, 5, 6, 7].map(n => h('option', { value: n, selected: n === value }, n === 7 ? 'Hver dag' : `${n} i uka`)));
  const input = h('input', { type: 'text', maxlength: '80', placeholder: 'For eksempel trening', 'aria-label': 'Ny vane', autocomplete: 'off', enterkeyhint: 'done' });
  const target = goal(3);
  return h('div', { class: 'group', id: 'habit-settings' },
    h('p', { class: 'setting hint' }, 'Vises på Lister-fanen med avkryssing og oversikt over uka.'),
    habits.map(x => h('div', { class: 'setting step' }, h('span', {}, x.text),
      goal(x.goal, { 'aria-label': `Mål for ${x.text}`, onchange: ev => { x.goal = Number(ev.target.value); save(); } }),
      h('button', { type: 'button', class: 'danger', 'aria-label': `Fjern ${x.text}`, title: 'Fjern',
        onclick: () => change('Vanen er fjernet', () => { state.settings.habits = state.settings.habits.filter(y => y.id !== x.id); }) }, '×'))),
    h('form', { class: 'setting todo-new', onsubmit: ev => {
      ev.preventDefault();
      const text = input.value.trim();
      if (text) { habits.push({ id: newId(), text, goal: Number(target.value) }); redraw(); }
      $('#habit-settings form input').focus();
    } }, input, target, h('button', { type: 'submit' }, 'Legg til')));
}
