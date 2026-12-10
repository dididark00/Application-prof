// Cartes « Aujourd'hui » : révisions espacées et anniversaires, avec leur écran pour la classe.
import * as store from '../store.js';
import * as model from '../model.js';
import { h, toast, bigOverlay } from '../ui.js';
import * as Q from '../quotidien.js';
import * as CM from '../calculmental.js';
import * as W from './semaine.js';
import * as B from './ceintures.js';
import { stagnants } from './fluence.js';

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

// ───────── Calcul mental du jour
let cmExtra = 0;
export function calculCard(cls, date) {
  if (!CM.calculOn()) return null;
  const k = CM.kindsFor(cls, date);
  return h('section', { class: 'card', 'data-testid': 'today-calcul' },
    h('div', { class: 'card-head' }, h('h2', {}, '🧮 Calcul mental du jour'),
      h('button', { class: 'btn btn-small btn-primary', type: 'button', 'data-testid': 'cm-project', onclick: () => showCalcul(cls, date) }, 'Projeter')),
    h('p', { class: 'small muted' }, `${k.kinds.map(x => CM.KINDS[x].label.toLowerCase()).join(', ')}${k.tables.length ? ` (tables de ${k.tables.join(', ')})` : ''} — ${k.fromNotions ? 'd’après les notions de maths de la période' : 'série variée (aucune notion de maths trouvée pour la période)'}.`));
}
export function showCalcul(cls, date) {
  let list = CM.seriesFor(cls, date, { extra: cmExtra }); let i = 0; let corr = false;
  const ov = bigOverlay({ testid: 'cm-overlay', label: 'Calcul mental', className: 'cm-big',
    onKey: (e) => { if (e.key === 'ArrowRight') go(i + 1); else if (e.key === 'ArrowLeft') go(i - 1); } });
  const go = (n) => { i = Math.max(0, Math.min(list.length - 1, n)); corr = false; draw(); };
  function draw() {
    ov.set(corr ? [
      h('h1', { class: 'big-title' }, 'Correction'),
      h('ol', { class: 'cm-corr', 'data-testid': 'cm-corr' }, list.map(x => h('li', {}, `${x.q} → `, h('b', {}, String(x.a).replace(/\B(?=(\d{3})+(?!\d))/g, ' '))))),
      h('div', { class: 'live-nav' }, h('button', { class: 'btn', type: 'button', onclick: () => { corr = false; draw(); } }, 'Revenir aux calculs'),
        h('button', { class: 'btn', type: 'button', 'data-testid': 'cm-new', onclick: () => { cmExtra++; list = CM.seriesFor(cls, date, { extra: cmExtra }); i = 0; corr = false; draw(); } }, 'Nouvelle série')),
    ] : [
      h('div', { class: 'live-dots' }, list.map((_, k) => h('button', { type: 'button', class: `live-dot${k === i ? ' on' : k < i ? ' done' : ''}`, 'aria-label': `Calcul ${k + 1}`, onclick: () => go(k) }))),
      h('p', { class: 'cm-num', 'data-testid': 'cm-num' }, `${i + 1} / ${list.length}`),
      h('p', { class: 'cm-q', 'data-testid': 'cm-q' }, list[i].q),
      h('div', { class: 'live-nav' },
        h('button', { class: 'btn', type: 'button', disabled: i === 0, onclick: () => go(i - 1) }, '← Précédent'),
        i < list.length - 1 ? h('button', { class: 'btn btn-primary', type: 'button', 'data-testid': 'cm-next', onclick: () => go(i + 1) }, 'Suivant →')
          : h('button', { class: 'btn btn-primary', type: 'button', 'data-testid': 'cm-correct', onclick: () => { corr = true; draw(); } }, 'Correction')),
    ]);
  }
  draw();
}

