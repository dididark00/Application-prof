// Nouveaux programmes : l'application lit veille/programmes.json, mis à jour chaque mois par une vérification
// automatique et gratuite (GitHub Actions) du Bulletin officiel. Elle signale les textes parus après la dernière
// intégration dans le Classeur ; les ajouter vraiment demande une relecture (les programmes paraissent en PDF).
import * as store from './store.js';
import { h } from './ui.js';

/** Date de la dernière intégration de programmes dans le Classeur (à avancer à chaque mise à jour des programmes). */
export const INTEGRATED_UNTIL = '2026-11-30';

export async function load() {
  try {
    const r = await fetch(new URL('../veille/programmes.json', import.meta.url), { cache: 'no-cache' });
    if (!r.ok) return null;
    return await r.json();
  } catch { return null; }
}

/** Textes nouveaux, pas encore marqués « vu ». */
export function fresh(data) {
  const seen = new Set(store.getSettings().veilleSeen || []);
  return (data?.items || []).filter(i => i.link && (i.date || '') > INTEGRATED_UNTIL && !seen.has(i.link));
}

/** Encadré pour les pages Programmations et Programmes ; vide s'il n'y a rien de nouveau. */
export function card() {
  const box = h('div', { 'data-testid': 'veille-box' });
  load().then(data => {
    const list = fresh(data);
    if (!list.length) { box.replaceChildren(); return; }
    box.replaceChildren(h('section', { class: 'card callout veille', 'data-testid': 'veille-card' },
      h('h2', {}, 'Nouveaux programmes publiés'),
      h('p', { class: 'small' }, 'Paru(s) au Bulletin officiel après la dernière mise à jour du Classeur :'),
      h('ul', {}, list.map(i => h('li', {}, i.date ? `${i.date.split('-').reverse().join('/')} · ` : '', h('a', { href: i.link, target: '_blank', rel: 'noopener noreferrer' }, i.title)))),
      h('p', { class: 'small muted' }, 'Pour l’ajouter toi-même : ouvre le lien, télécharge le PDF du programme, puis « Importer depuis le PDF ». Tu verras ce qui est nouveau, modifié ou retiré, tu gardes ou non chaque ligne, et une nouvelle version est créée (l’ancienne reste intacte, tes programmations ne changent pas).'),
      h('a', { class: 'btn btn-small btn-primary', href: '#/referentiels?import=pdf', 'data-testid': 'veille-import' }, '📄 Importer depuis le PDF (je vois ce qui change)'),
      h('button', { type: 'button', class: 'btn btn-small', 'data-testid': 'veille-seen', onclick: async () => {
        await store.setSettings({ veilleSeen: [...new Set([...(store.getSettings().veilleSeen || []), ...list.map(i => i.link)])] }); box.replaceChildren();
      } }, 'Vu, ne plus afficher')));
  });
  return box;
}
