'use strict';
/* Skjemaene for å legge til, endre og hente avtaler. */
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
