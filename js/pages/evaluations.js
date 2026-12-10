// Évaluations liées aux séquences et compétences. Maîtrise et notes sont saisies séparément :
// aucune conversion silencieuse. Case vide = non évalué ; « NA » = non acquis ; absent = exclu.
import * as store from '../store.js';
import * as model from '../model.js';
import * as P from '../pedago.js';
import { h, icon, toast, modal, field, formData, confirmDialog, badge, emptyState, download } from '../ui.js';
import { pageHeader, subTabs, needClass } from '../components.js';
import { bound } from '../forms.js';
import { competencyLabel, competencyIndex, pickCompetencies } from './referentiels.js';
import { toCsv } from '../csv.js';
import { printDocument } from '../print.js';

export const DEFAULT_SCALE = [['NA', 'Non acquis'], ['ECA', 'En cours d’acquisition'], ['A', 'Acquis'], ['D', 'Dépassé']];
export function scale() { const s = store.getSettings().evalScale; return Array.isArray(s) && s.length ? s : DEFAULT_SCALE; }
/** Ordre d'affichage : du plus haut au plus bas (D, A, ECA, NA), puis NE et Abs. scale() reste du plus bas au plus haut pour les calculs. */
export function displayScale() { return [...scale()].reverse(); }
const KIND = { NA: 'warn', ECA: 'info', A: 'ok', D: 'ok' };
export const levelKind = (l) => KIND[l] || 'muted';

export function render({ params, rerender }) {
  const cls = model.currentClass();
  const missing = needClass();
  if (missing) return h('div', { class: 'page' }, pageHeader('Évaluations'), subTabs(), missing);
  if (params[0]) return detail(params[0], rerender);
  const list = P.ofClass('evaluation', cls.id).sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  return h('div', { class: 'page' },
    pageHeader('Évaluations', { favKey: 'classe/evaluations', subtitle: cls.name, actions: [h('button', { class: 'btn btn-primary', type: 'button', 'data-testid': 'new-eval', onclick: () => newEval(cls) }, icon('plus', 16), 'Nouvelle évaluation')] }),
    subTabs(),
    list.length ? [...new Set(list.map(ev => ev.subject || 'Autre'))].sort((a, b) => a.localeCompare(b, 'fr')).map(sub => {
      const evs = list.filter(ev => (ev.subject || 'Autre') === sub);
      return h('section', { class: 'eval-group', 'data-testid': 'eval-group' }, h('h2', { class: 'eval-group-title' }, sub, ' ', h('span', { class: 'badge' }, String(evs.length))),
        h('div', { class: 'dash' }, evs.map(ev => {
          const st = stats(ev, cls);
          return h('a', { class: 'card card-link', href: `#/evaluations/${ev.id}` }, h('h2', {}, ev.title),
            h('p', { class: 'muted' }, [model.frShort(ev.date), ev.sequenceId ? P.sequenceTitle(store.get(ev.sequenceId)) : ''].filter(Boolean).join(' · ')),
            h('p', { class: 'row wrap' }, badge(kindLabel(ev.kind || 'sommative'), 'muted'), inLivret(ev) ? badge('livret', 'ok') : badge('hors livret', 'muted')),
            h('p', {}, `${st.done}/${st.total} élève(s) saisis`, st.absent ? ` · ${st.absent} absent(s)` : '', st.toCatch ? ` · ${st.toCatch} à rattraper` : ''));
        })));
    }) : emptyState('Aucune évaluation', 'Créez une grille : compétences en lignes de colonnes, élèves en lignes, maîtrise et/ou points.'));
}

function stats(ev, cls) {
  const students = model.studentsOfClass(cls.id, { date: ev.date || model.todayIso() });
  let done = 0, absent = 0, toCatch = 0;
  for (const { student: s } of students) {
    const r = ev.results?.[s.id];
    if (r?.absent) { absent++; if (r.catchup !== 'rattrapé') toCatch++; } else if (r && (r.note != null || Object.values(r.items || {}).some(x => x?.level || (x?.points ?? '') !== ''))) done++;
  }
  return { total: students.length, done, absent, toCatch };
}

// Type d'évaluation : seules les sommatives et le contrôle continu vont au livret par défaut (modifiable sur chaque évaluation).
export const EVAL_KINDS = [['sommative', 'Sommative (bilan)'], ['continu', 'Contrôle continu'], ['formative', 'Formative'], ['diagnostique', 'Diagnostique']];
export const inLivret = (ev) => ev.inLivret ?? (!ev.kind || ev.kind === 'sommative' || ev.kind === 'continu');
const kindLabel = (k) => (EVAL_KINDS.find(x => x[0] === k) || [null, ''])[1];

