// Préparer le LSU (v0.32) : structure officielle du bilan de cycle 2, propositions par case (éléments, acquisitions,
// positionnement), appréciation générale, copier, préremplir la classe sans rien écraser, structure modifiable.
// Données fictives uniquement.
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
const BASE = process.env.BASE || 'http://localhost:8080/';
const OUT = new URL('./out/', import.meta.url).pathname; mkdirSync(OUT, { recursive: true });
let passed = 0, failed = 0;
const browser = await chromium.launch();
const ctx = await browser.newContext({ locale: 'fr-FR', viewport: { width: 1280, height: 900 }, bypassCSP: true, permissions: ['clipboard-read', 'clipboard-write'] });
const page = await ctx.newPage();
const errors = []; page.on('pageerror', e => errors.push(e.message)); page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
async function test(name, fn) { try { await fn(); passed++; console.log(`✔ ${name}`); } catch (e) { failed++; console.log(`✘ ${name}\n   `, e.message); try { await page.screenshot({ path: `${OUT}echec-lsu-${failed}.png` }); } catch { /* */ } } }
const assert = (c, m) => { if (!c) throw new Error(m); };
const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${m} — attendu ${JSON.stringify(b)}, obtenu ${JSON.stringify(a)}`); };
const go = async (hash) => { await page.evaluate(h => { location.hash = h; }, hash); await page.waitForTimeout(450); };
const S = (body, arg) => page.evaluate(new Function('arg', `return (async () => { const store = await import('./js/store.js'); const model = await import('./js/model.js'); ${body} })()`), arg);
const row = (key) => page.locator(`[data-testid=lsu-row][data-key="${key}"]`);

await page.goto(BASE); await page.waitForFunction(() => window.__classeurReady === true);
await page.evaluate(async () => (await import('./js/demo.js')).loadDemo()); await page.waitForTimeout(400);

let ctxIds;
await test('Propositions par case : éléments, acquisitions (avec fluence et ceinture), positionnement', async () => {
  ctxIds = await S(`const cls = model.currentClass(); const td = model.todayIso(); const ps = model.periodsOf(store.get(cls.yearId)); const per = model.periodOfDate(store.get(cls.yearId), td) || [...ps].reverse().find(p => p.start <= td) || ps[0]; const t = td > per.end ? per.end : td < per.start ? per.start : td;
    const st = model.studentsOfClass(cls.id, { date: t }).map(x => x.student); const s = st[0];
    await store.create('evaluation', { classId: cls.id, title: 'Éval LSU test', date: t, subject: 'Français', kind: 'sommative', mode: 'maîtrise', items: [{ id: 'l1', label: 'Comprendre un texte lu' }], results: { [s.id]: { items: { l1: { level: 'A' } } } } });
    await store.create('evaluation', { classId: cls.id, title: 'Éval LSU maths', date: t, subject: 'Mathématiques', kind: 'sommative', mode: 'maîtrise', items: [{ id: 'm1', label: 'Soustractions' }], results: { [s.id]: { items: { m1: { level: 'NA' } } } } });
    await store.create('fluence', { classId: cls.id, studentId: s.id, date: t, words: 72, errors: 0, seconds: 60, mcm: 72 });
    await store.create('belt', { classId: cls.id, studentId: s.id, domainId: 'd1', level: 0, status: 'réussi', date: t });
    return { s: s.id, name: s.firstName, per: per.id, n: st.length };`);
  await go(`#/lsu?s=${ctxIds.s}`);
  const lect = row('Français|Lecture et compréhension de l’écrit');
  assert((await lect.getByTestId('lsu-elements').getAttribute('placeholder')).includes('Comprendre un texte lu'), 'élément proposé');
  const pa = await lect.getByTestId('lsu-acq').getAttribute('placeholder');
  assert(pa.includes('Réussit : comprendre un texte lu') && pa.includes('Lit 72 mots par minute'), `acquisitions : ${pa}`);
  assert(await lect.getByTestId('lsu-pos-A').evaluate(b => b.classList.contains('proposed')), 'positionnement proposé : atteints');
  const nb = row('Mathématiques|Nombres et calcul');
  const pm = await nb.getByTestId('lsu-acq').getAttribute('placeholder');
  assert(pm.includes('À consolider : soustractions') && pm.includes('Ceinture blanche en calcul mental'), `maths : ${pm}`);
  assert(await nb.getByTestId('lsu-pos-NA').evaluate(b => b.classList.contains('proposed')), 'non atteints proposé');
  assert(await row('Éducation physique et sportive|Éducation physique et sportive').evaluate(e => e.classList.contains('lsu-empty')), 'case sans donnée atténuée');
  eq(await page.getByTestId('lsu-row').count(), 17, 'les 17 cases du bilan de cycle 2');
  await lect.scrollIntoViewIfNeeded(); await page.evaluate(() => window.scrollBy(0, -140));
  await page.screenshot({ path: `${OUT}lsu-preparer.png`, fullPage: false });
});

