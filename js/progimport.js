// Importer un programme depuis son PDF officiel, sur l'appareil (pdf.js), sans repasser par une mise à jour du Classeur.
// 1. le texte du PDF est lu page par page ; 2. les intitulés (puces, verbes à l'infinitif) sont repérés avec leur niveau
// et leur domaine ; 3. on compare avec le référentiel actuel (nouveau / modifié / identique / retiré) ;
// 4. l'enseignante garde ou non chaque ligne, corrige si besoin, et intègre : une nouvelle version est créée,
// l'ancienne reste intacte (les fiches qui y renvoient gardent leur référence).
import * as model from './model.js';
import { norm } from './proposer.js';

const BASE = new URL('../ocr/pdfjs/', import.meta.url);
let lib = null;
async function pdfjs() {
  if (!lib) { lib = await import(new URL('pdf.mjs', BASE).href); lib.GlobalWorkerOptions.workerSrc = new URL('pdf.worker.mjs', BASE).href; }
  return lib;
}

/** Lignes du PDF : [{ page, text, size }] (taille de police pour repérer les titres). */
export async function pdfLines(file, { onProgress } = {}) {
  const L = await pdfjs();
  const data = new Uint8Array(await file.arrayBuffer());
  const doc = await L.getDocument({ data, isEvalSupported: false, disableFontFace: true }).promise;
  const out = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const tc = await (await doc.getPage(p)).getTextContent();
    const rows = new Map();
    for (const it of tc.items) {
      if (!it.str || !it.str.trim()) continue;
      const y = Math.round(it.transform[5] / 2) * 2; const size = Math.round(Math.abs(it.transform[3]) * 10) / 10;
      if (!rows.has(y)) rows.set(y, []); rows.get(y).push({ x: it.transform[4], s: it.str, size });
    }
    [...rows.entries()].sort((a, b) => b[0] - a[0]).forEach(([, parts]) => {
      parts.sort((a, b) => a.x - b.x);
      const text = parts.map(x => x.s).join(' ').replace(/\s+/g, ' ').replace(/ ([,.;:)’'])/g, '$1').replace(/([(’']) /g, '$1').trim();
      if (text) out.push({ page: p, text, size: Math.max(...parts.map(x => x.size)), x: parts[0].x });
    });
    onProgress?.(Math.round(p / doc.numPages * 100));
  }
  return out;
}

