'use strict';
/* Lærer av deg: ekte tider i morgenrutinen, din egen gangtid og gjøremål som stadig utsettes.
   Alt blir på enheten, og ingenting endres før du har sagt ja. */
const STEP_DAYS = 5, WALK_TRIPS = 3, STUCK_AFTER = 3, WALK_MAX = 60;
const isRecord = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const wholeMinutes = v => Number.isInteger(v) && v >= 1 && v <= 240;
function cleanLearn(raw) {
  const { last, steps, walks, walk } = isRecord(raw) ? raw : {};
  const trips = key => (Array.isArray(walks?.[key]) ? walks[key] : []).filter(wholeMinutes).slice(-10);
  return {
    last: isDate(last?.date) && typeof last.id === 'string' && Number.isFinite(last.time) ? { date: last.date, id: last.id, time: last.time } : null, // siste avkryssing i morgenrutinen
    steps: Object.fromEntries(Object.entries(isRecord(steps) ? steps : {}).filter(([, list]) => Array.isArray(list))
      .map(([id, list]) => [id, list.filter(x => isDate(x?.date) && wholeMinutes(x.min)).map(x => ({ date: x.date, min: x.min })).slice(-10)])),
    walks: { walkHome: trips('walkHome'), walkWork: trips('walkWork') },
    walk: walk && typeof walk.trip === 'string' && [1, 2, 3].includes(walk.leg) && Number.isFinite(walk.start) ? { trip: walk.trip, dir: walk.dir === 'home' ? 'home' : 'work', leg: walk.leg, start: walk.start } : null,
  };
}
const median = list => { const s = [...list].sort((a, b) => a - b), i = s.length >> 1; return s.length % 2 ? s[i] : (s[i - 1] + s[i]) / 2; };

/* ---------- Ekte tider i morgenrutinen ---------- */
/** Et steg varer fra forrige steg ble krysset av. Det første steget kan ikke måles, og flere kryss på rad teller ikke. */
function learnStep(steps, id, on, today = todayISO(), now = Date.now()) {
  const learn = state.learn, i = steps.findIndex(s => s.id === id), before = steps[i - 1], last = learn.last?.date === today ? learn.last : null;
  const forget = key => { if (learn.steps[key]) learn.steps[key] = learn.steps[key].filter(x => x.date !== today); };
  forget(id);
  learn.last = on ? { date: today, id, time: now } : null;
  if (!on || !steps[i]?.minutes || !last || last.id !== before?.id) return;
  const min = Math.round((now - last.time) / MIN);
  if (min < 1) return forget(last.id); // krysset av samlet, så tiden til forrige steg stemmer heller ikke
  if (min <= Math.max(30, steps[i].minutes * 3)) learn.steps[id] = [...(learn.steps[id] ?? []), { date: today, min }].slice(-10);
}
const morningLists = () => { const r = state.settings.routine; return r.split ? [r.early, r.late, r.free] : [r.steps]; };
function stepAdvice() {
  if (!state.settings.routine.on) return null;
  for (const s of morningLists().flat()) {
    const seen = state.learn.steps[s.id] ?? [];
    if (!s.minutes || seen.length < STEP_DAYS) continue;
    const real = median(seen.map(x => x.min)), min = real >= 10 ? Math.round(real / 5) * 5 : Math.round(real);
    if (Math.abs(min - s.minutes) < 3) continue;
    return { key: `step-${s.id}`, text: `${s.text} tar vanligvis rundt ${min} min. I rutinen står det ${s.minutes} min.`, min, old: s.minutes,
      use: () => { morningLists().flat().find(x => x.id === s.id).minutes = min; delete state.learn.steps[s.id]; },
      keep: () => { delete state.learn.steps[s.id]; } };
  }
  return null;
}

