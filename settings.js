'use strict';
/* Fane 3: Innstillinger. */
let settingsPage = '';
/** Gruppene i menyen: farge, og sidene med ikonene sine. */
const SETTINGS_GROUPS = {
  Jobb: ['green', { pay: 'loenn', checklist: 'huskeliste', travel: 'bane' }],
  Hverdag: ['blue', { routine: 'staa-opp', steps: 'morgenrutine', habits: 'vaner' }],
  Hjem: ['plum', { chores: 'husarbeid', birthdays: 'gave', packing: 'koffert' }],
  Mat: ['orange', { food: 'maaltid', shop: 'handlekurv', meals: 'klokke' }],
  App: ['grey', { calendar: 'varsel', general: 'utseende', data: 'kopi' }],
};
function openSettings(page) { settingsPage = page; showTab('settings'); }
/** Sidene i Innstillinger: tittel, kort status til menyen, og innhold. */
function settingsPages() {
  const s = state.settings, r = s.routine, { home, work } = s.travel;
  const sum = steps => remaining(sumMinutes(steps) / MIN) || '0 min';
  return {
    routine: ['Dagsrytme', r.on ? `Opp senest ${r.wake}, ${remaining(r.sleep)} søvn` : 'Av', routineSettings],
    steps: ['Morgen- og kveldsrutine', `Morgen ${r.split ? 'etter type vakt' : sum(r.steps)}, kveld ${sum(r.evening)}`, stepSettings],
    food: ['Retter', count(state.food.dishes.length, 'rett', 'retter'), foodSettings],
    shop: ['Handling og budsjett', state.food.budget > 0 ? `${kr(state.food.budget)} i måneden` : 'Uten budsjett',
      () => [h('h2', {}, 'Matbudsjett'), budgetSettings(), h('h2', {}, 'Har hjemme'), pantrySettings(), h('h2', { id: 'aisle-title' }, 'Rekkefølge i butikken'), aisleSettings()]],
    meals: ['Måltider i tidslinjen', count(r.meals.length, 'måltid', 'måltider'), mealEditor],
    habits: ['Vaner', count(s.habits.length, 'vane', 'vaner'), habitSettings],
    chores: ['Husarbeid', state.chores.length ? `${state.chores.length} på rundgang` : 'Ikke satt opp', choreSettings],
    birthdays: ['Bursdager', count(state.birthdays.length, 'bursdag', 'bursdager'), birthdaySettings],
    packing: ['Pakkelister', count(state.packing.lists.length, 'liste', 'lister'), packingSettings],
    travel: ['Reise til jobb', home && work ? `${home.name} til ${work.name}` : 'Ikke satt opp', travelSettings],
    pay: ['Lønn', s.pay.rate > 0 ? `${s.pay.rate.toLocaleString('nb-NO')} kr i timen` : 'Timesats mangler', paySettings],
    checklist: ['Huskeliste for vakter', count(s.checklist.length, 'ting', 'ting'), checklistSettings],
    calendar: ['Varsler på iPhone', calendarStale() ? 'Bør oppdateres' : state.calendar.until ? 'Oppdatert' : 'Ikke satt opp', calendarSettings],
    general: ['Utseende og kalender', { system: 'Følger systemet', light: 'Lyst', dark: 'Mørkt' }[s.theme], generalSettings],
    data: ['Data', backupStatus().replace(/\.$/, ''), dataSettings],
  };
}
function renderSettings() {
  const pages = settingsPages(), page = pages[settingsPage];
  if (page) return $('#settings').replaceChildren(
    h('button', { type: 'button', class: 'back', onclick: () => { const from = settingsPage; openSettings(''); const row = $(`[data-page="${from}"]`); row.scrollIntoView({ block: 'center' }); row.focus({ preventScroll: true }); } }, '‹ Innstillinger'),
    h('h1', {}, page[0]), ...[page[2]()].flat().filter(Boolean));
  $('#settings').replaceChildren(h('h1', {}, 'Innstillinger'),
    ...Object.entries(SETTINGS_GROUPS).flatMap(([name, [color, items]]) => [h('h2', {}, name), h('ul', { class: 'link-list', color }, Object.entries(items).map(([key, image]) => {
      const [title, status] = pages[key];
      return h('li', {}, h('button', { type: 'button', 'data-page': key, onclick: () => openSettings(key) }, h('span', { class: 'tile' }, icon(image)), h('span', {}, h('strong', {}, title), h('small', {}, status)), h('span', { class: 'until', 'aria-hidden': 'true' }, '›')));
    }))]));
}
function checklistSettings() {
  const list = state.settings.checklist;
  const input = h('input', { type: 'text', maxlength: '100', placeholder: 'For eksempel nøkler', 'aria-label': 'Ny ting på huskelisten', autocomplete: 'off', enterkeyhint: 'done' });
  return h('div', { class: 'group', id: 'checklist-settings' },
    h('p', { class: 'setting hint' }, 'Vises på I dag-fanen når du har vakt, med ny avkryssing hver gang.'),
    list.map(c => h('div', { class: 'setting' }, h('span', {}, c.text),
      h('button', { type: 'button', class: 'danger', 'aria-label': `Fjern ${c.text}`,
        onclick: () => change('Fjernet fra huskelisten', () => { state.settings.checklist = state.settings.checklist.filter(x => x.id !== c.id); }) }, 'Fjern'))),
    addForm({ class: 'setting todo-new' }, () => {
      const text = input.value.trim();
      if (text) { list.push({ id: newId(), text }); save(); renderSettings(); }
      $('#checklist-settings input').focus();
    }, input));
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
      h('span', {}, 'Lagre sikkerhetskopi', h('small', {}, `${backupStatus()} Alt du har lagt inn, finnes bare på denne enheten.`)),
      h('button', { type: 'button', onclick: exportFile }, 'Lagre kopi')),
    h('div', { class: 'setting' },
      h('span', {}, 'Hent sikkerhetskopi', h('small', {}, 'Erstatter alt som ligger i appen nå.')),
      h('button', { type: 'button', onclick: () => file.click() }, 'Velg fil'), file),
    h('div', { class: 'setting' },
      h('span', {}, 'Slett alle avtaler', h('small', {}, `${state.events.length} lagret. Gjentatte avtaler telles én gang.`)),
      h('button', { type: 'button', class: 'danger', disabled: !state.events.length, onclick: () => {
        if (confirm('Slette alle avtalene i kalenderen?')) change('Alle avtaler er slettet', () => { state.events = []; });
      } }, 'Slett alle')));
}
function applyTheme() {
  document.documentElement.dataset.accent = state.settings.accent;
  if (state.settings.theme === 'system') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = state.settings.theme;
}
