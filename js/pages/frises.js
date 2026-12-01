// Préparer › Créer › Atelier de frises : galerie filtrée, nouvelle frise sans doublon, projection en deux étapes
// (sens du tracé puis modèle colorié, même motif), impression ou PDF Seyès à taille réelle ou agrandie,
// historique, favoris, lien vers le cahier journal. 100 % hors ligne : les motifs viennent de data/frises/frises.json.
import * as store from '../store.js';
import * as model from '../model.js';
import * as PL from '../planning.js';
import * as F from '../frises.js';
import { h, toast, modal } from '../ui.js';
import { pageHeader, subTabs } from '../components.js';
import { printDocument } from '../print.js';

const ui = { levels: null, lower: false, category: '', gesture: '', palette: 'pastel', repeats: 4, sel: null, none: false };
const svgNode = (s) => { const d = new DOMParser().parseFromString(s, 'image/svg+xml'); const el = d.documentElement; return el.nodeName === 'svg' ? document.importNode(el, true) : h('span', {}, '—'); };
const catLabel = (c) => (F.CATEGORIES.find(([k]) => k === c) || [, c])[1];
const lastUse = (id) => F.state().history.find(x => x.id === id);

export function render({ query = {}, rerender }) {
  const head = pageHeader('Atelier de frises', { favKey: 'preparer/frises', subtitle: 'Frises géométriques et calligraphiques sur quadrillage Seyès : projeter le sens du tracé, puis le modèle, imprimer une amorce.' });
  const root = h('div', { class: 'page frises-page' }, head, subTabs(), h('p', { class: 'muted' }, 'Chargement de la bibliothèque…'));
  F.load().then(base => {
    const lib = F.view(base);
    const cls = model.currentClass();
    if (!ui.levels) ui.levels = F.LEVELS.filter(l => (cls?.levels || []).includes(l));
    if (query.m && F.byId(lib, query.m)) { ui.sel = query.m; if (lib.palettes[query.p]) ui.palette = query.p; if (Number(query.r)) ui.repeats = Math.max(1, Math.min(16, Number(query.r))); history.replaceState(null, '', '#/frises'); }
    root.replaceChildren(head, subTabs(), body(lib, cls, rerender));
  }).catch(e => root.replaceChildren(head, h('p', { class: 'callout' }, `Bibliothèque indisponible : ${e.message}`)));
  return root;
}

