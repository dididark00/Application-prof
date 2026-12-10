// Fiche de séance (modèle « Fiche séance » de l’enseignante) : modèle réutilisable, distinct
// des séances datées du cahier journal qui y renvoient par lien.
import { bulkDelete } from '../bulk.js';
import * as store from '../store.js';
import * as model from '../model.js';
import * as P from '../pedago.js';
import * as PL from '../planning.js';
import { h, icon, toast, modal, field, formData, confirmDialog, badge, emptyState } from '../ui.js';
import { pageHeader, subTabs, needClass } from '../components.js';
import { bound, iconBtn, pickMany } from '../forms.js';
import { sectionFields, competencyBlock, filesBlock, manualRefsBlock, levelChips } from '../pedago-ui.js';
import { printDocument, printStyleChooser } from '../print.js';
import { printSession, FICHE_PARTS, FICHE_LAYOUTS, FICHE_LAYOUTS_LVE } from '../printdocs.js';
import * as G from '../groups.js';
import { slideshowsOf, createFor } from './diaporamas.js';
import { gamesOfSession } from '../jeux.js';
import { inkPad } from '../ink.js';
import { memoBlock } from '../memo.js';
import { phaseDiagrams } from './eps.js';
import { diagramsOfPhase } from '../eps.js';

let rerender = () => {};
const ui = { showAll: false };

export function render({ params, rerender: rr }) {
  rerender = rr;
  if (params[0]) return detail(params[0]);
  return list();
}

// ───────── Liste des fiches de séance
const filt = { subject: '', q: '' };
function list() {
  const cls = model.currentClass();
  const missing = needClass();
  if (missing) return h('div', { class: 'page' }, pageHeader('Préparations'), subTabs(), missing);
  const all = P.ofClass('session', cls.id).filter(s => (!filt.subject || s.subject === filt.subject) && (!filt.q || `${s.title} ${s.objective || ''}`.toLowerCase().includes(filt.q.toLowerCase())));
  const groups = new Map();
  for (const s of all) { const k = s.sequenceId || ''; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(s); }
  const keys = [...groups.keys()].sort((a, b) => (a ? P.sequenceTitle(store.get(a)) : '~').localeCompare(b ? P.sequenceTitle(store.get(b)) : '~', 'fr', { numeric: true }));
  return h('div', { class: 'page' },
    pageHeader('Fiches de séance', { favKey: 'preparer/preparations', subtitle: `${cls.name} · modèles réutilisables ; chaque date du cahier journal y renvoie par lien`,
      actions: [h('button', { class: 'btn btn-primary', type: 'button', 'data-testid': 'new-session', onclick: () => newSession(cls) }, icon('plus', 16), 'Nouvelle fiche'),
        h('button', { class: 'btn', type: 'button', 'data-testid': 'bulk-open', onclick: () => bulkDelete({ title: 'Supprimer des fiches de séance', items: P.ofClass('session', cls.id).sort((a, b) => (a.subject || '').localeCompare(b.subject || '')).map(s => ({ id: s.id, group: `${s.subject || 'Autre'} — ${store.get(s.sequenceId) ? P.sequenceTitle(store.get(s.sequenceId)) : 'hors séquence'}`, label: P.sessionTitle(s) })) }) }, icon('trash', 16), 'Supprimer…')] }),
    subTabs(),
    h('div', { class: 'filters' },
      h('input', { type: 'search', placeholder: 'Filtrer…', value: filt.q, 'aria-label': 'Filtrer', onchange: (e) => { filt.q = e.target.value; rerender(); } }),
      h('select', { 'aria-label': 'Discipline', onchange: (e) => { filt.subject = e.target.value; rerender(); } }, h('option', { value: '' }, 'Toutes disciplines'), model.subjects().map(s => h('option', { value: s, selected: filt.subject === s }, s)))),
    all.length ? keys.map(k => h('section', { class: 'card' },
      h('h2', {}, k ? h('a', { href: `#/sequence/${k}` }, P.sequenceTitle(store.get(k))) : 'Séances hors séquence'),
      h('ul', { class: 'session-list' }, groups.get(k).sort((a, b) => (a.order ?? 0) - (b.order ?? 0)).map(s => sessionLine(s)))))
      : emptyState('Aucune fiche de séance', 'Créez une fiche isolée ici, ou depuis une séquence pour qu’elle y soit numérotée.'));
}

export function sessionLine(s) {
  const occ = P.occurrencesOfSession(s.id);
  const done = occ.filter(o => o.status === 'faite').length;
  return h('li', {}, h('a', { href: `#/seance/${s.id}` }, P.sessionTitle(s)),
    h('span', { class: 'muted small' }, ` · ${s.subject || ''}${P.sessionDuration(s) ? ' · ' + model.durationLabel(P.sessionDuration(s)) : ''}`),
    s.mode === 'visite' ? badge('visite', 'info') : null,
    occ.length ? badge(`${done}/${occ.length} faite(s)`, done ? 'ok' : 'muted') : null);
}

/** Données d'une nouvelle fiche (discipline, déroulé de la discipline, séquence) : partagé avec « Préparer la semaine ». */
export function sessionData(cls, { sequenceId = null, subject = '', extra = {}, trameId = null } = {}) {
  const seq = sequenceId ? store.get(sequenceId) : null;
  const sub = subject || seq?.subject || '';
  return {
    classId: cls.id, sequenceId, title: '', subject: sub, subdomain: seq?.subdomain || '', levels: seq?.levels || [],
    order: sequenceId ? (P.sessionsOfSequence(sequenceId).at(-1)?.order ?? 0) + 1 : 0, mode: 'quotidien', teacherMode: 'dirigé',
    phases: P.phasesFor(sub, trameId), competencyIds: [], fileIds: [], manualRefs: [], copies: [], variants: [], checklist: {},
    ...(trameId ? { trameId } : {}),
    ...extra,
  };
}
/** Avant de créer une fiche : choisir la discipline (et, si on veut, la trame d'une activité : lecture, chant, danse…).
 *  La discipline donne le modèle de fiche et les phases par défaut ; tout reste modifiable ensuite sur la fiche.
 *  Renvoie { subject, trameId }, { subject: '' } pour « plus tard », null si on ferme. */
