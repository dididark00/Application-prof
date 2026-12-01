// Déroulés par discipline : phases nommées selon la discipline (arts plastiques, sciences…), modèle de fiche inchangé.
// Données fictives uniquement.
import { chromium } from 'playwright';
const BASE = process.env.BASE || 'http://localhost:8080/';
let passed = 0, failed = 0;
const browser = await chromium.launch();
const ctx = await browser.newContext({ locale: 'fr-FR', viewport: { width: 1280, height: 900 }, bypassCSP: true });
const page = await ctx.newPage();
const errors = []; page.on('pageerror', e => errors.push(e.message)); page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
async function test(name, fn) { try { await fn(); passed++; console.log(`✔ ${name}`); } catch (e) { failed++; console.log(`✘ ${name}\n   `, e.message); } }
const assert = (c, m) => { if (!c) throw new Error(m); };
const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${m} — attendu ${JSON.stringify(b)}, obtenu ${JSON.stringify(a)}`); };
const go = async (hash) => { await page.evaluate(h => { location.hash = h; }, hash); await page.waitForTimeout(450); };
const titles = (id) => page.evaluate(async (sid) => (await import('./js/store.js')).get(sid).phases.map(p => p.title), id);

await page.goto(BASE); await page.waitForFunction(() => window.__classeurReady === true);
await page.evaluate(async () => (await import('./js/demo.js')).loadDemo()); await page.waitForTimeout(400);
const newFiche = (subject) => page.evaluate(async (sub) => { const M = await import('./js/model.js'); const S = await import('./js/pages/seance.js'); return (await S.newSession(M.currentClass(), { subject: sub })).id; }, subject);

let arts;
await test('Nouvelle fiche en arts plastiques : phases d’arts (installation, motivation, pratique, verbalisation, lien aux œuvres)', async () => {
  arts = await newFiche('Arts plastiques'); await page.waitForTimeout(400);
  const t = await titles(arts);
  eq(t.length, 5, 'cinq phases'); assert(/Installation/.test(t[0]) && t[2] === 'Pratique' && t[3] === 'Verbalisation' && /Lien aux œuvres/.test(t[4]), t.join(' | '));
  assert((await page.getByTestId('deroule-bar').innerText()).includes('(proposé)'), 'barre du déroulé');
});

await test('Sciences (Questionner le monde) : situation de départ, hypothèses, investigation, mise en commun, application', async () => {
  const id = await newFiche('Questionner le monde'); await page.waitForTimeout(300);
  const t = await titles(id); eq(t[0], 'Situation de départ', 'départ'); eq(t[2], 'Investigation', 'investigation'); assert(/Application/.test(t[4]), 'application');
});

await test('Mathématiques : phases habituelles, sans titre imposé', async () => {
  const id = await newFiche('Mathématiques'); await page.waitForTimeout(300);
  const ph = await page.evaluate(async (sid) => (await import('./js/store.js')).get(sid).phases.map(p => [p.kind, p.title]), id);
  eq(ph.map(x => x[0]), ['rappel', 'recherche', 'institution', 'entrainement', 'bilan'], 'types habituels'); assert(ph.every(x => !x[1]), 'pas de titre');
  eq(await page.getByTestId('deroule-apply').count(), 0, 'rien à appliquer');
});

await test('Fiche déjà remplie : « Appliquer le déroulé » renomme sans rien effacer ; annuler possible', async () => {
  const id = await newFiche('Mathématiques'); await page.waitForTimeout(300);
  await page.evaluate(async (sid) => { const S = await import('./js/store.js'); const s = S.get(sid); await S.update(sid, { phases: s.phases.map((p, i) => ({ ...p, consigne: `consigne ${i + 1}`, duration: i === 0 ? 7 : p.duration })) }); }, id);
  await page.getByTestId('f-subject').selectOption('Arts plastiques'); await page.getByTestId('f-subject').blur?.(); await page.waitForTimeout(500);
  eq((await titles(id))[0], '', 'fiche remplie : pas de remplacement automatique');
  await page.getByTestId('deroule-apply').click(); await page.waitForTimeout(400);
  const ph = await page.evaluate(async (sid) => (await import('./js/store.js')).get(sid).phases, id);
  assert(/Installation/.test(ph[0].title) && ph[2].title === 'Pratique', 'renommées');
  eq(ph.map(p => p.consigne), ['consigne 1', 'consigne 2', 'consigne 3', 'consigne 4', 'consigne 5'], 'contenu gardé');
  eq(ph[0].duration, 7, 'durée saisie gardée');
});

await test('Fiche vide : changer la discipline prend le déroulé', async () => {
  const id = await newFiche('Mathématiques'); await page.waitForTimeout(300);
  await page.getByTestId('f-subject').selectOption('Arts plastiques'); await page.waitForTimeout(600);
  eq((await titles(id))[2], 'Pratique', 'déroulé arts pris');
});

await test('Enregistrer son propre déroulé, puis revenir au déroulé proposé (Réglages)', async () => {
  await go(`#/seance/${arts}`);
  await page.evaluate(async (sid) => { const S = await import('./js/store.js'); const s = S.get(sid); await S.update(sid, { phases: s.phases.map((p, i) => i === 1 ? { ...p, title: 'Incitation (sans exemple)' } : p).slice(0, 4) }); }, arts);
  await page.waitForTimeout(300);
  await page.getByTestId('deroule-save').click(); await page.waitForTimeout(300);
  const id2 = await newFiche('Arts plastiques'); await page.waitForTimeout(300);
  const t = await titles(id2); eq(t.length, 4, 'quatre phases (le sien)'); eq(t[1], 'Incitation (sans exemple)', 'nom à elle');
  await go('#/reglages/general');
  const row = page.getByTestId('deroule-row').filter({ hasText: 'Arts plastiques' });
  assert((await row.innerText()).includes('le vôtre'), 'Réglages : le sien');
  await row.getByTestId('deroule-forget').click(); await page.waitForTimeout(300);
  assert((await page.getByTestId('deroule-row').filter({ hasText: 'Arts plastiques' }).innerText()).includes('proposé'), 'proposé rétabli');
  // le modèle de fiche n'a pas changé : mêmes rubriques pour toutes les disciplines
  const secs = await page.evaluate(async () => (await import('./js/pedago.js')).SESSION_SECTIONS.length);
  assert(secs > 0, 'rubriques de fiche intactes');
});

await test('Aucune erreur dans la console', async () => eq(errors.length, 0, errors.join(' | ')));
console.log(`\n${passed} réussi(s), ${failed} échoué(s)`);
await browser.close();
process.exit(failed ? 1 : 0);
