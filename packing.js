'use strict';
/* Pakkelister som brukes på nytt. En tur får sin egen kopi av listen, så avkryssing og tillegg ikke endrer den faste. */
const PACK_SHOW = 2; // så mange dager før avreise vises pakkingen på I dag
const PACK_KEEP = 14; // så lenge blir turen liggende etter avreise, til pakkingen hjem
const SUGGESTED_PACKING = {
  Helgetur: ['Lader', 'Tannbørste og toalettsaker', 'Undertøy og sokker', 'Skift', 'Nattøy', 'Medisiner', 'Lommebok og nøkler'],
  Hytte: ['Lader', 'Tannbørste og toalettsaker', 'Undertøy og sokker', 'Ull', 'Varm genser', 'Regntøy', 'Gode sko', 'Mat', 'Sengetøy og håndkle', 'Nøkkel til hytta', 'Hodelykt', 'Medisiner'],
  Ferie: ['Pass', 'Billetter', 'Bankkort', 'Lader og powerbank', 'Tannbørste og toalettsaker', 'Undertøy og sokker', 'Klær', 'Badetøy', 'Solkrem', 'Solbriller', 'Hodetelefoner', 'Medisiner', 'Reiseforsikring'],
};
const cleanPackItems = list => (Array.isArray(list) ? list : []).filter(x => x && typeof x.text === 'string' && x.text.trim()).map(x => ({ id: idOf(x), text: x.text.trim().slice(0, 100), done: x.done === true }));
const packName = x => typeof x?.name === 'string' && x.name.trim().slice(0, 40);
const cleanPacking = p => ({
  lists: (Array.isArray(p?.lists) ? p.lists : []).filter(packName).map(x => ({ id: idOf(x), name: packName(x), items: cleanPackItems(x.items) })),
  trips: (Array.isArray(p?.trips) ? p.trips : []).filter(x => packName(x) && isDate(x.date) && x.date >= addDays(todayISO(), -PACK_KEEP))
    .map(x => ({ id: idOf(x), list: typeof x.list === 'string' ? x.list : '', name: packName(x), date: x.date, items: cleanPackItems(x.items) })),
});
const tripOf = id => state.packing.trips.find(x => x.id === id);
const packList = id => state.packing.lists.find(x => x.id === id);
const sameText = (a, b) => a.toLocaleLowerCase('nb') === b.toLocaleLowerCase('nb');
const tripsNow = (today = todayISO()) => state.packing.trips.filter(x => x.date >= addDays(today, -PACK_KEEP)).sort((a, b) => a.date.localeCompare(b.date));

let openTrip = '', openPack = '';
function tripWhen(iso, today = todayISO()) {
  const n = daysTo(iso, today);
  if (n < 0) return `Reiste ${fmt(iso, { day: 'numeric', month: 'long' })}`;
  return n < 2 ? `Avreise ${inDays(n)}` : `Avreise ${fmt(iso, { weekday: 'long', day: 'numeric', month: 'long' })}`;
}
function tripCard(trip) {
  const left = trip.items.filter(x => !x.done).length, list = packList(trip.list), gone = trip.date < todayISO();
  const extra = list ? trip.items.filter(x => !list.items.some(y => sameText(x.text, y.text))) : [];
  const input = h('input', { type: 'text', maxlength: '100', placeholder: 'Noe mer til denne turen', 'aria-label': `Ny ting til ${trip.name}`, autocomplete: 'off', enterkeyhint: 'done' });
  return h('details', { class: 'trip', 'data-trip': trip.id, open: openTrip === trip.id, ontoggle: ev => { if (ev.target.open) openTrip = trip.id; else if (openTrip === trip.id) openTrip = ''; } },
    h('summary', { 'data-focus': `trip-${trip.id}` }, h('span', {}, h('strong', {}, `Pakking: ${trip.name}`), h('small', {}, tripWhen(trip.date))), h('span', { class: 'until' }, left ? `${left} igjen` : 'Alt er pakket')),
    trip.items.length > 0 && h('ul', {}, trip.items.map(x => checkRow({
      text: x.text, checked: x.done, focus: `trip-item-${x.id}`,
      toggle: on => {
        const t = tripOf(trip.id);
        t.items.find(y => y.id === x.id).done = on;
        if (on && t.items.every(y => y.done)) toast('Alt er pakket. God tur!');
      },
      remove: () => change('Fjernet fra denne turen', () => { const t = tripOf(trip.id); t.items = t.items.filter(y => y.id !== x.id); }),
    }))),
    h('form', { class: 'todo-new', onsubmit: ev => {
      ev.preventDefault();
      if (input.value.trim()) { tripOf(trip.id).items.push(...cleanPackItems([{ text: input.value }])); save(); render(); }
      $(`#${tab} [data-trip="${trip.id}"] form input`).focus();
    } }, input, h('button', { type: 'submit' }, 'Legg til')),
    h('div', { class: 'trip-actions' },
      extra.length > 0 && h('button', { type: 'button', onclick: () => change(`Lagt til på listen ${list.name}`, () => { packList(trip.list).items.push(...extra.map(x => ({ id: newId(), text: x.text, done: false }))); }) }, 'Husk det nye til neste tur'),
      gone && left < trip.items.length && h('button', { type: 'button', onclick: () => change('Klar for pakking hjem', () => { for (const x of tripOf(trip.id).items) x.done = false; }) }, 'Pakk på nytt til hjemreisen'),
      h('button', { type: 'button', class: 'danger', onclick: () => change('Turen er fjernet. Listen er beholdt.', () => { state.packing.trips = state.packing.trips.filter(x => x.id !== trip.id); }) }, 'Fjern turen')));
}
/** På I dag vises bare turer som er nær. På Lister vises alle. */
function tripSection(all) {
  const today = todayISO(), trips = tripsNow(today).filter(x => all || (x.date >= today && daysTo(x.date, today) <= PACK_SHOW));
  if (!trips.length && !(all && state.packing.lists.length)) return null;
  return h('section', { class: 'todos trips' }, h('h2', {}, 'Turer'), trips.map(tripCard),
    all && h('button', { type: 'button', 'data-focus': 'trip-new', onclick: () => openSettings('packing') }, 'Pakk til en ny tur'));
}

