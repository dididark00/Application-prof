import * as store from './store.js';
import * as model from './model.js';
import { h, icon, toast } from './ui.js';
import { visibleRubriques, subHref, currentLocation, groupsOf, KANJI } from './router.js';

/** En-tête de page avec étoile de favori et actions. */
export function pageHeader(title, { subtitle, favKey, actions = [] } = {}) {
  let star = null;
  if (favKey) {
    const favs = store.getSettings().favorites || [];
    const on = favs.includes(favKey);
    star = h('button', { class: `icon-btn fav ${on ? 'on' : ''}`, type: 'button', 'aria-pressed': on ? 'true' : 'false',
      'aria-label': on ? 'Retirer des favoris' : 'Ajouter aux favoris', title: on ? 'Retirer des favoris' : 'Ajouter aux favoris',
      onclick: async () => {
        const cur = store.getSettings().favorites || [];
        await store.setSettings({ favorites: on ? cur.filter(k => k !== favKey) : [...cur, favKey] });
        toast(on ? 'Retiré des favoris' : 'Ajouté aux favoris');
      } }, icon('star', 18));
  }
  // Petite ligne au-dessus du titre : la rubrique (et son kanji), comme sur les intercalaires du classeur.
  const loc = currentLocation(); const rub = visibleRubriques().find(r => r.id === loc.rub);
  const kicker = rub ? h('span', { class: 'page-kicker', 'data-rub': rub.id }, KANJI[rub.id] ? h('span', { lang: 'ja', class: 'kicker-kanji', 'aria-hidden': 'true' }, `${KANJI[rub.id]} · `) : null, rub.titre) : null;
  return h('header', { class: 'page-head' },
    h('div', { class: 'page-title' }, kicker, h('h1', {}, title, star), subtitle ? h('p', { class: 'muted' }, subtitle) : null),
    actions.length ? h('div', { class: 'page-actions' }, actions) : null);
}

/** Onglets des sous-pages de la rubrique courante : sur tablette et téléphone seulement (sur grand écran, le menu de gauche fait déjà ce travail). */
export function subTabs() {
  const loc = currentLocation();
  const rub = visibleRubriques().find(r => r.id === loc.rub);
  if (!rub || rub.sous.length < 2) return null;
  const tab = (s) => h('a', { href: subHref(rub, s), class: `${loc.sub === s.id ? 'active' : ''} ${s.route ? '' : 'later'}`, 'aria-current': loc.sub === s.id ? 'page' : null }, s.titre);
  const groups = groupsOf(rub);
  if (groups.length < 2) return h('nav', { class: 'subtabs rub-tabs', 'data-rub': rub.id, 'aria-label': rub.titre }, rub.sous.map(tab));
  // Rubrique chargée : les groupes en premier niveau, puis les pages du groupe affiché.
  const cur = groups.find(g => g.sous.some(s => s.id === loc.sub)) || groups[0];
  return h('div', { class: 'subtabs-wrap rub-tabs', 'data-rub': rub.id },
    h('nav', { class: 'subtabs subtabs-groups', 'aria-label': `${rub.titre} : groupes`, 'data-testid': 'subtabs-groups' },
      groups.map(g => h('a', { href: subHref(rub, g.sous.find(s => s.route) || g.sous[0]), class: g === cur ? 'active' : '', 'aria-current': g === cur ? 'true' : null }, g.name))),
    cur.sous.length > 1 ? h('nav', { class: 'subtabs', 'aria-label': cur.name }, cur.sous.map(tab)) : null);
}

/** Rappel quand aucune classe n'est configurée. */
export function needClass() {
  const y = model.currentYear();
  const c = model.currentClass();
  if (c) return null;
  return h('div', { class: 'card notice' },
    h('h2', {}, y ? 'Aucune classe dans cette année' : 'Commencez par créer une année scolaire'),
    h('p', {}, y ? 'Créez votre classe (niveaux, binôme, service) pour pouvoir y inscrire des élèves.'
      : 'L’année contient les périodes ; la classe contient les niveaux et les élèves. Un préréglage zone C 2026-2027 est proposé.'),
    h('div', { class: 'row' },
      h('a', { class: 'btn btn-primary', href: y ? '#/reglages/classes' : '#/reglages/annees' }, y ? 'Créer une classe' : 'Créer une année'),
      h('a', { class: 'btn', href: '#/reglages/demo' }, 'Ou essayer avec des données fictives')));
}

export function demoBadge(rec) {
  return rec && rec.demo ? h('span', { class: 'badge badge-demo', title: 'Donnée fictive de démonstration' }, 'Démo') : null;
}

export function avatar(student, size = 40) {
  const el = h('span', { class: 'avatar', style: { width: `${size}px`, height: `${size}px`, fontSize: `${Math.round(size / 2.6)}px` } },
    ((student.firstName || '?')[0] + ((student.lastName || '')[0] || '')).toUpperCase());
  if (student.photoBlobId) {
    store.getBlob(student.photoBlobId).then(b => {
      if (!b) return;
      const url = URL.createObjectURL(b);
      el.replaceChildren(h('img', { src: url, alt: '', onload: () => URL.revokeObjectURL(url) }));
    });
  }
  return el;
}