function body(lib, cls, rerender) {
  const levels = F.levelsWithLower(ui.levels, ui.lower);
  const f = { levels, category: ui.category, gesture: ui.gesture };
  const list = F.filter(lib, f);
  const used = new Set(F.usedIds());
  const s = F.state();
  const wk = F.weekCount(lib, model.todayIso());
  const sel = ui.sel ? F.byId(lib, ui.sel) : null;

  const chip = (l) => h('label', { class: 'chip' }, h('input', { type: 'checkbox', 'data-testid': `fr-level-${l}`, checked: ui.levels.includes(l), onchange: (e) => { ui.levels = e.target.checked ? [...ui.levels, l] : ui.levels.filter(x => x !== l); rerender(); } }), l);
  const filters = h('section', { class: 'card fr-filters', 'aria-label': 'Filtres' },
    h('div', { class: 'row wrap' }, h('strong', {}, 'Niveaux'), ...F.LEVELS.map(chip),
      h('label', { class: 'chip' }, h('input', { type: 'checkbox', 'data-testid': 'fr-lower', checked: ui.lower, onchange: (e) => { ui.lower = e.target.checked; rerender(); } }), '+ niveau inférieur (différencier)')),
    h('div', { class: 'row wrap' },
      h('label', {}, 'Type ', h('select', { 'data-testid': 'fr-category', onchange: (e) => { ui.category = e.target.value; ui.gesture = ''; rerender(); } }, h('option', { value: '' }, 'Les deux'), F.CATEGORIES.map(([k, l]) => h('option', { value: k, selected: ui.category === k }, l)))),
      h('label', {}, 'Gestes ', h('select', { 'data-testid': 'fr-gesture', onchange: (e) => { ui.gesture = e.target.value; rerender(); } }, h('option', { value: '' }, 'Toutes les familles'), F.gestures(F.filter(lib, { levels, category: ui.category })).map(g => h('option', { value: g, selected: ui.gesture === g }, g)))),
      h('label', {}, 'Palette ', h('select', { 'data-testid': 'fr-palette', onchange: (e) => { ui.palette = e.target.value; rerender(); } }, Object.keys(lib.palettes).map(p => h('option', { value: p, selected: ui.palette === p }, F.PALETTE_NAMES[p] || p)))),
      h('label', {}, 'Répétitions ', h('input', { type: 'number', min: 1, max: 16, value: ui.repeats, 'data-testid': 'fr-repeats', style: { width: '70px' }, onchange: (e) => { ui.repeats = Math.max(1, Math.min(16, Number(e.target.value) || 4)); rerender(); } })),
      h('button', { type: 'button', class: 'btn btn-primary', 'data-testid': 'fr-new', onclick: () => {
        const m = F.pickNew(lib, f, { exclude: [...used] });
        if (!m) { ui.none = true; ui.sel = null; } else { ui.none = false; ui.sel = m.id; }
        rerender();
      } }, '✦ Nouvelle frise')),
    h('p', { class: 'small muted' }, `${list.length} modèle(s) pour ces filtres, ${list.filter(m => !used.has(m.id)).length} pas encore utilisé(s). La bibliothèque contient ${lib.motifs.length} modèles : les variantes changent les couleurs et la longueur, jamais la forme. Les niveaux sont des repères ajustables.`));

  const none = ui.none ? h('section', { class: 'callout', 'data-testid': 'fr-none' },
    h('p', {}, 'Tous les modèles de ces filtres ont déjà été utilisés.'),
    h('div', { class: 'row wrap' },
      h('button', { type: 'button', class: 'btn', 'data-testid': 'fr-reset', onclick: async () => { await F.resetHistory(list.map(m => m.id)); ui.none = false; toast('Historique réinitialisé pour ces filtres'); rerender(); } }, 'Réinitialiser l’historique de ces filtres'),
      h('span', { class: 'small muted' }, 'ou changez les filtres (niveau, type, gestes).'))) : null;

  const ritual = h('p', { class: 'small fr-ritual', 'data-testid': 'fr-ritual' },
    h('strong', {}, 'Rituel conseillé : '), `${s.ritual.geometrie} géométrique et ${s.ritual.calligraphie} calligraphique par semaine — cette semaine : ${wk.geometrie} et ${wk.calligraphie}. `,
    h('button', { type: 'button', class: 'btn btn-link small', onclick: () => ritualDialog(rerender) }, 'Modifier'),
    h('span', { class: 'muted' }, ' (rien n’est ajouté tout seul à l’agenda)'));

  return h('div', {},
    h('p', { class: 'small callout' }, 'Les frises calligraphiques entraînent des gestes graphiques : elles complètent le travail de formation des lettres, elles ne le remplacent pas.'),
    ritual, filters, none,
    sel ? detail(lib, cls, sel, rerender) : null,
    h('h2', {}, 'Galerie'),
    list.length ? h('div', { class: 'fr-gallery' }, list.map(m => card(lib, m, used, rerender))) : h('p', { class: 'muted' }, 'Aucun modèle pour ces filtres.'),
    historyBlock(lib, rerender),
    h('p', { class: 'small muted' }, `Bibliothèque de frises v${lib.version}, licence ${lib.license} (domaine public). Pour un PDF : « Imprimer ou PDF… », puis « Enregistrer au format PDF ».`));
}

