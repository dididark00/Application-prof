import * as store from '../store.js';
import * as model from '../model.js';
import * as Theme from '../theme.js';
import { SKY_MODES, skyMode, SEASON_MODES, seasonMode } from '../sky.js';
import * as LB from '../labels.js';
import * as FO from '../fonts.js';
import * as backup from '../backup.js';
import * as demo from '../demo.js';
import * as P from '../pedago.js';
import * as E from '../eleve.js';
import * as C from '../confidential.js';
import * as V from '../vie.js';
import { ROADMAP, STATUTS, RUBRIQUES } from '../roadmap.js';
import { safeUrl } from '../ui.js';
import { h, icon, toast, modal, confirmDialog, field, formData, download, pickFiles, formatSize, badge, emptyState } from '../ui.js';
import { pageHeader, demoBadge } from '../components.js';
import { synchroTab } from './synchro.js';
import { archiveDialog, openArchiveDialog } from './archives.js';

const TABS = [
  ['general', 'Général'],
  ['annees', 'Années et périodes'],
  ['classes', 'Classes'],
  ['modules', 'Modules et mode léger'],
  ['charte', 'Charte visuelle'],
  ['sauvegarde', 'Sauvegarde'],
  ['synchro', 'Synchronisation (Nuage)'],
  ['rappels', 'Rappels et agenda'],
  ['connexions', 'Connexions'],
  ['historique', 'Historique'],
  ['corbeille', 'Corbeille'],
  ['documents', 'Documents et confidentialité'],
  ['reprise', 'Reprise d\u2019année'],
  ['demo', 'Démonstration'],
  ['feuille', 'Feuille de route'],
];

export async function render({ params }) {
  const tab = TABS.some(t => t[0] === params[0]) ? params[0] : 'general';
  const content = await ({ general, annees, classes, modules, charte: charteTab, sauvegarde, synchro: synchroTab, rappels: rappelsTab, connexions, historique, corbeille, demo: demoTab, feuille, reprise, documents })[tab]();
  return h('div', { class: 'page' },
    pageHeader('Réglages', { favKey: 'reglages' }),
    h('nav', { class: 'subtabs', 'aria-label': 'Réglages' }, TABS.map(([id, label]) =>
      h('a', { href: `#/reglages/${id}`, class: id === tab ? 'active' : '', 'aria-current': id === tab ? 'page' : null }, label))),
    content);
}

// ───────── Général
function general() {
  const s = store.getSettings();
  const form = h('form', { class: 'card form', onsubmit: async (e) => {
    e.preventDefault();
    const d = formData(form);
    const parsed = model.parseSubjectsText(d.subjects); const subjects = parsed.names;
    const web = d.webmailUrl.trim() ? safeUrl(/^https?:/i.test(d.webmailUrl.trim()) ? d.webmailUrl.trim() : `https://${d.webmailUrl.trim()}`) : '';
    if (d.webmailUrl.trim() && !web) { toast('Adresse de la messagerie invalide', { kind: 'error' }); return; }
    await store.setSettings({ appName: d.appName || 'Neko', userName: d.userName, printStyle: d.printStyle || 'couleur', dashTitle: (d.dashTitle || '').trim(), subjects: subjects.length ? subjects : null, subjectDomains: subjects.length ? parsed.domains : null, academicMail: d.academicMail.trim(), webmailUrl: web || '' });
    toast('Réglages enregistrés');
  } },
    h('h2', {}, 'Identité'),
    field('Nom de l’application', h('input', { name: 'appName', value: s.appName, maxlength: 40 }), 'Nom provisoire, modifiable à tout moment.'),
    field('Votre prénom (auteur des modifications)', h('input', { name: 'userName', value: s.userName, maxlength: 60 }), 'Apparaît dans l’historique des modifications et dans la répartition avec la binôme.'),
    field('Style des impressions', h('select', { name: 'printStyle', 'data-testid': 'print-style' }, [['couleur', 'Coloré (tableaux bleus, d’après vos modèles)'], ['classeur', 'Couleurs de Neko (rose et lilas, comme l’appli)'], ['sobre', 'Sobre (noir et blanc)']].map(([v, l]) => h('option', { value: v, selected: (s.printStyle || 'couleur') === v }, l))), 'Fiches de séance et de séquence, programmations, progressions, cahier journal…'),
    field('Titre de la page d’accueil', h('input', { name: 'dashTitle', value: s.dashTitle || '', placeholder: 'Mon espace enseignante', maxlength: 60 })),
    h('h2', {}, 'Aide et tutoriel'),
    h('label', { class: 'inline' }, h('input', { type: 'checkbox', checked: s.tips !== false, 'data-testid': 'tips-toggle', onchange: (e) => store.setSettings({ tips: e.target.checked, ...(e.target.checked ? { tipsDismissed: [] } : {}) }) }), 'Afficher une astuce en haut de chaque page (pour apprendre à utiliser l’application)'),
    h('div', { class: 'row' }, h('button', { class: 'btn', type: 'button', 'data-testid': 'tour-start', onclick: () => import('../tuto.js').then(T => T.startTour()) }, 'Lancer la visite guidée'),
      h('span', { class: 'muted small' }, 'Une page après l’autre, les grandes fonctions en 13 étapes.')),
    h('p', { class: 'small' }, h('a', { href: 'https://github.com/dididark00/Application-prof/blob/main/GUIDE_AVENIR.md', target: '_blank', rel: 'noopener', 'data-testid': 'guide-avenir' }, 'Guide « Faire vivre Neko »'),
      ' : sauvegarder, adapter les listes soi-même (LSU, ceintures, déroulés…), et faire modifier l’appli un jour sans dépendre de personne.'),
    h('h2', {}, 'Messagerie académique'),
    h('p', { class: 'muted small' }, 'L’application ne se connecte pas à votre messagerie et ne demande aucun mot de passe : elle prépare le message, le copie et ouvre votre messagerie en ligne, où vous le collez et l’envoyez.'),
    h('div', { class: 'grid-2' },
      field('Mon adresse académique', h('input', { name: 'academicMail', type: 'email', value: s.academicMail || '', placeholder: 'prenom.nom@ac-….fr', 'data-testid': 'academic-mail' })),
      field('Adresse de ma messagerie en ligne', h('input', { name: 'webmailUrl', value: s.webmailUrl || '', placeholder: 'https://messagerie.ac-….fr', 'data-testid': 'webmail-url' }),
        h('span', {}, 'Académie de Versailles : ', h('button', { class: 'linklike', type: 'button', 'data-testid': 'webmail-versailles', onclick: (e) => { e.target.closest('form').webmailUrl.value = 'https://messagerie.ac-versailles.fr/'; } }, 'messagerie.ac-versailles.fr'), ' (adresse indiquée par l’académie).'))),
    h('h2', {}, 'Disciplines'),
    h('p', { class: 'muted small' }, 'Une discipline par ligne. Ses domaines (sous-disciplines) après « : », séparés par « ; ». Exemple : Mathématiques : Nombres et calculs ; Grandeurs et mesures. Les domaines sont proposés dans les fiches, séquences, progressions et programmations.'),
    h('div', { class: 'row wrap' }, h('button', { class: 'btn btn-small', type: 'button', 'data-testid': 'subjects-official', onclick: (e) => { const ta = e.target.closest('form').subjects; const before = ta.value; ta.value = model.mergeOfficial(ta.value); toast(before === ta.value ? 'Rien à ajouter : tout y est déjà.' : 'Disciplines et domaines du cycle 2 ajoutés. Vérifiez puis « Enregistrer ».'); } }, 'Compléter avec le cycle 2 (programmes 2026)'),
      h('span', { class: 'muted small' }, 'Ajoute ce qui manque (Histoire-géographie, Sciences et technologie, domaines complémentaires…) sans rien retirer.')),
    field('Disciplines et domaines', h('textarea', { name: 'subjects', rows: 12, 'data-testid': 'subjects' }, model.subjectsText()), 'Utilisées dans l’emploi du temps, les programmations, les fiches et les fichiers. Renommer une discipline ne modifie pas les fiches existantes.'),
    h('div', { class: 'row' }, h('button', { class: 'btn btn-primary', type: 'submit' }, 'Enregistrer')));
  return h('div', { class: 'stack' }, appearance(), anneeCard(), form, deroulesCard(),
    h('div', { class: 'card' }, h('h2', {}, 'À propos'),
      h('p', {}, `Version ${backup.APP_VERSION} — étapes 1 à 5 réalisées. Les données sont enregistrées dans ce navigateur, sur cet appareil.`),
      h('p', { class: 'small muted', 'data-testid': 'copyright' }, '© athenarc — tous droits réservés. Le code de Neko n’est pas libre : il ne peut être copié, modifié ou réutilisé sans autorisation. Les polices, cartes, programmes officiels et frises fournis gardent leur propre licence.'),
      h('p', { class: 'muted' }, 'Service, binôme et niveaux se règlent dans l’onglet Classes. Calendrier et périodes dans Années et périodes.')));
}