function newEval(cls) {
  const seqs = P.ofClass('sequence', cls.id);
  const form = h('form', { class: 'form', onsubmit: (e) => e.preventDefault() },
    h('div', { class: 'grid-2' }, field('Titre', h('input', { name: 'title', required: true, placeholder: 'ex. Évaluation P1 — nombres' })), field('Date', h('input', { name: 'date', type: 'date', value: model.todayIso() }))),
    h('div', { class: 'grid-3' },
      field('Discipline', h('select', { name: 'subject' }, model.subjects().map(s => h('option', { value: s }, s)))),
      field('Séquence', h('select', { name: 'sequenceId' }, h('option', { value: '' }, '—'), seqs.map(s => h('option', { value: s.id }, P.sequenceTitle(s))))),
      field('Mode', h('select', { name: 'mode' }, [['maîtrise', 'Niveaux de maîtrise'], ['notes', 'Points / barème'], ['les deux', 'Les deux (saisis séparément)']].map(([v, l]) => h('option', { value: v }, l)))),
      field('Points (si notés)', h('select', { name: 'pointsBy', 'data-testid': 'new-eval-pointsby' }, [['items', 'Par compétence'], ['global', 'Une note globale sur 20']].map(([v, l]) => h('option', { value: v }, l))))),
    h('div', { class: 'grid-2' },
      field('Type', h('select', { name: 'kind', 'data-testid': 'eval-kind', onchange: (e) => { const c = e.target.form.querySelector('[name=inLivret]'); c.checked = e.target.value === 'sommative' || e.target.value === 'continu'; } }, EVAL_KINDS.map(([v, l]) => h('option', { value: v }, l)))),
      h('label', { class: 'inline', style: { alignSelf: 'end' } }, h('input', { type: 'checkbox', name: 'inLivret', checked: true, 'data-testid': 'eval-inlivret' }), 'Dans le livret')),
    h('label', { class: 'inline' }, h('input', { type: 'checkbox', name: 'fromSeq', checked: true, 'data-testid': 'eval-from-seq' }), 'Reprendre les compétences de la séquence choisie (une ligne par compétence, déjà liée au livret)'),
    field('Autres items (un par ligne, facultatif)', h('textarea', { name: 'items', rows: 4, placeholder: 'Lire, écrire et représenter des nombres jusqu’à 10 000\nPoser et effectuer une addition' }), 'Vous pourrez aussi lier des compétences des référentiels validés.'));
  modal({ title: 'Nouvelle évaluation', wide: true, body: form, actions: [{ label: 'Annuler' }, { label: 'Créer', primary: true, onClick: async () => {
    const d = formData(form); if (!d.title) return false;
    const seq = d.sequenceId ? store.get(d.sequenceId) : null;
    const fromSeq = form.querySelector('[name=fromSeq]').checked && seq ? (seq.competencyIds || []).map(cid => ({ id: store.uid(), label: competencyLabel(cid), maxPoints: null, competencyId: cid })) : [];
    const items = [...fromSeq, ...d.items.split('\n').map(x => x.trim()).filter(Boolean).map(label => ({ id: store.uid(), label, maxPoints: null, competencyId: null }))];
    if (!items.length) { toast('Ajoutez au moins un item, ou choisissez une séquence qui a des compétences.'); return false; }
    const ev = await store.create('evaluation', { classId: cls.id, title: d.title, date: d.date, subject: d.subject, sequenceId: d.sequenceId || null, mode: d.mode, pointsBy: d.pointsBy || 'items', noteMax: 20, noteOn: 20, kind: d.kind, inLivret: form.querySelector('[name=inLivret]').checked, items, results: {}, versions: [], conditions: '' }, `Évaluation « ${d.title} »`);
    location.hash = `#/evaluations/${ev.id}`;
  } }] });
}

