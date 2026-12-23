// Préparer le LSU (cycle 2) : la structure du bilan périodique officiel (domaines, sous-domaines, positionnement),
// et pour chaque élève des propositions tirées de ce qui est déjà noté : éléments du programme travaillés,
// acquisitions / progrès / difficultés, positionnement, appréciation générale, accompagnement.
// Tout reste à relire : rien n'est envoyé au LSU, on copie case par case.
// La structure est modifiable dans l'appli (Réglages du LSU) : si le LSU change, on la corrige sans toucher au code.
import * as store from './store.js';
import * as E from './eleve.js';
import * as A from './appreciations.js';

/** Positionnement du LSU (objectifs d'apprentissage). */
export const POSITIONS = [['NA', 'Non atteints'], ['PA', 'Partiellement atteints'], ['A', 'Atteints'], ['D', 'Dépassés']];
/** Longueurs conseillées (au-delà, le LSU ou les logiciels refusent ou coupent). */
export const LIMITS = { acq: 600, general: 1500 };

/** Structure par défaut du bilan périodique de cycle 2 (modèle Éduscol) : domaine | sous-domaine | mots-clés pour reconnaître les évaluations. */
export const DEFAULT_STRUCTURE = [
  ['Français', 'Langage oral', 'oral|écouter|dire|récit|exposé|langage'],
  ['Français', 'Lecture et compréhension de l’écrit', 'lecture|lire|compréhension|comprendre un texte|fluence|décod|identifier des mots'],
  ['Français', 'Écriture', 'écriture|écrire|copie|copier|production|rédaction|rédiger|graphisme|réviser'],
  ['Français', 'Étude de la langue (grammaire, orthographe, lexique)', 'grammaire|orthographe|conjugaison|lexique|vocabulaire|dictée|étude de la langue|phrase|accord|verbe'],
  ['Mathématiques', 'Nombres et calcul', 'nombre|calcul|numération|addition|soustraction|multiplication|division|table|problème|calcul mental'],
  ['Mathématiques', 'Grandeurs et mesures', 'grandeur|mesure|longueur|masse|contenance|durée|heure|monnaie|euro'],
  ['Mathématiques', 'Espace et géométrie', 'géométrie|espace|figure|solide|repérage|symétrie|tracé|quadrillage|angle'],
  ['Éducation physique et sportive', 'Éducation physique et sportive', ''],
  ['Enseignements artistiques', 'Arts plastiques', 'arts plastiques|arts visuels|dessin|peinture'],
  ['Enseignements artistiques', 'Éducation musicale', 'musique|musicale|chant|écoute'],
  ['Questionner le monde', 'Vivant, matière, objets', 'vivant|matière|objet|science|technolog|expérience|corps|animal|végétal|électricité'],
  ['Questionner le monde', 'Espace, temps', 'espace|temps|histoire|géographie|carte|frise|paysage|passé'],
  ['Enseignement moral et civique', 'Enseignement moral et civique', ''],
  ['Langue vivante', 'Comprendre l’oral', 'compren|écoute'],
  ['Langue vivante', 'S’exprimer oralement en continu', 'exprim|parler|réciter|continu|présenter'],
  ['Langue vivante', 'Prendre part à une conversation', 'conversation|interagir|échange|dialogue|question'],
  ['Langue vivante', 'Découvrir quelques aspects culturels de la langue', 'cultur|fête|tradition'],
];
/** Discipline de l'appli → domaine du LSU. */
const DOMAIN_OF = [
  [/fran[cç]ais|lecture|[ée]criture|grammaire|orthographe|conjugaison|vocabulaire|langage/i, 'Français'],
  [/math/i, 'Mathématiques'],
  [/\beps\b|[ée]ducation physique|sport/i, 'Éducation physique et sportive'],
  [/arts plastiques|arts visuels|musique|musicale|chant/i, 'Enseignements artistiques'],
  [/questionner|scien|histoire(?! des arts)|g[ée]ographie|vivant|technolog/i, 'Questionner le monde'],
  [/\bemc\b|moral|civique/i, 'Enseignement moral et civique'],
  [/langue|anglais|english|allemand|espagnol|\blve\b/i, 'Langue vivante'],
];
export const domainOf = (subject) => DOMAIN_OF.find(([re]) => re.test(subject || ''))?.[1] || '';

