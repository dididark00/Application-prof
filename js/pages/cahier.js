// Cahier journal : construit depuis l'EDT en vigueur et les fiches de séance liées.
// Chaque date garde son propre bilan ; ce qui est fait est figé (instantané) ;
// les reports conservent la séance d'origine et ses supports.
import * as store from '../store.js';
import { inkPad, hasInk } from '../ink.js';
import { memoBlock } from '../memo.js';
import { daySwitch } from './journee.js';
import { diagramsOfSession } from '../eps.js';
import * as model from '../model.js';
import * as P from '../pedago.js';
import * as PL from '../planning.js';
import { h, icon, toast, modal, field, formData, confirmDialog, badge, emptyState, pickFiles, safeUrl } from '../ui.js';
import { pageHeader, subTabs, needClass } from '../components.js';
import { bound, pickMany } from '../forms.js';
import { levelChips } from '../pedago-ui.js';
import { scheduleDialog, newSession } from './seance.js';
import { homeworkDialog } from './devoirs.js';
import { addFiles } from './files.js';
import { printDocument, printStyleChooser } from '../print.js';
import { printDay, printWeek, printMaterials, printWeekDossier } from '../printdocs.js';
import * as CP from '../cahier-plus.js';
import { consumeFlag } from '../router.js';
import { duplicateDialog, activityDialog, activityDetails, durLabel } from './cahier-activite.js';
import { competencyIndex, competencyLabel } from './referentiels.js';
import { download } from '../ui.js';
import * as JD from '../journal-detail.js';
import * as FL from '../file-links.js';

let rerender = () => {};

export function render({ query, rerender: rr }) {
  rerender = rr;
  const cls = model.currentClass();
  const missing = needClass();
  if (missing) return h('div', { class: 'page' }, pageHeader('Cahier journal'), subTabs(), missing);
  const date = /^\d{4}-\d{2}-\d{2}$/.test(query.d || '') ? query.d : model.todayIso();
  const view = query.v === 'semaine' ? 'semaine' : 'jour';
  const go = (d, v = view) => { location.hash = `#/cahier?d=${d}&v=${v}`; };
  const step = (dir) => {
    if (view === 'semaine') return go(model.addDays(model.mondayOf(date), 7 * dir));
    for (let k = 1; k < 60; k++) { const d = model.addDays(date, k * dir); if (PL.isSchoolDay(cls, d).ok) return go(d); }
    return go(model.addDays(date, dir));
  };
  const nav = h('div', { class: 'daynav' },
    h('button', { class: 'icon-btn', type: 'button', 'aria-label': view === 'jour' ? 'Jour de classe précédent' : 'Semaine précédente', 'data-testid': 'prev', onclick: () => step(-1) }, icon('chevleft')),
    h('input', { type: 'date', value: date, 'aria-label': 'Date', 'data-testid': 'day-date', onchange: (e) => e.target.value && go(e.target.value) }),
    h('button', { class: 'icon-btn', type: 'button', 'aria-label': view === 'jour' ? 'Jour de classe suivant' : 'Semaine suivante', 'data-testid': 'next', onclick: () => step(1) }, icon('chevright')),
    h('button', { class: 'btn btn-small', type: 'button', onclick: () => go(model.todayIso()) }, 'Aujourd’hui'),
    h('div', { class: 'seg', role: 'group', 'aria-label': 'Vue' }, [['jour', 'Jour'], ['semaine', 'Semaine']].map(([v, l]) => h('button', { type: 'button', class: view === v ? 'on' : '', 'data-testid': `view-${v}`, onclick: () => go(date, v) }, l))));
  if (consumeFlag('new')) setTimeout(() => activityDialog(cls, null, date), 0);
  if (consumeFlag('prep')) setTimeout(() => prefillDialog(cls, date), 0);
  return view === 'semaine' ? weekView(cls, date, nav) : dayView(cls, date, nav);
}

// ───────── Jour
function dayView(cls, date, nav) {
  const plan = PL.dayPlan(cls, date);
  const year = store.get(cls.yearId);
  const per = model.periodOfDate(year, date);
  const wk = per ? model.weeksOfPeriod(per).find(w => date >= w.monday && date <= model.addDays(w.monday, 6)) : null;
  const multi = (cls.levels || []).length > 1;
  const inConflict = new Set(plan.warnings.flatMap(w => [w.a.key, w.b.key]));
  // Annulées / reportées : masquées à l'écran si on le souhaite (jamais à l'impression ni dans les exports).
  const vplan = offHidden() ? { ...plan, entries: plan.entries.filter(e => !isOff(e)) } : plan;
  const hwGiven = store.all('homework').filter(x => x.classId === cls.id && x.givenDate === date);
  const hwDue = store.all('homework').filter(x => x.classId === cls.id && x.dueDate === date);
  const lessons = store.all('lesson').filter(l => l.classId === cls.id && (l.distributions || []).some(d => d.date === date));

  return h('div', { class: 'page' },
    pageHeader('Cahier journal', { favKey: 'planifier/cahier', subtitle: `${cls.name} · ${model.frDate(date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}${per ? ` · P${model.periodsOf(year).indexOf(per) + 1}${wk ? ` S${wk.n}` : ''}` : ''}`,
      actions: [
        h('button', { class: 'btn btn-primary', type: 'button', 'data-testid': 'add-activity', onclick: () => activityDialog(cls, null, date) }, icon('plus', 16), 'Activité'),
        h('button', { class: 'btn', type: 'button', 'data-testid': 'print-day', onclick: () => printDayAsk(cls, date, plan) }, icon('print', 16), 'Imprimer'),
        journalMore(cls, date)] }),
    subTabs(), daySwitch('cahier', date), h('div', { class: 'cj-toolbar', 'data-testid': 'cj-toolbar' }, nav, h('div', { class: 'row wrap cj-tools' }, detailToggle(), layoutToggle(), offToggle(plan), progressOf(cls, plan))),
    prepareBanner(cls, date),
    !plan.school.ok ? h('p', { class: 'banner' }, plan.school.reason) : null,
    plan.school.ok && !plan.myDay ? h('p', { class: 'banner info' }, `Jour de classe de ${cls.binome?.name || 'la binôme'}.`) : null,
    uncheckedCard(cls, date),
    plan.warnings.length ? h('div', { class: 'card warn-card', 'data-testid': 'conflicts' }, h('h2', {}, icon('alert', 18), ` ${plan.warnings.length} conflit(s)`),
      h('ul', {}, plan.warnings.map(w => h('li', {}, w.message, ' ',
        [w.a, w.b].filter(x => x.kind !== 'event' && x.status === 'prévue').map(x => h('button', { class: 'btn btn-small btn-wrap', type: 'button', 'data-testid': 'propose-postpone', onclick: () => postponeDialog(cls, x) }, `Reporter « ${x.title} »`))))),
      h('p', { class: 'muted small' }, 'Rien n’est déplacé automatiquement : choisissez ce que vous reportez.')) : null,
    vplan.entries.length && layoutPref() === 'tableau' ? tableView(cls, date, vplan, inConflict)
    : vplan.entries.length && split() ? splitView(cls, date, vplan, inConflict)
    : vplan.entries.length ? (multi ? parallel(cls, vplan, inConflict) : PL.otherGroups(cls, vplan.entries).length ? sideBySide(cls, vplan, inConflict) : h('div', { class: 'stack', 'data-testid': 'day-entries' }, vplan.entries.map(e => entryCard(cls, e, inConflict))))
    : plan.entries.length ? h('p', { class: 'muted' }, 'Toutes les activités du jour sont annulées ou reportées (masquées).')
      : emptyState(plan.school.ok ? 'Aucun créneau ce jour' : 'Pas de classe', plan.school.ok ? 'Créez l’emploi du temps (Planifier › Emploi du temps) ou ajoutez une activité ponctuelle.' : ''),
    (hwGiven.length || hwDue.length || lessons.length) ? h('section', { class: 'card' }, h('h2', {}, 'Devoirs et leçons du jour'),
      hwDue.length ? h('p', {}, h('strong', {}, 'À faire pour aujourd’hui : '), hwDue.map(x => x.title).join(' ; ')) : null,
      hwGiven.length ? h('p', {}, h('strong', {}, 'Donnés aujourd’hui : '), hwGiven.map(x => `${x.title} (pour le ${model.frShort(x.dueDate)})`).join(' ; ')) : null,
      lessons.length ? h('p', {}, h('strong', {}, 'Leçons distribuées : '), lessons.map(l => `${l.subject} n° ${l.number} ${l.title}`).join(' ; ')) : null) : null);
}

// ───────── Annulées / reportées : masquer ou revoir
const OFF_KEY = 'classeur.cahier.off';
const isOff = (e) => e.status === 'annulée' || e.status === 'reportée';
const offHidden = () => { try { return localStorage.getItem(OFF_KEY) !== 'voir'; } catch { return true; } };
function offToggle(plan) {
  const n = plan.entries.filter(isOff).length;
  if (!n) return null;
  const hid = offHidden();
  return h('button', { type: 'button', class: `btn btn-small ${hid ? '' : 'on'}`, 'data-testid': 'toggle-off', 'aria-pressed': String(!hid),
    onclick: () => { try { localStorage.setItem(OFF_KEY, hid ? 'voir' : 'masquer'); } catch { /* préférence non conservée */ } rerender(); } },
    hid ? `Voir les annulées / reportées (${n})` : `Masquer les annulées / reportées (${n})`);
}