function card(lib, m, used, rerender) {
  const u = lastUse(m.id);
  return h('article', { class: `card fr-card${ui.sel === m.id ? ' on' : ''}`, 'data-testid': 'fr-card', 'data-id': m.id },
    h('div', { class: 'fr-thumb', 'aria-hidden': 'true' }, svgNode(F.svg(lib, m, { mode: 'couleur', repeats: 3, palette: ui.palette }))),
    h('div', { class: 'row wrap fr-tags' }, h('span', { class: 'tag' }, m.level), h('span', { class: 'tag' }, catLabel(m.category)),
      used.has(m.id) ? h('span', { class: 'tag tag-ok', 'data-testid': 'fr-used' }, `utilisée le ${model.frShort(u.date)}`) : null,
      F.isFavorite(m.id) ? h('span', { class: 'tag', 'aria-label': 'favori' }, '★ favori') : null),
    h('h3', {}, m.title), h('p', { class: 'small' }, h('strong', {}, 'Objectif : '), m.goal), h('p', { class: 'small muted' }, m.instruction),
    h('button', { type: 'button', class: 'btn btn-small', 'data-testid': 'fr-choose', onclick: () => { ui.sel = m.id; ui.none = false; rerender(); setTimeout(() => document.querySelector('[data-testid=fr-detail]')?.scrollIntoView({ block: 'start', behavior: 'smooth' }), 30); } }, ui.sel === m.id ? 'Choisie' : 'Choisir'));
}

function detail(lib, cls, m, rerender) {
  const opts = { repeats: ui.repeats, palette: ui.palette };
  const fav = F.isFavorite(m.id);
  return h('section', { class: 'card fr-detail', 'data-testid': 'fr-detail', 'data-id': m.id },
    h('div', { class: 'card-head' }, h('div', {}, h('span', { class: 'k' }, `${m.level} · ${catLabel(m.category)} · ${m.gestureFamilies.join(', ')}`), h('h2', {}, m.title)),
      h('button', { type: 'button', class: 'btn btn-small', 'data-testid': 'fr-fav', 'aria-pressed': fav ? 'true' : 'false', onclick: async () => { const on = await F.toggleFavorite(m.id); toast(on ? 'Ajoutée aux favoris' : 'Retirée des favoris'); rerender(); } }, fav ? '★ Favori' : '☆ Favori')),
    h('p', {}, h('strong', {}, 'Objectif : '), m.goal, h('br'), h('strong', {}, 'Consigne : '), m.instruction),
    h('div', { class: 'fr-steps' },
      h('figure', {}, h('figcaption', {}, '1 · Sens du tracé'), h('div', { class: 'fr-big', 'data-testid': 'fr-step-trace' }, svgNode(F.svg(lib, m, { mode: 'trace', ...opts })))),
      h('figure', {}, h('figcaption', {}, '2 · Modèle colorié'), h('div', { class: 'fr-big', 'data-testid': 'fr-step-couleur' }, svgNode(F.svg(lib, m, { mode: 'couleur', ...opts }))))),
    legend(m),
    h('div', { class: 'row wrap' },
      h('button', { type: 'button', class: 'btn btn-primary', 'data-testid': 'fr-project', onclick: () => project(lib, m, opts) }, 'Projeter'),
      h('button', { type: 'button', class: 'btn', 'data-testid': 'fr-print', onclick: () => printDialog(lib, m, opts) }, 'Imprimer ou PDF…'),
      h('button', { type: 'button', class: 'btn', 'data-testid': 'fr-mark', onclick: async () => { await F.markUsed({ id: m.id, ...opts }); toast('Frise marquée comme utilisée'); rerender(); } }, 'Marquer comme utilisée'),
      cls ? h('button', { type: 'button', class: 'btn', 'data-testid': 'fr-journal', onclick: () => journalDialog(lib, cls, m, opts, rerender) }, 'Ajouter au cahier journal…') : null,
      h('button', { type: 'button', class: 'btn', 'data-testid': 'fr-edit', onclick: () => editDialog(lib, m, rerender) }, 'Modifier…'),
      h('button', { type: 'button', class: 'btn btn-danger', 'data-testid': 'fr-delete', onclick: async () => {
        await F.hide(m.id); ui.sel = null; rerender();
        toast(`« ${m.title} » supprimée de votre atelier`, { action: 'Annuler', onAction: async () => { await F.unhide(m.id); ui.sel = m.id; rerender(); } });
      } }, 'Supprimer')),
    m.edited ? h('p', { class: 'small muted', 'data-testid': 'fr-edited' }, 'Vous avez modifié ce motif (titre, consigne, niveau…). Le tracé reste celui d’origine.') : null);
}

