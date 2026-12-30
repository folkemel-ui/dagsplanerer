'use strict';
/* Oppskrifter, frokost og matpakke for uka, og matbudsjett. */

/* ---------- Oppskrift ---------- */
/** Bare vanlige nettadresser, så en sikkerhetskopi ikke kan legge inn noe annet. */
function cleanLink(v) {
  const text = typeof v === 'string' ? v.trim() : '';
  if (!text) return '';
  try {
    const url = new URL(/^[a-z][a-z\d+.-]*:/i.test(text) ? text : `https://${text}`);
    return ['http:', 'https:'].includes(url.protocol) && url.hostname.includes('.') ? url.href : '';
  } catch { return ''; }
}
function openRecipe(id, iso) {
  const d = state.food.dishes.find(x => x.id === id), box = $('#recipe');
  if (!d) return;
  const n = iso ? dinnersFrom(iso) : 1, steps = d.recipe.split('\n').map(s => s.trim()).filter(Boolean);
  const facts = [d.minutes > 0 && remaining(d.minutes), d.portions > 0 && `${d.portions * n} ${d.portions * n === 1 ? 'porsjon' : 'porsjoner'}`, n > 1 && `til ${n} dager`].filter(Boolean).join(', ');
  box.replaceChildren(...[
    h('h2', { id: 'recipe-title' }, d.name),
    facts && h('p', { class: 'muted' }, facts),
    d.items.length > 0 && [h('h3', {}, 'Varer'), h('ul', {}, d.items.map(text => { const x = parseItem(text); return h('li', {}, x.amount ? `${x.name}, ${amountText(x.unit, x.amount * n)}` : x.name); }))],
    steps.length > 0 && [h('h3', {}, 'Slik gjør du'), h('ol', {}, steps.map(s => h('li', {}, s.replace(/^\d+[.)]\s+/, ''))))],
    d.link && h('p', {}, h('a', { href: d.link, target: '_blank', rel: 'noopener noreferrer' }, `Åpne oppskriften på ${new URL(d.link).hostname.replace(/^www\./, '')}`)),
    !steps.length && !d.link && h('p', { class: 'muted' }, 'Retten har ingen oppskrift ennå.'),
    h('div', { class: 'actions' },
      h('button', { type: 'button', class: 'primary', onclick: () => box.close() }, 'Lukk'),
      h('button', { type: 'button', onclick: () => { box.close(); openDish = d.id; openSettings('food'); $('#food-settings details[open]')?.scrollIntoView({ block: 'start' }); } }, 'Endre retten')),
  ].flat().filter(Boolean));
  box.showModal();
  box.scrollTop = 0;
}
/** Navnet på dagens rett, som åpner oppskriften. Rester viser retten de kommer fra. */
function dishLink(iso, focus, more = '') {
  const m = menuOn(iso), dish = m?.dish ?? m?.from;
  return dish ? [h('button', { type: 'button', class: 'dish-link', 'data-focus': focus, onclick: () => openRecipe(dish.id, m.dish && iso) }, m.name), more] : m?.name;
}
/** Det som må opp av fryseren kvelden før middagen «iso». */
const thawFor = iso => { const d = dishOn(iso); return d?.thaw ? { text: `Ta ${d.thaw[0].toLowerCase()}${d.thaw.slice(1)} opp av fryseren`, dish: d.name } : null; };

/* ---------- Frokost og matpakke ---------- */
const DISH_MEALS = { dinner: 'Middag', breakfast: 'Frokost', lunch: 'Matpakke' };
const SUGGESTED_BASICS = [
  { name: 'Brødskiver med pålegg', meal: 'breakfast', items: ['Brød', 'Smør', 'Ost', 'Kokt skinke', 'Agurk'] },
  { name: 'Havregrøt', meal: 'breakfast', items: ['Havregryn', 'Melk', 'Bananer'] },
  { name: 'Yoghurt med müsli', meal: 'breakfast', items: ['Yoghurt', 'Müsli', 'Epler'] },
  { name: 'Matpakke med brød', meal: 'lunch', items: ['Brød', 'Smør', 'Brunost', 'Leverpostei', 'Paprika'] },
  { name: 'Wrap med kylling', meal: 'lunch', items: ['Tacolefser', 'Kyllingfilet', 'Salat', 'Rømme'] },
];
const mealPick = meal => state.food.dishes.find(d => d.id === state.food.picks[meal] && d.meal === meal);
/** Varer til frokost og matpakke handles for en uke om gangen. Matpakke trengs bare når du har vakt. */
function weeklyUses(today = todayISO()) {
  return ['breakfast', 'lunch'].flatMap(meal => {
    const d = mealPick(meal);
    if (!d || (meal === 'lunch' && !menuDays(today).some(iso => eventsOn(iso).some(isShift)))) return [];
    return d.items.map(text => ({ text, meal })).filter(({ text }) => { const date = state.food.weekBought[meal]?.[parseItem(text).key]; return !date || date === today || date <= addDays(today, -7); });
  });
}
function weeklyMeals() {
  const row = meal => {
    const options = state.food.dishes.filter(d => d.meal === meal);
    return h('li', { class: 'menu-day' }, h('span', { class: 'cap' }, DISH_MEALS[meal]),
      h('select', { 'aria-label': `${DISH_MEALS[meal]} denne uka`, 'data-focus': `pick-${meal}`, onpointerdown: () => { dishPickedAt = Date.now(); },
        onchange: ev => { dishPickedAt = 0; state.food.picks[meal] = ev.target.value; save(); render(); } },
        h('option', { value: '' }, 'Ikke valgt'), options.map(d => h('option', { value: d.id, selected: d.id === mealPick(meal)?.id }, d.name))));
  };
  const any = state.food.dishes.some(d => d.meal !== 'dinner');
  return [h('h3', { class: 'aisle' }, 'Frokost og matpakke'),
    any ? h('ul', {}, row('breakfast'), row('lunch')) : null,
    h('p', { class: 'muted list-hint' }, any ? 'Varene kommer på handlelisten én gang i uka. Matpakken bare når du har vakt.' : 'Velg hva du spiser til vanlig, så kommer brød og pålegg på handlelisten.'),
    !any && h('div', { class: 'actions' }, h('button', { type: 'button', 'data-focus': 'basics', onclick: () => change('Forslagene er lagt inn', () => {
      state.food.dishes.push(...cleanFood({ dishes: SUGGESTED_BASICS }).dishes);
    }) }, 'Bruk forslag'))];
}

