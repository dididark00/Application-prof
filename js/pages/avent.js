// Calendrier de l'Avent de la classe : 24 cases, une à ouvrir chaque jour de décembre (défi, énigme, mot d'anglais…).
// Contenu modifiable ; cases ouvertes mémorisées pour l'année. En décembre, les cases des jours à venir restent fermées.
import * as store from '../store.js';
import * as model from '../model.js';
import { h, toast, modal } from '../ui.js';
import { pageHeader, subTabs } from '../components.js';

export const AVENT_DEFAUT = [
  'Défi : dire bonjour dans trois langues différentes.', 'Mot d’anglais : snow ❄️ (la neige)', 'Énigme : je suis blanche, je tombe du ciel et je fonds au soleil. Qui suis-je ? (la neige)',
  'Défi : faire un compliment à son voisin ou sa voisine.', 'Mot d’anglais : star ⭐ (l’étoile)', 'Énigme : qu’est-ce qui a des dents mais ne mord jamais ? (un peigne)',
  'Défi calcul : 25 + 25 + 25 + 25 = ?', 'Mot d’anglais : gift 🎁 (le cadeau)', 'Défi : mimer un animal de l’hiver, la classe devine.',
  'Énigme : je commence la nuit et je finis le matin. Qui suis-je ? (la lettre N)', 'Mot d’anglais : candle 🕯️ (la bougie)', 'Défi : chanter une comptine tous ensemble.',
  'Défi : trouver cinq mots qui riment avec « hiver ».', 'Mot d’anglais : tree 🌲 (l’arbre, le sapin)', 'Énigme : qu’est-ce qui monte et descend sans bouger ? (l’escalier)',
  'Défi calcul : combien de jours du 16 au 25 décembre ? (9)', 'Mot d’anglais : reindeer 🦌 (le renne)', 'Défi : dessiner un flocon en une minute.',
  'Mot d’anglais : Happy holidays! ✨ (bonnes fêtes)', 'Défi : écrire un petit mot gentil pour quelqu’un de l’école.', 'Énigme : plus je sèche, plus je suis mouillée. Qui suis-je ? (la serviette)',
  'Mot d’anglais : snowman ⛄ (le bonhomme de neige)', 'Défi : raconter son meilleur souvenir de l’année.', 'Bonnes vacances à toutes et à tous ! 🎉',
];
const yearKey = (today = model.todayIso()) => String(Number(today.slice(5, 7)) >= 8 ? today.slice(0, 4) : Number(today.slice(0, 4)) - 1);
export function aventState(today = model.todayIso()) {
  const a = store.getSettings().avent || {};
  return { items: Array.isArray(a.items) && a.items.length === 24 ? a.items : AVENT_DEFAUT, opened: a.opened?.[yearKey(today)] || [] };
}
/** Une case peut s'ouvrir : en décembre, seulement jusqu'au jour d'aujourd'hui ; le reste de l'année, toutes (pour préparer). */
export function canOpen(day, today = model.todayIso()) { return today.slice(5, 7) !== '12' || day <= Number(today.slice(8, 10)); }
async function saveAvent(patch) { await store.setSettings({ avent: { ...(store.getSettings().avent || {}), ...patch } }); }

export function render({ rerender }) {
  const today = model.todayIso(); const st = aventState(today); const yk = yearKey(today);
  const open = async (d) => {
    if (!canOpen(d, today)) { toast(`Patience : la case ${d} s’ouvrira le ${d} décembre`); return; }
    const cur = store.getSettings().avent?.opened || {};
    if (!st.opened.includes(d)) await saveAvent({ opened: { ...cur, [yk]: [...st.opened, d] } });
    showBig(d, st.items[d - 1]); rerender();
  };
  const doors = h('div', { class: 'avent-grid', 'data-testid': 'avent-grid' }, Array.from({ length: 24 }, (_, i) => i + 1).map(d => {
    const isOpen = st.opened.includes(d), locked = !canOpen(d, today);
    return h('button', { type: 'button', class: `avent-door ${isOpen ? 'open' : ''} ${locked ? 'locked' : ''} c${d % 6}`, 'data-testid': `avent-${d}`, 'aria-label': `Case ${d}${isOpen ? ' (ouverte)' : locked ? ' (fermée)' : ''}`, onclick: () => open(d) },
      h('span', { class: 'avent-num' }, String(d)), isOpen ? h('span', { class: 'avent-txt' }, st.items[d - 1]) : null);
  }));
  return h('div', { class: 'page' },
    pageHeader('Calendrier de l’Avent', { favKey: 'classe/avent', subtitle: `${st.opened.length}/24 case(s) ouverte(s)`,
      actions: [h('button', { class: 'btn', type: 'button', 'data-testid': 'avent-edit', onclick: () => editDialog(st.items, rerender) }, 'Modifier les cases…'),
        st.opened.length ? h('button', { class: 'btn', type: 'button', 'data-testid': 'avent-reset', onclick: async () => { const cur = store.getSettings().avent?.opened || {}; await saveAvent({ opened: { ...cur, [yk]: [] } }); toast('Toutes les cases sont refermées'); rerender(); } }, 'Tout refermer') : null] }),
    subTabs(),
    h('p', { class: 'small muted' }, 'Touchez la case du jour avec la classe : son contenu s’affiche en grand (projetable). En décembre, les cases des jours à venir restent fermées.'),
    doors);
}
function showBig(d, text) {
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  const close = () => { ov.remove(); document.removeEventListener('keydown', onKey); removeEventListener('hashchange', close); if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {}); };
  const ov = h('div', { class: 'big-overlay avent-big', 'data-testid': 'avent-overlay', role: 'dialog', onclick: close },
    h('div', { class: 'avent-big-num' }, String(d)), h('div', { class: 'avent-big-txt' }, text), h('p', { class: 'small' }, 'Toucher pour fermer'));
  document.body.append(ov); document.addEventListener('keydown', onKey); addEventListener('hashchange', close); ov.requestFullscreen?.().catch(() => {});
}
function editDialog(items, rerender) {
  const ta = h('textarea', { rows: 26, 'data-testid': 'avent-items' }, items.join('\n'));
  modal({ title: 'Les 24 cases (une ligne par jour)', wide: true, body: h('div', { class: 'form' }, ta, h('p', { class: 'small muted' }, 'Ligne 1 = 1er décembre … ligne 24 = 24 décembre.')),
    actions: [{ label: 'Remettre les cases proposées', onClick: async () => { await saveAvent({ items: null }); toast('Cases proposées rétablies'); rerender(); } }, { label: 'Annuler' },
      { label: 'Enregistrer', primary: true, testid: 'avent-save', onClick: async () => {
        const lines = ta.value.split('\n').map(x => x.trim()); const out = Array.from({ length: 24 }, (_, i) => lines[i] || AVENT_DEFAUT[i]);
        await saveAvent({ items: out }); toast('Cases enregistrées'); rerender();
      } }] });
}
