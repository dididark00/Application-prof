// Aujourd'hui › Ma journée : la journée en frise (heures et matières), ce qui est passé, en cours, à venir,
// et la séance du moment ouverte au centre, avec la séance d'avant et celle d'après.
// Tout vient du cahier journal (planning.js) : rien n'est ressaisi ici.
import * as store from '../store.js';
import * as model from '../model.js';
import * as PL from '../planning.js';
import * as P from '../pedago.js';
import { h } from '../ui.js';
import { pageHeader, needClass } from '../components.js';

const nowHM = () => { const d = new Date(); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
const min = (hm) => model.minutes(hm);

/** Bascule commune aux trois vues de la journée. */
export function daySwitch(active, date = model.todayIso()) {
  const items = [['tout', 'Tout voir', '#/aujourdhui'], ['frise', 'Ma journée', `#/ma-journee${date !== model.todayIso() ? `?d=${date}` : ''}`], ['cahier', 'Cahier journal', `#/cahier?d=${date}`]];
  return h('nav', { class: 'day-switch', 'aria-label': 'Vues de la journée', 'data-testid': 'day-switch' },
    items.map(([k, l, href]) => h('a', { href, 'data-testid': `day-switch-${k}`, class: k === active ? 'on' : '', 'aria-current': k === active ? 'page' : null }, l)));
}

/** Entrées de la frise : créneaux horaires du jour, sans les journées entières ni les événements qui ne bloquent pas la classe. */
export function timeline(cls, date) {
  const plan = PL.dayPlan(cls, date);
  const list = plan.entries.filter(e => !e.allDay && e.start && e.end && (e.kind !== 'event' || e.blocks))
    .sort((a, b) => a.start.localeCompare(b.start));
  return { plan, list };
}

/** Position d'un créneau dans la frise, en % de la journée. */
export function place(list) {
  if (!list.length) return { from: 0, to: 0, items: [] };
  const from = Math.min(...list.map(e => min(e.start))), to = Math.max(...list.map(e => min(e.end)));
  const span = Math.max(1, to - from);
  return { from, to, items: list.map(e => ({ e, left: (min(e.start) - from) / span * 100, width: Math.max(0.5, (min(e.end) - min(e.start)) / span * 100) })) };
}

const state = (e, hm, isToday) => {
  if (e.status === 'annulée' || e.status === 'reportée') return 'off';
  if (!isToday) return 'later';
  if (e.end <= hm) return 'past';
  if (e.start <= hm) return 'now';
  return 'later';
};

let picked = null; // clé du créneau choisi dans la frise (sinon : celui en cours, ou le prochain)

export function render({ query, rerender }) {
  const cls = model.currentClass();
  const today = model.todayIso();
  const date = /^\d{4}-\d\d-\d\d$/.test(query.d || '') ? query.d : today;
  const isToday = date === today;
  const hm = isToday ? (/^\d\d:\d\d$/.test(query.t || '') ? query.t : nowHM()) : '00:00';
  const title = model.frDate(date, { weekday: 'long', day: 'numeric', month: 'long' }).replace(/^./, c => c.toUpperCase());
  const head = pageHeader('Ma journée', { favKey: 'aujourdhui/frise', subtitle: `${title}${isToday ? ` · ${hm.replace(':', ' h ')}` : ''}` });
  const missing = needClass();
  if (missing || !cls) return h('div', { class: 'page' }, head, daySwitch('frise', date), missing);

  const prev = (() => { for (let i = 1; i <= 60; i++) { const d = model.addDays(date, -i); if (PL.isSchoolDay(cls, d).ok && PL.isMyDay(cls, d)) return d; } return null; })();
  const next = PL.nextClassDay(cls, date);
  const nav = h('div', { class: 'row jr-nav' },
    prev ? h('a', { class: 'btn btn-small', href: `#/ma-journee?d=${prev}`, 'aria-label': 'Jour de classe précédent', 'data-testid': 'jr-prev' }, '‹') : null,
    !isToday ? h('a', { class: 'btn btn-small', href: '#/ma-journee', 'data-testid': 'jr-today' }, 'Aujourd’hui') : null,
    next ? h('a', { class: 'btn btn-small', href: `#/ma-journee?d=${next}`, 'aria-label': 'Jour de classe suivant', 'data-testid': 'jr-next' }, '›') : null);

  const { plan, list } = timeline(cls, date);
  if (!plan.school.ok || !PL.isMyDay(cls, date) || !list.length) {
    const why = !plan.school.ok ? plan.school.reason : !PL.isMyDay(cls, date) ? `Journée de classe de ${cls.binome?.name || 'la binôme'}.` : 'Aucun créneau ce jour-là : l’emploi du temps se crée dans Planifier.';
    return h('div', { class: 'page' }, head, h('div', { class: 'jr-top' }, daySwitch('frise', date), nav),
      h('section', { class: 'card', 'data-testid': 'jr-empty' }, h('p', {}, why),
        next ? h('a', { class: 'btn btn-primary', href: `#/ma-journee?d=${next}` }, `Voir ${model.frDate(next, { weekday: 'long', day: 'numeric', month: 'long' })}`) : null,
        !list.length && plan.school.ok && PL.isMyDay(cls, date) ? h('a', { class: 'btn', href: '#/edt' }, 'Emploi du temps') : null));
  }

  const pos = place(list);
  const st = (e) => state(e, hm, isToday);
  const current = list.find(e => st(e) === 'now') || null;
  const upcoming = list.find(e => st(e) === 'later') || null;
  const pk = (e) => `${date}|${e.start}|${e.end}`;
  let focus = list.find(e => pk(e) === picked) || current || upcoming || list[list.length - 1];
  const fi = list.indexOf(focus);
  const before = list.slice(0, fi).reverse().find(e => st(e) !== 'off') || null;
  const after = list.slice(fi + 1).find(e => st(e) !== 'off') || null;

  // Repères des heures pleines
  const hours = []; for (let m = Math.ceil(pos.from / 60) * 60; m <= pos.to; m += 60) hours.push(m);
  const span = Math.max(1, pos.to - pos.from);
  const nowPct = isToday && min(hm) >= pos.from && min(hm) <= pos.to ? (min(hm) - pos.from) / span * 100 : null;
  const frise = h('section', { class: 'jr-frise', 'aria-label': 'Frise de la journée', 'data-testid': 'jr-frise' },
    h('div', { class: 'jr-hours', 'aria-hidden': 'true' }, hours.map(m => h('span', { style: { left: `${(m - pos.from) / span * 100}%` } }, `${Math.floor(m / 60)} h`))),
    h('div', { class: 'jr-track' },
      pos.items.map(({ e, left, width }) => {
        const s = st(e); const done = e.status === 'faite' || e.status === 'partielle';
        return h('button', { type: 'button', class: `jr-block is-${s}${e === focus ? ' sel' : ''}${done ? ' done' : ''}`, 'data-testid': 'jr-block', 'data-state': s,
          style: { left: `${left}%`, width: `calc(${width}% - 4px)` }, vars: { '--c': model.subjectColor(e.subject) },
          title: `${e.start}–${e.end} · ${e.title}${e.status !== 'prévue' ? ` (${e.status})` : ''}`,
          'aria-pressed': e === focus ? 'true' : 'false',
          onclick: () => { picked = pk(e); rerender(); } },
          h('span', { class: 'jr-time' }, s === 'now' ? `${e.start} · en cours` : e.start), h('b', {}, e.title), done ? h('span', { class: 'jr-done', 'aria-label': e.status }, '✓') : null);
      }),
      nowPct != null ? h('span', { class: 'jr-nowline', style: { left: `${nowPct}%` }, 'data-testid': 'jr-now', 'aria-hidden': 'true' }) : null));

  const side = (e, label, testid) => e ? h('a', { class: 'card jr-side', href: e.session ? `#/seance/${e.session.id}` : `#/cahier?d=${date}`, 'data-testid': testid, vars: { '--c': model.subjectColor(e.subject) } },
    h('span', { class: 'k' }, `${label} · ${e.start}`), h('h3', {}, e.title),
    e.session?.objective ? h('p', { class: 'small muted' }, e.session.objective) : e.subject ? h('p', { class: 'small muted' }, e.subject) : null,
    label === 'Avant' && e.status === 'prévue' && e.session ? h('span', { class: 'small jr-todo' }, 'Bilan à écrire') : null,
    e.status !== 'prévue' ? h('span', { class: 'small' }, e.status) : null)
    : h('div', { class: 'card jr-side jr-side-empty', 'data-testid': testid }, h('span', { class: 'k' }, label), h('p', { class: 'small muted' }, label === 'Avant' ? 'Début de la journée' : 'Fin de la journée'));

  const fs = st(focus);
  const ses = focus.session ? store.get(focus.session.id) || focus.session : null;
  const left = fs === 'now' ? min(focus.end) - min(hm) : null;
  const phases = (ses?.phases || []).filter(ph => ph.title || ph.duration || ph.kind);
  const done = focus.status === 'faite' || focus.status === 'partielle';
  const main = h('article', { class: `card jr-focus is-${fs}`, 'data-testid': 'jr-focus', vars: { '--c': model.subjectColor(focus.subject) } },
    h('div', { class: 'jr-focus-head' },
      h('div', {}, h('span', { class: 'k' }, `${fs === 'now' ? 'Maintenant' : fs === 'past' ? 'Passé' : fs === 'off' ? focus.status : isToday ? 'À venir' : 'Prévu'} · ${focus.start}–${focus.end}${focus.subject ? ` · ${focus.subject}` : ''}`),
        h('h2', {}, focus.title), ses?.objective ? h('p', { class: 'muted' }, ses.objective) : null),
      left != null ? h('div', { class: 'jr-left', 'data-testid': 'jr-left' }, h('strong', {}, `${left} min`), h('span', { class: 'small muted' }, 'restantes')) : null),
    phases.length ? h('ol', { class: 'jr-phases' }, phases.map(ph => h('li', {}, h('strong', {}, ph.title || P.PHASE_KINDS[ph.kind]?.label || 'Phase'), ph.duration ? h('span', { class: 'muted small' }, ` · ${ph.duration} min`) : null)))
      : h('p', { class: 'muted small' }, ses ? 'Déroulement à compléter dans la fiche de séance.' : 'Pas de fiche de séance liée à ce créneau.'),
    ...[['avant', 'À préparer'], ['projeter', 'À projeter'], ['distribuer', 'À distribuer']].filter(([k]) => ses?.[k]).map(([k, l]) => h('p', { class: 'small jr-mat' }, h('strong', {}, `${l} : `), ses[k])),
    h('div', { class: 'row wrap jr-actions' },
      ses ? h('a', { class: 'btn btn-primary', href: `#/seance/${ses.id}`, 'data-testid': 'jr-fiche' }, 'Fiche de séance') : h('a', { class: 'btn', href: `#/cahier?d=${date}` }, 'Ouvrir au cahier journal'),
      isToday && fs === 'now' ? h('a', { class: 'btn', href: '#/enclasse', 'data-testid': 'jr-enclasse' }, 'Mode en classe') : null,
      isToday ? h('a', { class: 'btn', href: '#/projection' }, 'Projeter') : null,
      focus.kind !== 'event' && fs !== 'off' ? h('button', { type: 'button', class: `btn${done ? ' btn-ok' : ''}`, 'data-testid': 'jr-done',
        onclick: async () => { await PL.setStatus(focus, cls, done ? 'prévue' : 'faite'); rerender(); } }, done ? '✓ Faite' : 'Marquer faite') : null));

  const root = h('div', { class: 'page jr-page' }, head, h('div', { class: 'jr-top' }, daySwitch('frise', date), nav), frise,
    h('div', { class: 'jr-grid' }, side(before, 'Avant', 'jr-before'), main, side(after, 'Après', 'jr-after')));
  // La frise avance toute seule : nouvelle vue chaque minute tant que la page est affichée.
  if (isToday && !query.t) setTimeout(() => { if (root.isConnected) rerender(); }, 60000);
  return root;
}