function detail(id, rerender) {
  const ev = store.get(id);
  if (!ev || ev.deletedAt) return h('div', { class: 'page' }, pageHeader('Évaluation introuvable'), h('a', { href: '#/evaluations' }, '← Évaluations'));
  const cls = store.get(ev.classId);
  const students = model.studentsOfClass(cls.id, { date: ev.date || model.todayIso() });
  const sc = scale();
  const idx = competencyIndex();
  const showLevel = ev.mode !== 'notes', showPts = ev.mode !== 'maîtrise';
  const global = showPts && ev.pointsBy === 'global'; // une note par élève, sans points par compétence
  const itemPts = showPts && !global;
  const saveRes = (sid, patch, label = 'Résultat', quiet = true) => { const cur = structuredClone(store.get(ev.id).results || {}); cur[sid] = { ...(cur[sid] || {}), ...patch }; return store.update(ev.id, { results: cur }, `${ev.title} : ${label}`, { quiet }); };
  const saveItem = (sid, itemId, patch) => { const cur = structuredClone(store.get(ev.id).results || {}); const r = cur[sid] || {}; r.items = { ...(r.items || {}), [itemId]: { ...(r.items?.[itemId] || {}), ...patch } }; cur[sid] = r; return store.update(ev.id, { results: cur }, `${ev.title} : saisie`, { quiet: true }); };

  const levelKeys = sc.map(([k]) => k);
  const fillKey = levelKeys.includes('A') ? 'A' : levelKeys[Math.max(0, levelKeys.length - 2)];
  const footTxt = (it) => { const c = colStats(it); return [...displayScale().map(([k]) => c[k] ? `${k} ${c[k]}` : ''), c.NE ? `NE ${c.NE}` : '', c.Abs ? `Abs ${c.Abs}` : '', c['—'] ? `vides ${c['—']}` : ''].filter(Boolean).join(' · '); };
  const refreshFoot = (it) => { const el = document.querySelector(`[data-foot="${it.id}"]`); if (el) el.textContent = footTxt(it); };
  // val : un niveau de l'échelle, '' (effacer), 'NE' (non évalué) ou 'ABS' (absent à cet exercice).
  const setLevel = async (sid, it, val, seg) => {
    const special = val === 'NE' || val === 'ABS';
    await saveItem(sid, it.id, special ? { level: '', status: val === 'NE' ? 'ne' : 'abs' } : { level: val, status: null });
    ev.results = store.get(ev.id).results; // pour la répartition affichée
    seg.querySelectorAll('button').forEach(b => { const on = b.dataset.k === val; b.setAttribute('aria-checked', String(on)); b.classList.toggle('on', on); });
    seg.dataset.val = val; refreshFoot(it);
  };
  const focusCell = (row, col) => { const el = document.querySelector(`.lvl-seg[data-row="${row}"][data-col="${col}"]`); (el?.querySelector('button.on') || el?.querySelector('button'))?.focus(); return !!el; };
  /** Une case = des boutons NA / ECA / A / D : un clic (re-cliquer efface), ou au clavier 1-4, 0 pour effacer, puis élève suivant. */
  const levelSeg = (s, it, v, row, col) => {
    const cur = v.status === 'ne' ? 'NE' : v.status === 'abs' ? 'ABS' : (v.level || '');
    const keys = [...displayScale().map(([k, l], i) => [k, k, `${l} (touche ${i + 1})`]), ['NE', 'NE', 'Non évalué (touche N)'], ['ABS', 'Abs', 'Absent à cet exercice (touche X)']];
    const seg = h('div', { class: 'lvl-seg', role: 'radiogroup', 'aria-label': `${s.firstName} — ${it.label}`, 'data-testid': 'eval-seg', 'data-row': row, 'data-col': col, 'data-val': cur },
      keys.map(([k, txt, title], i) => h('button', { type: 'button', class: `lvl-btn lvl-${k} ${cur === k ? 'on' : ''} ${k === 'NE' || k === 'ABS' ? 'lvl-extra' : ''}`, role: 'radio', 'aria-checked': String(cur === k), 'data-k': k, title, tabindex: (cur ? cur === k : i === 0) ? 0 : -1,
        onclick: () => setLevel(s.id, it, seg.dataset.val === k ? '' : k, seg) }, txt)));
    seg.addEventListener('keydown', async (e) => {
      const n = Number(e.key);
      let val = null;
      if (n >= 1 && n <= sc.length) val = displayScale()[n - 1][0];
      else if (e.key === '0' || e.key === 'Delete' || e.key === 'Backspace') val = '';
      else if (e.key.toLowerCase() === 'n') val = 'NE';
      else if (e.key.toLowerCase() === 'x') val = 'ABS';
      else { const up = e.key.toUpperCase(); if (levelKeys.includes(up)) val = up; }
      if (val !== null) { e.preventDefault(); await setLevel(s.id, it, val, seg); if (!focusCell(row + 1, col)) focusCell(0, col + 1); return; }
      if (e.key === 'ArrowDown' || e.key === 'Enter') { e.preventDefault(); focusCell(row + 1, col); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); focusCell(row - 1, col); }
      else if (e.key === 'ArrowRight' && e.target === seg.lastElementChild) { e.preventDefault(); focusCell(row, col + 1); }
      else if (e.key === 'ArrowLeft' && e.target === seg.firstElementChild) { e.preventDefault(); focusCell(row, col - 1); }
      else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); const bs = [...seg.querySelectorAll('button')]; const i = bs.indexOf(e.target) + (e.key === 'ArrowRight' ? 1 : -1); bs[Math.max(0, Math.min(bs.length - 1, i))].focus(); }
    });
    return seg;
  };
  const fillColumn = async (it) => {
    const cur = structuredClone(store.get(ev.id).results || {}); let n = 0;
    for (const { student: s } of students) { const r = cur[s.id] || {}; if (r.absent || r.items?.[it.id]?.level || r.items?.[it.id]?.status) continue; r.items = { ...(r.items || {}), [it.id]: { ...(r.items?.[it.id] || {}), level: fillKey } }; cur[s.id] = r; n++; }
    if (!n) return toast('Aucune case vide dans cette colonne.');
    await store.update(ev.id, { results: cur }, `${ev.title} : cases vides → ${fillKey}`);
    toast(`${n} case(s) vide(s) → ${fillKey}. Corrigez ensuite les exceptions (la flèche Annuler défait tout).`);
  };

  const colStats = (it) => { const c = {}; for (const { student: s } of students) { const r = ev.results?.[s.id]; if (r?.absent) continue; const x = r?.items?.[it.id]; const l = x?.status === 'ne' ? 'NE' : x?.status === 'abs' ? 'Abs' : x?.level; c[l || '—'] = (c[l || '—'] || 0) + 1; } return c; };

  const grid = h('div', { class: 'table-wrap' }, h('table', { class: 'table eval-grid', 'data-testid': 'eval-grid' },
    h('thead', {}, h('tr', {}, h('th', {}, 'Élève'), h('th', {}, 'Absent'), ev.items.map(it => h('th', { class: 'eval-item' }, h('button', { class: 'linklike', type: 'button', onclick: () => itemDialog(ev, it) }, it.label), it.competencyId && competencyLabel(it.competencyId, idx) !== it.label ? h('div', { class: 'small muted' }, competencyLabel(it.competencyId, idx)) : null, showPts && it.maxPoints ? h('div', { class: 'small muted' }, `/ ${it.maxPoints}`) : null,
      showLevel ? h('button', { class: 'btn btn-small fill-col', type: 'button', 'data-testid': 'fill-col', title: `Met « ${fillKey} » dans toutes les cases vides de la colonne (absents exclus)`, onclick: () => fillColumn(it) }, `Vides → ${fillKey}`) : null)),
      showPts ? h('th', {}, global ? `Note (sur ${Number(ev.noteMax) || 20})` : 'Total') : null, (ev.versions || []).length ? h('th', {}, 'Version') : null, h('th', {}, 'Observation'))),
    h('tbody', {}, students.map(({ student: s }, row) => {
      const r = ev.results?.[s.id] || {}; let conv = null;
      const totalCell = h('td', { class: 'nowrap', 'data-testid': 'eval-total' });
      const refreshTotal = () => { totalCell.textContent = noteText(noteOf(store.get(ev.id), store.get(ev.id).results?.[s.id] || {})); };
      return h('tr', { class: r.absent ? 'row-absent' : '' }, h('td', {}, h('a', { href: `#/eleve/${s.id}?t=suivi` }, `${s.firstName} ${s.lastName}`)),
        h('td', {}, h('input', { type: 'checkbox', checked: !!r.absent, 'aria-label': `${s.firstName} absent`, 'data-testid': 'eval-absent', onchange: (e) => saveRes(s.id, { absent: e.target.checked, catchup: e.target.checked ? 'à rattraper' : null }, 'absence', false) }),
          r.absent ? h('select', { 'aria-label': 'Rattrapage', onchange: (e) => saveRes(s.id, { catchup: e.target.value, catchupDate: e.target.value === 'rattrapé' ? model.todayIso() : null }, 'rattrapage', false) }, ['à rattraper', 'rattrapé', 'non rattrapé'].map(x => h('option', { value: x, selected: r.catchup === x }, x))) : null),
        ev.items.map((it, col) => {
          const v = r.items?.[it.id] || {};
          return h('td', {}, r.absent ? h('span', { class: 'muted' }, 'abs.') : h('div', { class: 'eval-cell' },
            showLevel ? levelSeg(s, it, v, row, col) : null,
            itemPts ? h('input', { type: 'number', step: '0.5', min: 0, max: it.maxPoints || null, value: v.points ?? '', class: 'pts', 'aria-label': `${s.firstName} — ${it.label} (points)`, onchange: async (e) => { await saveItem(s.id, it.id, { points: e.target.value === '' ? null : Number(e.target.value) }); refreshTotal(); } }) : null));
        }),
        showPts ? (global && !r.absent ? h('td', { class: 'nowrap' }, h('input', { type: 'number', step: '0.25', min: 0, max: Number(ev.noteMax) || 20, value: r.note ?? '', class: 'pts', 'data-testid': 'eval-note', 'aria-label': `${s.firstName} — note`,
            onchange: async (e) => { await saveRes(s.id, { note: e.target.value === '' ? null : Number(e.target.value) }, 'note'); const n = noteOf(store.get(ev.id), store.get(ev.id).results?.[s.id]); conv.textContent = n?.conv != null ? ` → ${String(n.conv).replace('.', ',')} / ${n.on}` : ''; } }),
            (() => { const n = noteOf(ev, r); return (conv = h('span', { class: 'small muted', 'data-testid': 'eval-conv' }, n?.conv != null ? ` → ${String(n.conv).replace('.', ',')} / ${n.on}` : '')); })())
          : (refreshTotal(), totalCell)) : null,
        (ev.versions || []).length ? h('td', {}, h('select', { 'aria-label': 'Version passée', onchange: (e) => saveRes(s.id, { versionId: e.target.value || null }, 'version') }, h('option', { value: '' }, 'standard'), ev.versions.map(vv => h('option', { value: vv.id, selected: r.versionId === vv.id }, vv.label)))) : null,
        h('td', {}, bound({ type: 'text', compact: true, value: r.observation, placeholder: 'observation, conditions…', onSave: (v) => saveRes(s.id, { observation: v }, 'observation') })));
    })),
    showLevel ? h('tfoot', {}, h('tr', {}, h('th', {}, 'Répartition'), h('td', {}), ev.items.map(it => h('td', { class: 'small', 'data-foot': it.id }, footTxt(it))),
      showPts ? h('td', {}) : null, (ev.versions || []).length ? h('td', {}) : null, h('td', {}))) : null));

  const printDoc = (blank) => h('div', { class: 'print-doc' }, h('header', { class: 'print-head' }, h('h1', {}, ev.title), h('p', {}, [cls.name, model.frDate(ev.date), ev.subject].filter(Boolean).join(' · '))),
    h('table', { class: 'print-table' }, h('thead', {}, h('tr', {}, h('th', { style: { width: '20%' } }, 'Élève'), ev.items.map(it => h('th', {}, it.label)), showPts ? h('th', {}, 'Note') : null, h('th', {}, 'Observation'))),
      h('tbody', {}, students.map(({ student: s }, row) => { const r = ev.results?.[s.id] || {};
        return h('tr', {}, h('td', {}, `${(s.lastName || '').toUpperCase()} ${s.firstName}`), ev.items.map(it => h('td', {}, blank ? '' : r.absent ? 'abs.' : [r.items?.[it.id]?.level, r.items?.[it.id]?.points != null ? `${r.items[it.id].points}${it.maxPoints ? '/' + it.maxPoints : ''}` : ''].filter(Boolean).join(' · '))), showPts ? h('td', { class: 'nowrap' }, blank ? '' : noteText(noteOf(ev, r))) : null, h('td', {}, blank ? '' : r.observation || '')); }))),
    h('p', { class: 'print-foot' }, `Légende : ${displayScale().map(([k, l]) => `${k} = ${l}`).join(' · ')} · case vide = non évalué`));

  return h('div', { class: 'page' },
    h('p', {}, h('a', { href: '#/evaluations', class: 'back' }, '← Évaluations')),
    pageHeader(ev.title, { subtitle: [cls.name, model.frDate(ev.date), ev.subject, ev.mode].filter(Boolean).join(' · '), actions: [
      ev.items.length && students.length ? h('button', { class: 'btn btn-primary', type: 'button', 'data-testid': 'eval-by-student', onclick: () => byStudent(ev, students, 0) }, 'Saisir élève par élève') : null,
      h('button', { class: 'btn', type: 'button', onclick: () => itemDialog(ev) }, icon('plus', 16), 'Item'),
      h('button', { class: 'btn', type: 'button', onclick: () => versionDialog(ev) }, 'Version adaptée'),
      ev.items.length && students.length && ev.mode !== 'notes' ? h('button', { class: 'btn', type: 'button', 'data-testid': 'ev-groups', title: 'Former des groupes de besoin d’après les résultats', onclick: () => needGroupsDialog(ev, students) }, 'Groupes de besoin') : null,
      h('button', { class: 'btn', type: 'button', 'data-testid': 'print-eval', onclick: () => printDocument(printDoc(false), { orientation: 'landscape' }) }, icon('print', 16), 'Imprimer'),
      h('button', { class: 'btn', type: 'button', onclick: () => printDocument(printDoc(true), { orientation: 'landscape' }) }, 'Grille vierge'),
      h('button', { class: 'btn', type: 'button', onclick: () => download(`${ev.title.replace(/[^\w-]+/g, '_')}.csv`, toCsv([['Nom', 'Prénom', 'Absent', ...ev.items.flatMap(it => [`${it.label} (maîtrise)`, `${it.label} (points)`]), 'Note', 'Note convertie', 'Observation'],
        ...students.map(({ student: s }) => { const r = ev.results?.[s.id] || {}; return [s.lastName, s.firstName, r.absent ? 'oui' : '', ...ev.items.flatMap(it => [r.items?.[it.id]?.level || '', r.items?.[it.id]?.points ?? '']), (n => n?.raw != null ? `${n.raw}/${n.max}` : '')(noteOf(ev, r)), (n => n?.conv != null ? `${n.conv}/${n.on}` : '')(noteOf(ev, r)), r.observation || '']; })]), 'text/csv;charset=utf-8') }, icon('download', 16), 'CSV'),
      h('button', { class: 'btn btn-ghost-danger', type: 'button', 'aria-label': 'Mettre à la corbeille', onclick: async () => { if (!await confirmDialog('Mettre l’évaluation à la corbeille ?', 'Les résultats partent avec elle (restaurable).', { confirmLabel: 'Mettre à la corbeille', danger: true })) return; await store.remove(ev.id, 'Évaluation mise à la corbeille'); location.hash = '#/evaluations'; } }, icon('trash', 16))] }),
    h('section', { class: 'card' }, h('div', { class: 'grid-3' },
      bound({ label: 'Conditions de passation', type: 'text', value: ev.conditions, placeholder: 'ex. individuel, 30 min, consignes lues', onSave: (v) => store.update(ev.id, { conditions: v }, 'Conditions', { quiet: true }) }),
      bound({ label: 'Mode', type: 'select', value: ev.mode, options: [['maîtrise', 'Niveaux de maîtrise'], ['notes', 'Points'], ['les deux', 'Les deux']], onSave: (v) => store.update(ev.id, { mode: v }, 'Mode de l’évaluation') }),
      ev.mode !== 'maîtrise' ? bound({ label: 'Points', type: 'select', value: ev.pointsBy || 'items', testid: 'eval-pointsby', options: [['items', 'Par compétence (barème de chaque item)'], ['global', 'Une note globale par élève']], onSave: (v) => store.update(ev.id, { pointsBy: v }, 'Barème') }) : null,
      ev.mode !== 'maîtrise' && ev.pointsBy === 'global' ? bound({ label: 'Noté sur', type: 'number', value: ev.noteMax ?? 20, testid: 'eval-notemax', onSave: (v) => store.update(ev.id, { noteMax: Number(v) || 20 }, 'Barème') }) : null,
      ev.mode !== 'maîtrise' ? bound({ label: 'Ramener sur', type: 'select', value: ev.noteOn === '' ? '' : String(ev.noteOn ?? 20), testid: 'eval-noteon', options: [['20', '20'], ['10', '10'], ['100', '100'], ['', 'Ne pas convertir']], onSave: (v) => store.update(ev.id, { noteOn: v === '' ? '' : Number(v) }, 'Barème') }) : null,
      bound({ label: 'Type', type: 'select', value: ev.kind || 'sommative', options: EVAL_KINDS, onSave: (v) => store.update(ev.id, { kind: v }, 'Type d’évaluation') }),
      h('label', { class: 'inline', style: { alignSelf: 'end' } }, h('input', { type: 'checkbox', checked: inLivret(ev), 'data-testid': 'eval-inlivret-toggle', onchange: (e) => store.update(ev.id, { inLivret: e.target.checked }, e.target.checked ? 'Évaluation dans le livret' : 'Évaluation hors livret') }), 'Dans le livret'),
      h('div', { class: 'field' }, h('label', {}, 'Légende'), h('p', { class: 'small' }, displayScale().map(([k, l]) => `${k} : ${l}`).join(' · '), h('br'), 'NE : non évalué · Abs : absent à cet exercice (ni l’un ni l’autre ne compte comme « non acquis »).'))),
      (ev.versions || []).length ? h('p', { class: 'small' }, 'Versions : ', ev.versions.map(v => `${v.label}${v.note ? ` (${v.note})` : ''}`).join(' ; ')) : null),
    ev.items.length ? h('section', { class: 'card' }, grid) : emptyState('Aucun item', 'Ajoutez des items ou des compétences à évaluer.'),
    h('p', { class: 'muted small' }, 'Saisie rapide : un clic par case (re-cliquer efface), ou au clavier les touches 1 à ', String(sc.length), ' puis l’élève suivant (0 efface, flèches pour se déplacer). « Vides → ', fillKey, ' » remplit une colonne, il ne reste qu’à corriger les exceptions. Aucune note n’est convertie en niveau de maîtrise (ni l’inverse). Les absents sont signalés au rattrapage.'));
  void rerender;
}

