'use strict';
/* Bursdager med gaveideer. De vises som heldagsavtaler, men lagres for seg og endres under Innstillinger. */
const GIFT_DAYS = 14; // så mange dager før kommer beskjeden om gave
const MONTHS = Array.from({ length: 12 }, (_, i) => new Date(2024, i, 1).toLocaleDateString('nb-NO', { month: 'long' }));
const isYear = y => Number.isInteger(y) && y >= 1900 && y <= new Date().getFullYear();
const cleanBirthdays = list => (Array.isArray(list) ? list : []).filter(p => p && typeof p.name === 'string' && p.name.trim() && isDate(`2024-${p.day}`)).map(p => ({
  id: idOf(p), name: p.name.trim().slice(0, 60), day: p.day, // MM-DD
  year: isYear(p.year) ? p.year : 0, // fødselsår, 0 når det er ukjent
  gift: p.gift !== false, ideas: cleanTexts(p.ideas).map(t => t.slice(0, 120)),
  ready: isDate(p.ready) ? p.ready : '', // bursdagen gaven er ordnet til
  later: isDate(p.later) ? p.later : '', // ikke vis beskjeden før denne dagen
}));
/** Bursdagen i et gitt år. 29. februar feires 28. når det ikke er skuddår. */
const birthdayIn = (p, year) => (isDate(`${year}-${p.day}`) ? `${year}-${p.day}` : `${year}-02-28`);
function nextBirthday(p, today = todayISO()) {
  const year = Number(today.slice(0, 4)), iso = birthdayIn(p, year);
  return iso >= today ? iso : birthdayIn(p, year + 1);
}
function birthdayTitle(p, iso) {
  const age = p.year ? Number(iso.slice(0, 4)) - p.year : 0;
  return age > 0 ? `${p.name} fyller ${age} år` : `${p.name} har bursdag`;
}
const birthdayEvents = iso => state.birthdays.filter(p => birthdayIn(p, iso.slice(0, 4)) === iso).map(p =>
  ({ ...cleanEvent({ id: `bursdag-${p.id}`, title: birthdayTitle(p, iso), date: iso, allDay: true, color: 'plum' }), birthday: p.id }));
const daysTo = (iso, today = todayISO()) => Math.round((parse(iso) - parse(today)) / (24 * 60 * MIN));
const inDays = n => (n === 0 ? 'i dag' : n === 1 ? 'i morgen' : `om ${n} dager`);

/** Beskjeden på I dag, fra to uker før og til gaven er ordnet. */
function giftNotes(today = todayISO()) {
  return state.birthdays.map(p => ({ p, day: nextBirthday(p, today) }))
    .filter(({ p, day }) => p.gift && p.ready !== day && daysTo(day, today) <= GIFT_DAYS && !(p.later > today))
    .sort((a, b) => a.day.localeCompare(b.day)).map(({ p, day }) => {
      const left = daysTo(day, today), wait = left > 7 ? 7 : left > 2 ? left - 2 : 0, of = id => state.birthdays.find(x => x.id === id);
      return h('div', { class: 'shop-note learn' },
        h('p', {}, h('strong', {}, `${birthdayTitle(p, day)} ${inDays(left)}. `), p.ideas.length ? `Gaveideer: ${p.ideas.join(', ')}.` : 'Du har ingen gaveideer ennå.'),
        h('button', { type: 'button', 'data-focus': `gift-ready-${p.id}`, onclick: () => change('Gaven er ordnet', () => { of(p.id).ready = day; }) }, 'Gaven er ordnet'),
        h('button', { type: 'button', 'data-focus': `gift-ideas-${p.id}`, onclick: () => openBirthday(p.id) }, 'Gaveideer'),
        wait > 0 && h('button', { type: 'button', 'data-focus': `gift-later-${p.id}`, onclick: () => change(`Du får ny beskjed om ${wait} ${wait === 1 ? 'dag' : 'dager'}`, () => { of(p.id).later = addDays(today, wait); }) }, 'Senere'));
    });
}
/** Til iPhone-kalenderen: selve dagen, og når det er på tide å tenke på gave. */
function birthdayAlerts(iso) {
  const due = addDays(iso, GIFT_DAYS);
  return [...birthdayEvents(iso).map(e => e.title),
    ...state.birthdays.filter(p => p.gift && birthdayIn(p, due.slice(0, 4)) === due && p.ready !== due).map(p => `Finn gave: ${birthdayTitle(p, due)} ${fmt(due, { day: 'numeric', month: 'long' })}`)];
}

