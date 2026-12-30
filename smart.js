'use strict';
/* Det appen sier fra om selv: avtaler som krasjer med vakt eller reise, og et tilbakeblikk på søndag. */

/* ---------- Kollisjoner ---------- */
const spanOf = (e, day) => { const from = at(day, e.start); return { from, to: e.end ? shiftEnd(e, day) : from }; };
/**
 * Hva en avtale krasjer med en dag, som korte setninger uten punktum.
 * «card» gir bare det som skal stå på avtalens eget kort, så samme krasj ikke nevnes på begge.
 */
function clashesOn(x, iso, { quiet = true, card = false } = {}) {
  if (x.allDay) return [];
  const a = spanOf(x, iso), mine = isShift(x), found = [];
  for (const day of [addDays(iso, -1), iso, addDays(iso, 1)]) for (const o of eventsOn(day)) {
    if (o.allDay || o.id === x.id) continue;
    const b = spanOf(o, day), shift = isShift(o);
    if (card && mine && !shift) continue;
    if (card && mine === shift && (b.from > a.from || (b.from === a.from && o.id > x.id))) continue;
    if (a.from === b.from || (a.from < b.to && b.from < a.to)) { found.push(`Krasjer med ${o.title} ${eventTime(o)}`); continue; }
    if (mine === shift || !hasTravel()) continue;
    // Den ene er en vakt: rekker du den andre før du må gå, eller etter at du er hjemme?
    const work = mine ? { e: x, day: iso, ...a } : { e: o, day, ...b }, other = mine ? b : a;
    if (other.from < work.from) {
      const leave = leaveFor(work.e, work.day, quiet);
      if (other.to > leave.time) found.push(`Du må gå til jobb ${approxClock(leave)}${mine ? `, men har ${o.title} ${eventTime(o)}` : ''}`);
    } else if (work.e.end) {
      const home = homeAfter(work.to, quiet);
      if (other.from < home.time) found.push(`Du er ikke hjemme før ${approxClock(home)}${mine ? `, men har ${o.title} ${eventTime(o)}` : ''}`);
    }
  }
  return found;
}
/** Merknaden på et avtalekort. Dager som er over, får ingen. */
const clashNote = (e, iso) => (iso < todayISO() ? '' : clashesOn(e, iso, { card: true }).map(text => `${text}.`).join(' '));

/** Teksten i skjemaet. For en serie sjekkes de neste åtte ukene, og den første dagen nevnes. */
function clashText(event, today = todayISO()) {
  if (event.repeat === 'none') {
    if (event.date < today) return '';
    return clashesOn(event, event.date, { quiet: event.date > addDays(today, 7) }).map(text => `${text}.`).join(' ');
  }
  const from = event.date > today ? event.date : today, days = [];
  for (let n = 0; n < 56; n++) {
    const iso = addDays(from, n), found = occursOn(event, iso) ? clashesOn(event, iso) : [];
    if (found.length) days.push({ iso, text: found[0] });
  }
  if (!days.length) return '';
  const more = days.length - 1;
  return `${capital(fmt(days[0].iso, { weekday: 'long', day: 'numeric', month: 'long' }))}: ${days[0].text}.${more ? ` Det krasjer også ${more} ${more === 1 ? 'dag' : 'dager'} til de neste ukene.` : ''}`;
}
const capital = text => text[0].toUpperCase() + text.slice(1);

/* ---------- Ukeoppsummering på søndag ---------- */
const listed = words => (words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} og ${words.at(-1)}`);
function weekReview(today = todayISO(), now = nowTime()) {
  if (parse(today).getDay() !== 0 || now < '12:00') return null;
  const { habits, routine } = state.settings, week = weekOf(today), next = weekOf(addDays(today, 1));
  const long = iso => fmt(iso, { weekday: 'long' }), hasShift = iso => eventsOn(iso).some(isShift);
  const row = (label, content) => content && content.length > 0 && h('div', {}, h('dt', {}, label), h('dd', {}, content));

  const nights = routine.on ? week.map(iso => eveningPlan(iso, true)).filter(e => e.bed) : [];
  const sleep = nights.length && Math.round(nights.reduce((sum, e) => sum + Math.max(0, e.sleep), 0) / nights.length / 5) * 5;
  const done = state.todos.filter(t => week.includes(t.done)).length;

  const free = next.filter(iso => !hasShift(iso)), busy = free.length < 7;
  const mornings = routine.on ? next.map(iso => ({ iso, ...morningPlan(iso, true) })).filter(m => m.reason) : [];
  const early = mornings.reduce((a, b) => (!a || b.wake - at(b.iso, '00:00') < a.wake - at(a.iso, '00:00') ? b : a), null);
  const notes = next.flatMap(iso => [
    holiday(iso) && `${capital(long(iso))}: ${holiday(iso)}.`,
    ...eventsOn(iso).map(e => { const text = clashNote(e, iso); return text && `${capital(long(iso))}, ${e.title}: ${text}`; }),
  ]).filter(Boolean);
  const waiting = state.todos.filter(t => !t.done && next.includes(t.date)).length;

  return h('section', { class: 'travel', 'aria-label': 'Ukeoppsummering' },
    h('div', { class: 'tomorrow' }, h('strong', {}, 'Denne uka'), h('dl', {},
      row('Jobb', weekSummary(week)),
      row('Søvn', sleep > 0 && `Rundt ${remaining(sleep)} per natt etter planen`),
      row('Vaner', habits.map(x => h('div', {}, `${x.text}: ${habitCount(x.id, week)} av ${x.goal}${habitCount(x.id, week) >= x.goal ? ', målet er nådd' : ''}`))),
      row('Gjøremål', done > 0 && `${done} gjort`))),
    h('div', { class: 'tomorrow' }, h('strong', {}, 'Neste uke'), h('dl', {},
      row('Jobb', weekSummary(next)),
      row('Fri', busy && capital(listed(free.map(long)) || 'ingen dager')),
      row('Tidligst opp', early && `${capital(long(early.iso))} ${approxClock({ time: early.wake, approx: early.reason === 'shift' && early.leave?.approx })}`),
      row('Gjøremål', waiting > 0 && `${waiting} planlagt`),
      row('Merk deg', notes.map(text => h('div', {}, text)))),
      h('button', { type: 'button', class: 'review-open', 'data-focus': 'review-open', onclick: () => { state.settings.calendarView = 'week'; save(); select(next[0]); showTab('calendar'); } }, 'Se neste uke')));
}
