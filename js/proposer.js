// Sommaires de manuels et proposition de progression pour la période suivante.
// Tout reste sur l'appareil : le sommaire est tapé ou lu sur une photo (OCR local), jamais envoyé ni publié.
// La proposition part de ce qui a été coché « fait » (progressions et cahier journal) et reste un brouillon modifiable.
import * as store from './store.js';
import * as model from './model.js';
import * as P from './pedago.js';
import * as PL from './planning.js';

// ───────── Lecture d'un sommaire (texte tapé ou lu sur une photo)
const STOP = new Set(['les', 'des', 'une', 'pour', 'avec', 'dans', 'sur', 'aux', 'par', 'leur', 'leurs', 'son', 'ses', 'que', 'qui', 'est', 'et', 'ou', 'du', 'de', 'la', 'le', 'un', 'en', 'à', 'au',
  'chapitre', 'unité', 'leçon', 'séquence', 'module', 'page', 'pages', 'exercices', 'révisions', 'faire', 'savoir', 'connaître']);
export const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
const words = (s) => new Set(norm(s).split(' ').filter(w => w.length >= 3 && !STOP.has(w)).map(w => w.replace(/(s|x)$/, '')));

/**
 * Une ligne par chapitre. Reconnaît « 12 Titre p. 50 », « Chapitre 3 : Titre ..... 24-27 », « Unité 2 - Titre », « Titre 50 ».
 * Les lignes sans lettres, les titres de rubrique (« Sommaire ») et les lignes trop courtes sont ignorés.
 */
export function parseSommaire(text) {
  const out = [];
  for (let raw of String(text || '').split(/\n/)) {
    let line = raw.replace(/[·•|]+/g, ' ').replace(/\s+/g, ' ').trim();
    if (!line || !/\p{L}{3,}/u.test(line) || /^(sommaire|table des mati[eè]res|contents?)$/i.test(line)) continue;
    let n = '', pages = '';
    const head = line.match(/^(?:(?:chapitre|chap\.?|ch\.?|unit[ée]|le[cç]on|s[ée]quence|module|th[eè]me)\s*)?(\d{1,3})\s*[.):\-–—]?\s+(.*)$/i);
    if (head) { n = head[1]; line = head[2]; }
    const tail = line.match(/^(.*?)[\s.…_-]*(?:p(?:ages?|\.)?\s*)?(\d{1,3}(?:\s*[-–à]\s*\d{1,3})?)$/i);
    if (tail && tail[1] && /\p{L}{3,}/u.test(tail[1])) { line = tail[1]; pages = tail[2].replace(/\s+/g, '').replace(/[–à]/g, '-'); }
    const title = line.replace(/[\s.…_:–—-]+$/, '').trim();
    if (title.length < 3) continue;
    out.push({ n, title, pages });
  }
  return out;
}

/** Notion de la programmation la plus proche d'un titre de chapitre (mots en commun), ou null. */
export function matchNotion(title, notions) {
  const a = words(title); if (!a.size) return null;
  let best = null, score = 0;
  for (const n of notions) {
    const b = words(`${n.title} ${n.subdomain || ''}`); if (!b.size) continue;
    const common = [...a].filter(w => b.has(w)).length;
    const sc = common / Math.min(a.size, b.size);
    if (common && sc > score) { score = sc; best = n; }
  }
  return score >= 0.5 ? best : null;
}

/** Notions des programmations de la classe pour une discipline (et un niveau si donné). */
export function notionsFor(cls, subject, levels = []) {
  return P.ofClass('programmation', cls.id).filter(p => (!subject || p.subject === subject) && (!levels.length || !p.level || levels.includes(p.level)))
    .flatMap(p => P.notionsOf(p.id));
}

// ───────── Ce qui est fait
/** État d'une notion : progressions (Réalisé / En cours…) complétées par le cahier journal (séances des séquences liées cochées faites). */
export function notionDone(n) {
  const st = P.notionStatus(n);
  if (st === 'terminée' || st === 'à reprendre') return st;
  const seqs = store.all('sequence').filter(s => (s.notionIds || []).includes(n.id));
  const ids = seqs.flatMap(s => P.sessionsOfSequence(s.id).map(x => x.id));
  if (ids.length) {
    const j = P.journalProgress(ids);
    if (j.done === j.total) return 'terminée';
    if (j.done || j.partial) return 'commencée';
  }
  return st;
}

/** Jours de classe d'une période pour l'enseignante (vacances, fériés et jours du binôme retirés). */
export function classDays(cls, per) {
  let n = 0;
  for (let d = per.start; d <= per.end; d = model.addDays(d, 1)) {
    if (PL.isSchoolDay(cls, d).ok && PL.isMyDay(cls, d)) n++;
  }
  return n;
}

// ───────── Proposition
/**
 * Lignes proposées pour la période « to », discipline par discipline.
 * source « programme » : notions non terminées des périodes passées (reportées) puis notions prévues sur la période.
 * source « manuel » : chapitres du sommaire dans l'ordre, à partir du premier chapitre pas encore fait.
 */
