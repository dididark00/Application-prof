// Atelier de frises : bibliothèque (data/frises/frises.json, CC0), validation, filtres, choix sans doublon,
// historique et favoris (réglages de l'appli, donc dans les sauvegardes), mise en page d'impression sans couper de motif.
// Le dessin est fait par frises-renderer.js (copie fidèle du moteur fourni) : rien n'est généré au hasard.
import * as store from './store.js';
import { renderFrise } from './frises-renderer.js';

export const LEVELS = ['CP', 'CE1', 'CE2', 'CM1', 'CM2'];
export const CATEGORIES = [['geometrie', 'Géométrique'], ['calligraphie', 'Calligraphique']];
export const PALETTE_NAMES = { pastel: 'Pastel', hiver: 'Hiver', printemps: 'Printemps', automne: 'Automne', noel: 'Noël' };

// ───────── Chargement et validation (aucun SVG arbitraire : seuls des tracés numériques bornés sont acceptés)
const PATH = /^[MmLlHhVvCcSsQqTtAaZz0-9\s.,eE+-]+$/;
const ID = /^(geo|cal)-(cp|ce1|ce2|cm1|cm2)-\d{2}$/;
const fin = (x) => Number.isFinite(x) && Math.abs(x) < 1000;
/** Renvoie la liste des problèmes d'un motif (vide = valide). */
export function problems(m) {
  const p = [];
  if (!ID.test(m?.id || '')) p.push('identifiant');
  if (!CATEGORIES.some(([k]) => k === m.category)) p.push('catégorie');
  if (!LEVELS.includes(m.level)) p.push('niveau');
  if (!(m.unitWidth > 0 && m.unitWidth <= 40 && m.unitWidth % 4 === 0)) p.push('largeur');
  if (!fin(m.top) || !fin(m.bottom) || m.top > m.bottom) p.push('hauteur');
  if (!Array.isArray(m.strokes) || !m.strokes.length) p.push('tracés');
  for (const s of m.strokes || []) {
    if (typeof s.d !== 'string' || !PATH.test(s.d) || s.d.length > 6000) p.push('chemin');
    if (!fin(s.start?.x) || !fin(s.start?.y)) p.push('départ');
    if (!(s.arrows || []).every(a => fin(a.x) && fin(a.y) && fin(a.angle))) p.push('flèches');
  }
  for (const f of m.fills || []) if (typeof f.d !== 'string' || !PATH.test(f.d) || !Number.isInteger(f.paletteSlot)) p.push('aplat');
  for (const k of ['title', 'goal', 'instruction']) if (typeof m[k] !== 'string' || !m[k].trim()) p.push(k);
  return [...new Set(p)];
}

