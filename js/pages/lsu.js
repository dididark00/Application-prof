// Préparer le LSU : élève par élève, dans l'ordre du bilan périodique officiel (cycle 2), les cases à reporter,
// préremplies d'après l'année (évaluations du livret, fluence, ceintures, notions de la période), modifiables,
// avec un bouton « Copier » par case. Rien n'est envoyé au LSU : on relit, on copie, on colle.
import * as store from '../store.js';
import * as model from '../model.js';
import * as P from '../pedago.js';
import * as L from '../lsu.js';
import { h, toast, modal } from '../ui.js';
import { pageHeader, subTabs, needClass, avatar } from '../components.js';
import { scale } from './evaluations.js';
import { compSynth, livretResults, reportOf, saveReport } from './livrets.js';
import { measuresOf } from './fluence.js';
import * as B from './ceintures.js';

let selPer = null; let selStudent = null; let usedQuery = '';

async function copy(text, what) {
  try { await navigator.clipboard.writeText(text || ''); toast(`${what} copié : collez-le dans le LSU`); }
  catch { toast('Copie impossible ici : sélectionnez le texte et copiez-le', { kind: 'error' }); }
}
/** Niveau de l'élève dans la classe (pour choisir le modèle de LSU d'une classe à plusieurs niveaux). */
export const levelOf = (cls, s) => model.enrollmentsOfClass(cls.id).filter(e => e.studentId === s.id).sort((a, b) => (b.start || '').localeCompare(a.start || ''))[0]?.level || (cls.levels?.length === 1 ? cls.levels[0] : '');
/** Tout ce qu'il faut pour proposer les cases d'un élève sur une période. */
export function studentProposals(cls, per, s) {
  const sc = scale(); const keys = sc.map(([k]) => k);
  const rep = reportOf(cls.id, per.id, s.id);
  const synth = compSynth(livretResults(cls, per, s.id), sc, rep);
  const fluence = measuresOf(s.id).filter(x => x.date >= per.start && x.date <= per.end);
  const { domains, levels } = B.config();
  const belts = store.all('belt').filter(x => x.studentId === s.id && x.status === 'réussi' && !x.deletedAt && x.date >= per.start && x.date <= per.end)
    .map(x => ({ domain: domains.find(d => d.id === x.domainId)?.name || '', level: levels[x.level]?.[0] || '' })).filter(x => x.domain);
  const notions = P.ofClass('programmation', cls.id).filter(p => !p.deletedAt).flatMap(p => P.notionsOf(p.id)
    .filter(n => !n.deletedAt && n.periodId === per.id && P.notionStatus(n) !== 'prévue').map(n => ({ title: n.title || '', subject: p.subject || '' }))).filter(n => n.title);
  const level = levelOf(cls, s);
  const props = L.proposals({ synth, scaleKeys: keys, fluence, belts, notions, level });
  const plans = L.accompaniment(s);
  return { rep, props, fluence, plans, level };
}
/** Positionnements retenus : ceux choisis, sinon ceux proposés (pour l'appréciation générale). */
const effective = (props, lsu = {}) => Object.fromEntries(Object.entries(props).map(([k, p]) => [k, { ...p, position: lsu[k]?.position || p.position }]));
/** Remplit les cases vides de toute la classe avec les propositions (rien d'écrit n'est remplacé). */
async function fillAll(cls, per, students) {
  let n = 0;
  for (const s of students) {
    const { rep, props, fluence, plans, level } = studentProposals(cls, per, s);
    const cur = { ...(rep?.lsu || {}) }; let changed = false;
    for (const r of L.structure(level)) {
      const p = props[r.key]; if (!p) continue;
      const c = { ...(cur[r.key] || {}) };
      const next = { elements: c.elements || L.elementsText(p), acq: c.acq || L.acqText(p), position: c.position || p.position || '' };
      if (JSON.stringify(next) !== JSON.stringify({ elements: c.elements || '', acq: c.acq || '', position: c.position || '' })) { cur[r.key] = next; changed = true; }
    }
    const general = rep?.general || L.generalText(s, effective(props, cur), { plans: plans.map(k => ({ kind: k })), fluence });
    if (changed || general !== (rep?.general || '')) { await saveReport(cls, per, s, { lsu: cur, general }, 'LSU préparé'); n++; }
  }
  toast(n ? `Cases vides préremplies pour ${n} élève(s) : à relire` : 'Rien à préremplir (déjà rempli, ou pas de résultats sur la période).');
}

