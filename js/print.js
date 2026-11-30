// Impression : le document est placé dans #print-root, seul élément imprimé.
import { h } from './ui.js';
import * as store from './store.js';

export function printDocument(node, { orientation = 'portrait', color = true } = {}) {
  const root = document.getElementById('print-root');
  const style = h('style', { id: 'page-style' }, `@page { size: A4 ${orientation}; margin: 12mm; }`);
  document.getElementById('page-style')?.remove();
  document.head.append(style);
  root.replaceChildren(node.cloneNode(true));
  root.classList.toggle('bw', !color);
  // Style des impressions : coloré (d'après les modèles de l'enseignante) ou sobre (Réglages › Général).
  const ps = store.getSettings().printStyle;
  root.classList.toggle('theme-couleur', color && ps !== 'sobre');
  root.classList.toggle('theme-classeur', color && ps === 'classeur');
  document.body.classList.add('printing');
  const cleanup = () => { document.body.classList.remove('printing'); root.replaceChildren(); window.removeEventListener('afterprint', cleanup); };
  window.addEventListener('afterprint', cleanup);
  window.print();
}

/** Tableau imprimable : en-têtes répétés sur chaque page, lignes jamais coupées. */
export function printTable({ title, subtitle, columns, rows, footer }) {
  return h('div', { class: 'print-doc' },
    h('header', { class: 'print-head' }, h('h1', {}, title), subtitle ? h('p', {}, subtitle) : null),
    h('table', { class: 'print-table' },
      h('thead', {}, h('tr', {}, columns.map(c => h('th', { style: c.width ? { width: c.width } : null }, c.label)))),
      h('tbody', {}, rows.map(r => h('tr', {}, r.map(v => h('td', {}, v ?? '')))))),
    footer ? h('p', { class: 'print-foot' }, footer) : null);
}

/** Les trois styles d'impression ; le choix est enregistré (Réglages › Général) et repris par toutes les impressions. */
export const PRINT_STYLES = [['couleur', 'Coloré (tableaux bleus, d’après vos modèles)'], ['classeur', 'Couleurs du Classeur (rose et lilas, comme l’appli)'], ['sobre', 'Sobre (noir et blanc)']];
export const printStyleOf = () => { const v = store.getSettings().printStyle; return PRINT_STYLES.some(([k]) => k === v) ? v : 'couleur'; };
/** Petit choix des couleurs à mettre dans une fenêtre d'impression ; renvoie { el, value() }. */
export function printStyleChooser() {
  let v = printStyleOf();
  const short = { couleur: 'Coloré (bleu)', classeur: 'Couleurs du Classeur', sobre: 'Noir et blanc' };
  const btns = PRINT_STYLES.map(([k]) => h('button', { type: 'button', class: v === k ? 'on' : '', 'data-testid': `print-style-${k}`, 'aria-pressed': v === k ? 'true' : 'false',
    onclick: (ev) => { v = k; btns.forEach(b => { b.classList.toggle('on', b === ev.currentTarget); b.setAttribute('aria-pressed', b === ev.currentTarget ? 'true' : 'false'); }); } }, short[k]));
  const el = h('div', {}, h('p', { class: 'print-opts-label' }, 'Couleurs'), h('div', { class: 'seg', role: 'group', 'aria-label': 'Couleurs de l’impression' }, btns));
  return { el, value: () => v, save: async () => { if (v !== store.getSettings().printStyle) await store.setSettings({ printStyle: v }); } };
}
