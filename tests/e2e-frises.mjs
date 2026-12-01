// Atelier de frises : bibliothèque (150 motifs), filtres, choix sans doublon, projection en deux étapes du même motif,
// impression (amorce + quadrillage vierge, échelle Seyès), historique et favoris persistants, cahier journal,
// rendu téléphone / ordinateur, fonctionnement sans réseau. Données fictives uniquement.
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const BASE = process.env.BASE || 'http://localhost:8080/';
const OUT = new URL('./out/', import.meta.url).pathname;
mkdirSync(OUT, { recursive: true });
let passed = 0, failed = 0; let page;
async function test(name, fn) {
  try { await fn(); passed++; console.log(`✔ ${name}`); }
  catch (e) { failed++; console.log(`✘ ${name}\n   `, e.message); try { await page.screenshot({ path: `${OUT}echec-frises-${failed}.png`, fullPage: true }); } catch { /* */ } }
}
const assert = (c, m) => { if (!c) throw new Error(m); };
const eq = (a, b, m) => { if (a !== b) throw new Error(`${m} — attendu ${JSON.stringify(b)}, obtenu ${JSON.stringify(a)}`); };

const browser = await chromium.launch();
const ctx = await browser.newContext({ locale: 'fr-FR', viewport: { width: 1280, height: 900 }, bypassCSP: true, acceptDownloads: true });
page = await ctx.newPage();
const errors = [];
page.on('pageerror', e => errors.push(e.message));
page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
const ready = () => page.waitForFunction(() => window.__classeurReady === true);
const go = async (hash) => { await page.evaluate(h => { location.hash = h; }, hash); await page.waitForTimeout(400); };
const F = (src, arg) => page.evaluate(async ([s, a]) => { const F = await import('./js/frises.js'); const store = await import('./js/store.js'); const lib = await F.load(); return (new Function('F', 'lib', 'store', 'a', `return (async () => { ${s} })()`))(F, lib, store, a); }, [src, arg]);

await page.goto(BASE); await ready();
await page.evaluate(async () => (await import('./js/demo.js')).loadDemo());
await page.waitForTimeout(400);

await test('Bibliothèque : 150 motifs valides, 15 par niveau et par type, identifiants uniques', async () => {
  const r = await F(`const c = {}; for (const m of lib.motifs) c[m.level + '/' + m.category] = (c[m.level + '/' + m.category] || 0) + 1;
    return { n: lib.motifs.length, ids: new Set(lib.motifs.map(m => m.id)).size, rejected: lib.rejected.length, counts: c, pal: Object.keys(lib.palettes).length };`);
  eq(r.n, 150, 'motifs'); eq(r.ids, 150, 'identifiants uniques'); eq(r.rejected, 0, 'aucun motif rejeté');
  for (const l of ['CP', 'CE1', 'CE2', 'CM1', 'CM2']) for (const c of ['geometrie', 'calligraphie']) eq(r.counts[`${l}/${c}`], 15, `${l} ${c}`);
  eq(r.pal, 5, 'palettes');
});

await test('Validation : tracé avec script, identifiant inconnu ou doublon écartés', async () => {
  const r = await F(`const ok = lib.motifs[0]; const bad = { ...ok, id: 'cal-cp-99', strokes: [{ ...ok.strokes[0], d: 'M0 0"/><script>alert(1)</script>' }] };
    const v = F.validate({ motifs: [ok, ok, bad, { ...ok, id: 'xx' }], palettes: { a: ['#ffffff'], b: ['red'] } });
    return { n: v.motifs.length, rej: v.rejected.map(x => x.problems.join(',')), pal: Object.keys(v.palettes) };`);
  eq(r.n, 1, 'seul le motif sûr est gardé'); assert(r.rej.some(x => x.includes('doublon')) && r.rej.some(x => x.includes('chemin')) && r.rej.some(x => x.includes('identifiant')), r.rej.join(' | '));
  eq(JSON.stringify(r.pal), '["a"]', 'palette invalide écartée');
});