// Cette année : outils PES et binôme, à éteindre l'année suivante (rien n'est effacé).
function anneeCard() {
  const y = model.currentYear(); if (!y) return null;
  const cls = model.currentClass();
  return h('section', { class: 'card', 'data-testid': 'annee-card' }, h('h2', {}, `Cette année (${y.label})`),
    h('label', { class: 'inline' }, h('input', { type: 'checkbox', checked: model.isPES(y), 'data-testid': 'annee-pes', onchange: async (e) => {
      await store.update(y.id, { pes: e.target.checked }, e.target.checked ? 'Année de PES' : 'Outils PES masqués'); toast(e.target.checked ? 'Outils PES affichés' : 'Outils PES masqués (rien n’est effacé)');
    } }), 'Je suis professeure stagiaire (PES) : page « PES et visites », carnet de réflexion après les séances'),
    h('p', { class: 'small' }, cls ? (model.hasBinome(cls) ? `Binôme : oui pour ${cls.name} (transmissions, jours de la binôme). ` : `Binôme : non pour ${cls.name}. `) : '',
      cls ? h('a', { href: '#/reglages/classes' }, 'Changer dans Réglages › Classes') : null),
    h('p', { class: 'small muted' }, 'L’année prochaine : en créant la nouvelle année, la case PES est décochée ; le binôme se règle classe par classe. Les données de cette année restent consultables.'),
    h('label', { class: 'inline' }, h('input', { type: 'checkbox', checked: !store.getSettings().revisions?.off, 'data-testid': 'set-revisions', onchange: (e) => store.setSettings({ revisions: { ...(store.getSettings().revisions || {}), off: !e.target.checked } }) }),
      'Révisions espacées sur « Aujourd’hui » (J+1, J+7, J+30 d’après le cahier journal)'),
    h('label', { class: 'inline' }, h('input', { type: 'checkbox', checked: !store.getSettings().calculMental?.off, 'data-testid': 'set-calcul', onchange: (e) => store.setSettings({ calculMental: { off: !e.target.checked } }) }),
      'Calcul mental du jour sur « Aujourd’hui »'),
    h('label', { class: 'inline' }, h('input', { type: 'checkbox', checked: !store.getSettings().forgotten?.off, 'data-testid': 'set-forgotten', onchange: (e) => store.setSettings({ forgotten: { off: !e.target.checked } }) }),
      '« À observer aujourd’hui » : 3 élèves notés le moins récemment'));
}

// Déroulés par discipline : phases nommées autrement selon la discipline (le modèle de fiche ne change pas)
function deroulesCard() {
  const box = h('section', { class: 'card', 'data-testid': 'deroules' });
  const draw = () => box.replaceChildren(h('h2', {}, 'Déroulés des fiches par discipline'),
    h('p', { class: 'small muted' }, 'Les phases d’une nouvelle fiche prennent les noms du déroulé de sa discipline. Pour changer un déroulé : préparez les phases sur une fiche, puis « Enregistrer comme déroulé ». Le modèle de fiche reste le même pour toutes les disciplines.'),
    h('ul', { class: 'plain stack-sm' }, model.subjects().map(sub => { const d = P.derouleOf(sub); if (!d) return null;
      return h('li', { 'data-testid': 'deroule-row' }, h('strong', {}, sub), d.own ? ' (le vôtre) : ' : ' (proposé) : ', d.steps.map(x => x.title || P.PHASE_KINDS[x.kind]?.label).join(' → '), ' ',
        d.own ? h('button', { class: 'btn btn-link small', type: 'button', 'data-testid': 'deroule-forget', onclick: async () => { await P.saveDeroule(sub, null); toast(P.proposedDeroule(sub) ? `${sub} : déroulé proposé rétabli` : `${sub} : phases habituelles`); draw(); } }, P.proposedDeroule(sub) ? 'Revenir au déroulé proposé' : 'Oublier') : null); })),
    h('p', { class: 'small muted' }, 'Les autres disciplines gardent les phases habituelles (mise en route, recherche, mise en commun, entraînement, bilan).'));
  draw(); return box;
}

function appearance() {
  const t = Theme.current();
  const c = { ...Theme.DEFAULT_CUSTOM, ...(t.custom || {}) };
  const custom = (key, label, help) => field(label, h('input', { type: 'color', value: c[key], 'data-testid': `custom-${key}`,
    oninput: (e) => { c[key] = e.target.value; Theme.apply({ ...Theme.current(), name: 'perso', custom: { ...c } }); },
    onchange: () => Theme.set({ name: 'perso', custom: { ...c } }) }), help);
  return h('div', { class: 'card form', 'data-testid': 'appearance' },
    h('h2', {}, 'Apparence'),
    field('Ciel derrière les pages', h('select', { 'data-testid': 'sky-mode', onchange: (e) => store.setSettings({ sky: e.target.value }).then(() => { Theme.apply(); toast('Ciel : ' + SKY_MODES.find(x => x[0] === e.target.value)[1]); }) },
      SKY_MODES.map(([v, l]) => h('option', { value: v, selected: skyMode() === v }, l))),
      'Avec « Holographique · sakura » et « Nuit de Kyoto » : le jour, un ciel pastel avec des étoiles nacrées ; le soir, étoiles qui scintillent, étoiles filantes, lune et ombre de Tokyo derrière les pages. Fixe si l’appareil demande moins d’animations ; jamais imprimé.'),
    field('Décor de saison', h('select', { 'data-testid': 'sky-season', onchange: (e) => store.setSettings({ skySeason: e.target.value }).then(() => { Theme.apply(); toast('Décor : ' + SEASON_MODES.find(x => x[0] === e.target.value)[1]); }) },
      SEASON_MODES.map(([v, l]) => h('option', { value: v, selected: seasonMode() === v }, l))),
      'Neige de décembre à février, pétales au printemps, lucioles en été, feuilles en automne — par-dessus le ciel.'),
    field('Mode sombre', h('select', { 'data-testid': 'theme-mode', onchange: (e) => Theme.set({ mode: e.target.value }) }, Theme.MODES.map(([v, l]) => h('option', { value: v, selected: t.mode === v }, l))), 'Le soir, l’application passe dans la version sombre du même thème. Impressions, projection et diaporamas restent sur fond blanc.'),
    h('div', { class: 'theme-grid', role: 'radiogroup', 'aria-label': 'Couleurs' }, Theme.THEMES.map(([id, label, sw]) =>
      h('button', { type: 'button', role: 'radio', 'aria-checked': String(t.name === id), class: `theme-choice${t.name === id ? ' on' : ''}`, 'data-testid': `theme-${id}`, onclick: () => Theme.set({ name: id, custom: id === 'perso' ? c : t.custom }) },
        h('span', { class: 'theme-swatches' }, (sw || [c.fond, c.accent, c.menu]).map(col => h('span', { style: { background: col } }))), label))),
    Theme.AMBIANCES.includes(t.name) ? h('p', { class: 'muted small', 'data-testid': 'ambiance-hint' }, t.name === 'sakura' ? 'Holographique le jour ; avec « Automatique le soir », l’appli passe en nuit de Kyoto à partir de 19 h.' : t.name === 'kyoto' ? 'Nuit de Kyoto reste sombre toute la journée.' : 'Sirène : claire le jour, fonds marins le soir (selon le mode sombre choisi).') : null,
    t.name === 'perso' ? h('div', { class: 'grid-3', 'data-testid': 'custom-colors' },
      custom('accent', 'Couleur principale', 'Boutons, liens, titres actifs. Assombrie automatiquement si besoin pour rester lisible.'),
      custom('menu', 'Couleur du menu actif'),
      custom('fond', 'Couleur du fond')) : h('p', { class: 'muted small' }, 'Choisissez « Mes couleurs » pour composer votre propre thème.'),
    field('Menu', h('select', { 'data-testid': 'nav-style', onchange: (e) => store.setSettings({ navStyle: e.target.value }).then(() => toast(e.target.value === 'classique' ? 'Menu à gauche' : 'Onglets de couleur')) },
      [['onglets', 'Onglets de couleur à droite (nouveau)'], ['classique', 'Menu à gauche (classique)']].map(([v, l]) => h('option', { value: v, selected: (store.getSettings().navStyle === 'classique' ? 'classique' : 'onglets') === v }, l))),
      'Les onglets de couleur rangent les rubriques comme les intercalaires d’un classeur ; les pages de la rubrique s’affichent en haut de chaque page.'));
}

// ───────── Charte visuelle (étiquettes, affichages)
function charteTab() {
  const c = LB.charte();
  const save = (patch, label) => store.setSettings({ charte: { ...LB.charte(), ...patch } }).then(() => toast(label || 'Charte enregistrée'));
  const fonts = FO.available();
  const sample = LB.S('svg', { viewBox: '0 0 105 74', width: '105mm', height: '74mm', class: 'charte-sample' });
  LB.drawLabel(sample, { line1: 'Exemple', line2: 'Ma classe', emblem: { kind: 'symbol', key: 'etoile' } }, 105, 74, {});
  return h('div', { class: 'stack' }, h('div', { class: 'card form', 'data-testid': 'charte' },
    h('h2', {}, 'Charte visuelle'),
    h('p', { class: 'muted small' }, 'Utilisée par défaut pour les étiquettes, affichages, titres et cartes d’ateliers. Chaque série peut ensuite être ajustée.'),
    h('div', { class: 'grid-2' },
      field('Police principale', h('select', { 'data-testid': 'charte-font', onchange: (e) => save({ font: e.target.value }) }, fonts.map(([v, l]) => h('option', { value: v, selected: c.font === v }, l)))),
      field('Bordure', h('select', { onchange: (e) => save({ border: e.target.value }) }, LB.BORDERS.map(([v, l]) => h('option', { value: v, selected: c.border === v }, l))))),
    field('Couleurs de la charte', h('div', { class: 'row' }, c.colors.map((col, i) => h('input', { type: 'color', value: col, 'aria-label': `Couleur ${i + 1}`, 'data-testid': 'charte-color', onchange: (e) => save({ colors: c.colors.map((x, j) => (j === i ? e.target.value : x)) }) })))),
    field('Épaisseur de la bordure (mm)', h('input', { type: 'number', min: 0.2, max: 4, step: 0.1, value: c.borderWidth, onchange: (e) => save({ borderWidth: Number(e.target.value) || 1 }) })),
    h('div', { class: 'charte-preview' }, sample),
    h('p', {}, h('a', { class: 'btn btn-small', href: '#/etiquettes' }, 'Ouvrir le générateur d’étiquettes'))));
}

