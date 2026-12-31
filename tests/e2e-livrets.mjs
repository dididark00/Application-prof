// Livrets reliés aux évaluations ; répartition et décloisonnement ; suppressions groupées, corbeille ; prêts ; informations élèves.
import { chromium } from 'playwright';
import { writeFileSync, mkdirSync } from 'node:fs';

const BASE = process.env.BASE || 'http://localhost:8080/';
const OUT = new URL('./out/', import.meta.url).pathname;
mkdirSync(OUT, { recursive: true });
let passed = 0, failed = 0; const results = [];
let page;
async function test(name, fn) {
  try { await fn(); passed++; results.push(`✔ ${name}`); console.log(`✔ ${name}`); }
  catch (e) { failed++; results.push(`✘ ${name}\n    ${e.message.split('\n')[0]}`); console.log(`✘ ${name}\n   `, e.message); try { await page.screenshot({ path: `${OUT}echec-livrets-${failed}.png`, fullPage: true }); } catch { /* */ } }
}
const assert = (c, m) => { if (!c) throw new Error(m); };
const eq = (a, b, m) => { if (a !== b) throw new Error(`${m} — attendu ${JSON.stringify(b)}, obtenu ${JSON.stringify(a)}`); };
const browser = await chromium.launch();
const ctx = await browser.newContext({ locale: 'fr-FR', viewport: { width: 1280, height: 900 }, bypassCSP: true });
await ctx.addInitScript(() => { try { if (!localStorage.getItem('classeur.cahier.layout')) localStorage.setItem('classeur.cahier.layout', 'liste'); } catch { /* */ } }); // cahier en liste complète (les deux panneaux sont testés à part)
page = await ctx.newPage();
const errors = [];
page.on('pageerror', e => errors.push(e.message));
page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
const go = async (hash) => { await page.evaluate(h => { location.hash = h; }, hash); await page.waitForTimeout(350); };
const S = (fn, arg) => page.evaluate(async ([src, a]) => {
  const m = { store: await import('./js/store.js'), model: await import('./js/model.js') };
  return (new Function(...Object.keys(m), 'a', `return (async () => { ${src} })()`))(...Object.values(m), a);
}, [fn, arg]);

await page.goto(BASE); await page.waitForFunction(() => window.__classeurReady === true);
await page.evaluate(async () => (await import('./js/demo.js')).loadDemo());
await page.waitForTimeout(400);
await S(`const cls = store.all('class').find(c => c.name === 'CE2 (démo)'); await store.setSettings({ currentYearId: cls.yearId, currentClassId: cls.id });`);
await page.evaluate(() => { window.print = () => { window.__p = document.getElementById('print-root').textContent; window.__n = document.querySelectorAll('#print-root .livret-page').length; }; });
const N = await S(`return model.studentsOfClass(store.getSettings().currentClassId).length;`);


await test('Informations élèves : un clic sur « Lunettes » ou « Gaucher » affiche la coche', async () => {
  await go('#/infos');
  for (const key of ['lunettes', 'gaucher']) {
    const b = page.getByTestId(`info-${key}`).first();
    if (!await b.count()) continue;
    const before = await b.innerText();
    await b.click(); await page.waitForTimeout(300);
    const after = await page.getByTestId(`info-${key}`).first().innerText();
    assert(before !== after, `${key} : la case change (${JSON.stringify(before)} → ${JSON.stringify(after)})`);
    await page.getByTestId(`info-${key}`).first().click(); await page.waitForTimeout(300);
    eq(await page.getByTestId(`info-${key}`).first().innerText(), before, `${key} : second clic revient`);
  }
});

await test('Supprimer… : choisir des séquences (avec leurs fiches), corbeille, restaurer la sélection', async () => {
  await S(`const c = store.getSettings().currentClassId; for (const t of ['Séq X (exemple)', 'Séq Y (exemple)']) await store.create('sequence', { classId: c, title: t, subject: 'Français', levels: ['CE2'] });`);
  const n0 = await S(`return store.all('sequence').filter(x => !x.deletedAt && x.classId === store.getSettings().currentClassId).length;`);
  assert(n0 >= 2, 'des séquences de démo');
  await go('#/sequences');
  await page.getByTestId('bulk-open').click(); await page.waitForTimeout(200);
  await page.getByTestId('bulk-item').first().check(); await page.getByTestId('bulk-item').nth(1).check();
  if (await page.getByTestId('bulk-children').count()) await page.getByTestId('bulk-children').check();
  await page.getByTestId('bulk-go').click(); await page.waitForTimeout(400);
  eq(await S(`return store.all('sequence').filter(x => !x.deletedAt && x.classId === store.getSettings().currentClassId).length;`), n0 - 2, '2 séquences en moins');
  await go('#/reglages/corbeille');
  const items = page.getByTestId('trash-item'); assert(await items.count() >= 2, 'dans la corbeille');
  await page.getByTestId('trash-all').check(); await page.waitForTimeout(100);
  await page.getByTestId('trash-restore').click(); await page.waitForTimeout(500);
  eq(await S(`return store.all('sequence').filter(x => !x.deletedAt && x.classId === store.getSettings().currentClassId).length;`), n0, 'restaurées');
});

await test('Supprimer… : tout sélectionner sur les progressions', async () => {
  await go('#/progressions');
  if (!await page.getByTestId('bulk-open').count()) return;
  await page.getByTestId('bulk-open').click(); await page.waitForTimeout(200);
  await page.getByTestId('bulk-all').check(); await page.getByTestId('bulk-go').click(); await page.waitForTimeout(400);
  eq(await S(`return store.all('progression').filter(x => !x.deletedAt && x.classId === store.getSettings().currentClassId).length;`), 0, 'toutes en corbeille');
  await page.getByText('Annuler', { exact: true }).last().click().catch(() => {}); await page.waitForTimeout(400);
});

await test('Corbeille : délai de vidage automatique', async () => {
  await S(`const r = await store.create('task', { title: 'Vieille tâche', done: false }); await store.update(r.id, { deletedAt: '2020-01-01T00:00:00Z' });`);
  await page.evaluate(async () => { const st = await import('./js/store.js'); await st.setSettings({ trashDays: 30 }); await (await import('./js/main.js')).autoPurgeTrash(new Date()); });
  eq(await S(`return store.all('task').some(t => t.title === 'Vieille tâche') || !!store.trash?.().some?.(t => t.title === 'Vieille tâche');`), false, 'purgée après 30 jours');
  await go('#/reglages/corbeille');
  await page.getByTestId('trash-days').selectOption('0'); await page.waitForTimeout(200);
  eq(await S(`return store.getSettings().trashDays;`), 0, 'jamais');
});

await test('Bibliothèque : modifier puis supprimer un emprunt', async () => {
  const id = await S(`const cls = store.get(store.getSettings().currentClassId); const st = model.studentsOfClass(cls.id)[0].student;
    const b = await store.create('book', { title: 'Livre test', sequenceIds: [], copies: [{ id: 'cpT', code: 'LT-1' }] });
    const l = await store.create('loan', { classId: cls.id, yearId: cls.yearId, bookId: b.id, copyId: 'cpT', studentId: st.id, start: '2026-10-01', due: '2026-10-15', returnedAt: null }); return l.id;`);
  await go('#/bibliotheque');
  for (const t of await page.locator('.seg button').all()) { if (/prêt/i.test(await t.innerText())) { await t.click(); await page.waitForTimeout(200); break; } }
  await page.getByTestId('edit-loan').first().click(); await page.waitForTimeout(200);
  await page.getByTestId('loan-due').fill('2026-11-20'); await page.getByTestId('loan-save').click(); await page.waitForTimeout(300);
  const l = await S(`return store.get(a);`, id); eq(l?.due, '2026-11-20', 'date modifiée');
  assert(l, 'date de retour prévue modifiée');
  await page.getByTestId('edit-loan').first().click(); await page.waitForTimeout(200);
  await page.getByTestId('loan-delete').click(); await page.waitForTimeout(300);
  const conf = page.locator('.modal').getByRole('button', { name: /Supprimer/ }); if (await conf.count()) { await conf.last().click(); await page.waitForTimeout(300); }
  eq(await S(`const x = store.get(a); return !!x && !x.deletedAt;`, l.id), false, 'emprunt supprimé');
});

await test('Livrets : évaluations reliées à la période, exclusion, ajout, livret généré compétence par compétence', async () => {
  const data = await S(`const cls = store.get(store.getSettings().currentClassId); const year = store.get(cls.yearId); const per = model.periodOfDate(year, model.todayIso()) || [...model.periodsOf(year)].reverse().find(p => p.start <= model.todayIso()) || model.periodsOf(year)[0];
    const st = model.studentsOfClass(cls.id)[0].student;
    const mk = (title, date, lvl) => store.create('evaluation', { classId: cls.id, title, subject: 'Mathématiques', date, items: [{ id: 'i1', label: title + ' item', maxPoints: '' }], results: { [st.id]: { items: { i1: { level: lvl } } } } });
    const a = await mk('Éval A test', per.start, 'A'); const b = await mk('Éval B test', per.start, 'NA'); const c = await mk('Éval C ancienne', '2020-01-10', 'D');
    return { a: a.id, b: b.id, c: c.id, per: per.id };`);
  await go('#/livrets');
  const panel = page.getByTestId('livret-evals'); await panel.locator('summary').click(); await page.waitForTimeout(150);
  const boxB = panel.locator('li', { hasText: 'Éval B test' }).getByTestId('livret-eval');
  await boxB.uncheck(); await page.waitForTimeout(300);
  await page.getByTestId('livret-evals').locator('summary').click().catch(() => {});
  await page.getByTestId('livret-eval-add').selectOption(data.c); await page.waitForTimeout(300);
  const ids = await page.evaluate(async () => { const st = await import('./js/store.js'); const m = await import('./js/model.js'); const L = await import('./js/pages/livrets.js'); const cls = st.get(st.getSettings().currentClassId); const y = st.get(cls.yearId); const per = m.periodOfDate(y, m.todayIso()) || [...m.periodsOf(y)].reverse().find(p => p.start <= m.todayIso()) || m.periodsOf(y)[0]; return L.livretEvals(cls, per).map(e => e.title); });
  assert(ids.includes('Éval A test') && !ids.includes('Éval B test') && ids.includes('Éval C ancienne'), `sélection ${ids.join(', ')}`);
  await page.getByTestId('livrets-generate').click(); await page.waitForTimeout(200); await page.getByTestId('gen-go').click(); await page.waitForTimeout(300);
  const txt = await page.evaluate(() => window.__p || '');
  assert(txt.includes('Éval A test item') && !txt.includes('Éval B test item') && txt.includes('Éval C ancienne'), 'livret généré avec les évaluations choisies');
  assert((await page.evaluate(() => window.__n)) >= 2, 'un livret par élève');
});

await test('Maternelle : carnet de suivi des apprentissages avec réussites et portfolio', async () => {
  const ok = await S(`const cls = store.all('class').find(c => (c.levels || []).every(l => ['TPS','PS','MS','GS'].includes(l)) && !c.deletedAt); if (!cls) return false;
    await store.setSettings({ currentYearId: cls.yearId, currentClassId: cls.id }); const st = model.studentsOfClass(cls.id)[0]?.student; if (!st) return false;
    await store.create('observation', { studentId: st.id, date: model.todayIso(), kind: 'réussite', text: 'Écrit son prénom seul' }); return true;`);
  if (!ok) return;
  await go('#/livrets');
  assert((await page.locator('.page h1').innerText()).toLowerCase().includes('carnets de suivi'), 'titre maternelle');
  await page.getByTestId('livrets-generate').click(); await page.waitForTimeout(200); await page.getByTestId('gen-go').click(); await page.waitForTimeout(300);
  const txt = await page.evaluate(() => window.__p || '');
  assert(txt.includes('Carnet de suivi des apprentissages') && txt.includes('Écrit son prénom seul'), 'réussites dans le carnet');
  await S(`const cls = store.all('class').find(c => c.name === 'CE2 (démo)'); await store.setSettings({ currentYearId: cls.yearId, currentClassId: cls.id });`);
});

await test('Répartition chez les collègues : équitable, places limitées, absent, impression', async () => {
  await go('#/repartition');
  await page.getByTestId('rep-new').click(); await page.waitForTimeout(200);
  const names = page.getByTestId('rep-colleague-name');
  await names.nth(0).fill('Mme A (exemple)'); await names.nth(1).fill('M. B (exemple)');
  await page.getByTestId('rep-add-colleague').click(); await page.getByTestId('rep-colleague-name').nth(2).fill('Mme C (exemple)');
  await page.locator('.modal input[aria-label$="absent"]').first().check(); await page.waitForTimeout(100);
  await page.getByTestId('rep-auto').click(); await page.waitForTimeout(150);
  await page.getByTestId('rep-work').fill('Fichier de calcul p. 12');
  await page.getByTestId('rep-save').click(); await page.waitForTimeout(400);
  const r = await S(`return store.all('repartition')[0];`);
  const counts = Object.values(r.assign).reduce((m, c) => (m[c] = (m[c] || 0) + 1, m), {});
  eq(Object.keys(r.assign).length, N - 1, 'tous sauf l’absent');
  assert(Math.max(...Object.values(counts)) - Math.min(...Object.values(counts)) <= 1, 'équitable');
  eq(await page.getByTestId('rep-col').count(), 3, '3 classes d’accueil');
  await page.getByTestId('rep-print').click(); await page.waitForTimeout(200);
  assert((await page.evaluate(() => window.__p || '')).includes('Fichier de calcul p. 12'), 'travail sur la fiche');
  const D = await page.evaluate(async () => (await import('./js/pages/repartition.js')).distribute(['a', 'b', 'c', 'd', 'e'], [{ id: 'x', max: 1 }, { id: 'y' }]));
  eq(Object.values(D).filter(v => v === 'x').length, 1, 'places limitées respectées');
});

await test('Décloisonnement : activable, créneau du vendredi sur Aujourd’hui, case du cahier journal masquée si désactivé', async () => {
  await go('#/repartition'); await page.getByTestId('rep-tab-declo').click(); await page.waitForTimeout(200);
  await page.getByTestId('declo-enabled').check(); await page.waitForTimeout(300);
  await page.getByTestId('declo-new').click(); await page.waitForTimeout(150);
  const wd = await S(`return model.weekday(model.todayIso());`);
  if (wd <= 5) await page.getByTestId('declo-day').selectOption(String(wd));
  await page.getByTestId('declo-other').fill('CE2 A'); await page.getByTestId('declo-save').click(); await page.waitForTimeout(300);
  eq(await page.getByTestId('declo-card').count(), 1, 'créneau créé');
  if (wd <= 5) { await go('#/aujourdhui'); assert(await page.getByTestId('today-declo').count(), 'affiché sur Aujourd’hui'); }
  await go('#/repartition'); await page.getByTestId('declo-enabled').uncheck(); await page.waitForTimeout(300);
  eq(await S(`return store.all('declo').length;`), 1, 'créneau gardé');
  if (wd <= 5) { await go('#/aujourdhui'); eq(await page.getByTestId('today-declo').count(), 0, 'plus affiché'); }
});


await test('Fiches imprimées : phases, institutionnalisation, problématique, séance « si nécessaire », transmission seulement avec une binôme', async () => {
  const ids = await S(`const s = store.all('session').find(x => (x.phases || []).length && !x.deletedAt);
    await store.update(s.id, { problematique: 'PB-TEST', trace: 'TRACE-TEST', prolongement: 'PROLONG-TEST' });
    const P = await import('./js/pedago.js'); const last = P.sessionsOfSequence(s.sequenceId).at(-1); await store.update(last.id, { optional: true });
    return { s: s.id, q: s.sequenceId, cls: s.classId };`);
  await go(`#/seance/${ids.s}`); await page.getByTestId('print-session').click(); await page.getByTestId('print-session-go').click(); await page.waitForTimeout(200);
  let t = await page.evaluate(() => window.__p || '');
  for (const x of ['Fiche de préparation', 'Déroulement de la séance', 'Rôle de l’enseignante', 'Institutionnalisation, correction et évaluation', 'PB-TEST', 'TRACE-TEST', 'PROLONG-TEST', 'Bilan après la séance']) assert(t.includes(x), `séance : ${x}`);
  await S(`await store.update(a, { binome: { name: 'Binôme-test', active: true } });`, ids.cls);
  await go(`#/sequence/${ids.q}`); await page.getByTestId('print-sequence').click(); await page.waitForTimeout(200);
  t = await page.evaluate(() => window.__p || '');
  for (const x of ['Fiche de séquence', 'Institutionnalisation, évaluation et prolongement', 'si nécessaire', 'Transmission à Binôme-test']) assert(t.includes(x), `séquence : ${x}`);
  await S(`const c = store.get(a); await store.update(a, { binome: { ...c.binome, active: false } });`, ids.cls);
  await go(`#/sequence/${ids.q}`); await page.getByTestId('print-sequence').click(); await page.waitForTimeout(200);
  assert(!(await page.evaluate(() => window.__p || '')).includes('Transmission'), 'pas de transmission sans binôme');
});