export function chooseSubject() {
  return new Promise((resolve) => {
    let done = false; let m;
    const pick = (v) => { done = true; m.close(); resolve(v); };
    const info = (sub) => {
      const d = P.derouleOf(sub);
      return `${P.modelFor(sub) === 'lve' ? 'Fiche langues vivantes' : 'Fiche classique'} · ${d ? `${d.steps.length} phases propres à la discipline` : 'phases habituelles'}`;
    };
    m = modal({ title: 'Nouvelle fiche : quelle discipline ?', wide: true, onClose: () => { if (!done) resolve(null); },
      body: h('div', { class: 'stack' },
        h('p', { class: 'small muted' }, 'La discipline choisit le bon modèle de fiche et les phases par défaut. Les petites étiquettes proposent la trame d’une activité précise. Tout reste modifiable ensuite sur la fiche.'),
        h('div', { class: 'subj-pick', 'data-testid': 'subject-pick' }, model.subjects().filter(x => x !== 'Autre').map(sub => {
          const tr = P.tramesFor(sub);
          return h('div', { class: 'subj-tile', vars: { '--c': model.subjectColor(sub) } },
            h('button', { class: 'subj-main', type: 'button', 'data-testid': 'subject-tile', 'data-subject': sub, onclick: () => pick({ subject: sub, trameId: null }) },
              h('strong', {}, sub), h('span', { class: 'small muted' }, info(sub))),
            tr.length ? h('div', { class: 'subj-trames' }, tr.map(t => h('button', { class: 'chip subj-trame', type: 'button', 'data-testid': 'subject-trame', 'data-trame': t.id,
              title: `Trame « ${t.label} » : ${t.steps.map(x => x[1]).join(' → ')}`, onclick: () => pick({ subject: sub, trameId: t.id }) }, P.trameShort(t)))) : null);
        })),
        h('button', { class: 'btn btn-small', type: 'button', 'data-testid': 'subject-later', onclick: () => pick({ subject: '', trameId: null }) }, 'Autre / je choisirai sur la fiche')) });
  });
}
export async function newSession(cls, { sequenceId = null, subject = '', extra = {}, go = true, trameId = null } = {}) {
  const seq = sequenceId ? store.get(sequenceId) : null;
  if (!subject && !seq?.subject && !extra.subject) {
    const v = await chooseSubject(); if (v === null) return null;
    subject = v.subject; trameId = v.trameId;
  }
  const s = await store.create('session', sessionData(cls, { sequenceId, subject, extra, trameId }), seq ? `Nouvelle séance dans ${seq.title}` : 'Nouvelle fiche de séance');
  if (go) location.hash = `#/seance/${s.id}`;
  return s;
}