/** Semaine : légende des matières (couleurs) et bouton annulées / reportées. */
function weekTools(cls, days) {
  const all = days.flatMap(d => PL.dayPlan(cls, d).entries);
  const subjects = [...new Set(all.filter(e => e.kind !== 'event' && e.subject).map(e => e.subject))].sort((a, b) => a.localeCompare(b, 'fr'));
  return h('div', { class: 'row wrap cj-tools' },
    subjects.length ? h('ul', { class: 'subject-legend', 'aria-label': 'Couleurs des matières', 'data-testid': 'subject-legend' }, subjects.map(sj => {
      const li = h('li', {}, h('span', { class: 'dot', 'aria-hidden': 'true' }), sj); li.style.setProperty('--c', model.subjectColor(sj)); return li;
    })) : null,
    offToggle({ entries: all }));
}

// ───────── Glisser-déposer dans la journée (souris, stylet ou doigt appuyé)
const toMinutes = (t) => { const [a, b] = (t || '0:0').split(':').map(Number); return a * 60 + b; };
const toHM = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const movable = (e) => !e.allDay && e.status !== 'faite' && e.status !== 'partielle';

/** Déplace une activité en gardant sa durée. */
async function moveTo(cls, e, start, label) {
  const d = toMinutes(e.end) - toMinutes(e.start);
  const s = toMinutes(start);
  if (s + d > 24 * 60) return toast('Impossible : l’activité finirait après minuit.');
  await PL.patchEntry(e, cls, { start: toHM(s), end: toHM(s + d) }, label);
  selected = { date: e.date, key: null, start: toHM(s), title: e.title };
  toast(`« ${e.title} » : ${toHM(s)}–${toHM(s + d)} (la flèche Annuler défait le déplacement)`);
}
/** Échange les créneaux de deux activités (chacune prend l'horaire de l'autre). */
async function swap(cls, a, b) {
  const [as, ae, bs, be] = [a.start, a.end, b.start, b.end];
  await PL.patchEntry(a, cls, { start: bs, end: be }, `Échange : « ${a.title} » ↔ « ${b.title} »`);
  // b peut avoir changé de clé si a était un créneau matérialisé : on relit le plan
  const nb = PL.dayPlan(cls, a.date).entries.find(x => x.key === b.key) || b;
  await PL.patchEntry(nb, cls, { start: as, end: ae }, `Échange : « ${a.title} » ↔ « ${b.title} »`);
  selected = { date: a.date, key: null, start: bs, title: a.title };
  toast(`Échangées : « ${a.title} » ${bs}–${be} · « ${b.title} » ${as}–${ae}`);
}

function draggable(card, cls, e, all) {
  if (!movable(e)) return;
  card.classList.add('can-drag');
  card.title = 'Rester appuyé et glisser : sur une activité pour échanger, sur une pause ou une heure pour déplacer';
  let start = null, ghost = null, target = null, timer = null, armed = false, scroller = null, last = { x: 0, y: 0 };
  const clear = () => { document.querySelectorAll('.drop-on').forEach(x => x.classList.remove('drop-on')); };
  const findTarget = (x, y) => {
    ghost && (ghost.style.visibility = 'hidden');
    const el = document.elementFromPoint(x, y);
    ghost && (ghost.style.visibility = '');
    const c = el?.closest('.cj-card'); if (c && c !== card && c.dataset.key) return { el: c, kind: 'swap', key: c.dataset.key };
    const br = el?.closest('.tl-break'); if (br) return { el: br, kind: 'time', time: br.dataset.start, label: `pause de ${br.dataset.start}` };
    const row = el?.closest('.cj-row'); if (row && row.dataset.start) return { el: row.querySelector('.cj-time'), kind: 'time', time: row.dataset.start, label: row.dataset.start };
    return null;
  };
  const begin = (ev) => {
    armed = true; card.setPointerCapture?.(ev.pointerId);
    const r = card.getBoundingClientRect();
    ghost = card.cloneNode(true); ghost.classList.add('cj-ghost'); ghost.removeAttribute('data-testid');
    ghost.querySelectorAll('[data-testid]').forEach(x => x.removeAttribute('data-testid'));
    Object.assign(ghost.style, { width: `${r.width}px`, left: `${r.left}px`, top: `${r.top}px` });
    ghost.dataset.dx = String(ev.clientX - r.left); ghost.dataset.dy = String(ev.clientY - r.top);
    document.body.append(ghost); card.classList.add('dragging');
  };
  card.addEventListener('pointerdown', (ev) => {
    if (ev.button !== 0 || ev.target.closest('.cj-check')) return;
    start = { x: ev.clientX, y: ev.clientY, id: ev.pointerId };
    // Doigt : il faut rester appuyé un instant (sinon on fait défiler la page). Souris : il suffit de bouger.
    if (ev.pointerType === 'touch') timer = setTimeout(() => begin(ev), 350);
  });
  card.addEventListener('pointermove', (ev) => {
    if (!start) return;
    if (!armed) {
      if (ev.pointerType === 'touch') { if (Math.hypot(ev.clientX - start.x, ev.clientY - start.y) > 8) { clearTimeout(timer); start = null; } return; }
      if (Math.hypot(ev.clientX - start.x, ev.clientY - start.y) < 6) return;
      begin(ev);
    }
    ev.preventDefault();
    ghost.style.left = `${ev.clientX - Number(ghost.dataset.dx)}px`; ghost.style.top = `${ev.clientY - Number(ghost.dataset.dy)}px`;
    clear(); target = findTarget(ev.clientX, ev.clientY); target?.el.classList.add('drop-on');
    // Près du haut ou du bas de l'écran : la page défile toute seule pour atteindre une activité hors de vue.
    last = { x: ev.clientX, y: ev.clientY };
    const edge = 70; const v = ev.clientY > innerHeight - edge ? 1 : ev.clientY < edge ? -1 : 0;
    if (v && !scroller) scroller = setInterval(() => {
      const dir = last.y > innerHeight - edge ? 1 : last.y < edge ? -1 : 0;
      if (!armed || !dir) { clearInterval(scroller); scroller = null; return; }
      window.scrollBy(0, dir * 14); clear(); target = findTarget(last.x, last.y); target?.el.classList.add('drop-on');
    }, 30);
  });
  const end = async (ev, cancel = false) => {
    clearTimeout(timer); clearInterval(scroller); scroller = null;
    if (!armed) { start = null; return; }
    armed = false; start = null; ghost?.remove(); ghost = null; card.classList.remove('dragging'); clear();
    // Le clic qui suit un glisser ne doit pas sélectionner la carte.
    card.addEventListener('click', (x) => { x.stopPropagation(); x.preventDefault(); }, { capture: true, once: true });
    const t = target; target = null;
    if (cancel || !t) return;
    if (t.kind === 'swap') { const other = all.find(x => x.key === t.key); if (other && movable(other)) await swap(cls, e, other); else toast('Cette activité ne se déplace pas (déjà faite ou sur toute la journée).'); }
    else if (t.time && t.time !== e.start) await moveTo(cls, e, t.time, `« ${e.title} » déplacée à ${t.time}`);
  };
  card.addEventListener('pointerup', (ev) => end(ev));
  card.addEventListener('pointercancel', (ev) => end(ev, true));
  card.addEventListener('keydown', (ev) => { if (ev.key === 'Escape' && armed) end(ev, true); });
}

// ───────── Tableau : une ligne par moment — heure, séance et objectif, état, bilan (saisi directement dans la ligne)
function tableView(cls, date, plan, inConflict) {
  const today = model.todayIso();
  const rows = plan.entries.map(e => {
    const s = e.session ? store.get(e.session.id) || e.session : null;
    const occ = e.occ || {};
    const done = e.status === 'faite' || e.status === 'partielle';
    const off = e.status === 'annulée' || e.status === 'reportée';
    const canBilan = e.kind !== 'event' && !off && (s || e.kind === 'occ' || e.date <= today);
    return h('tr', { class: `cjt-row${done ? ' done' : ''}${off ? ' off' : ''}${inConflict.has(e.key) ? ' conflict' : ''}`, 'data-testid': 'cjt-row', 'data-key': e.key },
      h('td', { class: 'cjt-bar' }, h('span', { style: { background: model.subjectColor(e.subject) } })),
      h('td', { class: 'cjt-time' }, e.allDay ? 'Journée' : `${e.start || ''}${e.end ? `–${e.end}` : ''}`),
      h('td', { class: 'cjt-what' },
        s ? h('a', { href: `#/seance/${s.id}`, class: 'cjt-title' }, e.title) : h('strong', { class: 'cjt-title' }, e.title),
        h('span', { class: 'small muted' }, [e.subject, s?.objective].filter(Boolean).join(' · ') || (e.kind === 'event' ? 'Événement' : ''))),
      h('td', { class: 'cjt-state' }, e.kind === 'event' ? null : off ? h('span', { class: 'tag' }, e.status)
        : h('button', { type: 'button', class: `btn btn-small${done ? ' btn-ok' : ''}`, 'data-testid': 'cjt-done', 'aria-pressed': done ? 'true' : 'false',
          onclick: async () => { await PL.setStatus(e, cls, done ? 'prévue' : 'faite'); } }, done ? '✓ Faite' : 'Faite ?')),
      h('td', { class: 'cjt-bilan' }, canBilan ? bound({ label: `Bilan — ${e.title}`, value: occ.note, placeholder: done ? 'Écrire le bilan…' : 'Bilan (après la séance)', testid: 'cjt-bilan', compact: true,
        onSave: (v) => PL.patchEntry(e, cls, { note: v }, `Bilan du ${model.frShort(e.date)}`, { quiet: e.kind === 'occ' }) }) : null));
  });
  return h('div', { class: 'card cjt-card', 'data-testid': 'day-entries' },
    h('table', { class: 'cjt', 'data-testid': 'cj-table' },
      h('thead', {}, h('tr', {}, h('th', { 'aria-label': 'Matière' }), h('th', {}, 'Heure'), h('th', {}, 'Séance et objectif'), h('th', {}, 'État'), h('th', {}, 'Bilan'))),
      h('tbody', {}, rows)),
    h('p', { class: 'small muted' }, 'Pour tout modifier (déroulé, report, devoirs…), passez en « Deux panneaux » ou ouvrez la fiche de séance.'));
}