export function propose({ cls, to, source = 'programme', manualId = null, programmationIds = null }) {
  const year = store.get(cls.yearId);
  const periods = model.periodsOf(year);
  const ti = periods.findIndex(p => p.id === to.id);
  const before = new Set(periods.slice(0, Math.max(0, ti)).map(p => p.id));
  const W = Math.max(1, model.weeksOfPeriod(to).length);
  const progs = P.ofClass('programmation', cls.id).filter(p => !programmationIds || programmationIds.includes(p.id));
  const rows = [];
  const stats = { done: 0, reported: 0 };
  for (const prog of progs) {
    const notions = P.notionsOf(prog.id);
    const doneSet = new Set(notions.filter(n => notionDone(n) === 'terminée').map(n => n.id));
    stats.done += notions.filter(n => before.has(n.periodId) && doneSet.has(n.id)).length;
    let items = [];
    const man = source === 'manuel' ? store.get(manualId) : null;
    if (man && (!man.subject || man.subject === prog.subject) && (man.chapters || []).length) {
      const ch = man.chapters;
      const isDone = (c) => c.done || (c.notionId && doneSet.has(c.notionId));
      const lastDone = ch.reduce((k, c, i) => isDone(c) ? i : k, -1);
      const todo = ch.filter(c => !isDone(c));
      const reported = todo.filter(c => ch.indexOf(c) < lastDone);
      const next = todo.filter(c => ch.indexOf(c) > lastDone).slice(0, Math.max(1, W - reported.length));
      items = [...reported, ...next].map(c => ({ title: c.title, notionIds: c.notionId ? [c.notionId] : [], src: `Manuel · ${c.n ? `ch. ${c.n}` : c.title}${c.pages ? ` · p. ${c.pages}` : ''}`, reported: reported.includes(c), chapterId: c.id }));
    } else if (source === 'programme' || !man) {
      const late = notions.filter(n => before.has(n.periodId) && !doneSet.has(n.id));
      const planned = notions.filter(n => n.periodId === to.id && !doneSet.has(n.id));
      items = [...late.map(n => ({ title: n.title, notionIds: [n.id], src: `Programmation${n.subdomain ? ` · ${n.subdomain}` : ''}`, reported: true, fromPeriod: periods.findIndex(p => p.id === n.periodId) + 1 })),
        ...planned.map(n => ({ title: n.title, notionIds: [n.id], src: `Programmation${n.subdomain ? ` · ${n.subdomain}` : ''}`, reported: false }))];
    }
    stats.reported += items.filter(i => i.reported).length;
    items.forEach((it, i) => rows.push({ key: store.uid(), include: true, programmationId: prog.id, subject: prog.subject, level: prog.level || '',
      week: Math.min(W, 1 + Math.floor(i * W / Math.max(1, items.length))), ...it }));
  }
  return { rows, weeks: W, stats };
}

/** Écrit la proposition validée dans les progressions de la période (une par discipline) ; rien n'est écrasé : les lignes déjà présentes sont gardées. */
export async function apply(cls, to, rows) {
  const ops = []; let added = 0;
  const bySub = new Map();
  for (const r of rows.filter(r => r.include && r.title.trim())) {
    const k = `${r.subject}|${r.level}`; if (!bySub.has(k)) bySub.set(k, []); bySub.get(k).push(r);
  }
  for (const [k, list] of bySub) {
    const [subject, level] = k.split('|');
    const prog = list[0].programmationId ? store.get(list[0].programmationId) : null;
    const existing = P.ofClass('progression', cls.id).find(p => p.periodId === to.id && p.subject === subject && (p.level || '') === level);
    const have = new Set((existing?.rows || []).flatMap(r => [...(r.notionIds || []).map(id => `n:${id}`), `t:${norm(r.title)}`]));
    const fresh = list.filter(r => !(r.notionIds || []).some(id => have.has(`n:${id}`)) && !have.has(`t:${norm(r.title)}`))
      .sort((a, b) => a.week - b.week)
      .map(r => ({ id: store.uid(), week: r.week, sequenceId: null, title: r.title.trim(), objective: '', support: r.src || '', status: 'À venir', adjustments: r.reported ? 'reporté' : '', extra: {}, notionIds: r.notionIds || [] }));
    added += fresh.length;
    if (!fresh.length) continue;
    if (existing) ops.push({ id: existing.id, patch: { rows: [...(existing.rows || []), ...fresh] } });
    else ops.push({ create: { type: 'progression', data: { classId: cls.id, subject, level, subdomain: '', periodId: to.id, programmationId: prog?.id || null, owner: prog?.owner || '', extraColumns: [], rows: fresh } } });
  }
  if (ops.length) await store.batch(ops, `Progression proposée (${added} ligne${added > 1 ? 's' : ''})`);
  return added;
}
