// Météo des émotions : chaque matin, l'humeur de chaque élève (touchée par l'élève sur la tablette, ou notée par l'enseignante).
// Suivi discret, visible seulement ici : jamais projeté, jamais dans les documents aux familles.
// Repère : un élève qui ne va pas bien plusieurs jours d'école de suite.
import * as store from '../store.js';
import * as model from '../model.js';
import * as PL from '../planning.js';
import { h, toast } from '../ui.js';
import { pageHeader, subTabs, needClass } from '../components.js';

export const MOODS = [['content', '😀', 'Content'], ['calme', '😌', 'Calme'], ['bof', '😐', 'Bof'], ['fatigue', '😴', 'Fatigué'], ['inquiet', '😟', 'Inquiet'], ['triste', '😢', 'Triste'], ['colere', '😠', 'En colère']];
export const NEGATIVE = new Set(['inquiet', 'triste', 'colere']);
export const moodOf = (k) => MOODS.find(m => m[0] === k) || null;
export const moodsOn = (classId, date) => store.all('mood').filter(m => !m.deletedAt && m.classId === classId && m.date === date);

/** Jours d'école de la classe avant une date (les plus récents d'abord). */
function schoolDaysBefore(cls, date, n) {
  const out = []; let d = date;
  for (let i = 0; i < 40 && out.length < n; i++) { if (PL.isSchoolDay(cls, d).ok) out.push(d); d = model.addDays(d, -1); }
  return out;
}
/** Élèves dont l'humeur est « inquiet / triste / en colère » au moins `need` jours d'école de suite (jusqu'à `date`). */
export function alerts(cls, date, need = 3) {
  const days = schoolDaysBefore(cls, date, need);
  if (days.length < need) return [];
  const all = store.all('mood').filter(m => !m.deletedAt && m.classId === cls.id && days.includes(m.date));
  return model.studentsOfClass(cls.id, { date }).map(x => x.student).filter(st => days.every(d => NEGATIVE.has(all.find(m => m.studentId === st.id && m.date === d)?.mood)));
}
async function setMood(cls, st, date, mood) {
  const cur = moodsOn(cls.id, date).find(m => m.studentId === st.id);
  if (cur && (cur.mood === mood || !mood)) await store.remove(cur.id, 'Humeur retirée');
  else if (cur) await store.update(cur.id, { mood }, 'Humeur', { quiet: true });
  else await store.create('mood', { classId: cls.id, studentId: st.id, date, mood, sensitive: true }, 'Humeur');
}

export function render({ query, rerender }) {
  const cls = model.currentClass();
  if (!cls) return h('div', { class: 'page' }, pageHeader('Météo des émotions'), needClass());
  const date = /^\d{4}-\d{2}-\d{2}$/.test(query?.d || '') ? query.d : model.todayIso();
  const students = model.studentsOfClass(cls.id, { date }).map(x => x.student).sort((a, b) => (a.firstName || '').localeCompare(b.firstName || ''));
  const today = moodsOn(cls.id, date);
  const al = alerts(cls, date);
  const count = (k) => today.filter(m => m.mood === k).length;
  const grid = h('div', { class: 'mood-grid', 'data-testid': 'mood-grid' }, students.map(st => {
    const cur = today.find(m => m.studentId === st.id)?.mood;
    return h('div', { class: `mood-row ${cur && NEGATIVE.has(cur) ? 'neg' : ''}`, 'data-testid': 'mood-row' },
      h('span', { class: 'mood-name' }, st.firstName),
      h('div', { class: 'mood-btns' }, MOODS.map(([k, e, l]) => h('button', { type: 'button', class: `mood-btn ${cur === k ? 'on' : ''}`, title: l, 'aria-label': `${st.firstName} : ${l}`, 'aria-pressed': String(cur === k),
        'data-testid': `mood-${k}`, onclick: async () => { await setMood(cls, st, date, k); rerender(); } }, e))));
  }));
  return h('div', { class: 'page' },
    pageHeader('Météo des émotions', { favKey: 'classe/emotions', subtitle: `${model.frDate(date, { weekday: 'long', day: 'numeric', month: 'long' })} · ${today.length}/${students.length} élève(s)` }),
    subTabs(),
    h('div', { class: 'row wrap' },
      h('a', { class: 'btn btn-small', href: `#/emotions?d=${model.addDays(date, -1)}` }, '← Veille'),
      date !== model.todayIso() ? h('a', { class: 'btn btn-small', href: '#/emotions' }, 'Aujourd’hui') : null,
      h('a', { class: 'btn btn-small', href: `#/emotions?d=${model.addDays(date, 1)}` }, 'Lendemain →')),
    al.length ? h('div', { class: 'banner warn', 'data-testid': 'mood-alert' }, `À surveiller : ${al.map(s => s.firstName).join(', ')} — pas bien depuis au moins 3 jours d’école de suite. Un petit mot, un temps d’échange ?`) : null,
    h('section', { class: 'card' },
      h('p', { class: 'small muted' }, 'Chaque élève touche son humeur (ou vous la notez). Toucher à nouveau la même humeur l’enlève. Visible seulement ici : jamais projeté, jamais dans les documents aux familles.'),
      h('p', { class: 'mood-summary', 'data-testid': 'mood-summary' }, MOODS.filter(([k]) => count(k)).map(([k, e, l]) => `${e} ${count(k)}`).join('   ') || 'Aucune humeur notée ce jour.'),
      students.length ? grid : h('p', { class: 'muted' }, 'Pas encore d’élèves dans cette classe.')),
    h('p', { class: 'small muted' }, 'Les humeurs restent dans Neko sur cet appareil (et dans vos sauvegardes). Pour tout effacer à la fin de l’année : Réglages › Données.'));
}
