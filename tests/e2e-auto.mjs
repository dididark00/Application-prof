// Automatismes du quotidien (v0.28) : révisions espacées, anniversaires, séance projetée phase par phase,
// groupes de besoin depuis une évaluation, ambiance sonore, bilan de l'année, préparer la semaine. Données fictives uniquement.
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
const BASE = process.env.BASE || 'http://localhost:8080/';
const OUT = new URL('./out/', import.meta.url).pathname; mkdirSync(OUT, { recursive: true });
let passed = 0, failed = 0;
const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const ctx = await browser.newContext({ locale: 'fr-FR', viewport: { width: 1280, height: 900 }, bypassCSP: true });
const page = await ctx.newPage();
const errors = []; page.on('pageerror', e => errors.push(e.message)); page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
async function test(name, fn) { try { await fn(); passed++; console.log(`✔ ${name}`); } catch (e) { failed++; console.log(`✘ ${name}\n   `, e.message); try { await page.screenshot({ path: `${OUT}echec-auto-${failed}.png` }); } catch { /* */ } } }
const assert = (c, m) => { if (!c) throw new Error(m); };
const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${m} — attendu ${JSON.stringify(b)}, obtenu ${JSON.stringify(a)}`); };
const go = async (hash) => { await page.evaluate(h => { location.hash = h; }, hash); await page.waitForTimeout(450); };
const S = (body, arg) => page.evaluate(new Function('arg', `return (async () => { const store = await import('./js/store.js'); const model = await import('./js/model.js'); ${body} })()`), arg);

await page.goto(BASE); await page.waitForFunction(() => window.__classeurReady === true);
await page.evaluate(async () => (await import('./js/demo.js')).loadDemo()); await page.waitForTimeout(400);

await test('Révisions espacées : J+1 et J+7 au jour de classe, projetées, puis marquées révisées (rien les jours sans classe)', async () => {
  // Jour de classe de référence : aujourd'hui s'il y a classe, sinon le prochain (week-end, vacances, jour de la binôme).
  const ids = await S(`const Q = await import('./js/quotidien.js'); const PL = await import('./js/planning.js'); const cls = model.currentClass(); const t = model.todayIso();
    let D = t; for (let i = 0; i < 40 && !(PL.isSchoolDay(cls, D).ok && PL.isMyDay(cls, D)); i++) D = model.addDays(D, 1);
    const prev = Q.prevClassDay(cls, D);
    const a = await store.create('occurrence', { classId: cls.id, date: prev, start: '09:00', end: '09:45', subject: 'Mathématiques', status: 'faite', snapshot: { title: 'Révision test hier', objective: 'x' } });
    const b = await store.create('occurrence', { classId: cls.id, date: model.addDays(D, -7), start: '10:00', end: '10:45', subject: 'Français', status: 'faite', snapshot: { title: 'Révision test semaine' } });
    const c = await store.create('occurrence', { classId: cls.id, date: model.addDays(D, -75), start: '10:00', end: '10:45', subject: 'Français', status: 'faite', snapshot: { title: 'Hors palier' } });
    const due = Q.revisionsDue(cls, D); return { a: a.id, D, today: t, due: due.map(r => r.title), k: due.find(r => r.title === 'Révision test hier')?.step.k };`);
  assert(ids.due.includes('Révision test hier') && ids.due.includes('Révision test semaine') && !ids.due.includes('Hors palier'), `paliers : ${ids.due}`);
  eq(ids.due.filter(x => x === 'Révision test hier').length, 1, 'une seule fois, au palier le plus avancé');
  await go('#/ma-journee'); await go('#/');
  if (ids.today === ids.D) {
    const card = page.getByTestId('today-revisions'); await card.waitFor();
    assert(await card.getByTestId('rev-item').count() >= 2, 'éléments à réviser');
    await page.getByTestId('rev-project').click(); await page.waitForTimeout(250);
  } else {
    eq(await page.getByTestId('today-revisions').count(), 0, 'rien un jour sans classe');
    await page.evaluate(async (D) => { const Q = await import('./js/quotidien.js'); const R = await import('./js/pages/rappels.js'); const M = await import('./js/model.js'); R.showRevisions(Q.revisionsDue(M.currentClass(), D)); }, ids.D);
    await page.waitForTimeout(250);
  }
  assert(await page.getByTestId('rev-overlay').isVisible(), 'écran de révision');
  assert((await page.getByTestId('rev-overlay').innerText()).includes('Révision test hier'), 'titre projeté');
  await page.screenshot({ path: `${OUT}auto-revisions.png` });
  await page.keyboard.press('Escape'); await page.waitForTimeout(150);
  eq(await page.getByTestId('rev-overlay').count(), 0, 'Échap ferme');
  if (ids.today === ids.D) {
    await page.getByTestId('today-revisions').getByTestId('rev-item').filter({ hasText: 'Révision test hier' }).getByTestId('rev-done').click(); await page.waitForTimeout(350);
  } else {
    await page.evaluate(async (D) => { const Q = await import('./js/quotidien.js'); const M = await import('./js/model.js'); await Q.markRevised(Q.revisionsDue(M.currentClass(), D).filter(r => r.title === 'Révision test hier'), D); }, ids.D);
    await page.waitForTimeout(300);
  }
  const after = await S(`return store.get(arg).revisions`, ids.a);
  assert(after && after[ids.k], 'palier noté');
  const left = await page.evaluate(async (D) => { const Q = await import('./js/quotidien.js'); const M = await import('./js/model.js'); return Q.revisionsDue(M.currentClass(), D).map(r => r.title); }, ids.D);
  assert(!left.includes('Révision test hier'), 'ne revient plus à ce palier');
  await S(`await store.setSettings({ revisions: { off: true } });`);
  eq(await page.evaluate(async (D) => { const Q = await import('./js/quotidien.js'); const M = await import('./js/model.js'); return Q.revisionsDue(M.currentClass(), D).length; }, ids.D), 0, 'désactivable');
  await S(`await store.setSettings({ revisions: { off: false } });`);
});

await test('Anniversaire du jour : carte sur « Aujourd’hui » et écran « Joyeux anniversaire / Happy birthday »', async () => {
  const name = await S(`const cls = model.currentClass(); const t = model.todayIso(); const s = model.studentsOfClass(cls.id, { date: t })[0].student;
    await store.update(s.id, { birthDate: '2018-' + t.slice(5) }, 'test'); return s.firstName;`);
  await go('#/ma-journee'); await go('#/');
  const card = page.getByTestId('today-birthdays'); await card.waitFor();
  assert((await card.innerText()).includes(name), 'prénom affiché');
  await page.getByTestId('bday-project').click(); await page.waitForTimeout(300);
  const txt = await page.getByTestId('bday-overlay').innerText();
  assert(txt.includes(`Joyeux anniversaire ${name}`) && txt.includes(`Happy birthday ${name}`), 'français et anglais');
  await page.screenshot({ path: `${OUT}auto-anniversaire.png` });
  await page.getByTestId('bday-overlay-close').click(); await page.waitForTimeout(150);
  eq(await page.getByTestId('bday-overlay').count(), 0, 'Fermer');
});

await test('Lancer la séance : phases projetées, consigne, minuteur, notes, navigation au clavier', async () => {
  const id = await S(`const cls = model.currentClass(); const s = await store.create('session', { classId: cls.id, title: 'Séance projetée test', subject: 'Mathématiques', phases: [
    { id: 'p1', kind: 'rappel', title: 'Calcul mental', duration: 1, consigne: 'Écris le résultat sur ton ardoise.', enseignant: 'Je dicte 10 calculs.' },
    { id: 'p2', kind: 'recherche', title: 'Le problème', duration: 2, consigne: 'Cherche seul, puis compare avec ton voisin.' },
    { id: 'p3', kind: 'bilan', title: 'Bilan', duration: null, question: 'Qu’avons-nous appris ?' }] }); return s.id;`);
  await go(`#/seance/${id}`);
  await page.getByTestId('session-live').click(); await page.waitForTimeout(300);
  eq(await page.getByTestId('live-title').innerText(), 'Calcul mental', 'phase 1');
  assert((await page.getByTestId('live-consigne').innerText()).includes('ardoise'), 'consigne');
  eq(await page.getByTestId('live-time').innerText(), '1:00', 'minuteur de la phase');
  await page.getByTestId('live-timer-toggle').click(); await page.waitForTimeout(1300);
  assert((await page.getByTestId('live-time').innerText()) !== '1:00', 'le minuteur tourne');
  await page.getByTestId('live-notes-toggle').click(); await page.waitForTimeout(100);
  assert((await page.getByTestId('live-notes').innerText()).includes('10 calculs'), 'mes notes');
  await page.screenshot({ path: `${OUT}auto-seance-projetee.png` });
  await page.getByTestId('live-next').click(); await page.waitForTimeout(100);
  eq(await page.getByTestId('live-step').innerText(), 'Phase 2 / 3', 'suivante');
  eq(await page.getByTestId('live-time').innerText(), '2:00', 'minuteur remis à la durée de la phase');
  await page.keyboard.press('ArrowRight'); await page.waitForTimeout(100);
  eq(await page.getByTestId('live-title').innerText(), 'Bilan', 'flèche droite');
  assert((await page.getByTestId('live-consigne').innerText()).includes('appris'), 'question de bilan');
  await page.keyboard.press('ArrowLeft'); await page.waitForTimeout(100);
  eq(await page.getByTestId('live-step').innerText(), 'Phase 2 / 3', 'flèche gauche');
  await page.keyboard.press('Escape'); await page.waitForTimeout(150);
  eq(await page.getByTestId('live-overlay').count(), 0, 'Échap ferme');
});

