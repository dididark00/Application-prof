// Thème de couleurs et mode sombre. Le choix est enregistré dans les réglages (donc dans la
// sauvegarde) et recopié sur l'appareil pour s'appliquer dès l'ouverture, sans clignotement.
import * as store from './store.js';
import { sync as syncSky } from './sky.js';

export const THEMES = [
  ['sakura', 'Holographique · sakura (le soir : nuit de Kyoto)', ['#fcf9ff', '#c2186b', '#d3b8ff']],
  ['kyoto', 'Gothique pastel · nuit de Kyoto (toujours sombre)', ['#15101d', '#ffa6dc', '#9eeaff']],
  ['kanagawa', 'Sirène · vague de Kanagawa', ['#f3fbfb', '#be185d', '#a7f0e6']],
  ['lavande', 'Lavande (nouveau design)', ['#fffdf9', '#6a4fc4', '#e3dbfa']],
  ['pastel', 'Pastel doux', ['#fdf8f4', '#a64862', '#efe6f6']],
  ['bleu', 'Bleu frais', ['#f3f7fb', '#2b5f9e', '#e2edf8']],
  ['ecole', 'Coloré école', ['#fafafa', '#b04c14', '#fff1c9']],
  ['vert', 'Vert sapin (d’origine)', ['#f6f3ee', '#2f5d50', '#e3eee9']],
  ['perso', 'Mes couleurs', null],
];
/** Ambiances « rêveuses » (reflets holographiques, sakura, kanji) : bâties sur la structure du thème Lavande. */
export const AMBIANCES = ['sakura', 'kyoto', 'kanagawa'];
export const DEFAULT_CUSTOM = { accent: '#7b5ea7', menu: '#f3e3c3', fond: '#fbf8f2' };

// ───── Petits calculs de couleurs (pour le thème « Mes couleurs »)
const hex = (c) => { const m = String(c).replace('#', ''); return [0, 2, 4].map(i => parseInt(m.slice(i, i + 2), 16) || 0); };
const toHex = (a) => '#' + a.map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
export const mix = (a, b, t) => { const x = hex(a), y = hex(b); return toHex(x.map((v, i) => v + (y[i] - v) * t)); };
function lum(c) { return hex(c).map(v => v / 255).map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0); }
export function contrast(a, b) { const [x, y] = [lum(a), lum(b)].sort((p, q) => p - q); return (y + 0.05) / (x + 0.05); }
/** Assombrit (ou éclaircit) une couleur jusqu'à un contraste lisible sur le fond donné. */
function readable(c, on, target = 4.5, toward = '#000000') { let out = c; for (let i = 0; i < 20 && contrast(out, on) < target; i++) out = mix(out, toward, 0.08); return out; }

/** Variables CSS dérivées des 3 couleurs choisies, en clair et en sombre. */
export function customVars(c, dark) {
  const { accent, menu, fond } = { ...DEFAULT_CUSTOM, ...(c || {}) };
  if (!dark) {
    const a = readable(accent, '#ffffff');
    return {
      '--bg': fond, '--surface-2': mix(fond, '#ffffff', 0.4), '--ink': mix('#000000', a, 0.15), '--ink-2': readable(mix('#666666', a, 0.15), fond),
      '--line': mix(fond, '#000000', 0.09), '--line-soft': mix(fond, '#000000', 0.05), '--line-strong': mix(fond, '#000000', 0.18), '--input-line': mix(fond, '#000000', 0.14),
      '--accent': a, '--accent-hover': mix(a, '#000000', 0.15), '--accent-ink': '#ffffff', '--accent-soft': mix(a, '#ffffff', 0.86),
      '--nav-active': menu, '--focus': mix(a, '#ffffff', 0.4), '--topbar-bg': fond + 'f0', '--toast-bg': mix(a, '#1a1a1a', 0.75), '--preview-bg': mix(fond, '#000000', 0.07),
    };
  }
  const bg = mix(accent, '#141216', 0.88), surf = mix(accent, '#1e1b21', 0.84);
  const a = readable(mix(accent, '#ffffff', 0.35), surf, 4.5, '#ffffff');
  return {
    '--bg': bg, '--surface': surf, '--surface-2': mix(surf, '#ffffff', 0.05), '--ink': '#f1edf2', '--ink-2': '#b9b1bc',
    '--line': mix(surf, '#ffffff', 0.14), '--line-soft': mix(surf, '#ffffff', 0.09), '--line-strong': mix(surf, '#ffffff', 0.24), '--input-line': mix(surf, '#ffffff', 0.2),
    '--accent': a, '--accent-hover': mix(a, '#ffffff', 0.15), '--accent-ink': mix(accent, '#000000', 0.8), '--accent-soft': mix(accent, surf, 0.7),
    '--nav-active': mix(menu, surf, 0.78), '--focus': a, '--topbar-bg': bg + 'f0', '--toast-bg': mix(surf, '#ffffff', 0.12), '--preview-bg': mix(surf, '#ffffff', 0.08),
  };
}
export const MODES = [
  ['soir', 'Automatique le soir (19 h – 7 h)'],
  ['appareil', 'Comme l’appareil'],
  ['clair', 'Toujours clair'],
  ['sombre', 'Toujours sombre'],
];
const KEY = 'classeur-theme';
const DEFAULT = { name: 'sakura', mode: 'soir', custom: null };

