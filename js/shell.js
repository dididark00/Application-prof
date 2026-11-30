// Cadre de l'application : barre latérale, barre du haut, barre mobile.
import * as store from './store.js';
import * as model from './model.js';
import { h, icon, toast } from './ui.js';
import * as T from './timer.js';
import { visibleRubriques, subHref, currentLocation, parseHash, allPages, navigate, groupsOf, KANJI } from './router.js';

let opts = {};

// Petits kanji du menu, affichés seulement avec les ambiances japonaises (sakura, Kyoto, Kanagawa) : décoratifs, lus comme du texte caché.

export function renderShell(o) {
  opts = o;
  refreshChrome();
}

/** Nom affiché : « Neko » (l'ancien nom par défaut « Classeur » est remplacé ; un nom choisi dans les réglages est gardé). */
export const appName = (s) => (s.appName && s.appName !== 'Classeur' ? s.appName : 'Neko');

/** Menu : « onglets » (onglets de couleur à droite de la page, nouveau) ou « classique » (menu à gauche). */
export function navStyle() { return store.getSettings().navStyle === 'classique' ? 'classique' : 'onglets'; }

export function refreshChrome() {
  document.documentElement.dataset.nav = navStyle();
  renderSidebar();
  renderTopbar();
  renderBottom();
}

function hasDemo() { return store.all('class').some(c => c.demo) || store.all('student').some(s => s.demo); }

const NAV_OPEN_KEY = 'classeur.navGroups';
function navOpen() { try { return JSON.parse(localStorage.getItem(NAV_OPEN_KEY) || '{}'); } catch { return {}; } }
function setNavOpen(key, v) { try { const o = navOpen(); o[key] = v; localStorage.setItem(NAV_OPEN_KEY, JSON.stringify(o)); } catch { /* préférence non conservée */ } }

function renderTabs(side, s, loc, route, favs) {
  const tab = (attrs, ...kids) => h('a', { class: `nav-main nav-tab ${attrs.active ? 'active' : ''}`, href: attrs.href, 'data-rub': attrs.rub,
    'aria-current': attrs.active ? 'page' : null, 'data-kanji': KANJI[attrs.rub] || null, title: attrs.title || null }, ...kids);
  side.replaceChildren(...[
    h('nav', { class: 'nav-tabs', 'aria-label': 'Rubriques' }, visibleRubriques().map(r => {
      const first = r.sous.find(x => x.route) || r.sous[0];
      return tab({ rub: r.id, href: first ? subHref(r, first) : '#/', active: loc.rub === r.id && route.name !== 'reglages' }, h('span', {}, r.titre));
    })),
    h('div', { class: 'nav-tabs nav-tabs-end' },
      favs.length ? h('details', { class: 'nav-favs' },
        h('summary', { class: 'nav-main nav-tab nav-tab-ic', 'data-rub': 'favoris', 'aria-label': 'Favoris', title: 'Favoris' }, icon('star', 18)),
        h('div', { class: 'nav-favs-menu' }, h('p', { class: 'nav-label' }, 'Favoris'),
          favs.map(f => h('a', { class: `nav-sub ${location.hash === f.href ? 'active' : ''}`, href: f.href }, icon('star', 14), f.title)))) : null,
      h('a', { class: `nav-main nav-tab nav-tab-ic ${route.name === 'reglages' ? 'active' : ''}`, href: '#/reglages', 'data-rub': 'reglages', 'aria-label': 'Réglages', title: 'Réglages', 'aria-current': route.name === 'reglages' ? 'page' : null }, icon('settings', 18)),
      hasDemo() ? h('p', { class: 'demo-flag', title: 'Données fictives de démonstration présentes' }, 'Données fictives') : null),
  ].filter(Boolean));
}

