// Suivi de la fluence : chrono d'une minute, mots lus et erreurs → mots correctement lus par minute (MCLM),
// courbe de chaque élève, élèves qui ne progressent plus signalés. Données de la classe seulement, sur l'appareil.
import * as store from '../store.js';
import * as model from '../model.js';
import { h, toast, modal, badge } from '../ui.js';
import { pageHeader, subTabs, needClass } from '../components.js';
import { printDocument } from '../print.js';
import { mcm } from '../exercices.js';
import { beep } from '../timer.js';

export const measuresOf = (studentId) => store.all('fluence').filter(x => x.studentId === studentId && !x.deletedAt).sort((a, b) => (a.date || '').localeCompare(b.date || '') || (a.createdAt || '').localeCompare(b.createdAt || ''));
/** Ne progresse plus : 3 dernières mesures sur au moins deux semaines, sans gain de plus de 2 mots. */
export function stagnating(list) {
  const l = list.slice(-3); if (l.length < 3) return false;
  const days = (new Date(l[2].date) - new Date(l[0].date)) / 86400000;
  return days >= 14 && l[2].mcm <= l[0].mcm + 2;
}
export function stagnants(cls, date = model.todayIso()) {
  return model.studentsOfClass(cls.id, { date }).map(x => x.student).filter(s => stagnating(measuresOf(s.id)));
}
export function spark(list, w = 140, hgt = 34) {
  if (!list.length) return h('span', { class: 'muted small' }, '—');
  const vals = list.map(x => x.mcm), max = Math.max(...vals, 10), min = Math.min(...vals, 0);
  const pts = vals.map((v, i) => `${list.length === 1 ? w / 2 : (i * (w - 8)) / (list.length - 1) + 4},${hgt - 4 - ((v - min) / Math.max(1, max - min)) * (hgt - 8)}`);
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', `0 0 ${w} ${hgt}`); svg.setAttribute('width', w); svg.setAttribute('height', hgt); svg.setAttribute('class', 'fl-spark'); svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', `Fluence : ${vals.join(', ')} mots par minute`);
  svg.innerHTML = `<polyline fill="none" stroke="currentColor" stroke-width="2" points="${pts.join(' ')}"/>${pts.map(p => `<circle cx="${p.split(',')[0]}" cy="${p.split(',')[1]}" r="2.6" fill="currentColor"/>`).join('')}`;
  return svg;
}

export function measureDialog(cls, s, done) {
  let t0 = null, elapsed = 0, tick = null; const LIMIT = 60;
  const time = h('strong', { class: 'fl-time', 'data-testid': 'fl-time' }, '1:00');
  const words = h('input', { type: 'number', min: 0, max: 400, 'data-testid': 'fl-words', style: { width: '90px' } });
  const errors = h('input', { type: 'number', min: 0, max: 100, value: 0, 'data-testid': 'fl-errors', style: { width: '70px' } });
  const secs = h('input', { type: 'number', min: 10, max: 300, value: LIMIT, 'data-testid': 'fl-seconds', style: { width: '70px' } });
  const text = h('input', { placeholder: 'Texte lu (facultatif)', 'data-testid': 'fl-text' });
  const out = h('p', { class: 'fl-result', 'data-testid': 'fl-result' });
  const calc = () => { out.textContent = words.value ? `${mcm(Number(words.value), Number(errors.value) || 0, Number(secs.value) || LIMIT)} mots correctement lus par minute` : ''; };
  [words, errors, secs].forEach(x => x.addEventListener('input', calc));
  const show = () => { const r = Math.max(0, LIMIT - elapsed); time.textContent = `${Math.floor(r / 60)}:${String(Math.floor(r % 60)).padStart(2, '0')}`; };
  const stop = () => { if (!t0) return; elapsed += (Date.now() - t0) / 1000; t0 = null; clearInterval(tick); secs.value = Math.min(LIMIT, Math.round(elapsed)) || LIMIT; startBtn.textContent = 'Reprendre'; calc(); words.focus(); };
  const startBtn = h('button', { class: 'btn btn-primary', type: 'button', 'data-testid': 'fl-start', onclick: () => {
    if (t0) { stop(); return; }
    t0 = Date.now(); startBtn.textContent = 'Stop';
    tick = setInterval(() => { const e = elapsed + (Date.now() - t0) / 1000; const r = Math.max(0, LIMIT - e); time.textContent = `${Math.floor(r / 60)}:${String(Math.floor(r % 60)).padStart(2, '0')}`; if (r <= 0) { stop(); beep(); } }, 200);
  } }, 'Démarrer (1 min)');
  show();
  modal({ title: `Fluence — ${s.firstName}`, onClose: () => clearInterval(tick), body: h('div', { class: 'form' },
    h('div', { class: 'row fl-chrono' }, time, startBtn),
    h('div', { class: 'row wrap' }, h('label', { class: 'inline' }, 'Mots lus', words), h('label', { class: 'inline' }, 'Erreurs', errors), h('label', { class: 'inline' }, 'Durée (s)', secs)),
    text, out,
    h('p', { class: 'small muted' }, 'Le chrono s’arrête seul au bout d’une minute (petit son). Arrêt avant la fin : la durée réelle est prise.')),
  actions: [{ label: 'Annuler' }, { label: 'Enregistrer', primary: true, testid: 'fl-save', onClick: async () => {
    if (!words.value) { toast('Indiquez le nombre de mots lus.', { kind: 'error' }); return false; }
    const w = Number(words.value), e = Number(errors.value) || 0, sec = Number(secs.value) || LIMIT;
    await store.create('fluence', { classId: cls.id, studentId: s.id, date: model.todayIso(), words: w, errors: e, seconds: sec, mcm: mcm(w, e, sec), text: text.value.trim() }, `Fluence : ${s.firstName}`);
    clearInterval(tick); done?.();
  } }] });
}

