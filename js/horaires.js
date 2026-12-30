// Horaires de l'école, propres à chaque classe (une classe = une école) :
// entrée, sortie, pause méridienne, récréations, jours particuliers, APC (facultatives).
// Ils servent seulement à l'affichage de l'EDT et aux heures proposées : ni les créneaux, ni l'impression
// ne sont modifiés.
import * as model from './model.js';

const M = (t) => model.minutes(t);
export const hhmm = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
export const fr = (t) => { const m = typeof t === 'number' ? t : M(t); return `${Math.floor(m / 60)} h${m % 60 ? ` ${String(m % 60).padStart(2, '0')}` : ''}`; };

/** Horaires saisis pour la classe, ou null s'ils ne sont pas renseignés. */
export function hoursOf(cls) {
  const s = cls?.schoolHours;
  if (!s || !s.start || !s.end) return null;
  return { start: s.start, end: s.end, lunch: s.lunch?.start && s.lunch?.end ? s.lunch : null, recess: (s.recess || []).filter(r => r.start && r.end && r.end > r.start),
    days: s.days || {}, apcOn: !!s.apcOn, apc: (s.apc || []).filter(a => a.day && a.start && a.end && a.end > a.start) };
}

/** Horaires d'un jour de la semaine (1 = lundi), jours particuliers compris. */
export function dayHours(cls, d) {
  const H = hoursOf(cls); if (!H) return null;
  const o = H.days[d] || {};
  const start = o.start || H.start; const end = o.end || H.end;
  const morningOnly = !!o.morningOnly;
  const lunch = morningOnly ? null : H.lunch;
  const realEnd = morningOnly && H.lunch && !o.end ? H.lunch.start : end;
  const recess = H.recess.filter(r => M(r.start) >= M(start) && M(r.end) <= M(realEnd));
  const apc = H.apcOn ? H.apc.filter(a => Number(a.day) === Number(d)) : [];
  return { start, end: realEnd, lunch, recess, apc, morningOnly };
}

/** Bandes à dessiner dans la grille pour un jour : récréations, pause méridienne, APC. */
export function bandsOf(cls, d) {
  const H = dayHours(cls, d); if (!H) return [];
  return [
    ...H.recess.map(r => ({ ...r, kind: 'recre', label: 'Récréation' })),
    ...(H.lunch ? [{ ...H.lunch, kind: 'lunch', label: 'Pause méridienne' }] : []),
    ...H.apc.map(a => ({ start: a.start, end: a.end, kind: 'apc', label: 'APC' })),
  ].sort((a, b) => a.start.localeCompare(b.start));
}

/** Pauses (récréation, pause méridienne) que chevauche un créneau. */
export function overlaps(cls, slot) {
  const H = dayHours(cls, slot.day); if (!H) return [];
  const out = M(slot.start) < M(H.start) || M(slot.end) > M(H.end) ? [{ kind: 'off', label: H.morningOnly && M(slot.end) > M(H.end) ? 'après-midi sans classe' : 'hors horaires' }] : [];
  return [...out, ...bandsOf(cls, slot.day).filter(b => b.kind !== 'apc' && M(slot.start) < M(b.end) && M(slot.end) > M(b.start))];
}

/** Heure de début proposée pour un nouveau créneau : après le dernier créneau du jour (et après la pause qui suit). */
export function nextStart(cls, slots, d) {
  const H = dayHours(cls, d);
  const ends = slots.filter(s => s.day === d).map(s => M(s.end));
  let m = ends.length ? Math.max(...ends) : (H ? M(H.start) : 510);
  for (const b of bandsOf(cls, d)) if (b.kind !== 'apc' && m >= M(b.start) && m < M(b.end)) m = M(b.end);
  return hhmm(m);
}

/** Résumé d'une ligne : « 8 h 30 – 16 h 30 · pause 11 h 45 – 13 h 30 · 2 récréations ». */
export function summary(cls) {
  const H = hoursOf(cls); if (!H) return '';
  return [`${fr(H.start)} – ${fr(H.end)}`, H.lunch ? `pause ${fr(H.lunch.start)} – ${fr(H.lunch.end)}` : '', H.recess.length ? `${H.recess.length} récréation${H.recess.length > 1 ? 's' : ''}` : '', H.apcOn && H.apc.length ? 'APC' : ''].filter(Boolean).join(' · ');
}