// ───────── Modifier un motif : titre, objectif, consigne, niveau, difficulté (le tracé ne change pas)
function editDialog(lib, m, rerender) {
  const orig = lib.original.motifs.find(x => x.id === m.id) || m;
  const inp = (k, v) => h('input', { type: 'text', value: v, 'data-testid': `fr-e-${k}`, maxlength: 200 });
  const title = inp('title', m.title), goal = inp('goal', m.goal);
  const instr = h('textarea', { rows: 3, 'data-testid': 'fr-e-instruction', maxlength: 400 }, m.instruction);
  const level = h('select', { 'data-testid': 'fr-e-level' }, F.LEVELS.map(l => h('option', { value: l, selected: m.level === l }, l)));
  const diff = h('select', { 'data-testid': 'fr-e-difficulty' }, [1, 2, 3, 4, 5].map(d => h('option', { value: d, selected: Number(m.difficulty) === d }, '★'.repeat(d))));
  modal({ title: 'Modifier le motif', body: h('div', { class: 'form' },
      h('label', {}, 'Titre', title), h('label', {}, 'Objectif', goal), h('label', {}, 'Consigne', instr),
      h('div', { class: 'row wrap' }, h('label', {}, 'Niveau ', level), h('label', {}, 'Difficulté ', diff)),
      h('p', { class: 'small muted' }, `D’origine : « ${orig.title} », ${orig.level}. Le tracé et les flèches ne changent pas.`)),
    actions: [
      m.edited ? { label: 'Revenir à l’original', testid: 'fr-e-reset', onClick: async () => { await F.saveEdit(m.id, null); toast('Motif d’origine rétabli'); rerender(); } } : null,
      { label: 'Annuler' },
      { label: 'Enregistrer', primary: true, testid: 'fr-e-save', onClick: async () => {
        if (!title.value.trim()) { toast('Le titre ne peut pas être vide', { kind: 'error' }); return false; }
        await F.saveEdit(m.id, { title: title.value.trim(), goal: goal.value.trim(), instruction: instr.value.trim(), level: level.value, difficulty: Number(diff.value) });
        toast('Motif modifié'); rerender();
      } }].filter(Boolean) });
}

const legend = (m) => h('p', { class: 'small fr-legend' }, '● point vert : départ du tracé · ➤ flèches rouges : sens du geste', m.strokes.length > 1 ? ' · 1, 2… : ordre des gestes' : '', ' · ligne foncée : ligne de base.');

