'use strict';
/* Retter, ukemeny og handleliste, og faste vaner. */
const cleanTexts = list => (Array.isArray(list) ? list : []).filter(t => typeof t === 'string' && t.trim()).map(t => t.trim());
const idOf = x => (typeof x.id === 'string' && x.id ? x.id : newId());
/** { dato: verdi }, uten ugyldige datoer og eventuelt uten det som er eldre enn «days» dager. */
const cleanByDate = (map, clean, days) => Object.fromEntries(Object.entries(map && typeof map === 'object' ? map : {})
  .filter(([iso, v]) => isDate(iso) && (!days || iso >= addDays(todayISO(), -days)) && clean(v)).map(([iso, v]) => [iso, clean(v)]));
const DISH_MINUTES = [15, 20, 30, 45, 60, 90, 120];
const AISLES = { green: 'Frukt og grønt', bread: 'Brød', meat: 'Kjøtt og fisk', dairy: 'Meieri og egg', dry: 'Tørrvarer', frozen: 'Frys', drinks: 'Drikke og snacks', home: 'Hus og hygiene', other: 'Annet' };
const cleanFood = f => ({
  dishes: (Array.isArray(f?.dishes) ? f.dishes : []).filter(d => d && typeof d.name === 'string' && d.name.trim())
    .map(d => ({ id: idOf(d), name: d.name.trim(), items: cleanTexts(d.items), twice: d.twice === true, // twice: lages til to dager
      minutes: DISH_MINUTES.includes(d.minutes) ? d.minutes : d.minutes === 0 ? 0 : SUGGESTED_DISHES.find(x => x.name === d.name.trim())?.minutes ?? 0,
      meal: Object.hasOwn(DISH_MEALS, d.meal) ? d.meal : 'dinner', portions: isMinutes(d.portions, 20) ? d.portions : 0, link: cleanLink(d.link),
      recipe: typeof d.recipe === 'string' ? d.recipe.trim().slice(0, 5000) : '', thaw: typeof d.thaw === 'string' ? d.thaw.trim().slice(0, 80) : '' })), // thaw: det som må opp av fryseren kvelden før
  picks: Object.fromEntries(['breakfast', 'lunch'].map(k => [k, typeof f?.picks?.[k] === 'string' ? f.picks[k] : ''])), // fast valg for uka
  weekBought: Object.fromEntries(['breakfast', 'lunch'].map(k => [k, Object.fromEntries(Object.entries(f?.weekBought?.[k] && typeof f.weekBought[k] === 'object' ? f.weekBought[k] : {}).filter(([, v]) => isDate(v)))])), // vare → dagen den ble kjøpt
  spent: cleanSpent(f?.spent), budget: Math.round(amount(f?.budget)), // handleturer, og kroner i måneden
  aisles: Object.fromEntries(Object.entries(f?.aisles && typeof f.aisles === 'object' ? f.aisles : {}).filter(([, v]) => Object.hasOwn(AISLES, v))), // vare → avdeling du har valgt selv
  aisleOrder: [...new Set((Array.isArray(f?.aisleOrder) ? f.aisleOrder : []).filter(k => Object.hasOwn(AISLES, k)).concat(Object.keys(AISLES)))],
  menu: cleanByDate(f?.menu, v => (typeof v === 'string' ? v : ''), 60), // dato → rett
  bought: cleanByDate(f?.bought, cleanTexts, 60), // dato → varer som er kjøpt til den dagen
  // Det du vanligvis har hjemme. «out» er at det er tomt, og «got» dagen det ble kjøpt igjen
  pantry: (Array.isArray(f?.pantry) ? f.pantry : []).filter(p => p && typeof p.text === 'string' && p.text.trim())
    .map(p => ({ id: idOf(p), text: p.text.trim(), out: p.out === true, got: isDate(p.got) ? p.got : '' })),
  extra: (Array.isArray(f?.extra) ? f.extra : []).filter(x => x && typeof x.text === 'string' && x.text.trim())
    .map(x => ({ id: idOf(x), text: x.text.trim(), done: isDate(x.done) ? x.done : '' })),
});
const cleanHabits = list => (Array.isArray(list) ? list : []).filter(x => x && typeof x.text === 'string' && x.text.trim())
  .map(x => ({ id: idOf(x), text: x.text.trim(), goal: Number.isInteger(x.goal) && x.goal >= 1 && x.goal <= 7 ? x.goal : 7 }));
const cleanHabitLog = map => cleanByDate(map, cleanTexts);

