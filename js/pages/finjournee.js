// Fin de journée en 2 minutes : séances faites (d'un coup, sauf exceptions), devoirs donnés,
// mot pour la binôme (transmission préremplie), réflexion PES. Tout va au cahier journal et aux transmissions.
import * as store from '../store.js';
import * as model from '../model.js';
import * as P from '../pedago.js';
import * as PL from '../planning.js';
import * as O from '../orga.js';
import { h, toast } from '../ui.js';
import { pageHeader, subTabs, needClass } from '../components.js';
import { homeworkDialog } from './devoirs.js';
import { suggestions } from './transmissions.js';
import { REFLEXION } from './cahier.js';

/** Moments du jour à boucler : séances et créneaux d'enseignement (pas les événements d'agenda). */
export function dayEntries(cls, date) {
  return PL.dayPlan(cls, date).entries.filter(e => (e.kind === 'occ' || e.kind === 'slot') && e.status !== 'annulée' && (e.session || e.title));
}
let note = ''; let reflId = ''; let lastDate = '';
export function render({ query, rerender }) {
  const cls = model.currentClass(); const miss = needClass();
  if (miss) return h('div', { class: 'page' }, pageHeader('Fin de journée'), subTabs(), miss);
  const date = /^\d{4}-\d{2}-\d{2}$/.test(query?.d || '') ? query.d : model.todayIso();
  if (date !== lastDate) { note = ''; reflId = ''; lastDate = date; }
  const list = dayEntries(cls, date);
  const todo = list.filter(e => e.status === 'prévue');
  const hw = P.ofClass('homework', cls.id).filter(x => x.givenDate === date && !x.deletedAt);
  const ho = O.handovers(cls.id).find(x => x.date === date && x.from === 'moi');
  const binome = model.hasBinome(cls), pes = model.isPES();
  const done = list.filter(e => ['faite', 'partielle', 'reportée'].includes(e.status));
  const reflOcc = list.filter(e => e.occ && ['faite', 'partielle'].includes(e.status));
  const ref = reflOcc.find(e => e.occ.id === reflId) || reflOcc[0] || null;
  const steps = [!todo.length, true, !binome || !!ho, !pes || !!(ref?.occ?.reflexion && Object.values(ref.occ.reflexion).some(Boolean))];
  const set = async (e, st) => { await PL.setStatus(e, cls, e.status === st ? 'prévue' : st); rerender(); };
  return h('div', { class: 'page', 'data-testid': 'fin-journee' },
    pageHeader('Fin de journée', { favKey: 'aujourdhui/fin-journee', subtitle: `${cls.name} · ${model.frDate(date, { weekday: 'long', day: 'numeric', month: 'long' })} · 2 minutes, et la journée est bouclée` }),
    subTabs(),
    h('section', { class: 'card', 'data-testid': 'fj-seances' },
      h('div', { class: 'card-head' }, h('h2', {}, `1. Séances ${steps[0] ? '✓' : `(${todo.length} à cocher)`}`),
        todo.length ? h('button', { class: 'btn btn-primary', type: 'button', 'data-testid': 'fj-all-done', onclick: async () => {
          for (const e of todo) await PL.setStatus(e, cls, 'faite');
          toast(`${todo.length} séance(s) marquée(s) faite(s)`, { action: 'Annuler', onAction: async () => { for (let i = 0; i < todo.length; i++) await store.undo(); } }); rerender();
        } }, `Tout est fait (${todo.length})`) : null),
      list.length ? h('ul', { class: 'plain fj-list' }, list.map(e => h('li', { class: 'fj-item', 'data-testid': 'fj-item' },
        h('span', { class: 'fj-when' }, e.start), h('span', { class: 'fj-title', style: { borderColor: model.subjectColor(e.subject) } }, e.title, e.subject && e.subject !== e.title ? h('span', { class: 'small muted' }, ` · ${e.subject}`) : null),
        h('span', { class: 'seg' }, [['faite', 'Faite'], ['partielle', 'Partielle']].map(([st, l]) => h('button', { type: 'button', class: e.status === st ? 'on' : '', 'data-testid': `fj-${st}`, onclick: () => set(e, st) }, l)),
          h('a', { class: 'btn btn-small', href: `#/cahier?d=${date}`, title: 'Reporter ou décaler depuis le cahier journal' }, 'Pas faite…'))))) : h('p', { class: 'muted' }, 'Rien au cahier journal ce jour-là.')),
    h('section', { class: 'card', 'data-testid': 'fj-devoirs' },
      h('div', { class: 'card-head' }, h('h2', {}, `2. Devoirs donnés${hw.length ? ` (${hw.length})` : ''}`),
        h('button', { class: 'btn btn-small', type: 'button', 'data-testid': 'fj-hw-add', onclick: () => homeworkDialog(cls, { givenDate: date }) }, 'Ajouter un devoir')),
      hw.length ? h('ul', { class: 'plain small' }, hw.map(x => h('li', {}, `${x.subject ? x.subject + ' — ' : ''}${x.title} (pour le ${model.frShort(x.dueDate)})`))) : h('p', { class: 'small muted' }, 'Aucun devoir noté aujourd’hui. Rien à faire si vous n’en avez pas donné.')),
    binome ? h('section', { class: 'card', 'data-testid': 'fj-binome' },
      h('h2', {}, `3. Pour ${cls.binome?.name || 'ma binôme'} ${ho ? '✓' : ''}`),
      ho ? h('p', { class: 'small' }, `Transmission du jour créée (${(ho.items || []).length} ligne(s)). `, h('a', { href: '#/transmissions' }, 'La relire ou l’imprimer'))
        : [h('p', { class: 'small muted' }, `Préremplie avec les séances, les devoirs et l’appel du jour${done.length ? ` (${done.length} séance(s) bouclée(s))` : ''}. Ajoutez un mot si besoin.`),
          h('textarea', { rows: 2, 'data-testid': 'fj-note', placeholder: 'Un mot pour demain (facultatif)', oninput: (ev) => { note = ev.target.value; } }, note),
          h('button', { class: 'btn btn-primary', type: 'button', 'data-testid': 'fj-handover', onclick: async () => {
            const items = [...suggestions(cls, date), ...(note.trim() ? [{ kind: 'information', text: note.trim() }] : [])];
            await store.create('handover', { classId: cls.id, date, from: 'moi', items, readAt: null, readBy: '', reply: '' }, 'Transmission créée');
            note = ''; toast('Transmission créée', { action: 'Voir', onAction: () => { location.hash = '#/transmissions'; } }); rerender();
          } }, 'Créer la transmission')]) : null,
    pes ? h('section', { class: 'card fj-pes', 'data-testid': 'fj-pes' },
      h('h2', {}, `${binome ? 4 : 3}. Réflexion PES (facultatif)`),
      ref ? [h('label', {}, 'Séance', h('select', { 'data-testid': 'fj-refl-occ', onchange: (ev) => { reflId = ev.target.value; rerender(); } },
          reflOcc.map(e => h('option', { value: e.occ.id, selected: e.occ.id === ref.occ.id }, `${e.start} · ${e.title}`)))),
        REFLEXION.map(([k, l]) => h('label', {}, l, h('textarea', { rows: 2, 'data-testid': `fj-refl-${k}`, onchange: (ev) => store.update(ref.occ.id, { reflexion: { ...(store.get(ref.occ.id).reflexion || {}), [k]: ev.target.value } }, 'Réflexion PES', { quiet: true }) }, ref.occ.reflexion?.[k] || '')))]
        : h('p', { class: 'small muted' }, 'Marquez d’abord une séance faite.')) : null,
    h('p', { class: 'fj-end', 'data-testid': 'fj-status' }, steps.every(Boolean) ? '♡ Journée bouclée. Bonne soirée !' : 'Il reste une étape ou deux : rien n’est obligatoire.'));
}
