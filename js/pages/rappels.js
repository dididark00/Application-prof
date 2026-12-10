// Cartes « Aujourd'hui » : révisions espacées et anniversaires, avec leur écran pour la classe.
import * as store from '../store.js';
import * as model from '../model.js';
import { h, toast, bigOverlay } from '../ui.js';
import * as Q from '../quotidien.js';

/** Révisions du jour : 2 minutes en début de séance, sans rien préparer. */
export function revisionsCard(cls, date, rerender) {
  const list = Q.revisionsDue(cls, date);
  if (!list.length) return null;
  return h('section', { class: 'card', 'data-testid': 'today-revisions' },
    h('div', { class: 'card-head' }, h('h2', {}, 'À réviser aujourd’hui'),
      h('button', { class: 'btn btn-small btn-primary', type: 'button', 'data-testid': 'rev-project', onclick: () => showRevisions(list) }, 'Projeter')),
    h('p', { class: 'small muted' }, 'Rappel rapide de ce qui a été vu la dernière fois, il y a une semaine et il y a un mois (d’après le cahier journal).'),
    h('ul', { class: 'plain rev-list' }, list.map(r => h('li', { class: 'rev-item', 'data-testid': 'rev-item' },
      h('span', { class: 'rev-step' }, r.step.label),
      h('span', { class: 'rev-txt' }, h('strong', {}, r.title), h('span', { class: 'small muted' }, ` · ${r.subject || 'séance'} · ${model.frDate(r.date, { weekday: 'short', day: 'numeric', month: 'short' })}`)),
      h('button', { class: 'btn btn-small', type: 'button', 'data-testid': 'rev-done', title: 'Révision faite : ne plus la proposer à ce palier',
        onclick: async () => { await Q.markRevised([r], date); rerender?.(); } }, '✓ Révisé')))),
    list.length > 1 ? h('button', { class: 'btn btn-small', type: 'button', 'data-testid': 'rev-all-done', onclick: async () => { await Q.markRevised(list, date); toast('Révisions notées', { action: 'Annuler', onAction: () => store.undo() }); rerender?.(); } }, 'Tout marquer révisé') : null);
}

/** Écran « On se souvient ? » : une carte par notion, la question de bilan si la fiche en a une. */
export function showRevisions(list) {
  const question = (r) => {
    const s = r.o.sessionId ? store.get(r.o.sessionId) : null;
    const ph = (r.o.snapshot?.phases || s?.phases || []).find(p => p.kind === 'bilan' && p.question);
    return ph?.question || 'Qu’avons-nous appris ? Explique avec tes mots, donne un exemple.';
  };
  bigOverlay({ testid: 'rev-overlay', label: 'On se souvient ?', className: 'rev-big', children: [
    h('h1', { class: 'big-title' }, 'On se souvient ?'),
    h('div', { class: 'rev-cards' }, list.map(r => h('div', { class: 'rev-card' },
      h('span', { class: 'rev-when' }, r.step.name), h('strong', {}, r.title), r.subject ? h('span', { class: 'rev-subj' }, r.subject) : null,
      h('p', {}, question(r))))),
  ] });
}

/** Anniversaires (du jour et depuis le dernier jour de classe), avec l'écran de fête. */
export function birthdaysCard(cls, date) {
  const list = Q.birthdaysOn(cls, date, { ahead: 7 });
  if (!list.length) return null;
  const now = list.filter(b => b.date <= date), soon = list.filter(b => b.date > date);
  return h('section', { class: 'card', 'data-testid': 'today-birthdays' },
    h('div', { class: 'card-head' }, h('h2', {}, '🎂 Anniversaires'),
      now.length ? h('button', { class: 'btn btn-small btn-primary', type: 'button', 'data-testid': 'bday-project', onclick: () => showBirthday(now) }, 'Fêter en classe') : null),
    now.length ? h('p', {}, now.map(b => `${b.student.firstName}${b.age > 0 ? ` (${b.age} ans)` : ''}${b.past ? ` — le ${model.frDate(b.date, { weekday: 'long', day: 'numeric' })}` : ' — aujourd’hui'}`).join(' · ')) : null,
    soon.length ? h('p', { class: 'small muted' }, 'Bientôt : ', soon.map(b => `${b.student.firstName} (${model.frDate(b.date, { weekday: 'short', day: 'numeric', month: 'short' })})`).join(', ')) : null);
}

export function showBirthday(list) {
  const names = list.map(b => b.student.firstName).filter(Boolean);
  const join = (a, and) => a.length > 1 ? `${a.slice(0, -1).join(', ')} ${and} ${a.at(-1)}` : a[0] || '';
  const confetti = Array.from({ length: 36 }, (_, i) => h('i', { class: 'bday-confetti', vars: { '--x': `${(i * 37) % 100}vw`, '--d': `${(i % 7) * 0.45}s`, '--c': ['#ff9ecf', '#b9a3ff', '#7fd8e8', '#ffd27f', '#9be3b0'][i % 5] } }));
  bigOverlay({ testid: 'bday-overlay', label: 'Joyeux anniversaire', className: 'bday-big', children: [
    h('div', { class: 'bday-confettis', 'aria-hidden': 'true' }, confetti),
    h('div', { class: 'bday-cake', 'aria-hidden': 'true' }, '🎂'),
    h('h1', { class: 'big-title' }, `Joyeux anniversaire ${join(names, 'et')} !`),
    h('p', { class: 'bday-en', lang: 'en' }, `Happy birthday ${join(names, 'and')}!`),
    list.length === 1 && list[0].age > 0 ? h('p', { class: 'bday-age' }, `${list[0].age} ans · ${list[0].age} years old`) : null,
  ] });
}