/* ---------- Din egen gangtid ---------- */
/** Hvilken strekning som kan måles nå. leg 1 er til holdeplassen, leg 2 fra den, og 3 betyr at begge er gjort. */
function currentWalk(now = Date.now()) {
  const saved = state.learn.walk;
  if (saved?.start && now - saved.start < WALK_MAX * MIN) return saved;
  const j = currentJourney(now);
  if (!j) return null;
  const trip = `${j.dir}|${j.shift}`, plan = travelCache[journeyKey(j)]?.plan;
  const leave = j.dir === 'home' ? j.shift : plan ? plan.dep - j.before * MIN : j.shift - (j.before + j.after + j.early) * MIN;
  if (now < leave - (j.dir === 'home' ? 15 : 30) * MIN) return null;
  const mine = saved?.trip === trip ? saved : null;
  const leg = Math.max(mine?.leg ?? 1, plan && now > plan.dep + 2 * MIN ? 2 : 1); // har avgangen gått, er det turen fra holdeplassen som gjenstår
  return leg > 2 ? null : { trip, dir: j.dir, leg, start: 0 };
}
const walkKey = w => ((w.dir === 'work') === (w.leg === 1) ? 'walkHome' : 'walkWork');
function walkPart(now = Date.now()) {
  const w = currentWalk(now);
  if (!w) return null;
  const set = walk => { state.learn.walk = walk; save(); render(); };
  if (!w.start) return h('div', { class: 'walk' },
    h('button', { type: 'button', 'data-focus': 'walk', onclick: () => set({ ...w, start: Date.now() }) }, w.leg === 1 ? 'Jeg går nå' : 'Går fra holdeplassen nå'),
    h('small', {}, 'Trykk når du går og når du er framme, så lærer appen gangtiden din.'));
  return h('div', { class: 'walk' },
    h('button', { type: 'button', class: 'primary', 'data-focus': 'walk', onclick: () => {
      const min = Math.ceil((Date.now() - w.start) / MIN), key = walkKey(w);
      if (min <= WALK_MAX) state.learn.walks[key] = [...state.learn.walks[key], Math.max(1, min)].slice(-10);
      set({ ...w, leg: w.leg + 1, start: 0 });
      toast(min <= WALK_MAX ? `Du gikk i ${min} min` : 'Turen ble for lang til å telle med');
    } }, w.leg === 1 ? 'Framme på holdeplassen' : w.dir === 'work' ? 'Framme på jobb' : 'Framme hjemme'),
    h('button', { type: 'button', 'data-focus': 'walk-stop', onclick: () => set({ ...w, start: 0 }) }, 'Avbryt'),
    h('small', {}, `Du gikk ${clock(w.start)}.`));
}
function walkAdvice() {
  if (!hasTravel()) return null;
  const travel = state.settings.travel;
  for (const [key, place] of [['walkHome', 'hjemme'], ['walkWork', 'ved jobben']]) {
    const seen = state.learn.walks[key], old = travel[key];
    if (seen.length < WALK_TRIPS) continue;
    const min = Math.ceil(median(seen));
    if (min === old || min === old - 1) continue; // ett minutt for mye gjør ingenting, ett for lite kan koste avgangen
    return { key, text: `Du bruker vanligvis ${min} min på å gå mellom holdeplassen og ${place === 'hjemme' ? 'hjemmet' : 'jobben'}. Appen regner med ${old} min.`, min, old,
      use: () => { state.settings.travel[key] = min; state.learn.walks[key] = []; }, keep: () => { state.learn.walks[key] = []; } };
  }
  return null;
}
/** Ett forslag om gangen på I dag. Sier du nei, må appen se det på nytt før den spør igjen. */
function learnNote() {
  const a = walkAdvice() ?? stepAdvice();
  return a && h('div', { class: 'shop-note learn' }, h('p', {}, a.text),
    h('button', { type: 'button', 'data-focus': `use-${a.key}`, onclick: () => change(`Endret til ${a.min} min`, a.use) }, `Bruk ${a.min} min`),
    h('button', { type: 'button', 'data-focus': `keep-${a.key}`, onclick: () => change(`Beholder ${a.old} min`, a.keep) }, `Behold ${a.old} min`));
}

/* ---------- Hva du faktisk får gjort ---------- */
const daysLate = (t, today = todayISO()) => (t.done || t.date >= today ? 0 : Math.round((parse(today) - parse(t.date)) / 864e5));
const postponed = (t, today) => t.moved + daysLate(t, today);
const isStuck = (t, today = todayISO()) => !t.done && t.date <= today && postponed(t, today) - t.asked >= STUCK_AFTER;
/** Verdiene et gjøremål får når det legges til en ny dag. Bare utsettelser telles, ikke flytting til en tidligere dag. */
function movedTo(t, date, today = todayISO()) {
  const moved = postponed(t, today) + (date > (t.date > today ? t.date : today) ? 1 : 0);
  return { date, moved, asked: isStuck(t, today) ? moved : t.asked };
}
let splitting = '', splitDraft = ['', ''];
function stuckNote(t) {
  if (!isStuck(t)) return null;
  const mine = () => state.todos.find(x => x.id === t.id), focus = name => document.querySelector(`#${tab} [data-focus="${name}"]`)?.focus();
  if (splitting === t.id) return h('form', { class: 'move stuck', onsubmit: ev => {
    ev.preventDefault();
    const parts = splitDraft.map(text => cleanTodo({ text, date: todayISO() })).filter(Boolean);
    if (!parts.length) return focus('split-0');
    splitting = '';
    change('Gjøremålet er delt opp', () => { state.todos.splice(state.todos.indexOf(mine()), 1, ...parts); });
  } },
    h('p', {}, 'Hva er de to første små stegene? De erstatter gjøremålet.'),
    splitDraft.map((text, i) => h('input', { type: 'text', maxlength: '200', autocomplete: 'off', 'aria-label': `Steg ${i + 1}`, placeholder: `Steg ${i + 1}`, value: text, 'data-focus': `split-${i}`, oninput: ev => { splitDraft[i] = ev.target.value; } })),
    h('button', { type: 'submit' }, 'Del opp'),
    h('button', { type: 'button', 'data-focus': 'split-stop', onclick: () => { splitting = ''; render(); } }, 'Avbryt'));
  const late = daysLate(t);
  return h('div', { class: 'move stuck' },
    h('p', {}, `${t.moved ? `Utsatt ${postponed(t)} ganger.` : `Har ligget i ${late} dager.`} Vil du flytte, dele opp eller slette det?`),
    h('button', { type: 'button', 'data-focus': `stuck-move-${t.id}`, onclick: () => { movingTodo = t.id; movingDate = ''; render(); focus(`move-${t.id}`); } }, 'Flytt'),
    h('button', { type: 'button', 'data-focus': `stuck-split-${t.id}`, onclick: () => { splitting = t.id; splitDraft = ['', '']; render(); focus('split-0'); } }, 'Del opp'),
    h('button', { type: 'button', class: 'danger', 'data-focus': `stuck-delete-${t.id}`, onclick: () => change('Gjøremålet er slettet', () => { state.todos = state.todos.filter(x => x.id !== t.id); }) }, 'Slett'),
    h('button', { type: 'button', 'data-focus': `stuck-keep-${t.id}`, onclick: () => change('Gjøremålet blir stående', () => { const x = mine(); x.asked = postponed(x); }) }, 'Behold'));
}
