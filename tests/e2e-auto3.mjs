// Automatismes (v0.31) : rendez-vous parents préparé, voix de l'appareil, mot du jour et dictée, plan de travail des groupes
// de besoin, « Cette semaine en classe », cahiers ramassés, fiches de liaison. Données fictives uniquement.
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
const BASE = process.env.BASE || 'http://localhost:8080/';
const OUT = new URL('./out/', import.meta.url).pathname; mkdirSync(OUT, { recursive: true });
let passed = 0, failed = 0;
const browser = await chromium.launch();
const ctx = await browser.newContext({ locale: 'fr-FR', viewport: { width: 1280, height: 900 }, bypassCSP: true });
await ctx.addInitScript(() => {
  window.__said = [];
  const fake = { speak: (u) => window.__said.push({ t: u.text, l: u.lang }), cancel: () => {}, getVoices: () => [], onvoiceschanged: null };
  try { Object.defineProperty(window, 'speechSynthesis', { value: fake, configurable: true }); } catch { /* */ }
  if (!window.SpeechSynthesisUtterance) window.SpeechSynthesisUtterance = function (t) { this.text = t; };
});
const page = await ctx.newPage();
const errors = []; page.on('pageerror', e => errors.push(e.message)); page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
async function test(name, fn) { try { await fn(); passed++; console.log(`✔ ${name}`); } catch (e) { failed++; console.log(`✘ ${name}\n   `, e.message); try { await page.screenshot({ path: `${OUT}echec-auto3-${failed}.png` }); } catch { /* */ } } }
const assert = (c, m) => { if (!c) throw new Error(m); };
const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${m} — attendu ${JSON.stringify(b)}, obtenu ${JSON.stringify(a)}`); };
const go = async (hash) => { await page.evaluate(h => { location.hash = h; }, hash); await page.waitForTimeout(450); };
const S = (body, arg) => page.evaluate(new Function('arg', `return (async () => { const store = await import('./js/store.js'); const model = await import('./js/model.js'); ${body} })()`), arg);
const capturePrint = () => page.evaluate(() => { window.__p = ''; window.print = () => { window.__p = document.getElementById('print-root').textContent; }; });

await page.goto(BASE); await page.waitForFunction(() => window.__classeurReady === true);
await page.evaluate(async () => (await import('./js/demo.js')).loadDemo()); await page.waitForTimeout(400);
await capturePrint();

await test('Rendez-vous parents : fiche d’une page préparée (forces, à travailler, fluence, présence)', async () => {
  const name = await S(`const cls = model.currentClass(); const t = model.todayIso(); const s = model.studentsOfClass(cls.id)[0].student;
    await store.create('evaluation', { classId: cls.id, title: 'Éval RDV test', date: t, subject: 'Mathématiques', mode: 'maîtrise', items: [{ id: 'a', label: 'Tables de 2' }, { id: 'b', label: 'Soustractions' }], results: { [s.id]: { items: { a: { level: 'A' }, b: { level: 'NA' } } } } });
    await store.create('fluence', { classId: cls.id, studentId: s.id, date: t, words: 70, errors: 0, seconds: 60, mcm: 70 });
    await store.create('rdvslot', { classId: cls.id, date: model.addDays(t, 2), start: '16:45', end: '17:05', studentId: s.id, status: 'réservé', with: 'sa maman', motif: 'Point d’étape' });
    return s.firstName;`);
  await go('#/rdv');
  await page.getByTestId('rdv-row').filter({ hasText: name }).getByTestId('rdv-prep').click(); await page.waitForTimeout(400);
  const p = await page.evaluate(() => window.__p);
  for (const x of [`Rendez-vous — ${name}`, 'Points forts', 'Tables de 2', 'À travailler', 'Soustractions', '70 mots', 'Présence', 'Notes pendant l’entretien']) assert(p.includes(x), `contient ${x}`);
});

await test('Voix de l’appareil : consigne de la séance projetée, rituel d’anglais', async () => {
  const id = await S(`const cls = model.currentClass(); const s = await store.create('session', { classId: cls.id, title: 'Voix test', subject: 'Français', phases: [{ id: 'p', kind: 'rappel', title: 'Rappel', consigne: 'Relis la phrase au tableau.' }] }); return s.id;`);
  await go(`#/seance/${id}`); await page.getByTestId('session-live').click(); await page.waitForTimeout(200);
  await page.getByTestId('live-speak').click();
  let said = await page.evaluate(() => window.__said.at(-1));
  eq(said, { t: 'Relis la phrase au tableau.', l: 'fr-FR' }, 'consigne lue en français');
  await page.keyboard.press('Escape');
  await go('#/projection'); await page.getByTestId('panel-anglais').check().catch(() => {}); await page.waitForTimeout(200);
  await page.getByTestId('anglais-speak').click(); await page.waitForTimeout(400); said = await page.evaluate(() => window.__said.at(-1));
  assert(said.l === 'en-GB' && said.t.includes('Today is') && said.t.includes('How are you today?'), `rituel lu en anglais : ${JSON.stringify(said)}`);
});

