// Idées de décembre 2026 : décor de saison du ciel, fiche préparée depuis une notion, flashcards du lexique d'anglais,
// Morning routine projetée, notes manuscrites (fiche et cahier journal). Données fictives uniquement.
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
async function test(name, fn) { try { await fn(); passed++; console.log(`✔ ${name}`); } catch (e) { failed++; console.log(`✘ ${name}\n   `, e.message); try { await page.screenshot({ path: `${OUT}echec-idees-${failed}.png` }); } catch { /* */ } } }
const assert = (c, m) => { if (!c) throw new Error(m); };
const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${m} — attendu ${JSON.stringify(b)}, obtenu ${JSON.stringify(a)}`); };
const go = async (hash) => { await page.evaluate(h => { location.hash = h; }, hash); await page.waitForTimeout(450); };
const S = (body, arg) => page.evaluate(new Function('arg', `return (async () => { const store = await import('./js/store.js'); const model = await import('./js/model.js'); ${body} })()`), arg);
async function scribble(locator, n = 1) {
  const b = await locator.boundingBox();
  for (let k = 0; k < n; k++) {
    await page.mouse.move(b.x + 40 + k * 60, b.y + 40); await page.mouse.down();
    for (let i = 1; i <= 8; i++) await page.mouse.move(b.x + 40 + k * 60 + i * 6, b.y + 40 + (i % 2 ? 14 : 0));
    await page.mouse.up(); await page.waitForTimeout(120);
  }
}

await page.goto(BASE); await page.waitForFunction(() => window.__classeurReady === true);
await page.evaluate(async () => (await import('./js/demo.js')).loadDemo()); await page.waitForTimeout(400);

await test('Décor de saison : hiver en décembre, réglable, retiré sur demande', async () => {
  const r = await page.evaluate(async () => { const K = await import('./js/sky.js'); return ['2026-12-04', '2027-01-15', '2027-04-02', '2027-07-10', '2026-10-20'].map(d => K.seasonOf(new Date(d + 'T12:00:00'))); });
  eq(r, ['hiver', 'hiver', 'printemps', 'ete', 'automne'], 'saisons');
  await page.evaluate(async () => { const st = await import('./js/store.js'); await st.setSettings({ sky: 'anime' }); const T = await import('./js/theme.js'); await T.set({ name: 'kyoto' }); });
  await go('#/reglages/general');
  for (const [v, want] of [['printemps', 'printemps'], ['automne', 'automne'], ['ete', 'ete'], ['hiver', 'hiver'], ['non', 'non']]) {
    await page.getByTestId('sky-season').selectOption(v); await page.waitForTimeout(250);
    eq(await page.evaluate(() => document.getElementById('neko-sky')?.dataset.season), want, `décor ${v}`);
  }
  await page.getByTestId('sky-season').selectOption('hiver'); await page.waitForTimeout(800);
  await go('#/'); await page.waitForTimeout(700); await page.screenshot({ path: `${OUT}idees-neige.png` });
});

await test('Vue annuelle : « Préparer une séance » depuis une notion ouvre une fiche pré-remplie', async () => {
  const info = await S(`const P = await import('./js/pedago.js'); const p = store.all('programmation').find(x => !x.deletedAt && P.notionsOf(x.id).length); const n = P.notionsOf(p.id)[0]; return { p: p.id, n: n.id, title: n.title, subject: p.subject };`);
  await go(`#/programmation/${info.p}`);
  await page.locator(`[data-testid="notion"][data-id="${info.n}"]`).first().click(); await page.waitForTimeout(250);
  await page.getByTestId('notion-prep').click(); await page.waitForTimeout(600);
  assert(/#\/seance\//.test(await page.evaluate(() => location.hash)), 'fiche ouverte');
  const s = await S(`return store.get(location.hash.split('/').pop())`);
  eq(s.title, info.title, 'titre = notion'); eq(s.subject, info.subject, 'discipline'); assert((s.notionIds || []).includes(info.n), 'notion reliée');
});