/**
 * Note d'un élève : soit la somme des points par compétence, soit une note globale (sans points par compétence).
 * « Ramener sur » (20 par défaut) convertit le barème : 27 / 36 → 15 / 20.
 */
export function noteOf(ev, r = {}) {
  if (r.absent) return null;
  const global = ev.pointsBy === 'global';
  const itemsMax = (ev.items || []).reduce((t, it) => t + (Number(it.maxPoints) || 0), 0);
  const max = global ? (Number(ev.noteMax) || 20) : itemsMax;
  let raw = null;
  if (global) raw = r.note ?? null;
  else { const pts = (ev.items || []).map(it => r.items?.[it.id]?.points).filter(x => x != null && x !== ''); raw = pts.length ? pts.reduce((a, b) => a + Number(b), 0) : null; }
  if (raw == null || raw === '') return { raw: null, max, on: null, conv: null };
  const on = ev.noteOn === '' ? null : Number(ev.noteOn ?? 20);
  const conv = on && max && max !== on ? Math.round(raw * on / max * 2) / 2 : null;
  return { raw: Number(raw), max, on, conv };
}
export const noteText = (n) => (!n || n.raw == null ? '' : `${String(n.raw).replace('.', ',')}${n.max ? ' / ' + n.max : ''}${n.conv != null ? ` → ${String(n.conv).replace('.', ',')} / ${n.on}` : ''}`);