/** Modèles de LSU : le modèle officiel (à dupliquer), et ses propres modèles, chacun pour un ou des niveaux. */
function modelsDialog(cls, rerender, startId) {
  let own = L.models().filter(m => !m.builtin).map(m => ({ ...m, structure: m.structure.map(r => [...r]), levels: [...(m.levels || [])] }));
  let curId = startId || L.OFFICIAL_ID;
  const levels = model.sortLevels([...new Set([...(cls.levels || []), ...model.enrollmentsOfClass(cls.id).map(e => e.level).filter(Boolean)])]);
  const body = h('div', { class: 'form' });
  const all = () => [L.models()[0], ...own];
  const cur = () => all().find(m => m.id === curId) || all()[0];
  let ta, nameIn, boxes = [];
  const keep = () => { const m = cur(); if (m.builtin) return true; const rows = L.parseStructure(ta.value); if (!rows.length) { toast('Au moins une ligne « Domaine | Sous-domaine ».', { kind: 'error' }); return false; } m.structure = rows; m.name = nameIn.value.trim() || 'Mon modèle'; m.levels = boxes.filter(b => b.checked).map(b => b.value); return true; };
  const draw = () => {
    const m = cur();
    ta = h('textarea', { rows: 14, 'data-testid': 'lsu-structure', ...(m.builtin ? { readonly: true } : {}), style: { width: '100%', fontFamily: 'inherit' } }, L.textOf(m.structure));
    nameIn = h('input', { value: m.name, 'data-testid': 'lsu-model-name', disabled: !!m.builtin, onchange: () => { if (keep()) draw(); } });
    boxes = levels.map(lv => h('input', { type: 'checkbox', value: lv, checked: (m.levels || []).includes(lv), disabled: !!m.builtin, 'data-testid': `lsu-model-level-${lv}`, onchange: () => { if (keep()) draw(); } }));
    body.replaceChildren(
      h('label', {}, 'Modèle', h('select', { 'data-testid': 'lsu-model-select', onchange: (e) => { if (!keep()) { e.target.value = curId; return; } curId = e.target.value; draw(); } },
        all().map(x => h('option', { value: x.id, selected: x.id === m.id }, `${x.name}${x.builtin ? '' : x.levels?.length ? ` (${x.levels.join(', ')})` : ' (tous les autres niveaux)'}`)))),
      m.builtin ? h('p', { class: 'small notice' }, 'Le modèle officiel ne se modifie pas : « Dupliquer » en fait une copie à votre nom, que vous pouvez changer et réserver à un niveau.') : h('div', { class: 'form' }, 
        h('label', {}, 'Nom', nameIn),
        levels.length ? h('div', {}, h('span', { class: 'lsu-label' }, 'Pour les élèves de'), h('div', { class: 'row wrap' }, boxes.map((b, k) => h('label', { class: 'inline' }, b, levels[k]))),
          h('p', { class: 'small muted' }, 'Aucun niveau coché : ce modèle sert pour tous les niveaux qui n’ont pas le leur.')) : null),
      h('p', { class: 'small muted' }, 'Une ligne par case : Domaine | Sous-domaine | mots-clés (facultatifs, séparés par |) pour reconnaître les évaluations.'),
      ta,
      h('div', { class: 'row wrap' },
        h('button', { class: 'btn btn-small', type: 'button', 'data-testid': 'lsu-model-dup', onclick: () => {
          if (!keep()) return; const src = cur();
          const copy = { id: `m${Date.now()}`, name: src.builtin ? 'Mon modèle' : `Copie de ${src.name}`, structure: src.structure.map(r => [...r]), levels: [] };
          own.push(copy); curId = copy.id; draw();
        } }, 'Dupliquer ce modèle'),
        m.builtin ? null : h('button', { class: 'btn btn-small btn-danger', type: 'button', 'data-testid': 'lsu-model-del', onclick: () => { own = own.filter(x => x.id !== m.id); curId = L.OFFICIAL_ID; draw(); } }, 'Supprimer ce modèle')));
  };
  draw();
  modal({ title: 'Modèles de LSU', wide: true, body,
    actions: [{ label: 'Annuler' }, { label: 'Enregistrer', primary: true, testid: 'lsu-model-save', onClick: async () => {
      if (!keep()) return false;
      await L.saveModels(own); toast('Modèles de LSU enregistrés'); rerender();
    } }] });
}

