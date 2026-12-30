'use strict';
/* Timer og lønn. */
const RULE_DAYS = { all: 'Alle dager', weekdays: 'Mandag–fredag', saturday: 'Lørdag', red: 'Søn- og helligdag' };
const amount = v => (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v < 1e6 ? v : 0);
function cleanPay(p) {
  return {
    rate: amount(p?.rate), // kroner per time
    pause: [0, 15, 20, 30, 45, 60].includes(p?.pause) ? p.pause : 0, // ubetalte minutter per vakt
    pauseOver: amount(p?.pauseOver ?? 5.5), // gjelder vakter lengre enn så mange timer
    rules: (Array.isArray(p?.rules) ? p.rules : []).filter(r => r && Object.hasOwn(RULE_DAYS, r.days) && isTime(r.from) && isTime(r.to))
      .map(r => ({ days: r.days, from: r.from, to: r.to, amount: amount(r.amount), unit: r.unit === 'percent' ? 'percent' : 'kr' })),
  };
}
const DAY = 1440;
function ruleApplies(rule, iso) {
  if (rule.days === 'all') return true;
  if (isRed(iso)) return rule.days === 'red'; // helligdager følger søndagssatsen, ikke hverdag/lørdag
  return rule.days === (parse(iso).getDay() === 6 ? 'saturday' : 'weekdays');
}
/** Minutter og kroner for én vakt, eller null når den mangler sluttid. */
function shiftPay(e, iso, pay = state.settings.pay) {
  if (e.allDay || !e.end) return null;
  const start = toMin(e.start), end = e.endsNext ? DAY + toMin(e.endsNext) : e.end === '23:59' ? DAY : toMin(e.end);
  const pause = end - start > pay.pauseOver * 60 ? Math.min(pay.pause, end - start) : 0;
  let extra = 0;
  for (const r of pay.rules) for (const k of [-1, 0, 1]) { // tillegg kan starte dagen før eller etter
    if (!ruleApplies(r, addDays(iso, k))) continue;
    const from = k * DAY + toMin(r.from), to = k * DAY + toMin(r.to) + (r.to <= r.from ? DAY : 0);
    const overlap = Math.max(0, Math.min(end, to) - Math.max(start, from));
    extra += overlap / 60 * (r.unit === 'percent' ? pay.rate * r.amount / 100 : r.amount);
  }
  const minutes = end - start - pause;
  return { minutes, base: minutes / 60 * pay.rate, extra };
}
function monthPay(prefix) {
  const shifts = state.events.filter(isShift), weeks = new Map();
  const total = { count: 0, minutes: 0, base: 0, extra: 0, incomplete: 0, weeks };
  for (let iso = `${prefix}-01`; iso.startsWith(prefix); iso = addDays(iso, 1)) for (const e of shifts) {
    if (!occursOn(e, iso)) continue;
    const p = shiftPay(e, iso);
    if (!p) { total.incomplete++; continue; }
    const nr = weekNumber(iso), week = weeks.get(nr) ?? { minutes: 0, sum: 0 };
    week.minutes += p.minutes; week.sum += p.base + p.extra;
    weeks.set(nr, week);
    total.count++; total.minutes += p.minutes; total.base += p.base; total.extra += p.extra;
  }
  return total;
}
const kr = n => `${Math.round(n).toLocaleString('nb-NO')} kr`;
function payPanel() {
  const t = monthPay(month), paid = state.settings.pay.rate > 0;
  const scan = text => h('button', { type: 'button', 'data-focus': 'scan', onclick: () => $('#shift-image').click() }, text);
  if (!t.count && !t.incomplete) return h('section', { class: 'pay' },
    h('p', { class: 'muted' }, `Ingen vakter i ${fmt(`${month}-01`, { month: 'long' })}. Du kan hente dem fra et skjermbilde.`), scan('Hent vakter'));
  const row = (name, minutes, sum, cls) => h('tr', { class: cls }, h('th', { scope: 'row' }, name),
    h('td', {}, minutes == null ? '' : remaining(minutes) || '0 min'), paid && h('td', {}, kr(sum)));
  return h('section', { class: 'pay' },
    h('h2', {}, paid ? 'Timer og lønn' : 'Timer'),
    h('p', { class: 'muted' }, `${t.count} ${t.count === 1 ? 'vakt' : 'vakter'} i ${fmt(`${month}-01`, { month: 'long' })}${paid ? ', anslått før skatt' : ''}`),
    h('table', {}, h('tbody', {},
      [...t.weeks].map(([nr, w]) => row(`Uke ${nr}`, w.minutes, w.sum)),
      row('Totalt', t.minutes, t.base + t.extra, 'total'),
      paid && t.extra > 0 && row('Herav tillegg', null, t.extra, 'part'))),
    t.incomplete > 0 && h('p', { class: 'muted' }, `${t.incomplete} ${t.incomplete === 1 ? 'vakt' : 'vakter'} uten sluttid er ikke regnet med.`),
    h('div', { class: 'actions' }, !paid && h('button', { type: 'button', onclick: () => openSettings('pay') }, 'Legg inn timesats'), scan('Hent vakter på nytt')));
}
function paySettings() {
  const pay = state.settings.pay;
  /** Tallfelt som godtar både komma og punktum. */
  const number = (obj, key, label) => h('input', {
    type: 'text', inputmode: 'decimal', autocomplete: 'off', 'aria-label': label, placeholder: '0',
    value: obj[key] ? String(obj[key]).replace('.', ',') : '',
    onchange: ev => {
      const text = ev.target.value.replace(/\s/g, '').replace(',', '.');
      const valid = /^\d*\.?\d*$/.test(text) && amount(Number(text)) === Number(text);
      if (valid) { obj[key] = Number(text); save(); } else toast('Skriv inn et tall, for eksempel 199,50.');
      ev.target.value = obj[key] ? String(obj[key]).replace('.', ',') : '';
    },
  });
  const pick = (obj, key, options, label, convert = String, after) => h('select', {
    'aria-label': label, onchange: ev => { obj[key] = convert(ev.target.value); save(); after?.(); },
  }, options.map(([v, text]) => h('option', { value: v, selected: v === obj[key] }, text)));
  const time = (obj, key, label) => h('input', { type: 'time', value: obj[key], 'aria-label': label,
    onchange: ev => { if (isTime(ev.target.value)) { obj[key] = ev.target.value; save(); } else ev.target.value = obj[key]; } });

  return h('div', { class: 'group', id: 'pay-settings' },
    h('label', { class: 'setting' }, h('span', {}, 'Timesats', h('small', {}, 'Kroner per time, før skatt')), number(pay, 'rate', 'Timesats i kroner')),
    h('label', { class: 'setting' }, h('span', {}, 'Ubetalt pause per vakt'),
      pick(pay, 'pause', [[0, 'Ingen'], [15, '15 min'], [20, '20 min'], [30, '30 min'], [45, '45 min'], [60, '1 time']], 'Ubetalt pause', Number, renderSettings)),
    pay.pause > 0 && h('label', { class: 'setting' }, h('span', {}, 'Trekk pause på vakter over', h('small', {}, 'Antall timer')), number(pay, 'pauseOver', 'Timer før pause trekkes')),
    h('div', { class: 'setting rules' },
      h('span', {}, 'Tillegg', h('small', {}, 'Kommer i tillegg til timesatsen. Tillegg som overlapper, legges sammen. 00:00 til 00:00 betyr hele døgnet.')),
      pay.rules.map((r, i) => h('div', { class: 'rule', role: 'group', 'aria-label': `Tillegg ${i + 1}` },
        pick(r, 'days', Object.entries(RULE_DAYS), 'Dager'),
        h('div', { class: 'pair' }, time(r, 'from', 'Fra'), h('span', {}, 'til'), time(r, 'to', 'Til')),
        h('div', { class: 'pair' }, number(r, 'amount', 'Tillegg per time'),
          pick(r, 'unit', [['kr', 'kr per time'], ['percent', '% av timesats']], 'Enhet')),
        h('button', { type: 'button', class: 'danger', onclick: () => change('Tillegget er fjernet', () => { state.settings.pay.rules.splice(i, 1); }) }, 'Fjern'))),
      h('button', { type: 'button', onclick: () => {
        pay.rules.push({ days: 'weekdays', from: '18:00', to: '00:00', amount: 0, unit: 'kr' });
        save(); renderSettings();
      } }, 'Nytt tillegg')));
}