/** Saisie élève par élève (copies en main) : gros boutons, absent, observation, suivant. */
function byStudent(ev0, students, i) {
  const sc = scale();
  const { student: s } = students[i];
  const ev = store.get(ev0.id);
  const r = ev.results?.[s.id] || {};
  const showLevel = ev.mode !== 'notes', showPts = ev.mode !== 'maîtrise';
  const global = showPts && ev.pointsBy === 'global';
  const state = { absent: !!r.absent, items: structuredClone(r.items || {}), observation: r.observation || '', note: r.note ?? null };
  const body = h('div', { class: 'stack by-student' });
  const draw = () => {
    body.replaceChildren(
      h('p', { class: 'muted' }, `Élève ${i + 1} sur ${students.length}`),
      h('label', { class: 'inline' }, h('input', { type: 'checkbox', checked: state.absent, 'data-testid': 'bs-absent', onchange: (e) => { state.absent = e.target.checked; draw(); } }), 'Absent (à rattraper)'),
      state.absent ? null : h('div', { class: 'stack' }, ev.items.map(it => h('div', { class: 'bs-item' },
        h('div', { class: 'bs-label' }, it.label, showPts && !global && it.maxPoints ? h('span', { class: 'muted small' }, ` / ${it.maxPoints}`) : null),
        h('div', { class: 'row wrap' },
          showLevel ? h('div', { class: 'lvl-seg big', role: 'radiogroup', 'aria-label': it.label }, displayScale().map(([k, l]) => h('button', { type: 'button', class: `lvl-btn lvl-${k} ${state.items[it.id]?.level === k ? 'on' : ''}`, role: 'radio', 'aria-checked': String(state.items[it.id]?.level === k), title: l, 'data-testid': 'bs-level',
            onclick: () => { const cur = state.items[it.id]?.level; state.items[it.id] = { ...(state.items[it.id] || {}), level: cur === k ? '' : k }; draw(); } }, k))) : null,
          showPts && !global ? h('input', { type: 'number', step: '0.5', min: 0, class: 'pts', 'aria-label': `${it.label} (points)`, value: state.items[it.id]?.points ?? '', oninput: (e) => { state.items[it.id] = { ...(state.items[it.id] || {}), points: e.target.value === '' ? null : Number(e.target.value) }; } }) : null)))),
      global && !state.absent ? h('div', { class: 'field' }, h('label', {}, `Note (sur ${Number(ev.noteMax) || 20})`), h('input', { type: 'number', step: '0.25', min: 0, max: Number(ev.noteMax) || 20, class: 'pts', 'data-testid': 'bs-note', value: state.note ?? '', oninput: (e) => { state.note = e.target.value === '' ? null : Number(e.target.value); } })) : null,
      h('div', { class: 'field' }, h('label', {}, 'Observation'), h('input', { type: 'text', value: state.observation, placeholder: 'facultatif', oninput: (e) => { state.observation = e.target.value; } })));
  };
  draw();
  const save = async () => {
    const cur = structuredClone(store.get(ev.id).results || {});
    cur[s.id] = { ...(cur[s.id] || {}), absent: state.absent, catchup: state.absent ? (cur[s.id]?.catchup || 'à rattraper') : null, items: state.items, observation: state.observation, ...(global ? { note: state.note } : {}) };
    await store.update(ev.id, { results: cur }, `${ev.title} : ${s.firstName}`, { quiet: true });
  };
  const actions = [{ label: 'Fermer' }];
  if (i > 0) actions.push({ label: '← Précédent', onClick: async () => { await save(); setTimeout(() => byStudent(ev, students, i - 1), 0); } });
  actions.push(i < students.length - 1
    ? { label: `Suivant : ${students[i + 1].student.firstName} →`, primary: true, testid: 'bs-next', onClick: async () => { await save(); setTimeout(() => byStudent(ev, students, i + 1), 0); } }
    : { label: 'Terminer', primary: true, testid: 'bs-next', onClick: async () => { await save(); await store.update(ev.id, {}, `${ev.title} : saisie terminée`); toast('Saisie terminée'); } });
  modal({ title: `${s.firstName} ${s.lastName || ''}`, wide: true, body, actions, onClose: () => store.update(ev.id, {}, `${ev.title}`) });
}