await test('Évaluation : groupes de besoin proposés puis créés', async () => {
  const ev = await S(`const cls = model.currentClass(); const t = model.todayIso(); const st = model.studentsOfClass(cls.id, { date: t }).map(x => x.student.id);
    const lv = ['NA', 'ECA', 'A', 'D']; const results = {}; st.forEach((id, i) => { results[id] = { items: { i1: { level: lv[i % 4] }, i2: { level: lv[(i + 1) % 4] } } }; });
    const e = await store.create('evaluation', { classId: cls.id, title: 'Éval groupes test', date: t, subject: 'Mathématiques', mode: 'maîtrise', items: [{ id: 'i1', label: 'Additions' }, { id: 'i2', label: 'Soustractions' }], results });
    return { id: e.id, n: st.length };`);
  await go(`#/evaluations/${ev.id}`);
  await page.getByTestId('ev-groups').click(); await page.waitForTimeout(250);
  const g = await page.getByTestId('ev-group').count(); assert(g >= 2, `groupes proposés : ${g}`);
  await page.getByTestId('ev-groups-item').selectOption('i1'); await page.waitForTimeout(150);
  eq(await page.getByTestId('ev-group').count(), Math.min(4, ev.n), 'un groupe par niveau sur l’item');
  await page.getByTestId('ev-groups-save').click(); await page.waitForTimeout(400);
  const set = await S(`return store.all('groupset').find(s => s.evaluationId === arg)`, ev.id);
  assert(set && set.kind === 'groupes de besoin', 'ensemble créé');
  eq(set.groups.reduce((a, x) => a + x.memberIds.length, 0), ev.n, 'chaque élève dans un groupe');
  assert(set.groups.every(x => x.activity), 'remédiation proposée');
});