const SUGGESTED_DISHES = [
  { name: 'Taco', minutes: 30, items: ['Kjøttdeig', 'Tacolefser', 'Tacokrydder', 'Mais', 'Paprika', 'Rømme', 'Revet ost'] },
  { name: 'Pasta med kjøttsaus', minutes: 45, items: ['Pasta', 'Kjøttdeig', 'Hakkede tomater', 'Løk', 'Hvitløk'] },
  { name: 'Laks med poteter', minutes: 45, items: ['Laks', 'Poteter', 'Brokkoli', 'Rømme'] },
  { name: 'Kyllingwok', minutes: 30, items: ['Kyllingfilet', 'Wokgrønnsaker', 'Nudler', 'Soyasaus'] },
  { name: 'Omelett', minutes: 15, items: ['Egg', 'Revet ost', 'Paprika', 'Brød'] },
  { name: 'Tomatsuppe med egg', minutes: 15, items: ['Tomatsuppe', 'Egg', 'Makaroni', 'Brød'] },
];

/* ---------- Ukemeny ---------- */
const menuDays = (today = todayISO()) => [0, 1, 2, 3, 4, 5, 6].map(n => addDays(today, n));
const dinners = () => state.food.dishes.filter(d => d.meal === 'dinner');
const dishOn = iso => dinners().find(d => d.id === state.food.menu[iso]);
const MENU_PLANS = { out: 'Spiser ute', away: 'Ikke hjemme' };
/** Middagen en dag: en rett, rester av den siste retten, eller at du ikke spiser hjemme. */
function menuOn(iso) {
  const value = state.food.menu[iso];
  if (Object.hasOwn(MENU_PLANS, value ?? '')) return { name: MENU_PLANS[value], plan: value };
  if (value !== 'rest') { const dish = dishOn(iso); return dish ? { name: dish.name, dish } : null; }
  let day = addDays(iso, -1);
  while (state.food.menu[day] === 'rest') day = addDays(day, -1);
  const from = dishOn(day);
  return from ? { name: `Rester av ${from.name}`, from } : null;
}
/** Setter middagen, og fyller ut eller fjerner restene dagen etter. */
function setMenu(iso, value) {
  const { menu } = state.food, next = addDays(iso, 1);
  if (value) menu[iso] = value; else delete menu[iso];
  if (dishOn(iso)?.twice) { if (!menuOn(next)) menu[next] = 'rest'; }
  else if (value !== 'rest' && menu[next] === 'rest') delete menu[next];
}
const dayName = (iso, today = todayISO()) => iso === today ? 'i dag' : iso === addDays(today, 1) ? 'i morgen' : fmt(iso, { weekday: 'long' });

/** Raske retter får forrang på vaktdager, og de som tar tid når du har fri. */
function dishFit(d, work) {
  if (!d.minutes) return 0;
  return work ? (d.minutes <= 30 ? 7 : d.minutes < 60 ? -7 : -14) : d.minutes >= 45 ? 5 : 0;
}
/** Retten som passer dagen best og som det er lengst til eller siden du har på menyen. Den som alt er valgt, foreslås ikke på nytt. */
function suggestDish(iso) {
  const { menu } = state.food, dishes = dinners(), work = eventsOn(iso).some(isShift);
  const options = dishes.filter(d => dishes.length === 1 || d.id !== menu[iso]).map(d => ({
    id: d.id, tie: Math.random(),
    gap: dishFit(d, work) + Math.min(21, ...Object.keys(menu).filter(day => day !== iso && menu[day] === d.id).map(day => Math.abs(Math.round((parse(day) - parse(iso)) / 864e5)))),
  }));
  return options.reduce((a, b) => (!a || b.gap > a.gap || (b.gap === a.gap && b.tie > a.tie) ? b : a), null)?.id;
}
const suggestFor = days => change(days.length === 1 ? 'Ny rett er foreslått' : 'Menyen er fylt ut', () => {
  for (const iso of days) if (days.length === 1 || !menuOn(iso)) setMenu(iso, suggestDish(iso)); // kan alt ha fått rester
});