function itemDialog(ev, it = null) {
  let comp = it?.competencyId || null;
  const compBtn = h('button', { class: 'btn btn-small', type: 'button', onclick: async () => { const sel = await pickCompetencies(comp ? [comp] : []); if (sel) { comp = sel[0] || null; compBtn.textContent = comp ? competencyLabel(comp) : 'Lier une compétence officielle'; } } }, comp ? competencyLabel(comp) : 'Lier une compétence officielle');
  const form = h('form', { class: 'form', onsubmit: (e) => e.preventDefault() }, field('Item / compétence', h('input', { name: 'label', value: it?.label || '' })), field('Barème (points, facultatif)', h('input', { name: 'maxPoints', type: 'number', min: 0, step: '0.5', value: it?.maxPoints ?? '' })), compBtn);
  const actions = [{ label: 'Annuler' }];
  if (it) actions.unshift({ label: 'Supprimer', danger: true, onClick: async () => { if (!await confirmDialog('Supprimer l’item ?', 'Les résultats de cet item seront retirés (annulable).', { confirmLabel: 'Supprimer', danger: true })) return false; await store.update(ev.id, { items: store.get(ev.id).items.filter(x => x.id !== it.id) }, 'Item supprimé'); } });
  actions.push({ label: 'Enregistrer', primary: true, onClick: async () => {
    const d = formData(form); const label = d.label || (comp ? competencyLabel(comp) : ''); if (!label) return false;
    const rec = { id: it?.id || store.uid(), label, maxPoints: d.maxPoints === '' ? null : Number(d.maxPoints), competencyId: comp };
    const items = store.get(ev.id).items;
    await store.update(ev.id, { items: it ? items.map(x => x.id === it.id ? rec : x) : [...items, rec] }, it ? 'Item modifié' : 'Item ajouté');
  } });
  modal({ title: it ? 'Item' : 'Nouvel item', body: form, actions });
}
function versionDialog(ev) {
  const form = h('form', { class: 'form', onsubmit: (e) => e.preventDefault() }, field('Nom de la version', h('input', { name: 'label', placeholder: 'ex. version adaptée (énoncés lus, moins d’items)' })), field('Description', h('input', { name: 'note' })));
  modal({ title: 'Version adaptée', body: form, actions: [{ label: 'Annuler' }, { label: 'Ajouter', primary: true, onClick: async () => { const d = formData(form); if (!d.label) return false; await store.update(ev.id, { versions: [...(ev.versions || []), { id: store.uid(), ...d }] }, 'Version adaptée ajoutée'); } }] });
}