// ───────── Deux panneaux : la journée à gauche, l'activité choisie à droite (écran large)
const LAYOUT_KEY = 'classeur.cahier.layout';
const layoutPref = () => { try { const v = localStorage.getItem(LAYOUT_KEY); return v === 'liste' || v === 'tableau' ? v : 'panneaux'; } catch { return 'panneaux'; } };
const split = () => layoutPref() === 'panneaux' && (typeof window === 'undefined' || window.innerWidth >= 1000);
let selected = { date: null, key: null };

function layoutToggle() {
  const on = layoutPref();
  return h('div', { class: 'seg seg-inline cj-layout', role: 'group', 'aria-label': 'Disposition' }, [['panneaux', 'Deux panneaux'], ['tableau', 'Tableau'], ['liste', 'Liste complète']].map(([v, l]) =>
    h('button', { type: 'button', class: on === v ? 'on' : '', 'data-testid': `layout-${v}`, onclick: () => { try { localStorage.setItem(LAYOUT_KEY, v); } catch { /* préférence non conservée */ } rerender(); } }, l)));
}

const countable = (cls, e) => e.kind !== 'event' && e.status !== 'reportée' && !PL.groupOf(e, cls);
function progressOf(cls, plan) {
  const list = plan.entries.filter(e => countable(cls, e));
  if (!list.length) return null;
  const done = list.filter(e => e.status === 'faite' || e.status === 'partielle').length;
  return h('div', { class: 'cj-progress', 'data-testid': 'day-progress' },
    h('span', {}, `${done} faite${done > 1 ? 's' : ''} sur ${list.length} ♡`),
    h('span', { class: 'cj-bar', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': list.length, 'aria-valuenow': done, 'aria-label': 'Activités faites' }, h('span', { style: { width: `${Math.round(done / list.length * 100)}%` } })));
}

function journalMore(cls, date) {
  return h('details', { class: 'more' }, h('summary', { class: 'btn', 'data-testid': 'journal-more' }, 'Plus ▾'),
    h('div', { class: 'more-menu more-right', onclick: (ev) => { if (ev.target.closest('button')) ev.currentTarget.parentElement.open = false; } },
      h('button', { class: 'btn btn-small', type: 'button', 'data-testid': 'prefill-week', onclick: () => prefillDialog(cls, date) }, 'Préparer la semaine'),
      h('button', { class: 'btn btn-small', type: 'button', 'data-testid': 'export-journal', onclick: () => exportDialog(cls, date) }, icon('download', 16), 'Exporter…'),
      h('button', { class: 'btn btn-small', type: 'button', 'data-testid': 'clear-journal', onclick: () => clearDialog(cls, date) }, 'Vider…')));
}

function pickSelected(cls, date, plan) {
  const ok = plan.entries.filter(e => e.kind !== 'event');
  if (selected.date === date) { const k = plan.entries.find(e => e.key === selected.key) || plan.entries.find(e => e.start === selected.start && e.title === selected.title); if (k) return k; }
  const now = new Date(); const hm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const today = date === model.todayIso();
  const mine = ok.filter(e => !PL.groupOf(e, cls));
  return (today && mine.find(e => e.start <= hm && hm < e.end)) || mine.find(e => e.status === 'prévue') || mine[0] || ok[0] || plan.entries[0];
}

function splitView(cls, date, plan, inConflict) {
  const cur = pickSelected(cls, date, plan);
  const clusters = [];
  for (const e of plan.entries) { const c = clusters.at(-1); if (c && e.start < c.end) { c.items.push(e); if (e.end > c.end) c.end = e.end; } else clusters.push({ start: e.start, end: e.end, items: [e] }); }
  const toMin = (t) => { const [a, b] = (t || '0:0').split(':').map(Number); return a * 60 + b; };
  const rows = [];
  clusters.forEach((c, i) => {
    const prev = clusters[i - 1];
    if (prev && !prev.items[0].allDay && toMin(c.start) - toMin(prev.end) >= 10) rows.push(h('div', { class: 'tl-break', 'data-start': prev.end, 'data-testid': 'tl-break' }, h('span', {}), `pause · ${toMin(c.start) - toMin(prev.end)} min`, h('span', {})));
    rows.push(h('div', { class: 'cj-row', 'data-start': c.items[0].allDay ? '' : c.start }, h('span', { class: 'cj-time' }, c.items[0].allDay ? 'Journée' : c.start),
      h('div', { class: 'cj-cards', style: { gridTemplateColumns: `repeat(${c.items.length}, minmax(0, 1fr))` } }, c.items.map(e => { const k = tlCard(cls, e, e === cur, inConflict); draggable(k, cls, e, plan.entries); return k; }))));
  });
  return h('div', { class: 'cj-split', 'data-testid': 'day-split' },
    h('section', { class: 'cj-timeline', 'aria-label': 'La journée' }, rows),
    h('aside', { class: 'cj-detail', 'aria-label': 'Activité sélectionnée', 'data-testid': 'day-entries' }, cur ? entryCard(cls, cur, inConflict) : null));
}

function tlCard(cls, e, on, inConflict) {
  const done = e.status === 'faite' || e.status === 'partielle';
  const grp = PL.groupOf(e, cls);
  const obj = (e.status === 'faite' && e.occ?.snapshot ? e.occ.snapshot : e.session)?.objective || e.occ?.objective || '';
  const select = () => { selected = { date: e.date, key: e.key, start: e.start, title: e.title }; rerender(); };
  const check = e.kind !== 'event' && e.status !== 'reportée' && e.status !== 'annulée'
    ? h('button', { type: 'button', class: `cj-check ${done ? 'on' : ''}`, 'data-testid': 'tl-check', 'aria-pressed': String(done), 'aria-label': done ? `« ${e.title} » faite : décocher` : `Marquer « ${e.title} » faite`,
      onclick: (ev) => { ev.stopPropagation(); PL.setStatus(e, cls, done ? 'prévue' : 'faite'); } }, done ? '♡' : '') : null;
  const card = h('div', { class: `cj-card status-${e.status} ${on ? 'on' : ''} ${grp ? 'other' : ''} ${inConflict.has(e.key) ? 'conflict' : ''}`, 'data-testid': 'tl-card', 'data-key': e.key },
    h('button', { type: 'button', class: 'cj-pick', 'aria-current': on ? 'true' : null, 'aria-label': `${e.start}–${e.end} ${e.title} : afficher le détail`, onclick: select },
      h('span', { class: 'cj-meta' }, e.kind === 'event' ? 'Événement' : (e.subject || 'Activité'), grp ? h('span', { class: 'cj-grp' }, grp) : null, e.status !== 'prévue' && e.status !== 'faite' ? h('span', { class: 'cj-st' }, e.status) : null),
      h('span', { class: 'cj-title' }, e.title),
      obj ? h('span', { class: 'cj-obj' }, obj) : null),
    check);
  card.style.setProperty('--c', e.kind === 'event' ? '#7a5c8f' : model.subjectColor(e.subject));
  return card;
}

/** Multiniveau : colonnes parallèles par niveau ; une activité de toute la classe occupe toute la largeur. */
function parallel(cls, plan, inConflict) {
  const levels = cls.levels;
  const clusters = [];
  for (const e of plan.entries) {
    const c = clusters.at(-1);
    if (c && e.start < c.end) { c.items.push(e); if (e.end > c.end) c.end = e.end; } else clusters.push({ end: e.end, items: [e] });
  }
  return h('div', { class: 'parallel', 'data-testid': 'day-entries' },
    h('div', { class: 'par-head', style: { gridTemplateColumns: `repeat(${levels.length}, 1fr)` } }, levels.map(l => h('div', {}, l))),
    clusters.map(c => h('div', { class: 'par-row', style: { gridTemplateColumns: `repeat(${levels.length}, 1fr)` } }, c.items.map(e => {
      const lv = e.levels?.length ? e.levels : levels;
      const idx = lv.map(l => levels.indexOf(l)).filter(i => i >= 0).sort((a, b) => a - b);
      const from = idx[0] ?? 0, to = (idx.at(-1) ?? levels.length - 1) + 1;
      const card = entryCard(cls, e, inConflict);
      card.style.gridColumn = `${from + 1} / ${to + 1}`;
      return card;
    }))));
}

/** Groupes côte à côte (ex. CE2 B et CE2 A en décloisonnement) : les activités qui se chevauchent sont affichées en colonnes. */
function sideBySide(cls, plan, inConflict) {
  const clusters = [];
  for (const e of plan.entries) { const c = clusters.at(-1); if (c && e.start < c.end) { c.items.push(e); if (e.end > c.end) c.end = e.end; } else clusters.push({ end: e.end, items: [e] }); }
  return h('div', { class: 'stack', 'data-testid': 'day-entries' }, clusters.map(c => c.items.length === 1 ? entryCard(cls, c.items[0], inConflict)
    : h('div', { class: 'side-row', 'data-testid': 'side-row', style: { gridTemplateColumns: `repeat(${c.items.length}, minmax(0, 1fr))` } },
      c.items.slice().sort((a, b) => (PL.groupOf(a, cls) ? 1 : 0) - (PL.groupOf(b, cls) ? 1 : 0)).map(e => h('div', {}, h('div', { class: 'side-head' }, PL.groupOf(e, cls) || cls.name), entryCard(cls, e, inConflict))))));
}

/** Impression du jour : s'il y a des créneaux d'autres classes, on choisit de les montrer ou non. */
function printDayAsk(cls, date, plan) {
  const groups = PL.otherGroups(cls, plan.entries);
  const colors = printStyleChooser();
  let tpl = store.getSettings().cjPrintModel || 'tableau';
  const tplBtns = [['tableau', 'Tableau Heure | Séance | Bilan'], ['fiches', 'Fiches (ancien modèle)']].map(([k, label]) => h('button', { type: 'button', class: tpl === k ? 'on' : '', 'data-testid': `print-model-${k}`, 'aria-pressed': tpl === k ? 'true' : 'false',
    onclick: (ev) => { tpl = k; tplBtns.forEach(b => { b.classList.toggle('on', b === ev.currentTarget); b.setAttribute('aria-pressed', b === ev.currentTarget ? 'true' : 'false'); }); } }, label));
  const tplEl = h('div', {}, h('p', { class: 'print-opts-label' }, 'Modèle'), h('div', { class: 'seg', role: 'group', 'aria-label': 'Modèle du cahier journal' }, tplBtns));
  const boxes = groups.map(g => h('label', { class: 'inline' }, h('input', { type: 'checkbox', value: g, 'data-testid': 'print-hide-group' }), `Masquer les créneaux des ${g}`));
  modal({ title: 'Imprimer la journée', body: h('div', { class: 'form print-opts' }, tplEl, colors.el, boxes, groups.length ? h('p', { class: 'muted small' }, 'Les créneaux de votre classe sont toujours imprimés.') : null),
    actions: [{ label: 'Annuler' }, { label: 'Imprimer', primary: true, testid: 'print-day-go', onClick: async () => {
      await colors.save();
      if (tpl !== (store.getSettings().cjPrintModel || 'tableau')) await store.setSettings({ cjPrintModel: tpl }, { quiet: true });
      const hide = new Set(boxes.map(b => b.querySelector('input')).filter(i => i.checked).map(i => i.value));
      printDocument(printDay(cls, date, { hide, model: tpl }));
    } }] });
}

// Notes manuscrites d'une activité du cahier journal (enregistrées sur l'activité de ce jour).
// Enregistrement de l'activité de ce jour (créé au premier enregistrement si besoin).
function entryRecord(cls, e) {
  let recId = e.kind === 'occ' ? e.occ.id : e.kind === 'event' ? e.event.id : null;
  return {
    get: (k) => (recId ? store.get(recId)?.[k] : null),
    save: async (patch, label) => { if (recId) return store.update(recId, patch, label, { quiet: true }); const r = await PL.patchEntry(e, cls, patch, label); recId = r?.id || null; return r; },
  };
}
function inkDialog(cls, e) {
  const R = entryRecord(cls, e);
  modal({ title: `Notes à la main — ${e.title || e.subject || 'activité'}`, wide: true,
    body: inkPad({ get: () => R.get('ink'), height: 520, testid: 'entry-ink-pad', save: (ink) => R.save({ ink }, 'Notes manuscrites') }),
    actions: [{ label: 'Fermer', primary: true }] });
}
function memoDialog(cls, e) {
  const R = entryRecord(cls, e);
  modal({ title: `Mémos vocaux — ${e.title || e.subject || 'activité'}`,
    body: memoBlock({ get: () => R.get('memos'), save: (memos) => R.save({ memos }, 'Mémos vocaux'), testid: 'entry-memo' }),
    actions: [{ label: 'Fermer', primary: true }] });
}

// Carnet de réflexion PES : trois questions après la séance, relues avant les visites (Organisation › PES et visites).
export const REFLEXION = [['marche', 'Ce qui a bien marché'], ['changer', 'Ce que je changerais'], ['appris', 'Ce que j’ai appris (sur les élèves, sur moi)']];
function reflexionDialog(cls, e) {
  const R = entryRecord(cls, e); const cur = R.get('reflexion') || {};
  const tas = REFLEXION.map(([k, l]) => [k, h('textarea', { rows: 3, 'data-testid': `refl-${k}`, 'aria-label': l }, cur[k] || '')]);
  modal({ title: `Réflexion — ${e.title || e.subject || 'séance'} (${model.frShort(e.date)})`,
    body: h('div', { class: 'form' }, tas.map(([k, t]) => field(REFLEXION.find(x => x[0] === k)[1], t)),
      h('p', { class: 'small muted' }, 'Rien n’est obligatoire. Tout le carnet se relit et s’imprime dans Organisation › PES et visites.')),
    actions: [{ label: 'Annuler' }, { label: 'Enregistrer', primary: true, testid: 'refl-save', onClick: async () => {
      await R.save({ reflexion: Object.fromEntries(tas.map(([k, t]) => [k, t.value.trim()])) }, 'Réflexion PES'); toast('Réflexion enregistrée');
    } }] });
}

function entryCard(cls, e, inConflict) {
  const s = e.session;
  const done = e.status === 'faite' || e.status === 'partielle';
  const shown = done && e.occ?.snapshot ? e.occ.snapshot : s;
  const changedSince = done && e.occ?.snapshot && s && s.updatedAt > (e.occ.snapshot.updatedAt || '');
  const mode = e.mode && e.mode !== 'dirigé' ? badge(e.mode, PL.needsTeacher(e.mode) ? 'info' : 'muted') : null;
  const statusBadge = e.status !== 'prévue' ? badge(e.status, PL.OCC_STATUS[e.status]) : null;
  const cardCls = `entry card entry-${e.kind} status-${e.status} ${inConflict.has(e.key) ? 'conflict' : ''}`;

  if (e.kind === 'event') {
    return h('article', { class: cardCls, style: { borderLeftColor: '#7a5c8f' }, 'data-testid': 'entry' },
      h('div', { class: 'entry-head' }, h('span', { class: 'entry-time' }, e.allDay ? 'Journée' : `${e.start}–${e.end}`), h('strong', {}, e.title), badge(e.event.kind || 'événement', 'muted'), e.blocks ? badge('mobilise la classe', 'warn') : null),
      e.event.notes ? h('p', { class: 'small' }, e.event.notes) : null, h('a', { class: 'btn btn-link small', href: `#/agenda?d=${e.date}` }, 'Voir dans l’agenda'));
  }

  const header = h('div', { class: 'entry-head' },
    h('span', { class: 'entry-time' }, `${e.start}–${e.end}`), durLabel(e.start, e.end) ? h('span', { class: 'muted small' }, durLabel(e.start, e.end)) : null,
    h('span', { class: 'dot', style: { background: model.subjectColor(e.subject) } }), e.subject && e.subject !== e.title ? h('span', { class: 'muted' }, e.subject) : null,
    s ? h('a', { class: 'entry-title', href: `#/seance/${s.id}` }, e.title) : h('strong', { class: 'entry-title' }, e.title),
    PL.groupOf(e, cls) ? badge(PL.groupOf(e, cls), 'info') : null, mode, statusBadge, e.kind === 'intervention' || e.intervention ? badge('intervention', 'info') : null,
    e.occ?.postponedFrom ? badge(`report du ${model.frShort(store.get(e.occ.postponedFrom)?.date)}`, 'info') : null,
    hasInk(e.occ?.ink || e.event?.ink) ? h('button', { type: 'button', class: 'tag', 'data-testid': 'entry-ink-tag', onclick: () => inkDialog(cls, e) }, '✍️ notes') : null,
    (e.occ?.memos || e.event?.memos || []).length ? h('button', { type: 'button', class: 'tag', 'data-testid': 'entry-memo-tag', onclick: () => memoDialog(cls, e) }, `🎙️ ${(e.occ?.memos || e.event?.memos).length}`) : null,
    e.occ?.reflexion && Object.values(e.occ.reflexion).some(Boolean) ? h('button', { type: 'button', class: 'tag', 'data-testid': 'entry-reflexion-tag', onclick: () => reflexionDialog(cls, e) }, '🪞 réflexion') : null,
    ...(e.occ?.frises || []).map(f => h('a', { class: 'tag', href: `#/frises?m=${encodeURIComponent(f.id)}&p=${encodeURIComponent(f.palette || '')}&r=${f.repeats || 4}`, 'data-testid': 'entry-frise' }, `Frise : ${f.title}`)));

  const body = [];
  // Compétences officielles de la fiche (et de sa séquence) : le lien programme → cahier journal reste visible.
  const detailed = JD.isDetailed();
  const comps = [...new Set([...(shown?.competencyIds || []), ...(store.get(shown?.sequenceId)?.competencyIds || []), ...(e.occ?.competencyIds || []), ...(store.get(e.occ?.sequenceId)?.competencyIds || [])])];
  if (detailed && e.status !== 'reportée' && (shown || e.occ)) body.push(...JD.detailBlock(e, shown));
  else if (comps.length) { const idx = competencyIndex(); body.push(h('p', { class: 'small entry-comps', 'data-testid': 'entry-comps', title: comps.map(c => competencyLabel(c, idx)).join('\n') }, '🎯 ', comps.slice(0, 3).map(c => { const x = idx.get(c); return x ? (x.code || x.label.slice(0, 60)) : ''; }).filter(Boolean).join(' · '), comps.length > 3 ? ` (+${comps.length - 3})` : '')); }
  body.push(...activityDetails(e, shown, { detailed: detailed && e.status !== 'reportée' && !!(shown || e.occ) }));
  if (e.status === 'reportée') {
    const to = e.occ?.postponedTo && store.get(e.occ.postponedTo);
    body.push(h('p', { class: 'small' }, 'Reportée', to ? [' au ', h('a', { href: `#/cahier?d=${to.date}` }, `${model.frDate(to.date)} ${to.start}`)] : '', '. Les supports restent attachés à la fiche.'));
  } else if (shown) {
    if (changedSince) body.push(h('p', { class: 'small muted' }, 'Version réalisée affichée. La fiche a été modifiée depuis : ', h('a', { href: `#/seance/${s.id}` }, 'voir la version actuelle'), '.'));
    if (shown.objective && !detailed) body.push(h('p', { class: 'small' }, h('strong', {}, 'Objectif : '), shown.objective));
    if ((shown.phases || []).length && !detailed) body.push(h('ol', { class: 'phase-mini' }, shown.phases.map(ph => h('li', {}, `${ph.title || P.PHASE_KINDS[ph.kind]?.label || 'Phase'}${ph.duration ? ` · ${ph.duration} min` : ''}`))));
  } else if (e.kind === 'intervention' || e.intervention) {
    const iv = e.intervention;
    body.push(h('p', { class: 'small' }, [iv?.contact, iv?.place, iv?.travelMin ? `déplacement ${iv.travelMin} min` : '', iv?.prepMin ? `préparation ${iv.prepMin} min` : ''].filter(Boolean).join(' · '), ' ', h('a', { href: '#/interventions' }, 'détails')));
  } else {
    body.push(h('div', { class: 'row' },
      h('button', { class: 'btn btn-small', type: 'button', 'data-testid': 'choose-session', onclick: () => chooseSession(cls, e) }, 'Choisir une fiche de séance'),
      h('button', { class: 'btn btn-small', type: 'button', onclick: async () => {
        const created = await newSession(cls, { subject: e.subject }); if (!created) return;
        await PL.patchEntry(e, cls, { sessionId: created.id }, 'Nouvelle fiche programmée');
      } }, 'Nouvelle fiche')));
  }

  if (e.status !== 'reportée') { const fv = FL.entryFilesView(e); if (fv) body.push(fv); }
  if (e.occ?.groups) body.push(h('div', { class: 'small entry-groups' }, h('strong', {}, `Groupes « ${e.occ.groups.name} » : `),
    e.occ.groups.groups.map(g => h('span', { class: 'gchip', style: { borderColor: g.color } }, `${g.name} (${g.memberIds.map(id => store.get(id)?.firstName).filter(Boolean).join(', ')})`))));
  const active = e.status !== 'reportée';
  const actions = h('div', { class: 'entry-actions' },
    active ? [['faite', 'Faite'], ['partielle', 'Partielle']].map(([st, l]) => h('button', { class: `btn btn-small ${e.status === st ? 'btn-primary' : ''}`, type: 'button', 'data-testid': `status-${st}`, onclick: () => PL.setStatus(e, cls, e.status === st ? 'prévue' : st) }, l)) : null,
    active && e.status !== 'faite' ? h('button', { class: 'btn btn-small', type: 'button', 'data-testid': 'postpone', onclick: () => postponeDialog(cls, e) }, 'Reporter…') : null,
    active && e.status === 'prévue' && e.session?.sequenceId ? h('button', { class: 'btn btn-small', type: 'button', 'data-testid': 'shift-sequence', title: 'Cette séance prend la place de la suivante de la séquence, et ainsi de suite', onclick: () => shiftDialog(cls, e) }, 'Décaler la séquence…') : null,
    active ? h('button', { class: 'btn btn-small', type: 'button', onclick: () => PL.setStatus(e, cls, e.status === 'annulée' ? 'prévue' : 'annulée') }, e.status === 'annulée' ? 'Rétablir' : 'Annuler') : null,
    h('details', { class: 'more' }, h('summary', { class: 'btn btn-small', 'data-testid': 'entry-more' }, 'Plus'), h('div', { class: 'more-menu', onclick: (ev) => { if (ev.target.closest('button')) ev.currentTarget.parentElement.open = false; } },
      e.sessionId ? h('button', { class: 'btn btn-small', type: 'button', 'data-testid': 'entry-live', onclick: async () => (await import('./live.js')).launchSession(e.sessionId) }, '▶ Lancer la séance') : null,
      h('button', { class: 'btn btn-small', type: 'button', 'data-testid': 'entry-ink', onclick: () => inkDialog(cls, e) }, '✍️ Notes à la main…'),
      h('button', { class: 'btn btn-small', type: 'button', 'data-testid': 'entry-photo', onclick: async () => (await import('../file-links.js')).boardPhoto(cls, e) }, '📷 Photo du tableau…'),
      h('button', { class: 'btn btn-small', type: 'button', 'data-testid': 'entry-memo-open', onclick: () => memoDialog(cls, e) }, '🎙️ Mémos vocaux…'),
      model.isPES() ? h('button', { class: 'btn btn-small', type: 'button', 'data-testid': 'entry-reflexion', onclick: () => reflexionDialog(cls, e) }, '🪞 Réflexion PES…') : null,
      h('button', { class: 'btn btn-small', type: 'button', 'data-testid': 'attach-entry-file', onclick: () => FL.attachToEntry(cls, e) }, '📎 Joindre un fichier (à projeter, à imprimer, ressource)…'),
      h('button', { class: 'btn btn-small', type: 'button', 'data-testid': 'edit-activity', onclick: () => activityDialog(cls, e) }, 'Modifier l’activité (objectif, déroulement…)'),
      h('button', { class: 'btn btn-small', type: 'button', 'data-testid': 'duplicate-activity', title: 'Autre jour, ou au même moment pour une autre classe (côte à côte)', onclick: () => duplicateDialog(cls, e) }, 'Dupliquer…'),
      s && (e.slot?.id || e.occ?.slotId) ? (() => { const slotId = e.slot?.id || e.occ.slotId; const isHab = store.get(cls.id).habitual?.[slotId] === s.id;
        return h('button', { class: 'btn btn-small', type: 'button', 'data-testid': 'set-habitual', title: 'Cette fiche sera proposée sur ce créneau chaque semaine par « Pré-remplir la semaine »', onclick: () => CP.setHabitual(cls, slotId, isHab ? null : s.id).then(() => toast(isHab ? 'Fiche habituelle retirée' : `★ Fiche habituelle du créneau ${model.JOURS[model.weekday(e.date)].toLowerCase()} ${e.start}`)) }, isHab ? '☆ Ne plus en faire la fiche habituelle' : '★ Fiche habituelle de ce créneau'); })() : null,
      s && active ? h('button', { class: 'btn btn-small', type: 'button', 'data-testid': 'detach', title: 'Crée une copie de la fiche utilisée seulement à cette date', onclick: async () => {
        const c = await P.duplicateSession(s.id);
        await PL.patchEntry(e, cls, { sessionId: c.id }, `Fiche détachée pour le ${model.frShort(e.date)}`);
        toast('Copie créée pour ce jour : la fiche d’origine n’est pas modifiée.', { action: 'Ouvrir', onAction: () => { location.hash = `#/seance/${c.id}`; } });
      } }, 'Détacher (copie pour ce jour)') : null,
      s && active ? h('button', { class: 'btn btn-small', type: 'button', onclick: () => PL.patchEntry(e, cls, { sessionId: null }, 'Fiche retirée du créneau') }, 'Retirer la fiche') : null,
      h('button', { class: 'btn btn-small', type: 'button', onclick: () => homeworkDialog(cls, { givenDate: e.date, sessionId: s?.id || null, subject: e.subject }) }, 'Donner un devoir'),
      s ? h('button', { class: 'btn btn-small', type: 'button', onclick: () => distributeLesson(cls, e) }, 'Leçon distribuée') : null,
      h('button', { class: 'btn btn-small', type: 'button', onclick: () => boardPhoto(cls, e) }, 'Photo du tableau'),
      e.kind === 'occ' && !e.occ.slotId && !e.occ.interventionId ? h('button', { class: 'btn btn-small btn-ghost-danger', type: 'button', onclick: async () => {
        if (!await confirmDialog('Supprimer cette activité ponctuelle ?', 'La fiche de séance liée n’est pas supprimée.', { confirmLabel: 'Supprimer', danger: true })) return;
        await store.remove(e.occ.id, 'Activité ponctuelle supprimée');
      } }, 'Supprimer') : null)));

  const occ = e.occ || {};
  const bilan = active && (s || e.kind === 'occ' || e.date <= model.todayIso()) ? h('div', { class: 'entry-bilan' },
    bound({ label: 'Bilan express', value: occ.note, placeholder: 'ce qui a été fait, ajustements…', testid: 'bilan', compact: true,
      onSave: (v) => PL.patchEntry(e, cls, { note: v }, `Bilan du ${model.frShort(e.date)}`, { quiet: e.kind === 'occ' }) }),
    s ? h('details', { class: 'after' }, h('summary', {}, 'Après la séance'),
      h('div', { class: 'grid-2' }, P.AFTER_FIELDS.map(f => bound({ ...f, value: occ.after?.[f.key], compact: true,
        onSave: (v) => PL.patchEntry(e, cls, { after: { ...(e.kind === 'occ' ? store.get(e.occ.id).after : {}), [f.key]: v } }, `Après la séance : ${f.label}`, { quiet: e.kind === 'occ' }) })))) : null,
    null) : null;

  const diags = s ? diagramsOfSession(s.id) : [];
  const diagLinks = diags.length ? h('p', { class: 'small', 'data-testid': 'entry-diagrams' }, 'Schémas EPS : ', diags.map(x => h('a', { href: `#/eps/${x.id}` }, x.title)).reduce((a, x) => [...a, a.length ? ', ' : '', x], [])) : null;
  return h('article', { class: cardCls, style: { borderLeftColor: model.subjectColor(e.subject) }, 'data-testid': 'entry', 'data-key': e.key }, header, body, diagLinks, bilan, actions);
}

async function chooseSession(cls, e) {
  const all = P.ofClass('session', cls.id);
  const items = all.sort((a, b) => (b.subject === e.subject) - (a.subject === e.subject)).map(s => ({ id: s.id, label: P.sessionTitle(s), detail: s.subject, group: s.sequenceId ? P.sequenceTitle(store.get(s.sequenceId)) : 'Hors séquence' }));
  const sel = await pickMany({ title: `Fiche pour le créneau ${e.start}–${e.end}`, items, single: true, emptyText: 'Aucune fiche : créez-en dans Préparer › Séquences ou Préparations.' });
  if (sel?.length) await PL.patchEntry(e, cls, { sessionId: sel[0] }, 'Fiche programmée');
}

const fmtSlot = (o) => `${model.frDate(o.date, { weekday: 'short', day: 'numeric', month: 'short' })} ${o.start}`;
const sessLabel = (id) => { const x = store.get(id); return x ? P.sessionTitle(x) : 'Séance'; };
/** Séance non faite : décaler toute la séquence (aperçu avant de valider). */
export function shiftDialog(cls, e) {
  const pv = PL.shiftPreview(cls, e);
  if (!pv) { postponeDialog(cls, e); return; }
  const fromTxt = (id) => { const f = pv.from(id); return f ? fmtSlot(f) : ''; };
  const rows = [
    ...pv.steps.map(st => h('li', {}, h('strong', {}, sessLabel(st.sessionId)), ` : ${fromTxt(st.sessionId)} → `, h('strong', {}, fmtSlot(st.occ)))),
    ...pv.extra.map(x => h('li', {}, h('strong', {}, sessLabel(x.sessionId)), ` : ${fromTxt(x.sessionId)} → `,
      x.target ? h('strong', {}, `${fmtSlot({ date: x.target.date, start: x.target.entry.start })} (créneau libre${e.subject ? ` de ${e.subject}` : ''})`) : h('em', {}, 'aucun créneau libre dans les 6 semaines : à placer ensuite (Reporter…)')))];
  modal({ title: `Décaler la séquence à partir de « ${e.title} »`, wide: true, body: h('div', { class: 'stack' },
    h('p', {}, pv.pastOccs.length ? `${pv.pastOccs.length + 1} séances de la séquence n’ont pas été faites. Elles reprennent, dans l’ordre, les prochains créneaux :` : `Séance du ${model.frDate(e.date)} non faite. Chaque séance prend la place de la suivante :`),
    h('ol', { class: 'shift-list', 'data-testid': 'shift-preview' }, rows),
    h('p', { class: 'muted small' }, 'Les séances non faites restent au cahier journal, marquées « reportée ». La flèche Annuler défait tout le décalage d’un coup.')),
    actions: [{ label: 'Annuler' },
      { label: 'Reporter seulement cette séance…', onClick: () => { setTimeout(() => postponeDialog(cls, e), 0); } },
      { label: 'Décaler la séquence', primary: true, testid: 'shift-go', onClick: async () => { await PL.applyShift(cls, e, pv); toast(`Séquence décalée (${pv.steps.length + pv.extra.filter(x => x.target).length} séance(s) replacée(s))`); } }] });
}

/** Séances passées pas encore cochées : faite, ou décaler la séquence, ou reporter. */
function uncheckedCard(cls, date) {
  if (date > model.todayIso()) return null;
  const list = PL.uncheckedPast(cls, { days: date === model.todayIso() ? 14 : 0, until: date });
  if (!list.length) return null;
  return h('section', { class: 'card unchecked-card', 'data-testid': 'unchecked' },
    h('h2', {}, `${list.length} séance${list.length > 1 ? 's' : ''} pas encore cochée${list.length > 1 ? 's' : ''}`),
    h('p', { class: 'muted small' }, 'Faite ? Sinon, décalez la séquence : la séance prend la place de la suivante.'),
    h('ul', { class: 'unchecked-list' }, list.map(e => h('li', { 'data-testid': 'unchecked-row' },
      h('span', { class: 'unchecked-what' }, h('a', { href: `#/cahier?d=${e.date}` }, model.frDate(e.date, { weekday: 'short', day: 'numeric', month: 'short' })), ` · ${e.start} · `, h('strong', {}, e.title)),
      h('span', { class: 'row wrap' },
        h('button', { class: 'btn btn-small', type: 'button', 'data-testid': 'unchecked-done', onclick: () => PL.setStatus(e, cls, 'faite') }, '♡ Faite'),
        e.session?.sequenceId ? h('button', { class: 'btn btn-small btn-primary', type: 'button', 'data-testid': 'unchecked-shift', onclick: () => shiftDialog(cls, e) }, 'Décaler la séquence…') : null,
        h('button', { class: 'btn btn-small', type: 'button', onclick: () => postponeDialog(cls, e) }, 'Reporter…'))))));
}

export function postponeDialog(cls, e) {
  const cands = PL.postponeCandidates(cls, e);
  const custom = { date: model.addDays(e.date, 1), start: e.start, end: e.end };
  let m;
  const doIt = async (target) => {
    const id = await PL.postpone(e, cls, target);
    m.close();
    const o = store.get(id);
    toast(`Reportée au ${model.frDate(o.date)} à ${o.start}`, { action: 'Voir', onAction: () => { location.hash = `#/cahier?d=${o.date}`; } });
  };
  m = modal({ title: `Reporter « ${e.title} »`, wide: true, body: h('div', { class: 'form' },
    h('p', { class: 'muted' }, 'La séance d’origine reste dans le cahier journal, marquée « reportée », avec ses supports. La progression n’est pas décalée automatiquement.'),
    cands.length ? h('div', {}, h('p', {}, `Prochains créneaux libres${e.subject ? ` de ${e.subject}` : ''} :`), h('div', { class: 'quick-list', 'data-testid': 'postpone-candidates' }, cands.map(c => h('button', { class: 'quick-item', type: 'button', onclick: () => doIt(c) },
      h('strong', {}, `${model.frDate(c.date, { weekday: 'long', day: 'numeric', month: 'long' })} · ${c.entry.start}–${c.entry.end}`), h('span', { class: 'muted' }, c.entry.title))))) : h('p', { class: 'muted' }, 'Aucun créneau libre de cette discipline dans les 4 prochaines semaines.'),
    h('h3', {}, 'Ou à une date et un horaire précis'),
    h('div', { class: 'grid-3' },
      field('Date', h('input', { type: 'date', value: custom.date, onchange: (ev) => { custom.date = ev.target.value; } })),
      field('Début', h('input', { type: 'time', value: custom.start, onchange: (ev) => { custom.start = ev.target.value; } })),
      field('Fin', h('input', { type: 'time', value: custom.end, onchange: (ev) => { custom.end = ev.target.value; } }))),
    h('button', { class: 'btn', type: 'button', onclick: () => { if (!custom.date || !custom.start || custom.end <= custom.start) { toast('Date ou horaire invalide', { kind: 'error' }); return; } doIt({ date: custom.date, start: custom.start, end: custom.end }); } }, 'Reporter à cette date')),
  actions: [{ label: 'Fermer' }] });
}

async function boardPhoto(cls, e) {
  const files = await pickFiles({ accept: 'image/*,application/pdf' });
  if (!files.length) return;
  const created = await addFiles(files, null, { tags: ['tableau'], subject: e.subject || '' });
  const cur = e.kind === 'occ' ? store.get(e.occ.id).fileIds || [] : [];
  await PL.patchEntry(e, cls, { fileIds: [...cur, ...created.map(c => c.id)] }, 'Photo du tableau ajoutée');
}

async function distributeLesson(cls, e) {
  const ls = store.all('lesson').filter(l => (l.sessionIds || []).includes(e.session.id));
  if (!ls.length) { toast('Aucune leçon liée à cette fiche (Préparer › Leçons).', { kind: 'error' }); return; }
  const sel = ls.length === 1 ? [ls[0].id] : await pickMany({ title: 'Leçon(s) distribuée(s)', items: ls.map(l => ({ id: l.id, label: `n° ${l.number} — ${l.title}` })) });
  if (!sel?.length) return;
  await store.batch(sel.map(id => ({ id, patch: { distributions: [...(store.get(id).distributions || []), { id: store.uid(), date: e.date, targets: (e.levels || []).join(', '), note: '' }] } })), `Leçon distribuée le ${model.frShort(e.date)}`);
  toast('Distribution enregistrée');
}

// ───────── Semaine
function weekView(cls, date, nav) {
  const monday = model.mondayOf(date);
  const days = model.classDays(cls).map(d => model.addDays(monday, d - 1));
  const rows = PL.materials(cls, days);
  return h('div', { class: 'page' },
    pageHeader('Cahier journal — semaine', { favKey: 'planifier/cahier', subtitle: `${cls.name} · semaine du ${model.frDate(monday)}`,
      actions: [h('button', { class: 'btn btn-primary', type: 'button', 'data-testid': 'prefill-week', onclick: () => prefillDialog(cls, monday) }, 'Préparer la semaine'),
        h('button', { class: 'btn', type: 'button', 'data-testid': 'export-journal', onclick: () => exportDialog(cls, monday) }, icon('download', 16), 'Exporter…'),
        h('button', { class: 'btn', type: 'button', 'data-testid': 'print-week', onclick: () => printDocument(printWeek(cls, monday), { orientation: 'landscape' }) }, icon('print', 16), 'Imprimer la semaine'),
        h('button', { class: 'btn', type: 'button', 'data-testid': 'print-dossier', onclick: () => printDocument(printWeekDossier(cls, monday)) }, icon('print', 16), 'Dossier de la semaine'),
        h('button', { class: 'btn', type: 'button', 'data-testid': 'clear-journal', onclick: () => clearDialog(cls, monday, 'semaine') }, 'Vider…')] }),
    subTabs(), nav,
    weekTools(cls, days),
    prepareBanner(cls, monday),
    h('div', { class: 'week', style: { gridTemplateColumns: `repeat(${days.length}, minmax(160px, 1fr))` }, 'data-testid': 'week' }, days.map(d => {
      const p = PL.dayPlan(cls, d);
      return h('div', { class: 'week-day' }, h('a', { class: 'week-title', href: `#/cahier?d=${d}` }, model.frDate(d, { weekday: 'long', day: 'numeric' })),
        !p.myDay && p.school.ok ? h('p', { class: 'muted small' }, `jour de ${cls.binome?.name || 'la binôme'}`) : null,
        p.warnings.length ? badge(`${p.warnings.length} conflit(s)`, 'warn') : null,
        p.school.ok || p.entries.length ? p.entries.filter(e => !(offHidden() && isOff(e))).map(e => {
          const a = h('a', { class: `week-entry status-${e.status} ${e.kind === 'event' ? 'is-event' : ''}`, href: `#/cahier?d=${d}`, 'data-testid': 'week-entry' },
            h('span', { class: 'week-meta' }, h('b', {}, e.allDay ? 'Journée' : e.start), e.kind === 'event' ? ' Événement' : e.subject ? ` ${e.subject}` : ''), h('span', { class: 'week-t' }, e.title), e.status !== 'prévue' ? badge(e.status, PL.OCC_STATUS[e.status]) : null);
          a.style.setProperty('--c', e.kind === 'event' ? '#7a5c8f' : model.subjectColor(e.subject));
          return a;
        }) : h('p', { class: 'muted small' }, p.school.reason));
    })),
    h('section', { class: 'card' }, h('div', { class: 'card-head' }, h('h2', {}, 'Matériel et photocopies de la semaine'),
      h('button', { class: 'btn btn-small', type: 'button', onclick: () => printDocument(printMaterials(cls, days, `Matériel et photocopies — semaine du ${model.frDate(monday)}`)) }, icon('print', 14), 'Imprimer')),
      rows.length ? h('div', { class: 'table-wrap' }, h('table', { class: 'table', 'data-testid': 'materials' }, h('thead', {}, h('tr', {}, ['Jour', 'Séance', 'À préparer', 'Exemplaires', 'Statut'].map(t => h('th', {}, t)))),
        h('tbody', {}, rows.map(r => h('tr', {}, h('td', {}, model.frDate(r.date, { weekday: 'short', day: 'numeric' })), h('td', {}, `${r.entry.start} ${r.entry.title}`), h('td', {}, r.label), h('td', {}, r.kind === 'copie' ? String(r.count) : ''),
          h('td', {}, r.kind === 'copie' ? bound({ type: 'select', value: r.status, options: ['à faire', 'imprimé', 'prêt'], onSave: (v) => PL.patchEntry(r.entry, cls, { copyStatus: { ...(r.entry.occ ? store.get(r.entry.occ.id).copyStatus : {}), [r.id]: v } }, `Photocopie : ${v}`) }) : ''))))))
        : h('p', { class: 'muted' }, 'Rien à préparer : les rubriques « À préparer », « À imprimer », « À projeter » et les photocopies des fiches programmées cette semaine apparaissent ici.')));
}

// ───────── Préparer la semaine : depuis l'EDT (fiches habituelles + progressions) ou semaine vierge
function prefillDialog(cls, date) {
  const monday = model.mondayOf(date);
  let mode = PL.isBlankWeek(cls, monday) ? 'vierge' : 'edt';
  const lastMonday = CP.lastMondayOfPeriod(cls, monday);
  let span = 'semaine', props = [], chosen = new Set();
  const asDefault = h('input', { type: 'checkbox', 'data-testid': 'week-mode-default' });
  const spanSel = h('select', { 'data-testid': 'prefill-span', 'aria-label': 'Jusqu’à', onchange: (e) => { span = e.target.value; compute(); draw(); } },
    h('option', { value: 'semaine' }, 'Cette semaine seulement'),
    lastMonday > monday ? h('option', { value: 'vacances' }, `Jusqu’aux vacances (${Math.round((Date.parse(lastMonday) - Date.parse(monday)) / 6048e5) + 1} semaines)`) : null);
  const compute = () => { props = span === 'vacances' ? CP.rangeProposals(cls, monday, lastMonday) : CP.weekProposals(cls, monday); chosen = new Set(props.map((_, i) => i)); };
  const listOf = () => props.length ? h('div', { class: 'stack' },
    h('p', { class: 'muted small' }, 'Créneaux de l’emploi du temps encore vides : la fiche habituelle du créneau (★), sinon la séance suivante de votre progression. Décochez ce que vous ne voulez pas. Ce qui est déjà rempli, fait, reporté ou annulé n’est pas touché. Tout reste modifiable ensuite.'),
    h('p', { class: 'small' }, badge(`${props.length} créneau(x) à pré-remplir`, 'info')),
    h('div', { class: 'table-wrap' }, h('table', { class: 'table', 'data-testid': 'prefill-list' }, h('tbody', {}, props.map((p, i) => h('tr', {},
      h('td', {}, h('input', { type: 'checkbox', checked: true, 'aria-label': 'Garder', onchange: (ev) => { ev.target.checked ? chosen.add(i) : chosen.delete(i); } })),
      h('td', { class: 'nowrap' }, model.frDate(p.entry.date, { weekday: 'short', day: 'numeric', month: span === 'vacances' ? 'short' : undefined }), ' ', p.entry.start),
      h('td', {}, p.entry.subject || ''),
      h('td', {}, P.sessionTitle(store.get(p.sessionId))),
      h('td', {}, badge(p.source === 'habituelle' ? '★ habituelle' : 'progression', p.source === 'habituelle' ? 'info' : 'muted'))))))))
    : h('div', { class: 'small' }, h('p', {}, 'Aucune fiche à proposer : les créneaux de l’EDT sont posés vides (matière et horaire), à compléter à la main.'), h('ul', {},
      h('li', {}, 'Fiches habituelles : dans un créneau qui a une fiche, menu « Plus » › « ★ Fiche habituelle de ce créneau » (rituels, lecture quotidienne…).'),
      h('li', {}, 'Progressions : Préparer › Progressions, lignes de la semaine reliées à une séquence ou une séance.')));
  const vierge = h('p', { class: 'small' }, 'La semaine part de zéro : l’emploi du temps n’est pas posé. Ajoutez vos activités avec « + Activité » dans la vue Jour. Les séances déjà notées cette semaine restent.');
  const zone = h('div');
  const draw = () => zone.replaceChildren(mode === 'edt' ? h('div', { class: 'stack' }, h('label', { class: 'inline small' }, 'Pré-remplir : ', spanSel), listOf()) : vierge);
  const radio = (v, label) => h('label', { class: 'inline' }, h('input', { type: 'radio', name: 'weekmode', value: v, checked: mode === v, 'data-testid': `week-mode-${v}`, onchange: () => { mode = v; draw(); } }), label);
  compute(); draw();
  modal({ title: `Préparer la semaine du ${model.frDate(monday)}`, wide: true, body: h('div', { class: 'stack' },
    h('div', { class: 'stack' }, radio('edt', 'Construire la semaine avec l’emploi du temps (et pré-remplir les fiches)'), radio('vierge', 'Partir d’une semaine vierge')),
    h('label', { class: 'inline small' }, asDefault, 'Faire de ce choix le réglage par défaut pour les semaines suivantes'),
    zone),
  actions: [{ label: 'Annuler' }, { label: 'Valider', primary: true, testid: 'prefill-apply', onClick: async () => {
    const weeks = mode === 'edt' && span === 'vacances' ? [...new Set(props.map(p => model.mondayOf(p.entry.date)).concat(monday))] : [monday];
    for (const m of weeks) await PL.setWeekMode(cls, m, mode);
    if (asDefault.checked) await store.update(cls.id, { journalMode: mode }, 'Mode par défaut du cahier journal');
    if (mode === 'edt') {
      const n = await CP.applyProposals(cls, props.filter((_, i) => chosen.has(i)));
      toast(n ? `${n} créneau(x) rempli(s). Modifiables à tout moment ; annulable.` : 'Semaine construite depuis l’emploi du temps.', { action: n ? 'Annuler' : null, onAction: () => store.undo() });
    } else toast('Semaine vierge : ajoutez vos activités avec « + Activité ».');
  } }] });
}

/** Bandeau : semaine pas encore préparée alors que des fiches peuvent être proposées. */
function prepareBanner(cls, date) {
  const monday = model.mondayOf(date);
  if (store.get(cls.id)?.weekMode?.[monday] || PL.isBlankWeek(cls, monday)) return null;
  const n = CP.weekProposals(cls, monday).length;
  if (!n) return null;
  return h('div', { class: 'banner info row wrap', 'data-testid': 'prepare-banner' },
    h('span', {}, `Semaine pas encore préparée : ${n} créneau(x) de l’emploi du temps peuvent être pré-remplis avec vos fiches habituelles et vos progressions. Vous n’aurez plus qu’à modifier.`),
    h('button', { class: 'btn btn-small btn-primary', type: 'button', 'data-testid': 'prepare-banner-go', onclick: () => prefillDialog(cls, monday) }, 'Préparer maintenant'));
}

function detailToggle() {
  const on = JD.isDetailed();
  return h('div', { class: 'seg seg-inline', role: 'group', 'aria-label': 'Affichage' }, [[true, 'Détaillé'], [false, 'Compact']].map(([v, l]) =>
    h('button', { type: 'button', class: on === v ? 'on' : '', 'data-testid': `journal-${v ? 'detail' : 'compact'}`, onclick: () => { JD.setDetailed(v); rerender(); } }, l)));
}

// ───────── Vider : un jour, une semaine, un mois, une période ou des dates choisies (annulable)
export function journalToClear(cls, a, b, { planned = true, adhoc = true, done = false } = {}) {
  return store.all('occurrence').filter(o => o.classId === cls.id && o.date >= a && o.date <= b && (
    (['faite', 'partielle'].includes(o.status) ? done : (o.slotId || o.interventionId ? planned : adhoc))));
}
function clearDialog(cls, date, initial = 'jour') {
  const kind = h('select', { 'data-testid': 'clear-kind' }, [['jour', 'Le jour affiché'], ['semaine', 'La semaine'], ['mois', 'Le mois'], ['periode', 'La période'], ['dates', 'Des dates choisies']].map(([v, l]) => h('option', { value: v, selected: v === initial }, l)));
  const from = h('input', { type: 'date', value: date, 'aria-label': 'Du', 'data-testid': 'clear-from' }), to = h('input', { type: 'date', value: model.addDays(date, 6), 'aria-label': 'Au', 'data-testid': 'clear-to' });
  const datesRow = h('div', { class: 'row', hidden: true }, 'Du', from, 'au', to);
  const box = (label, checked, testid) => { const i = h('input', { type: 'checkbox', checked, 'data-testid': testid }); return [i, h('label', { class: 'inline' }, i, label)]; };
  const [planned, plannedL] = box('Les fiches placées dans les créneaux de l’emploi du temps (les créneaux redeviennent vides)', true, 'clear-planned');
  const [adhoc, adhocL] = box('Les activités ajoutées à la main', true, 'clear-adhoc');
  const [done, doneL] = box('Aussi les séances déjà marquées faites ou partielles (leur trace sera perdue)', false, 'clear-done');
  const [blank, blankL] = box('Ne plus poser l’emploi du temps sur ces semaines (semaines vierges)', false, 'clear-blank');
  const info = h('p', { class: 'small', 'data-testid': 'clear-info' });
  const range = () => CP.rangeOf(kind.value, date, cls, from.value, to.value);
  const upd = () => { datesRow.hidden = kind.value !== 'dates'; const [a, b] = range(); const n = journalToClear(cls, a, b, { planned: planned.checked, adhoc: adhoc.checked, done: done.checked }).length;
    info.textContent = `Du ${model.frShort(a)} au ${model.frShort(b)} : ${n} élément(s) retiré(s) du cahier journal. Les fiches de séance elles-mêmes ne sont pas supprimées. Annulable.`; };
  [kind, from, to, planned, adhoc, done].forEach(x => x.addEventListener('change', upd)); upd();
  modal({ title: 'Vider le cahier journal', body: h('div', { class: 'form' }, field('Période', kind), datesRow, plannedL, adhocL, doneL, blankL, info),
    actions: [{ label: 'Annuler' }, { label: 'Vider', danger: true, testid: 'clear-go', onClick: async () => {
      const [a, b] = range();
      const list = journalToClear(cls, a, b, { planned: planned.checked, adhoc: adhoc.checked, done: done.checked });
      const at = new Date().toISOString();
      const items = list.map(o => ({ id: o.id, patch: { deletedAt: at } }));
      if (blank.checked) { const wm = { ...(store.get(cls.id).weekMode || {}) }; for (let m = model.mondayOf(a); m <= b; m = model.addDays(m, 7)) wm[m] = 'vierge'; items.push({ id: cls.id, patch: { weekMode: wm } }); }
      if (!items.length) { toast('Rien à vider sur cette période.'); return; }
      await store.batch(items, `Cahier journal vidé du ${model.frShort(a)} au ${model.frShort(b)}`);
      toast(`${list.length} élément(s) retiré(s).`, { action: 'Annuler', onAction: () => store.undo(), timeout: 12000 });
    } }] });
}

// ───────── Exporter : jour, semaine, mois, période, année ou dates choisies
function exportDialog(cls, date) {
  const kind = h('select', { 'data-testid': 'export-kind' }, [['jour', 'Le jour affiché'], ['semaine', 'La semaine'], ['mois', 'Le mois'], ['periode', 'La période (entre deux vacances)'], ['annee', 'Toute l’année'], ['dates', 'Des dates choisies']].map(([v, l]) => h('option', { value: v, selected: v === 'semaine' }, l)));
  const from = h('input', { type: 'date', value: date, 'aria-label': 'Du' }), to = h('input', { type: 'date', value: model.addDays(date, 6), 'aria-label': 'Au' });
  const datesRow = h('div', { class: 'row', hidden: true }, 'Du', from, 'au', to);
  const format = h('select', { 'data-testid': 'export-format' }, [['detail', 'Détaillé : une page par jour (PDF / impression)'], ['semaines', 'Compact : une page par semaine (PDF / impression)'], ['csv', 'Tableau (CSV, pour Excel ou LibreOffice)']].map(([v, l]) => h('option', { value: v }, l)));
  const info = h('p', { class: 'muted small', 'data-testid': 'export-info' });
  const allGroups = [...new Set(store.all('occurrence').filter(o => o.classId === cls.id && o.group && o.group !== cls.name).map(o => o.group))].sort();
  const hideBox = allGroups.length ? h('input', { type: 'checkbox', 'data-testid': 'export-hide-groups' }) : null;
  const upd = () => { datesRow.hidden = kind.value !== 'dates'; const [a, b] = CP.rangeOf(kind.value, date, cls, from.value, to.value); const n = CP.schoolDaysBetween(cls, a, b).length; info.textContent = `Du ${model.frShort(a)} au ${model.frShort(b)} : ${n} jour(s) de classe.${n > 40 && format.value === 'detail' ? ' Document long : préférez « Compact » ou « Tableau ».' : ''}`; };
  [kind, from, to, format].forEach(x => x.addEventListener('change', upd)); upd();
  modal({ title: 'Exporter le cahier journal', body: h('div', { class: 'form' }, field('Période', kind), datesRow, field('Format', format), info,
    hideBox ? h('label', { class: 'inline' }, hideBox, `Masquer les créneaux des autres classes (${allGroups.join(', ')})`) : null,
    h('p', { class: 'muted small' }, 'Pour un PDF : choisissez « Enregistrer au format PDF » dans la fenêtre d’impression.')),
  actions: [{ label: 'Annuler' }, { label: 'Exporter', primary: true, testid: 'export-go', onClick: () => {
    const [a, b] = CP.rangeOf(kind.value, date, cls, from.value, to.value);
    if (b < a) { toast('La date de fin précède la date de début.', { kind: 'error' }); return false; }
    const days = CP.schoolDaysBetween(cls, a, b);
    if (!days.length) { toast('Aucun jour de classe sur ces dates.', { kind: 'error' }); return false; }
    const opts = { hide: new Set(hideBox?.checked ? allGroups : []) };
    if (format.value === 'csv') { download(`cahier-journal-${a}-${b}.csv`, CP.csvOf(cls, days), 'text/csv;charset=utf-8'); return; }
    if (format.value === 'detail') { printDocument(h('div', {}, days.map((d, i) => h('div', { class: i ? 'page-break' : '' }, printDay(cls, d, opts))))); return; }
    const mondays = [...new Set(days.map(d => model.mondayOf(d)))];
    printDocument(h('div', {}, mondays.map((m, i) => h('div', { class: i ? 'page-break' : '' }, printWeek(cls, m, opts)))), { orientation: 'landscape' });
  } }] });
}
