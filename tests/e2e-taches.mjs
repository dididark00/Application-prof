// Mes tâches (v0.32.2) : saisie rapide dans « À faire » ou « À imprimer », glisser une tâche d'une liste à l'autre,
// et d'un jour à l'autre dans le calendrier de la semaine (Annuler défait). Données fictives uniquement.
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
const BASE = process.env.BASE || 'http://localhost:8080/';
const OUT = new URL('./out/', import.meta.url).pathname; mkdirSync(OUT, { recursive: true });
let passed = 0, failed = 0;
const browser = await chromium.launch();
const ctx = await browser.newContext({ locale: 'fr-FR', viewport: { width: 1280, height: 2200 }, bypassCSP: true });
const page = await ctx.newPage();
const errors = []; page.on('pageerror', e => errors.push(e.message)); page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
async function test(name, fn) { try { await fn(); passed++; console.log(`✔ ${name}`); } catch (e) { failed++; console.log(`✘ ${name}\n   `, e.message); try { await page.screenshot({ path: `${OUT}echec-taches-${failed}.png` }); } catch { /* */ } } }
const assert = (c, m) => { if (!c) throw new Error(m); };
const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${m} — attendu ${JSON.stringify(b)}, obtenu ${JSON.stringify(a)}`); };
const go = async (hash) => { await page.evaluate(h => { location.hash = h; }, hash); await page.waitForTimeout(450); };
const S = (body, arg) => page.evaluate(new Function('arg', `return (async () => { const store = await import('./js/store.js'); const model = await import('./js/model.js'); ${body} })()`), arg);
const task = (title) => S(`return store.all('task').find(t => t.title === arg)`, title);
async function drag(from, to) {
  const a = await from.boundingBox(), b = await to.boundingBox();
  await page.mouse.move(a.x + 20, a.y + 12); await page.mouse.down();
  await page.mouse.move(a.x + 30, a.y + 20, { steps: 3 });
  await page.mouse.move(b.x + b.width / 2, b.y + Math.min(b.height / 2, 60), { steps: 12 });
  await page.mouse.up(); await page.waitForTimeout(450);
}

await page.goto(BASE); await page.waitForFunction(() => window.__classeurReady === true);
await page.evaluate(async () => (await import('./js/demo.js')).loadDemo()); await page.waitForTimeout(400);

await test('Saisie rapide : choisir « À imprimer » ou « À faire » dès le début (choix gardé)', async () => {
  await go('#/taches');
  await page.getByTestId('quick-list-imprimer').click(); await page.waitForTimeout(200);
  await page.getByTestId('quick-task').fill('Fiches lecture × 24'); await page.keyboard.press('Enter'); await page.waitForTimeout(400);
  eq((await task('Fiches lecture × 24')).list, 'imprimer', 'dans À imprimer');
  assert(await page.getByTestId('quick-list-imprimer').evaluate(b => b.classList.contains('on')), 'choix gardé');
  await page.getByTestId('quick-task').fill('Appeler la mairie'); await page.keyboard.press('Enter'); await page.waitForTimeout(400);
  eq((await task('Appeler la mairie')).list, 'imprimer', 'toujours À imprimer');
  await page.getByTestId('quick-list-faire').click(); await page.waitForTimeout(200);
  await page.getByTestId('quick-task').fill('Ranger le coin lecture'); await page.keyboard.press('Enter'); await page.waitForTimeout(400);
  eq((await task('Ranger le coin lecture')).list, 'faire', 'dans À faire');
  assert((await page.getByTestId('tasks-imprimer').innerText()).includes('Fiches lecture'), 'affichée dans À imprimer');
});

await test('Glisser une tâche de « À imprimer » vers « À faire » (la date ne change pas), puis Annuler', async () => {
  const before = await task('Appeler la mairie');
  const card = page.getByTestId('tasks-imprimer').getByTestId('task-card').filter({ hasText: 'Appeler la mairie' });
  await drag(card, page.getByTestId('tasks-faire').locator('h2'));
  const t = await task('Appeler la mairie');
  eq([t.list, t.due], ['faire', before.due], 'liste changée, date gardée');
  assert((await page.getByTestId('tasks-faire').innerText()).includes('Appeler la mairie'), 'affichée dans À faire');
  await page.locator('.toast', { hasText: 'déplacée' }).locator('button', { hasText: 'Annuler' }).click(); await page.waitForTimeout(400);
  eq((await task('Appeler la mairie')).list, 'imprimer', 'Annuler la remet');
});

await test('Calendrier : glisser une tâche sur un autre jour (et dans l’autre liste en même temps)', async () => {
  const days = page.getByTestId('week-cal-faire').getByTestId('wk-day');
  const t0 = await task('Ranger le coin lecture');
  const target = await S(`const t = model.todayIso(); const mon = model.mondayOf(t); for (let i = 0; i < 7; i++) { const d = model.addDays(mon, i); if (d !== t) return { d, i }; }`);
  await drag(page.getByTestId('week-cal-faire').getByTestId('task-card').filter({ hasText: 'Ranger le coin lecture' }), days.nth(target.i));
  eq((await task('Ranger le coin lecture')).due, target.d, `nouvelle date (avant : ${t0.due})`);
  assert((await days.nth(target.i).innerText()).includes('Ranger le coin lecture'), 'affichée le bon jour');
  await page.screenshot({ path: `${OUT}taches-glisser.png` });
  // une tâche « À imprimer » posée sur un jour du calendrier « À faire » : nouvelle date et nouvelle liste
  await drag(page.getByTestId('week-cal-imprimer').getByTestId('task-card').filter({ hasText: 'Fiches lecture' }), days.nth(target.i));
  const f = await task('Fiches lecture × 24');
  eq([f.list, f.due], ['faire', target.d], 'liste et date');
});

await test('Un simple clic ouvre toujours la tâche ; la case à cocher marche toujours', async () => {
  await page.getByTestId('task-card').filter({ hasText: 'Ranger le coin lecture' }).first().locator('.task-title').click(); await page.waitForTimeout(250);
  assert(await page.getByTestId('task-title').isVisible(), 'fenêtre de la tâche');
  await page.keyboard.press('Escape'); await page.locator('.modal').waitFor({ state: 'detached', timeout: 5000 }).catch(() => {}); await page.waitForTimeout(300);
  // La carte est redessinée dès que la tâche change : on clique la case puis on vérifie dans les données.
  for (let i = 0; i < 3 && !(await task('Ranger le coin lecture')).done; i++) {
    await page.getByTestId('task-card').filter({ hasText: 'Ranger le coin lecture' }).first().locator('input[type=checkbox]').click({ timeout: 5000 }).catch(() => {}); await page.waitForTimeout(500);
  }
  eq((await task('Ranger le coin lecture')).done, true, 'faite');
});

await test('Téléphone : la légende des informations élèves ne passe plus par-dessus les fiches', async () => {
  await page.setViewportSize({ width: 390, height: 844 });
  await go('#/infos'); await page.waitForTimeout(300);
  const r = await page.evaluate(() => { const w = document.querySelector('.info-wrap'); const p = w.nextElementSibling; const last = [...w.querySelectorAll('tr[data-testid=info-row]')].at(-1);
    return { wrapBottom: w.getBoundingClientRect().bottom, lastBottom: last.getBoundingClientRect().bottom, legendTop: p.getBoundingClientRect().top }; });
  assert(r.legendTop >= r.lastBottom - 1 && r.legendTop >= r.wrapBottom - 1, `légende après la dernière fiche : ${JSON.stringify(r)}`);
  await page.evaluate(() => document.querySelector('.info-wrap').nextElementSibling.scrollIntoView({ block: 'end' })); await page.waitForTimeout(200);
  await page.screenshot({ path: `${OUT}infos-telephone.png` });
  await page.setViewportSize({ width: 1280, height: 2200 });
});

await test('EDT : grille de la semaine (hauteur = durée, pauses visibles, réglages repliés)', async () => {
  await go('#/edt'); await page.getByTestId('edt-period-1').click(); await page.waitForTimeout(250);
  const slots = page.locator('[data-testid=edt-grid] .edt-day').first().getByTestId('edt-slot');
  const hs = []; for (const i of [0, 1]) hs.push((await slots.nth(i).boundingBox()).height);
  assert(hs[1] > hs[0] * 3, `1 h bien plus haute qu’un quart d’heure (${hs})`);
  assert(await page.locator('.edt-day').first().locator('.edt-lunch').count() === 1, 'pause méridienne affichée');
  assert(!(await page.getByTestId('edt-settings').getAttribute('open')), 'paramètres repliés');
  assert(await page.getByTestId('edt-add-change').isVisible(), 'changement daté accessible');
  const bg = await slots.nth(0).evaluate(el => getComputedStyle(el).backgroundColor);
  assert(bg !== 'rgba(0, 0, 0, 0)' && bg !== 'rgb(255, 255, 255)', `pastel de la matière (${bg})`);
});

await test('EDT sur téléphone : un jour à la fois, onglets des jours', async () => {
  await page.setViewportSize({ width: 390, height: 844 }); await go('#/edt');
  eq(await page.locator('.edt-day:visible').count(), 1, 'un seul jour visible');
  await page.getByTestId('edt-daytab-4').click(); await page.waitForTimeout(250);
  assert((await page.locator('.edt-day:visible').innerText()).includes('Jeudi'), 'jeudi affiché');
  const over = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
  eq(over, false, 'rien ne dépasse');
  await page.setViewportSize({ width: 1280, height: 2200 });
});

await test('EDT : horaires de l’école (pré-remplis, récréations, jour particulier, APC hors heures de classe)', async () => {
  await go('#/edt'); await page.getByTestId('edt-period-1').click(); await page.waitForTimeout(250);
  assert((await page.getByTestId('edt-hours-sum').innerText()).includes('non renseignés'), 'rien de saisi au départ');
  await page.getByTestId('edt-hours').click(); await page.waitForTimeout(250);
  eq(await page.getByTestId('hours-start').inputValue(), '08:30', 'entrée déduite de l’EDT');
  eq(await page.getByTestId('hours-lunch-start').inputValue(), '12:00', 'pause déduite');
  assert(await page.getByTestId('hours-recess').count() >= 1, 'récréation déduite');
  await page.locator('.modal summary', { hasText: 'Jours particuliers' }).click();
  await page.getByTestId('hours-morning-5').check();
  await page.getByTestId('hours-apc-on').check(); await page.waitForTimeout(100);
  await page.getByTestId('hours-save').click(); await page.waitForTimeout(400);
  const sh = await S(`return store.get(store.getSettings().currentClassId).schoolHours`);
  eq(sh.days['5'], { morningOnly: true }, 'vendredi matin seulement'); eq(sh.apcOn, true, 'APC activées');
  assert((await page.getByTestId('edt-hours-sum').innerText()).includes('8 h 30 – 16 h 30'), await page.getByTestId('edt-hours-sum').innerText());
  eq(await page.getByTestId('edt-apc').count(), 1, 'APC dessinée');
  assert((await page.locator('.edt-day').nth(3).textContent()).includes('Pas de classe l’après-midi'), 'vendredi après-midi barré');
  assert(await page.getByTestId('edt-overlap').count() >= 1, 'créneaux du vendredi après-midi signalés');
  const total = await page.locator('table').filter({ hasText: 'TOTAL' }).innerText().catch(() => '');
  assert(/24 h/.test(total) || total === '', 'les APC ne comptent pas dans les heures');
  await page.getByTestId('add-slot-1').click(); await page.waitForTimeout(250);
  eq(await page.locator('.modal input[name=start]').inputValue(), '16:30', 'heure proposée après le dernier créneau');
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  await S(`await store.update(store.getSettings().currentClassId, { schoolHours: null }, 'test')`);
});

await test('Projection : touche O = options, D = déplacer directement sur l’écran, N = écran noir, Quitter', async () => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await go('#/projection'); await page.waitForTimeout(300);
  const before = (await S(`return store.getSettings().screenLayouts || []`)).length;
  await go('#/ecran'); await page.waitForTimeout(600);
  assert(await page.getByTestId('screen-opts').isHidden(), 'options cachées au départ');
  await page.keyboard.press('o'); await page.waitForTimeout(150);
  assert(await page.getByTestId('screen-opts').isVisible(), 'O ouvre les options');
  assert(await page.getByTestId('screen-full').isVisible(), 'bouton plein écran');
  await page.getByTestId('screen-move').click(); await page.waitForTimeout(400);
  const lays = await S(`return store.getSettings().screenLayouts || []`);
  eq(lays.length, before + 1, 'disposition libre créée depuis l’écran');
  const w = page.locator('.screen.free.moving .widget').first();
  const b0 = await w.boundingBox();
  await page.mouse.move(b0.x + 30, b0.y + 15); await page.mouse.down(); await page.mouse.move(b0.x + 130, b0.y + 115, { steps: 8 }); await page.mouse.up(); await page.waitForTimeout(400);
  const b1 = await page.locator('.screen.free.moving .widget').first().boundingBox();
  assert(b1.x > b0.x + 50 && b1.y > b0.y + 50, `déplacé (${b0.x},${b0.y} → ${b1.x},${b1.y})`);
  const saved = (await S(`return store.getSettings().screenLayouts.at(-1).items[0]`));
  assert(saved.x > 5, `position enregistrée (${saved.x})`);
  await page.keyboard.press('ArrowRight'); await page.waitForTimeout(250);
  assert((await S(`return store.getSettings().screenLayouts.at(-1).items[0].x`)) > saved.x, 'flèche : déplacer l’élément choisi');
  await page.keyboard.press('Escape'); await page.waitForTimeout(150);
  eq(await page.locator('.screen.moving').count(), 0, 'Échap termine le déplacement');
  await page.keyboard.press('n'); await page.waitForTimeout(150);
  eq(await page.getByTestId('screen-blank').count(), 1, 'écran noir');
  await page.keyboard.press('n'); await page.waitForTimeout(150);
  await page.getByTestId('screen-quit').click(); await page.waitForTimeout(500);
  assert((await page.evaluate(() => location.hash)).startsWith('#/projection'), 'retour au pupitre');
  eq(await page.getByTestId('layout-select').inputValue(), lays.at(-1).id, 'le pupitre garde la disposition');
  await page.setViewportSize({ width: 1280, height: 2200 });
});

await test('Projection : la fenêtre écran séparée fait enregistrer ses déplacements par le pupitre', async () => {
  const lay = await S(`return store.getSettings().screenLayouts.at(-1)`);
  const other = await ctx.newPage(); await other.goto(BASE + '#/ecran'); await other.waitForTimeout(500);
  await other.evaluate((l) => new BroadcastChannel('classeur-projection').postMessage({ type: 'layout-items', id: l.id, items: l.items.map(i => ({ ...i, x: 40, y: 40 })) }), lay);
  await page.waitForTimeout(600);
  eq((await S(`return store.getSettings().screenLayouts.find(l => l.id === arg).items[0].x`, lay.id)), 40, 'le pupitre a enregistré');
  await other.close();
});

await test('Cahier journal imprimé, modèle Tableau : rien n’est perdu, choix retenu, ancien modèle disponible', async () => {
  const r = await S(`const PL = await import('./js/planning.js'); const D = await import('./js/printdocs.js'); const cls = model.currentClass();
    let date = null, e = null;
    for (let k = 0; k < 90 && !e; k++) { const d = model.addDays('2026-09-01', k); e = PL.dayPlan(cls, d).entries.find(x => x.session && x.session.sequenceId); if (e) date = d; }
    const long = 'Trouver le nombre caché à partir d’indices successifs et justifier sa réponse avec le tableau de numération, sans rien couper.';
    await store.update(e.session.id, { objective: long, criteres: 'CRIT-OK', trace: 'TRACE-OK', imprimer: 'FICHE-IMP', phases: [{ id: 'p1', kind: 'recherche', title: 'Mise en route', duration: 2, modalite: 'par deux', consigne: 'Installation. ; Élèves : s’installent. ; Enseignante : distribue.' }] });
    const doc = D.printDay(cls, date);
    const old = D.printDay(cls, date, { model: 'fiches' });
    const txt = doc.textContent;
    return { tableau: doc.classList.contains('cjt'), oldCard: !!old.querySelector('.cjp-card'), txt, absents: /Absents/.test(txt),
      cell: [...doc.querySelectorAll('.cjt-phases .pre')].map(x => x.textContent).join('|'), boxes: doc.querySelectorAll('.cjt-box').length, cols: doc.querySelector('.cjt-cols')?.textContent };`);
  assert(r.tableau, 'nouveau modèle par défaut'); assert(r.oldCard, 'ancien modèle toujours disponible');
  for (const k of ['sans rien couper', 'CRIT-OK', 'TRACE-OK', 'À imprimer : FICHE-IMP', 'par deux', 'Séquence']) assert(r.txt.includes(k), `contenu conservé : ${k}`);
  assert(r.cell.includes('\nÉlèves : s’installent.') && r.cell.includes('\nEnseignante : distribue.'), 'rôles sur des lignes séparées');
  eq(r.absents, false, 'pas de cadre Absents'); eq(r.boxes, 3, 'bilan, à reprendre, mots aux familles'); eq(r.cols, 'HeureSéanceBilan', 'colonnes');
  await go('#/cahier?d=2026-11-03'); await page.evaluate(() => { window.print = () => { window.__cj = document.getElementById('print-root').innerHTML; }; });
  await page.getByTestId('print-day').click(); await page.waitForTimeout(200);
  eq(await page.getByTestId('print-model-tableau').getAttribute('aria-pressed'), 'true', 'Tableau proposé');
  await page.getByTestId('print-model-fiches').click(); await page.getByTestId('print-day-go').click(); await page.waitForTimeout(300);
  assert((await page.evaluate(() => window.__cj || '')).includes('cjp-card'), 'ancien modèle imprimé');
  eq(await S(`return store.getSettings().cjPrintModel`), 'fiches', 'choix retenu');
  await page.getByTestId('print-day').click(); await page.waitForTimeout(200);
  eq(await page.getByTestId('print-model-fiches').getAttribute('aria-pressed'), 'true', 'repris la fois suivante');
  await page.getByTestId('print-model-tableau').click(); await page.getByTestId('print-day-go').click(); await page.waitForTimeout(300);
  assert((await page.evaluate(() => window.__cj || '')).includes('cjt-row'), 'nouveau modèle imprimé');
});

await test('Pas d’erreur dans la console', async () => { eq(errors.filter(e => !/favicon|Failed to load resource/.test(e)), [], 'erreurs'); });
console.log(`\n${passed} réussi(s), ${failed} échec(s)`);
await browser.close();
process.exit(failed ? 1 : 0);