function renderSidebar() {
  const s = store.getSettings();
  const loc = currentLocation();
  const route = parseHash();
  const pages = allPages();
  const favs = (s.favorites || []).map(k => pages.find(p => p.key === k)).filter(Boolean);
  const side = document.getElementById('sidebar');
  if (navStyle() === 'onglets') return renderTabs(side, s, loc, route, favs);
  side.replaceChildren(...[
    h('div', { class: 'brand' }, h('img', { class: 'brand-mark brand-neko', src: 'icons/icon-192.png', alt: '' }), h('span', {}, appName(s)), h('span', { class: 'brand-kanji', lang: 'ja', 'aria-hidden': 'true' }, '猫')),
    favs.length ? h('div', { class: 'nav-group' }, h('p', { class: 'nav-label' }, 'Favoris'),
      favs.map(f => h('a', { class: `nav-sub ${location.hash === f.href ? 'active' : ''}`, href: f.href }, icon('star', 14), f.title))) : null,
    h('nav', { class: 'nav-group' }, visibleRubriques().map(r => {
      const open = loc.rub === r.id;
      const first = r.sous[0];
      return h('div', { class: `nav-rub ${open ? 'open' : ''}` },
        h('a', { class: `nav-main ${open ? 'active' : ''}`, href: first ? subHref(r, first) : '#/' , 'aria-current': open ? 'true' : null, 'data-kanji': KANJI[r.id] || null }, icon(r.icone), r.titre),
        open ? h('div', { class: 'nav-subs' }, groupsOf(r).map(g => {
          const links = g.sous.map(sub => h('a', { class: `nav-sub ${loc.sub === sub.id ? 'active' : ''} ${sub.route ? '' : 'later'}`, href: subHref(r, sub), 'aria-current': loc.sub === sub.id ? 'page' : null },
            sub.titre, sub.route ? null : h('span', { class: 'later-tag', title: `Prévu à l’étape ${sub.etape}` }, `ét. ${sub.etape}`)));
          if (!g.name) return links;
          const here = g.sous.some(x => x.id === loc.sub);
          const key = `${r.id}|${g.name}`;
          const isOpen = here || navOpen()[key] === true;
          return h('div', { class: `nav-grp ${isOpen ? 'open' : ''}`, 'data-testid': 'nav-grp' },
            here ? h('p', { class: 'nav-grp-head here' }, h('span', {}, g.name))
              : h('button', { type: 'button', class: 'nav-grp-head', 'aria-expanded': String(isOpen), onclick: () => { setNavOpen(key, !isOpen); renderSidebar(); } },
                h('span', {}, g.name), h('span', { class: 'nav-grp-n', 'aria-hidden': 'true' }, isOpen ? '▾' : `${g.sous.length} ▸`)),
            isOpen ? h('div', { class: 'nav-grp-links' }, links) : null);
        })) : null);
    })),
    h('div', { class: 'nav-bottom' },
      h('a', { class: `nav-main ${route.name === 'reglages' ? 'active' : ''}`, href: '#/reglages', 'data-kanji': KANJI.reglages }, icon('settings'), 'Réglages'),
      hasDemo() ? h('p', { class: 'demo-flag' }, 'Données fictives de démonstration présentes') : null),
  ].filter(Boolean));
}

function saveIndicator() {
  const st = store.getSaveState();
  const map = {
    saved: ['ok', 'check', 'Enregistré sur cet appareil'],
    saving: ['pending', 'clock', 'Enregistrement…'],
    error: ['err', 'x', 'Erreur d’enregistrement'],
  };
  const [cls, ic, label] = map[st.status] || map.saved;
  return h('a', { class: `save-state save-${cls}`, href: '#/reglages/sauvegarde', title: st.error ? `${label} : ${st.error}` : `${label}. Ce n’est pas une sauvegarde en ligne : exportez régulièrement une sauvegarde.`, 'data-testid': 'save-state' },
    icon(ic, 14), h('span', { class: 'save-label' }, label));
}

