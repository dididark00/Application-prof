// Comptines et chants (anglais surtout) : paroles à afficher en grand, enregistrements faits sur l'appareil.
// Les comptines proposées sont du domaine public (XVIIIe–XIXe siècles, traditionnelles) ; pour les autres chansons,
// on tape soi-même ses paroles et on enregistre sa voix (les paroles d'une chanson protégée ne sont pas fournies).
import * as store from '../store.js';
import { h, icon, toast, emptyState, confirmDialog } from '../ui.js';
import { pageHeader, subTabs } from '../components.js';
import { memoBlock } from '../memo.js';

export const DOMAINE_PUBLIC = [
  { title: 'Twinkle, Twinkle, Little Star', source: 'Jane Taylor, 1806 — domaine public', lyrics: 'Twinkle, twinkle, little star,\nHow I wonder what you are!\nUp above the world so high,\nLike a diamond in the sky.\nTwinkle, twinkle, little star,\nHow I wonder what you are!' },
  { title: 'Row, Row, Row Your Boat', source: 'Traditionnel, publié en 1852 — domaine public', lyrics: 'Row, row, row your boat,\nGently down the stream.\nMerrily, merrily, merrily, merrily,\nLife is but a dream.' },
  { title: 'London Bridge Is Falling Down', source: 'Traditionnel (XVIIIe siècle) — domaine public', lyrics: 'London Bridge is falling down,\nFalling down, falling down.\nLondon Bridge is falling down,\nMy fair lady.' },
  { title: 'Old MacDonald Had a Farm', source: 'Traditionnel, publié en 1917 — domaine public', lyrics: 'Old MacDonald had a farm,\nE-I-E-I-O.\nAnd on that farm he had a cow,\nE-I-E-I-O.\nWith a moo moo here and a moo moo there,\nHere a moo, there a moo, everywhere a moo moo.\nOld MacDonald had a farm,\nE-I-E-I-O.' },
];
export const songs = () => store.all('song').filter(s => !s.deletedAt).sort((a, b) => (a.title || '').localeCompare(b.title || ''));

export function render({ params, rerender }) {
  if (params[0]) return detail(params[0], rerender);
  const list = songs();
  const missing = DOMAINE_PUBLIC.filter(d => !list.some(s => s.title === d.title));
  return h('div', { class: 'page' },
    pageHeader('Comptines et chants', { favKey: 'preparer/comptines', subtitle: `${list.length} comptine(s)`,
      actions: [h('button', { class: 'btn btn-primary', type: 'button', 'data-testid': 'song-new', onclick: async () => {
        const s = await store.create('song', { title: 'Nouvelle comptine', lang: 'en', lyrics: '', source: '', memos: [] }, 'Nouvelle comptine'); location.hash = `#/comptines/${s.id}`; } }, icon('plus', 16), 'Nouvelle comptine'),
        missing.length ? h('button', { class: 'btn', type: 'button', 'data-testid': 'song-pd', onclick: async () => {
          for (const d of missing) await store.create('song', { ...d, lang: 'en', memos: [] }, `Comptine « ${d.title} »`);
          toast(`${missing.length} comptine(s) du domaine public ajoutée(s)`); rerender(); } }, 'Ajouter 4 comptines du domaine public') : null] }),
    subTabs(),
    list.length ? h('div', { class: 'grid-2' }, list.map(s => h('a', { class: 'card link-card', href: `#/comptines/${s.id}`, 'data-testid': 'song-card' },
      h('strong', {}, s.title), h('p', { class: 'muted small' }, [(s.lyrics || '').split('\n')[0], (s.memos || []).length ? `🎙️ ${s.memos.length}` : ''].filter(Boolean).join(' · ')))))
      : emptyState('Aucune comptine', 'Ajoutez les comptines du domaine public proposées, ou tapez les paroles de vos chansons et enregistrez-vous.'),
    h('p', { class: 'small muted' }, 'Les paroles des chansons récentes sont protégées : Neko ne les fournit pas, mais vous pouvez taper celles que vous utilisez en classe pour les afficher.'));
}

function detail(id, rerender) {
  const s = store.get(id);
  if (!s || s.deletedAt) return h('div', { class: 'page' }, pageHeader('Comptine introuvable'), h('a', { href: '#/comptines' }, '← Comptines'));
  const save = (patch, label) => store.update(s.id, patch, label, { quiet: true });
  return h('div', { class: 'page' },
    pageHeader(s.title, { actions: [
      h('button', { class: 'btn btn-primary', type: 'button', 'data-testid': 'song-big', onclick: () => showBig(store.get(s.id)) }, 'Afficher en grand'),
      h('button', { class: 'btn', type: 'button', onclick: async () => { if (await confirmDialog('Supprimer cette comptine ?', 'Elle ira dans la corbeille.')) { await store.remove(s.id, 'Comptine supprimée'); location.hash = '#/comptines'; } } }, 'Supprimer')] }),
    h('p', {}, h('a', { href: '#/comptines', class: 'back' }, '← Comptines et chants')),
    h('section', { class: 'card form' },
      h('label', {}, 'Titre', h('input', { value: s.title, 'data-testid': 'song-title', onchange: (e) => save({ title: e.target.value.trim() || s.title }, 'Titre de la comptine') })),
      h('label', {}, 'Paroles (une ligne par vers)', h('textarea', { rows: 10, lang: s.lang || 'en', 'data-testid': 'song-lyrics', onchange: (e) => save({ lyrics: e.target.value }, 'Paroles') }, s.lyrics || '')),
      h('label', {}, 'Source', h('input', { value: s.source || '', placeholder: 'ex. traditionnel, domaine public / ma version', onchange: (e) => save({ source: e.target.value }, 'Source') }))),
    h('section', { class: 'card' }, h('h2', {}, 'Enregistrements'),
      memoBlock({ get: () => store.get(s.id)?.memos, save: (memos) => store.update(s.id, { memos }, 'Enregistrement', { quiet: true }), testid: 'song-memo' })));
}

/** Paroles en très grand, pour la classe (plein écran ; Échap pour sortir). */
export function showBig(s) {
  const close = () => { ov.remove(); document.removeEventListener('keydown', onKey); removeEventListener('hashchange', close); if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {}); };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  const ov = h('div', { class: 'big-overlay', 'data-testid': 'song-overlay', role: 'dialog', 'aria-label': s.title },
    h('button', { class: 'btn big-close', type: 'button', onclick: close }, 'Fermer'),
    h('h1', { class: 'big-title' }, s.title),
    h('div', { class: 'big-lyrics', lang: s.lang || 'en' }, (s.lyrics || '').split('\n').map(l => h('p', {}, l || ' '))));
  document.body.append(ov); document.addEventListener('keydown', onKey); addEventListener('hashchange', close);
  ov.requestFullscreen?.().catch(() => {});
  document.addEventListener('fullscreenchange', function f() { if (!document.fullscreenElement && document.body.contains(ov)) { document.removeEventListener('fullscreenchange', f); close(); } });
}
