'use strict';
/* Sikkerhetskopi: en fil med alt som ligger i appen, og en påminnelse når det er lenge siden sist. */
const BACKUP_DAYS = 30, BACKUP_WAIT = 7;
const cleanBackup = b => ({ last: isDate(b?.last) ? b.last : '', later: isDate(b?.later) ? b.later : '' });
/** Så mye må ligge i appen før det er noe å ta vare på. */
const worthSaving = () => state.events.length + state.todos.length + state.food.dishes.length + state.birthdays.length + state.settings.habits.length >= 5;
function backupStatus(today = todayISO()) {
  const { last } = state.backup;
  if (!last) return 'Ingen sikkerhetskopi ennå.';
  const n = Math.max(0, daysTo(today, last));
  return `Sist kopiert ${n === 0 ? 'i dag' : n === 1 ? 'i går' : `for ${n} dager siden`}.`;
}
function backupNote(today = todayISO()) {
  const { last, later } = state.backup;
  if (later > today || (last && daysTo(today, last) < BACKUP_DAYS) || !worthSaving()) return null;
  return h('div', { class: 'shop-note learn' },
    h('p', {}, h('strong', {}, last ? `Det er ${daysTo(today, last)} dager siden sist sikkerhetskopi. ` : 'Du har ingen sikkerhetskopi ennå. '), 'Alt ligger bare på denne enheten. Lagre en kopi i Filer eller iCloud, så kan du hente det inn igjen.'),
    h('button', { type: 'button', 'data-focus': 'backup-save', onclick: exportFile }, 'Lagre kopi'),
    h('button', { type: 'button', 'data-focus': 'backup-later', onclick: () => change(`Du får ny beskjed om ${BACKUP_WAIT} dager`, () => { state.backup.later = addDays(today, BACKUP_WAIT); }) }, 'Senere'));
}
/** Datoen legges også i filen, så påminnelsen regner riktig når kopien hentes inn igjen. */
async function exportFile() {
  const backup = { last: todayISO(), later: '' };
  const file = new File([JSON.stringify({ ...state, backup }, null, 2)], `dagsplanerer-${todayISO()}.json`, { type: 'application/json' });
  // På mobil er delemenyen tryggest (iPhone laster ikke alltid ned filer fra hjemskjerm-apper)
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); } catch (err) {
      if (err.name !== 'AbortError') toast('Kunne ikke dele sikkerhetskopien.');
      return; // avbrutt regnes ikke som lagret
    }
  } else {
    const url = URL.createObjectURL(file);
    h('a', { href: url, download: file.name }).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  state.backup = backup;
  if (save()) toast('Sikkerhetskopien er laget.');
  render();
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