await test('Garder, modifier, positionner, copier : tout est enregistré pour la période', async () => {
  const lect = row('Français|Lecture et compréhension de l’écrit');
  await lect.getByTestId('lsu-keep-acq').click(); await page.waitForTimeout(350);
  await lect.getByTestId('lsu-pos-D').click(); await page.waitForTimeout(350);
  const rep = await S(`const r = store.all('report').find(x => x.studentId === arg.s && x.periodId === arg.per); return r.lsu['Français|Lecture et compréhension de l’écrit'];`, ctxIds);
  assert(rep.acq.startsWith('Réussit') && rep.position === 'D', `enregistré : ${JSON.stringify(rep)}`);
  await row('Français|Lecture et compréhension de l’écrit').getByTestId('lsu-copy-acq').click(); await page.waitForTimeout(200);
  eq(await page.evaluate(() => navigator.clipboard.readText()), rep.acq, 'copié dans le presse-papiers');
  await row('Mathématiques|Nombres et calcul').getByTestId('lsu-copy-elements').click(); await page.waitForTimeout(200);
  assert((await page.evaluate(() => navigator.clipboard.readText())).startsWith('Soustractions'), 'proposition copiée même non gardée');
});

await test('Appréciation générale proposée (accordée, moins de 1 500 caractères), copiée, « reporté dans le LSU »', async () => {
  await page.getByTestId('lsu-general-propose').click(); await page.waitForTimeout(400);
  const g = await page.getByTestId('lsu-general').inputValue();
  assert(g.length > 20 && g.length <= 1500 && /consolider|continue|leçons/i.test(g), `appréciation : ${g}`);
  eq(await S(`return store.all('report').find(x => x.studentId === arg.s && x.periodId === arg.per).general`, ctxIds), g, 'enregistrée (partagée avec Livrets et bilans)');
  await page.getByTestId('lsu-done').check(); await page.waitForTimeout(350);
  assert((await page.getByTestId('lsu-student').locator('option:checked').innerText()).startsWith('✓'), 'élève coché');
  await page.getByTestId('lsu-next').click(); await page.waitForTimeout(300);
  assert((await page.getByTestId('lsu-student').inputValue()) !== ctxIds.s || ctxIds.n === 1, 'élève suivant');
});

