// Plans de travail : une liste de tâches pour la semaine (ou la période), pour toute la classe, un niveau ou des élèves choisis.
// Impression : une feuille par élève, avec seulement ses tâches, des cases « fait » / « corrigé » et son avis (😀 😐 😟).
import * as store from '../store.js';
import * as model from '../model.js';
import { h, icon, toast, modal, field, formData, emptyState, confirmDialog } from '../ui.js';
import { pageHeader, subTabs, needClass } from '../components.js';
import { printDocument } from '../print.js';

export const plansOf = (classId) => store.all('workplan').filter(p => !p.deletedAt && p.classId === classId).sort((a, b) => (b.from || '').localeCompare(a.from || ''));
/** Tâches d'un élève : celles « pour tous », celles de son niveau, celles où il est choisi. */
export function tasksFor(plan, st, levelOf) {
  return (plan.tasks || []).filter(t => !t.for || t.for === 'tous' || (t.for === 'niveau' && t.level === levelOf(st)) || (t.for === 'eleves' && (t.studentIds || []).includes(st.id)));
}

export function render({ params, rerender }) {
  const cls = model.currentClass();
  if (!cls) return h('div', { class: 'page' }, pageHeader('Plans de travail'), needClass());
  if (params[0]) return detail(params[0], cls, rerender);
  const list = plansOf(cls.id);
  return h('div', { class: 'page' },
    pageHeader('Plans de travail', { favKey: 'classe/plans-travail', subtitle: `${list.length} plan(s) · ${cls.name}`,
      actions: [h('button', { class: 'btn btn-primary', type: 'button', 'data-testid': 'wp-new', onclick: () => newPlan(cls) }, icon('plus', 16), 'Nouveau plan de travail')] }),
    subTabs(),
    list.length ? h('div', { class: 'grid-2' }, list.map(p => h('a', { class: 'card link-card', href: `#/plans-travail/${p.id}`, 'data-testid': 'wp-card' },
      h('strong', {}, p.title), h('p', { class: 'muted small' }, `${p.from ? model.frShort(p.from) : ''}${p.to ? ` → ${model.frShort(p.to)}` : ''} · ${(p.tasks || []).length} tâche(s)`))))
      : emptyState('Aucun plan de travail', 'Un plan de travail liste les exercices de la semaine ; chaque élève reçoit sa feuille avec ses tâches à cocher.'));
}

async function newPlan(cls) {
  const mon = model.mondayOf(model.todayIso()), fri = model.addDays(mon, 4);
  const p = await store.create('workplan', { classId: cls.id, title: `Plan de travail — semaine du ${model.frDate(mon, { day: 'numeric', month: 'long' })}`, from: mon, to: fri, consigne: 'Coche chaque tâche quand tu l’as finie. Montre ton travail à la maîtresse.', tasks: [] }, 'Nouveau plan de travail');
  location.hash = `#/plans-travail/${p.id}`;
}

function detail(id, cls, rerender) {
  const p = store.get(id);
  if (!p || p.deletedAt) return h('div', { class: 'page' }, pageHeader('Plan introuvable'), h('a', { href: '#/plans-travail' }, '← Plans de travail'));
  const students = model.studentsOfClass(cls.id).map(x => x.student);
  const levels = cls.levels || [];
  const levelOf = (st) => model.studentsOfClass(cls.id).find(x => x.student.id === st.id)?.enrollment?.level || levels[0] || '';
  const save = (patch, label, quiet = true) => store.update(p.id, patch, label, { quiet });
  const tasks = p.tasks || [];
  const forLabel = (t) => !t.for || t.for === 'tous' ? 'Toute la classe' : t.for === 'niveau' ? `Niveau ${t.level}` : `${(t.studentIds || []).length} élève(s) : ${(t.studentIds || []).map(i => store.get(i)?.firstName).filter(Boolean).join(', ')}`;
  const setTasks = async (next, label) => { await store.update(p.id, { tasks: next }, label); };
  return h('div', { class: 'page' },
    pageHeader(p.title, { subtitle: `${cls.name} · ${tasks.length} tâche(s)`, actions: [
      h('button', { class: 'btn btn-primary', type: 'button', 'data-testid': 'wp-print', disabled: !tasks.length, onclick: () => printDocument(printPlan(p, cls, students, levelOf)) }, 'Imprimer les feuilles des élèves…'),
      h('button', { class: 'btn', type: 'button', onclick: async () => { if (await confirmDialog('Supprimer ce plan de travail ?', 'Il ira dans la corbeille.')) { await store.remove(p.id, 'Plan de travail supprimé'); location.hash = '#/plans-travail'; toast('Plan mis à la corbeille', { action: 'Annuler', onAction: () => store.undo() }); } } }, 'Supprimer')] }),
    h('p', {}, h('a', { href: '#/plans-travail', class: 'back' }, '← Plans de travail')),
    h('section', { class: 'card form' },
      h('div', { class: 'grid-3' },
        field('Titre', h('input', { value: p.title, 'data-testid': 'wp-title', onchange: (e) => save({ title: e.target.value.trim() || p.title }, 'Titre du plan') })),
        field('Du', h('input', { type: 'date', value: p.from || '', onchange: (e) => save({ from: e.target.value }, 'Dates du plan') })),
        field('Au', h('input', { type: 'date', value: p.to || '', onchange: (e) => save({ to: e.target.value }, 'Dates du plan') }))),
      field('Consigne aux élèves', h('textarea', { rows: 2, 'data-testid': 'wp-consigne', onchange: (e) => save({ consigne: e.target.value }, 'Consigne du plan') }, p.consigne || ''))),
    h('section', { class: 'card' }, h('h2', {}, 'Tâches'),
      tasks.length ? h('ol', { class: 'wp-tasks' }, tasks.map((t, i) => h('li', { 'data-testid': 'wp-task' },
        h('div', { class: 'row wrap' }, h('strong', {}, t.label), h('span', { class: 'small muted' }, `· ${forLabel(t)}`),
          h('span', { style: { flex: 1 } }),
          i > 0 ? h('button', { class: 'btn btn-small', type: 'button', 'aria-label': 'Monter', onclick: () => { const n = [...tasks]; [n[i - 1], n[i]] = [n[i], n[i - 1]]; setTasks(n, 'Ordre des tâches'); } }, '↑') : null,
          h('button', { class: 'btn btn-small', type: 'button', onclick: () => taskDialog(cls, students, levels, t, (nt) => setTasks(tasks.map(x => x.id === t.id ? nt : x), 'Tâche modifiée')) }, 'Modifier'),
          h('button', { class: 'btn btn-small', type: 'button', 'data-testid': 'wp-task-del', onclick: () => setTasks(tasks.filter(x => x.id !== t.id), 'Tâche retirée') }, 'Retirer')))))
        : h('p', { class: 'muted small' }, 'Ajoutez les exercices de la semaine : fichier p. 12 ex. 3, lecture du texte 4, ceinture de calcul…'),
      h('button', { class: 'btn', type: 'button', 'data-testid': 'wp-task-add', onclick: () => taskDialog(cls, students, levels, null, (nt) => setTasks([...tasks, nt], 'Tâche ajoutée')) }, icon('plus', 16), 'Ajouter une tâche')),
    tasks.length ? h('section', { class: 'card' }, h('h2', {}, 'Aperçu par élève'),
      h('ul', { class: 'plain small' }, students.map(st => h('li', {}, h('strong', {}, st.firstName), ` : ${tasksFor(p, st, levelOf).length} tâche(s)`)))) : null);
}