const LEVEL_WORDS = [
  [/\b(cours pr[ée]paratoire|\bCP\b)/i, ['CP']], [/\b(cours [ée]l[ée]mentaire premi[eè]re ann[ée]e|\bCE1\b)/i, ['CE1']], [/\b(cours [ée]l[ée]mentaire deuxi[eè]me ann[ée]e|\bCE2\b)/i, ['CE2']],
  [/\b(cours moyen premi[eè]re ann[ée]e|\bCM1\b)/i, ['CM1']], [/\b(cours moyen deuxi[eè]me ann[ée]e|\bCM2\b)/i, ['CM2']],
  [/\b(classe de sixi[eè]me|\b6e\b|\b6[eè]me\b)/i, ['6e']], [/\b(classe de cinqui[eè]me|\b5e\b|\b5[eè]me\b)/i, ['5e']], [/\b(classe de quatri[eè]me|\b4e\b|\b4[eè]me\b)/i, ['4e']], [/\b(classe de troisi[eè]me|\b3e\b|\b3[eè]me\b)/i, ['3e']],
  [/\bpetite section\b/i, ['PS']], [/\bmoyenne section\b/i, ['MS']], [/\bgrande section\b/i, ['GS']],
];
const BULLET = /^[•▪●◦■□✓✔➢►‣∙·\-–—]\s*/;
const VERB = /^(Se |S’|s’|Ne |N’)?[A-ZÉÈÊÀÂÎÔÛÇ][a-zéèêàâîôûçœ’'-]*(er|ir|re|oir|aître|aitre|uire)\b/;
const NOISE = /^(\d+|page \d+|©|ministère|bulletin officiel|www\.|https?:|annexe\b|sommaire\b)/i;

/**
 * Intitulés du programme : [{ domain, subdomain, label, levels, page }].
 * defaults : niveaux à donner quand le texte n'en indique pas (ceux choisis dans la fenêtre).
 */
export function parseProgramme(lines, { defaults = [] } = {}) {
  const sizes = lines.map(l => l.size).sort((a, b) => a - b);
  const body = sizes[Math.floor(sizes.length / 2)] || 10;
  let levels = [...defaults], domain = '', sub = '';
  const items = []; let cur = null;
  const push = () => { if (cur) { const label = cur.label.replace(/\s+/g, ' ').replace(/\s*[;,]$/, '').trim(); if (label.length >= 8 && label.length <= 400) items.push({ ...cur, label }); } cur = null; };
  for (const l of lines) {
    const t = l.text.trim();
    if (!t || NOISE.test(t)) continue;
    const short = t.length <= 70;
    const lv = short ? LEVEL_WORDS.filter(([re]) => re.test(t)).flatMap(([, v]) => v) : [];
    if (lv.length && short && !BULLET.test(t)) { push(); levels = lv; continue; }
    if (/^cycle\s*4\b/i.test(t) && short) { push(); levels = ['5e', '4e', '3e'].filter(x => !defaults.length || defaults.includes(x)); if (!levels.length) levels = ['5e', '4e', '3e']; continue; }
    const heading = short && !BULLET.test(t) && !/[.;:]$/.test(t) && (l.size >= body * 1.12 || (/^[A-ZÉÈ0-9][^a-z]{3,}$/.test(t)));
    if (heading) { push(); if (l.size >= body * 1.35) { domain = t; sub = ''; } else sub = t; continue; }
    const bullet = BULLET.test(t);
    const starts = bullet || (VERB.test(t) && (!cur || /[.;:!?]$/.test(cur.label)));
    if (starts) { push(); cur = { domain: domain || sub, subdomain: domain ? sub : '', label: t.replace(BULLET, ''), levels: [...levels], page: l.page }; continue; }
    if (cur && (/^[a-zéèêàâîôûç(«]/.test(t) || !/[.;:!?]$/.test(cur.label))) { cur.label += ` ${t}`; continue; }
    push();
  }
  push();
  // Doublons (titres répétés en haut de page, etc.)
  const seen = new Set();
  return items.filter(i => { const k = `${norm(i.label)}|${i.levels.join(',')}`; if (seen.has(k)) return false; seen.add(k); return true; });
}

const wordsOf = (s) => new Set(norm(s).split(' ').filter(w => w.length >= 3));
export function similarity(a, b) {
  const A = wordsOf(a), B = wordsOf(b); if (!A.size || !B.size) return 0;
  const common = [...A].filter(w => B.has(w)).length;
  return common / Math.max(A.size, B.size);
}

/**
 * Comparaison avec le référentiel actuel.
 * Renvoie des lignes { state: 'nouveau'|'modifié'|'identique'|'retiré', item (nouvel intitulé), old (ancien) }.
 */
export function diff(fresh, oldItems = []) {
  const left = new Set(oldItems.map((_, i) => i));
  const rows = fresh.map(it => {
    const k = norm(it.label);
    let best = -1, score = 0;
    for (const i of left) { const o = oldItems[i]; const s = norm(o.label) === k ? 1 : similarity(it.label, o.label); if (s > score) { score = s; best = i; } }
    if (best >= 0 && score === 1) { left.delete(best); return { state: 'identique', item: it, old: oldItems[best] }; }
    if (best >= 0 && score >= 0.6) { left.delete(best); return { state: 'modifié', item: it, old: oldItems[best] }; }
    return { state: 'nouveau', item: it, old: null };
  });
  for (const i of left) rows.push({ state: 'retiré', item: null, old: oldItems[i] });
  return rows;
}

/** Codes des nouveaux intitulés : préfixe de la discipline + niveau + numéro (ex. FR.5E.12). */
export function codeFor(subject, levels, n) {
  const pre = norm(subject).split(' ').filter(Boolean).map(w => w[0]).join('').toUpperCase().slice(0, 3) || 'PRG';
  const lv = levels.length === 1 ? levels[0].toUpperCase() : `C${model.cycles(levels).join('')}`;
  return `${pre}.${lv}.${String(n).padStart(2, '0')}`;
}

/** Textes du collège à importer pour une classe SEGPA (références relevées le 30/11/2026, à vérifier sur éduscol). */
export const COLLEGE_TEXTS = [
  { levels: ['6e'], subjects: 'Français, mathématiques', text: 'Programmes du cycle 3 — BO n° 16 du 17 avril 2025', url: 'https://www.education.gouv.fr/bo/2025/Hebdo16/MENE2504620A' },
  { levels: ['5e'], subjects: 'Français, mathématiques (nouveaux programmes, en 5e à la rentrée 2026, puis 4e et 3e)', text: 'Programmes du cycle 4 — BO n° 10 du 5 mars 2026', url: 'https://www.education.gouv.fr/bo/2026/Hebdo10/MENE2602912A' },
  { levels: ['4e', '3e'], subjects: 'Français, mathématiques (jusqu’à l’arrivée des nouveaux programmes) — déjà dans le Classeur', text: 'Programme du cycle 4 consolidé — BO n° 31 du 30 juillet 2020', url: 'https://www.education.gouv.fr/bo/20/Hebdo31/MENE2018714A.htm' },
  { levels: ['5e', '4e', '3e'], subjects: 'Histoire-géographie, SVT, physique-chimie, technologie, arts plastiques, éducation musicale, EPS — déjà dans le Classeur', text: 'Programme du cycle 4 consolidé — BO n° 31 du 30 juillet 2020', url: 'https://www.education.gouv.fr/bo/20/Hebdo31/MENE2018714A.htm' },
  { levels: ['6e'], subjects: 'Histoire-géographie, sciences et technologie, arts, EPS', text: 'Programme du cycle 3 (2020, sciences 2023) — déjà dans le Classeur pour CM1-CM2', url: 'https://eduscol.education.gouv.fr/4356/enseigner-au-cycle-3' },
  { levels: ['6e', '5e', '4e', '3e'], subjects: 'Enseignement moral et civique', text: 'Programme d’EMC — BO n° 24 du 13 juin 2024 (calendrier par classe dans le texte)', url: 'https://www.education.gouv.fr/bo/2024/Hebdo24/MENE2413934A' },
  { levels: ['6e', '5e', '4e', '3e'], subjects: 'Langues vivantes', text: 'Programmes de langues vivantes — BO n° 22 du 29 mai 2025 (calendrier dans le texte)', url: 'https://eduscol.education.gouv.fr/4362/enseigner-au-cycle-4' },
];
