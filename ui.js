'use strict';
/* Felles byggeklosser for alle sidene. */
const $ = sel => document.querySelector(sel);
function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'color') el.style.setProperty('--c', `var(--${v})`);
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...children.flat(Infinity).filter(c => c != null && c !== false));
  return el;
}

let toastTimer;
function toast(text, undo) {
  clearTimeout(toastTimer);
  const box = h('div', {}, h('span', {}, text));
  if (undo) box.append(h('button', { type: 'button', onclick: () => { undo(); $('#toast').replaceChildren(); } }, 'Angre'));
  else box.style.paddingRight = '16px';
  $('#toast').replaceChildren(box);
  toastTimer = setTimeout(() => $('#toast').replaceChildren(), undo ? 8000 : 6000);
}
/** Utfører en endring som kan angres. */
function change(text, fn) {
  const before = structuredClone(state);
  fn();
  const ok = save();
  render();
  if (ok) toast(text, () => { state = before; save(); render(); });
}
function remaining(min) {
  const hours = Math.floor(min / 60), rest = min % 60;
  return [hours && `${hours} t`, rest && `${rest} min`].filter(Boolean).join(' ');
}
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const count = (n, one, many) => `${n || 'Ingen'} ${n === 1 ? one : many}`;
const calm = matchMedia('(prefers-reduced-motion: reduce)');
let settleTimer;
/** Tegner siden på nytt når haken er ferdig tegnet, og lar radene gli til sin nye plass. */
function settle() {
  clearTimeout(settleTimer);
  settleTimer = setTimeout(() => {
    if (document.activeElement?.matches('input:not([type=checkbox], [type=radio]), select, textarea')) return settle(); // ikke mist det som skrives
    const rows = () => [...document.querySelectorAll(`#${tab} li:has(> label input[data-focus])`)].map(li => [li.querySelector('input').dataset.focus, li]);
    const before = new Map(rows().map(([key, li]) => [key, li.getBoundingClientRect().top]));
    render();
    for (const [key, li] of rows()) {
      const moved = before.has(key) ? before.get(key) - li.getBoundingClientRect().top : 0;
      if (moved && !calm.matches) li.animate([{ transform: `translateY(${moved}px)` }, { transform: 'none' }], { duration: 280, easing: 'cubic-bezier(.2, .8, .2, 1)' });
    }
  }, calm.matches ? 0 : 420);
}
/** Ny liste med avkrysninger for dagen. Leses på nytt hver gang, så raske trykk ikke overskriver hverandre. */
const ticked = (ticks, iso, id, on) => ({ date: iso, ids: (ticks.date === iso ? ticks.ids : []).filter(x => x !== id).concat(on ? id : []) });
function checkRow({ text, note, checked, focus, toggle, remove, action, below }) {
  return h('li', { class: checked && 'done' },
    h('label', {},
      h('input', { type: 'checkbox', checked, 'data-focus': focus, onchange: ev => {
        toggle(ev.target.checked);
        save();
        ev.target.closest('li').classList.toggle('done', ev.target.checked);
        settle();
      } }),
      h('span', {}, h('span', { class: 'text' }, text), note && h('small', {}, note))),
    action,
    remove && h('button', { type: 'button', 'aria-label': `Slett ${text}`, title: 'Slett', onclick: remove }, '×'),
    below);
}
/** «×» på en rad. */
const removeButton = (name, onclick, verb = 'Fjern') => h('button', { type: 'button', class: 'danger', 'aria-label': `${verb} ${name}`, title: verb, onclick }, '×');
/** Felter med «Legg til» til slutt. */
const addForm = (props, onadd, ...fields) => h('form', { ...props, onsubmit: ev => { ev.preventDefault(); onadd(); } }, fields, h('button', { type: 'submit' }, 'Legg til'));
/** Hva som er åpent, så det forblir åpent når siden tegnes på nytt. */
const opened = {};
const keepOpen = key => ({ open: opened[key], ontoggle: ev => { opened[key] = ev.target.open; } });
/** Som keepOpen, men bare én av radene i gruppen er åpen. */
const keepOneOpen = (group, id) => ({ open: opened[group] === id, ontoggle: ev => { if (ev.target.open) opened[group] = id; else if (opened[group] === id) opened[group] = ''; } });
const redrawSettings = () => { save(); renderSettings(); };