function taskDialog(cls, students, levels, t, done) {
  const chosen = new Set(t?.studentIds || []);
  const label = h('input', { name: 'label', required: true, value: t?.label || '', placeholder: 'ex. Fichier de maths p. 12, exercices 1 à 3', 'data-testid': 'wp-task-label' });
  const forSel = h('select', { name: 'for', 'data-testid': 'wp-task-for' }, [['tous', 'Toute la classe'], ...(levels.length > 1 ? [['niveau', 'Un niveau']] : []), ['eleves', 'Des élèves choisis']].map(([v, l]) => h('option', { value: v, selected: (t?.for || 'tous') === v }, l)));
  const lvl = h('select', { name: 'level' }, levels.map(l => h('option', { value: l, selected: t?.level === l }, l)));
  const lvlBox = h('div', {}, field('Niveau', lvl));
  const whoBox = h('div', { class: 'chips', 'data-testid': 'wp-task-students' }, students.map(st => h('label', { class: 'chip' },
    h('input', { type: 'checkbox', checked: chosen.has(st.id), 'data-testid': 'wp-task-student', onchange: (e) => { e.target.checked ? chosen.add(st.id) : chosen.delete(st.id); } }), st.firstName)));
  const sync = () => { lvlBox.hidden = forSel.value !== 'niveau'; whoBox.hidden = forSel.value !== 'eleves'; };
  forSel.addEventListener('change', sync); sync();
  const form = h('form', { class: 'form', onsubmit: (e) => e.preventDefault() }, field('Tâche', label), field('Pour', forSel), lvlBox, whoBox);
  modal({ title: t ? 'Modifier la tâche' : 'Nouvelle tâche', body: form, actions: [{ label: 'Annuler' }, { label: 'Enregistrer', primary: true, testid: 'wp-task-save', onClick: async () => {
    const d = formData(form); if (!d.label?.trim()) return false;
    await done({ id: t?.id || store.uid(), label: d.label.trim(), for: d.for, level: d.for === 'niveau' ? d.level : '', studentIds: d.for === 'eleves' ? [...chosen] : [] });
  } }] });
}

export function printPlan(p, cls, students, levelOf) {
  const dates = [p.from ? model.frDate(p.from, { weekday: 'long', day: 'numeric', month: 'long' }) : '', p.to ? model.frDate(p.to, { weekday: 'long', day: 'numeric', month: 'long' }) : ''].filter(Boolean).join(' → ');
  return h('div', { class: 'print-doc wp-print' }, students.map((st, i) => {
    const ts = tasksFor(p, st, levelOf); if (!ts.length) return null;
    return h('div', { class: `wp-sheet${i ? ' wp-break' : ''}` },
      h('header', { class: 'print-head' }, h('h1', {}, p.title), h('p', {}, `Prénom : ${st.firstName}${dates ? ` · ${dates}` : ''}`)),
      p.consigne ? h('p', { class: 'wp-consigne' }, p.consigne) : null,
      h('table', { class: 'print-table wp-table' },
        h('thead', {}, h('tr', {}, h('th', { style: { width: '6%' } }, 'N°'), h('th', {}, 'Ce que j’ai à faire'), h('th', { style: { width: '10%' } }, 'Fait'), h('th', { style: { width: '12%' } }, 'Corrigé'), h('th', { style: { width: '16%' } }, 'Mon avis'))),
        h('tbody', {}, ts.map((t, k) => h('tr', {}, h('td', {}, String(k + 1)), h('td', {}, t.label), h('td', { class: 'wp-box' }, '☐'), h('td', { class: 'wp-box' }, '☐'), h('td', { class: 'wp-box' }, '😀 😐 😟'))))),
      h('p', { class: 'wp-sign' }, 'Signature des parents : ……………………………………'));
  }));
}