// ───────── Projection : deux étapes du même motif (rien n'est régénéré entre les deux)
function project(lib, m, opts) {
  const steps = [{ mode: 'trace', label: 'Étape 1 / 2 · Sens du tracé' }, { mode: 'couleur', label: 'Étape 2 / 2 · Modèle colorié' }].map(x => ({ ...x, svg: F.svg(lib, m, { mode: x.mode, ...opts }) }));
  let i = 0, zoom = 1;
  const stage = h('div', { class: 'fr-proj-stage', 'data-testid': 'fr-proj-stage' });
  const label = h('h2', { 'data-testid': 'fr-proj-step', 'aria-live': 'polite' });
  const draw = () => { label.textContent = steps[i].label; stage.replaceChildren(svgNode(steps[i].svg)); stage.firstChild.style.width = `${Math.round(92 * zoom)}%`; stage.dataset.id = m.id; prev.disabled = i === 0; next.disabled = i === steps.length - 1; };
  const onFs = () => { if (!document.fullscreenElement && wasFs) close(); };
  let wasFs = false;
  const close = () => { document.removeEventListener('keydown', key, true); document.removeEventListener('fullscreenchange', onFs); if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {}); ov.remove(); };
  const prev = h('button', { type: 'button', class: 'btn', 'data-testid': 'fr-proj-prev', onclick: () => { if (i > 0) { i--; draw(); } } }, '‹ Précédent');
  const next = h('button', { type: 'button', class: 'btn btn-primary', 'data-testid': 'fr-proj-next', onclick: () => { if (i < steps.length - 1) { i++; draw(); } } }, 'Suivant ›');
  const key = (e) => {
    if (e.key === 'Escape') { e.preventDefault(); close(); }
    else if (e.key === 'ArrowRight' || e.key === 'PageDown') { e.preventDefault(); next.click(); }
    else if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); prev.click(); }
  };
  const ov = h('div', { class: 'fr-proj', role: 'dialog', 'aria-modal': 'true', 'aria-label': `Projection : ${m.title}`, 'data-testid': 'fr-proj' },
    h('div', { class: 'fr-proj-head' }, label, h('p', { class: 'fr-proj-cons' }, m.instruction)),
    stage, h('p', { class: 'fr-proj-legend' }, legend(m).textContent),
    h('div', { class: 'row wrap fr-proj-bar' }, prev, next,
      h('button', { type: 'button', class: 'btn', 'aria-label': 'Réduire', onclick: () => { zoom = Math.max(0.4, zoom - 0.15); draw(); } }, 'A−'),
      h('button', { type: 'button', class: 'btn', 'aria-label': 'Agrandir', onclick: () => { zoom = Math.min(1.08, zoom + 0.15); draw(); } }, 'A+'),
      h('button', { type: 'button', class: 'btn', 'data-testid': 'fr-proj-close', onclick: close }, '✕ Quitter (Échap)')));
  document.addEventListener('keydown', key, true);
  document.body.append(ov); draw(); next.focus();
  // Plein écran : Échap (géré par le navigateur) quitte le plein écran, et donc la projection.
  document.addEventListener('fullscreenchange', onFs);
  ov.requestFullscreen?.().then(() => { wasFs = true; }).catch(() => {});
}