await test('Coopérative : modifier le montant d’un mouvement puis le supprimer', async () => {
  const mv = await S(`const FI = await import('./js/finance.js'); const y = model.currentYear(); let acc = FI.accounts(y.id)[0];
    if (!acc) acc = await FI.createAccount({ name: 'Coop test', yearId: y.id });
    const r = await FI.addMovement({ kind: 'recette', abs: 1000, date: model.todayIso(), accountId: acc.id, mode: 'espèces', label: 'Vente test' }); return r.id;`);
  await go('#/argent?t=journal');
  const row = page.getByTestId('journal-row').filter({ hasText: 'Vente test' });
  await row.getByTestId('mv-edit').click(); await page.waitForTimeout(150);
  await page.getByTestId('mv-amount').fill('12,50'); await page.getByTestId('mv-save').click(); await page.waitForTimeout(300);
  eq(await S(`return store.get(a).amount;`, mv), 1250, 'montant modifié');
  await page.getByTestId('journal-row').filter({ hasText: 'Vente test' }).getByTestId('mv-delete').click(); await page.waitForTimeout(150);
  await page.getByTestId('mv-delete-confirm').click(); await page.waitForTimeout(300);
  eq(await S(`return !!store.get(a)?.deletedAt;`, mv), true, 'mouvement à la corbeille');
});

await test('Collègues : saisis une fois dans Contacts, choisis dans la surveillance, la répartition et le décloisonnement', async () => {
  await go('#/contacts');
  for (const [n, c] of [['Mme Alpha (exemple)', 'CM1'], ['M. Beta (exemple)', 'CE2 A']]) {
    await page.getByTestId('new-colleague').click(); await page.waitForTimeout(150);
    await page.locator('.modal input[name=name]').fill(n); await page.getByTestId('contact-classe').fill(c);
    await page.locator('.modal').getByRole('button', { name: 'Enregistrer' }).click(); await page.waitForTimeout(250);
  }
  await go('#/recreation');
  await page.getByTestId('recre-pick').click(); await page.waitForTimeout(150);
  for (const cb of await page.locator('.modal .pick-item input').all()) await cb.check();
  await page.locator('.modal').getByRole('button', { name: 'Valider' }).click(); await page.waitForTimeout(300);
  const t = await page.getByTestId('recre-people').innerText();
  assert(t.includes('Mme Alpha (exemple) (CM1)') && t.includes('M. Beta (exemple) (CE2 A)'), 'collègues ajoutés à la surveillance');
  await go('#/repartition'); await page.getByTestId('rep-tab-repartition').click(); await page.getByTestId('rep-new').click(); await page.waitForTimeout(150);
  await page.getByTestId('rep-pick-colleagues').click(); await page.waitForTimeout(150);
  for (const cb of await page.locator('.modal .pick-item input').all()) await cb.check();
  await page.locator('.modal').last().getByRole('button', { name: 'Valider' }).click(); await page.waitForTimeout(200);
  const names = await page.getByTestId('rep-colleague-name').evaluateAll(els => els.map(e => e.value));
  assert(names.includes('Mme Alpha (exemple)') && names.includes('M. Beta (exemple)'), `collègues dans la répartition : ${names}`);
  await page.getByTestId('rep-auto').click(); await page.getByTestId('rep-save').click(); await page.waitForTimeout(300);
  const r = await S(`return store.all('repartition').sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''))[0];`);
  assert(r.colleagues.some(c => c.room === 'CM1'), 'classe reprise du contact');
  await page.getByTestId('rep-tab-declo').click(); await page.waitForTimeout(150);
  if (!(await page.getByTestId('declo-enabled').isChecked())) { await page.getByTestId('declo-enabled').check(); await page.waitForTimeout(250); }
  await page.getByTestId('declo-new').click(); await page.waitForTimeout(150);
  const opt = await page.getByTestId('declo-colleague').locator('option', { hasText: 'Beta' }).getAttribute('value');
  await page.getByTestId('declo-colleague').selectOption(opt);
  eq(await page.getByTestId('declo-other').inputValue(), 'CE2 A', 'classe remplie depuis le contact');
  await page.locator('.modal').getByRole('button', { name: 'Annuler' }).click();
});

await test('Diaporamas : ajouter un lien Canva relié à une séance, puis un diaporama libre', async () => {
  const sid = await S(`return store.all('session').find(x => !x.deletedAt && x.classId === store.getSettings().currentClassId)?.id;`);
  await go('#/diaporamas');
  await page.getByTestId('diapo-add-link').click(); await page.waitForTimeout(150);
  await page.getByTestId('diapo-new-url').fill('https://www.canva.com/design/EXEMPLE/view');
  await page.getByTestId('diapo-new-title').fill('Canva test');
  await page.getByTestId('assoc-kind').selectOption('seance');
  if (sid) await page.getByTestId('assoc-session').selectOption(sid);
  await page.getByTestId('diapo-new-save').click(); await page.waitForTimeout(400);
  const ss = await S(`return store.all('slideshow').find(x => x.slides.some(s => s.url === 'https://www.canva.com/design/EXEMPLE/view'));`);
  assert(ss, 'diaporama avec le lien'); if (sid) eq(ss.sessionId, sid, 'relié à la séance');
  assert(page.url().includes(`#/diaporamas/${ss.id}`), 'éditeur ouvert');
  await go('#/diaporamas'); await page.getByTestId('diapo-new').click(); await page.waitForTimeout(150);
  await page.getByTestId('diapo-new-title').fill('Rituels test'); await page.getByTestId('diapo-new-save').click(); await page.waitForTimeout(300);
  const rit = await S(`return store.all('slideshow').find(x => x.title === 'Rituels test');`);
  assert(rit && rit.range && rit.range.kind === 'semaine', 'diaporama rattaché à la semaine par défaut');
  await go('#/diaporamas'); await page.getByTestId('diapo-tab-semaine').click(); await page.waitForTimeout(200);
  // Semaine affichée = semaine actuelle ; le diaporama de la semaine apparaît en tête des jours concernés.
  if (await S(`return model.mondayOf(model.todayIso()) === a;`, rit.range.from)) assert(await page.getByTestId('diapo-range').count() >= 1, 'affiché sur les jours de la semaine');
  // Mois et séquence entière
  await page.getByTestId('diapo-add-link').click(); await page.getByTestId('diapo-new-url').fill('https://docs.google.com/presentation/d/EXEMPLE/edit');
  await page.getByTestId('diapo-new-title').fill('Mois test'); await page.getByTestId('assoc-kind').selectOption('mois'); await page.getByTestId('assoc-month').fill('2026-12');
  await page.getByTestId('diapo-new-save').click(); await page.waitForTimeout(300);
  const mo = await S(`return store.all('slideshow').find(x => x.title === 'Mois test')?.range;`);
  eq(`${mo.from} ${mo.to}`, '2026-12-01 2026-12-31', 'mois entier');
  const qid = await S(`return store.all('sequence').find(q => !q.deletedAt && q.classId === store.getSettings().currentClassId)?.id;`);
  if (qid) {
    await go('#/diaporamas'); await page.getByTestId('diapo-add-link').click(); await page.getByTestId('diapo-new-url').fill('https://www.canva.com/design/SEQ/view');
    await page.getByTestId('diapo-new-title').fill('Séquence test'); await page.getByTestId('assoc-kind').selectOption('sequence'); await page.getByTestId('assoc-sequence').selectOption(qid);
    await page.getByTestId('diapo-new-save').click(); await page.waitForTimeout(300);
    eq(await S(`return store.all('slideshow').find(x => x.title === 'Séquence test')?.sequenceId;`), qid, 'rattaché à la séquence');
    await go('#/diaporamas'); await page.getByTestId('diapo-tab-tous').click(); await page.waitForTimeout(200);
    assert((await page.getByTestId('diapo-all').innerText()).includes('Séquence :'), 'rattachement lisible dans « Tous »');
  }
  await go('#/diaporamas'); await page.getByTestId('diapo-add-link').click(); await page.getByTestId('diapo-new-url').fill('pas une adresse');
  await page.getByTestId('diapo-new-save').click(); await page.waitForTimeout(150);
  assert((await page.locator('.modal .form-errors').innerText()).includes('Adresse invalide'), 'adresse refusée');
  await page.locator('.modal').getByRole('button', { name: 'Annuler' }).click();
});

await test('Cahier journal : dupliquer une activité à côté pour les CE2 A, sans conflit, et masquer les CE2 A à l’impression', async () => {
  const d = await S(`const cls = store.get(store.getSettings().currentClassId); const PL = await import('./js/planning.js');
    for (let k = 0; k < 30; k++) { const x = model.addDays('2026-11-02', k); const p = PL.dayPlan(cls, x); if (p.school.ok && p.entries.some(e => e.kind !== 'event')) return x; } return null;`);
  await go(`#/cahier?d=${d}`);
  const n0 = await page.getByTestId('entry').count();
  await page.getByTestId('entry-more').first().click(); await page.getByTestId('duplicate-activity').first().click(); await page.waitForTimeout(150);
  await page.getByTestId('dup-group').fill('CE2 A'); await page.getByTestId('dup-save').click(); await page.waitForTimeout(400);
  eq(await page.getByTestId('entry').count(), n0 + 1, 'copie ajoutée');
  assert(await page.getByTestId('side-row').count() >= 1, 'affichées côte à côte');
  eq(await page.getByTestId('conflicts').count(), 0, 'pas de conflit entre deux groupes');
  const title = await S(`return store.all('occurrence').find(o => o.group === 'CE2 A')?.title ?? '';`);
  await page.getByTestId('print-day').click(); await page.waitForTimeout(150);
  await page.getByTestId('print-hide-group').check(); await page.getByTestId('print-day-go').click(); await page.waitForTimeout(200);
  let t = await page.evaluate(() => window.__p || '');
  assert(!t.includes('CE2 A'), 'CE2 A masqués');
  await page.getByTestId('print-day').click(); await page.waitForTimeout(150); await page.getByTestId('print-day-go').click(); await page.waitForTimeout(200);
  t = await page.evaluate(() => window.__p || '');
  assert(t.includes('CE2 A'), 'CE2 A affichés si non masqués');
  // Dupliquer à une autre date
  await page.getByTestId('entry-more').first().click(); await page.getByTestId('duplicate-activity').first().click(); await page.waitForTimeout(150);
  const other = await S(`return model.addDays(a, 7);`, d);
  await page.getByTestId('dup-date').fill(other); await page.getByTestId('dup-save').click(); await page.waitForTimeout(300);
  assert(await S(`return store.all('occurrence').some(o => o.date === a && !o.group && !o.slotId);`, other), 'copie à une autre date');
  void title;
});

await test('Cahier journal en deux panneaux : la journée à gauche, le détail à droite, ♡ pour cocher, progression', async () => {
  const d = await S(`const cls = store.get(store.getSettings().currentClassId); const PL = await import('./js/planning.js');
    for (let k = 0; k < 30; k++) { const x = model.addDays('2026-11-09', k); const p = PL.dayPlan(cls, x); if (p.school.ok && p.entries.filter(e => e.kind !== 'event' && e.status === 'prévue').length >= 2) return x; } return null;`);
  assert(d, 'jour avec au moins deux activités');
  await go(`#/cahier?d=${d}`);
  await page.getByTestId('layout-panneaux').click(); await page.waitForTimeout(250);
  assert(await page.getByTestId('day-split').count() === 1, 'deux panneaux');
  const n = await page.getByTestId('tl-card').count();
  assert(n >= 2, 'cartes de la journée');
  eq(await page.getByTestId('entry').count(), 1, 'une seule activité détaillée à droite');
  const second = page.getByTestId('tl-card').nth(1);
  const title2 = (await second.locator('.cj-title').innerText()).trim();
  await second.locator('.cj-pick').click(); await page.waitForTimeout(200);
  assert((await page.getByTestId('entry').innerText()).includes(title2), 'le détail suit la sélection');
  const before = await page.getByTestId('day-progress').innerText();
  await page.getByTestId('tl-card').nth(1).getByTestId('tl-check').click(); await page.waitForTimeout(400);
  const after = await page.getByTestId('day-progress').innerText();
  assert(before !== after && /^\d+ faites? sur \d+/.test(after), `progression mise à jour (${before} → ${after})`);
  assert((await page.getByTestId('entry').innerText()).includes(title2), 'la sélection reste après avoir coché');
  eq(await page.getByTestId('tl-card').nth(1).getByTestId('tl-check').getAttribute('aria-pressed'), 'true', 'cochée');
  await page.getByTestId('journal-more').click();
  assert(await page.getByTestId('export-journal').isVisible(), 'Exporter dans « Plus »');
  await page.keyboard.press('Escape');
  await page.getByTestId('layout-liste').click(); await page.waitForTimeout(250);
  eq(await page.getByTestId('day-split').count(), 0, 'retour à la liste complète');
});

await test('Fiche de séance par étapes : sommaire avec état, barre des durées, prête pour une visite', async () => {
  const id = await S(`return store.all('session').find(s => !s.deletedAt && (s.phases || []).some(p => Number(p.duration) > 0))?.id;`);
  await go(`#/seance/${id}`);
  assert(await page.getByTestId('session-steps').isVisible(), 'sommaire des étapes');
  assert(await page.getByTestId('phase-bar').isVisible(), 'barre des durées');
  assert(/0\/10/.test(await page.getByTestId('visit-ready').innerText()), 'checklist de visite à 0/10');
  await page.getByTestId('step-phases').click(); await page.waitForTimeout(500);
  assert(await page.locator('#etape-phases').isVisible(), 'aller au déroulement');
  await page.getByTestId('visit-open').click(); await page.waitForTimeout(400);
  eq(await S(`return store.get(a).mode;`, id), 'visite', 'mode Visite ouvert');
  await page.locator('#etape-visite input[type=checkbox]').first().check(); await page.waitForTimeout(600);
  await go('#/'); await go(`#/seance/${id}`);
  assert(/1\/10/.test(await page.getByTestId('visit-ready').innerText()), 'compte mis à jour');
  await page.getByTestId('mode-quotidien').click(); await page.waitForTimeout(300);
});

await test('Cantine et services : « tous » coche la ligne de l’élève, la colonne du jour et toute la classe, et redevient « aucun »', async () => {
  await go('#/services?t=semaine'); await page.waitForTimeout(200);
  const card = page.locator('section.card').filter({ has: page.getByTestId('svc-all-class') }).first();
  const boxes = card.getByTestId('svc-check');
  const nDays = await card.getByTestId('svc-all-day').count();
  if ((await card.getByTestId('svc-all-student').first().innerText()).trim() === 'aucun') { await card.getByTestId('svc-all-student').first().click(); await page.waitForTimeout(400); }
  eq((await card.getByTestId('svc-all-student').first().innerText()).trim(), 'tous', 'bouton « tous »');
  await card.getByTestId('svc-all-student').first().click(); await page.waitForTimeout(400);
  for (let i = 0; i < nDays; i++) assert(await boxes.nth(i).isChecked(), `élève coché jour ${i + 1}`);
  eq((await card.getByTestId('svc-all-student').first().innerText()).trim(), 'aucun', 'devient « aucun »');
  await card.getByTestId('svc-all-student').first().click(); await page.waitForTimeout(400);
  assert(!(await boxes.first().isChecked()), 'ligne décochée');
  if ((await card.getByTestId('svc-all-day').first().innerText()).trim() === 'aucun') { await card.getByTestId('svc-all-day').first().click(); await page.waitForTimeout(400); }
  await card.getByTestId('svc-all-day').first().click(); await page.waitForTimeout(400);
  const n = await boxes.count();
  for (let i = 0; i < n; i += nDays) assert(await boxes.nth(i).isChecked(), 'colonne du premier jour cochée');
  if ((await card.getByTestId('svc-all-class').innerText()).includes('décocher')) { await card.getByTestId('svc-all-class').click(); await page.waitForTimeout(400); }
  await card.getByTestId('svc-all-class').click(); await page.waitForTimeout(400);
  for (let i = 0; i < n; i++) assert(await boxes.nth(i).isChecked(), 'toute la classe cochée');
  await card.getByTestId('svc-all-class').click(); await page.waitForTimeout(400);
  for (let i = 0; i < n; i++) assert(!(await boxes.nth(i).isChecked()), 'tout décoché');
  const before = await page.getByTestId('svc-all-class').count();
  await page.getByTestId('svc-edit-list').click();
  const ta = page.getByTestId('svc-list'); await ta.fill((await ta.inputValue()) + '\nAtelier du soir (test)');
  await page.getByTestId('svc-list-save').click(); await page.waitForTimeout(400);
  eq(await page.getByTestId('svc-all-class').count(), before + 1, 'service ajouté depuis la page');
  assert(await page.getByRole('heading', { name: 'Atelier du soir (test)' }).isVisible(), 'nouveau service affiché');
});

