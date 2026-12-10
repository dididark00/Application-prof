// Automatismes (v0.30) : fin de journée, calcul mental du jour, fluence, ceintures, « à observer aujourd'hui »,
// photo du tableau, carte de fin de semaine. Données fictives uniquement.
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
const BASE = process.env.BASE || 'http://localhost:8080/';
const OUT = new URL('./out/', import.meta.url).pathname; mkdirSync(OUT, { recursive: true });
let passed = 0, failed = 0;
const browser = await chromium.launch();
const ctx = await browser.newContext({ locale: 'fr-FR', viewport: { width: 1280, height: 900 }, bypassCSP: true });
await ctx.addInitScript(() => { try { if (!localStorage.getItem('classeur.cahier.layout')) localStorage.setItem('classeur.cahier.layout', 'liste'); } catch { /* */ } });
const page = await ctx.newPage();
const errors = []; page.on('pageerror', e => errors.push(e.message)); page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
async function test(name, fn) { try { await fn(); passed++; console.log(`✔ ${name}`); } catch (e) { failed++; console.log(`✘ ${name}\n   `, e.message); try { await page.screenshot({ path: `${OUT}echec-auto2-${failed}.png` }); } catch { /* */ } } }
const assert = (c, m) => { if (!c) throw new Error(m); };
const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${m} — attendu ${JSON.stringify(b)}, obtenu ${JSON.stringify(a)}`); };
const go = async (hash) => { await page.evaluate(h => { location.hash = h; }, hash); await page.waitForTimeout(450); };
const S = (body, arg) => page.evaluate(new Function('arg', `return (async () => { const store = await import('./js/store.js'); const model = await import('./js/model.js'); ${body} })()`), arg);

await page.goto(BASE); await page.waitForFunction(() => window.__classeurReady === true);
await page.evaluate(async () => (await import('./js/demo.js')).loadDemo()); await page.waitForTimeout(400);

let occA;
await test('Fin de journée : tout marquer fait, transmission avec un mot, réflexion PES', async () => {
  const r = await S(`const cls = model.currentClass(); const t = model.todayIso();
    await store.update(cls.id, { binome: { ...(cls.binome || {}), name: 'Camille (exemple)', active: true } });
    const y = model.currentYear(); await store.update(y.id, { pes: true });
    const s = await store.create('session', { classId: cls.id, title: 'Séance fin de journée', subject: 'Mathématiques', phases: [] });
    const a = await store.create('occurrence', { classId: cls.id, date: t, start: '13:30', end: '14:15', subject: 'Mathématiques', status: 'prévue', sessionId: s.id, levels: [] });
    const b = await store.create('occurrence', { classId: cls.id, date: t, start: '14:15', end: '15:00', subject: 'Français', title: 'Lecture fin de journée', status: 'prévue', levels: [] });
    return { a: a.id, b: b.id };`);
  occA = r.a;
  await go('#/fin-journee');
  assert(await page.getByTestId('fj-item').count() >= 2, 'moments du jour listés');
  await page.getByTestId('fj-all-done').click(); await page.waitForTimeout(500);
  const st = await S(`return [store.get(arg.a).status, store.get(arg.b).status, !!store.get(arg.a).snapshot]`, r);
  eq(st, ['faite', 'faite', true], 'séances faites (avec la photo de la fiche)');
  await page.getByTestId('fj-note').fill('Penser aux cahiers de liaison.');
  await page.getByTestId('fj-handover').click(); await page.waitForTimeout(400);
  const ho = await S(`return store.all('handover').find(x => x.date === model.todayIso() && x.from === 'moi')`);
  assert(ho && ho.items.some(i => i.text.includes('cahiers de liaison')) && ho.items.some(i => i.kind === 'fait'), 'transmission préremplie + mot');
  await page.getByTestId('fj-refl-occ').selectOption(r.a); await page.waitForTimeout(250);
  await page.getByTestId('fj-refl-marche').fill('Bonne mise en commun.'); await page.getByTestId('fj-refl-marche').blur(); await page.waitForTimeout(400);
  eq(await S(`return store.get(arg).reflexion?.marche`, r.a), 'Bonne mise en commun.', 'réflexion enregistrée');
  await go('#/ma-journee'); await go('#/fin-journee');
  assert((await page.getByTestId('fj-status').innerText()).includes('bouclée'), 'journée bouclée');
  await page.screenshot({ path: `${OUT}auto2-fin-journee.png`, fullPage: true });
});

await test('Calcul mental du jour : d’après les notions de la période (tables de 3 et 4), même série, projetée avec correction', async () => {
  await S(`const cls = model.currentClass(); const p = await store.create('programmation', { classId: cls.id, subject: 'Mathématiques', level: 'CE2' });
    await store.create('notion', { programmationId: p.id, allYear: true, periodId: null, title: 'Tables de 3 et 4', order: 1 });`);
  const k = await page.evaluate(async () => { const CM = await import('./js/calculmental.js'); const M = await import('./js/model.js'); const cls = M.currentClass(); const t = M.todayIso();
    const a = CM.seriesFor(cls, t), b = CM.seriesFor(cls, t); return { k: CM.kindsFor(cls, t), same: JSON.stringify(a) === JSON.stringify(b), n: a.length, ok: a.every(x => { const m = x.q.match(/^(\d+) × (\d+)$/); return !m || Number(m[1]) * Number(m[2]) === x.a; }), tab: a.filter(x => x.kind === 'tables').every(x => /\b[34]\b/.test(x.q)) }; });
  assert(k.k.kinds.includes('tables') && k.k.tables.includes(3) && k.k.tables.includes(4), `tables repérées : ${JSON.stringify(k.k)}`);
  assert(k.same && k.n === 10 && k.ok && k.tab, 'série stable, 10 calculs justes, tables de 3 et 4');
  await go('#/ma-journee'); await go('#/');
  await page.getByTestId('cm-project').click(); await page.waitForTimeout(250);
  eq(await page.getByTestId('cm-num').innerText(), '1 / 10', 'premier calcul');
  for (let i = 0; i < 9; i++) await page.getByTestId('cm-next').click();
  await page.getByTestId('cm-correct').click(); await page.waitForTimeout(150);
  eq(await page.locator('[data-testid=cm-corr] li').count(), 10, 'correction complète');
  await page.screenshot({ path: `${OUT}auto2-calcul.png` });
  await page.keyboard.press('Escape'); await page.waitForTimeout(150);
  eq(await page.getByTestId('cm-overlay').count(), 0, 'Échap ferme');
});

await test('Fluence : mesure (mots, erreurs) → MCLM, courbe, élèves qui stagnent signalés', async () => {
  await go('#/fluence');
  await page.getByTestId('fl-measure').first().click(); await page.waitForTimeout(200);
  await page.getByTestId('fl-words').fill('60'); await page.getByTestId('fl-errors').fill('2');
  assert((await page.getByTestId('fl-result').innerText()).startsWith('58'), 'calcul MCLM');
  await page.getByTestId('fl-save').click(); await page.waitForTimeout(400);
  eq(await S(`return store.all('fluence').map(x => x.mcm)`), [58], 'mesure enregistrée');
  const name = await S(`const cls = model.currentClass(); const s = model.studentsOfClass(cls.id)[1].student; const t = model.todayIso();
    for (const [d, v] of [[-28, 50], [-14, 51], [-1, 51]]) await store.create('fluence', { classId: cls.id, studentId: s.id, date: model.addDays(t, d), words: v, errors: 0, seconds: 60, mcm: v });
    return s.firstName;`);
  await go('#/ma-journee'); await go('#/fluence');
  assert((await page.getByTestId('fl-flagged').innerText()).includes(name), 'stagnation signalée');
  assert(await page.locator('.fl-spark').count() >= 2, 'courbes');
  await page.screenshot({ path: `${OUT}auto2-fluence.png` });
  await go('#/');
  assert((await page.getByTestId('today-fluence').innerText()).includes(name), 'sur Aujourd’hui');
});

await test('Ceintures : prêt·e, réussie, diplôme, « Préparer la semaine », domaines modifiables', async () => {
  await go('#/ceintures');
  const cell = page.getByTestId('belt-cell').first();
  await cell.click(); await page.getByTestId('belt-ready').click(); await page.waitForTimeout(300);
  assert((await page.getByTestId('belt-cell').first().innerText()).includes('★'), 'prêt·e marqué');
  assert((await page.getByTestId('belt-ready-list').innerText()).includes('blanche'), 'liste à faire passer');
  await go('#/preparer-semaine'); assert((await page.getByTestId('ws-belts').innerText()).includes('Calcul mental'), 'dans Préparer la semaine');
  await go('#/ceintures');
  await page.getByTestId('belt-cell').first().click(); await page.getByTestId('belt-pass').click(); await page.waitForTimeout(400);
  eq((await page.getByTestId('belt-cell').first().innerText()).trim(), 'Blanche', 'ceinture obtenue');
  eq(await page.getByTestId('belt-ready-list').count(), 0, 'plus à faire passer');
  await page.evaluate(() => { window.print = () => { window.__p = document.getElementById('print-root').textContent; }; });
  await page.getByTestId('belt-cell').first().click(); await page.getByTestId('belt-diploma').click(); await page.waitForTimeout(250);
  assert((await page.evaluate(() => window.__p || '')).includes('Ceinture blanche'), 'diplôme');
  await page.getByTestId('belt-settings').click(); await page.getByTestId('belt-domains').fill('Calcul mental\nTables de multiplication\nOrthographe\nConjugaison\nLecture à voix haute');
  await page.getByTestId('belt-settings-save').click(); await page.waitForTimeout(300);
  eq(await page.locator('.belt-table thead th').count(), 6, 'domaine ajouté');
  eq((await page.getByTestId('belt-cell').first().innerText()).trim(), 'Blanche', 'ceinture gardée');
  await page.screenshot({ path: `${OUT}auto2-ceintures.png` });
});

await test('À observer aujourd’hui : les élèves notés le moins récemment, « Vu » les retire', async () => {
  const r = await page.evaluate(async () => { const M = await import('./js/model.js'); const store = await import('./js/store.js'); const R = await import('./js/pages/rappels.js');
    const cls = M.currentClass(); const t = M.todayIso(); const st = M.studentsOfClass(cls.id, { date: t }).map(x => x.student);
    for (const s of st.slice(2)) await store.create('observation', { studentId: s.id, date: t, kind: 'remarque', text: 'vu', done: false });
    for (const s of st.slice(0, 2)) for (const k of ['fluence', 'belt']) for (const x of store.all(k).filter(y => y.studentId === s.id)) await store.remove(x.id, 'test');
    const l = await R.forgottenToday(cls, t); return { got: l.map(x => x.s.id).slice(0, 2).sort(), want: st.slice(0, 2).map(s => s.id).sort(), n: l.length }; });
  eq(r.got, r.want, 'les deux jamais notés en premier'); eq(r.n, 3, 'trois propositions');
});

await test('Photo du tableau : rangée dans le moment du cahier journal', async () => {
  await go(`#/cahier?d=${await S('return model.todayIso()')}`);
  const entry = page.locator('[data-testid=entry]').filter({ hasText: 'Lecture fin de journée' }).first();
  await entry.getByTestId('entry-more').click();
  const [fc] = await Promise.all([page.waitForEvent('filechooser'), entry.getByTestId('entry-photo').click()]);
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
  await fc.setFiles({ name: 'IMG_001.png', mimeType: 'image/png', buffer: png }); await page.waitForTimeout(700);
  const f = await S(`const o = store.all('occurrence').find(x => x.title === 'Lecture fin de journée'); const id = (o.fileIds || [])[0]; return id ? store.get(id).name : null;`);
  assert(f && f.startsWith('Tableau — Français'), `photo nommée et reliée : ${f}`);
});

await test('Fin de semaine : carte « La semaine prochaine » (jeudi, vendredi, week-end)', async () => {
  const r = await page.evaluate(async () => { const M = await import('./js/model.js'); const R = await import('./js/pages/rappels.js'); const cls = M.currentClass();
    let d = M.todayIso(); for (let i = 0; i < 120; i++) { if (M.weekday(d) === 5) { const el = R.weekPrepCard(cls, d); if (el) return { ok: true, txt: el.textContent, tue: R.weekPrepCard(cls, M.addDays(d, -3)) === null }; } d = M.addDays(d, 1); } return { ok: false }; });
  assert(r.ok && /créneau|fiche/.test(r.txt) && r.tue, `carte le vendredi seulement : ${JSON.stringify(r)}`);
});

await test('Pas d’erreur dans la console', async () => { eq(errors.filter(e => !/favicon|Failed to load resource/.test(e)), [], 'erreurs'); });
console.log(`\n${passed} réussi(s), ${failed} échec(s)`);
await browser.close();
process.exit(failed ? 1 : 0);