export function render({ rerender, query = {} }) {
  const cls = model.currentClass(); const miss = needClass();
  if (miss) return h('div', { class: 'page' }, pageHeader('Préparer le LSU'), subTabs(), miss);
  const year = store.get(cls.yearId); const periods = model.periodsOf(year);
  if (!periods.length) return h('div', { class: 'page' }, pageHeader('Préparer le LSU'), subTabs(), h('p', { class: 'muted' }, 'Aucune période définie dans l’année.'));
  // Pendant les vacances : la période qui vient de se terminer (c'est elle qu'on reporte dans le LSU).
  const per = periods.find(p => p.id === selPer) || model.periodOfDate(year, model.todayIso()) || [...periods].reverse().find(p => p.start <= model.todayIso()) || periods[0];
  const pi = periods.indexOf(per);
  const students = model.studentsOfClass(cls.id, { date: per.end > model.todayIso() ? model.todayIso() : per.end, includeLeft: false }).map(x => x.student);
  if (query.s && query.s !== usedQuery && students.some(s => s.id === query.s)) { selStudent = query.s; usedQuery = query.s; } // lien direct vers un élève, pris une seule fois
  const si = Math.max(0, students.findIndex(s => s.id === selStudent));
  const s = students[si];
  if (!s) return h('div', { class: 'page' }, pageHeader('Préparer le LSU'), subTabs(), h('p', { class: 'muted' }, 'Aucun élève.'));
  const { rep, props, fluence, plans, level } = studentProposals(cls, per, s);
  const lsuModel = L.modelFor(level);
  const lsu = rep?.lsu || {};
  const save = (key, patch) => saveReport(cls, per, s, { lsu: { ...(reportOf(cls.id, per.id, s.id)?.lsu || {}), [key]: { ...((reportOf(cls.id, per.id, s.id)?.lsu || {})[key] || {}), ...patch } } }, 'LSU');
  const go = (d) => { selStudent = students[(si + d + students.length) % students.length].id; rerender(); };
  const counter = (n, max) => h('span', { class: `small ${n > max ? 'lsu-over' : 'muted'}` }, `${n} / ${max}`);
  const rows = L.structure(level); const domains = [...new Set(rows.map(r => r.domain))];

  const cell = (r) => {
    const p = props[r.key]; const c = lsu[r.key] || {};
    const pe = L.elementsText(p), pa = L.acqText(p), pp = p?.position || '';
    const el = h('textarea', { rows: 2, 'data-testid': 'lsu-elements', placeholder: pe || 'Éléments du programme travaillés (rien de noté cette période)', onchange: (e) => save(r.key, { elements: e.target.value }) }, c.elements || '');
    const acqCount = counter((c.acq || '').length, L.LIMITS.acq);
    const acq = h('textarea', { rows: 3, 'data-testid': 'lsu-acq', placeholder: pa || 'Acquisitions, progrès et difficultés éventuelles', oninput: (e) => { acqCount.textContent = `${e.target.value.length} / ${L.LIMITS.acq}`; acqCount.className = `small ${e.target.value.length > L.LIMITS.acq ? 'lsu-over' : 'muted'}`; }, onchange: (e) => save(r.key, { acq: e.target.value }) }, c.acq || '');
    const pos = c.position || '';
    const empty = !p && !c.elements && !c.acq && !pos;
    const title = r.sub === r.domain ? r.domain : r.sub;
    // Case sans rien de noté cette période : repliée sur une ligne (on l'ouvre pour écrire).
    return h(empty ? 'details' : 'div', { class: `lsu-row${empty ? ' lsu-empty' : ''}`, 'data-testid': 'lsu-row', 'data-key': r.key },
      empty ? h('summary', {}, h('strong', {}, title), h('span', { class: 'small muted' }, ' · rien de noté cette période — ouvrir pour écrire')) : h('h4', {}, title),
      h('div', { class: 'lsu-field' }, h('span', { class: 'lsu-label' }, 'Éléments du programme travaillés'), el,
        h('div', { class: 'row' }, h('button', { class: 'btn btn-small', type: 'button', 'data-testid': 'lsu-copy-elements', onclick: () => copy(el.value || pe, 'Éléments du programme') }, 'Copier'),
          pe && !c.elements ? h('button', { class: 'btn btn-link small', type: 'button', onclick: () => save(r.key, { elements: pe }).then(rerender) }, 'garder la proposition') : null)),
      h('div', { class: 'lsu-field' }, h('span', { class: 'lsu-label' }, 'Acquisitions, progrès et difficultés éventuelles'), acq,
        h('div', { class: 'row' }, h('button', { class: 'btn btn-small', type: 'button', 'data-testid': 'lsu-copy-acq', onclick: () => copy(acq.value || pa, 'Texte') }, 'Copier'), acqCount,
          pa && !c.acq ? h('button', { class: 'btn btn-link small', type: 'button', 'data-testid': 'lsu-keep-acq', onclick: () => save(r.key, { acq: pa }).then(rerender) }, 'garder la proposition') : null)),
      h('div', { class: 'lsu-field' }, h('span', { class: 'lsu-label' }, 'Positionnement'),
        h('div', { class: 'seg lsu-pos', role: 'group', 'aria-label': `Positionnement : ${r.sub}` }, L.POSITIONS.map(([k, l]) => h('button', { type: 'button', class: (pos || pp) === k ? (pos ? 'on' : 'on proposed') : '', 'data-testid': `lsu-pos-${k}`, title: l + (pp === k && !pos ? ' (proposé)' : ''),
          onclick: () => save(r.key, { position: pos === k ? '' : k }).then(rerender) }, l))),
        pp && !pos ? h('span', { class: 'small muted' }, `proposé d’après les évaluations : ${L.POSITIONS.find(x => x[0] === pp)[1].toLowerCase()}`) : null));
  };
  const genCount = counter((rep?.general || '').length, L.LIMITS.general);
  const general = h('textarea', { rows: 5, 'data-testid': 'lsu-general', placeholder: 'Appréciation générale sur la progression de l’élève',
    oninput: (e) => { genCount.textContent = `${e.target.value.length} / ${L.LIMITS.general}`; }, onchange: (e) => saveReport(cls, per, s, { general: e.target.value }, 'Appréciation générale') }, rep?.general || '');
  const done = !!rep?.lsuDone;
  return h('div', { class: 'page' },
    pageHeader('Préparer le LSU', { favKey: 'classe/lsu', subtitle: `${cls.name} · bilan périodique, dans l’ordre du LSU · tout est à relire, puis à copier case par case`,
      actions: [h('button', { class: 'btn', type: 'button', 'data-testid': 'lsu-structure-open', onclick: () => modelsDialog(cls, rerender, lsuModel.id) }, 'Modèles de LSU…'),
        h('button', { class: 'btn btn-primary', type: 'button', 'data-testid': 'lsu-fill-all', onclick: () => fillAll(cls, per, students).then(rerender) }, 'Préremplir toute la classe')] }),
    subTabs(),
    h('div', { class: 'row wrap' },
      h('div', { class: 'seg', role: 'group', 'aria-label': 'Période' }, periods.map((p, i) => h('button', { type: 'button', class: p.id === per.id ? 'on' : '', onclick: () => { selPer = p.id; rerender(); } }, `P${i + 1}`))),
      h('span', { class: 'muted small' }, `Période ${pi + 1} · du ${model.frShort(per.start)} au ${model.frShort(per.end)} · ${students.filter(x => reportOf(cls.id, per.id, x.id)?.lsuDone).length}/${students.length} élève(s) reporté(s)`),
      h('a', { class: 'btn btn-small', href: '#/livrets' }, 'Livrets et bilans')),
    h('div', { class: 'lsu-nav card' },
      h('button', { class: 'btn', type: 'button', 'data-testid': 'lsu-prev', onclick: () => go(-1) }, '← Précédent'),
      h('select', { 'data-testid': 'lsu-student', 'aria-label': 'Élève', onchange: (e) => { selStudent = e.target.value; rerender(); } },
        students.map(x => h('option', { value: x.id, selected: x.id === s.id }, `${reportOf(cls.id, per.id, x.id)?.lsuDone ? '✓ ' : ''}${x.firstName} ${x.lastName || ''}`.trim()))),
      h('button', { class: 'btn btn-primary', type: 'button', 'data-testid': 'lsu-next', onclick: () => go(1) }, 'Suivant →')),
    h('section', { class: 'card', 'data-testid': 'lsu-student-card' },
      h('div', { class: 'card-head' }, h('h2', {}, avatar(s, 32), ` ${s.firstName} ${s.lastName || ''}`),
        h('label', { class: 'inline' }, h('input', { type: 'checkbox', checked: done, 'data-testid': 'lsu-done', onchange: (e) => saveReport(cls, per, s, { lsuDone: e.target.checked }, e.target.checked ? 'Reporté dans le LSU' : 'À reporter').then(rerender) }), 'Reporté dans le LSU')),
      h('p', { class: 'small muted', 'data-testid': 'lsu-model-used' }, `${level ? `${level} · ` : ''}modèle : ${lsuModel.name}`),
      plans.length ? h('p', { class: 'small' }, h('b', {}, 'Modalités spécifiques d’accompagnement : '), plans.join(', '), h('span', { class: 'muted' }, ' (à cocher dans le LSU)')) : null,
      domains.map(d => h('details', { class: 'lsu-domain', open: true }, h('summary', {}, h('strong', {}, d)), rows.filter(r => r.domain === d).map(cell))),
      h('div', { class: 'lsu-field lsu-general' }, h('span', { class: 'lsu-label' }, 'Appréciation générale sur la progression de l’élève'), general,
        h('div', { class: 'row wrap' },
          h('button', { class: 'btn btn-small', type: 'button', 'data-testid': 'lsu-copy-general', onclick: () => copy(general.value, 'Appréciation générale') }, 'Copier'), genCount,
          h('button', { class: 'btn btn-link small', type: 'button', 'data-testid': 'lsu-general-propose', onclick: () => { general.value = L.generalText(s, effective(props, reportOf(cls.id, per.id, s.id)?.lsu), { plans: plans.map(k => ({ kind: k })), fluence }); general.dispatchEvent(new Event('input')); general.dispatchEvent(new Event('change')); } }, rep?.general ? 'Remplacer par une proposition' : 'Proposer une appréciation')))),
    h('p', { class: 'small muted' }, 'Les propositions viennent des évaluations retenues pour le livret, de la fluence, des ceintures et des notions de la période. Ce sont des brouillons : vous restez l’autrice de chaque texte. Rien n’est envoyé au LSU.'));
}