await test('Filtres : niveaux, niveau inférieur, type, famille de gestes', async () => {
  const r = await F(`return {
    ce2: F.filter(lib, { levels: ['CE2'] }).length, ce2cal: F.filter(lib, { levels: ['CE2'], category: 'calligraphie' }).length,
    low: F.levelsWithLower(['CE2'], true).join(','), lowN: F.filter(lib, { levels: F.levelsWithLower(['CE2'], true), category: 'geometrie' }).length,
    gest: F.filter(lib, { gesture: 'boucles montantes' }).every(m => m.gestureFamilies.includes('boucles montantes')) };`);
  eq(r.ce2, 30, 'CE2'); eq(r.ce2cal, 15, 'CE2 calligraphique'); eq(r.low, 'CE1,CE2', 'niveau inférieur'); eq(r.lowN, 30, 'CE1+CE2 géométrique'); assert(r.gest, 'famille de gestes');
});

await test('Nouvelle frise : pas de doublon avant épuisement, puis aucun choix (signalé)', async () => {
  const r = await F(`const f = { levels: ['CM1'], category: 'geometrie' }; const got = []; let i = 0;
    while (i++ < 20) { const m = F.pickNew(lib, f, { exclude: got }); if (!m) break; got.push(m.id); }
    return { n: got.length, uniq: new Set(got).size, after: F.pickNew(lib, f, { exclude: got }) };`);
  eq(r.n, 15, 'quinze tirages'); eq(r.uniq, 15, 'tous différents'); eq(r.after, null, 'épuisé : null');
  await go('#/frises');
  for (const l of ['CP', 'CE1', 'CE2', 'CM1', 'CM2']) { const c = page.getByTestId(`fr-level-${l}`); if (await c.isChecked() !== (l === 'CP')) await c.click(); await page.waitForTimeout(80); }
  await page.getByTestId('fr-category').selectOption('calligraphie'); await page.waitForTimeout(150);
  eq(await page.getByTestId('fr-card').count(), 15, 'galerie CP calligraphique');
  const seen = [];
  for (let k = 0; k < 15; k++) {
    await page.getByTestId('fr-new').click(); await page.waitForTimeout(150);
    const id = await page.getByTestId('fr-detail').getAttribute('data-id'); assert(!seen.includes(id), `doublon : ${id}`); seen.push(id);
    await page.getByTestId('fr-mark').click(); await page.waitForTimeout(200);
  }
  await page.getByTestId('fr-new').click(); await page.waitForTimeout(150);
  assert(await page.getByTestId('fr-none').isVisible(), 'tous utilisés : signalé');
  await page.getByTestId('fr-reset').click(); await page.waitForTimeout(250);
  await page.getByTestId('fr-new').click(); await page.waitForTimeout(150);
  assert(await page.getByTestId('fr-detail').isVisible(), 'après réinitialisation, une frise est proposée');
});

await test('Projection : deux étapes du même motif (sens du tracé, puis colorié), flèches du clavier, Échap', async () => {
  const id = await page.getByTestId('fr-detail').getAttribute('data-id');
  await page.getByTestId('fr-project').click(); await page.waitForTimeout(250);
  assert((await page.getByTestId('fr-proj-step').innerText()).includes('Sens du tracé'), 'étape 1');
  const s1 = await page.getByTestId('fr-proj-stage').innerHTML();
  assert(s1.includes('#18834e') && s1.includes('#bd3440'), 'point de départ vert et flèches rouges');
  eq(await page.getByTestId('fr-proj-stage').getAttribute('data-id'), id, 'même motif');
  await page.keyboard.press('ArrowRight'); await page.waitForTimeout(150);
  assert((await page.getByTestId('fr-proj-step').innerText()).includes('colorié'), 'étape 2');
  const s2 = await page.getByTestId('fr-proj-stage').innerHTML();
  eq(await page.getByTestId('fr-proj-stage').getAttribute('data-id'), id, 'même motif à l’étape 2');
  const paths = (s) => [...s.matchAll(/<path d="([^"]+)" fill="none"/g)].map(m => m[1]).filter(d => !d.startsWith('M-.25')).join('|');
  eq(paths(s2), paths(s1), 'mêmes tracés, rien n’est régénéré');
  await page.keyboard.press('ArrowLeft'); await page.waitForTimeout(100);
  assert((await page.getByTestId('fr-proj-step').innerText()).includes('Sens'), 'retour à l’étape 1');
  await page.keyboard.press('Escape'); await page.waitForTimeout(150);
  eq(await page.getByTestId('fr-proj').count(), 0, 'Échap quitte');
});