await test('Préremplir toute la classe : seulement les cases vides, rien d’écrit n’est remplacé', async () => {
  await S(`const r = store.all('report').find(x => x.studentId === arg.s && x.periodId === arg.per); await store.update(r.id, { lsu: { ...r.lsu, 'Français|Lecture et compréhension de l’écrit': { ...r.lsu['Français|Lecture et compréhension de l’écrit'], acq: 'MON TEXTE' } } });`, ctxIds);
  await page.getByTestId('lsu-fill-all').click(); await page.waitForTimeout(1200);
  const r = await S(`return store.all('report').find(x => x.studentId === arg.s && x.periodId === arg.per)`, ctxIds);
  eq(r.lsu['Français|Lecture et compréhension de l’écrit'].acq, 'MON TEXTE', 'texte gardé');
  assert(r.lsu['Mathématiques|Nombres et calcul'].acq.includes('À consolider'), 'case vide préremplie');
  eq(r.lsu['Mathématiques|Nombres et calcul'].position, 'NA', 'positionnement prérempli');
});

await test('Modèles de LSU : l’officiel est gardé, une copie modifiée pour les CE1 d’une classe double niveau', async () => {
  const st = await S(`const cls = model.currentClass(); await store.update(cls.id, { levels: ['CE1', 'CE2'] });
    const list = model.studentsOfClass(cls.id); const e = list[1].enrollment; await store.update(e.id, { level: 'CE1' });
    return { ce1: list[1].student.id, ce2: list[0].student.id };`);
  await go(`#/lsu?s=${st.ce1}`); await go('#/ma-journee'); await go(`#/lsu?s=${st.ce1}`);
  assert((await page.getByTestId('lsu-model-used').innerText()).includes('modèle officiel'), 'officiel par défaut');
  await page.getByTestId('lsu-structure-open').click(); await page.waitForTimeout(200);
  assert(await page.getByTestId('lsu-structure').evaluate(t => t.readOnly), 'l’officiel ne se modifie pas');
  await page.getByTestId('lsu-model-dup').click(); await page.waitForTimeout(150);
  await page.getByTestId('lsu-model-name').fill('CE1 (double niveau)');
  await page.getByTestId('lsu-model-level-CE1').check();
  const ta = page.getByTestId('lsu-structure'); await ta.fill((await ta.inputValue()) + '\nFrançais | Poésie | poésie|réciter');
  await page.getByTestId('lsu-model-save').click(); await page.waitForTimeout(400);
  eq(await page.getByTestId('lsu-row').count(), 18, 'élève de CE1 : modèle CE1 (case ajoutée)');
  assert((await page.getByTestId('lsu-model-used').innerText()).includes('CE1 · modèle : CE1 (double niveau)'), 'modèle indiqué');
  await page.getByTestId('lsu-student').selectOption(st.ce2); await page.waitForTimeout(300);
  eq(await page.getByTestId('lsu-row').count(), 17, 'élève de CE2 : modèle officiel gardé');
  // le modèle est retrouvé après rechargement, puis supprimé
  await page.reload(); await page.waitForFunction(() => window.__classeurReady === true); await go(`#/lsu`);
  await page.getByTestId('lsu-structure-open').click(); await page.waitForTimeout(200);
  await page.getByTestId('lsu-model-select').selectOption({ label: 'CE1 (double niveau) (CE1)' });
  await page.getByTestId('lsu-model-del').click(); await page.getByTestId('lsu-model-save').click(); await page.waitForTimeout(400);
  eq(await S(`return (store.getSettings().lsu.models || []).length`), 0, 'modèle supprimé');
});

await test('Accès depuis Livrets et bilans, guide « Faire vivre Neko » dans les réglages', async () => {
  await go('#/livrets'); await page.getByTestId('livrets-lsu').click(); await page.waitForTimeout(400);
  assert(await page.getByTestId('lsu-student-card').isVisible(), 'page ouverte');
  await go('#/reglages');
  assert((await page.getByTestId('guide-avenir').getAttribute('href')).endsWith('GUIDE_AVENIR.md'), 'lien vers le guide');
});

await test('Pas d’erreur dans la console', async () => { eq(errors.filter(e => !/favicon|Failed to load resource/.test(e)), [], 'erreurs'); });
console.log(`\n${passed} réussi(s), ${failed} échec(s)`);
await browser.close();
process.exit(failed ? 1 : 0);
