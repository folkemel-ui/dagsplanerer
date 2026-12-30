'use strict';
/* Datoer og klokkeslett. Datoer er lokale og skrives som 'ÅÅÅÅ-MM-DD'. */
const pad = n => String(n).padStart(2, '0');
const toISO = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parse = iso => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (iso, n) => { const d = parse(iso); d.setDate(d.getDate() + n); return toISO(d); };
const todayISO = () => toISO(new Date());
const nowTime = () => { const d = new Date(); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const toMin = t => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
const fromMin = m => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
const fmt = (iso, opts) => parse(iso).toLocaleDateString('nb-NO', opts);
const mondayOf = iso => addDays(iso, -((parse(iso).getDay() + 6) % 7));

function weekNumber(iso) {
  const thursday = parse(addDays(mondayOf(iso), 3));
  const jan1 = new Date(thursday.getFullYear(), 0, 1);
  return 1 + Math.floor(Math.round((thursday - jan1) / 864e5) / 7);
}

const holidayCache = {};
function holidays(year) {
  if (holidayCache[year]) return holidayCache[year];
  // Første påskedag, gregoriansk (Meeus/Jones/Butcher)
  const a = year % 19, b = Math.floor(year / 100), c = year % 100;
  const h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const x = h + l - 7 * m + 114;
  const easter = `${year}-${pad(Math.floor(x / 31))}-${pad((x % 31) + 1)}`;
  const map = {
    [`${year}-01-01`]: 'Første nyttårsdag',
    [`${year}-05-01`]: 'Arbeidernes dag',
    [`${year}-05-17`]: 'Grunnlovsdagen',
    [`${year}-12-25`]: 'Første juledag',
    [`${year}-12-26`]: 'Andre juledag',
  };
  const movable = { '-3': 'Skjærtorsdag', '-2': 'Langfredag', 0: 'Første påskedag', 1: 'Andre påskedag', 39: 'Kristi himmelfartsdag', 49: 'Første pinsedag', 50: 'Andre pinsedag' };
  for (const [offset, name] of Object.entries(movable)) {
    const day = addDays(easter, Number(offset));
    map[day] = map[day] ? `${map[day]} / ${name}` : name;
  }
  return (holidayCache[year] = map);
}
const holiday = iso => holidays(Number(iso.slice(0, 4)))[iso];
const isRed = iso => parse(iso).getDay() === 0 || !!holiday(iso);
const isDate = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && toISO(parse(v)) === v;
const isTime = v => typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);

/* Tidspunkter i millisekunder */
const MIN = 60000;
const at = (iso, time) => { const d = parse(iso); d.setHours(0, toMin(time), 0, 0); return d.getTime(); };
const clock = ms => { const d = new Date(ms); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
