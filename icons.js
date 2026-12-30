'use strict';
/* Egne ikoner, de fleste tegnet i Illustrator-prosjektet. 24 × 24, strek i tekstfargen og høyst én aksentfarge. */
const ICONS = {
  'klart-dag': '<path stroke="var(--yellow)" d="M12 3v1.5M12 19.5V21M3 12h1.5M19.5 12H21M5.6 5.6l1.1 1.1M17.3 17.3l1.1 1.1M5.6 18.4l1.1-1.1M17.3 6.7l1.1-1.1M8 12a4 4 0 0 0 8 0 4 4 0 0 0-8 0z"/>',
  'klart-natt': '<path stroke="var(--yellow)" d="M20 14.5A8.5 8.5 0 1 1 9.5 4 7.5 7.5 0 0 0 20 14.5zM17 6h.01"/>',
  'lettskyet-dag': '<path stroke="var(--yellow)" d="M11.3 8.8A3 3 0 1 1 16.2 11.1M14.3 3.4v-.9M19.7 8.8h.9M18.1 5l.7-.7M10.5 5l-.7-.7M18.1 12.6l.7.7"/><path d="M6 21A3.2 3.2 0 0 1 5.4 14.8 4.2 4.2 0 0 1 13.2 13.9 3.6 3.6 0 0 1 14.3 21z"/>',
  'lettskyet-natt': '<path stroke="var(--yellow)" d="M20.9 8.2A4.6 4.6 0 1 1 15.3 2.6 4.6 4.6 0 0 0 20.9 8.2z"/><path d="M6 21A3.2 3.2 0 0 1 5.4 14.8 4.2 4.2 0 0 1 13.2 13.9 3.6 3.6 0 0 1 14.3 21z"/>',
  'regn': '<path d="M6.7 14A3.3 3.3 0 0 1 6.3 7.6 5 5 0 0 1 15.7 6.2 4 4 0 0 1 17 14z"/><path stroke="var(--blue)" d="M8 17.7l-1 3M12.5 17.7l-1 3M17 17.7l-1 3"/>',
  'regnbyger': '<path d="M11.7 7.4A2.8 2.8 0 1 1 16.3 9.7M14.5 2.7v-.5M19.5 7.6h.6M18 4.1l.4-.4M11 4.1l-.4-.4M18 11.1l.4.4M5.8 17A2.7 2.7 0 0 1 5.2 11.8 3.6 3.6 0 0 1 11.9 10.9 3.2 3.2 0 0 1 13 17z"/><path stroke="var(--blue)" d="M7 20l-.4 1.2M12 20l-.4 1.2"/>',
  'skyet': '<path stroke="var(--grey)" d="M12.2 5.6A4.9 4.9 0 0 1 20.6 10.2"/><path d="M6.7 19.5A3.3 3.3 0 0 1 6.3 13.1 5 5 0 0 1 15.7 11.7 4 4 0 0 1 17 19.5z"/>',
  'sludd': '<path d="M6.7 14A3.3 3.3 0 0 1 6.3 7.6 5 5 0 0 1 15.7 6.2 4 4 0 0 1 17 14z"/><path stroke="var(--blue)" d="M8 17.7l-1 3"/><path stroke-width="1.5" stroke="var(--blue)" d="M15 16.6v5.2M12.7 17.9l4.6 2.6M17.3 17.9l-4.6 2.6"/>',
  'snoe': '<path stroke="var(--blue)" d="M12.0 3.0L12.0 21.0M19.8 7.5L4.2 16.5M19.8 16.5L4.2 7.5M9.7 4.0L12.0 6.0L14.3 4.0M17.8 6.0L17.2 9.0L20.1 10.0M20.1 14.0L17.2 15.0L17.8 18.0M14.3 20.0L12.0 18.0L9.7 20.0M6.2 18.0L6.8 15.0L3.9 14.0M3.9 10.0L6.8 9.0L6.2 6.0"/>',
  'taake': '<path d="M6.7 14A3.3 3.3 0 0 1 6.3 7.6 5 5 0 0 1 15.7 6.2 4 4 0 0 1 17 14z"/><path stroke="var(--grey)" d="M4 17.7h10M18 17.7h2M7 21h10"/>',
  'torden': '<path d="M6.7 14A3.3 3.3 0 0 1 6.3 7.6 5 5 0 0 1 15.7 6.2 4 4 0 0 1 17 14"/><path stroke="var(--yellow)" d="M13 10l-3.5 5.5h5L11 21"/>',
  'vind': '<path d="M3 9h9A3 3 0 1 0 9.2 5M3 13h14.5A3 3 0 1 1 14.7 17"/><path stroke="var(--grey)" d="M3 17h7"/>',
  'bane': '<path d="M9 3h6M12 3v3M9 6h6a3 3 0 0 1 3 3v5.5a3 3 0 0 1-3 3H9a3 3 0 0 1-3-3V9a3 3 0 0 1 3-3zM6 11.5h12M8.3 18l-1.8 3M15.7 18l1.8 3"/><path stroke="var(--yellow)" d="M9.5 14.5h.01M14.5 14.5h.01"/>',
  'buss': '<path stroke="var(--blue)" d="M3 11.5h18M9 5v6.5M15 5v6.5"/><path d="M5.5 17.5H3V7a2 2 0 0 1 2-2h13a3 3 0 0 1 3 3v9.5h-2.5M9.5 17.5h5"/><circle cx="7.5" cy="17.5" r="2"/><circle cx="16.5" cy="17.5" r="2"/>',
  'gaa': '<circle cx="13" cy="4.5" r="1.7"/><path d="M12.5 9.2L11 14.5l3.5 2.5 1 4.5M11 14.5l-.8 3.5-2.7 3.5M7.5 13.5l1-3 4-1.3 2.2 2.8 3 1"/>',
  'gjoer-deg-klar': '<path d="M8.5 3.5L3 7l2 4 2.5-1v10.5h9V10l2.5 1 2-4-5.5-3.5a3.5 3 0 0 1-7 0z"/><path stroke="var(--green)" d="M9.9 14.2l1.6 1.6 2.8-3.2"/>',
  'hjemme': '<path stroke="var(--orange)" d="M10 20v-4a2 2 0 0 1 4 0v4"/><path d="M3 11.5L12 3.5l9 8M5.5 9.5V20h13V9.5"/>',
  'jobb': '<path stroke="var(--plum)" d="M3 13.5h5.5M15.5 13.5H21M12 13v1.5"/><path d="M5 8h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2zM8.5 8V6a2 2 0 0 1 2-2h3a2 2 0 0 1 2 2v2"/>',
  'kveldsrutine': '<path stroke="var(--yellow)" d="M12.8 8.9A5 5 0 1 1 6.6 2.9 4.7 4.7 0 0 0 12.8 8.9z"/><path d="M3 18.5c4 2.5 6 .5 9 .5h9M14 19v-5M17.5 19v-5M21 19v-5"/>',
  'legg-deg': '<path stroke="var(--plum)" d="M10.5 16.5V11H18a3 3 0 0 1 3 3v2.5"/><path d="M3 5.5V20M3 16.5h18V20"/><circle cx="6.9" cy="12.3" r="1.4"/>',
  'maaltid': '<path d="M7 3v18M4 3v4a3 3 0 0 0 6 0V3"/><path stroke="var(--orange)" d="M18 21V3C15.2 4.5 14 8 14 13.5h4"/>',
  'matpakke': '<path stroke="var(--green)" d="M15 12a3 3.4 0 1 1 4.5 0M17.2 6.4c0-1.6.6-2.6 1.8-3.1"/><path d="M3 12h18v6a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 18zM5.5 12V8.6A2.9 2.9 0 0 1 7 3.5h2.5A2.9 2.9 0 0 1 11 8.6V12"/>',
  'morgenrutine': '<path d="M4 21V7a4 4 0 0 1 8.5 0v1M7.5 12.5a5 4.5 0 0 1 10 0z"/><path stroke="var(--blue)" d="M8.5 16l-.4 1M12.5 16v1M16.5 16l.4 1M7.4 20l-.4 1M12.5 20v1M17.6 20l.4 1"/>',
  'staa-opp': '<path stroke="var(--yellow)" d="M7.5 18a4.5 4.5 0 0 1 9 0M5.4 11.4l-1-1M18.6 11.4l1-1"/><path d="M3 18h18M12 9.5V3.5M9.2 6.3L12 3.5l2.8 2.8"/>',
  // Til menyen i Innstillinger. De får fargen til gruppen
  'loenn': '<path d="M4 7.5h14.5a2 2 0 0 1 2 2v8.5a2 2 0 0 1-2 2H5.5a2.5 2.5 0 0 1-2.5-2.5V6.5A2.5 2.5 0 0 1 5.5 4H17v3.5M16.5 13.8h.01"/>',
  'huskeliste': '<path d="M3.5 6.5L5 8l2.8-3M3.5 12.7l1.5 1.5 2.8-3M3.5 18.9l1.5 1.5 2.8-3M12 6.5h8.5M12 12.7h8.5M12 18.9h8.5"/>',
  'vaner': '<path d="M4 11a8 8 0 0 1 14-4.3L20 9M20 4.5V9h-4.5M20 13a8 8 0 0 1-14 4.3L4 15M4 19.5V15h4.5"/>',
  'husarbeid': '<path d="M12 3v8M8.5 11h7a2 2 0 0 1 2 2v1.5h-11V13a2 2 0 0 1 2-2zM6.5 14.5L5 21h14l-1.5-6.5M9.7 17.5V21M14.3 17.5V21"/>',
  'gave': '<path d="M3.5 8h17v4h-17zM5 12v8.5h14V12M12 8v12.5M12 8C10 8 7.5 7.3 7.5 5.2 7.5 2.6 11.3 2.8 12 8zM12 8c2 0 4.5-.7 4.5-2.8C16.5 2.6 12.7 2.8 12 8z"/>',
  'koffert': '<path d="M6 7.5h12a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2zM9 7.5V5a1.5 1.5 0 0 1 1.5-1.5h3A1.5 1.5 0 0 1 15 5v2.5M9 11v5M15 11v5M7.5 19.5V21M16.5 19.5V21"/>',
  'handlekurv': '<path d="M3 4h2.3l2.4 11h10.5l2.3-8H6M9 19.5h.01M17 19.5h.01"/>',
  'klokke': '<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3.3 2"/>',
  'varsel': '<path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 1.5h-15zM10 21h4M12 5V3"/>',
  'utseende': '<path d="M12 3.5a8.5 8.5 0 1 0 0 17c1.5 0 2-1 1.7-2.2-.4-1.6.6-2.8 2.2-2.8h2A2.6 2.6 0 0 0 20.5 13c0-5.3-3.8-9.5-8.5-9.5zM7.8 12.5h.01M10 8.3h.01M14.8 8.3h.01"/>',
  'kopi': '<path d="M12 3.5v10.5M8 10.2l4 4 4-4M4 15.5V18a2.5 2.5 0 0 0 2.5 2.5h11A2.5 2.5 0 0 0 20 18v-2.5"/>',
};
const iconTemplate = document.createElement('template');
/** Pynt ved siden av teksten, så skjermlesere hopper over det. */
function icon(name) {
  if (!Object.hasOwn(ICONS, name)) return null;
  iconTemplate.innerHTML = `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]}</svg>`;
  return iconTemplate.content.firstChild;
}