await test('Dates tapées au clavier : l’année se tape en entier (pas de saut après 2 chiffres)', async () => {
  await go('#/cahier?d=2026-11-05');
  const inp = page.getByTestId('day-date');
  await inp.focus(); await page.keyboard.press('Control+a').catch(() => {});
  for (const k of '10112026') { await page.keyboard.press(k); await page.waitForTimeout(60); }
  const typed = await inp.inputValue();
  assert(/^2026-(10-11|11-10)$/.test(typed), `année tapée en entier sans perdre le champ (${typed})`);
  await inp.press('Enter'); await page.waitForTimeout(400);
  const hash = await page.evaluate(() => location.hash);
  assert(hash.includes(`d=${typed}`), `jour atteint en tapant la date complète (${hash})`);
  assert(!/d=0/.test(hash), 'jamais d’année partielle');
});

await test('Menu regroupé : Préparer en 4 groupes (menu, onglets, « Plus »), toutes les pages toujours accessibles', async () => {
  await go('#/sequences');
  assert(await page.getByTestId('subtabs-groups').isVisible(), 'onglets de couleur : les pages de la rubrique s’affichent en haut de la page');
  eq(await page.locator('#sidebar .nav-tab.active').getAttribute('data-rub'), 'preparer', 'onglet Préparer actif');
  await S(`await store.setSettings({ navStyle: 'classique' });`); await page.waitForTimeout(200);
  assert(!(await page.getByTestId('subtabs-groups').isVisible()), 'menu classique, grand écran : pas d’onglets en double avec le menu');
  await page.setViewportSize({ width: 800, height: 900 }); await page.waitForTimeout(200);
  const groups = page.getByTestId('subtabs-groups').locator('a');
  eq(JSON.stringify(await groups.allInnerTexts()), JSON.stringify(['Mon année', 'Séquences et séances', 'Mes ressources', 'Créer']), 'groupes de Préparer');
  const pages = await page.locator('.subtabs-wrap > nav.subtabs:not(.subtabs-groups) a').allInnerTexts();
  eq(JSON.stringify(pages), JSON.stringify(['Séquences', 'Fiches de séance', 'Leçons', 'Plans de travail']), 'pages du groupe affiché');
  await groups.filter({ hasText: 'Créer' }).click(); await page.waitForTimeout(300);
  assert((await page.evaluate(() => location.hash)).startsWith('#/atelier'), 'le groupe ouvre sa première page');
  await page.setViewportSize({ width: 1280, height: 900 }); await page.waitForTimeout(200);
  const side = page.locator('#sidebar');
  assert(await side.getByRole('link', { name: 'Générateur EPS' }).isVisible(), 'groupe courant ouvert dans le menu');
  assert(!(await side.getByRole('link', { name: 'Manuels' }).count()), 'les autres groupes sont repliés');
  await side.getByRole('button', { name: /Mes ressources/ }).click(); await page.waitForTimeout(200);
  await side.getByRole('link', { name: 'Manuels' }).click(); await page.waitForTimeout(300);
  assert((await page.evaluate(() => location.hash)).startsWith('#/manuels'), 'page atteinte depuis un groupe déplié');
  await S(`await store.setSettings({ navStyle: 'onglets' });`); await page.waitForTimeout(200);
  await go('#/plus');
  assert((await page.locator('.more-grp').allInnerTexts()).map(x => x.toLowerCase()).includes('mon année'), 'groupes dans « Plus »');
  const n = await S(`const R = await import('./js/router.js'); return R.visibleRubriques().flatMap(r => r.sous).length;`);
  eq(await page.locator('[data-testid=more-sections] .more-list a').count(), n, 'aucune page perdue');
});

await test('Tableaux sur téléphone : une carte par ligne avec le nom des colonnes (élèves, cantine), cases toujours cliquables', async () => {
  const m = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'fr-FR' });
  const p2 = await m.newPage();
  await p2.goto(BASE); await p2.waitForTimeout(600);
  await p2.evaluate(async () => (await import('./js/demo.js')).loadDemo()); await p2.waitForTimeout(600);
  await p2.evaluate(() => { location.hash = '#/eleves'; }); await p2.waitForTimeout(800);
  const t = p2.locator('#main table.table').first();
  eq(await t.getAttribute('data-cards'), '1', 'tableau des élèves en cartes');
  assert((await t.locator('td[data-label="Prénom"]').count()) > 0, 'étiquette de colonne');
  eq(await p2.evaluate(() => document.documentElement.scrollWidth), 390, 'pas de défilement horizontal');
  await p2.evaluate(() => { location.hash = '#/services?t=semaine'; }); await p2.waitForTimeout(800);
  const box = p2.getByTestId('svc-check').first(); const was = await box.isChecked();
  await box.click(); await p2.waitForTimeout(300);
  eq(await box.isChecked(), !was, 'case cochée sur téléphone');
  await box.click(); await p2.waitForTimeout(300);
  assert(await p2.getByTestId('svc-all-day').first().isVisible(), '« tous » par jour visible sur téléphone');
  await m.close();
});

await test('Cahier journal : glisser une activité (échanger, déplacer sur une heure) et masquer / revoir les annulées et reportées', async () => {
  const d = await S(`const cls = store.get(store.getSettings().currentClassId); const PL = await import('./js/planning.js');
    for (let k = 0; k < 40; k++) { const x = model.addDays('2026-11-16', k); const p = PL.dayPlan(cls, x); if (p.school.ok && p.entries.filter(e => e.kind !== 'event' && !e.allDay && e.status === 'prévue').length >= 3) return x; } return null;`);
  assert(d, 'jour avec 3 activités');
  await go(`#/cahier?d=${d}`);
  await page.getByTestId('layout-panneaux').click(); await page.waitForTimeout(300);
  await page.getByTestId('tl-card').nth(0).evaluate(el => el.scrollIntoView({ block: 'start' })); await page.waitForTimeout(150);
  const info = async () => page.evaluate(() => [...document.querySelectorAll('[data-testid=tl-card]')].map(c => ({ t: c.querySelector('.cj-title').textContent, time: c.closest('.cj-row').dataset.start })));
  const before = await info();
  const drag = async (from, to) => {
    const a = await from.boundingBox(), b = await to.boundingBox();
    await page.mouse.move(a.x + 20, a.y + a.height / 2); await page.mouse.down();
    await page.mouse.move(a.x + 40, a.y + a.height / 2 + 10, { steps: 4 });
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 10 });
    await page.mouse.up(); await page.waitForTimeout(600);
  };
  // échanger la 1re et la 3e
  await drag(page.getByTestId('tl-card').nth(0), page.getByTestId('tl-card').nth(2));
  const after = await info();
  const t0 = after.find(x => x.t === before[0].t), t2 = after.find(x => x.t === before[2].t);
  eq(t0.time, before[2].time, 'la 1re a pris l’horaire de la 3e');
  eq(t2.time, before[0].time, 'la 3e a pris l’horaire de la 1re');
  // déplacer la 2e sur l'heure de la (nouvelle) première ligne : côte à côte
  const second = page.getByTestId('tl-card').filter({ hasText: before[1].t }).first();
  const firstTime = page.locator('.cj-row .cj-time').first();
  const target = await firstTime.innerText();
  await drag(second, firstTime);
  const moved = (await info()).find(x => x.t === before[1].t);
  eq(moved.time, target, 'déplacée à l’heure choisie');
  // un clic simple sélectionne toujours
  await page.getByTestId('tl-card').nth(1).locator('.cj-pick').click(); await page.waitForTimeout(200);
  assert(await page.getByTestId('entry').count() === 1, 'détail toujours affiché');
  // annuler une activité puis la masquer / revoir
  await page.getByTestId('entry').getByTestId('entry-more').click().catch(() => {});
  await S(`const cls = store.get(store.getSettings().currentClassId); const PL = await import('./js/planning.js'); const e = PL.dayPlan(cls, a).entries.find(x => x.kind !== 'event' && x.status === 'prévue'); await PL.setStatus(e, cls, 'annulée'); return true;`, d);
  await go('#/'); await go(`#/cahier?d=${d}`);
  const n1 = await page.getByTestId('tl-card').count();
  const btn = page.getByTestId('toggle-off');
  assert((await btn.innerText()).includes('Voir'), 'masquées par défaut');
  await btn.click(); await page.waitForTimeout(300);
  eq(await page.getByTestId('tl-card').count(), n1 + 1, 'annulée réaffichée');
  await page.getByTestId('toggle-off').click(); await page.waitForTimeout(300);
  eq(await page.getByTestId('tl-card').count(), n1, 'annulée de nouveau masquée');
  await page.getByTestId('view-semaine').click(); await page.waitForTimeout(400);
  assert(await page.getByTestId('subject-legend').isVisible(), 'légende des matières en vue semaine');
  const colors = await page.$$eval('[data-testid=week-entry]', els => [...new Set(els.map(e => e.style.getPropertyValue('--c')))]);
  assert(colors.length >= 2, `couleurs par matière en vue semaine (${colors.join(', ')})`);
  await page.getByTestId('view-jour').click(); await page.waitForTimeout(300);
  await page.getByTestId('layout-liste').click();
});

await test('Séance pas cochée : proposition « Décaler la séquence » (S1 prend la place de S2, S2 celle de S3, S3 au prochain créneau libre)', async () => {
  const r = await S(`const cls = store.get(store.getSettings().currentClassId); const PL = await import('./js/planning.js');
    const today = model.todayIso(); const school = (from, dir) => { let d = from; for (let k = 0; k < 30; k++) { d = model.addDays(d, dir); if (PL.isSchoolDay(cls, d).ok) return d; } };
    const d0 = school(today, -1), d1 = school(today, 1), d2 = school(d1, 1);
    const seq = await store.create('sequence', { classId: cls.id, title: 'Séquence décalage (test)', subject: 'Mathématiques', levels: cls.levels });
    const ss = []; for (let i = 1; i <= 3; i++) ss.push(await store.create('session', { classId: cls.id, sequenceId: seq.id, order: i, title: 'Décalage S' + i, subject: 'Mathématiques', levels: cls.levels, phases: [] }));
    const mk = (d, s, st) => store.create('occurrence', { classId: cls.id, date: d, start: '15:00', end: '15:45', subject: 'Mathématiques', levels: cls.levels, mode: 'dirigé', status: 'prévue', sessionId: s.id });
    const o0 = await mk(d0, ss[0]), o1 = await mk(d1, ss[1]), o2 = await mk(d2, ss[2]);
    return { d0, d1, d2, s: ss.map(x => x.id), o: [o0.id, o1.id, o2.id] };`);
  await go(`#/cahier?d=${r.d0}`);
  const row = page.getByTestId('unchecked-row').filter({ hasText: 'Décalage S1' });
  assert(await row.isVisible(), 'séance passée non cochée proposée');
  await row.getByTestId('unchecked-shift').click(); await page.waitForTimeout(300);
  const pv = await page.getByTestId('shift-preview').innerText();
  assert(pv.includes('Décalage S1') && pv.includes('Décalage S2') && pv.includes('Décalage S3'), 'aperçu des 3 séances');
  await page.getByTestId('shift-go').click(); await page.waitForTimeout(500);
  const after = await S(`return a.o.map(id => { const o = store.get(id); return [o.status, o.sessionId]; });`, r);
  eq(after[0][0], 'reportée', 'S1 d’origine marquée reportée');
  eq(after[1][1], r.s[0], 'S1 prend la place de S2');
  eq(after[2][1], r.s[1], 'S2 prend la place de S3');
  const s3 = await S(`return store.all('occurrence').filter(o => !o.deletedAt && o.sessionId === a.s[2] && o.status === 'prévue').map(o => o.date);`, r);
  assert(s3.length === 1 && s3[0] > r.d2, `S3 au prochain créneau libre (${s3.join(', ')})`);
  assert(!(await page.getByTestId('unchecked-row').filter({ hasText: 'Décalage S1' }).count()), 'plus proposée une fois décalée');
  // Annuler défait tout d'un coup
  await S(`await store.undo(); return true;`); await page.waitForTimeout(300);
  const back = await S(`return a.o.map(id => { const o = store.get(id); return [o.status, o.sessionId]; });`, r);
  eq(JSON.stringify(back), JSON.stringify([['prévue', r.s[0]], ['prévue', r.s[1]], ['prévue', r.s[2]]]), 'Annuler défait tout le décalage d’un coup');
});

await test('Livret v2 : dates libres, une ligne par compétence avec ses résultats datés, niveau retenu modifiable, positionnement imprimé', async () => {
  const r = await S(`const cls = store.get(store.getSettings().currentClassId); const st = model.studentsOfClass(cls.id)[0].student;
    const mk = (title, date, lv) => store.create('evaluation', { classId: cls.id, title, subject: 'Sciences', date, mode: 'maîtrise', items: [{ id: 'z', label: 'Décrire le vivant (test v2)' }], results: { [st.id]: { items: { z: { level: lv } } } } });
    await mk('Vivant 1', '2026-09-10', 'NA'); await mk('Vivant 2', '2026-10-01', 'ECA'); await mk('Vivant 3', '2026-12-01', 'A');
    return { sid: st.id, name: st.firstName };`);
  await go('#/livrets');
  await page.getByTestId('livret-range').click(); await page.waitForTimeout(200);
  await page.getByTestId('range-from').fill('2026-09-01'); await page.getByTestId('range-to').fill('2026-10-31');
  await page.getByTestId('range-go').click(); await page.waitForTimeout(400);
  const card = page.getByTestId('report-card').filter({ hasText: r.name }).first();
  await card.getByTestId('comp-panel').locator('summary').click(); await page.waitForTimeout(150);
  const row = card.getByTestId('comp-row').filter({ hasText: 'Décrire le vivant (test v2)' });
  eq(await row.count(), 1, 'une seule ligne pour la compétence évaluée deux fois');
  eq(await row.locator('.chip').count(), 2, 'les deux résultats datés de la plage (pas celui de décembre)');
  assert((await row.getByTestId('comp-level').inputValue()) === '', 'niveau proposé par défaut');
  await row.getByTestId('comp-level').selectOption('A'); await page.waitForTimeout(400);
  await page.getByTestId('report-card').filter({ hasText: r.name }).first().getByRole('button', { name: /Imprimer le bilan/ }).click(); await page.waitForTimeout(150);
  await page.getByTestId('gen-go').click(); await page.waitForTimeout(300);
  const html = await page.evaluate(() => document.getElementById('print-root').innerHTML);
  assert(html.includes('Décrire le vivant (test v2)') && /livret-pos on lv-A/.test(html), 'niveau retenu coché dans la bonne colonne');
  assert(html.includes('livret-profile') && html.includes('Maîtrise par discipline'), 'profil et jauges de maîtrise imprimés');
  assert(await page.getByTestId('class-stats').count() === 1, 'statistiques de la classe');
  await page.getByTestId('class-stats').locator('summary').click();
  assert((await page.getByTestId('class-stats').textContent()).includes('Maîtrise par élève'), 'maîtrise par élève');
  assert(html.includes('Du 01/09/2026 au 31/10/2026') || html.includes('Périodes'), 'dates du livret imprimées');
  await page.getByTestId('livret-range').click(); await page.getByTestId('range-quick').last().click(); await page.waitForTimeout(300);
  assert((await page.getByTestId('livret-annual').getAttribute('class')).includes('on'), 'raccourci « Toute l’année » = bilan annuel');
  await page.reload(); await page.waitForTimeout(900); await page.evaluate(() => { window.print = () => { window.__p = document.getElementById('print-root').textContent; window.__n = document.querySelectorAll('#print-root .livret-page').length; }; }); // retour à la période en cours
});

await test('Évaluations : saisie rapide (un clic, clavier 1-4 puis élève suivant, « Vides → A », élève par élève), séquence reprise', async () => {
  const id = await S(`const cls = store.get(store.getSettings().currentClassId);
    const ev = await store.create('evaluation', { classId: cls.id, title: 'Saisie rapide (test)', subject: 'Mathématiques', date: model.todayIso(), mode: 'maîtrise', items: [{ id: 'x', label: 'Item X' }, { id: 'y', label: 'Item Y' }], results: {} });
    return ev.id;`);
  await go(`#/evaluations/${id}`);
  const seg0 = page.getByTestId('eval-seg').nth(0);
  eq((await seg0.locator('button').allTextContents()).join(' '), 'D A ECA NA NE Abs', 'ordre : du plus haut au plus bas, puis NE et Abs');
  await seg0.locator('button', { hasText: 'ECA' }).click(); await page.waitForTimeout(200);
  await seg0.locator('button.on').focus();
  await page.keyboard.press('2'); await page.waitForTimeout(150); // ligne 1 -> A (2e bouton : D, A, ECA, NA), puis ligne 2
  await page.keyboard.press('4'); await page.waitForTimeout(150); // ligne 2 -> NA (4e bouton)
  const lv = await S(`const ev = store.get(a); return Object.values(ev.results).map(r => r.items?.x?.level).filter(Boolean);`, id);
  eq(JSON.stringify(lv.sort()), JSON.stringify(['A', 'NA']), 'clic puis clavier : la 1re case modifiée, la 2e remplie');
  await page.getByTestId('fill-col').nth(1).click(); await page.waitForTimeout(400);
  const n = await S(`const ev = store.get(a); return Object.values(ev.results).filter(r => r.items?.y?.level === 'A').length;`, id);
  const nStudents = await page.getByTestId('eval-seg').count() / 2;
  eq(n, nStudents, '« Vides → A » remplit la colonne');
  assert((await page.getByTestId('eval-grid').locator('tfoot').innerText()).includes('A '), 'répartition mise à jour');
  await page.getByTestId('eval-by-student').click(); await page.waitForTimeout(200);
  await page.getByTestId('bs-level').filter({ hasText: 'D' }).first().click();
  await page.getByTestId('bs-next').click(); await page.waitForTimeout(400);
  const d = await S(`const ev = store.get(a); return Object.values(ev.results).filter(r => r.items?.x?.level === 'D').length;`, id);
  eq(d, 1, 'élève par élève enregistré');
  await page.keyboard.press('Escape');
  // nouvelle évaluation reprenant les compétences de la séquence
  const seq = await S(`const cls = store.get(store.getSettings().currentClassId); const ref = store.all('referential').find(r => (r.items || []).length >= 2);
    if (!ref) return null; const s = await store.create('sequence', { classId: cls.id, title: 'Séquence compétences (test)', subject: 'Mathématiques', competencyIds: ref.items.slice(0, 2).map(i => i.id) }); return s.id;`);
  if (seq) {
    await go('#/evaluations'); await page.getByTestId('new-eval').click();
    await page.locator('.modal [name=title]').fill('Depuis la séquence (test)');
    await page.locator('.modal [name=sequenceId]').selectOption(seq);
    await page.locator('.modal').getByRole('button', { name: 'Créer' }).click(); await page.waitForTimeout(500);
    eq(await page.getByTestId('fill-col').count(), 2, 'items repris des compétences de la séquence');
  }
});

