// Bilan de l'année : ce qui a été fait, tiré du cahier journal, des séquences, des programmations,
// des évaluations et du carnet PES. On choisit les parties, puis on imprime (ou PDF).
import * as store from '../store.js';
import * as model from '../model.js';
import * as P from '../pedago.js';
import * as O from '../orga.js';
import { h } from '../ui.js';
import { pageHeader, subTabs, needClass } from '../components.js';
import { printDocument } from '../print.js';
import { reflexions } from './pes.js';

export const PARTS = [['seances', 'Séances faites par discipline'], ['sequences', 'Séquences'], ['notions', 'Notions des programmations'],
  ['evaluations', 'Évaluations'], ['pes', 'Réflexions et visites (PES)'], ['notes', 'Ce que je retiens de l’année']];
const mins = (o) => (o.start && o.end ? Math.max(0, model.minutes(o.end) - model.minutes(o.start)) : 0);
const hhmm = (m) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? String(m % 60).padStart(2, '0') : ''}`);

/** Toutes les données du bilan d'une classe sur son année (calculées, rien n'est recopié). */
export function yearReview(cls) {
  const year = store.get(cls.yearId); const ps = model.periodsOf(year);
  const from = ps[0]?.start || year?.start || '0000', to = ps.at(-1)?.end || year?.end || '9999';
  const done = store.all('occurrence').filter(o => !o.deletedAt && o.classId === cls.id && ['faite', 'partielle'].includes(o.status) && o.date >= from && o.date <= to);
  const bySubject = {};
  for (const o of done) { const k = o.subject || 'Autre'; (bySubject[k] ||= { n: 0, min: 0 }); bySubject[k].n++; bySubject[k].min += mins(o); }
  const sequences = P.ofClass('sequence', cls.id).filter(s => !s.deletedAt).map(seq => ({ seq, ...P.journalProgress(P.sessionsOfSequence(seq.id).map(x => x.id)) }))
    .sort((a, b) => (a.seq.subject || '').localeCompare(b.seq.subject || '') || (a.seq.number ?? 0) - (b.seq.number ?? 0));
  const progs = P.ofClass('programmation', cls.id).filter(p => !p.deletedAt);
  const notions = progs.flatMap(p => P.notionsOf(p.id).filter(n => !n.deletedAt).map(n => ({ n, subject: p.subject, level: p.level, status: P.notionStatus(n) })));
  const evaluations = P.ofClass('evaluation', cls.id).filter(e => !e.deletedAt && (!e.date || (e.date >= from && e.date <= to))).sort((a, b) => (a.date || '').localeCompare(b.date || ''));
  const refl = reflexions().filter(x => x.o.classId === cls.id && x.o.date >= from && x.o.date <= to);
  const visits = O.pesItems('visite').filter(v => !v.deletedAt && (!v.date || (v.date >= from && v.date <= to)));
  return { year, from, to, done, bySubject, sequences, notions, evaluations, refl, visits, pes: model.isPES(year) };
}

function doc(cls, r, parts) {
  const on = (k) => parts.includes(k) && (k !== 'pes' || r.pes);
  const subjects = Object.entries(r.bySubject).sort((a, b) => b[1].n - a[1].n);
  const notionsBy = {}; for (const x of r.notions) (notionsBy[x.subject || 'Autre'] ||= []).push(x);
  return h('div', { class: 'print-doc bilan-annee' },
    h('header', { class: 'print-head' }, h('h1', {}, `Bilan de l’année ${r.year?.label || ''}`.trim()), h('p', {}, `${cls.name} · du ${model.frShort(r.from)} au ${model.frShort(r.to)}`)),
    on('seances') ? h('section', { class: 'keep', 'data-testid': 'ba-seances' }, h('h2', { class: 'print-h2' }, `Séances faites : ${r.done.length}${subjects.length ? ` (${hhmm(subjects.reduce((a, [, v]) => a + v.min, 0))})` : ''}`),
      subjects.length ? h('table', { class: 'print-table' }, h('thead', {}, h('tr', {}, h('th', {}, 'Discipline'), h('th', {}, 'Séances'), h('th', {}, 'Temps'))),
        h('tbody', {}, subjects.map(([k, v]) => h('tr', {}, h('td', {}, k), h('td', {}, String(v.n)), h('td', {}, v.min ? hhmm(v.min) : '—'))))) : h('p', { class: 'muted' }, 'Aucune séance marquée faite au cahier journal.')) : null,
    on('sequences') ? h('section', { class: 'keep', 'data-testid': 'ba-sequences' }, h('h2', { class: 'print-h2' }, `Séquences : ${r.sequences.length}`),
      r.sequences.length ? h('table', { class: 'print-table' }, h('thead', {}, h('tr', {}, h('th', {}, 'Discipline'), h('th', {}, 'Séquence'), h('th', {}, 'Séances faites'))),
        h('tbody', {}, r.sequences.map(x => h('tr', {}, h('td', {}, x.seq.subject || ''), h('td', {}, P.sequenceTitle(x.seq)), h('td', {}, x.total ? `${x.done}/${x.total}` : '—'))))) : h('p', { class: 'muted' }, 'Aucune séquence.')) : null,
    on('notions') ? h('section', { class: 'keep', 'data-testid': 'ba-notions' }, h('h2', { class: 'print-h2' }, `Notions : ${r.notions.filter(x => x.status === 'terminée').length} terminée(s) sur ${r.notions.length}`),
      Object.keys(notionsBy).length ? Object.entries(notionsBy).map(([sub, list]) => h('div', { class: 'keep' }, h('h3', {}, sub),
        h('ul', {}, list.map(x => h('li', {}, `${x.n.title || 'Notion'} — ${x.status}`))))) : h('p', { class: 'muted' }, 'Aucune programmation.')) : null,
    on('evaluations') ? h('section', { class: 'keep', 'data-testid': 'ba-evaluations' }, h('h2', { class: 'print-h2' }, `Évaluations : ${r.evaluations.length}`),
      r.evaluations.length ? h('ul', {}, r.evaluations.map(e => h('li', {}, `${e.date ? model.frShort(e.date) + ' — ' : ''}${e.title || 'Évaluation'}${e.subject ? ` (${e.subject})` : ''}`))) : h('p', { class: 'muted' }, 'Aucune évaluation.')) : null,
    on('pes') ? h('section', { class: 'keep', 'data-testid': 'ba-pes' }, h('h2', { class: 'print-h2' }, `Année de stage : ${r.visits.length} visite(s), ${r.refl.length} réflexion(s)`),
      r.visits.length ? h('ul', {}, r.visits.map(v => h('li', {}, `${v.date ? model.frShort(v.date) + ' — ' : ''}${v.title || 'Visite'}${v.visitor ? ` (${v.visitor})` : ''}`))) : null,
      r.refl.map(({ o, title }) => h('div', { class: 'keep' }, h('h3', {}, `${model.frShort(o.date)} — ${title}`),
        h('p', { class: 'pre' }, [['marche', 'Bien marché'], ['changer', 'À changer'], ['appris', 'Appris']].filter(([k]) => o.reflexion[k]).map(([k, l]) => `${l} : ${o.reflexion[k]}`).join('\n'))))) : null,
    on('notes') && r.year?.bilanNotes ? h('section', { class: 'keep', 'data-testid': 'ba-notes' }, h('h2', { class: 'print-h2' }, 'Ce que je retiens de l’année'), h('p', { class: 'pre' }, r.year.bilanNotes)) : null);
}

export function render({ rerender }) {
  const cls = model.currentClass(); const miss = needClass();
  if (miss) return h('div', { class: 'page' }, pageHeader('Bilan de l’année'), subTabs(), miss);
  const r = yearReview(cls);
  const st = store.getSettings();
  const parts = PARTS.map(([k]) => k).filter(k => !(st.bilanAnnee?.hidden || []).includes(k));
  const setPart = (k, on) => { const hidden = new Set(st.bilanAnnee?.hidden || []); on ? hidden.delete(k) : hidden.add(k); store.setSettings({ bilanAnnee: { ...(st.bilanAnnee || {}), hidden: [...hidden] } }).then(() => rerender()); };
  return h('div', { class: 'page' },
    pageHeader('Bilan de l’année', { favKey: 'organisation/bilan-annee', subtitle: `${cls.name} · tout est repris du cahier journal, des séquences, des programmations et des évaluations`,
      actions: [h('button', { class: 'btn btn-primary', type: 'button', 'data-testid': 'ba-print', onclick: () => printDocument(doc(cls, r, parts)) }, 'Imprimer ou PDF…')] }),
    subTabs(),
    h('section', { class: 'card' }, h('h2', {}, 'Parties à inclure'),
      h('div', { class: 'row wrap' }, PARTS.filter(([k]) => k !== 'pes' || r.pes).map(([k, l]) => h('label', { class: 'inline' },
        h('input', { type: 'checkbox', checked: parts.includes(k), 'data-testid': `ba-part-${k}`, onchange: (e) => setPart(k, e.target.checked) }), l))),
      parts.includes('notes') ? h('label', {}, 'Ce que je retiens de l’année (pour moi, mon entretien ou l’an prochain)',
        h('textarea', { rows: 4, 'data-testid': 'ba-notes-input', onchange: (e) => r.year && store.update(r.year.id, { bilanNotes: e.target.value }, 'Bilan de l’année', { quiet: true }) }, r.year?.bilanNotes || '')) : null),
    h('section', { class: 'card ba-preview', 'data-testid': 'ba-preview' }, doc(cls, r, parts)));
}
