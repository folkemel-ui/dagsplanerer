'use strict';
/* Avtaler over i iPhone-kalenderen, så telefonen kan varsle. Foreløpig en prøve med én avtale.
   Alt blir på telefonen: snarveien får teksten direkte, og kalenderfilen lages her. */
const SHORTCUT = 'Dagsplanerer';
const utcStamp = ms => new Date(ms).toISOString().replace(/[-:]|\.\d+/g, '');
const icsText = text => text.replace(/[\\;,]/g, '\\$&').replace(/\r?\n/g, '\\n');
/** Linjer over 75 byte skal brytes i en kalenderfil. */
function icsFold(line) {
  const parts = [''];
  let size = 0;
  for (const c of line) {
    const n = new TextEncoder().encode(c).length;
    if (size + n > 73) { parts.push(''); size = 0; }
    parts[parts.length - 1] += c;
    size += n;
  }
  return parts.join('\r\n ');
}
/** Kalenderfil med varsel. items: { id, title, start, end, alarm } med tid i ms og varsel i minutter før. */
const toIcs = items => ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Dagsplanerer//NO', ...items.flatMap(x => [
  'BEGIN:VEVENT', `UID:${x.id}@dagsplanerer`, `DTSTAMP:${utcStamp(Date.now())}`, `DTSTART:${utcStamp(x.start)}`, `DTEND:${utcStamp(x.end)}`, `SUMMARY:${icsText(x.title)}`,
  'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${icsText(x.title)}`, `TRIGGER:-PT${x.alarm}M`, 'END:VALARM', 'END:VEVENT']), 'END:VCALENDAR', ''].map(icsFold).join('\r\n');
const shortcutUrl = data => `shortcuts://run-shortcut?name=${encodeURIComponent(SHORTCUT)}&input=text&text=${encodeURIComponent(JSON.stringify(data))}`;
const localStamp = ms => `${toISO(new Date(ms))} ${clock(ms)}`;

/** Prøveavtalen starter om rundt 15 minutter, så varselet 10 minutter før kommer ganske snart. */
function testItem(now = Date.now()) {
  const start = Math.ceil((now + 15 * MIN) / MIN) * MIN;
  return { id: `prove-${start}`, title: 'Prøve fra Dagsplanerer', start, end: start + 15 * MIN, alarm: 10 };
}
async function shareIcs(items) {
  const file = new File([toIcs(items)], 'dagsplanerer.ics', { type: 'text/calendar' });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); } catch (err) { if (err.name !== 'AbortError') toast('Filen kunne ikke deles.'); }
    return;
  }
  const url = URL.createObjectURL(file);
  h('a', { href: url, download: file.name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
function calendarSettings() {
  return [
    h('p', { class: 'muted list-hint' }, 'Dette er en prøve for å finne ut hva som virker på iPhonen din. Begge lager én avtale som starter om et kvarter, med varsel 10 minutter før.'),
    h('h2', {}, 'Prøve 1: snarvei'),
    h('div', { class: 'group' },
      h('ol', { class: 'setting guide' }, [
        'Åpne Kalender på iPhonen og lag en ny kalender som heter Dagsplanerer.',
        'Åpne Snarveier, trykk pluss, og gi snarveien navnet Dagsplanerer.',
        'Legg til handlingen «Hent ordbok fra inndata». Velg inndataene til snarveien som innhold.',
        'Legg til handlingen som lager en ny kalenderhendelse. Søk etter «hendelse».',
        'Sett inn variabelen Ordbok som tittel. Trykk på den, og skriv «tittel» som nøkkel. Gjør det samme for start med «start» og slutt med «slutt».',
        'Velg kalenderen Dagsplanerer og varsel 10 minutter før. Trykk Ferdig.',
      ].map(text => h('li', {}, text))),
      h('div', { class: 'setting' }, h('button', { type: 'button', class: 'primary', onclick: () => { const x = testItem(); location.href = shortcutUrl({ tittel: x.title, start: localStamp(x.start), slutt: localStamp(x.end) }); } }, 'Kjør snarveien'))),
    h('h2', {}, 'Prøve 2: kalenderfil'),
    h('div', { class: 'group' },
      h('p', { class: 'setting hint' }, 'Krever ikke noe oppsett. Trykk på knappen, og velg Kalender hvis den dukker opp.'),
      h('div', { class: 'setting' }, h('button', { type: 'button', onclick: () => shareIcs([testItem()]) }, 'Lag kalenderfil'))),
  ];
}
