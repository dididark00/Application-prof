// Ciel du soir (js/sky.js) : présent avec « Nuit de Kyoto » et « sakura » le soir, absent le jour et avec les autres thèmes,
// fixe sur demande ou si l'appareil demande moins d'animations, retiré par le réglage, jamais imprimé. Données fictives uniquement.
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const BASE = process.env.BASE || 'http://localhost:8080/';
const OUT = new URL('./out/', import.meta.url).pathname;
mkdirSync(OUT, { recursive: true });
let passed = 0, failed = 0; let page;
async function test(name, fn) {
  try { await fn(); passed++; console.log(`✔ ${name}`); }
  catch (e) { failed++; console.log(`✘ ${name}\n   `, e.message); try { await page.screenshot({ path: `${OUT}echec-ciel-${failed}.png` }); } catch { /* */ } }
}
const assert = (c, m) => { if (!c) throw new Error(m); };
const eq = (a, b, m) => { if (a !== b) throw new Error(`${m} — attendu ${JSON.stringify(b)}, obtenu ${JSON.stringify(a)}`); };

const browser = await chromium.launch();
const ctx = await browser.newContext({ locale: 'fr-FR', viewport: { width: 1280, height: 860 }, bypassCSP: true });
page = await ctx.newPage();
const errors = [];
page.on('pageerror', e => errors.push(e.message));
page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
const ready = () => page.waitForFunction(() => window.__classeurReady === true);
const go = async (hash) => { await page.evaluate(h => { location.hash = h; }, hash); await page.waitForTimeout(400); };
const sky = () => page.evaluate(() => { const c = document.getElementById('neko-sky'); return { on: !!c, anim: c?.dataset.anim || null, attr: document.documentElement.dataset.sky || null }; });

await page.goto(BASE); await ready();
await page.evaluate(async () => (await import('./js/demo.js')).loadDemo());
await page.waitForTimeout(400);

await test('Nuit de Kyoto : le ciel animé est derrière la page', async () => {
  await go('#/reglages/general');
  await page.getByTestId('theme-kyoto').dispatchEvent('click'); await page.waitForTimeout(300);
  const s = await sky(); eq(s.on, true, 'ciel présent'); eq(s.anim, 'on', 'animé'); eq(s.attr, 'on', 'marqueur sur la page');
  const z = await page.evaluate(() => { const c = document.getElementById('neko-sky'); const r = getComputedStyle(c); return { z: r.zIndex, pe: r.pointerEvents, pos: r.position, first: document.body.firstElementChild === c }; });
  eq(z.z, '-1', 'derrière le contenu'); eq(z.pe, 'none', 'ne gêne pas les clics'); eq(z.pos, 'fixed', 'fixe'); eq(z.first, true, 'premier élément');
  // l'image change d'une seconde à l'autre
  const a = await page.evaluate(() => document.getElementById('neko-sky').toDataURL().length);
  await page.waitForTimeout(900);
  const b = await page.evaluate(() => document.getElementById('neko-sky').toDataURL().length);
  assert(a !== b, 'le ciel bouge');
  await go('#/'); await page.waitForTimeout(600); await page.screenshot({ path: `${OUT}ciel-aujourdhui.png` });
});

await test('Réglage du ciel : fixe, puis sans ciel, puis de nouveau animé (mémorisé)', async () => {
  await go('#/reglages/general');
  await page.getByTestId('sky-mode').selectOption('fixe'); await page.waitForTimeout(300);
  eq((await sky()).anim, 'off', 'fixe');
  await page.getByTestId('sky-mode').selectOption('non'); await page.waitForTimeout(300);
  let s = await sky(); eq(s.on, false, 'retiré'); eq(s.attr, null, 'marqueur retiré');
  eq(await page.evaluate(async () => (await import('./js/store.js')).getSettings().sky), 'non', 'réglage enregistré');
  await page.getByTestId('sky-mode').selectOption('anime'); await page.waitForTimeout(300);
  s = await sky(); eq(s.on, true, 'revenu'); eq(s.anim, 'on', 'animé');
});

await test('Sakura : ciel clair le jour, ciel de nuit le soir ; autres thèmes : pas de ciel', async () => {
  const variant = () => page.evaluate(() => document.getElementById('neko-sky')?.dataset.variant || null);
  await page.getByTestId('theme-sakura').dispatchEvent('click'); await page.getByTestId('theme-mode').selectOption('clair'); await page.waitForTimeout(300);
  eq((await sky()).on, true, 'sakura le jour'); eq(await variant(), 'jour', 'ciel clair');
  await go('#/'); await page.waitForTimeout(600); await page.screenshot({ path: `${OUT}ciel-jour.png` }); await go('#/reglages/general');
  await page.getByTestId('theme-mode').selectOption('sombre'); await page.waitForTimeout(300);
  eq((await sky()).on, true, 'sakura le soir'); eq(await variant(), 'nuit', 'ciel de nuit');
  await page.getByTestId('theme-lavande').dispatchEvent('click'); await page.waitForTimeout(300);
  eq((await sky()).on, false, 'Lavande');
  await page.getByTestId('theme-kanagawa').dispatchEvent('click'); await page.waitForTimeout(300);
  eq((await sky()).on, false, 'Kanagawa (couleurs marines)');
  await page.getByTestId('theme-kyoto').dispatchEvent('click'); await page.waitForTimeout(300);
  eq((await sky()).on, true, 'Kyoto');
});

await test('Impression : le ciel n’apparaît pas', async () => {
  await page.emulateMedia({ media: 'print' });
  eq(await page.evaluate(() => getComputedStyle(document.getElementById('neko-sky')).display), 'none', 'caché à l’impression');
  await page.emulateMedia({ media: 'screen' });
});

await test('Appareil qui demande moins d’animations : ciel fixe', async () => {
  const c2 = await browser.newContext({ locale: 'fr-FR', viewport: { width: 390, height: 844 }, bypassCSP: true, reducedMotion: 'reduce' });
  const p2 = await c2.newPage(); const errs = []; p2.on('pageerror', e => errs.push(e.message));
  await p2.goto(BASE); await p2.waitForFunction(() => window.__classeurReady === true);
  await p2.evaluate(async () => { const T = await import('./js/theme.js'); await T.set({ name: 'kyoto' }); });
  await p2.waitForTimeout(300);
  const s = await p2.evaluate(() => document.getElementById('neko-sky')?.dataset.anim || null);
  eq(s, 'off', 'fixe'); await p2.screenshot({ path: `${OUT}ciel-telephone.png` });
  eq(errs.length, 0, `erreurs : ${errs.join(' | ')}`);
  await c2.close();
});

await test('Aucune erreur dans la console', async () => { eq(errors.length, 0, errors.join(' | ')); });

console.log(`\n${passed} réussi(s), ${failed} échoué(s)`);
await browser.close();
process.exit(failed ? 1 : 0);
