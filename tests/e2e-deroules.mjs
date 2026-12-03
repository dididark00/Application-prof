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

await test('Langues vivantes : modèle de fiche d’anglais choisi d’après la discipline, modifiable', async () => {
  const id = await newFiche('Langues vivantes'); await page.waitForTimeout(400);
  eq(await page.getByTestId('f-model').inputValue(), 'lve', 'modèle langues vivantes');
  assert(await page.getByTestId('lve-objectifs').isVisible(), 'objectifs culturels, pragmatiques, linguistiques');
  assert(await page.getByTestId('lve-analyse').isVisible(), 'analyse de la séance');
  eq((await titles(id))[0], 'Rituels (greetings, date, weather)', 'déroulé d’anglais');
  await page.getByTestId('f-theme').fill('Animals'); await page.getByTestId('f-theme').blur(); await page.getByTestId('f-tacheFinale').fill('présenter son animal'); await page.getByTestId('f-tacheFinale').blur();
  await page.getByTestId('ph-enseignant').first().fill('Hello everybody!'); await page.getByTestId('ph-enseignant').first().blur();
  await page.getByTestId('ph-capacites').first().fill('Prendre part à une conversation'); await page.getByTestId('ph-capacites').first().blur(); await page.waitForTimeout(300);
  const doc = await page.evaluate(async (sid) => { const D = await import('./js/printdocs.js'); const a = D.printSession(sid, { show: new Set(['analyse']) }); const b = D.printSession(sid, { show: new Set() }); const c = D.printSession(sid, { blank: true });
    return { a: a.textContent, cls: a.className, p2: !!a.querySelector('.lve-p2'), nop2: !b.querySelector('.lve-p2'), blankRows: c.querySelectorAll('.lve-deroule tbody tr').length, blankTxt: c.textContent.includes('Hello') }; }, id);
  assert(doc.cls.includes('fiche-lve'), 'impression au modèle d’anglais');
  for (const t of ['Thème', 'Animals', 'Culturels', 'Pragmatiques', 'Lexicaux', 'Grammaticaux', 'Phonologiques', 'Prérequis', 'Supports', 'Ce que dit la PE', 'Ce que font les élèves', 'Capacités mises en œuvre', 'Hello everybody!', 'Qualités de l’enseignante', 'Immersion', 'Approche actionnelle', 'Prolongement', 'Autre commentaire'])
    assert(doc.a.includes(t), `imprimé : ${t}`);
  assert(doc.p2 && doc.nop2, 'page 2 au choix'); eq(doc.blankRows, 6, 'version vierge : 6 lignes'); eq(doc.blankTxt, false, 'version vierge sans contenu');
  await page.getByTestId('print-session').click(); await page.waitForTimeout(200);
  assert(await page.getByTestId('part-analyse').isVisible(), 'fenêtre d’impression : page d’analyse au choix'); await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  // on garde la possibilité de choisir la fiche classique
  await page.getByTestId('f-model').selectOption('classique'); await page.waitForTimeout(400);
  eq(await page.getByTestId('lve-objectifs').count(), 0, 'fiche classique');
  eq(await page.evaluate(async (sid) => { const D = await import('./js/printdocs.js'); return D.printSession(sid).className.includes('fiche-lve'); }, id), false, 'impression classique');
  eq(await page.evaluate(async (sid) => (await import('./js/store.js')).get(sid).theme, id), 'Animals', 'rien n’est perdu en changeant de modèle');
});

await test('Mathématiques : toujours le modèle classique', async () => {
  await newFiche('Mathématiques'); await page.waitForTimeout(300); eq(await page.getByTestId('f-model').inputValue(), 'classique', 'classique');
});

await test('Aucune erreur dans la console', async () => eq(errors.length, 0, errors.join(' | ')));
console.log(`\n${passed} réussi(s), ${failed} échoué(s)`);
await browser.close();
process.exit(failed ? 1 : 0);