await test('Mot du jour : liste à soi, projeté, puis revient une semaine plus tard ; dictée lue deux fois', async () => {
  await go('#/mots');
  await page.getByTestId('word-add').fill('chaton : petit chat : Le chaton dort sur le coussin.\nmurmurer : parler très bas');
  await page.getByTestId('word-add-save').click(); await page.waitForTimeout(350);
  await go('#/');
  assert((await page.getByTestId('today-word').innerText()).includes('chaton'), 'carte du mot du jour');
  await page.getByTestId('word-project').click(); await page.waitForTimeout(250);
  eq(await page.getByTestId('word-main').innerText(), 'chaton', 'mot projeté');
  await page.getByTestId('word-speak').click();
  assert((await page.evaluate(() => window.__said.at(-1).t)).startsWith('chaton. petit chat'), 'mot lu');
  await page.screenshot({ path: `${OUT}auto3-mot-du-jour.png` });
  await page.keyboard.press('Escape');
  const back = await page.evaluate(async () => { const M = await import('./js/model.js'); const store = await import('./js/store.js'); const W = await import('./js/pages/mots.js'); const cls = M.currentClass(); const t = M.todayIso();
    const w = W.wordsOf(cls).find(x => x.mot === 'chaton'); await store.update(w.id, { shownAt: M.addDays(t, -7) });
    return { back: W.wordsBack(cls, t).map(x => x.mot), today: W.wordOfDay(cls, t)?.mot }; });
  eq(back, { back: ['chaton'], today: 'murmurer' }, 'revient à J+7, mot suivant aujourd’hui');
  await go('#/mots');
  await page.getByTestId('dict-words').fill('hibou, genou, caillou');
  await page.getByTestId('dict-save').click(); await page.waitForTimeout(300);
  await page.evaluate(() => { window.__said = []; });
  await page.getByTestId('dict-start').click(); await page.waitForTimeout(2900);
  eq(await page.evaluate(() => window.__said.map(x => x.t)), ['hibou', 'hibou'], 'premier mot lu deux fois');
  eq(await page.getByTestId('dict-word').innerText(), '• • •', 'mot caché');
  await page.getByTestId('dict-next').click(); await page.getByTestId('dict-show').click();
  eq(await page.getByTestId('dict-word').innerText(), 'genou', 'correction');
  await page.keyboard.press('Escape');
  eq(await S(`return store.all('dictation')[0].words`), ['hibou', 'genou', 'caillou'], 'mots de la semaine gardés');
});

await test('Groupes de besoin → plan de travail de la semaine, une tâche adaptée par groupe', async () => {
  const ev = await S(`const cls = model.currentClass(); const st = model.studentsOfClass(cls.id).map(x => x.student.id); const lv = ['NA', 'ECA', 'A', 'D']; const results = {};
    st.forEach((id, i) => { results[id] = { items: { i1: { level: lv[i % 4] } } }; });
    const e = await store.create('evaluation', { classId: cls.id, title: 'Additions posées', date: model.todayIso(), subject: 'Mathématiques', mode: 'maîtrise', items: [{ id: 'i1', label: 'Additions' }], results }); return e.id;`);
  await go(`#/evaluations/${ev}`);
  await page.getByTestId('ev-groups').click(); await page.waitForTimeout(200);
  await page.getByTestId('ev-groups-save').click(); await page.waitForTimeout(500);
  const wp = await S(`return store.all('workplan').find(w => w.evaluationId === arg)`, ev);
  assert(wp && wp.tasks.length >= 6, 'plan créé');
  assert(wp.tasks.every(t => t.for === 'eleves' && t.studentIds.length), 'tâches par élèves');
  assert(wp.tasks.some(t => /refais avec la maîtresse/.test(t.label)) && wp.tasks.some(t => /défi/.test(t.label)), 'adaptées au niveau');
  assert(wp.tasks.some(t => / — \d+ [+−] \d+/.test(t.label)), 'calculs d’entraînement générés');
});