// ───────── Personne d'oublié : 3 élèves à observer ou interroger aujourd'hui (ceux qu'on n'a pas notés depuis le plus longtemps)
export function lastSeen(studentId) {
  const dates = [...store.all('observation'), ...store.all('fluence'), ...store.all('belt')].filter(x => x.studentId === studentId && !x.deletedAt).map(x => x.date || '');
  return dates.sort().at(-1) || '';
}
export async function forgottenToday(cls, date, n = 3) {
  const { absentsOn } = await import('../groups.js');
  const abs = absentsOn(cls, date);
  const hash = (s) => { let x = Number(date.replace(/-/g, '')); for (const c of s) x = (x * 31 + c.charCodeAt(0)) >>> 0; return x; };
  return model.studentsOfClass(cls.id, { date }).map(x => x.student).filter(s => !abs.has(s.id))
    .map(s => ({ s, last: lastSeen(s.id) })).sort((a, b) => a.last.localeCompare(b.last) || hash(a.s.id) - hash(b.s.id)).slice(0, n);
}
export function forgottenCard(cls, date, rerender) {
  if (store.getSettings().forgotten?.off) return null;
  const box = h('section', { class: 'card', 'data-testid': 'today-forgotten' }, h('h2', {}, '👀 À observer aujourd’hui'));
  forgottenToday(cls, date).then(list => {
    if (!list.length) { box.remove(); return; }
    box.append(h('p', { class: 'small muted' }, 'Les élèves notés le moins récemment (observations, fluence, ceintures). Un regard, une question, et c’est noté.'),
      h('ul', { class: 'plain rev-list' }, list.map(({ s, last }) => h('li', { class: 'rev-item', 'data-testid': 'forgotten-item' },
        h('a', { class: 'rev-txt', href: `#/eleve/${s.id}?t=suivi` }, h('strong', {}, s.firstName), h('span', { class: 'small muted' }, last ? ` · dernière note le ${model.frShort(last)}` : ' · jamais noté·e')),
        h('button', { class: 'btn btn-small', type: 'button', 'data-testid': 'forgotten-seen', onclick: async () => {
          await store.create('observation', { studentId: s.id, date, kind: 'remarque', domain: '', text: 'Observé·e / interrogé·e en classe', action: '', followUp: '', done: false }, `Observation : ${s.firstName}`);
          toast(`${s.firstName} : noté`, { action: 'Annuler', onAction: () => store.undo() }); rerender?.();
        } }, '✓ Vu')))));
  });
  return box;
}

// ───────── Fin de semaine : la semaine suivante à préparer
export function weekPrepCard(cls, today) {
  const wd = model.weekday(today); if (wd < 4) return null;
  const mon = model.mondayOf(model.addDays(today, 7));
  const r = W.weekPlan(cls, mon); if (!r.days.length) return null;
  const copies = r.copies.filter(c => c.status === 'à faire').length, belts = B.readyList(cls).length;
  return h('section', { class: 'card', 'data-testid': 'today-week-prep' },
    h('div', { class: 'card-head' }, h('h2', {}, '🗓 La semaine prochaine'), h('a', { class: 'btn btn-small btn-primary', href: `#/preparer-semaine?w=${mon}`, 'data-testid': 'week-prep-go' }, 'Préparer')),
    h('ul', { class: 'plain small' },
      h('li', {}, r.items.length ? `${r.items.length} créneau(x) sans fiche` : '✓ Tous les créneaux ont une fiche'),
      copies ? h('li', {}, `${copies} photocopie(s) à faire`) : null,
      r.emptyFiches.length ? h('li', {}, `${r.emptyFiches.length} fiche(s) encore vide(s)`) : null,
      belts ? h('li', {}, `${belts} passage(s) de ceinture prévu(s)`) : null,
      h('li', {}, h('a', { href: '#/mot-familles', 'data-testid': 'week-letter-link' }, 'Écrire « Cette semaine en classe » aux familles'))));
}

export function fluenceCard(cls, date) {
  const l = stagnants(cls, date); if (!l.length) return null;
  return h('section', { class: 'card', 'data-testid': 'today-fluence' }, h('div', { class: 'card-head' }, h('h2', {}, '📖 Fluence'), h('a', { class: 'btn btn-small', href: '#/fluence' }, 'Voir')),
    h('p', { class: 'small' }, `Ne progressent plus depuis 3 mesures : ${l.map(s => s.firstName).join(', ')}.`));
}
