// Règles métier partagées : années, périodes, classes, niveaux, inscriptions.
import * as store from './store.js';

export const NIVEAUX = ['TPS', 'PS', 'MS', 'GS', 'CP', 'CE1', 'CE2', 'CM1', 'CM2'];
/** Niveaux du collège (classes de SEGPA) : proposés seulement pour une classe SEGPA. */
export const COLLEGE = ['6e', '5e', '4e', '3e'];
export const NIVEAUX_TOUS = [...NIVEAUX, ...COLLEGE];
/** « 6E », « 6ème », « sixième » → « 6e » ; « cm1 » → « CM1 » ; sinon ''. */
export function normLevel(x) {
  const v = String(x || '').trim();
  const c = { sixieme: '6e', cinquieme: '5e', quatrieme: '4e', troisieme: '3e' }[v.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')];
  if (c) return c;
  const m = v.match(/^([3-6])\s*(e|è|ème|eme)$/i); if (m) return `${m[1]}e`;
  const u = v.toUpperCase(); return NIVEAUX.includes(u) ? u : '';
}
/** Type de classe : classe ordinaire ou dispositif (les niveaux deviennent alors des niveaux de référence). */
export const DISPOSITIFS = [['', 'Classe ordinaire'], ['ULIS', 'ULIS école (dispositif d’inclusion)'], ['SEGPA', 'SEGPA (collège, niveaux de référence de cycle 3)'], ['UPE2A', 'UPE2A (élèves allophones)'], ['autre', 'Autre dispositif']];
export function dispositifHint(d) {
  return ({
    ULIS: 'Cochez les niveaux de référence de vos élèves (de la GS au CM2) : programmations, référentiels et évaluations sont proposés pour chacun. Les objectifs se priorisent ensuite selon le PPS de chaque élève.',
    SEGPA: 'La SEGPA suit les programmes du collège, adaptés. Cochez les classes (6e à 3e) et, si vous voulez des programmes déjà prêts, CM1 et/ou CM2 (cycle 3). Les programmes du collège s’ajoutent depuis leur PDF officiel : Programmes › Importer un programme (PDF).',
    UPE2A: 'Cochez les niveaux de référence des élèves ; la priorité reste le français langue de scolarisation.',
    autre: 'Cochez les niveaux de référence des élèves.',
  })[d] || '';
}
export const dispositifLabel = (c) => (c?.dispositif ? (DISPOSITIFS.find(x => x[0] === c.dispositif)?.[1] || c.dispositif).split(' (')[0] : '');
const CYCLE_DE = { TPS: 1, PS: 1, MS: 1, GS: 1, CP: 2, CE1: 2, CE2: 2, CM1: 3, CM2: 3, '6e': 3, '5e': 4, '4e': 4, '3e': 4 };

export function cycles(levels = []) {
  return [...new Set(levels.map(l => CYCLE_DE[l]).filter(Boolean))].sort();
}
export function cycleLabel(levels) {
  const c = cycles(levels);
  return c.length ? c.map(n => `cycle ${n}`).join(' + ') : '—';
}
export function sortLevels(levels) {
  return [...levels].sort((a, b) => NIVEAUX_TOUS.indexOf(a) - NIVEAUX_TOUS.indexOf(b));
}

// Calendrier officiel 2026-2027, zone C (académies de Créteil, Montpellier, Paris, Toulouse, Versailles).
// Source : service-public.gouv.fr, actualité A18563, consultée le 19/10/2026.
// Les vacances commencent après la classe du dernier jour indiqué ; reprise le matin du jour indiqué.
export const PRESETS = {
  'zoneC-2026-2027': {
    label: '2026-2027',
    zone: 'C',
    source: 'service-public.gouv.fr (actualité A18563), consulté le 19/10/2026',
    start: '2026-09-01',
    end: '2027-07-02',
    periods: [
      { name: 'Période 1', start: '2026-09-01', end: '2026-10-16' },
      { name: 'Période 2', start: '2026-11-02', end: '2026-12-18' },
      { name: 'Période 3', start: '2027-01-04', end: '2027-02-05' },
      { name: 'Période 4', start: '2027-02-22', end: '2027-04-02' },
      { name: 'Période 5', start: '2027-04-19', end: '2027-07-02' },
    ],
    noSchoolDays: [{ date: '2027-05-07', label: 'Pas de classe (pont, toutes zones)' }],
  },
};

export function todayIso(d = new Date()) {
  const y = d.getFullYear(), m = String(d.getMonth() + 1).padStart(2, '0'), day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function frDate(iso, opts = { day: 'numeric', month: 'long', year: 'numeric' }) {
  if (!iso) return '';
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('fr-FR', opts);
}
export function frShort(iso) { return iso ? frDate(iso, { day: '2-digit', month: '2-digit', year: 'numeric' }) : ''; }
export function frDateTime(iso) {
  if (!iso) return '';
  return new Date(iso).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

// ───── Années
export function years() {
  return store.all('year').sort((a, b) => (b.start || '').localeCompare(a.start || ''));
}
export function currentYear() {
  const s = store.getSettings();
  const y = s.currentYearId && store.get(s.currentYearId);
  return y && !y.deletedAt ? y : null;
}
/** Année de PES (professeure stagiaire) ? Réglé année par année : les outils PES (page « PES et visites »,
 *  carnet de réflexion) disparaissent les années où ce n'est pas coché. Années créées avant ce réglage : oui. */
export const isPES = (y = currentYear()) => !!y && y.pes !== false;
/** Situe une date dans l'année : période en cours, vacances entre deux périodes, hors année. */
export function situate(year, date = todayIso()) {
  if (!year) return { kind: 'none' };
  const ps = (year.periods || []).slice().sort((a, b) => a.start.localeCompare(b.start));
  for (let i = 0; i < ps.length; i++) {
    const p = ps[i];
    if (date >= p.start && date <= p.end) return { kind: 'period', period: p, index: i };
    const next = ps[i + 1];
    if (next && date > p.end && date < next.start) return { kind: 'holidays', after: p, before: next };
  }
  if (ps.length && date < ps[0].start) return { kind: 'before', next: ps[0] };
  if (ps.length && date > ps[ps.length - 1].end) return { kind: 'after' };
  return { kind: 'unknown' };
}

// ───── Classes
export function classesOfYear(yearId) {
  return store.all('class').filter(c => c.yearId === yearId).sort((a, b) => a.name.localeCompare(b.name, 'fr'));
}
export function currentClass() {
  const s = store.getSettings();
  const c = s.currentClassId && store.get(s.currentClassId);
  return c && !c.deletedAt ? c : null;
}

// ───── Élèves et inscriptions
// Un élève (identité, contacts) est distinct de ses inscriptions (classe, niveau, dates).
// Ainsi un départ ou une arrivée ne modifie pas les listes des jours précédents.
export function enrollmentsOfClass(classId) {
  return store.all('enrollment').filter(e => e.classId === classId);
}
export function enrollmentsOfStudent(studentId) {
  return store.all('enrollment').filter(e => e.studentId === studentId)
    .sort((a, b) => (a.start || '').localeCompare(b.start || ''));
}
export function isActiveOn(enr, date) {
  return (!enr.start || enr.start <= date) && (!enr.end || enr.end >= date);
}
/** Élèves inscrits dans la classe à une date donnée (par défaut aujourd'hui). */
export function studentsOfClass(classId, { date = todayIso(), includeLeft = false, includeFuture = false } = {}) {
  const out = [];
  for (const e of enrollmentsOfClass(classId)) {
    const active = isActiveOn(e, date);
    const left = e.end && e.end < date;
    const future = e.start && e.start > date;
    if (active || (includeLeft && left) || (includeFuture && future)) {
      const s = store.get(e.studentId);
      if (s && !s.deletedAt) out.push({ student: s, enrollment: e, status: active ? 'actif' : left ? 'parti' : 'à venir' });
    }
  }
  return out.sort((a, b) => fullName(a.student).localeCompare(fullName(b.student), 'fr'));
}
export function fullName(s, order = 'nom') {
  if (!s) return '';
  return order === 'prenom' ? `${s.firstName || ''} ${s.lastName || ''}`.trim() : `${(s.lastName || '').toUpperCase()} ${s.firstName || ''}`.trim();
}
export function age(birthIso, at = todayIso()) {
  if (!birthIso) return null;
  const [by, bm, bd] = birthIso.split('-').map(Number);
  const [y, m, d] = at.split('-').map(Number);
  let a = y - by; if (m < bm || (m === bm && d < bd)) a--;
  return a;
}

// ───── Matières (liste modifiable dans Réglages)
export const DEFAULT_SUBJECTS = ['Français', 'Mathématiques', 'Questionner le monde', 'Langues vivantes', 'Arts plastiques', 'Éducation musicale', 'EPS', 'EMC', 'Autre'];
export function subjects() {
  const s = store.getSettings().subjects;
  return Array.isArray(s) && s.length ? s : DEFAULT_SUBJECTS;
}
/** Domaines (sous-disciplines) proposés pour une discipline : ceux des Réglages, sinon la liste par défaut. */
export const DEFAULT_DOMAINS = {
  'Français': ['Lecture', 'Écriture', 'Oral', 'Vocabulaire', 'Grammaire et orthographe'],
  'Mathématiques': ['Nombres et calculs', 'Grandeurs et mesures', 'Espace et géométrie', 'Organisation et gestion de données', 'Algorithmique et programmation'],
  'Questionner le monde': ['Le vivant', 'La matière', 'Les objets', 'Se repérer dans l’espace', 'Se repérer dans le temps'],
  'Langues vivantes': ['Langue vivante étrangère', 'Langue vivante étrangère 2', 'Langue vivante régionale'],
};
export function subjectDomains(subject) {
  const m = store.getSettings().subjectDomains;
  return (m && Array.isArray(m[subject]) ? m[subject] : DEFAULT_DOMAINS[subject]) || [];
}
/** Disciplines et domaines du cycle 2 (programmes 2026, en vigueur à la rentrée 2026), à ajouter depuis les Réglages. */
export const OFFICIAL_C2_2026 = [
  ['Français', ['Lecture', 'Écriture', 'Oral', 'Vocabulaire', 'Grammaire et orthographe']],
  ['Mathématiques', ['Nombres et calculs', 'Grandeurs et mesures', 'Espace et géométrie', 'Organisation et gestion de données', 'Algorithmique et programmation']],
  ['Histoire-géographie', ['Histoire', 'Géographie']],
  ['Sciences et technologie', ['La matière, les mesures, l’électricité', 'Les êtres vivants dans leur environnement', 'Le corps humain et la santé', 'Les objets techniques au cœur de la société']],
  ['Langues vivantes', ['Langue vivante étrangère', 'Langue vivante étrangère 2', 'Langue vivante régionale']],
  ['Arts plastiques', ['Histoire des arts']],
  ['Éducation musicale', ['Histoire des arts']],
  ['EPS', []],
  ['EMC', []],
  ['Domaines complémentaires', ['Éducation à la vie affective et relationnelle (EVAR)', 'Éducation aux médias et à l’information (EMI)', 'Éducation au développement durable (EDD)', 'Informatique et numérique', 'Éducation à la sécurité routière', 'Formation aux premiers secours', 'Compétences psychosociales', 'Autres compétences transversales']],
];
/** Texte « Discipline : domaine ; domaine » (une ligne par discipline) ↔ listes. */
export function subjectsText(list = subjects()) { return list.map(n => { const d = subjectDomains(n); return d.length ? `${n} : ${d.join(' ; ')}` : n; }).join('\n'); }
export function parseSubjectsText(text) {
  const names = []; const domains = {};
  for (const line of String(text || '').split('\n')) {
    const i = line.indexOf(' : '); const name = (i >= 0 ? line.slice(0, i) : line).trim(); if (!name || names.includes(name)) continue;
    names.push(name); domains[name] = i >= 0 ? [...new Set(line.slice(i + 3).split(';').map(x => x.trim()).filter(Boolean))] : [];
  }
  return { names, domains };
}
/** Ajoute les disciplines et domaines officiels manquants (ne retire rien, garde l'ordre ; « Autre » reste en dernier). */
export function mergeOfficial(text) {
  const { names, domains } = parseSubjectsText(text);
  const out = names.filter(n => n !== 'Autre');
  for (const [n, ds] of OFFICIAL_C2_2026) { if (!out.includes(n)) { out.push(n); domains[n] = []; } domains[n] = [...new Set([...(domains[n] || []), ...ds])]; }
  if (names.includes('Autre') || !names.length) out.push('Autre');
  return out.map(n => (domains[n]?.length ? `${n} : ${domains[n].join(' ; ')}` : n)).join('\n');
}
const PALETTE = ['#2f6f8f', '#b5532f', '#6a8f2f', '#8f2f6a', '#a3801f', '#2f8f7a', '#5a4fa3', '#8f4a2f', '#3f7f3f', '#7a5c8f'];
export function subjectColor(name) {
  if (!name) return '#777';
  const i = subjects().indexOf(name);
  if (i >= 0) return PALETTE[i % PALETTE.length];
  let h = 0; for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return PALETTE[h % PALETTE.length];
}

// ───── Répartition des enseignements avec la binôme
export function owners(cls = currentClass()) {
  const me = store.getSettings().userName || 'Moi';
  const bin = cls?.binome?.name || 'Binôme';
  return hasBinome(cls) ? [['moi', me], ['binome', bin], ['commun', 'Commun']] : [['moi', me], ['commun', 'Commun']];
}
export function ownerLabel(key, cls) { return (owners(cls).find(o => o[0] === key) || [null, ''])[1]; }

// ───── Jours de classe (1 = lundi … 5 = vendredi, 6 = samedi)
/** Classe partagée avec une binôme ? (désactivable : année de PES terminée, temps plein…) */
export function hasBinome(cls) { return !!cls && cls.binome?.active !== false && !!(cls.binome?.name || cls.serviceDays?.length); }
export const JOURS = ['', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'];
export function classDays(cls) { return cls?.classDays?.length ? cls.classDays : [1, 2, 4, 5]; }
export function weekday(iso) { const [y, m, d] = iso.split('-').map(Number); const w = new Date(y, m - 1, d).getDay(); return w === 0 ? 7 : w; }
export function addDays(iso, n) { const [y, m, d] = iso.split('-').map(Number); return todayIso(new Date(y, m - 1, d + n)); }
export function mondayOf(iso) { return addDays(iso, 1 - weekday(iso)); }
export function diffDays(a, b) { const p = (s) => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d); }; return Math.round((p(b) - p(a)) / 86400000); }

// ───── Périodes
export function periodsOf(year) { return (year?.periods || []).slice().sort((a, b) => a.start.localeCompare(b.start)); }
export function periodOfDate(year, date) { return periodsOf(year).find(p => date >= p.start && date <= p.end) || null; }
export function periodLabel(year, periodId) {
  const ps = periodsOf(year); const i = ps.findIndex(p => p.id === periodId);
  return i >= 0 ? `P${i + 1}` : '';
}
/** Semaines d'une période : S1 = semaine contenant le premier jour. */
export function weeksOfPeriod(p) {
  if (!p) return [];
  const out = []; let mon = mondayOf(p.start); let n = 1;
  while (mon <= p.end) { out.push({ n, monday: mon, friday: addDays(mon, 4) }); mon = addDays(mon, 7); n++; }
  return out;
}
export function minutes(hhmm) { if (!hhmm) return 0; const [h, m] = hhmm.split(':').map(Number); return h * 60 + (m || 0); }
export function hhmm(min) { return `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`; }
export function durationLabel(min) { if (!min) return ''; const h = Math.floor(min / 60), m = min % 60; return h ? `${h} h${m ? ' ' + String(m).padStart(2, '0') : ''}` : `${m} min`; }