/* ---------- Handleliste ---------- */
/* «400 g kjøttdeig», «kjøttdeig 400 g» og «2 paprika» deles i mengde og vare. Alt annet er bare en vare. */
const UNITS = { g: ['g', 1], gram: ['g', 1], hg: ['g', 100], kg: ['g', 1000], ml: ['ml', 1], cl: ['ml', 10], dl: ['ml', 100], l: ['ml', 1000], liter: ['ml', 1000] };
const COUNTED = { stk: 'stk', ss: 'ss', ts: 'ts', fedd: 'fedd', glass: 'glass', beger: 'beger', never: 'never', boks: 'bokser', pakke: 'pakker', pose: 'poser', flaske: 'flasker', bunt: 'bunter', skive: 'skiver', neve: 'never' };
for (const [one, many] of Object.entries(COUNTED)) UNITS[one] = UNITS[many] = [Object.keys(COUNTED).find(k => COUNTED[k] === many && k !== many) ?? one, 1];
UNITS.pk = UNITS.pakke;
const NUMBER = '\\d+/\\d+|\\d+(?:[.,]\\d+)?\\s?[½¼¾]?|[½¼¾]', UNIT = Object.keys(UNITS).sort((a, b) => b.length - a.length).join('|');
const AMOUNT_FIRST = new RegExp(`^(?:ca\\.? )?(?:(?:${NUMBER})\\s?[-–]\\s?)?(${NUMBER})(?:\\s?(${UNIT})\\.?)?\\s+(\\p{L}.*)$`, 'iu');
const AMOUNT_LAST = new RegExp(`^(\\p{L}.*?),?\\s+(?:ca\\.? )?(${NUMBER})\\s?(${UNIT})\\.?$`, 'iu');
function toNumber(text) {
  if (text.includes('/')) { const [a, b] = text.split('/').map(Number); return b ? a / b : 0; }
  const part = { '½': 0.5, '¼': 0.25, '¾': 0.75 }[text.at(-1)] ?? 0;
  return Number(text.replace(/[½¼¾]/, '').trim().replace(',', '.') || 0) + part;
}
function parseItem(text) {
  const first = AMOUNT_FIRST.exec(text), last = !first && AMOUNT_LAST.exec(text);
  const [number, unit, name] = first ? first.slice(1) : last ? [last[2], last[3], last[1]] : [], amount = number ? toNumber(number) : 0;
  if (!amount) return { name: text, key: text.toLowerCase(), amount: 0, unit: '' };
  const [base, factor] = UNITS[unit?.toLowerCase()] ?? ['stk', 1];
  return { name: name[0].toUpperCase() + name.slice(1), key: name.toLowerCase(), amount: amount * factor, unit: base };
}
function amountText(unit, n) {
  const [shown, value] = unit === 'g' && n >= 1000 ? ['kg', n / 1000] : unit === 'ml' && n >= 1000 ? ['l', n / 1000] : unit === 'ml' && n >= 100 ? ['dl', n / 100] : [unit, n];
  return `${value.toLocaleString('nb-NO', { maximumFractionDigits: 2 })} ${value > 1 ? COUNTED[shown] ?? shown : shown}`;
}
/** «800 g», «400 g + 1 pakke», eller «minst 400 g» når en av rettene mangler mengde. */
function totalOf(uses) {
  const sums = new Map();
  for (const u of uses) if (u.amount) sums.set(u.unit, (sums.get(u.unit) ?? 0) + u.amount);
  const text = [...sums].map(([unit, n]) => amountText(unit, n)).join(' + ');
  return text && uses.some(u => !u.amount) ? `minst ${text}` : text;
}
/** Hvor mange middager retten skal rekke til, medregnet restene dagene etter. */
function dinnersFrom(iso) {
  let n = 1;
  while (state.food.menu[addDays(iso, n)] === 'rest') n++;
  return n;
}
/** Varene til menyen de neste sju dagene. Samme vare slås sammen, og mengden er det som ikke alt er kjøpt. */
function menuItems() {
  const items = new Map();
  for (const iso of menuDays()) for (const text of dishOn(iso)?.items ?? []) {
    const { name, key, amount, unit } = parseItem(text);
    if (!items.has(key)) items.set(key, { key, name, uses: [] });
    items.get(key).uses.push({ iso, dish: dishOn(iso).name, amount: amount * dinnersFrom(iso), unit });
  }
  for (const { text, meal } of weeklyUses()) {
    const { name, key, amount, unit } = parseItem(text);
    if (!items.has(key)) items.set(key, { key, name, uses: [] });
    items.get(key).uses.push({ meal, dish: DISH_MEALS[meal], amount, unit });
  }
  return [...items.values()].map(x => {
    const left = x.uses.filter(u => (u.meal ? state.food.weekBought[u.meal][x.key] !== todayISO() : !state.food.bought[u.iso]?.includes(x.key))), total = totalOf(left.length ? left : x.uses);
    return { ...x, text: total ? `${x.name}, ${total}` : x.name, done: !left.length, left: left.length ? left : x.uses };
  });
}
const pantryItem = key => state.food.pantry.find(p => p.text.toLowerCase() === key);
const shoppingItems = () => menuItems().filter(x => !pantryItem(x.key));
const useNote = (uses, today) => [...new Set(uses.map(u => (u.meal ? u.dish : `${u.dish} ${dayName(u.iso, today)}`)))].join(', ');
function setBought(item, on) {
  const { bought } = state.food;
  for (const { iso, meal } of item.uses) if (meal) { if (on) state.food.weekBought[meal][item.key] = todayISO(); else delete state.food.weekBought[meal][item.key]; } else bought[iso] = (bought[iso] ?? []).filter(k => k !== item.key).concat(on ? item.key : []);
}