await test('« Cette semaine en classe » : rédigé d’après le cahier journal et l’agenda, copiable, version gardée', async () => {
  await S(`const cls = model.currentClass(); const mon = model.mondayOf(model.todayIso());
    await store.create('occurrence', { classId: cls.id, date: mon, start: '10:00', end: '10:45', subject: 'Questionner le monde', status: 'faite', snapshot: { title: 'S1', sequenceTitle: 'Le cycle de l’eau' } });
    await store.create('occurrence', { classId: cls.id, date: model.addDays(mon, 1), start: '10:00', end: '10:45', subject: 'Questionner le monde', status: 'faite', snapshot: { title: 'S2', sequenceTitle: 'Le cycle de l’eau' } });
    await store.create('event', { title: 'Sortie au musée (exemple)', date: model.addDays(mon, 8), start: '09:00', classId: cls.id, personal: false });`);
  await go('#/mot-familles');
  const t = await page.getByTestId('wl-text').inputValue();
  assert(t.includes('Cette semaine en classe') && t.includes('Questionner le monde : ') && t.includes('Le cycle de l’eau') && t.includes('Sortie au musée'), t);
  eq(t.split('Le cycle de l’eau').length, 2, 'sans doublon');
  await page.getByTestId('wl-text').fill(t + '\nPS : merci pour les bouchons !'); await page.getByTestId('wl-save').click(); await page.waitForTimeout(300);
  await go('#/ma-journee'); await go('#/mot-familles');
  assert((await page.getByTestId('wl-text').inputValue()).includes('bouchons'), 'version gardée');
});

await test('Cahiers ramassés : cocher, rappel le lendemain, oublis répétés et mot aux parents', async () => {
  await go('#/ramassage');
  await page.getByTestId('col-label').fill('Cahier du jour'); await page.getByTestId('col-new').click(); await page.waitForTimeout(300);
  const n = await page.getByTestId('col-st').count();
  await page.getByTestId('col-st').nth(1).click(); await page.waitForTimeout(250);
  eq(await page.getByTestId('col-count').innerText(), `${n - 1} manquant(s)`, 'un rendu');
  await page.getByTestId('col-all').click(); await page.waitForTimeout(250);
  eq(await page.getByTestId('col-count').innerText(), 'complet ✓', 'tout rendu');
  const name = await S(`const cls = model.currentClass(); const st = model.studentsOfClass(cls.id).map(x => x.student); const t = model.todayIso();
    for (const d of [-1, -3]) await store.create('collect', { classId: cls.id, label: d === -1 ? 'Poésie' : 'Coupon sortie', date: model.addDays(t, d), got: st.slice(1).map(s => s.id), excused: [], closed: false });
    return st[0].firstName;`);
  await go('#/ma-journee'); await go('#/');
  assert((await page.getByTestId('today-collect').innerText()).includes(name), 'rappel sur Aujourd’hui');
  await go('#/ramassage');
  await page.getByTestId('col-forgetful').getByTestId('col-note').click(); await page.waitForTimeout(200);
  const note = await page.getByTestId('col-note-text').inputValue();
  assert(note.includes(name) && note.includes('Poésie') && note.includes('Coupon sortie'), 'mot aux parents');
  await page.screenshot({ path: `${OUT}auto3-ramassage.png` });
  await page.keyboard.press('Escape');
});

await test('Fiches de liaison : remplies d’après l’année, complétées, imprimées', async () => {
  await go('#/liaison');
  const n = await S(`return model.studentsOfClass(model.currentClass().id).length`);
  eq(await page.getByTestId('li-student').count(), n, 'une fiche par élève');
  const first = page.getByTestId('li-student').first(); await first.locator('summary').click();
  await first.getByTestId('li-points').fill('Besoin de temps pour démarrer.'); await first.getByTestId('li-points').blur(); await page.waitForTimeout(300);
  await first.getByTestId('li-print').click(); await page.waitForTimeout(300);
  const p = await page.evaluate(() => window.__p);
  assert(p.includes('Fiche de liaison') && p.includes('Besoin de temps') && p.includes('Tables de 2') && p.includes('70 mots'), 'contenu de la fiche');
  await page.screenshot({ path: `${OUT}auto3-liaison.png` });
});

await test('Pas d’erreur dans la console', async () => { eq(errors.filter(e => !/favicon|Failed to load resource/.test(e)), [], 'erreurs'); });
console.log(`\n${passed} réussi(s), ${failed} échec(s)`);
await browser.close();
process.exit(failed ? 1 : 0);