await test('Ambiance sonore : choisie dans le timer, s’arrête avec le timer', async () => {
  await page.evaluate(async () => { const T = await import('./js/timer.js'); T.open(); });
  await page.waitForTimeout(200);
  await page.getByTestId('timer-ambiance').selectOption('pluie'); await page.waitForTimeout(300);
  eq(await page.evaluate(async () => (await import('./js/ambiance.js')).current()), 'pluie', 'pluie en cours');
  await page.getByTestId('timer-ambiance').selectOption('foret'); await page.waitForTimeout(200);
  eq(await page.evaluate(async () => (await import('./js/ambiance.js')).current()), 'foret', 'changement');
  await page.evaluate(async () => { const T = await import('./js/timer.js'); T.setDuration(5); T.start(); });
  await page.waitForTimeout(6500);
  eq(await page.evaluate(async () => (await import('./js/ambiance.js')).current()), '', 'arrêtée à la fin du timer');
  await page.evaluate(async () => { const T = await import('./js/timer.js'); T.set({ open: false }); });
});

await test('Bilan de l’année : parties au choix, notes personnelles, impression', async () => {
  await go('#/bilan-annee');
  const pv = page.getByTestId('ba-preview'); await pv.waitFor();
  for (const k of ['seances', 'sequences', 'notions', 'evaluations']) assert(await pv.getByTestId(`ba-${k}`).count() === 1, `partie ${k}`);
  await page.getByTestId('ba-part-evaluations').uncheck(); await page.waitForTimeout(300);
  eq(await page.getByTestId('ba-evaluations').count(), 0, 'partie retirée');
  await page.getByTestId('ba-notes-input').fill('Une année riche.'); await page.getByTestId('ba-notes-input').blur(); await page.waitForTimeout(300);
  await go('#/ma-journee'); await go('#/bilan-annee');
  assert((await page.getByTestId('ba-notes').innerText()).includes('Une année riche.'), 'notes gardées');
  await page.screenshot({ path: `${OUT}auto-bilan-annee.png` });
  await page.getByTestId('ba-part-evaluations').check(); await page.waitForTimeout(200);
  assert(await page.getByTestId('ba-print').isVisible(), 'bouton imprimer');
});