/* Hvor varen ligger i butikken. Slutten av ordet avgjør, så «tacokrydder» er krydder. Lengste treff vinner, og mellomrom foran betyr helt ord. */
const AISLE_WORDS = {
  green: 'grønnsak,frukt,potet,tomat,agurk,paprika,løk,brokkoli,blomkål,gulrot,gulrøtter,salat,spinat,ruccola,squash,aubergine,mais,maiskolbe,sopp,sjampinjong,avokado,eple,banan,appelsin,sitron,lime,druer,pære,bær,mango,ingefær,chili,kål,purre,asparges,persille,koriander,basilikum,urter,selleri,rødbet,kålrot,erteskudd,sukkererter,klementin',
  bread: 'brød,rundstykke,baguett,baguette,loff,ciabatta,bolle,boller,pitabrød,hamburgerbrød,pølsebrød,naan,bagel',
  meat: 'kjøttdeig,kjøtt,karbonadedeig,deig av svin,filet,kylling,kyllinglår,biff,svin,kotelett,bacon,pølse,skinke,salami,kjøttkake,kjøttbolle,kjøttboller,farse,lam,kalkun,ribbe,laks,fisk,torsk,ørret,sei,reke,tunfisk fersk,fiskekake,fiskepinne,fiskepudding,makrell,kjøttpålegg,leverpostei,burger',
  dairy: 'melk,ost,egg,smør,rømme,fløte,yoghurt,kesam,creme fraiche,crème fraîche,margarin,parmesan,mozzarella,feta,skyr,cottage cheese,kulturmelk,tofu,juice',
  dry: 'pasta,spaghetti,makaroni,nudler,ris,mel,sukker,salt,pepper,krydder,olje,eddik,saus,soyasaus,pesto,suppe,buljong,hakkede tomater,hermetiske tomater,tomatpuré,tomatpure,bønner,linser,kikerter,lefse,lefser,tortilla,tacoskjell,havregryn,gryn,müsli,frokostblanding,knekkebrød,syltetøy,honning,peanøttsmør,ketchup,sennep,majones,kokosmelk,kaffe, te,kakao,bakepulver,gjær,vaniljesukker,sjokoladepålegg,nøtter,rosiner,dressing,tunfisk,makrell i tomat,couscous,quinoa,sesamfrø',
  frozen: ' is,iskrem,isbiter,pizza,pommes frites,fiskegrateng',
  drinks: 'brus,cola,øl,vin,vann,saft,mineralvann,potetgull,chips,sjokolade,godteri,snacks,popcorn,kjeks,energidrikk',
  home: 'dopapir,toalettpapir,tørkepapir,såpe,sjampo,balsam,tannkrem,tannbørste,vaskemiddel,oppvaskmiddel,oppvasktabletter,søppelposer,bakepapir,aluminiumsfolie,plastfolie,deodorant,bleie,bleier,servietter,klut,kluter,batteri,lyspære,lyspærer,fryseposer,bomull,plaster',
};
const AISLE_RULES = Object.entries(AISLE_WORDS).flatMap(([aisle, words]) => words.split(',').map(w => ({ aisle, size: w.length, test: new RegExp(`${w}(e|r|er|en|et|a|ene)? `) })));
function aisleOf(text) {
  const { name, key } = parseItem(text), own = state.food.aisles[key];
  if (own) return own;
  const words = ` ${name.toLowerCase().split(/[^\p{L}]+/u).filter(Boolean).join(' ')} `;
  if (/ (frossen|frosne|frosset|fryst|fryste) /.test(words)) return 'frozen';
  return AISLE_RULES.filter(r => r.test.test(words)).reduce((a, b) => (!a || b.size > a.size ? b : a), null)?.aisle ?? 'other';
}

/* ---------- Visning på Lister ---------- */
let placing = false, shoppingDraft = '', dishPickedAt = 0;
/** Sant mens en nedtrekksliste trolig er åpen, så siden ikke tegnes på nytt under den. */
const pickingDish = el => el?.tagName === 'SELECT' && Date.now() - dishPickedAt < 60000;
const emptyList = (text, button, page, name) => h('div', { class: 'empty' }, picture(name), h('p', {}, text), h('button', { type: 'button', onclick: () => openSettings(page) }, button));

function menuSection() {
  const dishes = dinners(), today = todayISO(), days = menuDays(today), empty = days.filter(iso => !menuOn(iso));
  if (!dishes.length) return h('section', { class: 'todos' }, h('h2', {}, 'Ukemeny'), emptyList('Legg inn retter du liker, så kan du velge middag for hver dag eller få forslag.', 'Legg inn retter', 'food', 'ukemeny'), weeklyMeals());
  return h('section', { class: 'todos food' },
    h('h2', {}, 'Ukemeny'),
    h('ul', {}, days.map(iso => { const now = menuOn(iso), before = menuOn(addDays(iso, -1)), left = before?.dish ?? before?.from; return h('li', { class: 'menu-day' },
      h('span', { class: 'cap' }, dayName(iso, today), now?.dish?.minutes > 0 && h('small', {}, remaining(now.dish.minutes))),
      h('select', { 'aria-label': `Middag ${dayName(iso, today)}`, 'data-focus': `menu-${iso}`, onpointerdown: () => { dishPickedAt = Date.now(); },
        onchange: ev => { dishPickedAt = 0; setMenu(iso, ev.target.value); save(); render(); } },
        h('option', { value: '' }, 'Ikke valgt'),
        left && h('option', { value: 'rest', selected: !!now?.from }, `Rester av ${left.name}`),
        dishes.map(d => h('option', { value: d.id, selected: d.id === now?.dish?.id }, d.name)),
        Object.entries(MENU_PLANS).map(([k, text]) => h('option', { value: k, selected: k === now?.plan }, text))),
      !now?.plan && h('button', { type: 'button', 'aria-label': `Foreslå middag ${dayName(iso, today)}`, title: 'Foreslå', 'data-focus': `suggest-${iso}`,
        onclick: () => suggestFor([iso]) }, '↻')); })),
    h('div', { class: 'actions' },
      empty.length > 0 && h('button', { type: 'button', 'data-focus': 'suggest-all', onclick: () => suggestFor(empty) }, empty.length === 7 ? 'Foreslå hele uka' : 'Foreslå resten av uka'),
      h('button', { type: 'button', onclick: () => openSettings('food') }, 'Endre retter')),
    weeklyMeals());
}