await test('Bilans guidés : bilan de la semaine (faites, pas cochées, semaine suivante) et fin de période (points à régler, liens)', async () => {
  await go('#/bilan-semaine');
  assert(await page.getByTestId('bl-week-stats').isVisible(), 'ce qui a été fait');
  assert(await page.getByTestId('bl-week-pace').isVisible(), 'rythme par matière');
  const href = await page.getByTestId('bl-prepare').getAttribute('href');
  assert(/#\/cahier\?d=\d{4}-\d{2}-\d{2}&v=semaine/.test(href), `préparer la semaine suivante (${href})`);
  await go('#/fin-periode');
  const n = await page.getByTestId('bl-step').count();
  assert(n >= 6, `étapes de fin de période (${n})`);
  assert(await page.locator('[data-testid=bl-step][data-state=todo], [data-testid=bl-step][data-state=ok]').count() === n, 'chaque étape a un état');
  await page.getByTestId('bl-livrets').click(); await page.waitForTimeout(300);
  assert((await page.evaluate(() => location.hash)).startsWith('#/livrets'), 'lien vers les livrets');
});

await test('Dossiers : remplaçant (textes gardés, jours choisis, confidentiel seulement si coché) et visite (fiche, séquence, cahier du jour)', async () => {
  await go('#/dossiers');
  const ta = page.getByTestId('sub-routines'); await ta.fill('Accueil en musique, date, météo (test)'); await ta.blur(); await page.waitForTimeout(300);
  const d = await S(`const cls = store.get(store.getSettings().currentClassId); const PL = await import('./js/planning.js'); for (let k = 0; k < 30; k++) { const x = model.addDays(model.todayIso(), k); if (PL.isSchoolDay(cls, x).ok) return x; } return null;`);
  await page.getByTestId('sub-from').fill(d); await page.getByTestId('sub-to').fill(d);
  await page.getByTestId('print-remplacant').click(); await page.waitForTimeout(400);
  const t = await page.evaluate(() => window.__p || '');
  assert(t.includes('Dossier pour la personne qui me remplace') && t.includes('Accueil en musique, date, météo (test)'), 'fiche d’accueil avec les textes');
  assert(t.includes('Liste de la classe') && t.includes('Cahier-journal'), 'liste et cahier du jour');
  assert(!t.includes('besoins particuliers (confidentiel)'), 'rien de confidentiel sans le cocher');
  await go('#/'); await go('#/dossiers');
  eq(await page.getByTestId('sub-routines').inputValue(), 'Accueil en musique, date, météo (test)', 'texte gardé pour la prochaine fois');
  const v = await S(`const cls = store.get(store.getSettings().currentClassId); const PL = await import('./js/planning.js');
    for (let k = -30; k < 60; k++) { const x = model.addDays(model.todayIso(), k); const e = PL.dayPlan(cls, x).entries.find(e => e.sessionId && store.get(e.sessionId)?.sequenceId); if (e) return { d: x, s: e.sessionId }; } return null;`);
  if (v) {
    await go(`#/dossiers?d=${v.d}&s=${v.s}`);
    await page.getByTestId('print-visite').click(); await page.waitForTimeout(400);
    const t2 = await page.evaluate(() => window.__p || '');
    assert(t2.includes('Cahier-journal') && /séquence/i.test(t2), 'dossier de visite : fiche, séquence et cahier du jour');
  }
});

await test('Sécurité : exercice incendie noté (registre), PPMS prévu dans l’agenda, nombres attendus modifiables, fin de période', async () => {
  await go('#/securite');
  const fire = page.locator('[data-testid=drill-card][data-kind=incendie]');
  await fire.getByTestId('drill-done').click();
  await page.getByTestId('drill-date').fill('2026-09-15'); await page.getByTestId('drill-duration').fill('2 min 40');
  await page.getByTestId('drill-save').click(); await page.waitForTimeout(400);
  assert((await fire.innerText()).includes('2 min 40'), 'exercice noté');
  const ai = page.locator('[data-testid=drill-card][data-kind=ppms-ai]');
  await ai.getByTestId('drill-plan').click(); await page.getByTestId('drill-date').fill('2027-01-12'); await page.getByTestId('drill-save').click(); await page.waitForTimeout(400);
  eq(await S(`return store.all('event').filter(e => !e.deletedAt && e.title === 'Exercice PPMS « attentat-intrusion »' && e.date === '2027-01-12').length;`), 1, 'ajouté à l’agenda');
  await ai.getByTestId('drill-mark-done').click(); await page.getByTestId('drill-save').click(); await page.waitForTimeout(400);
  assert((await ai.innerText()).includes('1/1'), 'PPMS noté comme fait');
  await fire.locator('input[type=number]').fill('3'); await fire.locator('input[type=number]').dispatchEvent('change'); await page.waitForTimeout(400);
  assert((await page.locator('[data-testid=drill-card][data-kind=incendie]').innerText()).includes('1/3'), 'nombre attendu modifiable');
  await go('#/fin-periode');
  assert((await page.getByTestId('bl-period').innerText()).includes('Sécurité'), 'rappel en fin de période');
});

await test('Observation éclair (compétence → niveau → élève, vers l’évaluation du jour et le suivi), anniversaires sur l’accueil, mode léger', async () => {
  const r = await S(`const cls = store.get(store.getSettings().currentClassId); const ref = store.all('referential').find(x => (x.items || []).length);
    const st = model.studentsOfClass(cls.id)[0].student;
    await store.update(st.id, { birthDate: '2018-' + model.addDays(model.todayIso(), 2).slice(5) });
    const O = await import('./js/pages/observer.js');
    if (ref) await O.recordLevel(cls, model.todayIso(), { compId: ref.items[0].id, subject: 'Mathématiques', level: 'ECA', student: st, note: 'test éclair' });
    return { name: st.firstName, sid: st.id, ok: !!ref };`);
  if (r.ok) {
    const ev = await S(`return store.all('evaluation').find(e => e.source === 'observation' && e.date === model.todayIso());`);
    assert(ev && Object.values(ev.results[r.sid].items)[0].level === 'ECA', 'niveau rangé dans l’évaluation du jour');
    eq(await S(`return store.all('observation').filter(o => o.studentId === a && o.text.includes('test éclair')).length;`, r.sid), 1, 'observation ajoutée au suivi');
  }
  await go('#/observer');
  await page.getByTestId('obs-student').first().click(); await page.waitForTimeout(300);
  assert(await S(`return store.all('observation').filter(o => o.date === model.todayIso()).length;`) >= 1, 'un geste = une observation');
  await go('#/');
  assert((await page.getByTestId('birthdays').innerText()).includes(r.name), 'anniversaire annoncé sur l’accueil');
  await go('#/reglages/modules');
  const lm = page.getByTestId('light-mode');
  if (await lm.getByTestId('light-apply').count()) {
    const before = await page.locator('#sidebar a.nav-sub, #sidebar .nav-item').count();
    await lm.getByTestId('light-apply').click(); await page.waitForTimeout(400);
    assert((await S(`return (store.getSettings().hiddenModules || []).length;`)) > 0, 'pages jamais ouvertes masquées');
    await page.getByTestId('light-reset').click(); await page.waitForTimeout(300);
    eq(await S(`return (store.getSettings().hiddenModules || []).length;`), 0, 'tout réaffiché');
    void before;
  }
});

await test('Restaurer une sauvegarde : bouton « Remplacer et restaurer » lisible (thème Lavande, clair et sombre), restauration vérifiée', async () => {
  const json = await S(`return JSON.stringify(await (await import('./js/backup.js')).buildBackup());`);
  const fs = await import('node:fs'); const path = await import('node:path'); const os = await import('node:os');
  const f = path.join(os.tmpdir(), `classeur-test-${Date.now()}.json`); fs.writeFileSync(f, json);
  for (const mode of ['clair', 'sombre']) {
    await go('#/reglages/sauvegarde');
    await page.evaluate((m) => { document.documentElement.dataset.mode = m; }, mode);
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByTestId('restore-backup').click()]);
    await chooser.setFiles(f); await page.waitForTimeout(500);
    const [bg, fg] = await page.getByTestId('restore-go').evaluate(e => { const c = getComputedStyle(e); return [c.backgroundColor, c.color]; });
    assert(bg !== fg && bg !== 'rgb(255, 255, 255)', `bouton lisible en mode ${mode} (${bg} / ${fg})`);
    if (mode === 'clair') { await page.keyboard.press('Escape'); continue; }
    await page.getByTestId('restore-go').click();
    await page.waitForFunction(() => /Restauration vérifiée/.test(document.querySelector('.toasts')?.textContent || ''), null, { timeout: 30000 });
  }
  await page.evaluate(() => { document.documentElement.dataset.mode = 'clair'; });
  fs.unlinkSync(f);
});

await test('Étiquettes : les noms longs et les écritures attachées (grandes boucles) restent dans leur cadre', async () => {
  await S(`const cls = store.get(store.getSettings().currentClassId); const st = model.studentsOfClass(cls.id)[0].student; await store.update(st.id, { firstName: 'Marie-Antoinette', lastName: 'DE LA ROCHEFOUCAULD' }); return true;`);
  await go('#/etiquettes'); await page.waitForTimeout(1200);
  const bad = await page.evaluate(async () => {
    const L = await import('./js/labels.js'); await document.fonts.ready; await new Promise(r => setTimeout(r, 300));
    const out = [];
    for (const t of document.querySelectorAll('[data-testid=labels-preview] text[data-band]')) {
      const [top, lh] = t.getAttribute('data-band').split(' ').map(Number); const fs = Number(t.getAttribute('font-size')); const y = Number(t.getAttribute('y'));
      const m = L.measure(t.textContent, t.getAttribute('font-family'));
      if (y - m.asc * fs < top - 0.3 || y + m.desc * fs > top + lh + 0.3 || t.getComputedTextLength() > Number(t.getAttribute('data-maxw')) + 0.3) out.push(t.textContent);
    }
    return out;
  });
  eq(JSON.stringify(bad), '[]', 'aucun texte ne sort de sa bande ni du cadre');
});

await test('Évaluations : type (formative hors livret par défaut), interrupteur « Dans le livret », NE et Abs par case (ne comptent pas comme non acquis)', async () => {
  await go('#/evaluations'); await page.getByTestId('new-eval').click();
  await page.locator('.modal [name=title]').fill('Formative (test type)');
  await page.locator('.modal [name=items]').fill('Item formatif');
  await page.getByTestId('eval-kind').selectOption('formative');
  assert(!(await page.getByTestId('eval-inlivret').isChecked()), 'formative : hors livret par défaut');
  await page.locator('.modal').getByRole('button', { name: 'Créer' }).click(); await page.waitForTimeout(500);
  const id = await page.evaluate(() => location.hash.split('/').pop());
  const seg = page.getByTestId('eval-seg').first();
  await seg.locator('[data-k=NE]').click(); await page.waitForTimeout(200);
  await page.getByTestId('eval-seg').nth(1).locator('[data-k=ABS]').click(); await page.waitForTimeout(200);
  const r = await S(`const ev = store.get(a); return Object.values(ev.results).map(x => Object.values(x.items || {})[0]).map(x => x.status + ':' + (x.level || ''));`, id);
  assert(r.includes('ne:') && r.includes('abs:'), `NE et Abs enregistrés (${r.join(', ')})`);
  assert((await page.getByTestId('eval-grid').locator('tfoot').innerText()).includes('NE 1'), 'NE compté à part');
  const inL = await S(`const L = await import('./js/pages/livrets.js'); const cls = store.get(store.getSettings().currentClassId); return L.livretEvals(cls, { id: 'x', start: '2000-01-01', end: '2100-01-01' }).some(e => e.id === a);`, id);
  eq(inL, false, 'formative absente du livret');
  await page.getByTestId('eval-inlivret-toggle').check(); await page.waitForTimeout(300);
  const inL2 = await S(`const L = await import('./js/pages/livrets.js'); const cls = store.get(store.getSettings().currentClassId); return L.livretEvals(cls, { id: 'x', start: '2000-01-01', end: '2100-01-01' }).some(e => e.id === a);`, id);
  eq(inL2, true, 'mise dans le livret');
  await go('#/evaluations');
  assert(await page.getByTestId('eval-group').count() >= 1, 'évaluations regroupées par discipline');
});

await test('108 h : anciens réglages gardés, profils PES / titulaire, compteur équipe fusionné, annulé non compté, durée réelle, doublon et projection', async () => {
  const r = await S(`const O = await import('./js/orga.js');
    const y = await store.create('year', { label: '2024-2025 (test 108)', start: '2024-09-01', end: '2025-07-04', periods: [{ id: 'p1', start: '2024-09-01', end: '2025-07-04' }] });
    // anciens réglages : quotité 50 %, objectifs par catégorie
    await store.update(y.id, { h108: { quotite: 50, targets: { apc: 18, besoins: 12, animations: 9, conseils: 12, conseil_ecole: 3 } } });
    const legacy = O.h108GroupTargets(store.get(y.id));
    await store.create('hours', { yearId: y.id, title: 'Projet d’école', date: '2024-10-02', cat: 'besoins', planned: 60, done: true });
    await store.create('hours', { yearId: y.id, title: 'Conseil de cycle', date: '2024-10-03', cat: 'conseils', planned: 90, done: true });
    await store.create('hours', { yearId: y.id, title: 'Conseil de cycle', date: '2024-10-03', cat: 'conseils', planned: 90, done: true });
    await store.create('hours', { yearId: y.id, title: 'Animation annulée', date: '2024-11-05', cat: 'animations', planned: 180, done: true, cancelled: true });
    await store.create('hours', { yearId: y.id, title: 'Animation à venir', date: '2025-03-05', cat: 'animations', planned: 180, done: false });
    await store.create('meeting', { title: 'Conseil d’école', kind: 'conseil d’école', date: '2024-11-10', count108: true, cat108: 'conseil_ecole', duration: 120, realMinutes: 150 });
    return { id: y.id, legacy };`);
  eq(JSON.stringify(r.legacy), JSON.stringify({ equipe: 24, animations: 9, conseil_ecole: 3, apc: 18 }), 'anciens objectifs repris tels quels (12 + 12 = 24)');
  const t = await S(`const O = await import('./js/orga.js'); const y = store.get(a); const L = O.h108Lines(a); const g = O.h108GroupTotals(L, O.h108GroupTargets(y)); return { equipe: g.equipe.done, sub: g.equipe.byCat, anim: g.animations.done, prog: g.animations.programmed, ce: g.conseil_ecole.done, dups: O.h108Duplicates(L).size, proj: g.animations.projection };`, r.id);
  eq(t.equipe, 240, 'compteur équipe = besoins + conseils (60 + 90 + 90)');
  eq(t.sub.besoins, 60, 'sous-catégorie gardée');
  eq(t.anim, 0, 'activité annulée non comptée'); eq(t.prog, 180, 'programmé'); eq(t.proj, 180, 'projection');
  eq(t.ce, 150, 'durée réelle de la réunion');
  eq(t.dups, 2, 'doublon signalé (deux « Conseil de cycle » le même jour)');
  const prev = await S(`const s = store.getSettings(); const p = { y: s.currentYearId, c: s.currentClassId }; await store.setSettings({ currentYearId: a }); return p;`, r.id);
  await go('#/heures');
  assert(await page.getByTestId('h108-alerts').isVisible(), 'alertes doublon / dépassement');
  await page.getByTestId('h108-settings').click();
  await page.getByTestId('h108-profile').selectOption('pes50');
  eq(await page.getByTestId('target-apc').inputValue(), '0', 'PES : APC 0'); eq(await page.getByTestId('target-equipe').inputValue(), '24', 'PES : équipe 24');
  await page.getByTestId('h108-save').click(); await page.waitForTimeout(300);
  assert((await page.getByTestId('h108-cat-apc').innerText()).includes('Dispense'), 'dispense d’APC affichée');
  const y2 = await S(`return store.get(a).h108;`, r.id);
  eq(y2.targets.besoins, 12, 'anciens réglages conservés dans l’année'); eq(y2.profile, 'pes50', 'profil enregistré pour cette année');
  await go('#/heures?t=apc'); assert(await page.getByTestId('apc-dispense').isVisible(), 'APC : dispense');
  await S(`await store.setSettings({ currentYearId: a.y, currentClassId: a.c }); return true;`, prev); await go('#/');
});