function cached() { try { return JSON.parse(localStorage.getItem(KEY)) || null; } catch { return null; } }
// Nouveau design (novembre 2026) : le thème « Pastel doux » passe une fois au thème « Lavande » ; on peut revenir en arrière dans Réglages › Apparence.
const MIGRATED = 'classeur-design-lavande';
// Ambiances (novembre 2026) : le thème Lavande par défaut passe une fois à « Holographique · sakura » (réversible).
const MIGRATED2 = 'classeur-design-sakura';
export function current() {
  let s = null; try { s = store.getSettings().theme; } catch { /* stockage pas encore prêt */ }
  const t = { ...DEFAULT, ...(cached() || {}), ...(s || {}) };
  let done = false; try { done = localStorage.getItem(MIGRATED) === '1'; } catch { /* */ }
  if (!done && t.name === 'pastel') {
    t.name = 'lavande';
    try { localStorage.setItem(MIGRATED, '1'); if (s) store.setSettings({ theme: { ...s, name: 'lavande' } }); } catch { /* */ }
  } else if (!done) { try { localStorage.setItem(MIGRATED, '1'); } catch { /* */ } }
  let done2 = false; try { done2 = localStorage.getItem(MIGRATED2) === '1'; } catch { /* */ }
  if (!done2) {
    if (t.name === 'lavande' || t.name === 'pastel') { t.name = 'sakura'; try { if (s) store.setSettings({ theme: { ...s, name: 'sakura' } }); } catch { /* */ } }
    try { localStorage.setItem(MIGRATED2, '1'); } catch { /* */ }
  }
  return t;
}
export function isDark(mode, now = new Date()) {
  if (mode === 'sombre') return true;
  if (mode === 'clair') return false;
  if (mode === 'appareil') return !!window.matchMedia?.('(prefers-color-scheme: dark)').matches;
  const h = now.getHours(); return h >= 19 || h < 7;
}
export function apply(t = current()) {
  const root = document.documentElement;
  const name = THEMES.some(x => x[0] === t.name) ? t.name : DEFAULT.name;
  const amb = AMBIANCES.includes(name);
  root.dataset.theme = amb ? 'lavande' : name;
  if (amb) root.dataset.ambiance = name; else delete root.dataset.ambiance;
  const dark = name === 'kyoto' || isDark(t.mode);
  root.dataset.mode = dark ? 'sombre' : 'clair';
  root.removeAttribute('style');
  if (t.name === 'perso') for (const [k, v] of Object.entries(customVars(t.custom, dark))) root.style.setProperty(k, v);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = getComputedStyle(root).getPropertyValue('--bg').trim() || '#fdf8f4';
  try { localStorage.setItem(KEY, JSON.stringify({ name: t.name, mode: t.mode, custom: t.custom })); } catch { /* ignoré */ }
  try { syncSky(); } catch { /* le ciel est un décor : jamais bloquant */ }
}
export async function set(patch) {
  const t = { ...current(), ...patch };
  apply(t);
  await store.setSettings({ theme: { name: t.name, mode: t.mode, custom: t.custom } });
}
/** Applique tout de suite le thème mémorisé, puis surveille l'heure et le réglage de l'appareil. */
export function init() {
  apply();
  setInterval(() => apply(), 60_000);
  window.matchMedia?.('(prefers-color-scheme: dark)').addEventListener?.('change', () => apply());
}