function shoppingSection() {
  const { extra } = state.food, today = todayISO(), items = shoppingItems(),
    own = extra.filter(x => !x.done || x.done === today);
  const { pantry } = state.food, stock = pantry.filter(p => p.out || p.got === today);
  const left = items.filter(x => !x.done).length + own.filter(x => !x.done).length + stock.filter(p => p.out).length, any = items.length + own.length + stock.length > 0;
  const input = h('input', { type: 'text', maxlength: '100', placeholder: 'Ny vare', 'aria-label': 'Ny vare', autocomplete: 'off', enterkeyhint: 'done',
    value: shoppingDraft, 'data-focus': 'shopping-new', oninput: ev => { shoppingDraft = ev.target.value; } });
  // Mens listen endres, får hver vare valg for avdeling og «Har hjemme»
  const place = (text, keep) => { const { key } = parseItem(text); return placing && h('div', { class: 'move place' },
    h('select', { 'aria-label': `Avdeling for ${text}`, 'data-focus': `aisle-${encodeURIComponent(key)}`, onpointerdown: () => { dishPickedAt = Date.now(); },
      onchange: ev => { dishPickedAt = 0; state.food.aisles[key] = ev.target.value; save(); render(); } },
      state.food.aisleOrder.map(k => h('option', { value: k, selected: k === aisleOf(text) }, AISLES[k]))),
    keep && h('button', { type: 'button', 'data-focus': `keep-${encodeURIComponent(key)}`, onclick: keep }, 'Har hjemme')); };
  const toPantry = (name, more) => change(`${name} regnes som noe du har hjemme`, () => { if (!pantryItem(name.toLowerCase())) state.food.pantry.push({ id: newId(), text: name, out: false, got: '' }); more?.(); });
  const rows = items.map(x => ({ done: x.done, aisle: aisleOf(x.name), el: checkRow({ text: x.text, note: useNote(x.left, today), checked: x.done,
    focus: `buy-${encodeURIComponent(x.key)}`, toggle: on => setBought(x, on), below: place(x.name, () => toPantry(x.name)) }) }))
    .concat(own.map(x => ({ done: !!x.done, aisle: aisleOf(x.text), el: checkRow({ text: x.text, checked: !!x.done, focus: `extra-${x.id}`, toggle: on => { x.done = on ? todayISO() : ''; },
      below: place(x.text, () => toPantry(parseItem(x.text).name, () => { state.food.extra = state.food.extra.filter(y => y.id !== x.id); })),
      remove: () => change('Varen er slettet', () => { state.food.extra = state.food.extra.filter(y => y.id !== x.id); }) }) })))
    .concat(stock.map(p => ({ done: !p.out, aisle: aisleOf(p.text), el: checkRow({ text: p.text, note: p.out && 'Tomt hjemme', checked: !p.out, focus: `stock-${p.id}`,
      toggle: on => { p.out = !on; p.got = on ? todayISO() : ''; }, below: place(p.text) }) })));
  const groups = state.food.aisleOrder.map(k => [AISLES[k], rows.filter(r => !r.done && r.aisle === k)]).concat([['Kjøpt', rows.filter(r => r.done)]]).filter(([, list]) => list.length);
  return h('section', { class: 'todos' },
    h('h2', {}, 'Handleliste', any && h('small', {}, left ? `${left} igjen` : 'Alt er kjøpt')),
    shoppingNote(),
    any ? groups.map(([title, list]) => [h('h3', { class: 'aisle' }, title), h('ul', { class: 'cap-notes' }, list.map(r => r.el))])
      : h('div', { class: 'empty' }, picture('handleliste'), h('p', {}, 'Listen er tom. Varene til rettene i ukemenyen kommer hit av seg selv.')),
    h('form', { class: 'todo-new', onsubmit: ev => {
      ev.preventDefault();
      const text = input.value.trim();
      if (text) {
        // Rydd bort det som ble kjøpt tidligere dager
        state.food.extra = state.food.extra.filter(x => !x.done || x.done === todayISO()).concat({ id: newId(), text, done: '' });
        if (!save()) return;
        shoppingDraft = '';
        render();
      }
      $('#lists [data-focus="shopping-new"]').focus();
    } }, input, h('button', { type: 'submit' }, 'Legg til')),
    pantryList(today),
    any && h('div', { class: 'actions' },
      h('button', { type: 'button', 'data-focus': 'placing', 'aria-pressed': String(placing), onclick: () => { placing = !placing; render(); } }, placing ? 'Ferdig' : 'Endre varer'),
      h('button', { type: 'button', onclick: () => openSettings('food') }, 'Rekkefølge i butikken')));
}