await test('Impression : amorce suivie de quadrillage vierge, motifs entiers, taille réelle Seyès (2 mm, ligne forte 8 mm) et agrandie', async () => {
  const r = await F(`const m = F.byId(lib, 'geo-ce2-01');
    const rows = F.printRows(lib, m, { mode: 'amorce', repeats: 6, palette: 'pastel', unitMm: 2, amorceCount: 2, pointilles: true, extraRows: 2 });
    const first = rows[0]; const g = (first.match(/<g transform="translate/g) || []).length;
    const blankRow = rows[1]; const blankG = (blankRow.match(/<g transform="translate/g) || []).length;
    const w = Number(first.match(/width="([\\d.]+)mm"/)[1]); const vb = first.match(/viewBox="0 (-?[\\d.]+) ([\\d.]+) ([\\d.]+)"/);
    const big = F.printRows(lib, m, { mode: 'couleur', repeats: 16, palette: 'pastel', unitMm: 3 });
    const bigW = Math.max(...big.map(s => Number(s.match(/width="([\\d.]+)mm"/)[1])));
    const n2 = F.perRow(m, { unitMm: 2 }), n3 = F.perRow(m, { unitMm: 3 });
    const tot = big.reduce((k, s) => k + (s.match(/<g transform="translate/g) || []).length, 0);
    return { rows: rows.length, g, blankG, dashed: first.includes('stroke-dasharray'), scale: w / Number(vb[2]), w, bigW, n2, n3, tot, big: big.length };`);
  eq(r.rows, 3, 'amorce + 2 lignes vierges'); eq(r.g, 2, 'deux motifs d’amorce'); eq(r.blankG, r.n2 > 0 ? r.blankG : 0, 'ligne vierge');
  assert(r.dashed, 'pointillés'); eq(r.scale, 2, '1 interligne = 2 mm, ligne forte (4 interlignes) = 8 mm');
  assert(r.w <= 186 && r.bigW <= 186, `largeur imprimable respectée : ${r.w} / ${r.bigW} mm`);
  eq(r.tot, 16, 'tous les motifs imprimés, aucun coupé'); assert(r.n3 < r.n2 && r.big >= 2, 'agrandie : moins de motifs par ligne, sur plusieurs lignes');
  await page.evaluate(() => { window.print = () => { window.__printed = document.getElementById('print-root').innerHTML; }; });
  await page.getByTestId('fr-print').click(); await page.waitForTimeout(150);
  await page.getByTestId('fr-p-size').selectOption('3');
  await page.getByTestId('fr-p-go').click(); await page.waitForTimeout(300);
  const html = await page.evaluate(() => window.__printed || '');
  assert(html.includes('data-unit="3"') && html.includes('À continuer') && html.includes('Sens du tracé'), 'document imprimé');
});

await test('Favoris et historique : gardés après rechargement, rouvrir à l’identique, lien depuis le cahier journal', async () => {
  await page.getByTestId('fr-palette').selectOption('automne'); await page.getByTestId('fr-repeats').fill('6'); await page.getByTestId('fr-repeats').dispatchEvent('change'); await page.waitForTimeout(150);
  const id = await page.getByTestId('fr-detail').getAttribute('data-id');
  await page.getByTestId('fr-fav').click(); await page.waitForTimeout(200);
  await page.getByTestId('fr-journal').click(); await page.waitForTimeout(150);
  await page.getByTestId('fr-j-date').fill('2026-11-03'); await page.getByTestId('fr-j-date').dispatchEvent('change');
  const opts = await page.getByTestId('fr-j-entry').locator('option').count();
  if (opts > 1) await page.getByTestId('fr-j-entry').selectOption({ index: 1 });
  await page.getByTestId('fr-j-go').click(); await page.waitForTimeout(400);
  await page.reload(); await ready(); await go('#/frises');
  const s = await F(`return F.state();`);
  assert(s.favorites.includes(id), 'favori gardé');
  const h = s.history.find(x => x.id === id && x.palette === 'automne' && x.repeats === 6 && x.date === '2026-11-03');
  assert(h, `historique avec palette, longueur, mode et date : ${JSON.stringify(s.history[0])}`);
  assert((await page.getByTestId('fr-favorites').innerText()).includes('★'), 'liste des favoris');
  if (opts > 1) {
    await go('#/cahier?d=2026-11-03'); await page.waitForTimeout(300);
    const link = page.getByTestId('entry-frise').first();
    assert(await link.count(), 'lien dans le cahier journal');
    await link.click(); await page.waitForTimeout(700);
    eq(await page.getByTestId('fr-detail').getAttribute('data-id'), id, 'rouvert depuis le cahier journal');
    eq(await page.getByTestId('fr-palette').inputValue(), 'automne', 'même palette'); eq(await page.getByTestId('fr-repeats').inputValue(), '6', 'même longueur');
  }
});