function renderTopbar() {
  const s = store.getSettings();
  const years = model.years();
  const y = model.currentYear();
  // Un remplacement terminé n'encombre plus le choix de classe (Organisation › Remplacements pour le rouvrir).
  const classes = y ? model.classesOfYear(y.id).filter(c => !c.missionEnded || c.id === s.currentClassId) : [];
  const top = document.getElementById('topbar');

  // Sur téléphone, le choix de l'année ne s'affiche que s'il y a vraiment le choix (sinon : Réglages › Années).
  const oneYear = years.filter(x => !x.archived).length <= 1 && !(y && y.archived);
  const yearSel = h('select', { class: `sel ${oneYear ? 'hide-mobile' : ''}`, 'aria-label': 'Année scolaire', 'data-testid': 'year-select',
    onchange: (e) => store.setSettings({ currentYearId: e.target.value || null, currentClassId: null }) },
    years.length ? years.map(x => h('option', { value: x.id, selected: y && x.id === y.id }, x.label + (x.archived ? ' (archivée)' : ''))) : h('option', { value: '' }, 'Aucune année'));
  const classSel = h('select', { class: 'sel', 'aria-label': 'Classe', 'data-testid': 'class-select',
    onchange: (e) => store.setSettings({ currentClassId: e.target.value || null }) },
    classes.length ? classes.map(c => h('option', { value: c.id, selected: c.id === s.currentClassId }, c.name + (c.demo && !/démo/i.test(c.name) ? ' · démo' : ''))) : h('option', { value: '' }, 'Aucune classe'));

  const searchInput = h('input', { type: 'search', name: 'q', placeholder: 'Rechercher une page, un élève, une séance…', 'aria-label': 'Recherche globale', value: parseHash().name === 'recherche' ? (parseHash().query.q || '') : '' });
  const searchForm = h('form', { class: 'search-form', role: 'search', onsubmit: (e) => { e.preventDefault(); navigate(`#/recherche?q=${encodeURIComponent(searchInput.value.trim())}`); } },
    icon('search', 16), searchInput);

  const undoBtn = h('button', { class: 'icon-btn', type: 'button', disabled: !store.canUndo(), 'data-testid': 'undo',
    title: store.canUndo() ? `Annuler : ${store.lastUndoLabel()}` : 'Rien à annuler', 'aria-label': 'Annuler la dernière modification',
    onclick: async () => { const l = await store.undo(); if (l) toast(`Annulé : ${l}`); } }, icon('undo'));

  top.replaceChildren(
    h('a', { class: 'mobile-brand', href: '#/aujourdhui' }, h('img', { class: 'brand-neko', src: 'icons/icon-192.png', alt: '' }), appName(s), h('span', { class: 'brand-kanji', lang: 'ja', 'aria-hidden': 'true' }, '猫')),
    h('div', { class: 'top-left' }, h('div', { class: 'selectors' }, yearSel, classSel)),
    searchForm,
    h('div', { class: 'top-right' },
      h('a', { class: 'icon-btn mobile-only', href: '#/recherche', 'aria-label': 'Rechercher' }, icon('search')),
      saveIndicator(),
      h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Timer', title: 'Timer (le compte continue quand on change de page)', 'data-testid': 'timer-toggle', onclick: () => (T.getState().open ? T.recenter() : T.open()) }, icon('clock')),
      undoBtn,
      h('button', { class: 'btn btn-primary btn-add', type: 'button', 'data-testid': 'quick-add', onclick: () => opts.onQuickAdd() }, icon('plus', 18), h('span', { class: 'add-label' }, 'Ajouter'))),
  );
}

function renderBottom() {
  const loc = currentLocation();
  const route = parseHash();
  const prep = visibleRubriques().find(r => r.id === 'preparer');
  const prepFirst = prep && (prep.sous.find(x => x.route) || prep.sous[0]);
  const items = [
    { href: '#/aujourdhui', label: 'Aujourd’hui', ic: 'sun', rub: 'aujourdhui', active: loc.rub === 'aujourdhui' },
    navStyle() === 'onglets' && prepFirst ? { href: subHref(prep, prepFirst), label: 'Préparer', ic: 'book', rub: 'preparer', active: loc.rub === 'preparer' } : null,
    { href: '#/cahier', label: 'Planifier', ic: 'calendar', rub: 'planifier', active: loc.rub === 'planifier' },
    { href: '#/eleves', label: 'Ma classe', ic: 'users', rub: 'classe', active: loc.rub === 'classe' },
    { href: '#/plus', label: 'Plus', ic: 'menu', rub: 'plus', active: !['aujourdhui', 'planifier', 'classe', ...(navStyle() === 'onglets' ? ['preparer'] : [])].includes(loc.rub) || route.name === 'plus' },
  ].filter(Boolean);
  document.getElementById('bottomnav').replaceChildren(...items.map(i =>
    h('a', { href: i.href, class: i.active ? 'active' : '', 'data-rub': i.rub, 'aria-current': i.active ? 'page' : null }, icon(i.ic), h('span', {}, i.label))));
}