/** Det som holdes utenfor handlelisten, med en knapp for når det er tomt. */
let pantryOpen = false;
function pantryList(today) {
  const home = state.food.pantry.filter(p => !p.out), needed = menuItems();
  return home.length > 0 && h('details', { open: pantryOpen, ontoggle: ev => { pantryOpen = ev.target.open; } },
    h('summary', { 'data-focus': 'pantry' }, `Har hjemme (${home.length})`),
    h('ul', {}, home.map(p => { const use = needed.find(x => x.key === p.text.toLowerCase() && !x.done); return h('li', { class: 'stock' },
      h('span', {}, p.text, use && h('small', {}, `Trengs til ${useNote(use.left, today)}`)),
      h('button', { type: 'button', 'aria-label': `${p.text} er tomt`, 'data-focus': `empty-${p.id}`, onclick: () => change(`${p.text} er lagt på handlelisten`, () => { Object.assign(state.food.pantry.find(y => y.id === p.id), { out: true, got: '' }); }) }, 'Tomt')); })));
}

/* ---------- Vaner ---------- */
let habitsLastWeek = false;
const habitDone = (id, iso) => !!state.habitLog[iso]?.includes(id);
function setHabit(id, iso, on) {
  const x = state.settings.habits.find(y => y.id === id), week = weekOf(todayISO()), before = habitCount(id, week);
  const ids = (state.habitLog[iso] ?? []).filter(x => x !== id).concat(on ? id : []);
  if (ids.length) state.habitLog[iso] = ids; else delete state.habitLog[iso];
  if (x && before < x.goal && habitCount(id, week) >= x.goal) celebrate('ukemaal', `Ukemålet er nådd: ${x.text}`);
}
const weekOf = iso => [0, 1, 2, 3, 4, 5, 6].map(n => addDays(mondayOf(iso), n));
const habitCount = (id, week) => week.filter(iso => habitDone(id, iso)).length;

const ringShown = new Map();
/** Ring som fylles mot ukemålet, med hake når det er nådd. Teksten ved siden av sier det samme. */
function habitRing(id, n, goal) {
  const part = Math.min(1, n / goal), before = ringShown.get(id) ?? part, box = document.createElement('template');
  box.innerHTML = `<svg class="ring" viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="16"/>${part ? `<circle class="full" cx="20" cy="20" r="16" pathLength="100" stroke-dasharray="100" stroke-dashoffset="${100 - part * 100}"/>` : ''}${
    part === 1 ? '<path d="M14 20.5l4.2 4.2 8-9"/>' : `<text x="20" y="20">${n}</text>`}</svg>`;
  ringShown.set(id, part);
  if (part && before !== part && !calm.matches) box.content.querySelector('.full').animate([{ strokeDashoffset: 100 - before * 100 }, { strokeDashoffset: 100 - part * 100 }], { duration: 500, easing: 'ease-out' });
  return box.content.firstChild;
}

function habitSection(iso) {
  const { habits } = state.settings;
  if (!habits.length) return h('section', { class: 'todos' }, h('h2', {}, 'Vaner'), emptyList('Legg inn noe du vil gjøre fast, så ser du hvordan det går fra uke til uke.', 'Legg inn vaner', 'habits', 'vaner'));
  const week = weekOf(iso), shown = habitsLastWeek ? weekOf(addDays(iso, -7)) : week;
  const status = x => { const n = habitCount(x.id, week); return `${n} av ${x.goal} denne uka${n >= x.goal ? ', målet er nådd' : ''}`; };
  return h('section', { class: 'todos' },
    h('h2', {}, 'Vaner'),
    h('ul', {}, habits.map(x => checkRow({ text: x.text, note: status(x), checked: habitDone(x.id, iso), focus: `habit-${x.id}`, action: habitRing(x.id, habitCount(x.id, week), x.goal), toggle: on => setHabit(x.id, iso, on) }))),
    h('div', { class: 'habit-overview' },
      h('table', { class: 'habit-week' },
        h('caption', {}, `Uke ${weekNumber(shown[0])}`),
        h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Vane'), shown.map(day => h('th', { scope: 'col', class: day === iso && 'today' },
          h('abbr', { title: fmt(day, { weekday: 'long' }) }, fmt(day, { weekday: 'long' }).slice(0, 2)))))),
        h('tbody', {}, habits.map(x => h('tr', {}, h('th', { scope: 'row' }, x.text, h('small', {}, `${habitCount(x.id, shown)} av ${x.goal}`)),
          shown.map(day => h('td', {}, h('label', {}, h('input', { type: 'checkbox', checked: habitDone(x.id, day), disabled: day > iso,
            'aria-label': `${x.text} ${fmt(day, { weekday: 'long', day: 'numeric', month: 'long' })}`, 'data-focus': `habit-${x.id}-${day}`,
            onchange: ev => { setHabit(x.id, day, ev.target.checked); save(); settle(); } })))))))),
      h('button', { type: 'button', 'data-focus': 'habit-shift', onclick: () => { habitsLastWeek = !habitsLastWeek; render(); } }, habitsLastWeek ? 'Vis denne uka' : 'Vis forrige uke'),
      h('button', { type: 'button', onclick: () => openSettings('habits') }, 'Endre vaner')));
}