await test('Livret : noms et accords sur les documents, signatures en option', async () => {
  await go('#/livrets');
  await page.getByTestId('livrets-generate').click();
  await page.getByTestId('gen-names').fill('Julia T. et Elena E.'); await page.getByTestId('gen-accord').selectOption('fn');
  await page.getByTestId('gen-signatures').uncheck();
  await page.getByTestId('gen-go').click(); await page.waitForTimeout(400);
  const t = await page.evaluate(() => window.__p || '');
  assert(t.includes('Enseignantes : Julia T. et Elena E.'), 'noms et accord');
  assert(!t.includes('Les responsables légaux'), 'sans signatures');
  await page.getByTestId('livrets-generate').click(); await page.getByTestId('gen-signatures').check(); await page.getByTestId('gen-go').click(); await page.waitForTimeout(300);
  assert((await page.evaluate(() => window.__p || '')).includes('Les enseignantes'), 'cadre de signature accordé');
});

await test('Attestations : savoir rouler à vélo, cases à faire → en cours → acquis, obtenue, attestation individuelle et livret', async () => {
  await go('#/attestations');
  await page.getByTestId('att-add').click();
  await page.getByTestId('att-template').selectOption('srav');
  await page.getByTestId('att-add-go').click(); await page.waitForTimeout(400);
  const card = page.getByTestId('att-card').first();
  const cells = card.getByTestId('att-cell');
  for (let i = 0; i < 3; i++) { await cells.nth(i).click(); await page.waitForTimeout(150); await cells.nth(i).click(); await page.waitForTimeout(150); }
  assert((await card.innerText()).includes('1/'), 'une attestation obtenue');
  await card.getByTestId('att-certs').click(); await page.waitForTimeout(300);
  assert((await page.evaluate(() => window.__p || '')).includes('est délivrée à'), 'attestation individuelle imprimée');
  await go('#/livrets');
  // Bilan annuel : l'attestation obtenue aujourd'hui y figure quelle que soit la date (même pendant les vacances, hors période).
  await page.getByTestId('livret-annual').click(); await page.waitForTimeout(300);
  await page.getByTestId('report-card').first().getByRole('button', { name: /Imprimer le bilan/ }).click(); await page.waitForTimeout(150);
  await page.getByTestId('gen-go').click(); await page.waitForTimeout(300);
  assert((await page.evaluate(() => window.__p || '')).includes('Attestations obtenues'), 'dans le livret');
});

await test('Bilan annuel et bilan de fin de cycle (8 composantes, degré proposé d’après l’année, modifiable, imprimé)', async () => {
  await go('#/livrets');
  await page.getByTestId('livret-annual').click(); await page.waitForTimeout(300);
  await page.getByTestId('report-card').first().getByRole('button', { name: /Imprimer le bilan/ }).click(); await page.waitForTimeout(150);
  await page.getByTestId('gen-go').click(); await page.waitForTimeout(300);
  assert((await page.evaluate(() => window.__p || '')).includes('Bilan annuel'), 'bilan annuel imprimé');
  await page.getByTestId('livret-cycle').click(); await page.waitForTimeout(400);
  const card = page.getByTestId('cycle-card').first();
  eq(await card.getByTestId('cycle-level').count(), 8, 'les 8 composantes du socle');
  await card.getByTestId('cycle-level').nth(4).selectOption('3'); await page.waitForTimeout(400);
  await page.getByTestId('cycle-print').click(); await page.waitForTimeout(300);
  const t = await page.evaluate(() => window.__p || '');
  assert(t.includes('Bilan de fin de cycle') && t.includes('Les méthodes et outils pour apprendre') && t.includes('Maîtrise satisfaisante'), 'bilan de fin de cycle imprimé');
  await page.reload(); await page.waitForTimeout(900); await page.evaluate(() => { window.print = () => { window.__p = document.getElementById('print-root').textContent; window.__n = document.querySelectorAll('#print-root .livret-page').length; }; });
});

await test('Assistant de rentrée, transmissions de fin d’année, rappel de synchronisation et de sauvegarde', async () => {
  await go('#/rentree');
  const n = await page.getByTestId('rentree-step').count();
  assert(n >= 10, `étapes de rentrée (${n})`);
  const before = await page.locator('[data-testid=rentree-step][data-state=ok]').count();
  await page.getByTestId('rentree-manual-etiquettes').check(); await page.waitForTimeout(300);
  eq(await page.locator('[data-testid=rentree-step][data-state=ok]').count(), before + 1, 'étape cochée à la main');
  await go('#/passation');
  await page.getByTestId('pass-to').fill('Mme Exemple, CM1'); await page.getByTestId('pass-to').blur();
  const card = page.getByTestId('pass-card').first(); await card.locator('summary').click();
  await card.getByTestId('pass-conseils').fill('Le placer près du tableau (test)'); await card.getByTestId('pass-conseils').blur(); await page.waitForTimeout(300);
  await page.getByTestId('pass-print').click(); await page.waitForTimeout(300);
  const t = await page.evaluate(() => window.__p || '');
  assert(t.includes('Transmission de fin d’année') && t.includes('Pour : Mme Exemple, CM1') && t.includes('Le placer près du tableau (test)'), 'dossier imprimé avec destinataire et conseils');
  assert(!t.includes('Dispositifs et aménagements'), 'aucun dispositif sans le cocher');
  await S(`const D = await import('./js/device.js'); await D.set('lastSync', new Date(Date.now() - 5 * 86400000).toISOString()); await store.setSettings({ lastBackupAt: new Date(Date.now() - 9 * 86400000).toISOString() }); return true;`);
  await go('#/'); await page.waitForTimeout(400);
  assert(await page.getByTestId('sync-reminder').isVisible(), 'rappel de synchronisation');
  assert((await page.getByTestId('backup-reminder').innerText()).includes('9 jours'), 'rappel de sauvegarde');
  await S(`await store.setSettings({ lastBackupAt: new Date().toISOString() }); return true;`);
});

await test('Programmes : tout importer pour la classe, relier les compétences aux séquences, compétences et phases dans le cahier journal imprimé', async () => {
  await go('#/referentiels');
  await page.getByTestId('import-all').click(); await page.waitForTimeout(150);
  await page.getByTestId('import-all-go').click(); await page.waitForTimeout(2500);
  const nref = await S(`return store.all('referential').filter(r => r.status === 'validé').length;`);
  assert(nref >= 5, `référentiels validés : ${nref}`);
  await page.getByTestId('go-link').click(); await page.waitForTimeout(600);
  await page.evaluate(() => document.querySelectorAll('.link-comps details').forEach(d => { d.open = true; }));
  assert(await page.getByTestId('link-comp').count() > 0, 'compétences suggérées');
  await page.getByTestId('link-comp').first().check(); await page.getByTestId('link-save').click(); await page.waitForTimeout(400);
  const seq = await S(`return store.all('sequence').find(s => (s.competencyIds || []).length);`);
  assert(seq, 'séquence reliée');
  const d = await S(`const P = await import('./js/pedago.js'); const ses = P.sessionsOfSequence(a); for (const x of ses) { const o = P.occurrencesOfSession(x.id)[0]; if (o) return o.date; } return null;`, seq.id);
  if (!d) return;
  await go(`#/cahier?d=${d}`); await page.getByTestId('print-day').click(); await page.waitForTimeout(200);
  if (await page.getByTestId('print-day-go').count()) { await page.getByTestId('print-day-go').click(); await page.waitForTimeout(200); }
  const t = await page.evaluate(() => window.__p || '');
  assert(/Compétences/i.test(t) && /MA\.CE2|FR\.CE2|CE2\./.test(t), 'compétences imprimées');
  assert(/Déroulement/i.test(t), 'déroulement imprimé');
});

await test('Atelier : dévoiler la fiche pas à pas (boutons et flèches du clavier)', async () => {
  await go('#/atelier');
  await page.getByRole('button', { name: 'Figures (mesurer, tracer)' }).first().click(); await page.waitForTimeout(300);
  await page.getByRole('button', { name: 'Afficher en grand' }).click(); await page.waitForTimeout(300);
  try {
  const vis = () => page.evaluate(() => [...document.querySelector('.animate-board svg').children].filter(e => e.style.visibility !== 'hidden').length);
  const all = await vis();
  await page.getByTestId('reveal-start').click(); await page.waitForTimeout(100);
  const lab = await page.getByTestId('reveal-label').innerText(); const n = Number(lab.split('/')[1]);
  assert(lab.startsWith('0/') && n >= 2, 'étapes : ' + lab);
  const hidden0 = await vis(); assert(hidden0 < all, 'fiche cachée au départ');
  await page.getByTestId('reveal-next').click(); const v1 = await vis(); assert(v1 > hidden0, 'un élément dévoilé');
  await page.keyboard.press('ArrowRight'); eq(await page.getByTestId('reveal-label').innerText(), `2/${n}`, 'flèche droite');
  await page.keyboard.press('ArrowLeft'); eq(await page.getByTestId('reveal-label').innerText(), `1/${n}`, 'flèche gauche');
  await page.getByTestId('reveal-all').click(); eq(await vis(), all, 'tout affiché');
  await page.getByTestId('reveal-start').click(); eq(await vis(), all, 'arrêt : tout visible');
  } finally { await page.locator('.animate-bar').getByRole('button', { name: 'Fermer' }).click(); }
  await page.getByRole('button', { name: 'Tableau d’écriture (Seyès)' }).first().click();
});

await test('Atelier : agrandir l’affichage au tableau, et plusieurs supports pour une même séance', async () => {
  await go('#/atelier');
  await page.getByRole('button', { name: 'Afficher en grand' }).click(); await page.waitForTimeout(300);
  await page.getByTestId('zoom-in').click(); await page.getByTestId('zoom-in').click(); await page.waitForTimeout(100);
  eq(await page.getByTestId('zoom-label').innerText(), '200 %', 'zoom 200 %');
  const w = await page.evaluate(() => document.querySelector('.animate-board svg').getBoundingClientRect().width);
  assert(w > 1280, `page agrandie (${w}px)`);
  await page.getByTestId('zoom-out').click(); await page.getByTestId('zoom-out').click(); await page.waitForTimeout(100);
  eq(await page.getByTestId('zoom-label').innerText(), 'Page entière', 'retour page entière');
  await page.locator('.animate-bar').getByRole('button', { name: 'Fermer' }).click();
  const sid = await S(`return store.all('session').find(x => !x.deletedAt && x.classId === store.getSettings().currentClassId)?.id;`);
  if (!sid) return;
  const n0 = await S(`return (store.get(a).fileIds || []).length;`, sid);
  for (const nm of ['Support A', 'Support B']) {
    await page.getByTestId('atelier-save').click(); await page.waitForTimeout(150);
    await page.getByTestId('support-name').fill(nm); await page.getByTestId('support-name-ok').click(); await page.waitForTimeout(200);
    await page.locator('.modal').last().locator('.pick-item', { has: page.locator(`input`) }).filter({ hasText: await S(`const P = await import('./js/pedago.js'); return P.sessionTitle(store.get(a));`, sid) }).first().locator('input').check();
    await page.locator('.modal').last().getByRole('button', { name: 'Valider' }).click(); await page.waitForTimeout(300);
  }
  const names = await S(`return (store.get(a).fileIds || []).map(id => store.get(id)?.name);`, sid);
  assert(names.length >= n0 + 2 && names.some(x => x.startsWith('Support A')) && names.some(x => x.startsWith('Support B')), `deux supports liés : ${names}`);
});

await test('Bibliothèque de compétences : import d’un fichier Excel (niveau de la classe), réimport sans doublon, proposée dans le choix des compétences', async () => {
  await go('#/referentiels');
  const file = new URL('./fixtures/competences-exemple.xlsx', import.meta.url).pathname;
  for (let k = 0; k < 2; k++) {
    const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.getByTestId('import-library').click()]);
    await fc.setFiles(file); await page.waitForTimeout(600);
    assert((await page.locator('.modal').innerText()).includes('5 compétence(s)'), 'fichier lu');
    await page.getByTestId('lib-go').click(); await page.waitForTimeout(400);
  }
  const refs = await S(`return store.all('referential').filter(r => r.libraryKey).map(r => ({ name: r.name, n: r.items.length, status: r.status, nature: r.nature }));`);
  eq(refs.length, 3, `3 disciplines CE2, sans doublon (${refs.map(r => r.name)})`);
  assert(refs.every(r => r.status === 'validé' && /Reformulations/.test(r.nature)), 'validées et marquées reformulations');
  eq(refs.find(r => r.name.startsWith('Mathématiques')).n, 2, '2 compétences de maths CE2');
  assert(!(await S(`return JSON.stringify(store.all('referential'));`)).includes('Lire un texte long'), 'CM1 non importé');
});

await test('Livret : notes et niveaux repris des évaluations, modifiables, livret prêt pour les parents', async () => {
  await S(`const cls = store.get(store.getSettings().currentClassId); const year = store.get(cls.yearId); const per = model.periodOfDate(year, model.todayIso()) || [...model.periodsOf(year)].reverse().find(p => p.start <= model.todayIso()) || model.periodsOf(year)[0];
    const st = model.studentsOfClass(cls.id)[0].student;
    await store.create('evaluation', { classId: cls.id, title: 'Éval notée test', subject: 'Français', date: per.start, items: [{ id: 'q1', label: 'Dictée notée', maxPoints: '10' }], results: { [st.id]: { items: { q1: { level: 'A', points: 8 } } } } });`);
  await go('#/livrets');
  await page.getByTestId('livrets-fill-marks').click(); await page.waitForTimeout(500);
  const m = await S(`const cls = store.get(store.getSettings().currentClassId); const st = model.studentsOfClass(cls.id)[0].student; return store.all('report').find(r => r.studentId === st.id && r.marks?.['Français'])?.marks['Français'];`);
  eq(m?.note, '16', 'note sur 20 calculée (8/10)');
  eq(m?.level, 'A', 'niveau proposé');
  const first = page.getByTestId('report-card').first();
  const note = first.getByTestId('mark-note').first(); await note.fill('15,5'); await note.dispatchEvent('change'); await page.waitForTimeout(300);
  await first.getByRole('button', { name: /Imprimer le bilan/ }).click(); await page.waitForTimeout(150);
  await page.getByTestId('gen-go').click(); await page.waitForTimeout(300);
  const t = await page.evaluate(() => window.__p || '');
  for (const x of ['Livret scolaire', '/ 20', 'Dictée notée', 'Les responsables légaux', 'Positionnement :']) assert(t.includes(x), `livret : ${x}`);
  await page.getByTestId('livrets-generate').click(); await page.waitForTimeout(150);
  await page.getByTestId('gen-notes').uncheck(); await page.getByTestId('gen-go').click(); await page.waitForTimeout(300);
  assert(!(await page.evaluate(() => window.__p || '')).includes('/ 20'), 'notes masquées sur demande');
  await S(`const c = store.get(store.getSettings().currentClassId); await store.update(c.id, { livretOptions: { ...(c.livretOptions || {}), notes: true } });`);
});

