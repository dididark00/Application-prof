// « Cette semaine en classe » : un petit mot aux familles rédigé d'après le cahier journal (séances faites)
// et l'agenda de la semaine suivante. On relit, on corrige, on copie dans le cahier de liaison ou l'ENT.
import * as store from '../store.js';
import * as model from '../model.js';
import * as PL from '../planning.js';
import { h, toast } from '../ui.js';
import { pageHeader, subTabs, needClass } from '../components.js';

const SKIP = /r[ée]cr|rituel|accueil|appel|pause|cantine/i;
/** Ce qui a été fait cette semaine, par discipline (titres de séquence de préférence, sans doublon). */
export function weekDone(cls, monday) {
  const to = model.addDays(monday, 6); const by = new Map();
  for (const o of store.all('occurrence').filter(x => x.classId === cls.id && !x.deletedAt && x.date >= monday && x.date <= to && ['faite', 'partielle'].includes(x.status)).sort((a, b) => `${a.date}${a.start}`.localeCompare(`${b.date}${b.start}`))) {
    const t = (o.snapshot?.sequenceTitle || o.snapshot?.title || o.title || '').trim(); const sub = o.subject || 'Autre';
    if (!t || SKIP.test(`${t} ${sub}`)) continue;
    if (!by.has(sub)) by.set(sub, []);
    const l = by.get(sub); if (!l.some(x => x.toLowerCase() === t.toLowerCase())) l.push(t);
  }
  return by;
}
export function weekLetter(cls, monday) {
  const done = weekDone(cls, monday);
  const next = model.addDays(monday, 7);
  const events = Array.from({ length: 5 }, (_, i) => model.addDays(next, i)).flatMap(d => PL.eventsOn(d, { classId: cls.id, includePersonal: false }).map(e => ({ d, e })))
    .filter((x, i, a) => a.findIndex(y => y.e.id === x.e.id) === i);
  const name = store.getSettings().userName || '';
  const lines = ['Bonjour,', '', 'Cette semaine en classe :'];
  if (done.size) for (const [sub, l] of done) lines.push(`• ${sub} : ${l.join(', ')}.`);
  else lines.push('• (rien de marqué « fait » au cahier journal cette semaine)');
  if (events.length) { lines.push('', 'La semaine prochaine :'); for (const { d, e } of events) lines.push(`• ${model.frDate(d, { weekday: 'long', day: 'numeric', month: 'long' })} : ${e.title}${e.start ? ` (${e.start})` : ''}.`); }
  lines.push('', 'Bonne fin de semaine,', name || 'La maîtresse');
  return lines.join('\n');
}

const drafts = {};
export function render({ query, rerender }) {
  const cls = model.currentClass(); const miss = needClass();
  if (miss) return h('div', { class: 'page' }, pageHeader('Cette semaine en classe'), subTabs(), miss);
  const monday = /^\d{4}-\d{2}-\d{2}$/.test(query?.w || '') ? model.mondayOf(query.w) : model.mondayOf(model.todayIso());
  const key = `${cls.id}|${monday}`; const saved = store.all('weekletter').find(x => x.classId === cls.id && x.week === monday && !x.deletedAt);
  const text = drafts[key] ?? saved?.text ?? weekLetter(cls, monday);
  const ta = h('textarea', { rows: 14, 'data-testid': 'wl-text', oninput: (e) => { drafts[key] = e.target.value; } }, text);
  const nav = (n) => { location.hash = `#/mot-familles?w=${model.addDays(monday, 7 * n)}`; };
  return h('div', { class: 'page' },
    pageHeader('Cette semaine en classe', { favKey: 'familles/mot-familles', subtitle: `${cls.name} · semaine du ${model.frDate(monday, { day: 'numeric', month: 'long' })} · rédigé d’après le cahier journal et l’agenda, à relire` }),
    subTabs(),
    h('div', { class: 'row' }, h('button', { class: 'btn btn-small', type: 'button', onclick: () => nav(-1) }, '← Semaine précédente'), h('button', { class: 'btn btn-small', type: 'button', onclick: () => nav(1) }, 'Semaine suivante →')),
    h('section', { class: 'card' }, ta,
      h('div', { class: 'row wrap' },
        h('button', { class: 'btn btn-primary', type: 'button', 'data-testid': 'wl-copy', onclick: async () => {
          try { await navigator.clipboard.writeText(ta.value); toast('Texte copié : collez-le dans le cahier de liaison numérique ou l’ENT'); } catch { ta.select(); toast('Sélectionné : faites Copier', { kind: 'error' }); }
        } }, 'Copier le texte'),
        h('button', { class: 'btn', type: 'button', 'data-testid': 'wl-save', onclick: async () => {
          if (saved) await store.update(saved.id, { text: ta.value }, 'Mot aux familles'); else await store.create('weekletter', { classId: cls.id, week: monday, text: ta.value }, 'Mot aux familles');
          delete drafts[key]; toast('Gardé'); rerender();
        } }, 'Garder ma version'),
        h('button', { class: 'btn', type: 'button', 'data-testid': 'wl-regen', onclick: () => { delete drafts[key]; ta.value = weekLetter(cls, monday); } }, 'Refaire depuis le cahier journal')),
      h('p', { class: 'small muted' }, 'Rien n’est envoyé par l’appli : vous copiez le texte là où vous écrivez aux familles. Les rituels et récréations ne sont pas repris.')));
}