/* ---------- Innstillinger ---------- */
let openDish = '';
function foodSettings() {
  const redraw = () => { save(); renderSettings(); };
  const input = h('input', { type: 'text', maxlength: '80', placeholder: 'Ny rett', 'aria-label': 'Ny rett', autocomplete: 'off', enterkeyhint: 'done' });
  return h('div', { class: 'group', id: 'food-settings' },
    h('p', { class: 'setting hint' }, 'Rettene kan velges i ukemenyen på Lister-fanen, og varene havner på handlelisten. Med tid på rettene foreslår appen raske retter på vaktdager.'),
    state.food.dishes.map(d => h('details', { class: 'setting dish', open: d.id === openDish, ontoggle: ev => { if (ev.target.open) openDish = d.id; else if (openDish === d.id) openDish = ''; } },
      h('summary', {}, h('span', {}, d.name), h('small', {}, [d.meal !== 'dinner' && DISH_MEALS[d.meal], d.minutes > 0 && remaining(d.minutes), d.items.length === 1 ? '1 vare' : `${d.items.length} varer`].filter(Boolean).join(', '))),
      h('label', { class: 'field' }, 'Navn', h('input', { type: 'text', maxlength: '80', value: d.name, autocomplete: 'off',
        onchange: ev => { if (ev.target.value.trim()) { d.name = ev.target.value.trim(); redraw(); } else ev.target.value = d.name; } })),
      h('label', { class: 'field' }, 'Måltid', h('select', { onchange: ev => { d.meal = ev.target.value; redraw(); } }, Object.entries(DISH_MEALS).map(([k, text]) => h('option', { value: k, selected: k === d.meal }, text)))),
      h('label', { class: 'field' }, 'Tar omtrent', h('select', { onchange: ev => { d.minutes = Number(ev.target.value); redraw(); } },
        h('option', { value: 0 }, 'Ikke valgt'), DISH_MINUTES.map(n => h('option', { value: n, selected: n === d.minutes }, remaining(n))))),
      d.meal === 'dinner' && h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: d.twice, onchange: ev => { d.twice = ev.target.checked; save(); } }), 'Lages til to dager, så det blir rester dagen etter. Mengdene dobles på handlelisten.'),
      h('label', { class: 'field' }, d.meal === 'dinner' ? 'Varer, én på hver linje. Mengde er valgfritt, for eksempel 400 g kjøttdeig.' : 'Varer for en hel uke, én på hver linje', h('textarea', { rows: Math.max(4, d.items.length + 1), maxlength: '2000',
        onchange: ev => { d.items = cleanTexts(ev.target.value.split('\n')); redraw(); } }, d.items.join('\n'))),
      d.meal === 'dinner' && h('label', { class: 'field' }, 'Må opp av fryseren kvelden før (valgfritt)', h('input', { type: 'text', maxlength: '80', value: d.thaw, placeholder: 'For eksempel laks', autocomplete: 'off', onchange: ev => { d.thaw = ev.target.value.trim(); save(); } })),
      h('label', { class: 'field' }, 'Antall porsjoner', h('select', { onchange: ev => { d.portions = Number(ev.target.value); save(); } }, h('option', { value: 0 }, 'Ikke valgt'), [1, 2, 3, 4, 5, 6, 8, 10, 12].map(n => h('option', { value: n, selected: n === d.portions }, String(n))))),
      h('label', { class: 'field' }, 'Fremgangsmåte, ett steg på hver linje', h('textarea', { rows: '5', maxlength: '5000', onchange: ev => { d.recipe = ev.target.value.trim(); save(); } }, d.recipe)),
      h('label', { class: 'field' }, 'Lenke til oppskriften', h('input', { type: 'url', maxlength: '500', value: d.link, autocomplete: 'off', onchange: ev => {
        const link = cleanLink(ev.target.value);
        if (ev.target.value.trim() && !link) toast('Lenken ser ikke ut som en nettadresse.');
        d.link = ev.target.value = link; save();
      } })),
      h('button', { type: 'button', class: 'danger', onclick: () => change('Retten er fjernet', () => { state.food.dishes = state.food.dishes.filter(x => x.id !== d.id); }) }, 'Fjern retten'))),
    h('form', { class: 'setting todo-new', onsubmit: ev => {
      ev.preventDefault();
      const name = input.value.trim();
      if (!name) return input.focus();
      const [dish] = cleanFood({ dishes: [{ name }] }).dishes;
      state.food.dishes.push(dish);
      openDish = dish.id;
      redraw();
      $('#food-settings details[open] textarea').focus();
    } }, input, h('button', { type: 'submit' }, 'Legg til')),
    !dinners().length && h('div', { class: 'setting' },
      h('button', { type: 'button', onclick: () => { state.food.dishes = state.food.dishes.concat(cleanFood({ dishes: SUGGESTED_DISHES }).dishes); redraw(); } }, 'Bruk forslag til retter')));
}
const SUGGESTED_PANTRY = ['Salt', 'Pepper', 'Olje', 'Olivenolje', 'Hvetemel', 'Sukker'];
function pantrySettings() {
  const { pantry } = state.food, redraw = () => { save(); renderSettings(); };
  const add = texts => { for (const text of texts) if (!pantryItem(text.toLowerCase())) pantry.push({ id: newId(), text, out: false, got: '' }); redraw(); };
  const input = h('input', { type: 'text', maxlength: '80', placeholder: 'For eksempel salt', 'aria-label': 'Ny vare du har hjemme', autocomplete: 'off', enterkeyhint: 'done' });
  return h('div', { class: 'group', id: 'pantry-settings' },
    h('p', { class: 'setting hint' }, 'Disse kommer ikke på handlelisten før du trykker «Tomt» under Handle. Skriv varen likt som i rettene.'),
    pantry.map(p => h('div', { class: 'setting step' }, h('span', {}, p.text),
      h('button', { type: 'button', class: 'danger', 'aria-label': `Fjern ${p.text}`, title: 'Fjern', onclick: () => change('Varen er fjernet', () => { state.food.pantry = state.food.pantry.filter(x => x.id !== p.id); }) }, '×'))),
    h('form', { class: 'setting todo-new', onsubmit: ev => {
      ev.preventDefault();
      if (input.value.trim()) add([input.value.trim()]);
      $('#pantry-settings form input').focus();
    } }, input, h('button', { type: 'submit' }, 'Legg til')),
    !pantry.length && h('div', { class: 'setting' }, h('button', { type: 'button', onclick: () => add(SUGGESTED_PANTRY) }, 'Bruk vanlige basisvarer')));
}
function aisleSettings() {
  const order = state.food.aisleOrder;
  return h('div', { class: 'group', id: 'aisle-settings' },
    h('p', { class: 'setting hint' }, 'Handlelisten følger denne rekkefølgen. Sett det du kommer til først, øverst.'),
    order.map((k, i) => h('div', { class: 'setting step' }, h('span', {}, AISLES[k]),
      h('button', { type: 'button', 'aria-label': `Flytt ${AISLES[k]} opp`, title: 'Flytt opp', disabled: i === 0, 'data-aisle': k,
        onclick: () => { order.splice(i - 1, 0, ...order.splice(i, 1)); save(); renderSettings(); $(`[data-aisle="${k}"]`).focus({ preventScroll: true }); } }, '↑'))));
}
function habitSettings() {
  const { habits } = state.settings, redraw = () => { save(); renderSettings(); };
  const goal = (value, props) => h('select', { class: 'goal', 'aria-label': 'Mål', ...props },
    [1, 2, 3, 4, 5, 6, 7].map(n => h('option', { value: n, selected: n === value }, n === 7 ? 'Hver dag' : `${n} i uka`)));
  const input = h('input', { type: 'text', maxlength: '80', placeholder: 'For eksempel trening', 'aria-label': 'Ny vane', autocomplete: 'off', enterkeyhint: 'done' });
  const target = goal(3);
  return h('div', { class: 'group', id: 'habit-settings' },
    h('p', { class: 'setting hint' }, 'Vises på Lister-fanen med avkryssing og oversikt over uka.'),
    habits.map(x => h('div', { class: 'setting step' }, h('span', {}, x.text),
      goal(x.goal, { 'aria-label': `Mål for ${x.text}`, onchange: ev => { x.goal = Number(ev.target.value); save(); } }),
      h('button', { type: 'button', class: 'danger', 'aria-label': `Fjern ${x.text}`, title: 'Fjern',
        onclick: () => change('Vanen er fjernet', () => { state.settings.habits = state.settings.habits.filter(y => y.id !== x.id); }) }, '×'))),
    h('form', { class: 'setting todo-new', onsubmit: ev => {
      ev.preventDefault();
      const text = input.value.trim();
      if (text) { habits.push({ id: newId(), text, goal: Number(target.value) }); redraw(); }
      $('#habit-settings form input').focus();
    } }, input, target, h('button', { type: 'submit' }, 'Legg til')));
}
