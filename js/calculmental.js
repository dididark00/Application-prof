// Calcul mental du jour : une série de 10 calculs générée d'après les notions de maths de la période
// (tables, compléments, doubles et moitiés, additions et soustractions, numération). Même série toute la journée.
import * as store from './store.js';
import * as model from './model.js';
import * as P from './pedago.js';
import { rng, fr } from './exercices.js';

const int = (r, a, b) => a + Math.floor(r() * (b - a + 1));
const pick = (r, l) => l[Math.floor(r() * l.length)];
/** Familles de calculs : mot-clé repéré dans les notions → générateur { q, a }. */
export const KINDS = {
  tables: { label: 'Tables de multiplication', match: /table|multipli/i, gen: (r, o) => { const t = pick(r, o.tables?.length ? o.tables : [2, 3, 4, 5]); const b = int(r, 2, 10); return r() < 0.5 ? { q: `${t} × ${b}`, a: t * b } : { q: `${b} × ${t}`, a: t * b }; } },
  complements: { label: 'Compléments', match: /compl[ée]ment/i, gen: (r) => { const to = pick(r, [10, 100, 100, 1000]); const n = to === 10 ? int(r, 1, 9) : to === 100 ? int(r, 1, 9) * 10 + (r() < 0.5 ? 0 : int(r, 1, 9)) : int(r, 1, 9) * 100; return { q: `${fr(n)} + … = ${fr(to)}`, a: to - n }; } },
  doubles: { label: 'Doubles et moitiés', match: /double|moiti[ée]/i, gen: (r) => { const n = pick(r, [int(r, 6, 25), int(r, 1, 9) * 10, int(r, 1, 5) * 100]); return r() < 0.5 ? { q: `Double de ${fr(n)}`, a: n * 2 } : { q: `Moitié de ${fr(n * 2)}`, a: n }; } },
  additions: { label: 'Additions et soustractions', match: /addition|soustraction|calcul|somme|diff[ée]rence/i, gen: (r) => { const a = int(r, 12, 99), b = int(r, 3, 29); return r() < 0.55 ? { q: `${a} + ${b}`, a: a + b } : { q: `${a + b} − ${b}`, a } ; } },
  dizaines: { label: 'Ajouter ou retirer 10, 100', match: /dizaine|centaine|\+ ?10|100/i, gen: (r) => { const n = int(r, 120, 980), k = pick(r, [10, 100, 20, 200]); return r() < 0.5 ? { q: `${fr(n)} + ${k}`, a: n + k } : { q: `${fr(n)} − ${k}`, a: n - k }; } },
  numeration: { label: 'Numération', match: /num[ée]ration|nombres? (jusqu|à)|d[ée]compos|millier|10 ?000/i, gen: (r) => { const c = int(r, 1, 9), d = int(r, 0, 9), u = int(r, 0, 9); const pl = (n, w) => `${n} ${w}${n > 1 ? 's' : ''}`; return r() < 0.5 ? { q: `${pl(c, 'centaine')} ${pl(d, 'dizaine')} ${pl(u, 'unité')}`, a: c * 100 + d * 10 + u } : { q: `Combien de dizaines dans ${fr(c * 100 + d * 10 + u)} ?`, a: c * 10 + d }; } },
  fois10: { label: 'Multiplier par 10, 100', match: /× ?10|fois 10|par 10/i, gen: (r) => { const n = int(r, 2, 99), k = pick(r, [10, 100]); return { q: `${n} × ${k}`, a: n * k }; } },
};
const DEFAULT = ['additions', 'complements', 'doubles', 'tables'];

/** Notions de maths de la période (programmations de la classe). */
function mathsNotions(cls, date) {
  const per = model.periodOfDate(store.get(cls.yearId), date);
  return P.ofClass('programmation', cls.id).filter(p => !p.deletedAt && /math/i.test(p.subject || ''))
    .flatMap(p => P.notionsOf(p.id)).filter(n => !n.deletedAt && (n.allYear || !n.periodId || n.periodId === per?.id));
}
/** Familles retenues pour la date (d'après les notions), et les tables citées (« table de 3 et 4 »). */
export function kindsFor(cls, date) {
  const text = cls ? mathsNotions(cls, date).map(n => `${n.title || ''} ${n.subdomain || ''}`).join(' · ') : '';
  const kinds = Object.keys(KINDS).filter(k => KINDS[k].match.test(text));
  const tables = [...new Set([...text.matchAll(/tables? (?:de |du )?((?:\d+(?:\s*(?:,|et|à|-)\s*)?)+)/gi)].flatMap(m => m[1].match(/\d+/g) || []).map(Number).filter(n => n >= 2 && n <= 10))];
  return { kinds: kinds.length ? kinds : DEFAULT, tables, fromNotions: kinds.length > 0 };
}
const seedOf = (date, extra = 0) => Number(date.replace(/-/g, '')) + extra;
/** La série du jour : 10 calculs, toujours la même pour une date (« Nouvelle série » change la graine). */
export function seriesFor(cls, date = model.todayIso(), { count = 10, extra = 0 } = {}) {
  const { kinds, tables } = kindsFor(cls, date);
  const r = rng(seedOf(date, extra)); const out = []; let guard = 0;
  while (out.length < count && guard++ < 500) {
    const k = kinds[out.length % kinds.length];
    const x = KINDS[k].gen(r, { tables });
    if (out.some(y => y.q === x.q)) continue;
    out.push({ ...x, kind: k });
  }
  return out;
}
export const calculOn = () => !store.getSettings().calculMental?.off;
