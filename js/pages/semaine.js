// Préparer la semaine en 10 minutes : les créneaux sans fiche, une proposition pour chacun
// (la séance suivante de la séquence en cours, sinon la notion prévue dans la programmation),
// les fiches encore vides, les photocopies et le matériel. Un bouton prépare tout d'un coup (Annuler défait tout).
import * as store from '../store.js';
import * as model from '../model.js';
import * as P from '../pedago.js';
import * as PL from '../planning.js';
import { h, toast } from '../ui.js';
import { pageHeader, subTabs, needClass } from '../components.js';
import { sessionData } from './seance.js';
import { readyList } from './ceintures.js';

const NOT_TEACHING = /r[ée]cr|pause|cantine|d[ée]jeuner|accueil|sieste|service/i;
const norm = (x) => (x || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
export const sameSubject = (a, b) => { const x = norm(a), y = norm(b); return !!x && !!y && (x === y || x.startsWith(y.slice(0, 5)) || y.startsWith(x.slice(0, 5))); };

export function defaultMonday(today = model.todayIso()) { return model.mondayOf(model.weekday(today) >= 5 ? model.addDays(today, 7) : today); }
export function weekDays(cls, monday) { return Array.from({ length: 7 }, (_, i) => model.addDays(monday, i)).filter(d => PL.isSchoolDay(cls, d).ok && PL.isMyDay(cls, d)); }

/** Créneaux d'enseignement de la semaine sans fiche de séance. */
export function emptySlots(cls, days) {
  return days.flatMap(d => PL.dayPlan(cls, d).entries.filter(e => !NOT_TEACHING.test(`${e.subject || ''} ${e.title || ''}`) && e.subject &&
    (e.kind === 'slot' || (e.kind === 'occ' && !e.sessionId && e.status === 'prévue' && !e.occ?.title))));
}

/** Fiches pas encore programmées, dans l'ordre : séquences déjà commencées d'abord, puis l'ordre des séquences. */
function waitingSessions(cls) {
  const scheduled = (id) => P.occurrencesOfSession(id).some(o => !o.deletedAt && ['prévue', 'faite', 'partielle'].includes(o.status));
  const started = (seqId) => seqId && P.sessionsOfSequence(seqId).some(x => P.occurrencesOfSession(x.id).some(o => ['faite', 'partielle'].includes(o.status)));
  return P.ofClass('session', cls.id).filter(s => !s.deletedAt && s.sequenceId && store.get(s.sequenceId) && !store.get(s.sequenceId).deletedAt && !scheduled(s.id))
    .map(s => ({ s, seq: store.get(s.sequenceId), started: started(s.sequenceId) }))
    .sort((a, b) => (b.started - a.started) || (a.seq.number ?? 99) - (b.seq.number ?? 99) || (a.seq.title || '').localeCompare(b.seq.title || '') || (a.s.order ?? 0) - (b.s.order ?? 0));
}
/** Notions de la période (ou de toute l'année) pas encore terminées ni déjà préparées. */
function waitingNotions(cls, date) {
  const per = model.periodOfDate(store.get(cls.yearId), date);
  const prepared = new Set(P.ofClass('session', cls.id).filter(s => !s.deletedAt).flatMap(s => s.notionIds || []));
  return P.ofClass('programmation', cls.id).filter(p => !p.deletedAt).flatMap(p => P.notionsOf(p.id)
    .filter(n => !n.deletedAt && (n.allYear || !n.periodId || n.periodId === per?.id) && !prepared.has(n.id) && ['prévue', 'commencée'].includes(P.notionStatus(n)))
    .map(n => ({ n, p })));
}

/** Une proposition par créneau vide. */
export function weekPlan(cls, monday) {
  const days = weekDays(cls, monday).filter(d => d >= model.todayIso()); // on ne prépare pas le passé
  const slots = emptySlots(cls, days);
  const sessions = waitingSessions(cls), notions = waitingNotions(cls, days[0] || monday);
  const used = new Set();
  const items = slots.map(e => {
    const ex = sessions.find(x => !used.has(x.s.id) && sameSubject(x.s.subject || x.seq.subject, e.subject));
    if (ex) { used.add(ex.s.id); return { e, kind: 'existing', session: ex.s, label: `${P.sequenceTitle(ex.seq)} — ${P.sessionTitle(ex.s)}` }; }
    const no = notions.find(x => !used.has(x.n.id) && sameSubject(x.p.subject, e.subject));
    if (no) { used.add(no.n.id); return { e, kind: 'notion', notion: no.n, prog: no.p, label: `Nouvelle fiche : ${no.n.title || 'notion'}` }; }
    return { e, kind: 'blank', label: `Nouvelle fiche vierge (${e.subject})` };
  });
  const scheduled = days.flatMap(d => PL.dayPlan(cls, d).entries.filter(e => e.session && e.status === 'prévue'));
  const emptyFiches = scheduled.filter(e => !(e.session.phases || []).some(ph => !P.phaseIsEmpty(ph)) && !e.session.objective);
  const mats = PL.materials(cls, days);
  return { days, items, emptyFiches, copies: mats.filter(r => r.kind === 'copie'), others: mats.filter(r => r.kind !== 'copie'), notions };
}

export async function prepareAll(cls, items) {
  const ops = [];
  for (const it of items) {
    let sessionId = it.session?.id;
    if (!sessionId) {
      sessionId = store.uid();
      const n = it.notion, p = it.prog;
      const extra = n ? { title: n.title || '', subdomain: n.subdomain || '', levels: p?.level ? [p.level] : [], notionIds: [n.id], competencyIds: [...(n.competencyIds || [])],
        competencesText: [n.competences, n.officialQuote ? `Repère officiel : « ${n.officialQuote} »` : ''].filter(Boolean).join('\n') } : { levels: it.e.levels || [] };
      ops.push({ create: { type: 'session', data: { ...sessionData(cls, { subject: it.e.subject, extra }), id: sessionId } } });
    }
    if (it.e.kind === 'occ') ops.push({ id: it.e.occ.id, patch: { sessionId } });
    else ops.push({ create: { type: 'occurrence', data: { ...PL.occDataFromEntry(it.e, cls), sessionId } } });
  }
  if (ops.length) await store.batch(ops, `Semaine préparée (${items.length} créneau${items.length > 1 ? 'x' : ''})`);
}

const dayTxt = (d) => model.frDate(d, { weekday: 'long', day: 'numeric', month: 'short' });
const skip = new Set();
export function render({ query, rerender }) {
  const cls = model.currentClass(); const miss = needClass();
  if (miss) return h('div', { class: 'page' }, pageHeader('Préparer la semaine'), subTabs(), miss);
  const monday = /^\d{4}-\d{2}-\d{2}$/.test(query?.w || '') ? model.mondayOf(query.w) : defaultMonday();
  const r = weekPlan(cls, monday);
  const keyOf = (it) => it.e.key || `${it.e.date}|${it.e.start}`;
  const chosen = r.items.filter(it => !skip.has(keyOf(it)));
  const nav = (n) => { location.hash = `#/preparer-semaine?w=${model.addDays(monday, 7 * n)}`; };
  const copiesTodo = r.copies.filter(c => c.status === 'à faire');
  return h('div', { class: 'page' },
    pageHeader('Préparer la semaine', { favKey: 'aujourdhui/preparer-semaine', subtitle: `${cls.name} · semaine du ${model.frDate(monday, { day: 'numeric', month: 'long' })} · ${r.days.length} jour(s) de classe` }),
    subTabs(),
    h('div', { class: 'row' }, h('button', { class: 'btn btn-small', type: 'button', onclick: () => nav(-1) }, '← Semaine précédente'),
      h('button', { class: 'btn btn-small', type: 'button', onclick: () => { location.hash = '#/preparer-semaine'; } }, 'Semaine à préparer'),
      h('button', { class: 'btn btn-small', type: 'button', 'data-testid': 'ws-next', onclick: () => nav(1) }, 'Semaine suivante →')),
    !r.days.length ? h('section', { class: 'card' }, h('p', { class: 'muted' }, 'Pas de jour de classe pour vous cette semaine (vacances, jours du binôme ou emploi du temps vide).')) : null,
    r.days.length ? h('section', { class: 'card', 'data-testid': 'ws-slots' },
      h('div', { class: 'card-head' }, h('h2', {}, r.items.length ? `${r.items.length} créneau(x) sans fiche` : '✓ Tous les créneaux ont une fiche'),
        chosen.length ? h('button', { class: 'btn btn-primary', type: 'button', 'data-testid': 'ws-prepare-all', onclick: async () => {
          await prepareAll(cls, chosen); skip.clear();
          toast(`${chosen.length} créneau(x) préparé(s)`, { action: 'Annuler', onAction: () => store.undo() }); rerender();
        } }, `Tout préparer (${chosen.length})`) : null),
      r.items.length ? h('p', { class: 'small muted' }, 'Pour chaque créneau : la séance suivante d’une séquence (déjà rédigée), sinon une fiche créée pour la notion prévue dans la programmation, avec le déroulé de la discipline. Décochez ce que vous ne voulez pas.') : null,
      h('ul', { class: 'plain ws-list' }, r.items.map(it => h('li', { class: 'ws-item', 'data-testid': 'ws-item', 'data-kind': it.kind },
        h('input', { type: 'checkbox', checked: !skip.has(keyOf(it)), 'aria-label': 'Préparer ce créneau', onchange: (ev) => { ev.target.checked ? skip.delete(keyOf(it)) : skip.add(keyOf(it)); rerender(); } }),
        h('span', { class: 'ws-when' }, `${dayTxt(it.e.date)} · ${it.e.start}`),
        h('span', { class: 'ws-subj', style: { borderColor: model.subjectColor(it.e.subject) } }, it.e.subject),
        h('span', { class: `ws-sugg ws-k-${it.kind}` }, it.label))))) : null,
    r.emptyFiches.length ? h('section', { class: 'card', 'data-testid': 'ws-empty' }, h('h2', {}, `${r.emptyFiches.length} fiche(s) programmée(s) encore vide(s)`),
      h('ul', { class: 'plain' }, r.emptyFiches.map(e => h('li', {}, `${dayTxt(e.date)} · ${e.start} — `, h('a', { href: `#/seance/${e.sessionId}` }, P.sessionTitle(e.session)))))) : null,
    r.days.length ? h('section', { class: 'card', 'data-testid': 'ws-copies' }, h('h2', {}, copiesTodo.length ? `Photocopies à faire (${copiesTodo.length})` : 'Photocopies'),
      r.copies.length ? h('ul', { class: 'plain' }, r.copies.map(c => h('li', { class: c.status === 'à faire' ? '' : 'muted' }, `${c.status === 'à faire' ? '☐' : '☑'} ${c.label}${c.count ? ` × ${c.count}` : ''} — ${dayTxt(c.date)}`)))
        : h('p', { class: 'small muted' }, 'Aucune photocopie indiquée dans les fiches de la semaine (rubrique « Photocopies » d’une fiche).'),
      r.others.length ? [h('h3', {}, 'À préparer, imprimer, projeter'), h('ul', { class: 'plain small' }, r.others.map(m => h('li', {}, `${m.label} — ${dayTxt(m.date)}`)))] : null) : null,
    (() => { const rl = readyList(cls); return rl.length ? h('section', { class: 'card', 'data-testid': 'ws-belts' }, h('h2', {}, `Ceintures à faire passer (${rl.length})`),
      h('ul', { class: 'plain small' }, rl.map(x => h('li', {}, `${x.s.firstName} — ${x.d.name} : ceinture ${x.level.toLowerCase()}`))), h('a', { class: 'btn btn-small', href: '#/ceintures' }, 'Ceintures')) : null; })(),
    r.notions.length ? h('section', { class: 'card', 'data-testid': 'ws-notions' }, h('h2', {}, 'Notions de la période encore à préparer'),
      h('ul', { class: 'plain small' }, r.notions.slice(0, 12).map(({ n, p }) => h('li', {}, `${p.subject} — ${n.title || 'Notion'}`))),
      r.notions.length > 12 ? h('p', { class: 'small muted' }, `… et ${r.notions.length - 12} autre(s) : Mon année › Programmations.`) : null) : null);
}