await test('Générateur EPS : proposition selon matériel et espace, modifiable, brouillon conservé, enregistrement (séquence, fiches, schémas, progression)', async () => {
  await go('#/eps-generateur');
  await page.getByTestId('gen-fam').selectOption('collectifs'); await page.getByTestId('gen-sub').selectOption('traditionnels');
  await page.getByTestId('gen-sessions').fill('3'); await page.getByTestId('gen-sessions').dispatchEvent('input');
  await page.getByTestId('gen-propose').click(); await page.waitForTimeout(400);
  eq(await page.getByTestId('gen-session').count(), 3, '3 séances proposées');
  const t = page.getByTestId('gen-title').first(); await t.fill('Séance modifiée (test)'); await page.waitForTimeout(400);
  await page.reload(); await page.waitForFunction(() => window.__classeurReady === true); await page.waitForTimeout(400);
  await page.evaluate(() => { window.print = () => { window.__p = document.getElementById('print-root').textContent; }; });
  eq(await page.getByTestId('gen-title').first().inputValue(), 'Séance modifiée (test)', 'brouillon retrouvé après rechargement');
  await page.getByTestId('gen-swap').first().selectOption({ index: 1 }); await page.waitForTimeout(200);
  // Sans plots ni chasubles en salle : le béret et la balle au capitaine ne sont plus proposés
  const pid = await S(`const c = store.get(store.getSettings().currentClassId); return model.periodsOf(store.get(c.yearId))[1]?.id || model.periodsOf(store.get(c.yearId))[0].id;`);
  await page.getByTestId('gen-period').selectOption(pid);
  await page.getByTestId('gen-save').click(); await page.waitForTimeout(1200);
  const r = await S(`const seq = store.all('sequence').find(s => s.generatedBy === 'eps-gen'); const P = await import('./js/pedago.js'); const ses = P.sessionsOfSequence(seq.id);
    return { title: ses[0].title, n: ses.length, phases: ses[0].phases.length, diag: store.all('epsdiagram').filter(d => ses.some(x => x.id === d.sessionId)).length,
      prog: store.all('progression').find(p => p.subject === 'EPS' && p.periodId === a)?.rows.filter(rw => rw.sequenceId === seq.id).length };`, pid);
  eq(r.title, 'Séance modifiée (test)', 'modification enregistrée'); eq(r.n, 3, '3 fiches'); assert(r.phases >= 3, 'phases détaillées'); eq(r.diag, 3, 'un schéma par séance'); eq(r.prog, 3, '3 semaines de progression');
  assert(page.url().includes('#/sequence/'), 'séquence ouverte');
  const none = await page.evaluate(async () => { const G = await import('./js/eps-gen.js'); return G.generate({ fam: 'collectifs', sub: 'traditionnels', cycle: 2, space: 'cour', have: {}, effectif: 24, sessions: 2 }).error || ''; });
  assert(none.includes('Aucune situation'), 'sans matériel : message clair');
});

await test('Texte à compléter en conjugaison : infinitif à côté du trou, correction conjuguée d’après le pronom', async () => {
  const c = await page.evaluate(async () => { const C = await import('./js/conjugaison.js'); return [C.conjugate('grincer', 'présent', 3), C.conjugate('pénétrer', 'présent', 2), C.conjugate('appeler', 'futur', 0), C.conjugate('aller', 'passé composé', 5, { fem: true }), C.conjugate('nettoyer', 'présent', 5), C.conjugate('manger', 'imparfait', 0)].join(','); });
  eq(c, 'grinçons,pénètre,appellerai,sont allées,nettoient,mangeais', 'formes conjuguées');
  await page.goto(`${BASE}/#/atelier`); await page.waitForTimeout(400);
  await page.getByTestId('tool-texte').click(); await page.waitForTimeout(200);
  await page.getByTestId('p-mode').selectOption('conjugaison'); await page.waitForTimeout(200);
  await page.getByTestId('p-source').fill("Tu grinces des dents. Nous [grincer] des dents.\nJ' [étonner] tout le monde. Ils [aller:futur] au parc. Le chat [dormir=dort].\nLa fille [bavarder].");
  await page.getByTestId('correction').check(); await page.waitForTimeout(200);
  const txt = await page.getByTestId('atelier-preview').textContent();
  for (const x of ['Conjugue les verbes au présent.', 'grinçons', '(grincer)', 'étonne', 'iront', '(aller, futur)', 'dort', 'bavarde']) assert(txt.includes(x), `aperçu : ${x}`);
  assert((await page.getByTestId('conj-doubt').textContent()).includes('bavarder'), 'sujet deviné signalé');
  await page.getByTestId('correction').uncheck(); await page.getByTestId('p-banque').uncheck(); await page.waitForTimeout(200);
  assert(!(await page.getByTestId('atelier-preview').textContent()).includes('grinçons'), 'fiche élève sans la réponse');
});

await test('Fichiers reliés avec un rôle : depuis Fichiers (fiche ou moment) et depuis le cahier journal', async () => {
  const info = await S(`const PL = await import('./js/planning.js'); const cls = model.currentClass();
    const f1 = await store.create('file', { kind: 'link', name: 'Diaporama test rôle', url: 'https://example.org/d', folderId: null, tags: [], subject: '', level: '', favorite: false, studentIds: [] });
    const f2 = await store.create('file', { kind: 'link', name: 'Fiche test à imprimer', url: 'https://example.org/f', folderId: null, tags: [], subject: '', level: '', favorite: false, studentIds: [] });
    let date = null, key = null;
    for (let k = 0; k < 40 && !date; k++) { const d = model.addDays('2026-11-02', k); const e = PL.dayPlan(cls, d).entries.find(x => x.session && x.kind !== 'event'); if (e) { date = d; key = e.key; } }
    return { f1: f1.id, f2: f2.id, date, key };`);
  assert(info.date, 'un jour avec une séance');
  // 1. Depuis Fichiers, vers une fiche de séance, « à projeter »
  await go('#/fichiers'); await page.waitForTimeout(300);
  await page.locator('.file-item', { hasText: 'Diaporama test rôle' }).getByTestId('file-link-to').click(); await page.waitForTimeout(200);
  await page.getByTestId('role-projeter').click(); await page.getByTestId('link-target-seance').click(); await page.waitForTimeout(150);
  assert(await page.getByTestId('link-pick').count() > 0, 'la liste des fiches s’affiche dès le choix « une fiche de séance »');
  await page.getByTestId('link-search').fill('zzzz-introuvable'); eq(await page.getByTestId('link-pick').count(), 0, 'recherche');
  await page.getByTestId('link-search').fill(''); await page.getByTestId('link-pick').first().check(); await page.getByTestId('link-go').click(); await page.waitForTimeout(500);
  const r1 = await S(`const s = store.all('session').find(x => (x.fileIds || []).includes(a)); return s ? s.fileRoles?.[a] : null;`, info.f1);
  eq(r1, 'projeter', 'relié à la fiche, à projeter');
  await page.evaluate(() => document.getElementById('toasts')?.replaceChildren());
  await page.locator('.file-item', { hasText: 'Diaporama test rôle' }).getByTestId('file-link-to').click(); await page.waitForTimeout(200);
  await page.getByTestId('link-target-sequence').click(); await page.waitForTimeout(150);
  await page.getByTestId('link-pick').first().check(); await page.getByTestId('link-go').click(); await page.waitForTimeout(500);
  assert(await S(`return store.all('sequence').some(x => (x.fileIds || []).includes(a));`, info.f1), 'relié à une séquence');
  const clearToasts = () => page.evaluate(() => document.getElementById('toasts')?.replaceChildren());
  await clearToasts();
  // 2. Depuis Fichiers, vers un moment du cahier journal, « à imprimer »
  await page.locator('.file-item', { hasText: 'Fiche test à imprimer' }).getByTestId('file-link-to').click(); await page.waitForTimeout(200);
  await page.getByTestId('role-imprimer').click(); await page.getByTestId('link-target-moment').click(); await page.waitForTimeout(150);
  await page.getByTestId('link-date').fill(info.date); await page.waitForTimeout(250);
  await page.getByTestId('link-entry').first().check(); await clearToasts(); await page.getByTestId('link-go').click(); await page.waitForTimeout(500);
  const mats = await S(`const PL = await import('./js/planning.js'); return PL.materials(model.currentClass(), [a]).map(r => r.label);`, info.date);
  assert(mats.some(l => l === 'À imprimer : Fiche test à imprimer'), `liste du matériel : ${mats.join(' | ')}`);
  // 3. Depuis le cahier journal : Plus › Joindre un fichier
  await go(`#/cahier?d=${info.date}`); await page.waitForTimeout(400); await clearToasts();
  const card = page.locator('[data-testid=entry-files]').first();
  assert((await card.textContent()).includes('À imprimer'), 'fichiers affichés par rôle dans le cahier');
  await page.getByTestId('entry-more').first().click(); await page.getByTestId('attach-entry-file').first().click(); await page.waitForTimeout(200);
  await page.getByTestId('role-ressource').click(); await page.getByTestId('files-pick').click(); await page.waitForTimeout(300);
  await page.locator('.pick-item', { hasText: 'Diaporama test rôle' }).locator('input').check(); await page.getByRole('button', { name: 'Valider' }).click(); await page.waitForTimeout(500);
  assert(await page.locator('[data-testid=entry-files]', { hasText: 'Ressource' }).count() > 0, 'ressource jointe depuis le cahier');
});

await test('Rendez-vous parents : modifier (date, heure, famille), visio avec lien, motif, invitation à copier', async () => {
  const id = await S(`const cls = model.currentClass(); const r = await store.create('rdvslot', { classId: cls.id, date: '2030-01-14', start: '16:45', end: '17:00', place: 'Salle de classe', studentId: null, status: 'libre' }); return r.id;`);
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await go('#/rdv'); await page.waitForTimeout(300);
  const row = page.locator('[data-testid=rdv-row]', { hasText: '16:45' }).filter({ hasText: '14' }).first();
  await row.getByTestId('rdv-edit').click(); await page.waitForTimeout(200);
  await page.getByTestId('rdv-edit-start').fill('17:15'); await page.getByTestId('rdv-edit-end').fill('17:45');
  await page.getByTestId('rdv-edit-student').selectOption({ index: 1 });
  await page.getByTestId('rdv-mode').selectOption('visio');
  await page.getByTestId('rdv-link').fill('javascript:alert(1)'); await page.getByTestId('rdv-edit-save').click(); await page.waitForTimeout(200);
  assert(await page.getByTestId('rdv-link').isVisible(), 'lien non sûr refusé');
  await page.getByTestId('rdv-link').fill('https://visio-agents.education.fr/test'); await page.getByTestId('rdv-motif').fill('Point sur les apprentissages');
  await page.getByTestId('rdv-edit-save').click(); await page.waitForTimeout(400);
  const r = await S(`return store.get(a);`, id);
  eq(`${r.start}-${r.end}-${r.mode}-${r.status}-${r.motif}`, '17:15-17:45-visio-réservé-Point sur les apprentissages', 'rendez-vous modifié');
  eq(r.link, 'https://visio-agents.education.fr/test', 'lien enregistré');
  const row2 = page.locator('[data-testid=rdv-row]', { hasText: '17:15' }).first();
  eq(await row2.getByTestId('rdv-join').getAttribute('href'), 'https://visio-agents.education.fr/test', 'bouton Rejoindre');
  assert((await row2.textContent()).includes('Point sur les apprentissages'), 'motif affiché');
  await row2.getByTestId('rdv-invite').click(); await page.waitForTimeout(200);
  const clip = await page.evaluate(() => navigator.clipboard.readText());
  assert(clip.includes('17:15') && clip.includes('https://visio-agents.education.fr/test') && clip.includes('Objet : Point sur les apprentissages'), `invitation : ${clip}`);
});

await test('Proposer une programmation CE2 (français, maths) : tous les objectifs placés, repères officiels cités, compétences reliées', async () => {
  const cov = await page.evaluate(async () => { const { MODELES } = await import('./js/prog-modeles.js'); const out = [];
    for (const m of MODELES) { const pack = await (await fetch(`./data/programmes/${m.pack}.json`)).json(); const cl = (s) => String(s || '').replace(/\s+/g, ' ').trim(); const codes = pack.items.filter(i => i.levels.includes(m.level) && (!m.pack.startsWith('arts') || [cl(i.subdomain), cl(i.domain)].includes(m.subject)) && (!m.domain || cl(i.domain) === m.domain)).map(i => i.code); const used = new Set(m.notions.flatMap(n => n.codes)); out.push(`${m.subject} ${m.level}:${codes.filter(c => !used.has(c)).length}`); }
    return out; });
  eq(cov.filter(x => !x.endsWith(':0')).join(','), '', 'aucun objectif oublié');
  assert(cov.length >= 80, `${cov.length} programmations proposées (maternelle, cycles 2 et 3)`);
  await go('#/programmations'); await page.waitForTimeout(300);
  await page.getByTestId('propose-prog').click(); await page.waitForTimeout(300);
  await page.getByTestId('propose-model').selectOption({ label: 'Français CE2' }); await page.waitForTimeout(200);
  assert((await page.getByTestId('propose-preview').textContent()).includes('Dès la période 1') === false, 'citation au survol, pas dans le texte');
  assert((await page.getByTestId('propose-preview').textContent()).includes('Passé composé'), 'aperçu');
  await page.getByTestId('propose-go').click(); await page.waitForTimeout(400);
  if (await page.getByTestId('propose-merge').count()) await page.getByTestId('propose-merge').click();
  await page.waitForTimeout(900);
  const r = await S(`const P = await import('./js/pedago.js'); const id = location.hash.split('/')[2]; const p = store.get(id); const ns = P.notionsOf(id).filter(n => n.origin);
    const cursive = ns.find(n => n.title.startsWith('Écriture cursive'));
    return { subject: p.subject, n: ns.length, linked: ns.filter(n => n.competencyIds.length).length, year: ns.filter(n => n.allYear).length, cursiveP1: cursive.periodId === model.periodsOf(store.get(model.currentClass().yearId))[0].id, quote: cursive.officialQuote };`);
  eq(r.subject, 'Français', 'programmation de français');
  eq(r.n, 35, '35 notions proposées'); eq(r.linked, 35, 'toutes reliées au référentiel officiel'); eq(r.year, 8, '8 notions toute l’année');
  assert(r.cursiveP1 && r.quote === 'Dès la période 1', 'cursive en P1, repère officiel cité');
  assert(await page.locator('.notion-off').count() > 0, 'repères officiels marqués dans la grille');
});

await test('Programmations proposées pour les autres disciplines et niveaux du cycle 2, selon le programme en vigueur', async () => {
  const r = await page.evaluate(async () => { const { MODELES, modeleFor, inForce } = await import('./js/prog-modeles.js');
    const hg = modeleFor('Histoire-géographie', 'CE2'); const fr = modeleFor('Français', 'CP');
    const eps = MODELES.find(m => m.subject === 'EPS' && m.level === 'CP' && m.pack === 'eps2026c2'); const arts = modeleFor('Arts plastiques', 'CE1');
    const per = (m, re) => m.notions.find(n => re.test(n.title))?.period;
    return { n: MODELES.length, levels: [...new Set(MODELES.map(m => m.level))].join(','),
      sacre: per(hg, /sacre/), sacreQ: hg.notions.find(n => /sacre/.test(n.title)).quote, paleo: per(hg, /chasseurs-cueilleurs/),
      frP1: fr.notions.filter(n => n.quote === 'En fin de période 1').length, epsP2: eps.notions.filter(n => n.period === 2).every(n => /Coopérer/.test(n.subdomain)),
      arts: arts.notions.every(n => n.period === 0), bad: MODELES.flatMap(m => m.notions).filter(n => /L’élève|›| s livres| u’à/.test(n.title)).length,
      ranges: MODELES.every(m => m.notions.every(n => n.period >= 0 && n.period <= 5 && (n.codes.length || m.hand))),
      ce2: (await inForce('CE2')).map(m => m.subject).sort().join(','), cp: (await inForce('CP')).map(m => m.pack).sort().join(',') }; });
  assert(r.n >= 30, 'nombre de programmations'); eq(r.levels, 'TPS,PS,MS,GS,CP,CE1,CE2,CM1,CM2', 'niveaux');
  eq(r.sacre, 4, 'le sacre en P4'); eq(r.sacreQ, 'quatrième et cinquième périodes', 'repère officiel cité'); eq(r.paleo, 1, 'Paléolithique en P1');
  assert(r.frP1 >= 2, 'repères « En fin de période 1 » au CP'); assert(r.epsP2, 'EPS : jeux collectifs en P2'); assert(r.arts, 'arts toute l’année');
  eq(r.bad, 0, 'intitulés lisibles'); assert(r.ranges, 'périodes et codes valides');
  eq(r.ce2, 'Arts plastiques,EMC,EPS,Français,Langues vivantes,Mathématiques,Questionner le monde,Éducation musicale', 'CE2 2026-2027 : programmes en vigueur');
  assert(r.cp.includes('hg2026c2') && !r.cp.includes('qlm2020'), 'CP : nouveaux programmes 2026');
  // Création réelle : Questionner le monde CE2, reliée au référentiel officiel (deux parties).
  await go('#/programmations'); await page.waitForTimeout(300);
  await page.getByTestId('propose-prog').click(); await page.waitForTimeout(400);
  const opts = await page.getByTestId('propose-model').locator('option').allInnerTexts();
  assert(!opts.includes('Histoire-géographie CE2'), 'pas de programme pas encore en vigueur');
  await page.getByTestId('propose-model').selectOption({ label: 'Questionner le monde CE2' }); await page.waitForTimeout(200);
  assert((await page.getByTestId('propose-preview').textContent()).includes('Gaule romaine'), 'aperçu');
  await page.getByTestId('propose-go').click(); await page.waitForTimeout(400);
  if (await page.getByTestId('propose-merge').count()) await page.getByTestId('propose-merge').click();
  await page.waitForTimeout(1000);
  const p = await S(`const P = await import('./js/pedago.js'); const id = location.hash.split('/')[2]; const p = store.get(id); const ns = P.notionsOf(id); return { s: p.subject, n: ns.length, linked: ns.filter(n => n.competencyIds.length).length };`);
  eq(p.s, 'Questionner le monde', 'discipline'); eq(p.n, 20, '20 notions'); eq(p.linked, 20, 'toutes reliées au référentiel (vivant et espace-temps)');
});