// ───────── Fiche
function detail(id) {
  const s = store.get(id);
  if (!s || s.deletedAt) return h('div', { class: 'page' }, pageHeader('Fiche introuvable'), h('a', { href: '#/preparations' }, '← Fiches de séance'));
  const cls = store.get(s.classId);
  const seq = s.sequenceId ? store.get(s.sequenceId) : null;
  const visit = s.mode === 'visite';
  const full = visit || ui.showAll;
  const occ = P.occurrencesOfSession(s.id);
  const n = P.sessionNumber(s);
  const multi = (cls.levels || []).length > 1;
  const save = (patch, label, quiet = true) => store.update(s.id, patch, label, { quiet });
  const lve = P.modelOf(s) === 'lve';

  const ident = h('section', { class: 'card', id: 'etape-ident' }, h('h2', {}, 'Identification'),
    h('div', { class: 'grid-3' },
      bound({ label: 'Séquence', type: 'select', value: s.sequenceId || '', testid: 'f-sequence', options: [['', '— hors séquence —'], ...P.ofClass('sequence', cls.id).map(x => [x.id, P.sequenceTitle(x)])],
        onSave: async (v) => { await save({ sequenceId: v || null, order: v ? (P.sessionsOfSequence(v).at(-1)?.order ?? 0) + 1 : 0 }, 'Séquence de la séance', false); } }),
      h('div', { class: 'field' }, h('label', {}, 'Séance n°'), h('p', { class: 'static' }, n ? String(n) : '—')),
      bound({ label: 'Titre de la séance', type: 'text', value: s.title, testid: 'f-title', onSave: (v) => save({ title: v }, 'Titre') })),
    h('div', { class: 'grid-3' },
      bound({ label: 'Discipline / domaine', type: 'select', value: s.subject || '', options: ['', ...model.subjects()], testid: 'f-subject', onSave: async (v) => {
        await save({ subject: v }, 'Discipline', false);
        // fiche encore vide : on prend le déroulé de la discipline (rien n'est écrit dans les phases, donc rien n'est perdu)
        const cur = store.get(s.id), d = P.derouleOf(v);
        if (d && (cur.phases || []).every(P.phaseIsEmpty)) { await store.update(s.id, { phases: P.phasesFor(v) }, `Déroulé ${v}`); toast(`Phases du déroulé « ${v} »`); }
      } }),
      bound({ label: 'Sous-domaine', type: 'text', value: s.subdomain, suggestions: model.subjectDomains(s.subject), testid: 'f-subdomain', onSave: (v) => save({ subdomain: v }, 'Sous-domaine') }),
      bound({ label: 'Durée prévue (min)', type: 'number', value: s.duration, placeholder: String(P.sessionDuration({ phases: s.phases }) || ''), hint: 'Vide : somme des phases', onSave: (v) => save({ duration: v }, 'Durée') })),
    h('div', { class: 'row wrap fs-model', 'data-testid': 'fiche-model' },
      bound({ label: 'Modèle de fiche', type: 'select', value: lve ? 'lve' : 'classique', options: P.FICHE_MODELS, testid: 'f-model',
        hint: s.ficheModel ? 'choisi pour cette fiche' : `choisi d’après la discipline${s.subject ? ` (${s.subject})` : ''} : vous pouvez le changer`,
        onSave: (v) => save({ ficheModel: v }, 'Modèle de fiche', false) })),
    h('div', { class: 'grid-3' },
      bound({ label: 'Place dans la journée', type: 'text', value: s.place, placeholder: 'ex. début de journée, lundi matin', testid: 'f-place', onSave: (v) => save({ place: v }, 'Place') }),
      bound({ label: 'Organisation', type: 'text', value: s.organisation, placeholder: 'collectif / individuel / binômes / groupes', onSave: (v) => save({ organisation: v }, 'Organisation') }),
      bound({ label: 'Encadrement (cahier journal)', type: 'select', value: s.teacherMode || 'dirigé', options: PL.MODES.slice(0, 5).map(m => [m[0], m[1]]), onSave: (v) => save({ teacherMode: v }, 'Encadrement') }),
      h('div', { class: 'field' }, h('label', {}, 'Niveau(x)'), levelChips(s.levels || [], cls.levels || [], (v) => save({ levels: v }, 'Niveaux')))),
    bound({ type: 'checkbox', label: 'Séance de remédiation « si nécessaire » (faite seulement si besoin)', value: !!s.optional, testid: 'f-optional', onSave: (v) => save({ optional: v }, 'Séance si nécessaire') }),
    h('div', { class: 'field' }, h('label', {}, 'Dates (cahier journal)'),
      occ.length ? h('ul', { class: 'plain', 'data-testid': 'session-dates' }, occ.map(o => h('li', {}, h('a', { href: `#/cahier?d=${o.date}` }, `${model.frDate(o.date, { weekday: 'short', day: 'numeric', month: 'short' })} ${o.start || ''}`), ' ', badge(o.status, PL.OCC_STATUS[o.status]))))
        : h('p', { class: 'muted small' }, 'Pas encore programmée.')));

  const lvs = s.levels?.length ? s.levels : cls.levels;
  const objectifs = lve
    ? h('section', { class: 'card', id: 'etape-objectifs', 'data-testid': 'lve-objectifs' }, h('h2', {}, 'Objectifs — langues vivantes'),
      h('p', { class: 'small muted' }, `Cycle et niveau : ${[model.cycles(lvs).map(c => `cycle ${c}`).join(', '), lvs.join(', ')].filter(Boolean).join(' · ') || '—'}`),
      sectionFields(s.id, P.LVE_OBJECTIFS),
      h('h3', { class: 'h3' }, 'Objectifs linguistiques'), h('div', { class: 'grid-3' }, P.LVE_LINGUISTIQUES.map(f => sectionFields(s.id, [f]))),
      h('div', { class: 'row wrap' }, h('button', { type: 'button', class: 'btn btn-small', 'data-testid': 'lve-flashcards', onclick: () => flashcardsFromLexique(s.id) }, '🃏 Flashcards du lexique'),
        h('span', { class: 'small muted' }, 'Crée (ou complète) des flashcards à imprimer et à projeter avec les mots « lexicaux », reliées à cette fiche. Écrivez « dog = chien » pour ajouter la traduction.')),
      sectionFields(s.id, [P.SESSION_SECTIONS[0].fields.find(f => f.key === 'prerequis')]),
      competencyBlock(s.id, { levels: lvs }))
    : h('section', { class: 'card', id: 'etape-objectifs' }, h('h2', {}, 'Objectifs et compétences'), sectionFields(s.id, P.SESSION_SECTIONS[0].fields), competencyBlock(s.id, { levels: lvs }));
  const materiel = h('section', { class: 'card', id: 'etape-materiel' }, h('h2', {}, lve ? 'Supports et matériel utilisés' : 'Préparation matérielle'), sectionFields(s.id, P.SESSION_SECTIONS[1].fields), copiesBlock(s, cls), filesBlock(s.id, { title: 'Supports liés (à projeter, à imprimer, ressources)', roles: true }), manualRefsBlock(s.id));

  const variants = multi ? h('section', { class: 'card', id: 'etape-niveaux' }, h('h2', {}, 'Multiniveau : objectifs, consignes et supports par niveau'),
    h('p', { class: 'muted small' }, 'Pour une séance commune à plusieurs niveaux, précisez ce qui diffère.'),
    h('div', { class: 'grid-2' }, (s.levels?.length ? s.levels : cls.levels).map(l => {
      const v = (s.variants || []).find(x => x.level === l) || { level: l };
      const setV = (k) => (val) => { const cur = store.get(s.id).variants || []; const next = cur.some(x => x.level === l) ? cur.map(x => x.level === l ? { ...x, [k]: val } : x) : [...cur, { level: l, [k]: val }]; return save({ variants: next }, `Variante ${l}`); };
      return h('div', { class: 'variant' }, h('h3', {}, l),
        bound({ label: 'Objectif', value: v.objective, onSave: setV('objective') }),
        bound({ label: 'Consigne', value: v.consigne, onSave: setV('consigne') }),
        bound({ label: 'Support', value: v.support, onSave: setV('support') }));
    }))) : null;

  const adaptations = adaptationsBlock(s, cls);

  const phases = h('section', { class: 'card', id: 'etape-phases' },
    h('div', { class: 'card-head' }, h('h2', {}, `Déroulement — ${model.durationLabel(P.sessionDuration({ phases: s.phases })) || 'durées à compléter'}`),
      visit ? null : h('label', { class: 'inline' }, h('input', { type: 'checkbox', checked: ui.showAll, onchange: (e) => { ui.showAll = e.target.checked; rerender(); } }), 'Toutes les rubriques')),
    derouleBar(s),
    phaseBar(s),
    (s.phases || []).map((ph, i) => phaseCard(s, ph, i, full, lve)),
    h('div', { class: 'row' }, h('span', { class: 'muted' }, 'Ajouter une phase :'), Object.entries(P.PHASE_KINDS).map(([k, d]) =>
      h('button', { class: 'btn btn-small', type: 'button', onclick: () => save({ phases: [...(store.get(s.id).phases || []), { id: store.uid(), kind: k, title: '', duration: null }] }, 'Phase ajoutée', false) }, d.label))));

  const instit = lve && !P.SESSION_SECTIONS[2].fields.some(f => s[f.key]) ? null
    : h('section', { class: 'card', id: 'etape-instit' }, h('h2', {}, P.SESSION_SECTIONS[2].title), sectionFields(s.id, P.SESSION_SECTIONS[2].fields));
  const analyse = lve ? h('section', { class: 'card', id: 'etape-analyse', 'data-testid': 'lve-analyse' }, h('h2', {}, 'Analyse de la séance'),
    h('p', { class: 'small muted' }, 'Après la séance (ou pour une visite) : la page 2 de votre fiche d’anglais.'),
    h('h3', { class: 'h3' }, 'Qualités de l’enseignante'), sectionFields(s.id, P.LVE_ANALYSE.qualites),
    h('h3', { class: 'h3' }, 'Méthodes et résultats'), h('div', { class: 'grid-2' }, P.LVE_ANALYSE.methodes.map(f => sectionFields(s.id, [f]))),
    sectionFields(s.id, [P.LVE_ANALYSE.autre])) : null;
  const reuse = occ.filter(o => o.after && Object.values(o.after).some(Boolean));
  const after = h('section', { class: 'card', id: 'etape-apres' }, h('h2', {}, 'Après la séance'),
    h('p', { class: 'muted small' }, 'Le bilan se saisit pour chaque date dans le cahier journal : il ne modifie pas cette fiche, qui reste réutilisable.'),
    reuse.length ? h('div', { class: 'table-wrap' }, h('table', { class: 'table' }, h('thead', {}, h('tr', {}, h('th', {}, 'Date'), P.AFTER_FIELDS.map(f => h('th', {}, f.label)))),
      h('tbody', {}, reuse.map(o => h('tr', {}, h('td', {}, h('a', { href: `#/cahier?d=${o.date}` }, model.frShort(o.date))), P.AFTER_FIELDS.map(f => h('td', {}, o.after[f.key] || ''))))))) : h('p', { class: 'muted' }, 'Aucun bilan saisi pour l’instant.'),
    bound({ label: 'Notes pour la prochaine utilisation de la fiche', value: s.reuseNotes, onSave: (v) => save({ reuseNotes: v }, 'Notes de réutilisation') }));

  const checklist = visit ? h('section', { class: 'card', id: 'etape-visite' }, h('h2', {}, 'Checklist avant visite / INSPE'),
    h('div', { class: 'checklist' }, P.VISIT_CHECKLIST.map(([k, l]) => bound({ type: 'checkbox', label: l, value: s.checklist?.[k], onSave: (v) => save({ checklist: { ...(store.get(s.id).checklist || {}), [k]: v } }, `Checklist : ${l}`) })))) : null;

  const links = linksSection(s);

  return h('div', { class: 'page' },
    h('p', {}, seq ? h('a', { href: `#/sequence/${seq.id}`, class: 'back' }, `← ${P.sequenceTitle(seq)}`) : h('a', { href: '#/preparations', class: 'back' }, '← Fiches de séance')),
    pageHeader(P.sessionTitle(s), { subtitle: [cls.name, s.subject, (s.levels?.length ? s.levels : cls.levels).join(', '), s.copiedFrom ? 'copie indépendante' : null].filter(Boolean).join(' · '),
      actions: [
        h('div', { class: 'seg', role: 'group', 'aria-label': 'Niveau de détail' }, [['quotidien', 'Quotidien'], ['visite', 'Visite']].map(([m, l]) =>
          h('button', { type: 'button', class: (s.mode || 'quotidien') === m ? 'on' : '', 'data-testid': `mode-${m}`, onclick: () => save({ mode: m }, `Mode ${l}`, false) }, l))),
        h('button', { class: 'btn btn-primary', type: 'button', 'data-testid': 'schedule', onclick: () => scheduleDialog(s, cls) }, icon('calendar', 16), 'Programmer'),
        h('button', { class: 'btn', type: 'button', 'data-testid': 'print-session', onclick: () => printDialog(s) }, icon('print', 16), 'Imprimer ou exporter'),
        h('button', { class: 'btn', type: 'button', 'data-testid': 'session-live', title: 'Projeter la fiche phase par phase, avec la consigne et un minuteur', onclick: async () => (await import('./live.js')).launchSession(s.id) }, '▶ Lancer la séance'),
        // Les actions moins fréquentes sont rangées dans « Plus » (la barre reste sur une ligne, même sur téléphone).
        h('details', { class: 'more' }, h('summary', { class: 'btn', 'data-testid': 'session-more' }, 'Plus ▾'), h('div', { class: 'more-menu' },
        h('button', { class: 'btn', type: 'button', 'data-testid': 'duplicate-session', title: 'Crée une copie indépendante : la modifier ne change pas cette fiche', onclick: async () => { const c = await P.duplicateSession(s.id); toast('Copie indépendante créée'); location.hash = `#/seance/${c.id}`; } }, icon('copy', 16), 'Dupliquer'),
        h('a', { class: 'btn', href: `#/dossiers?s=${s.id}${(() => { const o = P.occurrencesOfSession(s.id).filter(x => x.status !== 'reportée').map(x => x.date).sort(); const d = o.find(x => x >= model.todayIso()) || o.at(-1); return d ? `&d=${d}` : ''; })()}`, 'data-testid': 'visit-dossier', title: 'Fiche, séquence, progression et cahier journal du jour, imprimés ensemble' }, 'Dossier de visite'),
        h('button', { class: 'btn btn-ghost-danger', type: 'button', 'aria-label': 'Mettre à la corbeille', onclick: async () => {
          const planned = occ.filter(o => o.status === 'prévue').length;
          if (!await confirmDialog('Mettre la fiche à la corbeille ?', `${occ.length ? `Elle est utilisée à ${occ.length} date(s) du cahier journal${planned ? `, dont ${planned} à venir` : ''}. Ces dates gardent le lien et retrouveront la fiche si vous la restaurez. ` : ''}Vous pourrez la restaurer depuis la corbeille.`, { confirmLabel: 'Mettre à la corbeille', danger: true })) return;
          await store.remove(s.id, `Fiche « ${s.title} » mise à la corbeille`); location.hash = seq ? `#/sequence/${seq.id}` : '#/preparations';
        } }, icon('trash', 16), 'Mettre à la corbeille')))] }),
    s.copiedFrom && store.get(s.copiedFrom) ? h('p', { class: 'muted small' }, 'Copie de ', h('a', { href: `#/seance/${s.copiedFrom}` }, P.sessionTitle(store.get(s.copiedFrom))), ' : les deux fiches évoluent séparément.') : null,
    visit ? h('p', { class: 'muted small' }, 'Mode visite : toutes les rubriques sont affichées et imprimées. Ce modèle reprend votre fiche personnelle ; il n’est pas un format imposé par l’inspection.') : null,
    h('div', { class: 'fs-layout' }, stepsNav(s, { multi, visit, reuse, save }),
      h('div', { class: 'fs-main' }, ident, objectifs, materiel, variants, adaptations, phases, instit, analyse,
        h('section', { class: 'card', id: 'etape-ink', 'data-testid': 'ink-card' }, h('h2', {}, '✍️ Notes à la main et mémos vocaux'),
          inkPad({ get: () => store.get(s.id)?.ink, save: (ink) => store.update(s.id, { ink }, 'Notes manuscrites', { quiet: true }) }),
          memoBlock({ get: () => store.get(s.id)?.memos, save: (memos) => store.update(s.id, { memos }, 'Mémos vocaux', { quiet: true }) })),
        after, checklist, links)));
}