/** Résultats d'un élève sur une période : par compétence/item, sans conversion. */
export function resultsOf(studentId, classId, from, to) {
  return P.ofClass('evaluation', classId).filter(ev => (!from || ev.date >= from) && (!to || ev.date <= to)).flatMap(ev => {
    const r = ev.results?.[studentId]; if (!r) return [];
    if (r.absent) return [{ ev, absent: true, catchup: r.catchup }];
    return ev.items.map(it => ({ ev, item: it, level: r.items?.[it.id]?.level || '', points: r.items?.[it.id]?.points ?? null })).filter(x => x.level || x.points != null);
  });
}

// ───────── Groupes de besoin d'après les résultats (proposition à valider, modifiable ensuite dans Plan de classe et groupes)
const REMEDIATION = ['Reprise en petit groupe avec moi : manipulation, exemples, étayage', 'Entraînement guidé : aide-mémoire, exercices courts, correction immédiate',
  'Consolidation en autonomie : exercices variés, auto-correction', 'Défi ou tutorat d’un camarade'];
/** Répartition par niveau d'acquisition : sur un item, ou sur l'ensemble (niveau moyen de l'élève). */
export function needGroups(ev, students, itemId = 'all') {
  const keys = scale().map(([k]) => k);
  const out = keys.map(() => []); const none = [];
  for (const { student: s } of students) {
    const r = ev.results?.[s.id];
    const its = itemId === 'all' ? ev.items : ev.items.filter(it => it.id === itemId);
    const ranks = r?.absent ? [] : its.map(it => keys.indexOf(r?.items?.[it.id]?.level || '')).filter(i => i >= 0);
    if (!ranks.length) { none.push(s); continue; }
    out[Math.min(keys.length - 1, Math.floor(ranks.reduce((a, b) => a + b, 0) / ranks.length + 1e-9))].push(s);
  }
  const groups = scale().map(([k, l], i) => ({ key: k, label: l, students: out[i],
    activity: REMEDIATION[keys.length <= 1 ? 0 : Math.round(i * (REMEDIATION.length - 1) / (keys.length - 1))] })).filter(g => g.students.length);
  return { groups, none };
}
function needGroupsDialog(ev, students) {
  let itemId = 'all';
  const wpBox = h('input', { type: 'checkbox', checked: true, 'data-testid': 'ev-groups-wp' });
  const preview = h('div', { 'data-testid': 'ev-groups-preview' });
  const draw = () => {
    const { groups, none } = needGroups(store.get(ev.id), students, itemId);
    preview.replaceChildren(
      groups.length ? h('div', { class: 'stack' }, groups.map(g => h('div', { class: 'card', 'data-testid': 'ev-group' },
        h('strong', {}, `${g.key} — ${g.label} (${g.students.length})`), h('p', { class: 'small' }, g.students.map(s => s.firstName).join(', ')),
        h('p', { class: 'small muted' }, g.activity)))) : h('p', { class: 'muted' }, 'Aucun résultat saisi pour l’instant.'),
      none.length ? h('p', { class: 'small muted' }, `Sans résultat (absents ou pas encore saisis) : ${none.map(s => s.firstName).join(', ')}.`) : null);
  };
  draw();
  modal({ title: `Groupes de besoin — ${ev.title}`, wide: true, body: h('div', { class: 'stack' },
    h('label', {}, 'D’après', h('select', { 'data-testid': 'ev-groups-item', onchange: (e) => { itemId = e.target.value; draw(); } },
      h('option', { value: 'all' }, 'L’ensemble de l’évaluation (niveau moyen)'), ev.items.map(it => h('option', { value: it.id }, it.label || 'Item')))),
    preview,
    h('label', { class: 'inline' }, wpBox, 'Créer aussi le plan de travail de la semaine (des tâches pour chaque groupe)'),
    h('p', { class: 'small muted' }, 'Une proposition : les groupes sont créés dans Plan de classe et groupes, où l’on peut déplacer un élève, renommer ou supprimer.')),
    actions: [{ label: 'Annuler' }, { label: 'Créer ces groupes', primary: true, testid: 'ev-groups-save', onClick: async () => {
      const { groups } = needGroups(store.get(ev.id), students, itemId);
      if (!groups.length) { toast('Aucun résultat : rien à répartir.', { kind: 'error' }); return false; }
      const { newGroup } = await import('../groups.js');
      const item = itemId === 'all' ? null : ev.items.find(it => it.id === itemId);
      await store.create('groupset', { classId: ev.classId, name: `Besoins — ${ev.title}${item ? ` (${item.label})` : ''}`, kind: 'groupes de besoin', permanent: false, evaluationId: ev.id,
        groups: groups.map((g, i) => ({ ...newGroup(i, g.students.map(s => s.id)), name: `${g.key} — ${g.label}`, activity: g.activity })) }, `Groupes de besoin « ${ev.title} »`);
      if (wpBox.checked) {
        const plan = await needPlan(ev, groups, item);
        toast('Groupes de besoin et plan de travail créés', { action: 'Plan de travail', onAction: () => { location.hash = `#/plans-travail/${plan.id}`; } });
      } else toast('Groupes de besoin créés', { action: 'Voir', onAction: () => { location.hash = '#/plan'; } });
    } }] });
}

