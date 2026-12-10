// Synthèse d'un élève, calculée à partir de ce qui est déjà noté (évaluations, observations, fluence, ceintures,
// appel, dispositifs) : fiche « rendez-vous parents » et fiche de liaison pour l'enseignante de l'an prochain.
import * as store from '../store.js';
import * as model from '../model.js';
import * as E from '../eleve.js';
import * as V from '../vie.js';
import { h, toast } from '../ui.js';
import { pageHeader, subTabs, needClass } from '../components.js';
import { printDocument } from '../print.js';
import { resultsOf, scale } from './evaluations.js';
import { measuresOf } from './fluence.js';
import * as B from './ceintures.js';

/** Synthèse : forces, points à travailler, fluence, ceintures, absences, dispositifs, observations récentes. */
export function studentSummary(cls, s, { from = null } = {}) {
  const keys = scale().map(([k]) => k); const top = keys.length - 1;
  const res = resultsOf(s.id, cls.id, from).filter(x => !x.absent && x.level).sort((a, b) => (b.ev.date || '').localeCompare(a.ev.date || ''));
  const seen = new Set(); const last = res.filter(x => { const k = `${x.ev.subject}|${x.item.label}`; if (seen.has(k)) return false; seen.add(k); return true; });
  const rank = (x) => keys.indexOf(x.level);
  const label = (x) => `${x.item.label || x.ev.title}${x.ev.subject ? ` (${x.ev.subject})` : ''}`;
  const strengths = last.filter(x => rank(x) >= Math.max(2, top - 1)).slice(0, 6).map(label);
  const toWork = last.filter(x => rank(x) >= 0 && rank(x) <= 1).slice(0, 6).map(label);
  const fl = measuresOf(s.id);
  const { domains, levels } = B.config();
  const belts = domains.map(d => ({ d, st: B.stateOf(cls, s.id, d.id) })).filter(x => x.st.got >= 0).map(x => `${x.d.name} : ${levels[x.st.got][0].toLowerCase()}`);
  const att = V.attendanceOfStudent(s.id).filter(x => !from || x.a.date >= from);
  const abs = att.filter(x => x.m.status === 'absent').length, late = att.filter(x => x.m.status === 'retard').length;
  const plans = E.of('plan', s.id).filter(p => p.status !== 'terminé').map(p => `${p.kind}${p.status ? ` (${p.status})` : ''}`);
  const obs = E.of('observation', s.id).filter(o => o.text && !/^Observé·e \/ interrogé·e/.test(o.text)).slice(0, 5);
  const levelsMarks = Object.values(E.latestLevels(s.id)).map(l => `${l.domain} : ${l.level}`);
  return { strengths, toWork, fl, belts, abs, late, plans, obs, levelsMarks };
}
const list = (title, items, empty) => h('div', { class: 'keep ds-block' }, h('h3', {}, title), items.length ? h('ul', {}, items.map(x => h('li', {}, x))) : h('p', { class: 'muted' }, empty));
const flText = (fl) => fl.length ? `${fl.at(-1).mcm} mots correctement lus par minute (le ${model.frShort(fl.at(-1).date)})${fl.length > 1 ? `, ${fl.at(-1).mcm - fl[0].mcm >= 0 ? '+' : ''}${fl.at(-1).mcm - fl[0].mcm} depuis le ${model.frShort(fl[0].date)}` : ''}` : 'pas encore mesurée';

/** Fiche d'une page pour préparer un rendez-vous avec la famille. */
export function rdvSheet(cls, s, r = null) {
  const x = studentSummary(cls, s);
  return h('div', { class: 'print-doc ds-sheet' },
    h('header', { class: 'print-head' }, h('h1', {}, `Rendez-vous — ${s.firstName} ${s.lastName || ''}`.trim()),
      h('p', {}, [cls.name, r ? `${model.frDate(r.date, { weekday: 'long', day: 'numeric', month: 'long' })} ${r.start}` : '', r?.with ? `avec ${r.with}` : '', r?.motif || ''].filter(Boolean).join(' · '))),
    h('div', { class: 'ds-grid' },
      list('Points forts', [...x.strengths, ...x.belts.map(b => `Ceinture ${b}`)], 'À compléter'),
      list('À travailler', x.toWork, 'Rien de particulier dans les évaluations')),
    h('p', {}, h('b', {}, 'Lecture (fluence) : '), flText(x.fl)),
    x.levelsMarks.length ? h('p', {}, h('b', {}, 'Niveaux : '), x.levelsMarks.join(' · ')) : null,
    h('p', {}, h('b', {}, 'Présence : '), `${x.abs} demi-journée(s) d’absence, ${x.late} retard(s) cette année`),
    x.plans.length ? h('p', {}, h('b', {}, 'Dispositifs : '), x.plans.join(', ')) : null,
    x.obs.length ? list('Observations récentes', x.obs.map(o => `${model.frShort(o.date)} — ${o.text}`), '') : null,
    h('div', { class: 'keep ds-block' }, h('h3', {}, 'Notes pendant l’entretien'), h('div', { class: 'ds-lines' })),
    h('div', { class: 'keep ds-block' }, h('h3', {}, 'Ce que nous décidons'), h('div', { class: 'ds-lines short' })));
}
export function printRdv(cls, s, r) { printDocument(rdvSheet(cls, s, r)); }

