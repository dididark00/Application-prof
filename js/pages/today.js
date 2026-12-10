import { declosOn } from './repartition.js';
import * as store from '../store.js';
import * as model from '../model.js';
import { h, icon, badge } from '../ui.js';
import { pageHeader, subTabs, needClass } from '../components.js';
import { allPages } from '../router.js';
import * as PL from '../planning.js';
import { taskDialog } from './agenda.js';
import * as V from '../vie.js';
import * as T from '../timer.js';
import * as A from '../avancement.js';
import { dutiesOn, slotLabel } from './recreation.js';
import { nowAndNext } from './enclasse.js';
import { espace } from './espace.js';
import { radar } from './radar.js';
import { daySwitch, timeline, place } from './journee.js';
import { revisionsCard, birthdaysCard, calculCard, forgottenCard, weekPrepCard, fluenceCard } from './rappels.js';
import { wordCard } from './mots.js';
import { collectCard } from './ramassage.js';

export function render({ rerender } = {}) {
  const s = store.getSettings();
  const today = model.todayIso();
  const y = model.currentYear();
  const cls = model.currentClass();
  const where = model.situate(y, today);
  let situation = 'Aucune année scolaire configurée';
  if (where.kind === 'period') {
    const week = Math.floor((new Date(today) - new Date(where.period.start)) / (7 * 86400000)) + 1;
    situation = `${where.period.name} · semaine ${week}`;
  } else if (where.kind === 'holidays') situation = `Vacances — reprise le ${model.frDate(where.before.start)} (${where.before.name})`;
  else if (where.kind === 'before') situation = `Avant la rentrée du ${model.frDate(where.next.start)}`;
  else if (where.kind === 'after') situation = 'Année scolaire terminée';
  const noSchool = (y?.noSchoolDays || []).find(d => d.date === today);

  const cards = [];
  let planCard = null;
  const top = []; // « Maintenant » (ou « Pour demain ») et « En classe » : en haut, c'est ce qu'on cherche en premier.
  const missing = needClass();
  if (missing) cards.push(missing);

  if (cls) {
    const actives = model.studentsOfClass(cls.id, { date: today });
    const soon = new Date(); soon.setDate(soon.getDate() + 30);
    const soonIso = model.todayIso(soon);
    const moves = model.enrollmentsOfClass(cls.id).flatMap(e => {
      const st = store.get(e.studentId); if (!st || st.deletedAt) return [];
      const r = [];
      if (e.start > today && e.start <= soonIso) r.push({ date: e.start, text: `Arrivée de ${st.firstName} ${st.lastName}`, id: st.id });
      if (e.end && e.end >= today && e.end <= soonIso) r.push({ date: e.end, text: `Dernier jour de ${st.firstName} ${st.lastName}`, id: st.id });
      return r;
    }).sort((a, b) => a.date.localeCompare(b.date));
    cards.push(h('section', { class: 'card' },
      h('div', { class: 'card-head' }, h('h2', {}, cls.name, cls.demo ? badge('Démo', 'demo') : null), h('a', { class: 'btn btn-small', href: '#/eleves' }, 'Élèves')),
      h('p', { class: 'big-number' }, String(actives.length), h('span', {}, ' élève(s) inscrit(s) aujourd’hui')),
      h('p', { class: 'muted' }, [(cls.levels || []).join(', '), model.cycleLabel(cls.levels), cls.service?.type, model.hasBinome(cls) && cls.binome?.name ? `binôme : ${cls.binome.name}` : null].filter(Boolean).join(' · ')),
      moves.length ? h('div', {}, h('h3', {}, 'Dans les 30 prochains jours'), h('ul', {}, moves.map(m => h('li', {}, `${model.frDate(m.date, { day: 'numeric', month: 'long' })} : `, h('a', { href: `#/eleve/${m.id}` }, m.text))))) : null));
  }

  const nextDay = PL.nextClassDay;
  if (cls) {
    const plan = PL.dayPlan(cls, today);
    // Jour de classe : la colonne « Pendant » montre déjà le plan ; la carte ne sert que les autres jours (ou en cas de conflit).
    if (!plan.school.ok || !plan.myDay || plan.warnings.length) planCard = (h('section', { class: 'card espace-card', 'data-testid': 'today-plan' },
      h('div', { class: 'card-head' }, h('h2', { class: 'pill-title' }, 'Le plan du jour'), h('a', { class: 'btn btn-small', href: `#/cahier?d=${today}` }, 'Cahier journal')),
      !plan.school.ok ? h('p', { class: 'muted' }, plan.school.reason) : !plan.myDay ? h('p', { class: 'muted' }, `Jour de classe de ${cls.binome?.name || 'la binôme'}.`) : null,
      // Pas de classe (ou jour de la binôme) : aller directement au prochain jour où je suis en classe.
      (!plan.school.ok || !plan.myDay) && nextDay(cls, today) ? h('p', {}, h('a', { class: 'btn btn-small btn-primary', href: `#/cahier?d=${nextDay(cls, today)}`, 'data-testid': 'today-next-day-plan' },
        `Préparer ${model.frDate(nextDay(cls, today), { weekday: 'long', day: 'numeric', month: 'long' })}`)) : null,
      plan.warnings.length ? h('p', { class: 'warn' }, `${plan.warnings.length} conflit(s) à régler dans le cahier journal.`) : null,
      plan.entries.length ? h('ul', { class: 'today-list' }, plan.entries.map(e => h('li', { class: `status-${e.status}` },
        h('span', { class: 'entry-time' }, e.allDay ? 'Journée' : e.start), h('span', { class: 'dot', style: { background: model.subjectColor(e.subject) } }),
        e.session ? h('a', { href: `#/seance/${e.session.id}` }, e.title) : h('span', {}, e.title), e.status !== 'prévue' ? h('span', { class: 'muted small' }, ` · ${e.status}`) : null)))
        : (plan.school.ok ? h('p', { class: 'muted' }, 'Aucun créneau : créez l\u2019emploi du temps dans Planifier.') : null)));
    const tomorrow = model.addDays(today, 1);
    const hw = store.all('homework').filter(x => x.classId === cls.id && (x.dueDate === today || x.dueDate === tomorrow));
    if (hw.length) cards.push(h('section', { class: 'card' }, h('div', { class: 'card-head' }, h('h2', {}, 'Devoirs'), h('a', { class: 'btn btn-small', href: '#/devoirs' }, 'Tous')),
      h('ul', { class: 'plain' }, hw.map(x => h('li', {}, h('strong', {}, x.dueDate === today ? 'Aujourd\u2019hui : ' : 'Demain : '), x.title)))));
  }
  // Premiers pas : ce qui rend l'application utile, coché d'après les données réelles (masquable).
  const real = (t, f = () => true) => store.all(t).some(x => !x.demo && f(x));
  const steps = [
    ['Année scolaire et périodes', !!y && model.periodsOf(y).length > 0, '#/reglages'],
    ['Une classe (niveaux, jours de classe, binôme ou non)', !!cls && !cls.demo, '#/reglages'],
    ['Les élèves', !!cls && !cls.demo && model.studentsOfClass(cls.id, { date: today, includeFuture: true }).length > 0, '#/eleves'],
    ['L’emploi du temps (à la main ou importé en CSV)', !!cls && real('timetable', t => t.classId === cls.id), '#/edt'],
    ['Programmations ou progressions (à la main ou importées)', !!cls && (real('programmation', x => x.classId === cls.id) || real('progression', x => x.classId === cls.id)), '#/importer'],
    ['Préparer une semaine du cahier journal', !!cls && !cls.demo && Object.keys(cls.weekMode || {}).length > 0, `#/cahier?d=${today}&v=semaine`],
    ['Exporter une première sauvegarde', !!s.lastBackupAt, '#/reglages/sauvegarde'],
  ];
  const doneN = steps.filter(x => x[1]).length;
  if (!s.hideFirstSteps && doneN < steps.length) cards.push(h('section', { class: 'card', 'data-testid': 'first-steps' },
    h('div', { class: 'card-head' }, h('h2', {}, `Premiers pas (${doneN}/${steps.length})`),
      h('div', { class: 'row' }, h('button', { class: 'btn btn-small btn-primary', type: 'button', 'data-testid': 'first-steps-tour', onclick: () => import('../tuto.js').then(T => T.startTour()) }, 'Visite guidée'),
        h('button', { class: 'btn btn-small', type: 'button', 'data-testid': 'first-steps-hide', onclick: () => store.setSettings({ hideFirstSteps: true }) }, 'Masquer'))),
    h('ol', { class: 'steps' }, steps.map(([t, ok, href]) => h('li', { class: ok ? 'done' : '' }, h('span', { class: 'chk', 'aria-hidden': 'true' }, ok ? '✓' : '○'), ok ? h('span', {}, t) : h('a', { href }, t), ok ? h('span', { class: 'sr-only' }, ' (fait)') : null))),
    cls?.demo ? h('p', { class: 'muted small' }, 'Vous êtes sur la classe de démonstration : les étapes se cochent avec votre vraie classe. Réglages › Données de démonstration pour l’enlever.') : null));
  if (cls) {
    const per = A.currentPeriod(cls, today);
    const sg = A.suggestions(cls, per, today).filter(x => x.kind !== 'muted').slice(0, 3);
    if (sg.length) cards.push(h('section', { class: 'card', 'data-testid': 'today-next' },
      h('div', { class: 'card-head' }, h('h2', {}, 'Pour la suite'), h('a', { class: 'btn btn-small', href: '#/avancement' }, 'Où j’en suis')),
      h('ul', { class: 'av-sugg' }, sg.map(x => h('li', { class: `av-${x.kind}` }, h('span', { class: 'small' }, x.text), h('a', { class: 'btn btn-small', href: x.href }, x.action))))));
  }

  const days = s.lastBackupAt ? Math.floor((Date.now() - new Date(s.lastBackupAt)) / 86400000) : null;
  const hasData = store.count() > 0;
  if (hasData && (days === null || days >= 7)) {
    cards.push(h('section', { class: 'card notice' },
      h('h2', {}, 'Pensez à exporter une sauvegarde'),
      h('p', {}, days === null ? 'Aucune sauvegarde n’a encore été exportée. Vos données ne sont enregistrées que sur cet appareil.' : `Dernière sauvegarde exportée il y a ${days} jours.`),
      h('a', { class: 'btn btn-primary', href: '#/reglages/sauvegarde' }, icon('download', 16), 'Aller à la sauvegarde')));
  }

  const pending = store.all('inbox').filter(i => i.status !== 'classé').length;
  if (pending) cards.push(h('section', { class: 'card' }, h('div', { class: 'card-head' }, h('h2', {}, 'Boîte de réception'), h('a', { class: 'btn btn-small', href: '#/reception' }, 'Classer')),
    h('p', {}, `${pending} élément(s) à classer.`)));

  const pages = allPages();
  const favs = (s.favorites || []).map(k => pages.find(p => p.key === k)).filter(Boolean);
  if (favs.length) cards.push(h('section', { class: 'card' }, h('h2', {}, 'Favoris'), h('div', { class: 'fav-grid' }, favs.map(f => h('a', { class: 'fav-tile', href: f.href }, icon('star', 16), f.title)))));

  if (cls) {
    const halves = V.HALVES.map(([k, l]) => { const a = V.attendanceOf(cls.id, today, k); return { k, l, a, absents: a ? Object.values(a.marks || {}).filter(m => m.status && m.status !== 'présent').length : 0 }; });
    const svc = V.services().map(sv => ({ sv, n: V.serviceDay(cls, today, sv).filter(r => r.expected).length })).filter(x => x.n);
    top.unshift(h('section', { class: 'card', 'data-testid': 'today-class' }, h('h2', {}, 'En classe'),
      h('div', { class: 'row' }, halves.map(x => h('a', { class: `btn ${x.a?.validated ? '' : 'btn-primary'}`, href: `#/appel?d=${today}&h=${encodeURIComponent(x.k)}` }, `Appel ${x.l.toLowerCase()}`, x.a?.validated ? badge(`validé · ${x.absents} absent(s) ou retard(s)`, 'ok') : x.a ? badge('en cours', 'warn') : null))),
      svc.length ? h('p', { class: 'small' }, svc.map(x => `${x.sv} : ${x.n}`).join(' · ')) : null,
      (() => { const dl = declosOn(cls, today); return dl.length ? h('p', { class: 'small', 'data-testid': 'today-declo' }, h('strong', {}, 'Décloisonnement : '), dl.map(x => `${x.start}–${x.end} ${x.subject}${x.otherClass ? ' avec ' + x.otherClass : ''}`).join(' · ')) : null; })(),
      (() => { const dd = dutiesOn(s.recreMe, today); return dd.length ? h('p', { class: 'small', 'data-testid': 'today-duties' }, h('strong', {}, 'Je surveille : '), dd.map(x => `${slotLabel(x.slot)}${x.zone ? ' — ' + x.zone : ''}`).join(' · ')) : null; })(),
      h('div', { class: 'row' }, h('a', { class: 'btn btn-small', href: V.planOf(cls.id) ? '#/services' : '#/services?t=semaine', 'data-testid': 'today-services' }, 'Cantine, étude, garderie'), h('button', { class: 'btn btn-small', type: 'button', onclick: () => T.open() }, icon('clock', 14), 'Timer'), h('a', { class: 'btn btn-small', href: '#/projection' }, 'Projection'), h('a', { class: 'btn btn-small', href: '#/enclasse', 'data-testid': 'today-enclasse' }, 'Mode en classe'))));
  }

  // Selon l'heure : « Maintenant » pendant la classe, « Pour demain » une fois la classe finie.
  if (cls) {
    const d = new Date(); const hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    const { plan, current, next } = nowAndNext(cls, today, hm);
    const timed = plan.entries.filter(e => !e.allDay && e.kind !== 'event');
    const first = timed[0]?.start, last = timed.at(-1)?.end;
    if (plan.school.ok && plan.myDay && first && hm >= model.hhmm(model.minutes(first) - 45) && hm < last && (current || next)) {
      // Grande tuile en dégradé : la séance en cours, le temps qui reste, la suite.
      const e = current || next; const mins = (x) => model.minutes(x);
      const pct = current ? Math.round((mins(hm) - mins(current.start)) / Math.max(1, mins(current.end) - mins(current.start)) * 100) : 0;
      top.unshift(h('section', { class: 'card now-card hero-now', 'data-testid': 'today-now' },
        h('span', { class: 'k' }, current ? `En ce moment · jusqu’à ${current.end}` : `Bientôt · à ${next.start}`),
        h('h2', { class: 'hero-title' }, e.session ? h('a', { href: `#/seance/${e.session.id}` }, e.title) : e.title),
        current ? h('div', { class: 'hero-bar', role: 'progressbar', 'aria-valuenow': String(pct), 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-label': 'Avancement de la séance' }, h('span', { style: { width: `${pct}%` } })) : null,
        h('p', { class: 'small' }, current ? `${mins(current.end) - mins(hm)} min restantes` : '', current && next ? ' · ' : '', next ? `ensuite : ${next.start} ${next.title}` : current ? 'dernière activité de la journée' : ''),
        h('div', { class: 'row wrap' }, h('a', { class: 'btn btn-primary', href: '#/enclasse' }, 'Mode en classe'),
          e.session ? h('a', { class: 'btn', href: `#/seance/${e.session.id}` }, 'Fiche') : null,
          h('a', { class: 'btn', href: '#/ma-journee', 'data-testid': 'hero-frise' }, 'Ma journée'))));
    } else if (last && hm >= last) {
      const undone = timed.filter(e => e.status === 'prévue' && (e.session || e.kind === 'occ')).length;
      let tm = model.addDays(today, 1); for (let k = 0; k < 10 && !(PL.isSchoolDay(cls, tm).ok && PL.isMyDay(cls, tm)); k++) tm = model.addDays(tm, 1);
      const tp = PL.dayPlan(cls, tm);
      const empty = tp.entries.filter(e => e.kind === 'slot' && !e.sessionId).length;
      const mats = PL.materials(cls, [tm]).filter(r => r.kind !== 'copie' || r.status === 'à faire');
      top.unshift(h('section', { class: 'card', 'data-testid': 'today-tomorrow' }, h('div', { class: 'card-head' }, h('h2', {}, `Pour ${tm === model.addDays(today, 1) ? 'demain' : model.frDate(tm, { weekday: 'long', day: 'numeric' })}`), h('a', { class: 'btn btn-small', href: `#/cahier?d=${tm}` }, 'Cahier journal')),
        h('ul', { class: 'plain small' },
          undone ? h('li', {}, `${undone} séance(s) d’aujourd’hui sans bilan (faite, partielle, reportée) : `, h('a', { href: '#/fin-journee', 'data-testid': 'today-fin-journee' }, 'fin de journée en 2 minutes')) : h('li', {}, '✓ Journée d’aujourd’hui complétée.'),
          h('li', {}, `${tp.entries.length} activité(s) prévue(s)${empty ? `, dont ${empty} créneau(x) sans fiche` : ''}.`, empty ? [' ', h('a', { href: '#/preparer-semaine', 'data-testid': 'today-prep-week' }, 'Préparer la semaine')] : null),
          mats.length ? h('li', {}, `À préparer : ${mats.slice(0, 5).map(r => r.label).join(', ')}${mats.length > 5 ? '…' : ''}`) : null)));
    }
    // Tuile « Ma journée » : la frise en miniature, qui ouvre la vue détaillée.
    const tl = timeline(cls, today);
    if (tl.plan.school.ok && PL.isMyDay(cls, today) && tl.list.length) {
      const pos = place(tl.list);
      top.push(h('a', { class: 'card day-strip-card', href: '#/ma-journee', 'data-testid': 'today-strip' },
        h('div', { class: 'card-head' }, h('h2', {}, 'Ma journée'), h('span', { class: 'small muted' }, 'ouvrir la frise ›')),
        h('div', { class: 'day-strip' }, pos.items.map(({ e, left, width }) => h('span', {
          class: `ds-b${e.end <= hm ? ' past' : e.start <= hm ? ' now' : ''}${['annulée', 'reportée'].includes(e.status) ? ' off' : ''}`,
          style: { left: `${left}%`, width: `calc(${width}% - 3px)` }, vars: { '--c': model.subjectColor(e.subject) }, title: `${e.start} ${e.title}` }, h('b', {}, e.start), h('span', {}, e.title)))) ));
    }
    const bd = birthdaysCard(cls, today); if (bd) top.push(bd);
    const rv = revisionsCard(cls, today, rerender); if (rv) cards.unshift(rv);
    const cm = calculCard(cls, today); if (cm) cards.unshift(cm);
    const fg = PL.isSchoolDay(cls, today).ok ? forgottenCard(cls, today, rerender) : null; if (fg) cards.push(fg);
    const wp = weekPrepCard(cls, today); if (wp) top.push(wp);
    const fl = fluenceCard(cls, today); if (fl) cards.push(fl);
    const wd = wordCard(cls, today); if (wd) cards.unshift(wd);
    const co = collectCard(cls, today); if (co) cards.unshift(co);
    const rr = radar(cls).filter(r => r.flag);
    if (rr.length) cards.push(h('section', { class: 'card', 'data-testid': 'today-radar' }, h('div', { class: 'card-head' }, h('h2', {}, 'Radar'), h('a', { class: 'btn btn-small', href: '#/radar' }, 'Voir')),
      h('p', { class: 'small' }, `${rr.length} élève(s) cumulent plusieurs signaux ces 3 dernières semaines : ${rr.slice(0, 4).map(r => r.s.firstName).join(', ')}${rr.length > 4 ? '…' : ''}.`)));
  }

  return h('div', { class: 'page' },
    pageHeader(model.frDate(today, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).replace(/^./, c => c.toUpperCase()),
      { favKey: 'aujourdhui/journee', subtitle: `${s.userName ? `Bonjour ${s.userName} · ` : ''}${y ? `${y.label} · ` : ''}${situation}${noSchool ? ` · ${noSchool.label}` : ''}` }),
    subTabs(),
    daySwitch('tout'),
    espace({ cls, planCard, rerender, top: top.length ? h('div', { class: 'dash dash-top', 'data-testid': 'today-top' }, top) : null }),
    h('div', { class: 'dash' }, cards));
}
