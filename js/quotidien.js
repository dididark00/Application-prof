// Automatismes du quotidien : révisions espacées (J+1, J+7, J+30) d'après le cahier journal,
// anniversaires du jour. Tout est calculé à partir de ce qui est déjà saisi : rien à remplir en plus.
import * as store from './store.js';
import * as model from './model.js';
import * as PL from './planning.js';

export const STEPS = [
  { k: 1, label: 'J+1', name: 'la dernière fois' },
  { k: 7, label: 'J+7', name: 'il y a une semaine' },
  { k: 30, label: 'J+30', name: 'il y a un mois' },
];

/** Jour de classe (de l'enseignante) précédent. */
export function prevClassDay(cls, date) {
  for (let i = 1; i <= 60; i++) { const d = model.addDays(date, -i); if (PL.isSchoolDay(cls, d).ok && PL.isMyDay(cls, d)) return d; }
  return model.addDays(date, -1);
}

export const revisionsOn = () => !store.getSettings().revisions?.off;
const titleOf = (o) => o.snapshot?.title || o.title || '';

/** Séances faites à réviser à la date : chaque séance revient une fois à J+1, J+7 et J+30
 *  (au premier jour de classe qui suit, pour ne rien perdre pendant les week-ends et les vacances). */
export function revisionsDue(cls, date = model.todayIso()) {
  if (!cls || !revisionsOn()) return [];
  // Un jour sans classe (week-end, vacances, jour de la binôme) : rien ; tout revient au prochain jour de classe.
  if (!(PL.isSchoolDay(cls, date).ok && PL.isMyDay(cls, date))) return [];
  const prev = prevClassDay(cls, date);
  const done = store.all('occurrence').filter(o => !o.deletedAt && o.classId === cls.id && ['faite', 'partielle'].includes(o.status) && o.date < date && titleOf(o));
  const out = [];
  for (const st of STEPS) {
    const hi = model.addDays(date, -st.k), lo = model.addDays(prev, -st.k);
    for (const o of done) if (o.date <= hi && o.date > lo && !Object.keys(o.revisions || {}).some(x => Number(x) >= st.k) /* révisé à ce palier ou plus loin : c'est fait */) out.push({ o, step: st, title: titleOf(o), subject: o.subject || '', objective: o.snapshot?.objective || '', date: o.date });
  }
  // Une séance n'apparaît qu'une fois : au palier le plus avancé (après des vacances, pas de J+1 et J+7 empilés),
  // même si elle a été faite en deux fois (partielle puis faite).
  const best = new Map();
  for (const r of out) { const key = r.o.sessionId || r.o.id; if (!best.has(key) || best.get(key).step.k < r.step.k) best.set(key, r); }
  return [...best.values()].sort((a, b) => a.step.k - b.step.k || a.date.localeCompare(b.date));
}

export async function markRevised(items, date = model.todayIso()) {
  const ops = items.map(r => ({ id: r.o.id, patch: { revisions: { ...(store.get(r.o.id)?.revisions || {}), [r.step.k]: date } } }));
  if (ops.length) await store.batch(ops, ops.length > 1 ? 'Révisions faites' : 'Révision faite');
}

/** Anniversaires : ceux du jour, plus ceux tombés depuis le dernier jour de classe (week-end, mercredi, vacances). */
export function birthdaysOn(cls, date = model.todayIso(), { ahead = 0 } = {}) {
  if (!cls) return [];
  const from = model.addDays(prevClassDay(cls, date), 1);
  const to = model.addDays(date, ahead);
  const year = Number(date.slice(0, 4));
  const out = [];
  for (const { student: s } of model.studentsOfClass(cls.id, { date })) {
    if (!s.birthDate || !/^\d{4}-\d{2}-\d{2}$/.test(s.birthDate)) continue;
    for (const y of [year - 1, year, year + 1]) {
      let d = `${y}${s.birthDate.slice(4)}`;
      if (d.endsWith('-02-29') && new Date(`${y}-02-29T12:00`).getMonth() !== 1) d = `${y}-02-28`;
      if (d >= from && d <= to) out.push({ student: s, date: d, age: y - Number(s.birthDate.slice(0, 4)), today: d === date, past: d < date });
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || (a.student.firstName || '').localeCompare(b.student.firstName || ''));
}