function packCard(list) {
  const redraw = () => { save(); renderSettings(); };
  const input = h('input', { type: 'text', maxlength: '100', placeholder: 'Ny ting', 'aria-label': `Ny ting på ${list.name}`, autocomplete: 'off', enterkeyhint: 'done' });
  const date = h('input', { type: 'date', 'aria-label': `Avreise, ${list.name}`, min: todayISO(), max: '2199-12-31', value: addDays(todayISO(), 1) });
  return h('details', { class: 'person', 'data-pack': list.id, open: openPack === list.id, ontoggle: ev => { if (ev.target.open) openPack = list.id; else if (openPack === list.id) openPack = ''; } },
    h('summary', { class: 'setting' }, h('span', {}, list.name, h('small', {}, count(list.items.length, 'ting', 'ting'))), h('span', { class: 'until', 'aria-hidden': 'true' }, '›')),
    h('form', { class: 'setting pack-start', onsubmit: ev => {
      ev.preventDefault();
      if (!isDate(date.value) || date.value < todayISO()) return toast('Velg en avreisedag fra i dag og framover.');
      const [trip] = cleanPacking({ trips: [{ list: list.id, name: list.name, date: date.value, items: list.items.map(x => ({ text: x.text })) }] }).trips;
      openTrip = trip.id;
      state.packing.trips.push(trip);
      openList('todos');
      $(`#lists [data-trip="${trip.id}"]`)?.scrollIntoView({ block: 'start' });
      toast(`Pakkingen til ${list.name} er klar.`);
    } }, h('label', {}, 'Avreise', date), h('button', { type: 'submit', class: 'primary' }, 'Start pakking')),
    list.items.map(x => h('div', { class: 'setting step' }, h('span', {}, x.text), h('button', { type: 'button', class: 'danger', 'aria-label': `Fjern ${x.text}`, title: 'Fjern',
      onclick: () => change('Fjernet fra listen', () => { const l = packList(list.id); l.items = l.items.filter(y => y.id !== x.id); }) }, '×'))),
    h('form', { class: 'setting todo-new', 'data-add': '', onsubmit: ev => {
      ev.preventDefault();
      if (input.value.trim()) { packList(list.id).items.push(...cleanPackItems([{ text: input.value }])); redraw(); }
      $(`[data-pack="${list.id}"] [data-add] input`).focus();
    } }, input, h('button', { type: 'submit' }, 'Legg til')),
    h('div', { class: 'setting' }, h('button', { type: 'button', class: 'danger', onclick: () => change('Pakkelisten er fjernet', () => { state.packing.lists = state.packing.lists.filter(x => x.id !== list.id); }) }, `Fjern listen ${list.name}`)));
}
function packingSettings() {
  const { lists } = state.packing;
  const input = h('input', { type: 'text', maxlength: '40', placeholder: 'For eksempel hytte', 'aria-label': 'Ny pakkeliste', autocomplete: 'off', enterkeyhint: 'done' });
  return [
    h('div', { class: 'group', id: 'packing-settings' },
      h('p', { class: 'setting hint' }, 'Åpne en liste, velg avreisedag og start pakkingen. Den ligger under Gjøremål på Lister, og på I dag fra to dager før.'),
      h('form', { class: 'setting todo-new', onsubmit: ev => {
        ev.preventDefault();
        const [list] = cleanPacking({ lists: [{ name: input.value }] }).lists;
        if (!list) return input.focus();
        lists.push(list);
        openPack = list.id;
        save(); renderSettings();
        $(`[data-pack="${list.id}"] [data-add] input`).focus();
      } }, input, h('button', { type: 'submit' }, 'Legg til')),
      !lists.length && h('div', { class: 'setting' }, h('button', { type: 'button', onclick: () => change('Forslagene er lagt inn', () => {
        state.packing.lists = cleanPacking({ lists: Object.entries(SUGGESTED_PACKING).map(([name, items]) => ({ name, items: items.map(text => ({ text })) })) }).lists;
      }) }, 'Bruk forslag til pakkelister'))),
    lists.length > 0 && h('div', { class: 'group' }, lists.map(packCard)),
  ];
}