// ───────── Fiche de liaison (fin d'année) : une par élève, relue et complétée, imprimée pour l'enseignante suivante
function liaisonSheet(cls, s) {
  const x = studentSummary(cls, s); const L = s.liaison || {};
  return h('div', { class: 'print-doc ds-sheet ds-liaison' },
    h('header', { class: 'print-head' }, h('h1', {}, `Fiche de liaison — ${s.firstName} ${s.lastName || ''}`.trim()), h('p', {}, `${cls.name} · ${store.get(cls.yearId)?.label || ''}`)),
    h('div', { class: 'ds-grid' }, list('Acquis', [...x.strengths, ...x.belts.map(b => `Ceinture ${b}`)], '—'), list('À consolider', x.toWork, '—')),
    h('p', {}, h('b', {}, 'Lecture (fluence) : '), flText(x.fl)),
    x.plans.length ? h('p', {}, h('b', {}, 'Dispositifs et aménagements : '), x.plans.join(', ')) : null,
    L.points ? h('div', { class: 'keep ds-block' }, h('h3', {}, 'Points d’attention'), h('p', { class: 'pre' }, L.points)) : null,
    L.aides ? h('div', { class: 'keep ds-block' }, h('h3', {}, 'Ce qui l’aide'), h('p', { class: 'pre' }, L.aides)) : null);
}
export function renderLiaison({ rerender }) {
  const cls = model.currentClass(); const miss = needClass();
  if (miss) return h('div', { class: 'page' }, pageHeader('Fiches de liaison'), subTabs(), miss);
  const st = model.studentsOfClass(cls.id).map(x => x.student);
  const save = (s, k, v) => store.update(s.id, { liaison: { ...(store.get(s.id).liaison || {}), [k]: v } }, 'Fiche de liaison', { quiet: true });
  return h('div', { class: 'page' },
    pageHeader('Fiches de liaison', { favKey: 'classe/liaison', subtitle: `${cls.name} · remplies d’après l’année (évaluations, fluence, ceintures, dispositifs) ; ajoutez seulement vos mots`,
      actions: [h('button', { class: 'btn btn-primary', type: 'button', 'data-testid': 'li-print-all', onclick: () => printDocument(h('div', {}, st.map(s => h('div', { class: 'page-break' }, liaisonSheet(cls, s))))) }, 'Tout imprimer')] }),
    subTabs(),
    h('div', { class: 'stack' }, st.map(s => { const x = studentSummary(cls, s); return h('details', { class: 'card', 'data-testid': 'li-student' },
      h('summary', {}, h('strong', {}, s.firstName), h('span', { class: 'small muted' }, ` · ${x.strengths.length} acquis, ${x.toWork.length} à consolider${x.plans.length ? ` · ${x.plans.join(', ')}` : ''}`)),
      liaisonSheet(cls, s),
      h('label', {}, 'Points d’attention', h('textarea', { rows: 2, 'data-testid': 'li-points', onchange: (e) => save(s, 'points', e.target.value) }, s.liaison?.points || '')),
      h('label', {}, 'Ce qui l’aide', h('textarea', { rows: 2, 'data-testid': 'li-aides', onchange: (e) => save(s, 'aides', e.target.value) }, s.liaison?.aides || '')),
      h('button', { class: 'btn btn-small', type: 'button', 'data-testid': 'li-print', onclick: () => printDocument(liaisonSheet(cls, store.get(s.id))) }, 'Imprimer sa fiche')); })));
}