await test('Programmations : cycle 3 et maternelle selon le programme en vigueur ; classe ULIS ou SEGPA (niveaux de référence)', async () => {
  const r = await page.evaluate(async () => { const { inForce, MODELES } = await import('./js/prog-modeles.js');
    const cm1 = await inForce('CM1'); const cm2 = await inForce('CM2'); const gs = await inForce('GS');
    const hg = cm1.find(m => m.subject === 'Histoire-géographie'); const rev = hg.notions.find(n => /1789/.test(n.title));
    return { cm1: cm1.map(m => m.pack).join(','), cm2hg: cm2.find(m => m.subject === 'Histoire-géographie').pack, gs: gs.length, gsDom: gs.every(m => m.domain),
      rev: rev.period, revQ: rev.quote, bad: MODELES.flatMap(m => m.notions).filter(n => /: \S{0,3}$|›/.test(n.title)).length }; });
  assert(r.cm1.includes('hg2026c3') && r.cm1.includes('fr2025'), 'CM1 : programmes 2025-2026'); eq(r.cm2hg, 'hg2020c3', 'CM2 : histoire-géo 2020 encore en vigueur');
  eq(r.gs, 6, 'maternelle : six domaines'); assert(r.gsDom, 'domaines'); eq(r.rev, 5, '1789 en P5'); eq(r.revQ, 'cinquième période', 'repère officiel'); eq(r.bad, 0, 'intitulés propres');
  // Une classe ULIS avec plusieurs niveaux de référence.
  const cid = await S(`const cur = model.currentClass(); const c = await store.create('class', { ...cur, id: undefined, name: 'ULIS test', dispositif: 'ULIS', levels: ['CP', 'CE2', 'CM1'] }); await store.setSettings({ currentClassId: c.id }); return [cur.id, c.id];`);
  await go('#/programmations'); await page.waitForTimeout(300);
  await page.getByTestId('propose-prog').click(); await page.waitForTimeout(400);
  const opts = await page.getByTestId('propose-model').locator('option').allInnerTexts();
  assert(opts.includes('Mathématiques CP') && opts.includes('Questionner le monde CE2') && opts.includes('Histoire-géographie CM1'), 'une proposition par niveau de référence');
  assert((await page.getByTestId('propose-dispositif').innerText()).includes('PPS'), 'rappel du PPS');
  await page.keyboard.press('Escape');
  await S(`await store.setSettings({ currentClassId: a[0] }); await store.remove(a[1]);`, cid);
});

await test('Cahier journal imprimé : date sur la même page, objectif complet, discipline et séquence, déroulement pleine largeur', async () => {
  const r = await S(`const PL = await import('./js/planning.js'); const D = await import('./js/printdocs.js'); const P = await import('./js/pedago.js'); const cls = model.currentClass();
    let date = null, e = null;
    for (let k = 0; k < 90 && !e; k++) { const d = model.addDays('2026-09-01', k); e = PL.dayPlan(cls, d).entries.find(x => x.session && x.session.sequenceId); if (e) date = d; }
    if (!e) return null;
    const long = 'Trouver le nombre caché à partir d’indices successifs et justifier sa réponse avec le tableau de numération, sans rien couper.';
    await store.update(e.session.id, { objective: long, phases: [{ id: 'p1', kind: 'recherche', title: 'Mise en route', duration: 2, consigne: 'Installation. ; Élèves : s’installent. ; Enseignante : distribue.' }] });
    const host = document.createElement('div'); document.body.append(host);
    host.append(D.printDay(cls, date, { model: 'fiches' })); document.body.classList.add('print-test');
    const card = [...host.querySelectorAll('.cjp-card')].find(c => c.textContent.includes(long));
    const obj = card.querySelector('.cjp-obj'); const cs = getComputedStyle(card); const os = getComputedStyle(obj);
    const out = { flex: cs.display, breakInside: cs.breakInside, clamp: os.webkitLineClamp, overflow: os.overflow, text: card.textContent, cell: card.querySelector('.cjp-phases td.pre').textContent, oldClass: host.querySelectorAll('[class^="cj-"]').length, seq: P.sequenceTitle(store.get(e.session.sequenceId)), subject: e.subject };
    host.remove(); return out;`);
  assert(r, 'un jour avec une séance de séquence');
  eq(r.flex, 'block', 'fiche en bloc (pas en colonnes)'); assert(r.breakInside !== 'avoid', 'la fiche peut continuer sur la page suivante');
  assert(r.clamp === 'none' || r.clamp === '' , `objectif non tronqué (${r.clamp})`); assert(r.overflow !== 'hidden', 'objectif visible en entier');
  assert(r.text.includes('sans rien couper'), 'objectif complet');
  assert(r.text.includes(`Séquence : ${r.seq}`) && r.text.includes(r.subject), 'discipline et séquence');
  assert(r.cell.includes('\nÉlèves : s’installent.') && r.cell.includes('\nEnseignante : distribue.'), 'rôles sur des lignes séparées');
  eq(r.oldClass, 0, 'aucune classe partagée avec l’écran');
});

await test('Devoirs : plusieurs disciplines dans un même devoir, une carte par jour, modification et retrait d’une ligne', async () => {
  await go('#/devoirs'); await page.waitForTimeout(300);
  await page.getByTestId('new-homework').click(); await page.waitForTimeout(200);
  await page.locator('.modal [name=dueDate]').fill('2030-03-12');
  await page.getByTestId('hw-subject').nth(0).selectOption('Français'); await page.getByTestId('hw-title').nth(0).fill('Relire le texte (test multi)');
  await page.getByTestId('hw-add-row').click(); await page.getByTestId('hw-subject').nth(1).selectOption('Mathématiques'); await page.getByTestId('hw-title').nth(1).fill('Tables de 3 (test multi)');
  await page.getByTestId('hw-add-row').click(); await page.getByTestId('hw-subject').nth(2).selectOption('Anglais').catch(() => page.getByTestId('hw-subject').nth(2).selectOption({ index: 3 }));
  await page.getByTestId('hw-save').click(); await page.waitForTimeout(200);
  assert((await page.locator('.modal .form-errors').textContent()).includes('pas de travail'), 'ligne incomplète signalée');
  await page.getByTestId('hw-title').nth(2).fill('Chanson (test multi)');
  await page.getByTestId('hw-save').click(); await page.waitForTimeout(500);
  const hw = await S(`return store.all('homework').filter(x => !x.deletedAt && x.dueDate === '2030-03-12').map(x => ({ id: x.id, g: x.groupId, s: x.subject, t: x.title }));`);
  eq(hw.length, 3, 'trois devoirs créés'); assert(hw[0].g && hw.every(x => x.g === hw[0].g), 'même groupe');
  const day = page.locator('[data-testid=homework-day]', { hasText: 'Tables de 3 (test multi)' });
  eq(await day.getByTestId('homework-line').count(), 3, 'une carte, trois lignes');
  await day.getByTestId('hw-edit').first().click(); await page.waitForTimeout(200);
  eq(await page.getByTestId('hw-row').count(), 3, 'les trois disciplines s’éditent ensemble');
  await page.getByTestId('hw-row').nth(2).getByRole('button', { name: 'Retirer cette discipline' }).click();
  await page.getByTestId('hw-title').nth(1).fill('Tables de 3 et 4 (test multi)');
  await page.getByTestId('hw-save').click(); await page.waitForTimeout(500);
  const after = await S(`return store.all('homework').filter(x => x.dueDate === '2030-03-12').map(x => ({ t: x.title, del: !!x.deletedAt }));`);
  eq(after.filter(x => !x.del).length, 2, 'ligne retirée (à la corbeille)');
  assert(after.some(x => !x.del && x.t === 'Tables de 3 et 4 (test multi)'), 'ligne modifiée');
});

await test('Menu « Plus » d’une activité du cahier journal : entièrement visible (bord droit, bas de l’écran) ; retirer la fiche depuis « Modifier l’activité »', async () => {
  await page.setViewportSize({ width: 1280, height: 700 });
  await go('#/cahier?d=2026-11-05'); await page.waitForTimeout(500);
  const btn = page.getByTestId('entry-more').first();
  await btn.evaluate(el => { const d = el.closest('details'); d.style.marginLeft = 'auto'; d.parentElement.style.justifyContent = 'flex-end'; el.scrollIntoView({ block: 'end' }); });
  await page.waitForTimeout(150);
  await btn.click(); await page.waitForTimeout(200);
  const r = await btn.evaluate(el => { const m = el.parentElement.querySelector('.more-menu'); const b = m.getBoundingClientRect();
    const last = [...m.querySelectorAll('button')].at(-1); last.scrollIntoView({ block: 'nearest' }); const q = last.getBoundingClientRect(); const hit = document.elementFromPoint(q.left + 10, q.top + q.height / 2);
    return { l: b.left, r: b.right, t: b.top, bo: b.bottom, vw: document.documentElement.clientWidth, vh: innerHeight, lastOk: last.contains(hit), open: el.parentElement.open }; });
  assert(r.open, 'menu ouvert');
  assert(r.l >= 0 && r.r <= r.vw && r.t >= 0 && r.bo <= r.vh, `menu dans l’écran (${JSON.stringify(r)})`);
  assert(r.lastOk, 'dernier bouton atteignable');
  await page.keyboard.press('Escape'); await btn.click({ force: true }).catch(() => {});
  // Retirer la fiche via « Modifier l’activité »
  const info = await S(`const PL = await import('./js/planning.js'); const cls = model.currentClass();
    for (let k = 0; k < 60; k++) { const d = model.addDays('2026-11-02', k); const e = PL.dayPlan(cls, d).entries.find(x => x.session && x.kind !== 'event'); if (e) return { d, key: e.key }; }
    return null;`);
  await go(`#/cahier?d=${info.d}`); await page.waitForTimeout(400);
  await page.evaluate(() => document.querySelectorAll('details.more[open]').forEach(d => { d.open = false; }));
  if (await page.locator(`[data-testid=tl-card][data-key="${info.key}"] .cj-pick`).count()) { await page.locator(`[data-testid=tl-card][data-key="${info.key}"] .cj-pick`).click(); await page.waitForTimeout(300); }
  const card = page.locator(`[data-testid=entry][data-key="${info.key}"]`);
  await card.getByTestId('entry-more').click(); await page.waitForTimeout(150);
  await card.getByTestId('edit-activity').click(); await page.waitForTimeout(250);
  const countS = () => S(`const PL = await import('./js/planning.js'); return PL.dayPlan(model.currentClass(), a).entries.filter(x => x.session).length;`, info.d);
  const before = await countS();
  assert(await page.getByTestId('act-link-session').inputValue() !== '', 'fiche actuelle présélectionnée');
  await page.getByTestId('act-link-session').selectOption(''); await page.getByTestId('act-save').click(); await page.waitForTimeout(400);
  eq(await countS(), before - 1, 'fiche retirée de ce moment');
  await page.setViewportSize({ width: 1280, height: 800 });
});

await test('Modèles d’attestations : créer son modèle, mettre à jour un modèle (nouvelle année) et l’appliquer à la classe sans perdre les résultats', async () => {
  await go('#/attestations'); await page.waitForTimeout(300);
  await page.getByTestId('att-models').click(); await page.waitForTimeout(200);
  await page.getByTestId('model-new').click(); await page.waitForTimeout(150);
  await page.getByTestId('model-title').fill('Permis piéton (essai)'); await page.getByTestId('model-items').fill('Traverser au passage piéton\nRepérer les dangers'); await page.getByTestId('model-note').fill('Grille 2026-2027');
  await page.getByTestId('model-save').click(); await page.waitForTimeout(250);
  assert((await page.getByTestId('models-list').textContent()).includes('Permis piéton (essai)'), 'modèle créé');
  await page.keyboard.press('Escape'); await page.waitForTimeout(150);
  await page.getByTestId('att-add').click(); await page.waitForTimeout(150);
  await page.getByTestId('att-template').selectOption({ label: 'Permis piéton (essai)' }); await page.getByTestId('att-add-go').click(); await page.waitForTimeout(300);
  const card = page.getByTestId('att-card').filter({ hasText: 'Permis piéton (essai)' });
  await card.getByTestId('att-cell').first().click(); await card.getByTestId('att-cell').first().click(); await page.waitForTimeout(200); // 1re étape acquise pour le 1er élève
  // L'année suivante, la grille change : une étape reformulée s'ajoute
  await page.getByTestId('att-models').click(); await page.waitForTimeout(150);
  await page.getByTestId('models-list').locator('li', { hasText: 'Permis piéton (essai)' }).getByTestId('model-edit').click(); await page.waitForTimeout(150);
  await page.getByTestId('model-items').fill('Traverser au passage piéton\nRepérer les dangers\nSe faire voir la nuit'); await page.getByTestId('model-save').click(); await page.waitForTimeout(250);
  await page.keyboard.press('Escape'); await page.waitForTimeout(250);
  assert(await card.getByTestId('att-outdated').count() === 1, 'la classe est prévenue');
  await card.getByTestId('att-apply-model').click(); await page.waitForTimeout(300);
  const r = await S(`const a = store.all('attestation').find(x => x.title === 'Permis piéton (essai)'); const first = a.items[0].id; return { n: a.items.length, kept: Object.values(a.results).some(x => x[first]?.state === 'acquis') };`);
  eq(r.n, 3, 'nouvelle étape ajoutée'); assert(r.kept, 'résultat de l’étape inchangée conservé');
  assert(await card.getByTestId('att-outdated').count() === 0, 'à jour');
});

await test('Disciplines et domaines : compléter avec le cycle 2 (programmes 2026), domaines proposés dans les fiches', async () => {
  const saved = await S(`return { s: store.getSettings().subjects || null, d: store.getSettings().subjectDomains || null };`);
  await go('#/reglages'); await page.waitForTimeout(400);
  const ta = page.getByTestId('subjects');
  await ta.fill('Français : Lecture ; Ma rubrique perso\nQuestionner le monde\nAutre');
  await page.getByTestId('subjects-official').click(); await page.waitForTimeout(150);
  const v = await ta.inputValue();
  assert(v.includes('Ma rubrique perso') && v.includes('Questionner le monde'), 'rien n’est retiré');
  assert(v.includes('Histoire-géographie : Histoire ; Géographie') && v.includes('Sciences et technologie : ') && v.includes('Formation aux premiers secours'), 'cycle 2 ajouté');
  assert(v.trim().endsWith('Autre'), '« Autre » reste en dernier');
  await ta.evaluate(el => el.closest('form').requestSubmit()); await page.waitForTimeout(300);
  const r = await S(`const M = await import('./js/model.js'); return { subj: M.subjects(), hg: M.subjectDomains('Histoire-géographie'), fr: M.subjectDomains('Français') };`);
  assert(r.subj.includes('Domaines complémentaires') && r.subj.at(-1) === 'Autre', 'disciplines enregistrées');
  eq(r.hg.join('|'), 'Histoire|Géographie', 'domaines enregistrés'); assert(r.fr.includes('Ma rubrique perso') && r.fr.includes('Grammaire et orthographe'), 'domaines fusionnés');
  // Suggestion dans un champ « sous-domaine »
  const opts = await page.evaluate(async () => { const f = document.createElement('form'); f.innerHTML = '<select name="subject"><option value="Histoire-géographie" selected></option></select><input name="subdomain">'; document.body.append(f); f.querySelector('input').focus();
    await new Promise(r => setTimeout(r, 200)); const box = f.querySelector('.suggest-chips'); const r = [...box.querySelectorAll('button')].map(o => o.textContent);
    box.querySelector('button').click(); const v = f.querySelector('input').value; f.remove(); return [r.join('|'), v]; });
  eq(opts[0], 'Histoire|Géographie', 'domaines proposés sous le champ'); eq(opts[1], 'Histoire', 'un clic remplit le champ');
  // Fiche de séance : propositions sous « Sous-domaine »
  const sid = await S(`const s = store.all('session').find(x => x.classId === model.currentClass().id && !x.deletedAt); await store.update(s.id, { subject: 'Histoire-géographie' }, 'essai'); return s.id;`);
  await go(`#/seance/${sid}`); await page.waitForTimeout(400);
  const chips = page.locator('.suggest-field', { has: page.getByTestId('f-subdomain') }).getByTestId('suggest-chips');
  await page.getByTestId('f-subdomain').click(); await chips.locator('button', { hasText: 'Géographie' }).click(); await page.waitForTimeout(300);
  eq(await S(`return store.get(a).subdomain;`, sid), 'Géographie', 'sous-domaine choisi en un clic dans la fiche');
  await S(`await store.setSettings({ subjects: a.s, subjectDomains: a.d });`, saved);
});