// ───────── Années
function annees() {
  const ys = model.years();
  return h('div', { class: 'stack' },
    h('div', { class: 'row' }, h('button', { class: 'btn btn-primary', type: 'button', onclick: () => yearDialog(null) }, icon('plus', 16), 'Nouvelle année scolaire'),
      h('button', { class: 'btn', type: 'button', 'data-testid': 'archive-consult', onclick: () => openArchiveDialog() }, 'Consulter une archive')),
    h('p', { class: 'muted small' }, 'Fin d’année : « Archiver » range l’année de côté (elle reste consultable ici). Pour libérer la place, « Archiver dans un fichier » enregistre toute l’année dans un fichier vérifié, puis la retire de l’appareil.'),
    ys.length ? ys.map(y => h('div', { class: 'card', 'data-testid': 'year-card' },
      h('div', { class: 'card-head' },
        h('h2', {}, y.label, ' ', demoBadge(y), y.archived ? badge('Archivée', 'muted') : null, y.zone ? badge(`Zone ${y.zone}`) : null),
        h('div', { class: 'row' },
          h('button', { class: 'btn', type: 'button', onclick: () => yearDialog(y) }, icon('edit', 16), 'Modifier'),
          h('button', { class: 'btn', type: 'button', onclick: async () => {
            await store.update(y.id, { archived: !y.archived }, y.archived ? 'Désarchivage d’une année' : 'Archivage d’une année');
          } }, y.archived ? 'Désarchiver' : 'Archiver'),
          y.archived ? h('button', { class: 'btn', type: 'button', 'data-testid': 'archive-file', onclick: () => archiveDialog(y) }, icon('download', 16), 'Archiver dans un fichier…') : null,
          h('button', { class: 'btn btn-ghost-danger', type: 'button', onclick: async () => {
            const n = model.classesOfYear(y.id).length;
            if (!await confirmDialog('Mettre l’année à la corbeille ?', `${y.label}${n ? ` contient ${n} classe(s), qui resteront dans la base mais ne seront plus accessibles depuis le sélecteur.` : ''} Vous pourrez la restaurer depuis la corbeille.`, { confirmLabel: 'Mettre à la corbeille', danger: true })) return;
            await store.remove(y.id, `Année ${y.label} mise à la corbeille`);
            toast('Année mise à la corbeille', { action: 'Annuler', onAction: () => store.undo() });
          } }, icon('trash', 16)))),
      h('p', { class: 'muted' }, `Du ${model.frDate(y.start)} au ${model.frDate(y.end)}`, y.source ? ` · Calendrier : ${y.source}` : ''),
      h('table', { class: 'table' }, h('thead', {}, h('tr', {}, h('th', {}, 'Période'), h('th', {}, 'Début'), h('th', {}, 'Fin'))),
        h('tbody', {}, (y.periods || []).map(p => h('tr', {}, h('td', {}, p.name), h('td', {}, model.frDate(p.start)), h('td', {}, model.frDate(p.end)))))),
      (y.noSchoolDays || []).length ? h('p', { class: 'muted' }, 'Jours sans classe : ', y.noSchoolDays.map(d => `${model.frDate(d.date)} (${d.label})`).join(', ')) : null,
    )) : emptyState('Aucune année scolaire', 'Créez votre première année. Un préréglage du calendrier officiel 2026-2027 (zone C) est disponible.'));
}