/* ---------- Matbudsjett ---------- */
let spentDraft = '', spentOpen = false;
const cleanSpent = list => (Array.isArray(list) ? list : []).filter(x => isDate(x?.date) && amount(x.amount) > 0 && x.date >= addDays(todayISO(), -400)).map(x => ({ id: idOf(x), date: x.date, amount: x.amount }));
const spentIn = test => state.food.spent.filter(x => test(x.date)).reduce((sum, x) => sum + x.amount, 0);
const spentWeek = iso => spentIn(date => mondayOf(date) === mondayOf(iso));
/** «1 234,50», «349 kr» og «349.90» til et tall, ellers 0. */
const toAmount = text => amount(Number(text.replace(/kr\.?|\s/gi, '').replace(',', '.') || NaN));
function budgetSection(today = todayISO()) {
  const { spent, budget } = state.food, month = today.slice(0, 7), used = spentIn(date => date.startsWith(month)), name = iso => fmt(iso, { month: 'long' });
  const input = h('input', { type: 'text', inputmode: 'decimal', maxlength: '12', placeholder: 'Handlet for, kr', 'aria-label': 'Handlet for, i kroner', autocomplete: 'off', enterkeyhint: 'done',
    value: spentDraft, 'data-focus': 'spent-new', oninput: ev => { spentDraft = ev.target.value; } });
  const months = [...new Set(spent.map(x => x.date.slice(0, 7)))].filter(m => m !== month).sort().reverse().slice(0, 6);
  return h('section', { class: 'todos budget' },
    h('h2', {}, 'Matbudsjett'),
    h('form', { class: 'todo-new', onsubmit: ev => {
      ev.preventDefault();
      const sum = toAmount(input.value);
      if (!sum) { toast('Skriv inn et beløp, for eksempel 349,90.'); return input.focus(); }
      spentDraft = '';
      change(`${kr(sum)} er lagt til`, () => { state.food.spent.push({ id: newId(), date: todayISO(), amount: sum }); });
    } }, input, h('button', { type: 'submit' }, 'Legg til')),
    (used > 0 || spent.length > 0 || budget > 0) && h('dl', { class: 'sums' },
      h('div', {}, h('dt', {}, 'Denne uka'), h('dd', {}, kr(spentWeek(today)))),
      h('div', {}, h('dt', {}, capital(name(today))), h('dd', {}, kr(used), budget > 0 && h('small', { class: used > budget ? 'warn' : 'muted' }, used > budget ? `${kr(used - budget)} over budsjettet` : `${kr(budget - used)} igjen av ${kr(budget)}`))),
      months.map(m => h('div', {}, h('dt', {}, capital(name(`${m}-01`))), h('dd', {}, kr(spentIn(date => date.startsWith(m))))))),
    spent.length > 0 && h('details', { open: spentOpen, ontoggle: ev => { spentOpen = ev.target.open; } },
      h('summary', { 'data-focus': 'spent' }, 'Siste handleturer'),
      h('ul', { class: 'cap-notes' }, [...spent].reverse().sort((a, b) => b.date.localeCompare(a.date)).slice(0, 10).map(x => h('li', { class: 'stock' }, h('span', {}, kr(x.amount), h('small', {}, fmt(x.date, { weekday: 'long', day: 'numeric', month: 'long' }))),
        h('button', { type: 'button', 'aria-label': `Slett ${kr(x.amount)}`, onclick: () => change('Handleturen er slettet', () => { state.food.spent = state.food.spent.filter(y => y.id !== x.id); }) }, 'Slett'))))));
}
function budgetSettings() {
  return h('div', { class: 'group', id: 'budget-settings' },
    h('label', { class: 'setting' }, h('span', {}, 'Budsjett for mat', h('small', {}, 'Kroner i måneden. La stå tomt hvis du bare vil se summen.')),
      h('input', { type: 'text', inputmode: 'numeric', autocomplete: 'off', value: state.food.budget || '', onchange: ev => {
        const text = ev.target.value.trim(), sum = Math.round(toAmount(text));
        if (text && !sum) toast('Skriv inn et beløp i hele kroner.'); else { state.food.budget = sum; save(); }
        ev.target.value = state.food.budget || '';
      } })));
}