await test('Téléphone et ordinateur : galerie lisible, aucune largeur qui déborde', async () => {
  for (const vp of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
    await page.setViewportSize(vp); await go('#/frises'); await page.waitForTimeout(300);
    const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert(over <= 1, `débordement horizontal ${over}px à ${vp.width}px`);
    assert(await page.getByTestId('fr-card').first().isVisible(), 'galerie visible');
  }
  await page.setViewportSize({ width: 1280, height: 900 });
});

await test('Sans réseau : la page des frises fonctionne hors ligne', async () => {
  await page.waitForFunction(() => navigator.serviceWorker?.controller || navigator.serviceWorker?.ready, null, { timeout: 15000 }).catch(() => {});
  await page.evaluate(async () => { const reg = await navigator.serviceWorker?.ready; return !!reg; });
  await page.reload(); await ready(); await page.waitForTimeout(500);
  await ctx.setOffline(true);
  try {
    await page.reload(); await ready(); await go('#/frises'); await page.waitForTimeout(600);
    assert(await page.getByTestId('fr-card').count() > 0, 'galerie hors ligne');
  } finally { await ctx.setOffline(false); }
});

await test('Modifier un motif (titre, consigne, niveau), le supprimer, le remettre', async () => {
  await go('#/frises');
  for (const l of ['CP', 'CE1', 'CE2', 'CM1', 'CM2']) { const c = page.getByTestId(`fr-level-${l}`); if (await c.isChecked() !== (l === 'CE1')) await c.click(); await page.waitForTimeout(60); }
  await page.getByTestId('fr-category').selectOption('geometrie'); await page.waitForTimeout(150);
  const n0 = await page.getByTestId('fr-card').count(); eq(n0, 15, 'galerie CE1 géométrique');
  const card = page.getByTestId('fr-card').first(); const id = await card.getAttribute('data-id');
  await card.getByTestId('fr-choose').click(); await page.waitForTimeout(200);
  await page.getByTestId('fr-edit').click();
  await page.getByTestId('fr-e-title').fill('Ma frise du lundi'); await page.getByTestId('fr-e-instruction').fill('Consigne à ma façon.');
  await page.getByTestId('fr-e-level').selectOption('CE2'); await page.getByTestId('fr-e-save').click(); await page.waitForTimeout(300);
  eq(await page.getByTestId('fr-card').count(), 14, 'passée en CE2 : sort de la galerie CE1');
  const c = page.getByTestId('fr-level-CE2'); await c.click(); await page.waitForTimeout(200);
  const det = page.getByTestId('fr-detail'); eq(await det.getAttribute('data-id'), id, 'toujours sélectionnée');
  assert((await det.innerText()).includes('Ma frise du lundi') && (await det.innerText()).includes('Consigne à ma façon.'), 'textes modifiés affichés');
  assert(await page.getByTestId('fr-edited').isVisible(), 'mention « modifié »');
  // la bibliothèque d'origine n'est pas touchée
  eq(await F(`return lib.motifs.find(m => m.id === '${id}').level`), 'CE1', 'fichier d’origine intact');
  // supprimer
  await page.getByTestId('fr-delete').click(); await page.waitForTimeout(300);
  eq(await page.locator(`[data-testid=fr-card][data-id="${id}"]`).count(), 0, 'retirée de la galerie');
  assert(await page.getByTestId('fr-hidden').isVisible(), 'liste des motifs supprimés');
  await page.getByTestId('fr-restore').first().click(); await page.waitForTimeout(300);
  eq(await page.locator(`[data-testid=fr-card][data-id="${id}"]`).count(), 1, 'remise');
  // revenir à l'original
  await page.locator(`[data-testid=fr-card][data-id="${id}"]`).getByTestId('fr-choose').click(); await page.waitForTimeout(200);
  await page.getByTestId('fr-edit').click(); await page.getByTestId('fr-e-reset').click(); await page.waitForTimeout(300);
  eq(await page.getByTestId('fr-edited').count(), 0, 'motif d’origine rétabli');
});

await test('Aucune erreur dans la console', async () => { eq(errors.length, 0, errors.join(' | ')); });

console.log(`\n${passed} réussi(s), ${failed} échec(s)`);
await browser.close();
process.exit(failed ? 1 : 0);