// ───────── Fiche par étapes (design I) : sommaire avec l'état de chaque étape, prête pour une visite x/10
const filled = (v) => Array.isArray(v) ? v.length > 0 : v != null && String(v).trim() !== '';
function stepsNav(s, { multi, visit, reuse, save }) {
  const any = (fields) => fields.some(f => filled(s[f.key]));
  const lve = P.modelOf(s) === 'lve';
  const steps = [
    ['ident', 'Identification', filled(s.title) && filled(s.subject)],
    ['objectifs', 'Objectifs', lve ? any([...P.LVE_OBJECTIFS, ...P.LVE_LINGUISTIQUES]) : filled(s.objective) || filled(s.competencyIds)],
    ['materiel', 'Matériel', any(P.SESSION_SECTIONS[1].fields) || filled(s.fileIds) || filled(s.copies)],
    multi ? ['niveaux', 'Multiniveau', filled(s.variants)] : null,
    ['diff', 'Différenciation', filled(s.adaptations)],
    ['phases', 'Déroulement', filled(s.phases) && s.phases.every(ph => Number(ph.duration) > 0)],
    lve ? ['analyse', 'Analyse', any([...P.LVE_ANALYSE.qualites, ...P.LVE_ANALYSE.methodes, P.LVE_ANALYSE.autre])] : ['instit', 'Institutionnalisation', any(P.SESSION_SECTIONS[2].fields)],
    ['apres', 'Après la séance', reuse.length > 0 || filled(s.reuseNotes)],
  ].filter(Boolean);
  const done = steps.filter(x => x[2]).length;
  const ck = P.VISIT_CHECKLIST.filter(([k]) => s.checklist?.[k]).length;
  const go = (k) => document.getElementById(`etape-${k}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  return h('nav', { class: 'fs-steps', 'aria-label': 'Étapes de la fiche', 'data-testid': 'session-steps' },
    h('div', { class: 'fs-steps-head' }, h('strong', {}, 'Étapes'), h('span', { class: 'muted small' }, `${done}/${steps.length} remplies`)),
    h('ol', {}, steps.map(([k, l, ok], i) => h('li', {}, h('button', { type: 'button', class: `fs-step ${ok ? 'ok' : ''}`, 'data-testid': `step-${k}`, onclick: () => go(k) },
      h('span', { class: 'fs-num', 'aria-hidden': 'true' }, ok ? '♡' : String(i + 1)), h('span', {}, l), h('span', { class: 'sr-only' }, ok ? ' (remplie)' : ' (à compléter)'))))),
    h('div', { class: 'fs-visit', 'data-testid': 'visit-ready' },
      h('span', {}, 'Prête pour une visite'), h('strong', {}, `${ck}/${P.VISIT_CHECKLIST.length}`),
      h('span', { class: 'cj-bar' }, h('span', { style: { width: `${Math.round(ck / P.VISIT_CHECKLIST.length * 100)}%` } })),
      visit ? h('button', { class: 'btn btn-small', type: 'button', onclick: () => go('visite') }, 'Voir la checklist')
        : h('button', { class: 'btn btn-small', type: 'button', 'data-testid': 'visit-open', title: 'Passe la fiche en mode Visite : toutes les rubriques et la checklist', onclick: () => save({ mode: 'visite' }, 'Mode Visite', false) }, 'Ouvrir la checklist')));
}

/** Barre des durées : une bande colorée par phase, proportionnelle à sa durée. */
const PHASE_TONES = { rappel: 'var(--p-ciel, #d7e8fa)', recherche: 'var(--p-peche, #fbdccb)', institution: 'var(--p-lavande, #e3dbfa)', entrainement: 'var(--p-menthe, #d6f0e3)', bilan: 'var(--p-vanille, #fbebb5)', libre: 'var(--p-rose, #f8d6e2)' };
function phaseBar(s) {
  const list = (s.phases || []).map((ph, i) => ({ ph, i, d: Number(ph.duration) || 0 }));
  const total = list.reduce((a, x) => a + x.d, 0);
  if (!list.length || !total) return null;
  return h('div', { class: 'fs-phasebar', 'data-testid': 'phase-bar', role: 'img', 'aria-label': `Durées : ${list.map(x => `phase ${x.i + 1} ${x.d} min`).join(', ')}` },
    list.filter(x => x.d).map(x => h('span', { style: { flexGrow: String(x.d), background: PHASE_TONES[x.ph.kind] || PHASE_TONES.libre }, title: `${x.ph.title || P.PHASE_KINDS[x.ph.kind]?.label || 'Phase'} · ${x.d} min` },
      h('b', {}, `P${x.i + 1}`), `\u00a0· ${x.d} min`)));
}

/** Différenciation par élèves (ou groupes) : les aides enregistrées sont proposées, jamais appliquées d'office. */
function adaptationsBlock(s, cls) {
  const list = s.adaptations || [];
  const students = model.studentsOfClass(cls.id);
  const groups = G.groupsOf(cls.id);
  const name = (id) => { const st = store.get(id); return st ? st.firstName : '?'; };
  const save = (next, label, quiet = true) => store.update(s.id, { adaptations: next }, label, { quiet });
  const F = [['objective', 'Objectif adapté'], ['consigne', 'Consigne'], ['support', 'Support'], ['quantite', 'Quantité'], ['modalite', 'Modalité de réponse'], ['temps', 'Temps']];
  return h('section', { class: 'card', id: 'etape-diff' }, h('div', { class: 'card-head' }, h('h2', {}, 'Différenciation par élèves ou groupes'),
      h('button', { class: 'btn btn-small', type: 'button', 'data-testid': 'add-adaptation', onclick: async () => {
        const items = [...groups.map(g => ({ id: `g:${g.id}`, label: g.name, group: 'Groupes' })), ...students.map(({ student: x }) => ({ id: x.id, label: `${x.firstName} ${x.lastName}`, group: 'Élèves' }))];
        const sel = await pickMany({ title: 'Pour quels élèves ou groupes ?', items });
        if (!sel?.length) return;
        const ids = [...new Set(sel.flatMap(x => x.startsWith('g:') ? (G.groupById(x.slice(2))?.memberIds || []) : [x]))];
        const groupIds = sel.filter(x => x.startsWith('g:')).map(x => x.slice(2));
        await save([...list, { id: store.uid(), studentIds: ids, groupIds }], 'Adaptation ajoutée', false);
      } }, '+ Adaptation')),
    h('p', { class: 'muted small' }, 'Adaptez objectif, consigne, support, quantité, modalité de réponse ou temps. Les aides déjà notées sur les fiches des élèves sont proposées : vous choisissez.'),
    list.length ? list.map(a => {
      const aids = store.all('aid').filter(x => (a.studentIds || []).includes(x.studentId) && x.active !== false);
      const upd = (k) => (v) => save(store.get(s.id).adaptations.map(x => x.id === a.id ? { ...x, [k]: v } : x), `Adaptation : ${k}`);
      return h('div', { class: 'variant', 'data-testid': 'adaptation' },
        h('div', { class: 'linked-head' }, h('strong', {}, [...(a.groupIds || []).map(g => G.groupById(g)?.name).filter(Boolean), ...(a.studentIds || []).map(name)].join(', ') || 'Aucun élève'),
          iconBtn('trash', 'Retirer l’adaptation', () => save(list.filter(x => x.id !== a.id), 'Adaptation retirée', false))),
        aids.length ? h('div', { class: 'row small' }, h('span', { class: 'muted' }, 'Aides enregistrées :'), aids.map(ai => h('button', { class: 'btn btn-small', type: 'button', title: `Ajouter au support (${name(ai.studentId)})`,
          onclick: () => save(store.get(s.id).adaptations.map(x => x.id === a.id ? { ...x, support: [x.support, ai.label].filter(Boolean).join(' ; ') } : x), 'Aide reprise dans l’adaptation', false) }, `${ai.label}${ai.effects?.at(-1) ? ' (' + ai.effects.at(-1).effect + ')' : ''}`))) : null,
        h('div', { class: 'fields' }, F.map(([k, l]) => bound({ label: l, value: a[k], compact: true, onSave: upd(k) }))));
    }) : h('p', { class: 'muted small' }, 'Aucune adaptation.'));
}

/** Mots du lexique : « dog, cat » ou une ligne par mot ; « dog = chien », « dog : chien », « dog (chien) » donnent la traduction. */
export function lexiqueWords(text = '') {
  return String(text).split(/[,;\n]+/).map(x => x.trim()).filter(Boolean).map(x => {
    const m = x.match(/^(.+?)\s*(?:=|:|→|->|\()\s*(.+?)\)?$/);
    return m ? { a: m[1].trim(), b: m[2].trim() } : { a: x, b: '' };
  }).filter(w => w.a.length <= 60);
}
async function flashcardsFromLexique(sid) {
  const s = store.get(sid); const words = lexiqueWords(s.lingLexicaux);
  if (!words.length) { toast('Écrivez d’abord les mots dans « Lexicaux » (ex. dog, cat, rabbit)', { kind: 'error' }); return; }
  const J = await import('../jeux.js');
  let g = J.gamesOfSession(sid).find(x => x.kind === 'flashcards' && !x.deletedAt);
  if (g) {
    const have = new Set((g.items || []).map(i => String(i.a).toLowerCase()));
    const add = words.filter(w => !have.has(w.a.toLowerCase()));
    if (add.length) await store.update(g.id, { items: [...(g.items || []), ...add] }, `${add.length} mot(s) ajouté(s) aux flashcards`);
    toast(add.length ? `${add.length} mot(s) ajouté(s) aux flashcards` : 'Les flashcards ont déjà tous ces mots');
  } else {
    g = await store.create('game', { title: `Flashcards — ${s.theme || s.title || 'lexique'}`, kind: 'flashcards', subject: s.subject || 'Langues vivantes', level: (s.levels || [])[0] || '',
      sessionId: sid, consigne: '', items: words, options: { bingoCards: 6, bingoSize: 4 } }, 'Flashcards du lexique');
    toast(`Flashcards créées (${words.length} mots) : ajoutez une image à chaque mot si vous voulez`);
  }
  location.hash = `#/jeux/${g.id}`;
}

// Déroulé de la discipline : l'appliquer à cette fiche, ou enregistrer les phases de cette fiche comme déroulé de la discipline.
/** Choisir une autre trame de la bibliothèque pour cette fiche : les phases sont renommées, rien d'écrit n'est perdu. */
async function applyTrame(s, id) {
  const t = P.trameById(id); if (!t) return;
  const cur = store.get(s.id); const steps = P.trameSteps(t);
  const phases = P.applyDeroule(cur.phases || [], steps).map((ph, i) => (steps[i]?.capacites && !ph.capacites ? { ...ph, capacites: steps[i].capacites } : ph));
  await store.update(s.id, { phases, trameId: t.id }, `Trame « ${t.label} »`);
  toast(`Phases selon la trame « ${t.label} » (rien n’est effacé)`, { action: 'Annuler', onAction: () => store.undo() });
}
function derouleBar(s) {
  if (!s.subject) return null;
  const tr = P.tramesFor(s.subject), cur = P.trameOf(s);
  const trames = h('div', { class: 'row wrap' },
    h('label', { class: 'inline small' }, 'Trame', h('select', { 'data-testid': 'trame-select', onchange: (e) => e.target.value && applyTrame(s, e.target.value) },
      h('option', { value: '' }, '— choisir une trame —'),
      (tr.length ? tr : P.TRAMES).map(t => h('option', { value: t.id, selected: s.trameId === t.id }, t.label)),
      tr.length ? h('optgroup', { label: 'Autres disciplines' }, P.TRAMES.filter(t => !tr.includes(t)).map(t => h('option', { value: t.id, selected: s.trameId === t.id }, t.label))) : null)),
    cur ? h('p', { class: 'vigilance', 'data-testid': 'vigilance' }, h('b', {}, 'Points de vigilance : '), cur.vigilance) : null);
  const d = P.derouleOf(s.subject);
  const same = d && d.steps.length === (s.phases || []).length && d.steps.every((x, i) => x.title === (s.phases[i].title || '') && x.kind === s.phases[i].kind);
  return h('div', { class: 'row wrap deroule-bar', 'data-testid': 'deroule-bar' },
    h('span', { class: 'small muted' }, d ? `Déroulé ${s.subject}${d.own ? '' : ' (proposé)'} : ${d.steps.map(x => x.title || P.PHASE_KINDS[x.kind]?.label).join(' → ')}` : `Pas encore de déroulé pour ${s.subject}.`),
    d && !same ? h('button', { class: 'btn btn-small', type: 'button', 'data-testid': 'deroule-apply', onclick: async () => {
      await store.update(s.id, { phases: P.applyDeroule(store.get(s.id).phases || [], d.steps) }, `Déroulé ${s.subject} appliqué`);
      toast(`Phases renommées selon le déroulé ${s.subject} (rien n’est effacé)`, { action: 'Annuler', onAction: () => store.undo() });
    } }, `Appliquer le déroulé ${s.subject}`) : null,
    h('button', { class: 'btn btn-small', type: 'button', 'data-testid': 'deroule-save', title: `Enregistrer ces phases comme déroulé ${s.subject} : les prochaines fiches de cette discipline commenceront avec ces phases`, onclick: async () => {
      await P.saveDeroule(s.subject, store.get(s.id).phases || []); toast(`Déroulé ${s.subject} enregistré pour les prochaines fiches`);
    } }, 'Enregistrer comme déroulé'),
    trames);
}

function phaseCard(s, ph, i, full, lve = false) {
  const def0 = P.PHASE_KINDS[ph.kind] || P.PHASE_KINDS.libre;
  // Modèle « langues vivantes » : les 4 colonnes de la fiche (ce que dit la PE, ce que font les élèves, capacités)
  const def = lve ? { ...def0, fields: P.LVE_PHASE_FIELDS } : def0;
  const update = (patch, label, quiet = true) => store.update(s.id, { phases: store.get(s.id).phases.map(x => x.id === ph.id ? { ...x, ...patch } : x) }, label, { quiet });
  const essential = lve ? ['duration', 'enseignant', 'eleves', 'capacites'] : ['duration', 'but', 'consigne', 'exercices', 'question', 'trace', 'tableau', 'verification', 'suite'];
  const fields = def.fields.filter(f => full || essential.includes(f.key) || ph[f.key]);
  const hidden = def.fields.length - fields.length;
  const move = (dir) => { const arr = store.get(s.id).phases.slice(); const j = i + dir; if (j < 0 || j >= arr.length) return; [arr[i], arr[j]] = [arr[j], arr[i]]; return store.update(s.id, { phases: arr }, 'Phase déplacée'); };
  const card = h('div', { class: 'phase', 'data-testid': 'phase' },
    h('div', { class: 'phase-head' },
      h('strong', {}, `Phase ${i + 1} — `),
      bound({ type: 'select', value: ph.kind, options: Object.entries(P.PHASE_KINDS).map(([k, d]) => [k, d.label]), onSave: (v) => update({ kind: v }, 'Type de phase', false) }),
      bound({ type: 'text', value: ph.title, placeholder: 'titre (facultatif)', compact: true, onSave: (v) => update({ title: v }, 'Titre de phase') }),
      h('span', { class: 'row-actions' }, iconBtn('up', 'Monter', () => move(-1)), iconBtn('down', 'Descendre', () => move(1)),
        iconBtn('trash', 'Supprimer la phase', async () => { await store.update(s.id, { phases: store.get(s.id).phases.filter(x => x.id !== ph.id) }, 'Phase supprimée'); toast('Phase supprimée', { action: 'Annuler', onAction: () => store.undo() }); }))),
    h('div', { class: 'phase-grid' }, fields.map(f => bound({ ...f, value: ph[f.key], testid: `ph-${f.key}`, onSave: (v) => update({ [f.key]: v }, `${def.label} : ${f.label}`) }))),
    /eps|éducation physique/i.test(s.subject || '') || diagramsOfPhase(s.id, ph.id).length ? phaseDiagrams(s, ph) : null,
    hidden ? h('p', { class: 'muted small' }, `${hidden} rubrique(s) vide(s) masquée(s) — cochez « Toutes les rubriques » ou passez en mode Visite.`) : null);
  card.style.setProperty('--tone', PHASE_TONES[ph.kind] || PHASE_TONES.libre);
  return card;
}

function copiesBlock(s, cls) {
  const copies = s.copies || [];
  const save = (next, label, quiet = true) => store.update(s.id, { copies: next }, label, { quiet });
  const n = model.studentsOfClass(cls.id).filter(x => !(s.levels?.length) || s.levels.includes(x.enrollment.level)).length;
  return h('div', { class: 'linked' },
    h('div', { class: 'linked-head' }, h('strong', {}, 'Photocopies'), h('button', { class: 'btn btn-small', type: 'button', 'data-testid': 'add-copy', onclick: () => save([...copies, { id: store.uid(), label: '', perStudent: 1, extra: 2 }], 'Photocopie ajoutée', false) }, 'Ajouter')),
    copies.length ? h('div', { class: 'stack-sm' }, copies.map(c => h('div', { class: 'copy-row' },
      bound({ type: 'text', value: c.label, placeholder: 'document (ex. fiche exercices p. 12)', compact: true, onSave: (v) => save(store.get(s.id).copies.map(x => x.id === c.id ? { ...x, label: v } : x), 'Photocopie') }),
      h('label', { class: 'inline small' }, 'par élève', bound({ type: 'number', value: c.perStudent, onSave: (v) => save(store.get(s.id).copies.map(x => x.id === c.id ? { ...x, perStudent: v } : x), 'Photocopie', false) })),
      h('label', { class: 'inline small' }, '+ en plus', bound({ type: 'number', value: c.extra, onSave: (v) => save(store.get(s.id).copies.map(x => x.id === c.id ? { ...x, extra: v } : x), 'Photocopie', false) })),
      h('span', { class: 'muted small' }, `= ${n * (Number(c.perStudent) || 0) + (Number(c.extra) || 0)} ex. (${n} élèves)`),
      iconBtn('x', 'Retirer', () => save(copies.filter(x => x.id !== c.id), 'Photocopie retirée', false))))) : h('p', { class: 'muted small' }, 'Le nombre d’exemplaires est calculé à partir des élèves inscrits, et regroupé chaque semaine dans le cahier journal.'));
}

function linksSection(s) {
  const progRows = store.all('progression').flatMap(p => (p.rows || []).filter(r => r.sessionId === s.id || (!r.sessionId && r.sequenceId && r.sequenceId === s.sequenceId)).map(r => ({ p, r })));
  const lessons = store.all('lesson').filter(l => (l.sessionIds || []).includes(s.id));
  const hw = store.all('homework').filter(x => x.sessionId === s.id);
  return h('section', { class: 'card' }, h('h2', {}, 'Liens'),
    h('ul', { class: 'plain' },
      h('li', {}, h('strong', {}, 'Progression : '), progRows.length ? progRows.map(({ p, r }) => h('a', { href: `#/progression/${p.id}` }, `${p.subject} S${r.week} (${r.status})`)).reduce((a, x) => [...a, a.length ? ', ' : '', x], []) : h('span', { class: 'muted' }, 'non reliée')),
      h('li', {}, h('strong', {}, 'Leçons : '), lessons.length ? lessons.map(l => h('a', { href: `#/lecons?open=${l.id}` }, `n° ${l.number} ${l.title}`)).reduce((a, x) => [...a, a.length ? ', ' : '', x], []) : h('span', { class: 'muted' }, 'aucune'),
        ' ', h('button', { class: 'btn btn-link small', type: 'button', onclick: async () => {
          const items = store.all('lesson').filter(l => l.classId === s.classId).map(l => ({ id: l.id, label: `n° ${l.number} — ${l.title}`, detail: l.subject }));
          const sel = await pickMany({ title: 'Leçons liées à cette séance', items, selected: lessons.map(l => l.id), emptyText: 'Aucune leçon : créez-en dans Préparer › Leçons.' });
          if (!sel) return;
          await store.batch(store.all('lesson').filter(l => l.classId === s.classId).map(l => {
            const has = (l.sessionIds || []).includes(s.id), want = sel.includes(l.id);
            return has === want ? null : { id: l.id, patch: { sessionIds: want ? [...(l.sessionIds || []), s.id] : l.sessionIds.filter(x => x !== s.id) } };
          }).filter(Boolean), 'Leçons liées');
        } }, 'modifier')),
      h('li', {}, h('strong', {}, 'Diaporama : '), slideshowsOf(s.id).length ? slideshowsOf(s.id).map(d => h('a', { href: `#/diaporamas/${d.id}` }, d.title)).reduce((a, x) => [...a, a.length ? ', ' : '', x], [])
        : h('button', { class: 'btn btn-link small', type: 'button', 'data-testid': 'session-diapo', onclick: async () => { const d = await createFor(s); location.hash = `#/diaporamas/${d.id}`; } }, 'créer depuis cette fiche')),
      h('li', {}, h('strong', {}, 'Jeux : '), gamesOfSession(s.id).length ? gamesOfSession(s.id).map(x => h('a', { href: `#/jeux/${x.id}` }, x.title)).reduce((a, x) => [...a, a.length ? ', ' : '', x], []) : h('span', { class: 'muted' }, 'aucun'), ' ', h('a', { class: 'btn btn-link small', href: '#/jeux' }, 'jeux')),
      h('li', {}, h('strong', {}, 'Devoirs : '), hw.length ? hw.map(x => `${x.title} (pour le ${model.frShort(x.dueDate)})`).join(', ') : h('span', { class: 'muted' }, 'aucun'), ' ', h('a', { class: 'btn btn-link small', href: `#/devoirs?session=${s.id}` }, 'ajouter'))));
}

/** Programmer la fiche à une date : crée une séance datée liée (pas une copie). */
/** Impression ou export PDF : rubriques à cocher et choix de la mise en page (tableau ou sans tableau). Choix retenus dans les réglages. */
export function printDialog(s, { blank = false } = {}) {
  if (P.modelOf(s) === 'lve') return printDialogLve(s, { blank });
  const saved = store.getSettings().ficheExport || {};
  const hidden = new Set(saved.hidden || []);
  let layout = saved.layout || 'tableau';
  const boxes = [];
  const segBtns = FICHE_LAYOUTS.map(([k, l]) => h('button', { type: 'button', class: layout === k ? 'on' : '', 'data-testid': `layout-${k}`, onclick: (ev) => { layout = k; segBtns.forEach(b => b.classList.toggle('on', b === ev.currentTarget)); } }, l));
  const setAll = (v) => boxes.forEach(b => { b.checked = v; });
  // Version vierge : même fenêtre (avant, un bouton à part dans la barre de la fiche).
  const blankBox = h('input', { type: 'checkbox', checked: blank, 'data-testid': 'print-blank-session' });
  const colors = printStyleChooser();
  const body = h('div', { class: 'print-opts' },
    h('label', { class: 'inline' }, blankBox, 'Version vierge, à remplir à la main (titres et cases vides)'),
    colors.el,
    h('p', { class: 'print-opts-label' }, 'Mise en page'),
    h('div', { class: 'seg', role: 'group', 'aria-label': 'Mise en page' }, segBtns),
    h('p', { class: 'muted small' }, 'Tableau : votre fiche actuelle, en paysage. Tableau par discipline : en-tête en cases, points de vigilance et déroulement en 5 colonnes (organisation, consignes, critères, remédiations), en paysage. Sans tableau : les rubriques les unes sous les autres, en portrait. Les cases à cocher ci-dessous s’appliquent au tableau actuel et au « sans tableau ».'),
    h('div', { class: 'row', style: { gap: '8px', alignItems: 'center', marginTop: '10px' } }, h('p', { class: 'print-opts-label', style: { margin: 0, flex: 1 } }, 'À afficher sur la fiche'),
      h('button', { type: 'button', class: 'btn btn-small', onclick: () => setAll(true) }, 'Tout cocher'), h('button', { type: 'button', class: 'btn btn-small', onclick: () => setAll(false) }, 'Tout décocher')),
    FICHE_PARTS.map(g => h('fieldset', { class: 'print-opts-group' }, h('legend', {}, g.group),
      h('div', { class: 'chips' }, g.items.map(([k, l]) => { const b = h('input', { type: 'checkbox', value: k, checked: !hidden.has(k), 'data-testid': `part-${k}` }); boxes.push(b); return h('label', { class: 'chip' }, b, l); })))),
    h('p', { class: 'muted small' }, 'Pour un PDF, choisissez « Enregistrer au format PDF » dans la fenêtre d’impression. Les rubriques vides ne sont imprimées qu’en mode Visite.'));
  modal({ title: 'Imprimer ou exporter la fiche', body, actions: [
    { label: 'Annuler', onClick: () => {} },
    { label: 'Imprimer / PDF', primary: true, testid: 'print-session-go', onClick: async () => {
      const off = boxes.filter(b => !b.checked).map(b => b.value);
      await store.setSettings({ ficheExport: { layout, hidden: off } }); await colors.save();
      const show = new Set(boxes.filter(b => b.checked).map(b => b.value));
      printDocument(printSession(s.id, { blank: blankBox.checked, show, layout }), { orientation: layout === 'blocs' ? 'portrait' : 'landscape' });
    } }] });
}

// Fiche « langues vivantes » : tableau (modèle d'anglais) ou sans tableau ; version vierge et page d'analyse au choix.
function printDialogLve(s, { blank = false } = {}) {
  const saved = store.getSettings().ficheExportLve || {};
  const blankBox = h('input', { type: 'checkbox', checked: blank, 'data-testid': 'print-blank-session' });
  const anaBox = h('input', { type: 'checkbox', checked: saved.analyse !== false, 'data-testid': 'part-analyse' });
  const colors = printStyleChooser();
  let layout = FICHE_LAYOUTS_LVE.some(x => x[0] === saved.layout) ? saved.layout : 'tableau';
  const segBtns = FICHE_LAYOUTS_LVE.map(([k, l]) => h('button', { type: 'button', class: layout === k ? 'on' : '', 'data-testid': `layout-${k}`, onclick: (ev) => { layout = k; segBtns.forEach(b => b.classList.toggle('on', b === ev.currentTarget)); } }, l));
  modal({ title: 'Imprimer ou exporter la fiche (langues vivantes)', body: h('div', { class: 'print-opts' },
      h('label', { class: 'inline' }, blankBox, 'Version vierge, à remplir à la main'),
      h('label', { class: 'inline' }, anaBox, 'Ajouter la page 2 « Analyse de la séance » (qualités de l’enseignante, méthodes et résultats)'),
      h('p', { class: 'print-opts-label' }, 'Mise en page'),
      h('div', { class: 'seg', role: 'group', 'aria-label': 'Mise en page' }, segBtns),
      colors.el,
      h('p', { class: 'muted small' }, 'Modèle de votre fiche de préparation d’anglais, en portrait. Pour un PDF, choisissez « Enregistrer au format PDF ».')),
    actions: [{ label: 'Annuler', onClick: () => {} }, { label: 'Imprimer / PDF', primary: true, testid: 'print-session-go', onClick: async () => {
      await store.setSettings({ ficheExportLve: { analyse: anaBox.checked, layout } }); await colors.save();
      printDocument(printSession(s.id, { blank: blankBox.checked, layout, show: new Set(anaBox.checked ? ['analyse'] : []) }), { orientation: 'portrait' });
    } }] });
}

export function scheduleDialog(s, cls) {
  let date = nextSchoolDay(cls, model.todayIso());
  const body = h('div', { class: 'form' });
  const draw = () => {
    const plan = PL.dayPlan(cls, date);
    const slots = plan.entries.filter(e => e.kind === 'slot' || (e.kind === 'occ' && e.status === 'prévue'));
    const dateInput = h('input', { type: 'date', value: date, 'data-testid': 'schedule-date', onchange: (e) => { date = e.target.value; draw(); } });
    body.replaceChildren(field('Date', dateInput),
      plan.school.ok ? null : h('p', { class: 'warn' }, plan.school.reason),
      slots.length ? h('div', {}, h('p', {}, 'Choisir un créneau de l’emploi du temps :'), h('div', { class: 'quick-list' }, slots.map(e => h('button', { class: 'quick-item', type: 'button', 'data-testid': 'slot-choice', onclick: async () => {
        if (e.sessionId && e.sessionId !== s.id && !await confirmDialog('Créneau déjà préparé', `« ${e.title} » est déjà prévue sur ce créneau. La remplacer par cette fiche ? L’autre fiche n’est pas supprimée.`, { confirmLabel: 'Remplacer' })) return;
        await PL.patchEntry(e, cls, { sessionId: s.id, subject: s.subject || e.subject, levels: e.levels?.length ? e.levels : (s.levels || []), mode: e.mode || s.teacherMode }, `« ${s.title} » programmée le ${model.frShort(date)}`);
        m.close(); toast(`Programmée le ${model.frDate(date)} à ${e.start}`, { action: 'Voir', onAction: () => { location.hash = `#/cahier?d=${date}`; } });
      } }, h('strong', {}, `${e.start}–${e.end} · ${e.subject || ''}`), h('span', { class: 'muted' }, e.sessionId ? `déjà prévu : ${e.title}` : (e.title || 'créneau libre')))))) : h('p', { class: 'muted' }, 'Aucun créneau dans l’emploi du temps ce jour-là.'),
      h('h3', {}, 'Ou à un horaire précis'),
      h('div', { class: 'grid-3' }, field('Début', h('input', { type: 'time', id: 'sch-start', value: '09:00' })), field('Fin', h('input', { type: 'time', id: 'sch-end', value: model.hhmm(model.minutes('09:00') + (P.sessionDuration(s) || 45)) })),
        h('div', { class: 'field' }, h('label', {}, ' '), h('button', { class: 'btn', type: 'button', onclick: async () => {
          const st = body.querySelector('#sch-start').value, en = body.querySelector('#sch-end').value;
          if (!st || !en || en <= st) { toast('Horaire invalide', { kind: 'error' }); return; }
          await store.create('occurrence', { classId: cls.id, date, start: st, end: en, subject: s.subject, levels: s.levels || [], mode: s.teacherMode || 'dirigé', status: 'prévue', sessionId: s.id }, `« ${s.title} » programmée le ${model.frShort(date)}`);
          m.close(); toast(`Programmée le ${model.frDate(date)} à ${st}`);
        } }, 'Programmer à cet horaire'))));
  };
  draw();
  const m = modal({ title: `Programmer « ${s.title || 'séance'} »`, wide: true, body, actions: [{ label: 'Fermer' }] });
}

export function nextSchoolDay(cls, from) {
  for (let k = 0; k < 40; k++) { const d = model.addDays(from, k); if (PL.isSchoolDay(cls, d).ok) return d; }
  return from;
}