let LIB = null;
/** Bibliothèque validée : les motifs invalides ou en double sont écartés (et signalés dans lib.rejected). */
export function validate(raw) {
  const seen = new Set(); const motifs = []; const rejected = [];
  for (const m of raw?.motifs || []) {
    const pb = problems(m);
    if (seen.has(m?.id)) pb.push('doublon');
    if (pb.length) { rejected.push({ id: m?.id, problems: pb }); continue; }
    seen.add(m.id); motifs.push(m);
  }
  const palettes = Object.fromEntries(Object.entries(raw?.palettes || {}).filter(([, v]) => Array.isArray(v) && v.length && v.every(c => /^#[0-9a-f]{6}$/i.test(c))));
  return { version: raw?.schemaVersion || '?', license: raw?.license || '', motifs, palettes, rejected };
}
export async function load() {
  if (!LIB) { const r = await fetch(new URL('../data/frises/frises.json', import.meta.url)); if (!r.ok) throw new Error('Bibliothèque de frises indisponible'); LIB = validate(await r.json()); }
  return LIB;
}
export const byId = (lib, id) => lib.motifs.find(m => m.id === id) || null;

// ───────── Filtres et choix
/** levels : liste de niveaux (vide = tous) ; lower : ajoute le niveau inférieur de chacun (différenciation). */
export function levelsWithLower(levels, lower) {
  const set = new Set(levels.filter(l => LEVELS.includes(l)));
  if (lower) for (const l of [...set]) { const i = LEVELS.indexOf(l); if (i > 0) set.add(LEVELS[i - 1]); }
  return LEVELS.filter(l => set.has(l));
}
export function filter(lib, { levels = [], category = '', gesture = '' } = {}) {
  return lib.motifs.filter(m => (!levels.length || levels.includes(m.level)) && (!category || m.category === category) && (!gesture || m.gestureFamilies.includes(gesture)));
}
export const gestures = (list) => [...new Set(list.flatMap(m => m.gestureFamilies))].sort((a, b) => a.localeCompare(b, 'fr'));
/** Un motif compatible pas encore utilisé ; null si tous les motifs du filtre ont déjà servi. */
export function pickNew(lib, f, { exclude = [], random = Math.random } = {}) {
  const pool = filter(lib, f).filter(m => !exclude.includes(m.id));
  return pool.length ? pool[Math.min(pool.length - 1, Math.floor(random() * pool.length))] : null;
}

// ───────── Historique et favoris (réglages : sauvegardés et restaurés avec le reste)
const st = () => ({ history: [], favorites: [], ritual: { geometrie: 1, calligraphie: 1 }, ...(store.getSettings().frises || {}) });
export const state = st;
export const usedIds = () => [...new Set(st().history.map(x => x.id))];
export const isFavorite = (id) => st().favorites.includes(id);
export async function toggleFavorite(id) {
  const s = st(); const fav = s.favorites.includes(id) ? s.favorites.filter(x => x !== id) : [...s.favorites, id];
  await store.setSettings({ frises: { ...s, favorites: fav } }); return fav.includes(id);
}
/** Marque un motif comme utilisé (seulement sur confirmation, ou ajout au cahier journal). */
export async function markUsed(entry) {
  const s = st();
  const rec = { id: entry.id, palette: entry.palette || 'pastel', repeats: entry.repeats || 4, mode: entry.mode || 'couleur', date: entry.date || new Date().toISOString().slice(0, 10), at: new Date().toISOString(), ...(entry.where ? { where: entry.where } : {}) };
  await store.setSettings({ frises: { ...s, history: [rec, ...s.history].slice(0, 400) } });
  return rec;
}
/** Réinitialise l'historique, pour tous les motifs ou seulement pour ceux d'un filtre. */
export async function resetHistory(ids = null) {
  const s = st(); await store.setSettings({ frises: { ...s, history: ids ? s.history.filter(x => !ids.includes(x.id)) : [] } });
}
export async function setRitual(r) { const s = st(); await store.setSettings({ frises: { ...s, ritual: { ...s.ritual, ...r } } }); }
/** Frises utilisées dans la semaine (lundi → dimanche) de la date donnée, par type. */
export function weekCount(lib, date) {
  const d = new Date(`${date}T12:00:00`); const dow = (d.getDay() + 6) % 7;
  const mon = new Date(d); mon.setDate(d.getDate() - dow); const sun = new Date(mon); sun.setDate(mon.getDate() + 6);
  const iso = (x) => x.toISOString().slice(0, 10);
  const inWeek = st().history.filter(x => x.date >= iso(mon) && x.date <= iso(sun));
  const c = { geometrie: 0, calligraphie: 0 };
  for (const x of inWeek) { const m = byId(lib, x.id); if (m) c[m.category]++; }
  return c;
}

// ───────── Motifs modifiés ou supprimés par l'enseignante (réglages : la bibliothèque d'origine n'est jamais touchée)
export const EDITABLE = ['title', 'goal', 'instruction', 'level', 'difficulty'];
/** Bibliothèque telle que l'enseignante l'a arrangée : motifs supprimés retirés, textes et niveaux modifiés appliqués. */
export function view(lib) {
  const s = st(); const hidden = new Set(s.hidden || []); const edits = s.edits || {};
  const apply = (m) => { const e = edits[m.id]; if (!e) return m; const out = { ...m, edited: true };
    for (const k of EDITABLE) if (e[k] !== undefined && e[k] !== '') out[k] = k === 'difficulty' ? Number(e[k]) : String(e[k]);
    if (!LEVELS.includes(out.level)) out.level = m.level; return out; };
  return { ...lib, motifs: lib.motifs.filter(m => !hidden.has(m.id)).map(apply), hidden: lib.motifs.filter(m => hidden.has(m.id)).map(apply), original: lib };
}
export async function hide(id) { const s = st(); await store.setSettings({ frises: { ...s, hidden: [...new Set([...(s.hidden || []), id])], favorites: s.favorites.filter(x => x !== id) } }); }
export async function unhide(id) { const s = st(); await store.setSettings({ frises: { ...s, hidden: (s.hidden || []).filter(x => x !== id) } }); }
/** patch = null : revenir au motif d'origine. */
export async function saveEdit(id, patch) {
  const s = st(); const edits = { ...(s.edits || {}) };
  if (patch) edits[id] = Object.fromEntries(EDITABLE.filter(k => patch[k] !== undefined).map(k => [k, patch[k]])); else delete edits[id];
  await store.setSettings({ frises: { ...s, edits } });
}

// ───────── Rendu
export const svg = (lib, motif, { mode = 'couleur', repeats = 4, palette = 'pastel', amorceCount = 1, pointilles = false, unitMm = 2 } = {}) =>
  renderFrise(motif, { mode, repeats, amorceCount, pointilles, unitMm, palette: lib.palettes[palette] || lib.palettes.pastel });
/** Quadrillage Seyès vierge de la même hauteur que le motif (aucun tracé). */
export const blank = (motif, { repeats = 4, unitMm = 2 } = {}) => renderFrise({ ...motif, strokes: [], fills: [] }, { mode: 'contour', repeats, unitMm });

/** Nombre de motifs entiers par ligne pour une largeur imprimable (mm). */
export function perRow(motif, { unitMm = 2, widthMm = 186 } = {}) {
  return Math.max(1, Math.min(16, Math.floor((widthMm / unitMm - 8) / motif.unitWidth)));
}
/**
 * Lignes d'impression d'une frise de « repeats » motifs, sans couper de motif :
 * chaque ligne contient au plus perRow motifs entiers. Pour l'amorce : la 1re ligne commence par l'amorce,
 * le reste est un quadrillage vierge, et extraRows lignes vierges sont ajoutées.
 */
export function printRows(lib, motif, { mode, repeats, palette, unitMm = 2, widthMm = 186, amorceCount = 1, pointilles = false, extraRows = 0 }) {
  const n = perRow(motif, { unitMm, widthMm });
  const rows = [];
  if (mode === 'amorce') {
    rows.push(svg(lib, motif, { mode: 'amorce', repeats: n, amorceCount: Math.min(amorceCount, n), pointilles, palette, unitMm }));
    for (let i = 0; i < extraRows; i++) rows.push(blank(motif, { repeats: n, unitMm }));
    return rows;
  }
  for (let left = repeats; left > 0; left -= n) rows.push(svg(lib, motif, { mode, repeats: Math.min(n, left), palette, unitMm }));
  return rows;
}
