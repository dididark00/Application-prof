// Génère js/prog-modeles-gen.js : propositions de programmation pour le cycle 2 (CP, CE1, CE2)
// à partir des référentiels officiels déjà présents dans data/programmes (aucune autre source).
// Règles de répartition (documentées dans le fichier produit) :
//  - repère officiel : quand le texte du programme situe lui-même la notion (« En fin de période 1 »,
//    « deuxième et troisième périodes »…), la citation exacte est gardée ;
//  - sinon proposition : chaque domaine avance en parallèle sur P1 à P5 (étalé dans l'ordre du programme),
//    ou par blocs successifs (thèmes, modules d'EPS), selon la discipline.
// Usage : node tools/prog-gen.mjs
import { readFileSync, writeFileSync } from 'node:fs';

const pack = (id) => JSON.parse(readFileSync(new URL(`../data/programmes/${id}.json`, import.meta.url), 'utf8'));
const LEVELS = ['CP', 'CE1', 'CE2'];
const clean = (s) => String(s || '').replace(/\s+/g, ' ').replace(/\s*›\s*$/, '').trim();
// Petites coquilles d'extraction du PDF officiel (espaces parasites, intitulés de colonnes répétés).
const FIX = [[/\bPaysages : (?=[a-zé])/g, ''], [/Paysages : • /g, '• '], [/• ([a-zé’' -]+?) ; - \1 ;/g, '• $1 ;'], [/\bpeu t être\b/g, 'peut être'], [/\bfleur s\b/g, 'fleurs'], [/\bobjet s\b/g, 'objets'], [/\ble s livres/g, 'les livres'], [/jusq u’à/g, 'jusqu’à'], [/à l’aide de s /g, 'à l’aide des '], [/ qu e /g, ' que '], [/donné es/g, 'données'], [/nombre s jusqu/g, 'nombres jusqu'], [/\s+([,.])/g, '$1'], [/(\S);/g, '$1 ;'], [/ ;(?=\S)/g, ' ; ']];
const fix = (s) => FIX.reduce((x, [r, v]) => x.replace(r, v), s);
const short = (s, n = 170) => { s = fix(clean(s)); return s.length > n ? s.slice(0, n - 1).replace(/\s+\S*$/, '') + '…' : s; };

/** Répartit une liste dans l'ordre sur P1..P5 (ou sur les périodes données). */
function spread(list, periods = [1, 2, 3, 4, 5]) {
  const n = list.length; return list.map((x, i) => [periods[Math.min(periods.length - 1, Math.floor(i * periods.length / Math.max(1, n)))], x]);
}
/** Blocs successifs : les groupes (thèmes) se suivent, chacun sur une part de l'année proportionnelle à sa taille. */
function blocks(groups, periods = [1, 2, 3, 4, 5]) {
  const total = groups.reduce((t, g) => t + g.items.length, 0); let done = 0; const out = [];
  for (const g of groups) {
    const start = Math.min(periods.length - 1, Math.floor(done * periods.length / Math.max(1, total)));
    const end = Math.min(periods.length - 1, Math.max(start, Math.ceil((done + g.items.length) * periods.length / Math.max(1, total)) - 1));
    out.push(...spread(g.items, periods.slice(start, end + 1))); done += g.items.length;
  }
  return out;
}
const groupBy = (items, key) => { const m = new Map(); for (const i of items) { const k = key(i); if (!m.has(k)) m.set(k, []); m.get(k).push(i); } return [...m].map(([k, items]) => ({ key: k, items })); };
const notion = (period, subdomain, i, quote = '') => [period, subdomain, short(i.label), [i.code], quote];

// ───────── Français CP/CE1 : repères de période lus dans le programme, le reste étalé par domaine.
const ORD = { une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5 };
function frMarker(sub) {
  const s = clean(sub);
  let m;
  if ((m = s.match(/Au cours des périodes 1 à 5/))) return [0, m[0]];
  if ((m = s.match(/(En|À la) fin de (la )?période (\d)/i))) return [Number(m[3]), m[0]];
  if ((m = s.match(/Dès la fin de la période (\d)/i))) return [Number(m[1]), m[0]];
  if ((m = s.match(/À l’issue de la période (\d)/i))) return [Number(m[1]), m[0]];
  if ((m = s.match(/(À partir de|Dès) la (\d) ?(e )?période/i))) return [Number(m[2]), m[0]];
  if ((m = s.match(/Dès la fin de la (\d) période/i))) return [Number(m[1]), m[0]];
  if ((m = s.match(/(À partir de|Dès) la période (\d)/i))) return [Number(m[2]), m[0]];
  if ((m = s.match(/En milieu d’année/i))) return [3, m[0]];
  if ((m = s.match(/Dès le début de l’année|Dès les premières semaines/i))) return [0, m[0]];
  if ((m = s.match(/(En|À la) fin d(e l)?’année/i))) return [0, m[0]];
  if ((m = s.match(/En cours d’année/i))) return [0, m[0]];
  return null;
}
const FR_SUB = (d) => (/Grammaire/.test(d) ? 'Grammaire et orthographe' : d);
function francais(level) {
  const items = pack('fr2024').items.filter(i => i.levels.includes(level));
  const out = []; const rest = [];
  for (const i of items) { const mk = frMarker(i.subdomain); if (mk) out.push(notion(mk[0], FR_SUB(i.domain), i, mk[1])); else rest.push(i); }
  for (const g of groupBy(rest, i => FR_SUB(i.domain))) for (const [p, i] of spread(g.items)) out.push(notion(p, g.key, i));
  return out;
}

// ───────── Mathématiques CP/CE1 : nombres et calcul étalés (spirale), grandeurs et géométrie par blocs, problèmes toute l'année.
function maSub(i) {
  const s = clean(i.subdomain), d = clean(i.domain);
  if (/fractions/i.test(s)) return 'Fractions';
  if (/opérations/i.test(s)) return 'Opérations';
  if (/calcul mental|faits numériques|calculer mentalement/i.test(s)) return 'Calcul mental';
  if (/problèmes/i.test(s)) return 'Problèmes';
  if (/Nombres/i.test(d)) return 'Nombres';
  if (/Grandeurs/i.test(d)) return 'Grandeurs et mesures';
  if (/Espace/i.test(d)) return 'Espace et géométrie';
  return 'Données';
}
// Ajustements pédagogiques (toujours des propositions) : objectifs de fin d'année travaillés toute l'année,
// techniques et notions qui demandent des prérequis plus tard dans l'année ; intitulés illisibles dans l'extraction du PDF.
const MA_ADJUST = {
  CP: [[/suite écrite et la suite orale des nombres/, 0], [/tables d’addition/, 0], [/additions en colonnes/, 4], [/sens de la multiplication/, 5], [/doubles et les moitiés/, 0]],
  CE1: [[/suite écrite et la suite orale des nombres jusqu’à mille/, 0], [/tables d’addition/, 0], [/tables de multiplication/, 0], [/additions et des soustractions en colonnes/, 2], [/parité/, 3]],
};
const MA_TITLES = {
  'MA.CE1.16': 'Interpréter, représenter, écrire et lire des fractions d’un tout partagé en parts égales.',
  'MA.CE1.17': 'Interpréter, représenter, écrire et lire des fractions comme trois huitièmes.',
  'MA.CE1.18': 'Connaitre et utiliser les mots « numérateur » et « dénominateur ».',
  'MA.CE1.19': 'Comparer des fractions ayant le même dénominateur.',
  'MA.CE1.20': 'Comparer des fractions dont le numérateur est 1.',
  'MA.CE1.21': 'Additionner et soustraire des fractions de même dénominateur.',
};
function maths(level) {
  const items = pack('ma2024').items.filter(i => i.levels.includes(level)).map(i => (MA_TITLES[i.code] ? { ...i, label: MA_TITLES[i.code] } : i));
  const out = [];
  for (const g of groupBy(items, maSub)) {
    if (g.key === 'Problèmes') { for (const i of g.items) out.push(notion(0, g.key, i)); continue; }
    if (['Grandeurs et mesures', 'Espace et géométrie'].includes(g.key)) { for (const [p, i] of blocks(groupBy(g.items, x => clean(x.subdomain).split('›')[0]))) out.push(notion(p, g.key, i)); continue; }
    if (g.key === 'Données') { for (const [p, i] of spread(g.items, [3, 5])) out.push(notion(p, g.key, i)); continue; }
    for (const [p, i] of spread(g.items, g.key === 'Fractions' ? [2, 3, 4, 5] : undefined)) out.push(notion(p, g.key, i));
  }
  for (const r of out) { const adj = (MA_ADJUST[level] || []).find(([re]) => re.test(r[2])); if (adj) r[0] = adj[1]; }
  return out;
}

// ───────── Histoire-géographie : durées et périodes données par le programme (« trois périodes », « quatrième et cinquième périodes »).
const ORDN = { première: 1, deuxième: 2, troisième: 3, quatrième: 4, cinquième: 5 };
function themeSpan(sub) {
  const s = clean(sub);
  const par = s.match(/\(([^()]*périodes?)\)?\s*$/) || s.match(/\(([^()]*périodes?)/);
  if (!par) return null;
  const txt = par[1].trim();
  const ords = [...txt.matchAll(/(première|deuxième|troisième|quatrième|cinquième)/g)].map(m => ORDN[m[1]]);
  if (ords.length) { const a = Math.min(...ords), b = Math.max(...ords); return { periods: Array.from({ length: b - a + 1 }, (_, k) => a + k), quote: txt, fixed: true }; }
  const n = txt.match(/\b(une|deux|trois|quatre|cinq)\b/); return n ? { length: ORD[n[1]], quote: txt, fixed: false } : null;
}
function hg(level) {
  const items = pack('hg2026c2').items.filter(i => i.levels.includes(level));
  const out = [];
  for (const stream of groupBy(items, i => clean(i.domain))) {
    let next = 1;
    const themes = groupBy(stream.items, i => clean(i.subdomain));
    const spans = themes.map(t => themeSpan(t.key));
    if (spans.every(s => !s)) { for (const [p, i] of blocks(themes)) out.push(notion(p, stream.key, i)); continue; }
    // Intitulés tronqués : les thèmes sans durée lisible se partagent, dans l'ordre et selon leur taille,
    // les périodes laissées libres entre leurs voisins (sans citation).
    for (let k = 0; k < spans.length; k++) {
      if (spans[k]) continue;
      let j = k; while (j < spans.length && !spans[j]) j++;
      const prevEnd = k ? Math.max(...(spans[k - 1].periods || [0])) : 0; const nextStart = spans[j]?.fixed ? spans[j].periods[0] : 6;
      const free = []; for (let q = prevEnd + 1; q < nextStart; q++) free.push(q);
      const run = themes.slice(k, j); const tot = run.reduce((a, x) => a + x.items.length, 0); let done = 0;
      // Chaque thème reçoit des périodes entières (au moins une), au prorata de son nombre d'objectifs.
      const n = free.length; let used = 0;
      run.forEach((x, r) => { const left = run.length - r - 1; const want = r === run.length - 1 ? n - used : Math.max(1, Math.min(n - used - left, Math.round(n * x.items.length / tot)));
        const ps = n ? free.slice(used, used + Math.max(1, want)) : []; used += Math.max(1, want); void done;
        spans[k + r] = { periods: ps.length ? ps : [Math.min(5, prevEnd + 1)], quote: '', fixed: true }; });
      k = j - 1;
    }
    themes.forEach((t, k) => {
      const sp = spans[k];
      let periods = sp.fixed ? sp.periods : Array.from({ length: sp.length }, (_, j) => Math.min(5, next + j));
      if (!sp.fixed && k === themes.length - 1) periods = Array.from({ length: 6 - Math.min(5, next) }, (_, j) => Math.min(5, next) + j); // le dernier thème va jusqu'en P5
      if (!sp.fixed) next = Math.min(5, next + sp.length); else next = Math.min(5, Math.max(...periods) + 1);
      periods = [...new Set(periods)];
      for (const [p, i] of spread(t.items, periods)) out.push(notion(p, stream.key, i, sp.fixed ? sp.quote : ''));
    });
  }
  return out;
}

// ───────── Sciences et technologie : un domaine après l'autre ; le vivant au printemps (plantations, élevages).
const ST_ORDER = ['matière', 'corps', 'objets', 'vivant'];
function sciences(level) {
  const items = pack('st2026c2').items.filter(i => i.levels.includes(level));
  const doms = groupBy(items, i => clean(i.domain)).sort((a, b) => ST_ORDER.findIndex(k => a.key.toLowerCase().includes(k)) - ST_ORDER.findIndex(k => b.key.toLowerCase().includes(k)));
  return blocks(doms).map(([p, i]) => notion(p, clean(i.domain), i));
}

// ───────── EPS : un champ d'apprentissage par période (modules de 6 à 10 séances), endurance à l'automne, activités d'extérieur au printemps.
function eps(level) {
  const items = pack('eps2026c2').items.filter(i => i.levels.includes(level));
  const out = [];
  for (const d of groupBy(items, i => clean(i.domain))) {
    const k = d.key.toLowerCase();
    if (k.startsWith('se déplacer')) {
      const subs = groupBy(d.items, i => clean(i.subdomain));
      subs.forEach((s, j) => s.items.forEach(i => out.push(notion(j === 0 ? 1 : 5, d.key, i))));
    } else if (k.includes('coopérer')) d.items.forEach(i => out.push(notion(2, d.key, i)));
    else if (k.includes('exprimer')) d.items.forEach(i => out.push(notion(3, d.key, i)));
    else if (k.includes('équilibres')) d.items.forEach(i => out.push(notion(/aquatique/i.test(i.subdomain) ? 0 : 4, d.key, i)));
    else d.items.forEach(i => out.push(notion(0, d.key, i)));
  }
  return out;
}

// ───────── Langues vivantes, EMC : chaque domaine avance en spirale sur toute l'année.
const lvSub = (d) => clean(d).split(':')[0].trim();
const langues = (level) => groupBy(pack('lv2026c2').items.filter(i => i.levels.includes(level)), i => lvSub(i.domain)).flatMap(g => spread(g.items).map(([p, i]) => notion(p, g.key, i)));
const emc = (level) => { const items = pack('emc2024').items.filter(i => i.levels.includes(level)); return spread(items).map(([p, i]) => notion(p, clean(i.domain), i)); };

// ───────── Arts : compétences travaillées toute l'année, au fil des projets.
const arts = (level, sub) => pack('arts2020c2').items.filter(i => i.levels.includes(level) && clean(i.subdomain) === sub).map(i => notion(0, sub, i));

// ───────── Programmes 2020 (encore en vigueur en CE1 et CE2 en 2026-2027) : attendus de fin de cycle, étalés sur l'année.
const qlm2020 = (level) => groupBy(pack('qlm2020').items.filter(i => i.levels.includes(level)), i => clean(i.subdomain)).flatMap(g => spread(g.items).map(([p, i]) => notion(p, /espace/i.test(g.key) ? 'L’espace et le temps' : 'Le vivant, la matière, les objets', i)));
const eps2020 = (level) => blocks(groupBy(pack('eps2020c2').items.filter(i => i.levels.includes(level)), i => clean(i.subdomain))).map(([p, i]) => notion(/sécurit|aménagé/i.test(i.label) ? 0 : p, short(i.subdomain, 60), i));
const lv2020 = (level) => pack('lv2020c2').items.filter(i => i.levels.includes(level)).map(i => notion(0, 'Activités langagières', i));

const SRC = {
  fr: 'Programme de français du cycle 2 (BO n° 41 du 31 octobre 2024)', ma: 'Programme de mathématiques du cycle 2 (BO n° 41 du 31 octobre 2024)',
  hg: 'Programme d’histoire-géographie du cycle 2 (2026)', st: 'Programme de sciences et technologie du cycle 2 (2026)', eps: 'Programme d’EPS du cycle 2 (2026)',
  lv: 'Programme de langues vivantes du cycle 2 (2026)', emc: 'Programme d’enseignement moral et civique (2024)', arts: 'Programme d’enseignements artistiques du cycle 2 (2020)',
};
const out = [];
const add = (subject, level, source, packId, rows, subdomains) => { if (rows.length) out.push({ subject, level, source: `${source}, partie ${level}`, pack: packId, subdomains: subdomains || [...new Set(rows.map(r => r[1]))], rows }); };
for (const lv of LEVELS) {
  if (lv !== 'CE2') {
    add('Français', lv, SRC.fr, 'fr2024', francais(lv), ['Lecture', 'Écriture', 'Oral', 'Vocabulaire', 'Grammaire et orthographe']);
    add('Mathématiques', lv, SRC.ma, 'ma2024', maths(lv), ['Nombres', 'Opérations', 'Fractions', 'Calcul mental', 'Problèmes', 'Grandeurs et mesures', 'Espace et géométrie', 'Données']);
  }
  add('Histoire-géographie', lv, SRC.hg, 'hg2026c2', hg(lv), ['Histoire', 'Géographie']);
  add('Sciences et technologie', lv, SRC.st, 'st2026c2', sciences(lv));
  add('EPS', lv, SRC.eps, 'eps2026c2', eps(lv));
  add('Langues vivantes', lv, SRC.lv, 'lv2026c2', langues(lv));
  add('EMC', lv, SRC.emc, 'emc2024', emc(lv));
  add('Arts plastiques', lv, SRC.arts, 'arts2020c2', arts(lv, 'Arts plastiques'));
  add('Éducation musicale', lv, SRC.arts, 'arts2020c2', arts(lv, 'Éducation musicale'));
  add('Questionner le monde', lv, 'Programme du cycle 2 (2020), Questionner le monde', 'qlm2020', qlm2020(lv), ['Le vivant, la matière, les objets', 'L’espace et le temps']);
  add('EPS', lv, 'Programme d’EPS du cycle 2 (2020)', 'eps2020c2', eps2020(lv));
  add('Langues vivantes', lv, 'Programme de langues vivantes du cycle 2 (2020)', 'lv2020c2', lv2020(lv), ['Activités langagières']);
}
const body = out.map(m => `  { subject: ${JSON.stringify(m.subject)}, level: '${m.level}', source: ${JSON.stringify(m.source)}, pack: '${m.pack}', subdomains: ${JSON.stringify(m.subdomains)},\n    rows: [\n${m.rows.map(r => `      ${JSON.stringify(r)},`).join('\n')}\n    ] },`).join('\n');
writeFileSync(new URL('../js/prog-modeles-gen.js', import.meta.url), `// Fichier produit par tools/prog-gen.mjs — ne pas modifier à la main.
// Propositions de programmation du cycle 2, construites à partir des référentiels officiels de data/programmes.
// Repère officiel (5e valeur) : citation exacte du programme qui situe la notion dans l'année. Sinon : proposition.
// Période 0 = toute l'année. Répartition : français et mathématiques en spirale par domaine ; histoire-géographie
// selon les durées du programme ; sciences par domaines successifs (le vivant au printemps) ; EPS un champ par période ;
// langues vivantes et EMC en spirale ; arts toute l'année.
export const GEN = [
${body}
];
`);
console.log(out.map(m => `${m.subject} ${m.level} : ${m.rows.length} notions, ${m.rows.filter(r => r[4]).length} repères`).join('\n'));