await test('Fiche de séance : rubriques à cocher et mise en page sans tableau, choix retenus', async () => {
  const id = await S(`const s = store.all('session').find(x => (x.phases || []).length && !x.deletedAt); await store.update(s.id, { objective: 'OBJ-COCHE', prerequis: 'PREREQ-COCHE' }); await store.setSettings({ ficheExport: null }); return s.id;`);
  await page.evaluate(() => { window.print = () => { window.__p = document.getElementById('print-root').textContent; }; });
  await go(`#/seance/${id}`); await page.getByTestId('print-session').click();
  await page.getByTestId('part-prerequis').uncheck(); await page.getByTestId('part-col-ens').uncheck(); await page.getByTestId('part-bilan').uncheck();
  await page.getByTestId('print-session-go').click(); await page.waitForTimeout(200);
  let t = await page.evaluate(() => window.__p || '');
  assert(t.includes('OBJ-COCHE'), 'objectif gardé : ' + t.slice(0, 400)); assert(!t.includes('PREREQ-COCHE'), 'prérequis retiré');
  assert(!t.includes('Rôle de l’enseignante'), 'colonne enseignante retirée'); assert(!t.includes('Bilan après la séance'), 'bilan retiré');
  assert(t.includes('Activité des élèves'), 'colonne élèves gardée');
  await page.getByTestId('print-session').click();
  assert(!(await page.getByTestId('part-prerequis').isChecked()), 'choix retenu');
  await page.getByTestId('layout-blocs').click(); await page.getByTestId('print-session-go').click(); await page.waitForTimeout(200);
  const r = await page.evaluate(() => ({ t: window.__p || '', tables: document.querySelectorAll('#print-root table').length, phases: document.querySelectorAll('#print-root .fb-phase').length, page: document.getElementById('page-style')?.textContent || '' }));
  eq(r.tables, 0, 'aucun tableau'); assert(r.phases > 0, 'phases en blocs'); assert(r.t.includes('OBJ-COCHE'), 'objectif en blocs');
  assert(r.page.includes('portrait'), 'portrait sans tableau');
  eq(await S(`return store.getSettings().ficheExport.layout`), 'blocs', 'mise en page retenue');
  await S(`await store.setSettings({ ficheExport: null })`);
});

await test('Évaluations : total mis à jour en direct (les deux), note globale sur 20 sans points par compétence', async () => {
  const id = await S(`const cls = model.currentClass(); const e = await store.create('evaluation', { classId: cls.id, title: 'Éval barème', date: model.todayIso(), subject: 'Mathématiques', mode: 'les deux', items: [{ id: 'i1', label: 'Calcul', maxPoints: 4 }, { id: 'i2', label: 'Problème', maxPoints: 6 }], results: {}, versions: [] }); return e.id;`);
  await go(`#/evaluations/${id}`); await page.waitForTimeout(300);
  const pts = page.locator('[data-testid=eval-grid] tbody tr').first().locator('input.pts');
  await pts.nth(0).fill('3'); await pts.nth(0).dispatchEvent('change'); await page.waitForTimeout(150);
  await pts.nth(1).fill('4'); await pts.nth(1).dispatchEvent('change'); await page.waitForTimeout(200);
  eq(await page.getByTestId('eval-total').first().innerText(), '7 / 10 → 14 / 20', 'total en direct et ramené sur 20');
  await page.getByTestId('eval-pointsby').selectOption('global'); await page.getByTestId('eval-pointsby').dispatchEvent('change'); await page.waitForTimeout(400);
  eq(await page.locator('[data-testid=eval-grid] tbody tr').first().locator('.eval-cell input.pts').count(), 0, 'plus de points par compétence');
  await page.getByTestId('eval-notemax').fill('40'); await page.getByTestId('eval-notemax').dispatchEvent('change'); await page.waitForTimeout(400);
  const note = page.getByTestId('eval-note').first(); await note.fill('30'); await note.dispatchEvent('change'); await page.waitForTimeout(250);
  eq((await page.getByTestId('eval-conv').first().innerText()).trim(), '→ 15 / 20', 'note globale convertie');
  const r = await S(`const ev = store.get(a); const E = await import('./js/pages/evaluations.js'); const sid = Object.keys(ev.results).find(k => ev.results[k].note != null); return E.noteText(E.noteOf(ev, ev.results[sid]));`, id);
  eq(r, '30 / 40 → 15 / 20', 'calcul');
  await S(`await store.remove(a)`, id);
});

await test('Impressions aux couleurs du Classeur : choix dans la fenêtre d’impression, retenu, noir et blanc toujours possible', async () => {
  await page.evaluate(() => { window.print = () => { window.__cls = document.getElementById('print-root').className; }; });
  await go('#/cahier?d=2026-11-05'); await page.getByTestId('print-day').click(); await page.waitForTimeout(150);
  await page.getByTestId('print-style-classeur').click(); await page.getByTestId('print-day-go').click(); await page.waitForTimeout(300);
  let c = await page.evaluate(() => window.__cls || '');
  assert(c.includes('theme-classeur') && c.includes('theme-couleur'), `couleurs du Classeur : ${c}`);
  eq(await S(`return store.getSettings().printStyle;`), 'classeur', 'choix retenu');
  await page.getByTestId('print-day').click(); await page.waitForTimeout(150);
  eq(await page.getByTestId('print-style-classeur').getAttribute('aria-pressed'), 'true', 'repris à la fois suivante');
  await page.getByTestId('print-style-sobre').click(); await page.getByTestId('print-day-go').click(); await page.waitForTimeout(300);
  c = await page.evaluate(() => window.__cls || '');
  assert(!c.includes('theme-couleur') && !c.includes('theme-classeur'), 'noir et blanc');
  await S(`await store.setSettings({ printStyle: 'couleur' });`);
});

await test('Nouveaux programmes : signalés depuis la veille mensuelle (fichier mis à jour par GitHub), « Vu » les masque', async () => {
  await ctx.route('**/veille/programmes.json', r => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ checkedAt: '2027-01-12T06:17:00Z', ok: true, items: [
    { title: 'Programme du cycle 2 (exemple fictif)', link: 'https://example.org/bo-fictif', date: '2027-01-10' }, { title: 'Ancien texte (exemple)', link: 'https://example.org/ancien', date: '2025-06-01' }] }) }));
  await go('#/programmations'); await page.waitForTimeout(400);
  const c = page.getByTestId('veille-card');
  assert(await c.isVisible(), 'nouveau texte signalé');
  const t = await c.innerText();
  assert(t.includes('cycle 2 (exemple fictif)') && !t.includes('Ancien texte'), 'seuls les textes parus après la dernière intégration');
  await page.getByTestId('veille-seen').click(); await page.waitForTimeout(200);
  await go('#/programmations'); await page.waitForTimeout(400);
  eq(await page.getByTestId('veille-card').count(), 0, 'masqué après « Vu »');
  await ctx.unroute('**/veille/programmes.json');
});

await test('Programme importé de son PDF : nouveau / modifié / identique / retiré, garder ou non chaque ligne, nouvelle version (l’ancienne intacte) ; niveaux du collège pour la SEGPA', async () => {
  const { PDFDocument, StandardFonts } = await import('pdf-lib');
  const doc = await PDFDocument.create(); const font = await doc.embedFont(StandardFonts.Helvetica); const pg = doc.addPage([595, 842]);
  let y = 800; const line = (t, size = 11) => { pg.drawText(t, { x: 50, y, size, font }); y -= size + 9; };
  line('Programme de sciences (exemple fictif)', 20); line('Classe de cinquième', 14); line('La matière', 16);
  line('- Décrire les états de la matière.'); line('- Mesurer une masse et un volume avec des instruments'); line('adaptés et des unités.');
  line('- Identifier les sources d’énergie renouvelables.');
  const bytes = await doc.save(); const f = `${OUT}programme-fictif.pdf`; writeFileSync(f, bytes);
  const refId = await S(`const r = await store.create('referential', { name: 'Sciences 5e (exemple)', version: '1', levels: ['5e'], status: 'validé', items: [
    { id: 'o1', code: 'SC.5E.01', domain: 'La matière', label: 'Décrire les états de la matière.', levels: ['5e'] },
    { id: 'o2', code: 'SC.5E.02', domain: 'La matière', label: 'Mesurer une masse et un volume avec des instruments.', levels: ['5e'] },
    { id: 'o3', code: 'SC.5E.03', domain: 'La matière', label: 'Connaître les changements d’état de l’eau.', levels: ['5e'] }] }); return r.id;`);
  await go('#/referentiels'); await page.getByTestId('import-pdf').click(); await page.waitForTimeout(200);
  await page.getByTestId('pdf-file').setInputFiles(f);
  await page.getByTestId('pdf-subject').fill('Sciences');
  await page.getByTestId('pdf-level-5e').check();
  await page.getByTestId('pdf-compare').selectOption(refId);
  await page.getByTestId('pdf-read').click();
  await page.waitForFunction(() => /repéré|impossible|Aucun/.test(document.querySelector('[data-testid=pdf-status]')?.textContent || ''), null, { timeout: 60000 });
  const counts = await page.getByTestId('pdf-counts').innerText();
  assert(/Nouveaux 1/.test(counts) && /Modifiés 1/.test(counts) && /Retirés 1/.test(counts) && /Identiques 1/.test(counts), `comparaison : ${counts}`);
  const mod = page.locator('[data-testid=pdf-row][data-state="modifié"]');
  assert((await mod.innerText()).includes('Avant'), 'ancien intitulé montré');
  assert((await mod.getByTestId('pdf-label').inputValue()).includes('adaptés et des unités'), 'ligne coupée recollée');
  await page.locator('[data-testid=pdf-row][data-state="nouveau"]').getByTestId('pdf-keep').uncheck();
  await page.getByTestId('pdf-apply').click(); await page.waitForTimeout(500);
  const res = await S(`const all = store.all('referential'); const n = all.find(r => r.previousVersionId === a); const o = store.get(a);
    return { v: n?.version, labels: n?.items.map(i => i.code + ' ' + i.label), oldCount: o.items.length, levels: n?.levels, check: n?.items.filter(i => i.check).length };`, refId);
  eq(res.v, '2', 'nouvelle version'); eq(res.oldCount, 3, 'ancienne version intacte');
  assert(res.labels.length === 2 && res.labels.some(l => l.startsWith('SC.5E.01 ')) && res.labels.some(l => l.startsWith('SC.5E.02 Mesurer')), `lignes gardées : ${res.labels}`);
  eq(JSON.stringify(res.levels), JSON.stringify(['5e']), 'niveau du collège');
  eq(res.check, 1, 'ligne modifiée marquée à relire');
  eq(await S(`const m = await import('./js/model.js'); return ['6E', 'sixième', 'cm1', '5ème', 'xx'].map(m.normLevel).join(',');`), '6e,6e,CM1,5e,', 'niveaux reconnus');
});

await test('SEGPA : programmes du cycle 4 (2020) fournis pour la 4e, nouveau programme de 5e à importer depuis son PDF', async () => {
  const prev = await S(`const m = await import('./js/model.js'); const c = m.currentClass(); const old = { levels: c.levels, dispositif: c.dispositif || '' }; await store.update(c.id, { levels: ['4e', '5e'], dispositif: 'SEGPA' }); return old;`);
  await go('#/referentiels'); await page.waitForTimeout(300);
  const rows = page.getByTestId('official-row');
  const txt = (await rows.allInnerTexts()).join(' | ');
  assert(/Programme du cycle 4 \(version consolidée 2020\)/.test(txt) && txt.includes('Physique-chimie') && txt.includes('BO n° 10 du 5 mars 2026'), `lignes du collège : ${txt.slice(0, 300)}`);
  assert(await page.getByTestId('official-pdf').count() >= 2, 'nouveau programme de 5e : import du PDF proposé');
  await rows.filter({ has: page.locator('strong', { hasText: /^Mathématiques$/ }) }).filter({ hasText: '2020' }).getByTestId('official-import').click(); await page.waitForTimeout(800);
  const r = await S(`const x = store.all('referential').find(r => (r.source || '').includes('cycle 4') || (r.name || '').includes('cycle 4')); return x ? { n: x.items.length, lv: [...new Set(x.items.flatMap(i => i.levels))] } : null;`);
  assert(r && r.n >= 50 && r.lv.includes('4e') && !r.lv.includes('CM2'), `compétences du cycle 4 importées : ${JSON.stringify(r)}`);
  await S(`const m = await import('./js/model.js'); const c = m.currentClass(); await store.update(c.id, a);`, prev);
});

await test('Manuels : sommaire tapé (lu comme une photo), relié aux notions ; proposition de la période suivante depuis le manuel ou les programmes, modifiable, sans doublon', async () => {
  const c2 = await browser.newContext({ viewport: { width: 1280, height: 900 } }); const p2 = await c2.newPage(); const errs2 = []; p2.on('pageerror', e => errs2.push(e.message));
  await p2.clock.setFixedTime(new Date('2026-12-10T10:00:00'));
  await p2.goto(BASE); await p2.waitForFunction(() => window.__classeurReady === true);
  await p2.evaluate(async () => { const D = await import('./js/demo.js'); await D.loadDemo(); }); await p2.waitForTimeout(500);
  const parsed = await p2.evaluate(async () => { const R = await import('./js/proposer.js'); return R.parseSommaire('SOMMAIRE\nChapitre 3 : Le millier ....... 42-45\n12 Comparer, ranger p. 46\nMesurer des longueurs 50\n—\n'); });
  eq(JSON.stringify(parsed), JSON.stringify([{ n: '3', title: 'Le millier', pages: '42-45' }, { n: '12', title: 'Comparer, ranger', pages: '46' }, { n: '', title: 'Mesurer des longueurs', pages: '50' }]), 'lecture du sommaire');
  await p2.evaluate(() => { location.hash = '#/manuels'; }); await p2.waitForTimeout(400);
  await p2.getByTestId('manual-open').first().click(); await p2.waitForTimeout(300);
  assert(await p2.getByTestId('sommaire-photo').isVisible(), 'photo du sommaire proposée');
  await p2.getByTestId('sommaire-type').click(); await p2.waitForTimeout(200);
  await p2.getByTestId('sommaire-text').fill('1 Nombres jusqu’à 1 000 p. 10\n2 Addition posée p. 20\n3 Les fractions p. 30');
  await p2.getByTestId('sommaire-add').click(); await p2.waitForTimeout(400);
  eq(await p2.getByTestId('chapter-row').count(), 3, 'trois chapitres');
  assert(await p2.getByTestId('chapter-notion').first().inputValue() !== '', 'chapitre 1 relié automatiquement à sa notion');
  eq(await p2.getByTestId('chapter-notion').nth(2).inputValue(), '', 'chapitre sans notion : à choisir');
  await p2.getByTestId('chapter-done').first().check(); await p2.waitForTimeout(300);
  await p2.evaluate(() => { location.hash = '#/progressions'; }); await p2.waitForTimeout(400);
  await p2.getByTestId('propose-period').click(); await p2.waitForTimeout(300);
  assert((await p2.getByTestId('prop-stats').innerText()).includes('semaine'), 'semaines et jours de classe');
  assert(await p2.getByTestId('prop-row').count() >= 1, 'notions proposées depuis les programmes');
  await p2.getByTestId('prop-src-manuel').check(); await p2.waitForTimeout(300);
  const titles = await p2.getByTestId('prop-title').evaluateAll(xs => xs.map(x => x.value));
  assert(titles[0] === 'Addition posée' && !titles.includes('Nombres jusqu’à 1 000'), `ordre du manuel à partir du premier chapitre pas fait : ${titles}`);
  await p2.getByTestId('prop-title').first().fill('Addition posée avec retenue');
  await p2.getByTestId('prop-include').last().uncheck();
  await p2.getByTestId('prop-apply').click(); await p2.waitForTimeout(500);
  const rows = await p2.evaluate(async () => { const s = await import('./js/store.js'); const m = await import('./js/model.js'); const c = m.currentClass(); const per = m.periodsOf(s.get(c.yearId))[2];
    return s.all('progression').filter(x => x.classId === c.id && x.periodId === per.id).flatMap(x => x.rows.map(r => r.title)); });
  assert(rows.includes('Addition posée avec retenue') && !rows.includes('Les fractions'), `lignes validées : ${rows}`);
  await p2.getByTestId('propose-period').click(); await p2.waitForTimeout(300);
  await p2.getByTestId('prop-apply').click(); await p2.waitForTimeout(500);
  const rows2 = await p2.evaluate(async () => { const s = await import('./js/store.js'); const m = await import('./js/model.js'); const c = m.currentClass(); const per = m.periodsOf(s.get(c.yearId))[2];
    return s.all('progression').filter(x => x.classId === c.id && x.periodId === per.id).flatMap(x => x.rows.map(r => r.notionIds.join(','))).filter(Boolean); });
  eq(rows2.length, new Set(rows2).size, 'pas de notion en double');
  await c2.close();
  eq(errs2.length, 0, errs2.join(' | '));
});

await test('Aucune erreur dans la console', async () => { eq(errors.length, 0, errors.join(' | ')); });
await browser.close();
writeFileSync(`${OUT}resultats-livrets.txt`, results.join('\n'));
console.log(`\n${passed} réussi(s), ${failed} échec(s)`);
process.exit(failed ? 1 : 0);
