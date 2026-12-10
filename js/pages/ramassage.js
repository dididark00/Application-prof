// Cahiers ramassés et travaux rendus : une liste à cocher par élève. Ceux qui manquent reviennent le lendemain
// sur « Aujourd'hui » ; après plusieurs oublis récents, un petit mot aux parents est prêt à copier.
import * as store from '../store.js';
import * as model from '../model.js';
import { h, toast, modal } from '../ui.js';
import { pageHeader, subTabs, needClass } from '../components.js';

export const collectionsOf = (cls) => store.all('collect').filter(c => c.classId === cls.id && !c.deletedAt).sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.createdAt || '').localeCompare(a.createdAt || ''));
const students = (cls, date) => model.studentsOfClass(cls.id, { date }).map(x => x.student);
export const missingOf = (cls, c) => students(cls, c.date).filter(s => !(c.got || []).includes(s.id) && !(c.excused || []).includes(s.id));
/** Oublis des 14 derniers jours, par élève. */
export function forgetful(cls, date = model.todayIso()) {
  const from = model.addDays(date, -14); const n = new Map();
  for (const c of collectionsOf(cls).filter(c => c.date >= from && c.date <= date)) for (const s of missingOf(cls, c)) n.set(s.id, [...(n.get(s.id) || []), c]);
  return n;
}
export function parentNote(s, list) {
  return `Bonjour,\n\nCes derniers jours, ${s.firstName} n’a pas rapporté : ${list.map(c => `${c.label} (${model.frDate(c.date, { weekday: 'long', day: 'numeric' })})`).join(', ')}.\nPourriez-vous l’aider à vérifier son cartable le soir ? Merci beaucoup.\n\nBien cordialement,\n${store.getSettings().userName || 'La maîtresse'}`;
}
/** Carte « Aujourd'hui » : ce qui manque encore des ramassages précédents. */
export function collectCard(cls, date) {
  const open = collectionsOf(cls).filter(c => c.date < date && !c.closed && missingOf(cls, c).length);
  if (!open.length) return null;
  return h('section', { class: 'card', 'data-testid': 'today-collect' },
    h('div', { class: 'card-head' }, h('h2', {}, '📚 À récupérer'), h('a', { class: 'btn btn-small', href: '#/ramassage' }, 'Ouvrir')),
    h('ul', { class: 'plain small' }, open.slice(0, 4).map(c => h('li', {}, h('strong', {}, c.label), ` : ${missingOf(cls, c).map(s => s.firstName).join(', ')}`))));
}

export function render({ rerender }) {
  const cls = model.currentClass(); const miss = needClass();
  if (miss) return h('div', { class: 'page' }, pageHeader('Cahiers ramassés'), subTabs(), miss);
  const list = collectionsOf(cls); const fg = forgetful(cls);
  const label = h('input', { placeholder: 'Ex. cahier du jour, poésie, coupon sortie', 'data-testid': 'col-label', list: 'col-labels' });
  const toggle = async (c, s, key) => { const cur = new Set(c[key] || []); cur.has(s.id) ? cur.delete(s.id) : cur.add(s.id); await store.update(c.id, { [key]: [...cur] }, `${c.label} : ${s.firstName}`, { quiet: true }); rerender(); };
  return h('div', { class: 'page' },
    pageHeader('Cahiers ramassés et travaux rendus', { favKey: 'classe/ramassage', subtitle: `${cls.name} · cochez qui a rendu ; ceux qui manquent reviennent le lendemain sur « Aujourd’hui »` }),
    subTabs(),
    h('section', { class: 'card' }, h('div', { class: 'row wrap' }, label,
      h('datalist', { id: 'col-labels' }, [...new Set(list.map(c => c.label))].slice(0, 12).map(l => h('option', { value: l }))),
      h('button', { class: 'btn btn-primary', type: 'button', 'data-testid': 'col-new', onclick: async () => {
        if (!label.value.trim()) { label.focus(); return; }
        await store.create('collect', { classId: cls.id, label: label.value.trim(), date: model.todayIso(), got: [], excused: [], closed: false }, 'Ramassage'); rerender();
      } }, 'Nouveau ramassage'))),
    [...fg].filter(([, l]) => l.length >= 2).length ? h('section', { class: 'card', 'data-testid': 'col-forgetful' }, h('h2', {}, 'Oublis répétés (14 derniers jours)'),
      h('ul', { class: 'plain' }, [...fg].filter(([, l]) => l.length >= 2).map(([id, l]) => { const s = store.get(id); return h('li', { class: 'row wrap' }, `${s.firstName} : ${l.length} oubli(s)`,
        h('button', { class: 'btn btn-small', type: 'button', 'data-testid': 'col-note', onclick: () => modal({ title: `Mot aux parents de ${s.firstName}`, body: h('textarea', { rows: 9, 'data-testid': 'col-note-text', style: { width: '100%' } }, parentNote(s, l)),
          actions: [{ label: 'Fermer' }, { label: 'Copier', primary: true, onClick: async (e) => { try { await navigator.clipboard.writeText(document.querySelector('[data-testid=col-note-text]').value); toast('Copié'); } catch { toast('Copie impossible : sélectionnez le texte', { kind: 'error' }); return false; } } }] }) }, 'Mot aux parents')); }))) : null,
    list.length ? list.slice(0, 12).map(c => { const st = students(cls, c.date); const m = missingOf(cls, c);
      return h('section', { class: 'card', 'data-testid': 'col-card' },
        h('div', { class: 'card-head' }, h('h2', {}, `${c.label} · ${model.frShort(c.date)}`), h('span', { class: m.length ? 'badge warn' : 'badge ok', 'data-testid': 'col-count' }, m.length ? `${m.length} manquant(s)` : 'complet ✓')),
        h('div', { class: 'col-grid' }, st.map(s => { const got = (c.got || []).includes(s.id), exc = (c.excused || []).includes(s.id);
          return h('button', { type: 'button', class: `col-st${got ? ' got' : exc ? ' exc' : ''}`, 'data-testid': 'col-st', title: got ? 'Rendu' : exc ? 'Dispensé·e' : 'Pas encore rendu', onclick: () => toggle(c, s, 'got'),
            oncontextmenu: (e) => { e.preventDefault(); toggle(c, s, 'excused'); } }, got ? '✓ ' : exc ? '– ' : '', s.firstName); })),
        h('div', { class: 'row wrap' },
          h('button', { class: 'btn btn-small', type: 'button', 'data-testid': 'col-all', onclick: async () => { await store.update(c.id, { got: st.map(s => s.id).filter(id => !(c.excused || []).includes(id)) }, `${c.label} : tout rendu`); rerender(); } }, 'Tout le monde a rendu'),
          h('button', { class: 'btn btn-small', type: 'button', onclick: async () => { await store.update(c.id, { closed: !c.closed }, c.closed ? 'Ramassage rouvert' : 'Ramassage clos'); rerender(); } }, c.closed ? 'Rouvrir' : 'Ne plus rappeler'),
          h('button', { class: 'btn btn-link small', type: 'button', onclick: () => store.remove(c.id, 'Ramassage supprimé') }, 'supprimer')),
        h('p', { class: 'small muted' }, 'Toucher un prénom : rendu / pas rendu. Appui long ou clic droit : dispensé·e (absent, PAI…).'));
    }) : h('p', { class: 'muted' }, 'Aucun ramassage pour l’instant.'));
}