export function render({ rerender }) {
  const cls = model.currentClass(); const miss = needClass();
  if (miss) return h('div', { class: 'page' }, pageHeader('Fluence'), subTabs(), miss);
  const students = model.studentsOfClass(cls.id, { date: model.todayIso() }).map(x => x.student);
  const rows = students.map(s => ({ s, list: measuresOf(s.id) }));
  const flagged = rows.filter(r => stagnating(r.list));
  const doc = () => h('div', { class: 'print-doc' }, h('header', { class: 'print-head' }, h('h1', {}, 'Fluence de lecture'), h('p', {}, `${cls.name} · mots correctement lus par minute`)),
    h('table', { class: 'print-table' }, h('thead', {}, h('tr', {}, h('th', {}, 'Élève'), h('th', {}, 'Mesures (date : MCLM)'), h('th', {}, 'Dernière'))),
      h('tbody', {}, rows.map(({ s, list }) => h('tr', {}, h('td', {}, `${s.firstName} ${s.lastName || ''}`.trim()), h('td', {}, list.map(x => `${model.frShort(x.date)} : ${x.mcm}`).join(' · ')), h('td', {}, list.length ? String(list.at(-1).mcm) : '—'))))));
  return h('div', { class: 'page' },
    pageHeader('Fluence', { favKey: 'classe/fluence', subtitle: `${cls.name} · mots correctement lus par minute (chrono d’une minute)`,
      actions: [h('button', { class: 'btn', type: 'button', 'data-testid': 'fl-print', onclick: () => printDocument(doc()) }, 'Imprimer le suivi')] }),
    subTabs(),
    flagged.length ? h('p', { class: 'banner', 'data-testid': 'fl-flagged' }, `Ne progressent plus depuis 3 mesures : ${flagged.map(r => r.s.firstName).join(', ')}. Un entraînement ciblé (relecture, lecture en duo) peut aider.`) : null,
    h('section', { class: 'card' }, h('table', { class: 'table fl-table' },
      h('thead', {}, h('tr', {}, h('th', {}, 'Élève'), h('th', {}, 'Dernière mesure'), h('th', {}, 'Progression'), h('th', {}, ''))),
      h('tbody', {}, rows.map(({ s, list }) => h('tr', { 'data-testid': 'fl-row' },
        h('td', {}, h('a', { href: `#/eleve/${s.id}` }, s.firstName), stagnating(list) ? [' ', badge('stagne', 'warn')] : null),
        h('td', {}, list.length ? `${list.at(-1).mcm} mots/min · ${model.frShort(list.at(-1).date)}` : h('span', { class: 'muted' }, 'pas encore mesuré')),
        h('td', { class: 'fl-spark-cell' }, spark(list)),
        h('td', {}, h('button', { class: 'btn btn-small btn-primary', type: 'button', 'data-testid': 'fl-measure', onclick: () => measureDialog(cls, s, rerender) }, 'Mesurer'))))))),
    h('p', { class: 'small muted' }, 'Fiches de texte à lire : Créer › Générateurs d’exercices › Fluence.'));
}