await test('Préparer la semaine : une proposition par créneau vide, tout préparer d’un coup, Annuler défait', async () => {
  const w = await page.evaluate(async () => { const M = await import('./js/model.js'); const W = await import('./js/pages/semaine.js'); const cls = M.currentClass();
    let mon = W.defaultMonday(); for (let i = 0; i < 10; i++) { const r = W.weekPlan(cls, mon); if (r.items.length >= 2) return { mon, n: r.items.length, kinds: r.items.map(x => x.kind) }; mon = M.addDays(mon, 7); } return null; });
  assert(w, 'une semaine avec des créneaux vides');
  await go(`#/preparer-semaine?w=${w.mon}`);
  eq(await page.getByTestId('ws-item').count(), w.n, 'créneaux listés');
  await page.screenshot({ path: `${OUT}auto-preparer-semaine.png` });
  await page.getByTestId('ws-item').first().locator('input[type=checkbox]').uncheck(); await page.waitForTimeout(250);
  const before = await S(`return store.all('session').length`);
  await page.getByTestId('ws-prepare-all').click(); await page.waitForTimeout(600);
  eq(await page.getByTestId('ws-item').count(), 1, 'reste le créneau décoché');
  const created = await S(`return store.all('session').length - arg`, before);
  eq(created, w.kinds.slice(1).filter(k => k !== 'existing').length, 'fiches créées pour les créneaux sans séance prête');
  await S(`await store.undo();`); await page.waitForTimeout(300); await go('#/ma-journee'); await go(`#/preparer-semaine?w=${w.mon}`);
  eq(await page.getByTestId('ws-item').count(), w.n, 'Annuler défait tout');
});