/** Plan de travail de la semaine pour les groupes de besoin : deux tâches par groupe, adaptées au niveau ;
 *  pour un item de calcul reconnu, quelques calculs d'entraînement générés sont ajoutés à la tâche. */
const NEED_TASKS = [
  (x) => [`${x} : je refais avec la maîtresse (petit groupe)`, `${x} : entraînement pas à pas`],
  (x) => [`${x} : entraînement guidé avec l’aide-mémoire`, `${x} : je me corrige avec le corrigé`],
  (x) => [`${x} : exercices variés en autonomie`],
  (x) => [`${x} : défi`, 'J’aide un camarade (tutorat)'],
];
export async function needPlan(ev, groups, item = null) {
  const CM = await import('../calculmental.js'); const { rng } = await import('../exercices.js');
  const what = item?.label || ev.title || 'Évaluation';
  const kind = Object.entries(CM.KINDS).find(([, k]) => k.match.test(`${what} ${ev.title || ''}`))?.[0];
  const n = scale().length;
  const tasks = groups.flatMap((g, gi) => {
    const tier = Math.round(gi * 3 / Math.max(1, n - 1));
    const lines = NEED_TASKS[Math.min(3, tier)](what);
    const r = rng(Number(model.todayIso().replace(/-/g, '')) + gi);
    const calc = kind ? ' — ' + Array.from({ length: 5 }, () => CM.KINDS[kind].gen(r, {}).q).join(' · ') : '';
    return lines.map((l, i) => ({ id: store.uid(), label: i === lines.length - 1 && calc && tier < 3 ? l + calc : l, for: 'eleves', studentIds: g.students.map(s => s.id) }));
  });
  const mon = model.mondayOf(model.todayIso());
  return store.create('workplan', { classId: ev.classId, title: `Plan de travail — ${what} (groupes de besoin)`, from: mon, to: model.addDays(mon, 4),
    consigne: 'Coche chaque tâche quand tu l’as finie. Montre ton travail à la maîtresse.', tasks, evaluationId: ev.id }, 'Plan de travail des groupes de besoin');
}