let lve;
await test('Fiche d’anglais : « Flashcards du lexique » crée les cartes, sans doublon la deuxième fois', async () => {
  lve = await page.evaluate(async () => { const M = await import('./js/model.js'); const S2 = await import('./js/pages/seance.js'); return (await S2.newSession(M.currentClass(), { subject: 'Langues vivantes' })).id; });
  await page.waitForTimeout(400);
  await page.getByTestId('f-theme').fill('Pets'); await page.getByTestId('f-theme').blur();
  await page.getByTestId('f-lingLexicaux').fill('dog = chien, cat\nrabbit (lapin)'); await page.getByTestId('f-lingLexicaux').blur(); await page.waitForTimeout(250);
  await page.getByTestId('lve-flashcards').click(); await page.waitForTimeout(500);
  assert(/#\/jeux\//.test(await page.evaluate(() => location.hash)), 'flashcards ouvertes');
  const g = await S(`const J = await import('./js/jeux.js'); return J.gamesOfSession(arg).map(x => ({ kind: x.kind, items: x.items.map(i => [i.a, i.b]) }));`, lve);
  eq(g.length, 1, 'un jeu relié'); eq(g[0].kind, 'flashcards', 'flashcards'); eq(g[0].items, [['dog', 'chien'], ['cat', ''], ['rabbit', 'lapin']], 'mots et traductions');
  await go(`#/seance/${lve}`); await page.getByTestId('lve-flashcards').click(); await page.waitForTimeout(400);
  eq(await S(`const J = await import('./js/jeux.js'); return J.gamesOfSession(arg)[0].items.length`, lve), 3, 'pas de doublon');
});

await test('Morning routine : « Today is… », météo et humeur en anglais sur l’écran projeté', async () => {
  eq(await page.evaluate(async () => (await import('./js/rituels.js')).dateEn('2026-12-04')), 'Friday, December 4th, 2026', 'date en anglais');
  eq(await page.evaluate(async () => { const R = await import('./js/rituels.js'); return [1, 2, 3, 11, 12, 13, 21, 22, 23].map(R.ordinalEn).join(' '); }), '1st 2nd 3rd 11th 12th 13th 21st 22nd 23rd', 'ordinaux');
  await go('#/projection?d=2026-11-02'); await page.waitForTimeout(200);
  await page.getByTestId('panel-anglais').check(); await page.getByTestId('meteo-pluie').click(); await page.getByTestId('feeling-happy').click(); await page.waitForTimeout(250);
  const screen = await ctx.newPage(); await screen.goto(`${BASE}#/ecran`); await screen.waitForTimeout(1500);
  const t = await screen.locator('[data-testid=screen-anglais]').innerText();
  for (const x of ['Hello everybody!', 'Today is Monday, November 2nd, 2026.', 'It’s rainy today.', 'How are you today?', 'I’m happy!']) assert(t.includes(x), `écran : ${x}`);
  await screen.screenshot({ path: `${OUT}idees-morning-routine.png` }); await screen.close();
  await page.getByTestId('panel-anglais').uncheck(); await page.getByTestId('feeling-happy').click(); await page.getByTestId('meteo-pluie').click();
});

await test('Notes à la main sur une fiche : un trait, annuler, imprimé avec la fiche', async () => {
  await go(`#/seance/${lve}`);
  const pad = page.getByTestId('ink-pad'); await pad.scrollIntoViewIfNeeded(); await page.waitForTimeout(200);
  await scribble(pad, 2);
  eq(await S(`return store.get(arg).ink?.strokes?.length || 0`, lve), 2, 'deux traits enregistrés');
  await page.getByTestId('ink-undo').click(); await page.waitForTimeout(200);
  eq(await S(`return store.get(arg).ink?.strokes?.length || 0`, lve), 1, 'dernier trait annulé');
  await page.getByTestId('ink-color-bleu').click(); await scribble(pad, 1);
  const pr = await page.evaluate(async (id) => { const D = await import('./js/printdocs.js'); const d = D.printSession(id); return { svg: d.querySelectorAll('.print-ink svg path').length, txt: d.textContent.includes('Notes à la main') }; }, lve);
  eq(pr.svg, 2, 'deux traits imprimés'); assert(pr.txt, 'titre imprimé');
  const blank = await page.evaluate(async (id) => (await import('./js/printdocs.js')).printSession(id, { blank: true }).querySelectorAll('.print-ink').length, lve);
  eq(blank, 0, 'pas sur la version vierge');
  await page.getByTestId('ink-erase').click(); const b = await pad.boundingBox();
  await page.mouse.move(b.x + 40, b.y + 40); await page.mouse.down(); await page.mouse.move(b.x + 200, b.y + 46, { steps: 12 }); await page.mouse.up(); await page.waitForTimeout(200);
  assert((await S(`return store.get(arg).ink?.strokes?.length || 0`, lve)) < 2, 'la gomme efface');
});

await test('Notes à la main dans le cahier journal : enregistrées sur l’activité et imprimées avec la journée', async () => {
  const d = await S(`const cls = model.currentClass(); const PL = await import('./js/planning.js');
    for (let k = 0; k < 30; k++) { const x = model.addDays('2026-11-02', k); const p = PL.dayPlan(cls, x); if (p.school.ok && p.entries.some(e => e.kind !== 'event')) return x; } return null;`);
  await go(`#/cahier?d=${d}`);
  await page.getByTestId('entry-more').first().click(); await page.getByTestId('entry-ink').first().click(); await page.waitForTimeout(300);
  await scribble(page.getByTestId('entry-ink-pad'), 2);
  await page.locator('.modal .btn-primary', { hasText: 'Fermer' }).click(); await page.waitForTimeout(400);
  const n = await S(`return store.all('occurrence').filter(o => o.date === arg && o.ink?.strokes?.length).map(o => o.ink.strokes.length)`, d);
  eq(n, [2], 'deux traits sur une seule activité');
  eq(await page.getByTestId('entry-ink-tag').count(), 1, 'repère « notes » sur l’activité');
  const pr = await S(`const D = await import('./js/printdocs.js'); return D.printDay(model.currentClass(), arg).querySelectorAll('.cjp-ink path').length`, d);
  eq(pr, 2, 'imprimé avec la journée');
});

await test('Aucune erreur dans la console', async () => eq(errors.length, 0, errors.join(' | ')));
console.log(`\n${passed} réussi(s), ${failed} échoué(s)`);
await browser.close();
process.exit(failed ? 1 : 0);