// ───────── Impression : sans couper de motif, taille réelle (2 mm) ou agrandie
function printDialog(lib, m, opts) {
  const box = (k, l, on) => h('label', { class: 'inline' }, h('input', { type: 'checkbox', 'data-testid': `fr-p-${k}`, checked: on }), l);
  const parts = { couleur: box('couleur', 'Modèle complet colorié', true), contour: box('contour', 'Contour sans couleur', false), amorce: box('amorce', 'Amorce puis quadrillage vierge (à continuer)', true), pointilles: box('pointilles', 'Amorce en pointillés (à repasser)', true) };
  const amorceCount = h('select', { 'data-testid': 'fr-p-amorcecount' }, [1, 2].map(n => h('option', { value: n }, `${n} motif${n > 1 ? 's' : ''}`)));
  const rows = h('input', { type: 'number', min: 0, max: 8, value: 2, 'data-testid': 'fr-p-rows', style: { width: '70px' } });
  const size = h('select', { 'data-testid': 'fr-p-size' }, h('option', { value: '2' }, 'Taille réelle Seyès (interligne 2 mm, ligne forte 8 mm)'), h('option', { value: '3' }, 'Agrandie ×1,5 (élèves en difficulté)'));
  modal({ title: `Imprimer « ${m.title} »`, body: h('div', { class: 'form print-opts' }, ...Object.values(parts), h('label', {}, 'Amorce : ', amorceCount), h('label', {}, 'Lignes vierges en plus : ', rows), field2('Taille', size),
    h('p', { class: 'small muted' }, 'Pour un PDF : dans la fenêtre d’impression, choisissez « Enregistrer au format PDF » comme imprimante. Imprimez à 100 % (sans « ajuster à la page ») : une ligne forte mesure alors 8 mm à la règle. Les motifs ne sont jamais coupés en fin de ligne.')),
  actions: [{ label: 'Annuler' }, { label: 'Imprimer', primary: true, testid: 'fr-p-go', onClick: () => {
    const unitMm = Number(size.value); const on = (k) => parts[k].querySelector('input').checked;
    printDocument(printNode(lib, m, { ...opts, unitMm, couleur: on('couleur'), contour: on('contour'), amorce: on('amorce'), pointilles: on('pointilles'), amorceCount: Number(amorceCount.value), extraRows: Number(rows.value) || 0 }));
  } }] });
}
const field2 = (l, el) => h('label', {}, `${l} : `, el);
export function printNode(lib, m, o) {
  const sec = (title, list) => h('section', { class: 'fr-print-sec' }, h('h2', {}, title), ...list.map(s => h('div', { class: 'fr-print-row' }, svgNode(s))));
  return h('div', { class: 'fr-print', 'data-testid': 'fr-print-node', 'data-unit': String(o.unitMm) },
    h('h1', {}, m.title), h('p', {}, h('strong', {}, 'Consigne : '), m.instruction), h('p', { class: 'small' }, '● départ · ➤ sens du geste', m.strokes.length > 1 ? ' · 1, 2 : ordre des gestes' : ''),
    sec('Sens du tracé', F.printRows(lib, m, { mode: 'trace', repeats: Math.min(o.repeats, F.perRow(m, { unitMm: o.unitMm })), palette: o.palette, unitMm: o.unitMm })),
    o.couleur ? sec('Modèle', F.printRows(lib, m, { mode: 'couleur', repeats: o.repeats, palette: o.palette, unitMm: o.unitMm })) : null,
    o.contour ? sec('À colorier', F.printRows(lib, m, { mode: 'contour', repeats: o.repeats, palette: o.palette, unitMm: o.unitMm })) : null,
    o.amorce ? sec('À continuer', F.printRows(lib, m, { mode: 'amorce', repeats: o.repeats, palette: o.palette, unitMm: o.unitMm, amorceCount: o.amorceCount, pointilles: o.pointilles, extraRows: o.extraRows })) : null);
}

// ───────── Cahier journal, historique, rituel
function journalDialog(lib, cls, m, opts, rerender) {
  const date = h('input', { type: 'date', value: model.todayIso(), 'data-testid': 'fr-j-date' });
  const sel = h('select', { 'data-testid': 'fr-j-entry' });
  const fill = () => { const ents = PL.dayPlan(cls, date.value).entries.filter(e => e.kind !== 'event');
    sel.replaceChildren(h('option', { value: '' }, ents.length ? '— sans créneau (seulement l’historique) —' : 'Aucun créneau ce jour-là'), ...ents.map(e => h('option', { value: e.key }, `${e.start || ''} ${e.title}`))); };
  date.addEventListener('change', fill); fill();
  modal({ title: 'Ajouter au cahier journal', body: h('div', { class: 'form' }, h('label', {}, 'Jour : ', date), h('label', {}, 'Créneau : ', sel),
    h('p', { class: 'small muted' }, 'La frise est notée sur ce créneau (avec un lien pour la rouvrir à l’identique) et marquée comme utilisée. Rien d’autre n’est modifié.')),
  actions: [{ label: 'Annuler' }, { label: 'Ajouter', primary: true, testid: 'fr-j-go', onClick: async () => {
    const e = PL.dayPlan(cls, date.value).entries.find(x => x.key === sel.value);
    const rec = { id: m.id, title: m.title, palette: opts.palette, repeats: opts.repeats };
    if (e) await PL.patchEntry(e, cls, { frises: [...((e.occ || e.event || {}).frises || []).filter(x => x.id !== m.id), rec] }, `Frise « ${m.title} » au cahier journal`);
    await F.markUsed({ ...rec, date: date.value, where: e ? 'cahier' : 'historique' });
    toast(e ? 'Frise ajoutée au cahier journal' : 'Frise notée dans l’historique'); rerender();
  } }] });
}