function yearDialog(year) {
  const editing = !!year;
  const preset = model.PRESETS['zoneC-2026-2027'];
  let periods = editing ? structuredClone(year.periods || []) : [];
  const presetSel = h('select', { name: 'preset' },
    h('option', { value: 'zoneC-2026-2027' }, 'Calendrier officiel 2026-2027 — zone C (Créteil, Paris, Versailles…)'),
    h('option', { value: '' }, 'Saisie manuelle'));
  const label = h('input', { name: 'label', required: true, value: editing ? year.label : preset.label });
  const start = h('input', { name: 'start', type: 'date', required: true, value: editing ? year.start : preset.start });
  const end = h('input', { name: 'end', type: 'date', required: true, value: editing ? year.end : preset.end });
  const tbody = h('tbody');
  const errors = h('div', { class: 'form-errors', role: 'alert' });

  const drawPeriods = () => {
    tbody.replaceChildren(...periods.map((p, i) => h('tr', {},
      h('td', {}, h('input', { value: p.name, 'aria-label': 'Nom de la période', oninput: (e) => { p.name = e.target.value; } })),
      h('td', {}, h('input', { type: 'date', value: p.start, 'aria-label': 'Début', oninput: (e) => { p.start = e.target.value; } })),
      h('td', {}, h('input', { type: 'date', value: p.end, 'aria-label': 'Fin', oninput: (e) => { p.end = e.target.value; } })),
      h('td', {}, h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Retirer la période', onclick: () => { periods.splice(i, 1); drawPeriods(); } }, icon('x', 16))))));
  };
  const applyPreset = () => {
    if (presetSel.value) {
      label.value = preset.label; start.value = preset.start; end.value = preset.end;
      periods = preset.periods.map(p => ({ ...p, id: store.uid() }));
    } else {
      periods = [1, 2, 3, 4, 5].map(n => ({ id: store.uid(), name: `Période ${n}`, start: '', end: '' }));
    }
    drawPeriods();
  };
  presetSel.addEventListener('change', applyPreset);
  if (!editing) applyPreset(); else drawPeriods();

  const pesBox = h('input', { type: 'checkbox', checked: editing ? model.isPES(year) : false, 'data-testid': 'year-pes' });
  const body = h('div', { class: 'form' },
    editing ? null : field('Point de départ', presetSel, 'Dates issues de service-public.gouv.fr (consulté le 19/10/2026). Vérifiez-les et modifiez-les si besoin.'),
    h('div', { class: 'grid-3' }, field('Nom', label), field('Début', start), field('Fin', end)),
    h('label', { class: 'inline' }, pesBox, 'Cette année, je suis professeure stagiaire (PES) : page « PES et visites » et carnet de réflexion'),
    h('h3', {}, 'Périodes'),
    h('table', { class: 'table table-edit' }, h('thead', {}, h('tr', {}, h('th', {}, 'Nom'), h('th', {}, 'Début'), h('th', {}, 'Fin'), h('th', {}, ''))), tbody),
    h('button', { class: 'btn', type: 'button', onclick: () => { periods.push({ id: store.uid(), name: `Période ${periods.length + 1}`, start: '', end: '' }); drawPeriods(); } }, icon('plus', 16), 'Ajouter une période'),
    errors);

  modal({ title: editing ? `Modifier ${year.label}` : 'Nouvelle année scolaire', body, wide: true, actions: [
    { label: 'Annuler' },
    { label: 'Enregistrer', primary: true, onClick: async () => {
      const errs = validateYear(label.value.trim(), start.value, end.value, periods);
      if (errs.length) { errors.replaceChildren(...errs.map(e => h('p', {}, e))); return false; }
      const data = { label: label.value.trim(), start: start.value, end: end.value, pes: pesBox.checked, periods: periods.map(p => ({ ...p, name: p.name.trim() })) };
      if (editing) await store.update(year.id, data, `Modification de l’année ${data.label}`);
      else {
        if (presetSel.value) Object.assign(data, { zone: preset.zone, source: preset.source, noSchoolDays: preset.noSchoolDays });
        const y = await store.create('year', data, `Création de l’année ${data.label}`);
        await store.setSettings({ currentYearId: y.id, currentClassId: null });
      }
      toast('Année enregistrée');
    } }] });
}

export function validateYear(label, start, end, periods) {
  const errs = [];
  if (!label) errs.push('Le nom de l’année est obligatoire.');
  if (!start || !end) errs.push('Les dates de début et de fin sont obligatoires.');
  else if (start > end) errs.push('La date de fin doit suivre la date de début.');
  const ps = periods.slice().sort((a, b) => (a.start || '').localeCompare(b.start || ''));
  ps.forEach((p) => {
    if (!p.name.trim()) errs.push('Chaque période doit avoir un nom.');
    if (!p.start || !p.end) errs.push(`${p.name || 'Une période'} : dates manquantes.`);
    else {
      if (p.start > p.end) errs.push(`${p.name} : la fin précède le début.`);
      if (start && end && (p.start < start || p.end > end)) errs.push(`${p.name} : en dehors des dates de l’année.`);
    }
  });
  for (let i = 1; i < ps.length; i++) if (ps[i].start && ps[i - 1].end && ps[i].start <= ps[i - 1].end) errs.push(`${ps[i - 1].name} et ${ps[i].name} se chevauchent.`);
  return [...new Set(errs)];
}

// ───────── Classes
function classes() {
  const y = model.currentYear();
  if (!y) return emptyState('Aucune année sélectionnée', 'Créez d’abord une année scolaire.', h('a', { class: 'btn btn-primary', href: '#/reglages/annees' }, 'Créer une année'));
  const cs = model.classesOfYear(y.id);
  return h('div', { class: 'stack' },
    h('p', { class: 'muted' }, `Classes de l’année ${y.label}.`),
    h('div', { class: 'row' }, h('button', { class: 'btn btn-primary', type: 'button', onclick: () => classDialog(null, y) }, icon('plus', 16), 'Nouvelle classe')),
    cs.length ? cs.map(c => {
      const n = model.studentsOfClass(c.id).length;
      return h('div', { class: 'card', 'data-testid': 'class-card' },
        h('div', { class: 'card-head' }, h('h2', {}, c.name, ' ', demoBadge(c)),
          h('div', { class: 'row' },
            h('button', { class: 'btn', type: 'button', onclick: () => classDialog(c, y) }, icon('edit', 16), 'Modifier'),
            h('button', { class: 'btn btn-ghost-danger', type: 'button', 'aria-label': 'Mettre la classe à la corbeille', onclick: async () => {
              if (!await confirmDialog('Mettre la classe à la corbeille ?', `${c.name} (${n} élève(s) inscrit(s)). Les élèves et leurs inscriptions sont conservés ; vous pourrez restaurer la classe depuis la corbeille.`, { confirmLabel: 'Mettre à la corbeille', danger: true })) return;
              await store.remove(c.id, `Classe ${c.name} mise à la corbeille`);
              toast('Classe mise à la corbeille', { action: 'Annuler', onAction: () => store.undo() });
            } }, icon('trash', 16)))),
        h('dl', { class: 'dl' },
          c.dispositif ? [h('dt', {}, 'Type'), h('dd', {}, model.dispositifLabel(c))] : null,
          h('dt', {}, c.dispositif ? 'Niveaux de référence' : 'Niveaux'), h('dd', {}, (c.levels || []).join(', ') || '—', ' · ', model.cycleLabel(c.levels)),
          h('dt', {}, 'École'), h('dd', {}, c.school || '—'),
          h('dt', {}, 'Service'), h('dd', {}, [c.service?.type, c.service?.detail].filter(Boolean).join(' — ') || '—'),
          h('dt', {}, 'Binôme'), h('dd', {}, model.hasBinome(c) ? [c.binome?.name, c.binome?.detail].filter(Boolean).join(' — ') || 'oui' : 'non (classe à moi seule)'),
          h('dt', {}, 'Élèves inscrits aujourd’hui'), h('dd', {}, String(n))));
    }) : emptyState('Aucune classe', 'Créez votre classe pour inscrire des élèves.'));
}

function classDialog(c, year) {
  const editing = !!c;
  const levels = new Set(editing ? c.levels : ['CE2']);
  const classDays = new Set(model.classDays(c));
  const serviceDays = new Set(editing ? c.serviceDays || [] : []);
  const cyc = h('span', { class: 'muted' });
  const updCycle = () => { cyc.textContent = `Cycle déduit : ${model.cycleLabel([...levels])}`; };
  updCycle();
  const binOn = h('input', { type: 'checkbox', name: 'binomeActive', checked: editing ? model.hasBinome(c) : true, 'data-testid': 'binome-active' });
  const binToggle = h('label', { class: 'inline' }, binOn, 'Je partage cette classe avec une binôme');
  const binBox = h('div', { class: 'grid-2' },
    field('Binôme (prénom, nom)', h('input', { name: 'binomeName', value: editing ? c.binome?.name || '' : '' })),
    field('Jours de la binôme', h('input', { name: 'binomeDetail', value: editing ? c.binome?.detail || '' : '' })));
  const binDays = h('div', {}, h('fieldset', {}, h('legend', {}, 'Mes jours dans cette classe (vide = tous)'), h('div', { class: 'chips' }, [1, 2, 3, 4, 5, 6].map(d => h('label', { class: 'chip' },
      h('input', { type: 'checkbox', checked: serviceDays.has(d), onchange: (e) => { e.target.checked ? serviceDays.add(d) : serviceDays.delete(d); } }), model.JOURS[d]))),
      h('small', { class: 'hint' }, 'Les autres jours sont signalés « jour de la binôme » dans le cahier journal.')),
    h('p', { class: 'muted' }, 'Pour échanger avec la binôme : Organisation › Transmissions (copie, impression, ou dépôt dans un dossier Nuage partagé avec elle).'));
  const syncBin = () => { binBox.hidden = !binOn.checked; binDays.hidden = !binOn.checked; };
  binOn.addEventListener('change', syncBin); syncBin();
  // Temps plein : pas de binôme par défaut ; mi-temps ou temps partiel : binôme proposée.
  queueMicrotask(() => form.querySelector('[name=serviceType]')?.addEventListener('change', (e) => { binOn.checked = e.target.value !== 'temps plein'; syncBin(); }));
  const levelLegend = (d) => (d ? 'Niveaux de référence des élèves (plusieurs possibles)' : 'Niveaux (plusieurs possibles pour une classe multiniveau)');
  const lvLegend = h('legend', {}, levelLegend(editing ? c.dispositif || '' : ''));
  const dispHint = h('small', { class: 'hint', 'data-testid': 'dispositif-hint' }, model.dispositifHint(editing ? c.dispositif || '' : ''));
  // Classes du collège (6e à 3e) : seulement pour une classe SEGPA.
  const colChips = h('div', { class: 'chips', 'data-testid': 'class-college-levels', hidden: (editing ? c.dispositif || '' : '') !== 'SEGPA' }, h('span', { class: 'small muted' }, 'Collège :'), model.COLLEGE.map(l => h('label', { class: 'chip' },
    h('input', { type: 'checkbox', 'data-testid': `class-level-${l}`, checked: levels.has(l), onchange: (e) => { e.target.checked ? levels.add(l) : levels.delete(l); updCycle(); } }), l)));
  const form = h('form', { class: 'form', onsubmit: (e) => e.preventDefault() },
    field('Nom de la classe', h('input', { name: 'name', required: true, maxlength: 60, value: editing ? c.name : '', placeholder: 'ex. CE2 B' })),
    field('Type de classe', h('select', { name: 'dispositif', 'data-testid': 'class-dispositif', onchange: (e) => { lvLegend.textContent = levelLegend(e.target.value); dispHint.textContent = model.dispositifHint(e.target.value); colChips.hidden = e.target.value !== 'SEGPA'; } },
      model.DISPOSITIFS.map(([v, l]) => h('option', { value: v, selected: (editing ? c.dispositif || '' : '') === v }, l)))),
    dispHint,
    h('fieldset', {}, lvLegend,
      h('div', { class: 'chips' }, model.NIVEAUX.map(l => h('label', { class: 'chip' },
        h('input', { type: 'checkbox', checked: levels.has(l), onchange: (e) => { e.target.checked ? levels.add(l) : levels.delete(l); updCycle(); } }), l))),
      colChips,
      cyc),
    field('École', h('input', { name: 'school', value: editing ? c.school || '' : '' })),
    h('div', { class: 'grid-2' },
      field('Service', h('select', { name: 'serviceType' }, ['temps plein', 'mi-temps', 'temps partiel', 'complément de service', 'autre'].map(t => h('option', { value: t, selected: (editing ? c.service?.type : 'mi-temps') === t }, t)))),
      field('Jours ou détails du service', h('input', { name: 'serviceDetail', value: editing ? c.service?.detail || '' : '', placeholder: 'ex. lundi, mardi' }))),
    binToggle,
    binBox,
    h('fieldset', {}, h('legend', {}, 'Jours de classe'), h('div', { class: 'chips' }, [1, 2, 3, 4, 5, 6].map(d => h('label', { class: 'chip' },
      h('input', { type: 'checkbox', checked: classDays.has(d), onchange: (e) => { e.target.checked ? classDays.add(d) : classDays.delete(d); } }), model.JOURS[d])))),
    binDays);
  const errors = h('div', { class: 'form-errors', role: 'alert' });
  modal({ title: editing ? `Modifier ${c.name}` : 'Nouvelle classe', body: h('div', {}, form, errors), wide: true, actions: [
    { label: 'Annuler' },
    { label: 'Enregistrer', primary: true, onClick: async () => {
      const d = formData(form);
      if (!d.name) { errors.textContent = 'Le nom est obligatoire.'; return false; }
      if (!levels.size) { errors.textContent = 'Choisissez au moins un niveau.'; return false; }
      if (!classDays.size) { errors.textContent = 'Choisissez au moins un jour de classe.'; return false; }
      const data = { name: d.name, school: d.school, dispositif: d.dispositif || '', levels: model.sortLevels([...levels].filter(l => d.dispositif === 'SEGPA' || !model.COLLEGE.includes(l))), service: { type: d.serviceType, detail: d.serviceDetail }, binome: { name: d.binomeName, detail: d.binomeDetail, active: !!binOn.checked },
        classDays: [...classDays].sort(), serviceDays: [...serviceDays].sort() };
      if (editing) await store.update(c.id, data, `Modification de la classe ${d.name}`);
      else {
        const created = await store.create('class', { ...data, yearId: year.id }, `Création de la classe ${d.name}`);
        await store.setSettings({ currentClassId: created.id });
      }
      toast('Classe enregistrée');
    } }] });
}

// ───────── Modules
function modules() {
  const hidden = new Set(store.getSettings().hiddenModules || []);
  const toggle = async (key, on) => {
    const cur = new Set(store.getSettings().hiddenModules || []);
    on ? cur.delete(key) : cur.add(key);
    await store.setSettings({ hiddenModules: [...cur] });
  };
  // Mode léger : pages jamais ouvertes sur cet appareil (compteur local, sans aucun envoi).
  let visits = {}; try { visits = JSON.parse(localStorage.getItem('classeur.visits') || '{}'); } catch { /* */ }
  const unused = RUBRIQUES.filter(r => r.id !== 'aujourdhui' && !hidden.has(r.id)).flatMap(r => r.sous.filter(s => s.route && !visits[s.route] && !hidden.has(`${r.id}/${s.id}`)).map(s => ({ r, s })));
  const light = h('section', { class: 'card', 'data-testid': 'light-mode' }, h('h2', {}, 'Mode léger'),
    h('p', { class: 'small' }, unused.length ? `${unused.length} page(s) jamais ouverte(s) sur cet appareil : les masquer raccourcit le menu. Rien n’est effacé, et vous pouvez tout réafficher ici.` : 'Toutes les pages affichées ont déjà servi sur cet appareil.'),
    unused.length ? h('details', {}, h('summary', { class: 'small' }, 'Voir la liste'), h('p', { class: 'small muted' }, unused.map(x => `${x.r.titre} › ${x.s.titre}`).join(' · '))) : null,
    h('div', { class: 'row wrap' },
      unused.length ? h('button', { class: 'btn btn-primary btn-small', type: 'button', 'data-testid': 'light-apply', onclick: async () => { const cur = new Set(store.getSettings().hiddenModules || []); unused.forEach(x => cur.add(`${x.r.id}/${x.s.id}`)); await store.setSettings({ hiddenModules: [...cur] }); toast(`${unused.length} page(s) masquée(s) — tout se réaffiche ici`); } }, `Masquer ces ${unused.length} page(s)`) : null,
      hidden.size ? h('button', { class: 'btn btn-small', type: 'button', 'data-testid': 'light-reset', onclick: async () => { await store.setSettings({ hiddenModules: [] }); toast('Toutes les pages sont de nouveau affichées'); } }, 'Tout réafficher') : null));
  return h('div', { class: 'stack' },
    light,
    h('p', { class: 'muted' }, 'Masquer un module le retire de la navigation, des favoris et de la recherche. Aucune donnée n’est effacée : réaffichez-le pour la retrouver.'),
    RUBRIQUES.map(r => h('div', { class: 'card' },
      h('label', { class: 'switch-row' },
        h('input', { type: 'checkbox', checked: !hidden.has(r.id), disabled: r.id === 'aujourdhui', 'data-testid': `mod-${r.id}`, onchange: (e) => toggle(r.id, e.target.checked) }),
        h('strong', {}, r.titre), r.id === 'aujourdhui' ? h('span', { class: 'muted' }, ' (toujours visible)') : null),
      h('div', { class: 'chips' }, r.sous.map(s => h('label', { class: 'chip' },
        h('input', { type: 'checkbox', checked: !hidden.has(`${r.id}/${s.id}`), disabled: hidden.has(r.id) || s.route === 'aujourdhui', onchange: (e) => toggle(`${r.id}/${s.id}`, e.target.checked) }),
        s.titre, s.route ? null : h('span', { class: 'later-tag' }, `ét. ${s.etape}`)))))));
}

// ───────── Sauvegarde
async function sauvegarde() {
  const s = store.getSettings();
  let persisted = null, estimate = null;
  try { persisted = navigator.storage?.persisted ? await navigator.storage.persisted() : null; } catch { /* inconnu */ }
  try { estimate = navigator.storage?.estimate ? await navigator.storage.estimate() : null; } catch { /* inconnu */ }
  const days = s.lastBackupAt ? Math.floor((Date.now() - new Date(s.lastBackupAt)) / 86400000) : null;

  const exportBtn = h('button', { class: 'btn btn-primary', type: 'button', 'data-testid': 'export-backup', onclick: async () => {
    exportBtn.disabled = true;
    try {
      const b = await backup.buildBackup();
      download(backup.backupFilename(), JSON.stringify(b), 'application/json');
      await store.setSettings({ lastBackupAt: new Date().toISOString() });
      toast(`Sauvegarde exportée : ${b.counts.records} éléments, ${b.counts.blobs} fichier(s).`, { kind: 'success' });
    } catch (e) { toast(`Échec de l’export : ${e.message}`, { kind: 'error' }); }
    finally { exportBtn.disabled = false; }
  } }, icon('download', 16), 'Exporter une sauvegarde complète');

  const restoreBtn = h('button', { class: 'btn', type: 'button', 'data-testid': 'restore-backup', onclick: async () => {
    const [file] = await pickFiles({ accept: '.json,application/json', multiple: false });
    if (!file) return;
    let parsed;
    try { parsed = await backup.readBackup(file); }
    catch (e) { modal({ title: 'Restauration impossible', body: h('p', {}, e.message), actions: [{ label: 'Fermer', primary: true }] }); return; }
    const labels = { year: 'année(s)', class: 'classe(s)', student: 'élève(s)', enrollment: 'inscription(s)', file: 'fichier(s) / lien(s)', folder: 'dossier(s)', inbox: 'élément(s) à classer',
      session: 'fiche(s) de séance', sequence: 'séquence(s)', occurrence: 'activité(s) du cahier journal', notion: 'notion(s) de programme', progression: 'progression(s)', programmation: 'programmation(s)',
      homework: 'devoir(s)', studentdoc: 'document(s) d’élève', book: 'livre(s)', loan: 'prêt(s)', meeting: 'réunion(s)', contact: 'contact(s)', task: 'tâche(s)', slideshow: 'diaporama(s)', manual: 'manuel(s)',
      jobs: 'responsabilités', plan: 'plan(s) d’accompagnement', event: 'événement(s)', need: 'besoin(s)', attendance: 'appel(s)', declo: 'décloisonnement(s)', evaluation: 'évaluation(s)', report: 'bilan(s) de livret',
      observation: 'observation(s)', timetable: 'emploi(s) du temps', referential: 'référentiel(s)', lesson: 'leçon(s)', movement: 'mouvement(s) d’argent', account: 'compte(s)', material: 'matériel', list: 'liste(s)',
      serviceplan: 'semaine(s) type cantine', intervention: 'intervention(s)', project: 'projet(s)', carnet: 'mot(s) du carnet', drill: 'exercice(s) de sécurité', repartition: 'répartition(s)', levelmark: 'niveau(x) d’élève' };
    modal({ title: 'Restaurer cette sauvegarde ?', wide: true, body: h('div', {},
      h('p', {}, `Sauvegarde du ${model.frDateTime(parsed.header.exportedAt)} (format ${parsed.header.schemaVersion}, application ${parsed.header.appVersion}). Empreinte de contrôle vérifiée.`),
      h('ul', { class: 'restore-list' }, Object.entries(parsed.byType).sort((a, b) => b[1] - a[1]).map(([t, n]) => h('li', {}, `${n} ${labels[t] || t}`)), h('li', {}, `${parsed.counts.blobs} contenu(s) de fichier`)),
      h('p', { class: 'warn' }, 'Toutes les données actuelles de cet appareil seront remplacées. Si vous voulez les garder, exportez d’abord une sauvegarde.')),
    actions: [
      { label: 'Annuler' },
      { label: 'Exporter l’état actuel d’abord', onClick: async () => { const b = await backup.buildBackup(); download(backup.backupFilename(), JSON.stringify(b), 'application/json'); return false; } },
      { label: 'Remplacer et restaurer', danger: true, testid: 'restore-go', onClick: async () => {
        toast('Restauration en cours… ne fermez pas la page.', { timeout: 4000 });
        try {
          const r = await backup.restoreBackup(parsed);
          toast(`Restauration vérifiée : ${r.records} éléments et ${r.blobs} fichier(s) relus correctement.`, { kind: 'success', timeout: 9000 });
        } catch (e) { toast(e.message, { kind: 'error', timeout: 0 }); }
      } }] });
  } }, icon('upload', 16), 'Restaurer une sauvegarde…');

  return h('div', { class: 'stack' },
    h('div', { class: 'card' },
      h('h2', {}, 'Où sont vos données ?'),
      h('p', {}, h('strong', {}, 'Dans ce navigateur, sur cet appareil uniquement.'), ' Elles restent après la fermeture, mais ne sont ni copiées en ligne ni synchronisées avec vos autres appareils.'),
      h('ul', {},
        h('li', {}, 'Stockage protégé contre le nettoyage automatique : ', persisted === true ? badge('oui', 'ok') : persisted === false ? badge('non accordé par le navigateur', 'warn') : badge('inconnu', 'muted'),
          persisted === false ? h('span', { class: 'muted' }, ' — installez l’application (icône sur l’écran d’accueil) ou exportez régulièrement.') : null),
        estimate ? h('li', {}, `Espace utilisé : ${formatSize(estimate.usage)}${estimate.quota ? ` sur ${formatSize(estimate.quota)} disponibles pour le site` : ''}`) : null,
        h('li', {}, 'Dernière sauvegarde exportée : ', s.lastBackupAt ? `${model.frDateTime(s.lastBackupAt)}${days > 7 ? ` (il y a ${days} jours)` : ''}` : h('strong', {}, 'jamais'))),
      h('p', { class: 'muted' }, 'Effacer les données du site dans le navigateur, ou désinstaller le navigateur, supprime ces données. La sauvegarde exportée est votre filet de sécurité : rangez-la sur une clé USB ou un espace en ligne de votre choix.')),
    h('div', { class: 'card' },
      h('h2', {}, 'Sauvegarde complète'),
      h('p', {}, 'Un seul fichier .json contenant toutes les données, les fichiers déposés et l’historique, avec une empreinte de contrôle. Il peut être restauré sur cet appareil ou un autre.'),
      h('div', { class: 'row' }, exportBtn, restoreBtn)),
    h('div', { class: 'card' },
      h('h2', {}, 'Synchronisation entre appareils'),
      h('p', {}, 'Par Nuage (apps.education.fr, gratuit, serveurs du ministère), avec un fichier chiffré par mot de passe : ', h('a', { href: '#/reglages/synchro' }, 'Réglages › Synchronisation (Nuage)'), '. Aucun service payant, aucun serveur propre à l’application.')),
    h('div', { class: 'card danger-zone' },
      h('h2', {}, 'Tout effacer sur cet appareil'),
      h('p', {}, 'Supprime définitivement toutes les données de l’application dans ce navigateur.'),
      h('button', { class: 'btn btn-danger', type: 'button', onclick: async () => {
        if (!await confirmDialog('Tout effacer ?', 'Toutes les années, classes, élèves, fichiers et l’historique de cet appareil seront supprimés définitivement. Avez-vous exporté une sauvegarde ?', { confirmLabel: 'Continuer', danger: true })) return;
        if (!await confirmDialog('Confirmation finale', 'Cette action est irréversible.', { confirmLabel: 'Tout effacer définitivement', danger: true })) return;
        await backup.wipeAll();
        toast('Toutes les données de cet appareil ont été effacées.');
      } }, 'Tout effacer…')));
}

// ───────── Rappels et agenda
async function rappelsTab() {
  const R = await import('../rappels.js');
  const p = R.prefs();
  const set = (k, v) => store.setSettings({ reminders: { ...R.prefs(), [k]: v } }, { quiet: true });
  const chk = (k, label) => h('label', { class: 'inline' }, h('input', { type: 'checkbox', checked: !!p[k], 'data-testid': `rem-${k}`, onchange: (e) => set(k, e.target.checked) }), label);
  const perm = R.canNotify() ? Notification.permission : 'indisponible';
  return h('div', { class: 'stack' },
    h('section', { class: 'card stack' }, h('h2', {}, 'Rappels'),
      chk('tasks', 'Tâches du jour ou en retard'), chk('rdv', 'Rendez-vous avec les familles'), chk('events', 'Événements de l’agenda'), chk('prep', 'La veille à partir de 15 h : séances de demain sans fiche'),
      h('label', { class: 'inline' }, 'Prévenir', h('input', { type: 'number', min: 0, max: 240, value: p.before, style: { width: '5em' }, onchange: (e) => set('before', Number(e.target.value) || 0) }), 'minutes avant'),
      h('p', { class: 'muted small' }, 'Ces rappels s’affichent quand l’application est ouverte (bandeau, et notification du système si vous l’autorisez). Une application web ne peut pas sonner quand elle est fermée sans passer par un serveur : pour cela, envoyez vos rendez-vous vers l’agenda de votre téléphone (ci-dessous), c’est lui qui sonnera.'),
      h('div', { class: 'row' }, perm === 'granted' ? badge('notifications autorisées', 'ok') : perm === 'denied' ? badge('notifications refusées dans le navigateur', 'warn') : perm === 'indisponible' ? badge('notifications non disponibles sur ce navigateur', 'muted')
        : h('button', { class: 'btn btn-small', type: 'button', 'data-testid': 'rem-permission', onclick: async () => { await R.askPermission(); location.reload(); } }, 'Autoriser les notifications'))),
    h('section', { class: 'card stack' }, h('h2', {}, 'Vers l’agenda de mon téléphone ou de mon ordinateur'),
      h('p', {}, 'Crée un fichier .ics (format standard) avec les événements, rendez-vous et tâches à venir, et leurs alertes. Ouvrez-le avec l’Agenda (iPhone, Android, Outlook, Thunderbird, Agenda d’apps.education.fr…). Refaites l’export après des changements : les éléments déjà importés sont mis à jour, pas dupliqués.'),
      h('div', { class: 'row' }, h('button', { class: 'btn btn-primary', type: 'button', 'data-testid': 'rem-ics', onclick: () => R.exportIcs() }, 'Exporter l’agenda (.ics)')),
      h('p', { class: 'muted small' }, 'Pour un rendez-vous, seul le prénom de l’élève figure dans le fichier. Rien de confidentiel n’y est mis.')));
}

// ───────── Connexions
function connexions() {
  const rows = [
    ['Synchronisation entre appareils', 'Par Nuage (apps.education.fr)', 'ok', 'Fichier chiffré par appareil, fusion élément par élément (Réglages › Synchronisation).'],
    ['Google Drive (Docs, Slides, Sheets)', 'Liens avec aperçu intégré', 'ok', 'Fichiers › Lien : aperçu dans l’application, dans les diaporamas et à l’écran de projection si le document est partagé par lien. Pour ajouter un fichier de votre Drive dans l’application : « Ajouter des fichiers » ouvre le sélecteur de l’appareil, qui donne accès à Google Drive (Android, iPhone avec l’app Drive, ordinateur avec Drive pour ordinateur).'],
    ['Canva', 'Liens avec aperçu intégré', 'ok', 'Collez le lien de partage (« Partager › lien de vue ») : la création s’affiche dans Fichiers, les diaporamas et à l’écran de projection ; « Ouvrir dans Canva » pour la modifier.'],
    ['Agendas externes', 'Export .ics', 'ok', 'Réglages › Rappels et agenda, ou Agenda › « Vers mon agenda ».'],
    ['LSU', 'Export tableau', 'ok', 'Livrets et bilans › Exporter les appréciations, à recopier dans le LSU.'],
    ['IA', 'Sur l’appareil seulement', 'muted', 'Si le navigateur (Chrome) propose son IA intégrée en français : boutons « Simplifier » / « Reformuler ». Aucune IA en ligne.'],
    ['Mail académique', store.getSettings().webmailUrl ? 'Ouverture de votre messagerie' : 'À régler', store.getSettings().webmailUrl ? 'ok' : 'warn', 'Réglages › Général › Messagerie académique. Familles › Carnet et comportement › « Rédiger un mot » : « Copier et ouvrir ma messagerie académique » (le message est copié, vous le collez et l’envoyez), et copie des adresses des familles. Aucun mot de passe dans l’application.'],
    ['Communication avec les familles', 'Cahier de liaison, e-mail ou application de l’école', 'ok', 'Familles › Carnet et comportement, Publications, Rendez-vous, Documents, Aperçu parent : préparé ici, puis imprimé, envoyé par e-mail ou copié (au choix dans Familles).'],
  ];
  return h('div', { class: 'stack' },
    h('p', { class: 'muted' }, 'Aucun mot de passe n’est demandé ni stocké par l’application. Les aperçus Drive et Canva sont affichés directement par Google et Canva, dans le cadre de la page.'),
    h('div', { class: 'card' }, h('table', { class: 'table' },
      h('thead', {}, h('tr', {}, h('th', {}, 'Service'), h('th', {}, 'Statut'), h('th', {}, 'Alternative disponible maintenant'))),
      h('tbody', {}, rows.map(([n, st, k, alt]) => h('tr', {}, h('td', {}, n), h('td', {}, badge(st, k)), h('td', {}, alt)))))));
}

// ───────── Historique
async function historique() {
  const log = await store.auditLog(300);
  const typeLabel = { year: 'Année', class: 'Classe', student: 'Élève', enrollment: 'Inscription', file: 'Fichier', folder: 'Dossier', inbox: 'Réception', referential: 'Référentiel', attendance: 'Appel', serviceplan: 'Services', serviceexc: 'Exception de service', studentdoc: 'Document élève', observation: 'Observation', levelmark: 'Niveau', aid: 'Aide', portfolio: 'Portfolio', need: 'Besoin particulier', plan: 'Dispositif', publication: 'Publication', recreplan: 'Surveillances de récréation', rdvslot: 'Créneau de rendez-vous', infoconf: 'Informations confidentielles', studentinfo: 'Informations de l’année', incident: 'Rapport d’incident', soin: 'Registre de soins', aeshsheet: 'Fiche AESH', familynote: 'Mot aux familles', rewardjar: 'Pot de récompense', exchange: 'Échange', carnet: 'Carnet de liaison', outing: 'Sortie', mission: 'Remplacement', list: 'Liste', evaluation: 'Évaluation', report: 'Bilan de période', catchup: 'Rattrapage', layout: 'Plan de classe', groupset: 'Groupes', jobs: 'Responsabilités', book: 'Livre', loan: 'Prêt', slideshow: 'Diaporama', programmation: 'Programmation', notion: 'Notion', progression: 'Progression', sequence: 'Séquence', session: 'Fiche de séance', occurrence: 'Cahier journal', timetable: 'Emploi du temps', intervention: 'Intervention', event: 'Événement', task: 'Tâche', homework: 'Devoir', lesson: 'Leçon', manual: 'Manuel', lot: 'Lot' };
  return h('div', { class: 'stack' },
    h('p', { class: 'muted' }, 'Les 300 dernières modifications, avec leur auteur. Le bouton « Annuler » du haut de l’écran revient sur les dernières actions de cette session.'),
    log.length ? h('div', { class: 'card' }, h('table', { class: 'table', 'data-testid': 'audit-table' },
      h('thead', {}, h('tr', {}, h('th', {}, 'Date'), h('th', {}, 'Auteur'), h('th', {}, 'Action'), h('th', {}, 'Élément'))),
      h('tbody', {}, log.map(a => h('tr', {}, h('td', {}, model.frDateTime(a.at)), h('td', {}, a.author), h('td', {}, a.label), h('td', {}, typeLabel[a.recordType] || a.recordType || '')))))) : emptyState('Aucune modification enregistrée'));
}

// ───────── Corbeille
function corbeille() {
  const items = store.trash();
  const name = (r) => r.name || r.label || r.title || (r.firstName ? `${r.firstName} ${r.lastName || ''}` : null) || r.text?.slice(0, 40) || (r.type === 'occurrence' ? `${r.subject || 'Séance'} du ${model.frShort(r.date)}` : r.type) || (r.type === 'session' ? 'Fiche sans titre' : r.type);
  const typeLabel = { year: 'Année', class: 'Classe', student: 'Élève', enrollment: 'Inscription', file: 'Fichier', folder: 'Dossier', inbox: 'Réception', referential: 'Référentiel', attendance: 'Appel', serviceplan: 'Services', serviceexc: 'Exception de service', studentdoc: 'Document élève', observation: 'Observation', levelmark: 'Niveau', aid: 'Aide', portfolio: 'Portfolio', need: 'Besoin particulier', plan: 'Dispositif', infoconf: 'Informations confidentielles', studentinfo: 'Informations de l’année', incident: 'Rapport d’incident', soin: 'Registre de soins', aeshsheet: 'Fiche AESH', familynote: 'Mot aux familles', rewardjar: 'Pot de récompense', exchange: 'Échange', carnet: 'Carnet de liaison', outing: 'Sortie', mission: 'Remplacement', list: 'Liste', evaluation: 'Évaluation', report: 'Bilan de période', catchup: 'Rattrapage', layout: 'Plan de classe', groupset: 'Groupes', jobs: 'Responsabilités', book: 'Livre', loan: 'Prêt', slideshow: 'Diaporama', programmation: 'Programmation', notion: 'Notion', progression: 'Progression', sequence: 'Séquence', session: 'Fiche de séance', occurrence: 'Cahier journal', timetable: 'Emploi du temps', intervention: 'Intervention', event: 'Événement', task: 'Tâche', homework: 'Devoir', lesson: 'Leçon', manual: 'Manuel', repartition: 'Répartition', declo: 'Décloisonnement' };
  const days = store.getSettings().trashDays ?? 30;
  const chosen = new Set();
  const types = [...new Set(items.map(r => r.type))];
  let filter = '';
  const tbody = h('tbody', {});
  const count = h('span', { class: 'small', 'data-testid': 'trash-count' });
  const shown = () => items.filter(r => !filter || r.type === filter);
  const left = (r) => days ? Math.max(0, days - Math.floor((Date.now() - new Date(r.deletedAt)) / 86400000)) : null;
  const draw = () => {
    tbody.replaceChildren(...shown().map(r => h('tr', {},
      h('td', {}, h('input', { type: 'checkbox', checked: chosen.has(r.id), 'aria-label': `Choisir ${name(r)}`, 'data-testid': 'trash-item', onchange: (e) => { e.target.checked ? chosen.add(r.id) : chosen.delete(r.id); count.textContent = `${chosen.size} sélectionné(s)`; } })),
      h('td', {}, name(r)), h('td', {}, typeLabel[r.type] || r.type), h('td', {}, `${model.frDateTime(r.deletedAt)}${r.deletedBy ? ' par ' + r.deletedBy : ''}`),
      h('td', { class: 'muted small' }, days ? `encore ${left(r)} j` : '—'),
      h('td', { class: 'row' }, h('button', { class: 'btn btn-small', type: 'button', onclick: async () => { await store.restore(r.id); toast('Élément restauré'); } }, 'Restaurer')))));
    count.textContent = `${chosen.size} sélectionné(s)`;
  };
  draw();
  const sel = () => [...chosen].filter(id => items.some(r => r.id === id));
  return h('div', { class: 'stack' },
    h('p', { class: 'muted' }, 'Les éléments supprimés restent ici, récupérables, puis sont effacés automatiquement après le délai choisi. Ils sont exclus de la recherche et des listes.'),
    h('div', { class: 'card row wrap' }, h('label', { class: 'inline' }, 'Supprimer définitivement après', h('select', { 'data-testid': 'trash-days', onchange: (e) => store.setSettings({ trashDays: Number(e.target.value) }) },
      [[7, '7 jours'], [30, '30 jours'], [90, '3 mois'], [365, '1 an'], [0, 'jamais (je vide moi-même)']].map(([v, l]) => h('option', { value: v, selected: days === v }, l))))),
    items.length ? h('div', { class: 'card stack' },
      h('div', { class: 'row wrap' },
        h('label', { class: 'inline' }, h('input', { type: 'checkbox', 'data-testid': 'trash-all', onchange: (e) => { for (const r of shown()) e.target.checked ? chosen.add(r.id) : chosen.delete(r.id); draw(); } }), 'Tout sélectionner'),
        types.length > 1 ? h('select', { 'aria-label': 'Type', onchange: (e) => { filter = e.target.value; draw(); } }, h('option', { value: '' }, `Tous les types (${items.length})`), types.map(t => h('option', { value: t }, `${typeLabel[t] || t} (${items.filter(r => r.type === t).length})`))) : null,
        count,
        h('button', { class: 'btn', type: 'button', 'data-testid': 'trash-restore', onclick: async () => { const ids = sel(); if (!ids.length) return; await store.batch(ids.map(id => ({ id, patch: { deletedAt: null, deletedBy: null } })), `${ids.length} élément(s) restauré(s)`); toast(`${ids.length} élément(s) restauré(s)`); } }, 'Restaurer la sélection'),
        h('button', { class: 'btn btn-ghost-danger', type: 'button', 'data-testid': 'trash-purge', onclick: async () => {
          const ids = sel(); if (!ids.length) return;
          if (!await confirmDialog('Supprimer définitivement ?', `${ids.length} élément(s) seront effacés sans retour possible (sauf depuis une sauvegarde exportée).`, { confirmLabel: 'Supprimer définitivement', danger: true })) return;
          const set = new Set(ids); await store.purgeWhere(r => set.has(r.id), `${ids.length} élément(s) supprimé(s) définitivement`); toast('Supprimé définitivement');
        } }, 'Supprimer définitivement'),
        h('button', { class: 'btn btn-ghost-danger', type: 'button', 'data-testid': 'trash-empty', onclick: async () => {
          if (!await confirmDialog('Vider la corbeille ?', `Les ${items.length} élément(s) seront effacés sans retour possible.`, { confirmLabel: 'Vider la corbeille', danger: true })) return;
          await store.purgeWhere(r => !!r.deletedAt, 'Corbeille vidée'); toast('Corbeille vidée');
        } }, 'Vider la corbeille')),
      h('div', { class: 'table-wrap' }, h('table', { class: 'table', 'data-testid': 'trash-table' }, h('thead', {}, h('tr', {}, ['', 'Élément', 'Type', 'Supprimé le', 'Effacement', ''].map(t => h('th', {}, t)))), tbody))) : emptyState('La corbeille est vide'));
}

// ───────── Démonstration
function demoTab() {
  const has = demo.hasDemo();
  return h('div', { class: 'stack' }, h('div', { class: 'card' },
    h('h2', {}, 'Données fictives de démonstration'),
    h('p', {}, 'Pour essayer l’application : une classe « CE2 (démo) » de 12 élèves aux noms inventés, responsables fictifs (téléphones 06 00 00 00 xx, adresses en .invalid), une arrivée en novembre et un départ fin octobre ; un emploi du temps, une programmation et une séquence de maths d’exemple, deux séances au cahier journal (2 et 3 novembre), une sortie le 5 novembre qui crée un conflit, une intervention à partir du 16 novembre. Une seconde classe « CE1-CE2 (démo) » montre le multiniveau. Tout est marqué « Démo » ou « exemple ».'),
    has ? h('p', {}, badge('Chargées', 'ok')) : null,
    h('div', { class: 'row' },
      h('button', { class: 'btn btn-primary', type: 'button', disabled: has, 'data-testid': 'load-demo', onclick: async () => {
        try { await demo.loadDemo(); toast('Données de démonstration chargées'); } catch (e) { toast(e.message, { kind: 'error' }); }
      } }, 'Charger les données fictives'),
      h('button', { class: 'btn btn-ghost-danger', type: 'button', disabled: !has, 'data-testid': 'remove-demo', onclick: async () => {
        if (!await confirmDialog('Retirer les données de démonstration ?', 'Seuls les éléments marqués « Démo » sont supprimés définitivement. Vos propres données ne sont pas touchées.', { confirmLabel: 'Retirer', danger: true })) return;
        const n = await demo.removeDemo(); toast(`${n} élément(s) de démonstration retiré(s)`);
      } }, 'Retirer les données fictives'))));
}

// ───────── Documents des élèves, services et confidentialité
function documents() {
  const st = store.getSettings();
  const docs = (Array.isArray(st.docTemplates) && st.docTemplates.length ? st.docTemplates : E.DEFAULT_DOCS);
  const docsTa = h('textarea', { rows: 7, 'data-testid': 'doc-templates' }, docs.map(d => `${d.category === 'autorisation' ? 'A' : 'D'}${d.validity ? '+' : ''} ${d.label}`).join('\n'));
  const usagesTa = h('textarea', { rows: 5 }, (Array.isArray(st.imageUsages) && st.imageUsages.length ? st.imageUsages : E.DEFAULT_IMAGE_USAGES).join('\n'));
  const svcTa = h('textarea', { rows: 4 }, V.services().join('\n'));
  const pin = h('input', { type: 'password', inputmode: 'numeric', autocomplete: 'new-password', placeholder: C.hasPin() ? 'nouveau code' : 'code (4 chiffres ou plus)', 'data-testid': 'set-pin' });
  return h('div', { class: 'stack' },
    h('div', { class: 'card form' }, h('h2', {}, 'Documents et autorisations demandés chaque année'),
      h('p', { class: 'muted small' }, 'Une ligne par élément. Commencez par « D » pour un document, « A » pour une autorisation ; ajoutez « + » pour une date de validité (ex. « D+ Attestation d’assurance »). Les états déjà saisis sont conservés.'),
      docsTa,
      h('h3', {}, 'Usages pour le droit à l’image'), usagesTa,
      h('label', { class: 'inline' }, 'Usage vérifié pour les publications aux familles', h('select', { 'data-testid': 'pub-usage', onchange: (e) => store.setSettings({ publicationUsage: e.target.value }, { quiet: true }) },
        (Array.isArray(st.imageUsages) && st.imageUsages.length ? st.imageUsages : E.DEFAULT_IMAGE_USAGES).map(u => h('option', { value: u, selected: (st.publicationUsage || E.DEFAULT_IMAGE_USAGES.find(x => /ENT/.test(x))) === u }, u)))),
      h('h3', {}, 'Services (cantine, étude, garderie…)'), svcTa,
      h('div', { class: 'row' }, h('button', { class: 'btn btn-primary', type: 'button', onclick: async () => {
        const lines = docsTa.value.split('\n').map(l => l.trim()).filter(Boolean);
        const templates = lines.map(l => { const m = l.match(/^([DA])(\+)?\s+(.*)$/i); const label = m ? m[3].trim() : l; const prev = docs.find(d => d.label === label);
          return { id: prev?.id || label.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-'), label, category: m && m[1].toUpperCase() === 'A' ? 'autorisation' : 'document', validity: !!(m && m[2]) }; });
        await store.setSettings({ docTemplates: templates, imageUsages: usagesTa.value.split('\n').map(x => x.trim()).filter(Boolean), services: svcTa.value.split('\n').map(x => x.trim()).filter(Boolean) });
        toast('Listes enregistrées');
      } }, 'Enregistrer'))),
    h('div', { class: 'card form' }, h('h2', {}, 'Informations confidentielles'),
      h('p', {}, 'Besoins particuliers, PPRE/PAP/PPS/PAI/AESH et santé sont masqués par défaut, jamais affichés dans la recherche ni en projection, et exclus des exports par défaut.'),
      h('p', { class: 'warn' }, 'Sur cet appareil, il s’agit d’un masquage d’affichage, pas d’un chiffrement : toute personne ayant accès à votre session de navigateur pourrait lire la sauvegarde. Protégez aussi l’appareil par son code de verrouillage. Les fichiers déposés dans Nuage, eux, sont chiffrés par votre mot de passe de synchronisation.'),
      field(C.hasPin() ? 'Changer le code' : 'Définir un code (facultatif)', pin),
      h('div', { class: 'row' },
        h('button', { class: 'btn btn-primary', type: 'button', onclick: async () => { if (pin.value.length < 4) { toast('Au moins 4 caractères', { kind: 'error' }); return; } await C.setPin(pin.value); toast('Code enregistré'); } }, 'Enregistrer le code'),
        C.hasPin() ? h('button', { class: 'btn btn-ghost-danger', type: 'button', onclick: async () => { await C.setPin(''); toast('Code retiré'); } }, 'Retirer le code') : null)));
}

// ───────── Reprise d'une année précédente
function reprise() {
  const cls = model.currentClass();
  if (!cls) return emptyState('Aucune classe sélectionnée', 'Créez d’abord la classe de la nouvelle année.');
  const sources = store.all('class').filter(c => c.id !== cls.id).map(c => ({ c, y: store.get(c.yearId) })).filter(x => x.y && !x.y.deletedAt);
  const what = { programmations: true, sequences: true, lecons: true, edt: false };
  const src = h('select', { 'aria-label': 'Classe source', 'data-testid': 'reprise-source' }, sources.map(({ c, y }) => h('option', { value: c.id }, `${c.name} — ${y.label}`)));
  return h('div', { class: 'stack' }, h('div', { class: 'card' },
    h('h2', {}, `Reprendre des modèles dans ${cls.name}`),
    h('p', {}, 'Copie les modèles d’une autre classe (autre année) dans la classe sélectionnée. Les copies sont indépendantes : modifier l’une ne change pas l’autre.'),
    h('p', { class: 'warn' }, 'Ne sont jamais repris : élèves, cahier journal réalisé, devoirs donnés, résultats, bilans de séquence et de période, paiements, autorisations.'),
    (() => { const n = store.all('loan').filter(l => !l.returnedAt).length; return n ? h('p', { class: 'warn' }, `${n} prêt(s) de livres encore en cours : ils restent ouverts (jamais marqués rendus automatiquement). Voir Ma classe › Bibliothèque.`) : null; })(),
    sources.length ? h('div', { class: 'form' },
      field('Depuis', src),
      h('div', { class: 'chips' }, [['programmations', 'Programmations et notions'], ['sequences', 'Séquences et fiches de séance'], ['lecons', 'Leçons (sans distributions)'], ['edt', 'Emplois du temps']].map(([k, l]) =>
        h('label', { class: 'chip' }, h('input', { type: 'checkbox', checked: what[k], onchange: (e) => { what[k] = e.target.checked; } }), l))),
      h('p', { class: 'muted small' }, 'Les périodes sont associées dans l’ordre (P1 → P1…). Manuels, référentiels et fichiers sont déjà communs à toutes les années.'),
      h('div', { class: 'row' }, h('button', { class: 'btn btn-primary', type: 'button', 'data-testid': 'reprise-run', onclick: async () => {
        const n = await P.copyFromClass(src.value, cls.id, what);
        toast(n ? `${n} élément(s) repris dans ${cls.name}` : 'Rien à reprendre.', { action: n ? 'Annuler' : null, onAction: () => store.undo() });
      } }, 'Reprendre')))
      : h('p', { class: 'muted' }, 'Aucune autre classe : la reprise servira à la rentrée suivante, depuis la classe de cette année.')));
}

// ───────── Feuille de route
function feuille() {
  const counts = {};
  for (const r of ROADMAP) counts[r.statut] = (counts[r.statut] || 0) + 1;
  const kind = { fait: 'ok', partiel: 'info', configurer: 'warn', afaire: 'muted', retire: 'muted' };
  const etapes = { 1: 'Socle', 2: 'Préparation liée', 3: 'Usage en classe', 4: 'Organisation', 5: 'Collaboration et connexions' };
  return h('div', { class: 'stack' },
    h('p', {}, `Tout le périmètre du cahier des charges, suivi fonction par fonction : ${ROADMAP.length} entrées — `,
      Object.entries(STATUTS).map(([k, l]) => [h('span', { class: 'nowrap' }, badge(`${l} : ${counts[k] || 0}`, kind[k])), ' '])),
    Object.entries(etapes).map(([n, t]) => h('div', { class: 'card' },
      h('h2', {}, `Étape ${n} — ${t}`),
      h('table', { class: 'table roadmap' }, h('tbody', {}, ROADMAP.filter(r => String(r.etape) === n).map(r => h('tr', {},
        h('td', { class: 'nowrap muted' }, r.section), h('td', {}, r.titre, r.note ? h('div', { class: 'muted small' }, r.note) : null), h('td', {}, badge(STATUTS[r.statut], kind[r.statut])))))))));
}