await test('Nouvelle fiche : on choisit la discipline, qui donne le bon modèle (modifiable ensuite)', async () => {
  await go('#/preparations');
  await page.getByTestId('new-session').click(); await page.waitForTimeout(250);
  const pick = page.getByTestId('subject-pick'); await pick.waitFor();
  assert((await pick.locator('[data-subject="Langues vivantes"]').innerText()).toLowerCase().includes('langues vivantes'), 'modèle annoncé pour l’anglais');
  await page.screenshot({ path: `${OUT}auto-choix-discipline.png` });
  await pick.locator('[data-subject="Langues vivantes"]').click(); await page.waitForTimeout(500);
  assert(/#\/seance\//.test(await page.evaluate(() => location.hash)), 'fiche ouverte');
  eq(await page.getByTestId('f-model').inputValue(), 'lve', 'modèle langues vivantes par défaut');
  eq(await page.getByTestId('f-subject').inputValue(), 'Langues vivantes', 'discipline remplie');
  await page.getByTestId('f-model').selectOption('classique'); await page.waitForTimeout(300);
  eq(await page.getByTestId('f-model').inputValue(), 'classique', 'modifiable ensuite');
  await go('#/preparations');
  await page.getByTestId('new-session').click(); await page.waitForTimeout(250);
  await pick.locator('[data-subject="Arts plastiques"]').click(); await page.waitForTimeout(500);
  const ph = await S(`return store.get(location.hash.split('/').pop()).phases.map(p => p.title)`);
  assert(ph.length && ph.some(x => /pratique/i.test(x || '')), `déroulé d’arts : ${ph}`);
  await go('#/preparations'); const n = await S(`return store.all('session').length`);
  await page.getByTestId('new-session').click(); await page.waitForTimeout(250);
  await page.keyboard.press('Escape'); await page.waitForTimeout(250);
  eq(await S(`return store.all('session').length`), n, 'fermer ne crée rien');
});

await test('Trames par activité : choisie à la création, changée sur la fiche, points de vigilance', async () => {
  await go('#/preparations');
  await page.getByTestId('new-session').click(); await page.waitForTimeout(250);
  const fr = page.locator('[data-testid=subject-pick] .subj-tile').filter({ has: page.locator('[data-subject="Français"]') });
  eq(await fr.getByTestId('subject-trame').count(), 5, 'cinq trames en français');
  await fr.locator('[data-trame="fr-lecture"]').click(); await page.waitForTimeout(500);
  let s = await S(`return store.get(location.hash.split('/').pop())`);
  eq(s.trameId, 'fr-lecture', 'trame gardée'); eq(s.phases[0].title, 'Mise en projet', 'phases de lecture');
  assert((await page.getByTestId('vigilance').innerText()).includes('implicite'), 'points de vigilance');
  await S(`const s = store.get(arg); await store.update(s.id, { phases: s.phases.map((p, i) => i === 1 ? { ...p, consigne: 'GARDE-MOI' } : p) });`, s.id);
  await page.getByTestId('trame-select').selectOption('fr-oral'); await page.waitForTimeout(400);
  s = await S(`return store.get(arg)`, s.id);
  eq(s.phases[1].title, 'Préparation', 'phases renommées'); eq(s.phases[1].consigne, 'GARDE-MOI', 'contenu gardé');
  const maths = await page.evaluate(async () => { const P = await import('./js/pedago.js'); return [P.phasesFor('Mathématiques')[0].title, P.phasesFor('Mathématiques', 'maths')[0].title]; });
  eq(maths, ['', 'Rappel / calcul mental si pertinent'], 'maths : phases habituelles par défaut, trame sur demande');
});

await test('Impression : tableau par discipline (5 colonnes) ou sans tableau, pour toutes les fiches, choix retenu', async () => {
  const id = await S(`const cls = model.currentClass(); const S2 = await import('./js/pages/seance.js');
    const s = await store.create('session', { ...S2.sessionData(cls, { subject: 'Mathématiques', trameId: 'maths' }), title: 'Fiche trame test', objective: 'OBJ-TRAME' });
    const ph = s.phases.map((p, i) => i === 1 ? { ...p, modalite: 'binômes', consigne: 'Cherchez', criteres: 'CRIT-1', differenciation: 'REM-1', duration: 15 } : p);
    await store.update(s.id, { phases: ph, socle: 'D1' }); await store.setSettings({ ficheExport: null, ficheExportLve: null }); return s.id;`);
  await page.evaluate(() => { window.print = () => { window.__p = document.getElementById('print-root').textContent; window.__t = document.querySelectorAll('#print-root table').length; window.__h = [...document.querySelectorAll('#print-root .tr-deroule th')].map(x => x.textContent); window.__ph = document.querySelectorAll('#print-root tr[class^="ph-"]').length; }; });
  await go(`#/seance/${id}`); await page.getByTestId('print-session').click();
  await page.getByTestId('layout-trame').click(); await page.getByTestId('print-session-go').click(); await page.waitForTimeout(250);
  const r = await page.evaluate(() => ({ t: window.__p, h: window.__h, ph: window.__ph }));
  eq(r.ph, 6, 'phases repérées (couleur de la matière)');
  eq(r.h, ['Situation / phase et durée', 'Organisation spatiale / modalités', 'Consignes / activité', 'Critères de réussite', 'Remédiations / différenciation'], 'colonnes');
  for (const x of ['OBJ-TRAME', 'CRIT-1', 'REM-1', 'binômes', 'Recherche — 15 min', 'Points de vigilance', 'Domaine du socle', 'D1', 'Bilan : acquis']) assert(r.t.includes(x), `contient ${x}`);
  eq(await S(`return store.getSettings().ficheExport.layout`), 'trame', 'retenu');
  // fiche d'anglais : le choix tableau / sans tableau existe aussi
  const lve = await S(`const cls = model.currentClass(); const S2 = await import('./js/pages/seance.js'); const s = await store.create('session', { ...S2.sessionData(cls, { subject: 'Langues vivantes', trameId: 'anglais' }), title: 'Pets', theme: 'THEME-PETS' }); return s.id;`);
  await go(`#/seance/${lve}`); await page.getByTestId('print-session').click();
  await page.getByTestId('layout-blocs').click(); await page.getByTestId('print-session-go').click(); await page.waitForTimeout(250);
  let q = await page.evaluate(() => ({ t: window.__p, n: window.__t }));
  eq(q.n, 0, 'anglais sans tableau'); assert(q.t.includes('THEME-PETS') && q.t.includes('Écouter, répéter, mémoriser'), 'contenu et capacités de la trame');
  await page.getByTestId('print-session').click();
  assert(await page.getByTestId('layout-blocs').evaluate(b => b.classList.contains('on')), 'choix retenu (anglais)');
  await page.getByTestId('layout-tableau').click(); await page.getByTestId('print-session-go').click(); await page.waitForTimeout(250);
  q = await page.evaluate(() => ({ n: window.__t })); assert(q.n > 0, 'anglais en tableau');
  await S(`await store.setSettings({ ficheExport: null, ficheExportLve: null })`);
});

await test('Séquence type : 6 séances créées d’après la trame, avec les évaluations', async () => {
  const id = await S(`const cls = model.currentClass(); const q = await store.create('sequence', { classId: cls.id, title: 'Danse test', subject: 'EPS', levels: [] }); return q.id;`);
  await go(`#/sequence/${id}`);
  await page.getByTestId('seq-trame').click(); await page.waitForTimeout(200);
  await page.getByTestId('seq-trame-select').selectOption('danse'); await page.waitForTimeout(100);
  assert((await page.getByTestId('seq-trame-preview').innerText()).includes('Composer'), 'aperçu');
  await page.getByTestId('seq-trame-go').click(); await page.waitForTimeout(400);
  const ss = await S(`const P = await import('./js/pedago.js'); return P.sessionsOfSequence(arg).map(x => ({ t: x.title, tr: x.trameId, ev: x.evaluation || '', p: x.phases[0].title }))`, id);
  eq(ss.map(x => x.t), ['Explorer', 'Varier', 'Structurer', 'Composer', 'Répéter', 'Présenter'], 'objectifs des séances');
  assert(ss.every(x => x.tr === 'danse' && x.p === 'Mise en disponibilité'), 'phases de danse');
  eq([ss[0].ev, ss[2].ev, ss[5].ev], ['Évaluation diagnostique', 'Évaluation formative', 'Évaluation sommative'], 'évaluations');
});

await test('Pas d’erreur dans la console', async () => { eq(errors.filter(e => !/favicon|Failed to load resource/.test(e)), [], 'erreurs'); });
console.log(`\n${passed} réussi(s), ${failed} échec(s)`);
await browser.close();
process.exit(failed ? 1 : 0);