function historyBlock(lib, rerender) {
  const s = F.state();
  const favs = s.favorites.map(id => F.byId(lib, id)).filter(Boolean);
  const hist = s.history.slice(0, 12).map(x => ({ ...x, m: F.byId(lib, x.id) })).filter(x => x.m);
  const reopen = (x) => { ui.sel = x.id; if (x.palette && lib.palettes[x.palette]) ui.palette = x.palette; if (x.repeats) ui.repeats = x.repeats; rerender(); setTimeout(() => document.querySelector('[data-testid=fr-detail]')?.scrollIntoView({ block: 'start' }), 30); };
  return h('div', { class: 'grid-2 fr-hist' },
    h('section', { class: 'card', 'data-testid': 'fr-favorites' }, h('h2', {}, 'Favoris'), favs.length ? h('ul', { class: 'plain' }, favs.map(m => h('li', {}, h('button', { type: 'button', class: 'btn btn-link', onclick: () => reopen({ id: m.id }) }, `★ ${m.title} (${m.level})`)))) : h('p', { class: 'muted small' }, 'Aucun favori.')),
    h('section', { class: 'card', 'data-testid': 'fr-history' }, h('h2', {}, 'Déjà utilisées'),
      hist.length ? h('ul', { class: 'plain' }, hist.map(x => h('li', {}, `${model.frShort(x.date)} · ${x.m.title} (${F.PALETTE_NAMES[x.palette] || x.palette}, ${x.repeats} motifs) `,
        h('button', { type: 'button', class: 'btn btn-link small', 'data-testid': 'fr-reopen', onclick: () => reopen(x) }, 'Rouvrir'),
        h('button', { type: 'button', class: 'btn btn-link small', onclick: () => printDocument(printNode(lib, x.m, { repeats: x.repeats, palette: x.palette, unitMm: 2, couleur: true, contour: false, amorce: true, pointilles: true, amorceCount: 1, extraRows: 2 })) }, 'Réimprimer'))))
        : h('p', { class: 'muted small' }, 'Une frise est notée ici quand vous la marquez comme utilisée ou l’ajoutez au cahier journal (pas à chaque aperçu).')),
    lib.hidden?.length ? h('section', { class: 'card', 'data-testid': 'fr-hidden' }, h('h2', {}, `Motifs supprimés (${lib.hidden.length})`),
      h('ul', { class: 'plain' }, lib.hidden.map(m => h('li', {}, `${m.title} (${m.level}) `,
        h('button', { type: 'button', class: 'btn btn-link small', 'data-testid': 'fr-restore', onclick: async () => { await F.unhide(m.id); toast(`« ${m.title} » remise dans l’atelier`); rerender(); } }, 'Remettre'))))) : null);
}

function ritualDialog(rerender) {
  const s = F.state();
  const g = h('input', { type: 'number', min: 0, max: 7, value: s.ritual.geometrie, style: { width: '70px' } });
  const c = h('input', { type: 'number', min: 0, max: 7, value: s.ritual.calligraphie, style: { width: '70px' } });
  modal({ title: 'Rituel des frises', body: h('div', { class: 'form' }, h('label', {}, 'Géométriques par semaine : ', g), h('label', {}, 'Calligraphiques par semaine : ', c), h('p', { class: 'small muted' }, 'Simple repère affiché sur cette page : aucun créneau ni événement n’est créé.')),
    actions: [{ label: 'Annuler' }, { label: 'Enregistrer', primary: true, onClick: async () => { await F.setRitual({ geometrie: Number(g.value) || 0, calligraphie: Number(c.value) || 0 }); rerender(); } }] });
}