// ───────── Modèles de LSU : le modèle officiel (fixe) et les modèles de l'enseignante (copies modifiables),
// chacun pour un ou plusieurs niveaux (ex. un modèle pour les CE1 et un pour les CE2 d'une classe double niveau).
export const OFFICIAL_ID = 'officiel';
export function models() {
  const st = store.getSettings().lsu || {};
  const own = (st.models || []).filter(m => m && m.id && m.structure?.length);
  // Ancienne structure personnalisée unique (avant les modèles) : devient « Mon modèle », pour tous les niveaux.
  if (!own.length && st.structure?.length) own.push({ id: 'perso', name: 'Mon modèle', structure: st.structure, levels: [] });
  return [{ id: OFFICIAL_ID, name: 'Cycle 2 — modèle officiel', structure: DEFAULT_STRUCTURE, levels: [], builtin: true }, ...own];
}
/** Modèle d'un niveau : celui qui le nomme, sinon le modèle perso « tous niveaux », sinon l'officiel. */
export function modelFor(level = '') {
  const ms = models(), own = ms.filter(m => !m.builtin);
  return (level && own.find(m => (m.levels || []).includes(level))) || own.find(m => !(m.levels || []).length) || ms[0];
}
export async function saveModels(own) {
  await store.setSettings({ lsu: { ...(store.getSettings().lsu || {}), models: own.map(({ id, name, structure, levels }) => ({ id, name, structure, levels: levels || [] })), structure: null } });
}
const rowsOf = (rows) => rows.map(([domain, sub, kw], i) => ({ key: `${domain}|${sub}`, domain, sub, kw: kw || '', i }));
/** Cases en usage pour un niveau (ou le modèle par défaut). */
export function structure(level = '') { return rowsOf(modelFor(level).structure); }
export const textOf = (rows) => rows.map(([d, s, k]) => `${d} | ${s}${k ? ` | ${k}` : ''}`).join('\n');
export const structureText = (level = '') => textOf(modelFor(level).structure);
export function parseStructure(text) {
  return text.split('\n').map(l => l.split('|').map(x => x.trim())).filter(p => p[0] && p[1]).map(([d, s, k = '']) => [d, s, k]);
}
const norm = (x) => (x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const kwMatch = (kw, text) => !!kw && kw.split('|').map(norm).filter(Boolean).some(k => norm(text).includes(k));

/** Rattache un texte (discipline + intitulé) à un sous-domaine : mots-clés d'abord, sinon le seul sous-domaine du domaine. */
export function subdomainOf(subject, text, rows = structure()) {
  const dom = domainOf(subject); if (!dom) return null;
  const inDom = rows.filter(r => r.domain === dom);
  // Arts : la discipline elle-même désigne le sous-domaine (arts plastiques / éducation musicale).
  const bySubject = inDom.find(r => r.kw && kwMatch(r.kw, subject) && inDom.length > 1 && dom === 'Enseignements artistiques');
  if (bySubject) return bySubject;
  return inDom.find(r => kwMatch(r.kw, `${text}`)) || inDom.find(r => kwMatch(r.kw, `${subject} ${text}`)) || (inDom.length === 1 ? inDom[0] : null);
}

/** Niveau de l'échelle de l'appli → positionnement du LSU (même rang, ramené sur 4). */
export function toPosition(level, scaleKeys) {
  const i = scaleKeys.indexOf(level); if (i < 0) return '';
  const n = scaleKeys.length; return POSITIONS[n <= 1 ? 0 : Math.round((i * 3) / (n - 1))][0];
}

/**
 * Propositions pour un élève et une période.
 * rows : lignes de compétences déjà synthétisées par discipline (compSynth du livret) ; extras : fluence, ceintures, notions.
 * Renvoie { [clé de sous-domaine]: { elements: [...], ok: [...], todo: [...], position } }.
 */
export function proposals({ synth, scaleKeys, fluence = [], belts = [], notions = [], level = '' }) {
  const rows = structure(level); const out = {};
  const slot = (r) => (out[r.key] ||= { elements: [], ok: [], todo: [], ranks: [] });
  for (const [subject, list] of Object.entries(synth || {})) for (const c of list) {
    const r = subdomainOf(subject, `${c.label} ${c.domain || ''}`, rows); if (!r) continue;
    const s = slot(r);
    if (!s.elements.includes(c.label)) s.elements.push(c.label);
    const i = scaleKeys.indexOf(c.level);
    if (i >= 0) { s.ranks.push(i); (i >= Math.max(1, scaleKeys.length - 2) ? s.ok : s.todo).push(c.label); }
  }
  for (const n of notions) { const r = subdomainOf(n.subject, n.title, rows); if (r && !slot(r).elements.includes(n.title)) slot(r).elements.push(n.title); }
  if (fluence.length) {
    const r = rows.find(x => kwMatch(x.kw, 'fluence')) || rows.find(x => /lecture/i.test(x.sub));
    if (r) { const l = fluence.at(-1), f = fluence[0]; slot(r).facts = [...(slot(r).facts || []), `Lit ${l.mcm} mots par minute${fluence.length > 1 && l.mcm !== f.mcm ? ` (${l.mcm - f.mcm > 0 ? '+' : ''}${l.mcm - f.mcm} sur la période)` : ''}.`]; }
  }
  for (const b of belts) { const r = rows.find(x => x.domain !== 'Éducation physique et sportive' && kwMatch(x.kw, b.domain)) || subdomainOf(b.domain.match(/calcul|table/i) ? 'Mathématiques' : 'Français', b.domain, rows); if (r) slot(r).facts = [...(slot(r).facts || []), `Ceinture ${b.level.toLowerCase()} en ${b.domain.toLowerCase()}.`]; }
  for (const s of Object.values(out)) {
    if (s.ranks.length) { const m = s.ranks.reduce((a, b) => a + b, 0) / s.ranks.length; s.position = toPosition(scaleKeys[Math.round(m)], scaleKeys); } else s.position = '';
  }
  return out;
}
const cap = (t, n) => (t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t);
/** Texte « acquisitions, progrès et difficultés » proposé (neutre, à relire). */
export function acqText(p) {
  if (!p) return '';
  const parts = [];
  if (p.ok.length) parts.push(`Réussit : ${p.ok.slice(0, 4).join(', ').toLowerCase()}.`);
  if (p.todo.length) parts.push(`À consolider : ${p.todo.slice(0, 4).join(', ').toLowerCase()}.`);
  for (const f of p.facts || []) parts.push(f);
  return cap(parts.join(' '), LIMITS.acq);
}
export const elementsText = (p) => (p?.elements || []).slice(0, 6).join(' ; ');

/** Appréciation générale proposée, assemblée avec les phrases-types de l'appli (accordées), à relire et compléter. */
export function generalText(s, props, { plans = [], fluence = [] } = {}) {
  const pos = Object.values(props).map(p => POSITIONS.findIndex(x => x[0] === p.position)).filter(i => i >= 0);
  const mean = pos.length ? pos.reduce((a, b) => a + b, 0) / pos.length : null;
  const weak = (dom) => Object.entries(props).some(([k, p]) => k.startsWith(dom) && ['NA', 'PA'].includes(p.position));
  const points = [];
  if (mean != null && mean >= 2) points.push('bon');
  if (fluence.length > 1 && fluence.at(-1).mcm - fluence[0].mcm >= 5) points.push('progres');
  if (weak('Mathématiques')) points.push('diffmaths');
  if (weak('Français')) points.push('difffr');
  const aids = plans.map(p => (p.kind === 'PPRE' ? 'ppre' : p.kind === 'AESH' ? 'aesh' : '')).filter(Boolean);
  const advice = mean != null && mean < 1.5 ? ['lecons'] : mean != null && mean >= 2 ? ['continuer'] : [];
  return cap(A.compose({ firstName: s.firstName, gender: s.gender === 'f' || s.gender === 'F' ? 'f' : 'm', points, aids, advice, seed: (s.firstName || '').length }), LIMITS.general);
}
/** Modalités spécifiques d'accompagnement du LSU (PAP, PPRE, PPS, PAI… d'après les dispositifs de l'élève). */
export function accompaniment(s) {
  return [...new Set(E.of('plan', s.id).filter(p => p.status !== 'terminé').map(p => p.kind).filter(k => ['PAP', 'PPRE', 'PPS', 'PAI', 'UPE2A', 'RASED', 'ULIS'].includes(k)))];
}
