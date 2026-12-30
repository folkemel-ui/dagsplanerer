'use strict';
/* Alt som lagres. Lastes etter delene, siden hver av dem renser sitt eget innhold. */
const KEY = 'dagsplanerer.v1';
const COLORS = { blue: 'Blå', green: 'Grønn', yellow: 'Gul', orange: 'Oransje', plum: 'Plomme', grey: 'Grå' };
const ACCENTS = { blue: 'Dyp blå', petrol: 'Petrol', forest: 'Skoggrønn', plum: 'Plomme', neutral: 'Nøytral' };
const REPEATS = ['none', 'daily', 'weekdays', 'weekly', 'monthly', 'yearly'];
const DEFAULTS = { theme: 'system', weekNumbers: true, duration: 60, shiftTitle: 'Jobb', shiftColor: 'green', calendarView: 'month', listView: 'todos', accent: 'blue', name: '' };

function cleanEvent(e) {
  if (!e || typeof e.title !== 'string' || !e.title.trim() || !isDate(e.date)) return null;
  const allDay = !!e.allDay || !isTime(e.start);
  return {
    id: typeof e.id === 'string' && e.id ? e.id : newId(),
    title: e.title.trim(), date: e.date, allDay,
    start: allDay ? '' : e.start,
    end: !allDay && isTime(e.end) && e.end > e.start ? e.end : '',
    repeat: REPEATS.includes(e.repeat) ? e.repeat : 'none',
    until: isDate(e.until) ? e.until : '',
    skip: Array.isArray(e.skip) ? e.skip.filter(isDate) : [],
    color: Object.hasOwn(COLORS, e.color) ? e.color : 'blue',
    note: typeof e.note === 'string' ? e.note : '',
    imported: e.imported === true, // hentet fra skjermbilde
    endsNext: !allDay && e.end === '23:59' && isTime(e.endsNext) ? e.endsNext : '', // egentlig sluttid når vakten går over midnatt
  };
}
const cleanTicks = t => (isDate(t?.date) && Array.isArray(t.ids) ? { date: t.date, ids: t.ids.filter(id => typeof id === 'string') } : { date: '', ids: [] });
function cleanState(raw) {
  const s = raw?.settings ?? {};
  return {
    events: (Array.isArray(raw?.events) ? raw.events : []).map(cleanEvent).filter(Boolean),
    todos: (Array.isArray(raw?.todos) ? raw.todos : []).map(cleanTodo).filter(Boolean),
    // Hva som er krysset av på huskelisten og morgenrutinen, bare for én dag om gangen
    packed: cleanTicks(raw?.packed),
    routineDone: cleanTicks(raw?.routineDone),
    learn: cleanLearn(raw?.learn),
    chores: cleanChores(raw?.chores),
    birthdays: cleanBirthdays(raw?.birthdays),
    packing: cleanPacking(raw?.packing),
    routes: cleanRoutes(raw?.routes),
    backup: cleanBackup(raw?.backup),
    calendar: cleanCalendar(raw?.calendar),
    food: cleanFood(raw?.food),
    habitLog: cleanHabitLog(raw?.habitLog),
    settings: {
      theme: ['system', 'light', 'dark'].includes(s.theme) ? s.theme : DEFAULTS.theme,
      weekNumbers: typeof s.weekNumbers === 'boolean' ? s.weekNumbers : DEFAULTS.weekNumbers,
      calendarView: ['month', 'week'].includes(s.calendarView) ? s.calendarView : DEFAULTS.calendarView,
      listView: Object.hasOwn(LIST_VIEWS, s.listView) ? s.listView : DEFAULTS.listView,
      name: typeof s.name === 'string' ? s.name.trim().slice(0, 30) : '',
      accent: Object.hasOwn(ACCENTS, s.accent) ? s.accent : DEFAULTS.accent,
      pay: cleanPay(s.pay),
      travel: cleanTravel(s.travel),
      routine: cleanRoutine(s.routine),
      habits: cleanHabits(s.habits),
      checklist: (Array.isArray(s.checklist) ? s.checklist : []).filter(c => c && typeof c.text === 'string' && c.text.trim())
        .map(c => ({ id: typeof c.id === 'string' && c.id ? c.id : newId(), text: c.text.trim() })),
      shiftTitle: typeof s.shiftTitle === 'string' && s.shiftTitle.trim() ? s.shiftTitle : DEFAULTS.shiftTitle,
      shiftColor: Object.hasOwn(COLORS, s.shiftColor) ? s.shiftColor : DEFAULTS.shiftColor,
      duration: [15, 30, 45, 60, 90, 120].includes(s.duration) ? s.duration : DEFAULTS.duration,
    },
  };
}
function load() {
  try { return cleanState(JSON.parse(localStorage.getItem(KEY))); }
  catch { return cleanState(null); }
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); return true; }
  catch { toast('Kunne ikke lagre. Nettleseren blokkerer lagring eller er full.'); return false; }
}

let state = load();
let tab = 'today';
let selected = todayISO();
let month = selected.slice(0, 7);

/* ---------- Avtaler ---------- */
function occursOn(e, iso) {
  if (iso < e.date || e.skip.includes(iso)) return false;
  if (e.repeat === 'none') return iso === e.date;
  if (e.until && iso > e.until) return false;
  const d = parse(iso), s = parse(e.date);
  // 29.–31. flyttes til månedens siste dag når måneden er kortere
  const sameDay = () => d.getDate() === Math.min(s.getDate(), new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate());
  switch (e.repeat) {
    case 'daily': return true;
    case 'weekdays': return d.getDay() >= 1 && d.getDay() <= 5;
    case 'weekly': return d.getDay() === s.getDay();
    case 'monthly': return sameDay();
    case 'yearly': return d.getMonth() === s.getMonth() && sameDay();
  }
}
const eventsOn = iso => state.events.filter(e => occursOn(e, iso)).concat(birthdayEvents(iso))
  .sort((a, b) => b.allDay - a.allDay || a.start.localeCompare(b.start) || a.title.localeCompare(b.title, 'nb'));
/** Vakter er hentet fra skjermbilde, eller har samme tittel som dem. */
const isShift = e => e.imported || e.title.toLowerCase() === state.settings.shiftTitle.trim().toLowerCase();