let openPerson = '';
function openBirthday(id) {
  openPerson = id;
  openSettings('birthdays');
  $(`[data-person="${id}"]`)?.scrollIntoView({ block: 'nearest' });
}
/** Dag, måned og fødselsår. read() svarer med verdiene, eller null etter å ha sagt hva som er feil. */
function birthdayFields(p, label, onchange) {
  const [m, d] = p.day.split('-').map(Number);
  const day = h('select', { 'aria-label': `Dag${label}`, onchange }, Array.from({ length: 31 }, (_, i) => h('option', { value: i + 1, selected: i + 1 === d }, `${i + 1}.`)));
  const month = h('select', { 'aria-label': `Måned${label}`, onchange }, MONTHS.map((text, i) => h('option', { value: i + 1, selected: i + 1 === m }, text)));
  const year = h('input', { type: 'text', inputmode: 'numeric', maxlength: '4', class: 'year', placeholder: 'Født år', 'aria-label': `Fødselsår, valgfritt${label}`, autocomplete: 'off', value: p.year || '', onchange });
  const read = () => {
    const value = `${month.value.padStart(2, '0')}-${day.value.padStart(2, '0')}`, born = year.value.trim();
    if (!isDate(`2024-${value}`)) { toast(`${MONTHS[month.value - 1]} har ikke ${day.value} dager.`); return null; }
    if (born && !isYear(Number(born))) { toast('Skriv fødselsåret med fire sifre, eller la det stå tomt.'); return null; }
    return { day: value, year: Number(born) || 0 };
  };
  return { els: [day, month, year], read };
}
function birthdayCard(p) {
  const next = nextBirthday(p), left = daysTo(next), redraw = () => { save(); renderSettings(); };
  const idea = h('input', { type: 'text', maxlength: '120', placeholder: 'Ny gaveide', 'aria-label': `Ny gaveide til ${p.name}`, autocomplete: 'off', enterkeyhint: 'done' });
  const fields = birthdayFields(p, ` for ${p.name}`, () => { const v = fields.read(); if (v) Object.assign(p, v); redraw(); });
  return h('details', { class: 'person', 'data-person': p.id, open: openPerson === p.id, ontoggle: ev => { if (ev.target.open) openPerson = p.id; else if (openPerson === p.id) openPerson = ''; } },
    h('summary', { class: 'setting' }, h('span', {}, p.name, h('small', {}, `${fmt(next, { day: 'numeric', month: 'long' })}, ${p.year && next.slice(0, 4) > p.year ? `fyller ${next.slice(0, 4) - p.year} år ` : ''}${inDays(left)}${p.ideas.length ? `. ${count(p.ideas.length, 'gaveide', 'gaveideer')}` : ''}`)), h('span', { class: 'until', 'aria-hidden': 'true' }, '›')),
    p.ideas.map((text, i) => h('div', { class: 'setting step' }, h('span', {}, text), h('button', { type: 'button', class: 'danger', 'aria-label': `Fjern ${text}`, title: 'Fjern',
      onclick: () => change('Gaveideen er fjernet', () => { state.birthdays.find(x => x.id === p.id).ideas.splice(i, 1); }) }, '×'))),
    h('form', { class: 'setting todo-new', onsubmit: ev => {
      ev.preventDefault();
      if (idea.value.trim()) { p.ideas.push(idea.value.trim()); redraw(); }
      $(`[data-person="${p.id}"] form input`).focus();
    } }, idea, h('button', { type: 'submit' }, 'Legg til')),
    routineToggle(p, 'gift', 'Minn meg om gave', 'To uker før, til gaven er ordnet'),
    p.gift && left <= GIFT_DAYS && h('label', { class: 'setting' }, h('span', {}, 'Gaven er ordnet'),
      h('input', { type: 'checkbox', checked: p.ready === next, onchange: ev => { p.ready = ev.target.checked ? next : ''; p.later = ''; redraw(); } })),
    h('div', { class: 'setting chore-new' }, fields.els),
    h('div', { class: 'setting' }, h('button', { type: 'button', class: 'danger', onclick: () => change('Bursdagen er fjernet', () => { state.birthdays = state.birthdays.filter(x => x.id !== p.id); }) }, `Fjern ${p.name}`)));
}
function birthdaySettings() {
  const name = h('input', { type: 'text', maxlength: '60', placeholder: 'Navn', 'aria-label': 'Navn', autocomplete: 'off' });
  const fields = birthdayFields({ day: todayISO().slice(5), year: 0 }, '');
  const people = [...state.birthdays].sort((a, b) => nextBirthday(a).localeCompare(nextBirthday(b)) || a.name.localeCompare(b.name, 'nb'));
  return [
    h('div', { class: 'group', id: 'birthday-settings' },
      h('form', { class: 'setting todo-new chore-new', onsubmit: ev => {
        ev.preventDefault();
        if (!name.value.trim()) return name.focus();
        const v = fields.read();
        if (!v) return;
        const [p] = cleanBirthdays([{ name: name.value, ...v }]);
        state.birthdays.push(p);
        openPerson = p.id;
        save(); renderSettings();
        toast(`${p.name} er lagt til.`);
      } }, name, fields.els, h('button', { type: 'submit' }, 'Legg til')),
      h('p', { class: 'setting hint' }, 'Året er valgfritt. Bursdagen vises i kalenderen hvert år, og du får beskjed på I dag to uker før, så du rekker å ordne gave.')),
    people.length > 0 && h('div', { class: 'group' }, people.map(birthdayCard)),
  ];
}
