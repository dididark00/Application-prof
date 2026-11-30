// Veille gratuite des nouveaux programmes (exécutée chaque mois par GitHub Actions, gratuit pour un dépôt public).
// Lit le flux RSS du Bulletin officiel, garde les textes qui parlent de programmes de l'école (maternelle, cycles 1 à 3),
// et écrit veille/programmes.json, lu ensuite par l'application. Aucune donnée personnelle n'est concernée.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';

const OUT = new URL('../veille/programmes.json', import.meta.url);
const LIST = 'https://www.education.gouv.fr/les-flux-rss-de-l-education-nationale-12644';
const KNOWN = ['https://www.education.gouv.fr/rss/bo', 'https://www.education.gouv.fr/rss/bulletin-officiel'];
const UA = { 'user-agent': 'Classeur-veille-programmes (application libre pour enseignants ; github.com/dididark00/Application-prof)' };

const prev = existsSync(OUT) ? JSON.parse(readFileSync(OUT, 'utf8')) : { items: [] };
const decode = (s) => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#039;|&apos;/g, '\'').replace(/<[^>]+>/g, '').trim();
const tag = (x, t) => { const m = x.match(new RegExp(`<${t}[^>]*>([\\s\\S]*?)</${t}>`, 'i')); return m ? decode(m[1]) : ''; };

async function get(url) { const r = await fetch(url, { headers: UA, redirect: 'follow' }); if (!r.ok) throw new Error(`${url} : ${r.status}`); return r.text(); }

async function findFeed() {
  const cands = [...KNOWN];
  try {
    const html = await get(LIST);
    for (const m of html.matchAll(/href="([^"]+)"[^>]*>([\s\S]{0,200}?)<\/a>/gi)) {
      const href = new URL(m[1], LIST).href; const label = decode(m[2]).toLowerCase();
      if (/rss|xml|feed/i.test(href) && /bulletin/.test(label)) cands.unshift(href);
    }
  } catch (e) { console.warn('Liste des flux illisible :', e.message); }
  for (const u of [...new Set(cands)]) {
    try { const x = await get(u); if (/<rss|<feed/i.test(x) && /bulletin/i.test(tag(x, 'title'))) return { url: u, xml: x }; } catch { /* candidat suivant */ }
  }
  return null;
}

const SCHOOL = /(école|maternelle|élémentaire|collège|SEGPA|cycle (1|2|3|4)|cycles? des apprentissages|\bCP\b|\bCE1\b|\bCE2\b|\bCM1\b|\bCM2\b|sixième|cinquième|quatrième|troisième)/i;
const PROG = /(programme|programmes|attendus de fin|repères annuels|socle commun)/i;

const feed = await findFeed();
const out = { checkedAt: new Date().toISOString(), ok: !!feed, source: feed?.url || null, items: prev.items || [] };
if (feed) {
  const items = [...feed.xml.matchAll(/<(item|entry)[\s>][\s\S]*?<\/\1>/gi)].map(m => m[0]).map(x => ({
    title: tag(x, 'title'), link: tag(x, 'link') || (x.match(/<link[^>]+href="([^"]+)"/i) || [])[1] || '',
    date: (() => { const d = new Date(tag(x, 'pubDate') || tag(x, 'updated') || tag(x, 'published') || tag(x, 'dc:date')); return isNaN(d) ? null : d.toISOString().slice(0, 10); })(),
    text: tag(x, 'description') || tag(x, 'summary') }));
  const hits = items.filter(i => PROG.test(`${i.title} ${i.text}`) && SCHOOL.test(`${i.title} ${i.text}`)).map(({ title, link, date }) => ({ title, link, date }));
  const seen = new Set(out.items.map(i => i.link));
  for (const h of hits) if (h.link && !seen.has(h.link)) out.items.push(h);
  out.items.sort((a, b) => (b.date || '').localeCompare(a.date || '')); out.items = out.items.slice(0, 40);
  console.log(`Flux : ${feed.url} — ${items.length} texte(s), ${hits.length} sur les programmes de l’école.`);
} else console.warn('Flux du Bulletin officiel introuvable : rien de changé.');
writeFileSync(OUT, `${JSON.stringify(out, null, 2)}\n`);
