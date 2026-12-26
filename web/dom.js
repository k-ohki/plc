import { icon } from './icons.js';
export const $ = id => document.getElementById(id);
export const el = (tag, props = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) k.startsWith('aria-') ? e.setAttribute(k, v) : e[k] = v;
  e.append(...kids.filter(k => k !== null && k !== undefined && k !== false));
  return e;
};
export const iconButton = (name, label, onclick, props = {}) =>
  el('button', { type: 'button', innerHTML: icon(name), title: label, 'aria-label': label, onclick, className: 'icon', ...props });
let toastTimer = 0;
export function toast(message) {
  const t = $('toast'); t.textContent = message; t.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.hidden = true, 3000);
}
