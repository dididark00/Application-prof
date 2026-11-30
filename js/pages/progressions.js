// Progression de période (modèle « Progression période » de l’enseignante) : suivi semaine par semaine
// de l'avancement réel, distinct de la programmation validée, avec bilan de période.
import { bulkDelete } from '../bulk.js';
import * as store from '../store.js';
import * as model from '../model.js';
import * as P from '../pedago.js';
import { h, icon, toast, modal, field, formData, confirmDialog, badge, emptyState } from '../ui.js';
import { pageHeader, subTabs, needClass } from '../components.js';
import { bound, iconBtn } from '../forms.js';
import { sectionFields, ownerBadge, ownerSelect } from '../pedago-ui.js';
import { printDocument } from '../print.js';
import * as PR from '../proposer.js';

let selPeriod = null;
let rerender = () => {};

export function render({ params, rerender: rr }) {
  rerender = rr;
  if (params[0]) return detail(params[0]);
  const cls = model.currentClass();
  const missing = needClass();
  if (missing) return h('div', { class: 'page' }, pageHeader('Progressions'), subTabs(), missing);
  const year = store.get(cls.yearId);
  const periods = model.periodsOf(year);
  const cur = model.periodOfDate(year, model.todayIso()) || periods.find(p => p.start > model.todayIso()) || periods[0];
  const per = periods.find(p => p.id === selPeriod) || cur;
  const list = per ? P.ofClass('progression', cls.id).filter(x => x.periodId === per.id) : [];
  return h('div', { class: 'page' },
    pageHeader('Progressions de période', { favKey: 'preparer/progressions', subtitle: `${cls.name} · suivi de l’avancement réel, semaine par semaine`,
      actions: per ? [h('button', { class: 'btn btn-primary', type: 'button', 'data-testid': 'propose-period', onclick: () => proposeDialog(cls, periods, cur) }, '✦ Proposer la période suivante'),
        h('button', { class: 'btn', type: 'button', 'data-testid': 'new-progression', onclick: () => newDialog(cls, per) }, icon('plus', 16), 'Nouvelle progression'),
        h('button', { class: 'btn', type: 'button', 'data-testid': 'bulk-open', onclick: () => { const all = P.ofClass('progression', cls.id); const yp = model.periodsOf(store.get(cls.yearId)); bulkDelete({ title: 'Supprimer des progressions (toutes périodes)', items: all.sort((a, b) => yp.findIndex(x => x.id === a.periodId) - yp.findIndex(x => x.id === b.periodId)).map(pr => ({ id: pr.id, group: `Période ${yp.findIndex(x => x.id === pr.periodId) + 1}`, label: `${pr.subject}${pr.subdomain ? ' — ' + pr.subdomain : ''}`, detail: `${(pr.rows || []).length} ligne(s)` })) }); } }, icon('trash', 16), 'Supprimer…')] : [] }),
    subTabs(),
    periods.length ? h('div', { class: 'seg', role: 'group', 'aria-label': 'Période' }, periods.map((p, i) => h('button', { type: 'button', class: per && p.id === per.id ? 'on' : '', onclick: () => { selPeriod = p.id; rerender(); } }, `P${i + 1}`))) : null,
    per ? h('p', { class: 'muted' }, `Du ${model.frDate(per.start)} au ${model.frDate(per.end)} · ${model.weeksOfPeriod(per).length} semaine(s)`) : emptyState('Aucune période', 'Définissez les périodes de l’année dans Réglages.'),
    list.length ? h('div', { class: 'dash' }, list.map(pr => {
      const counts = {}; for (const r of pr.rows || []) counts[r.status || 'À venir'] = (counts[r.status || 'À venir'] || 0) + 1;
      return h('a', { class: 'card card-link', href: `#/progression/${pr.id}` },
        h('h2', {}, pr.subject, pr.subdomain ? ` — ${pr.subdomain}` : '', ' ', badge(pr.level || '', 'muted'), ownerBadge(pr.owner, cls)),
        h('p', {}, `${(pr.rows || []).length} ligne(s)`), h('div', { class: 'tags' }, Object.entries(counts).map(([k, v]) => badge(`${k} : ${v}`, P.PROG_STATUS_KIND[k]))));
    })) : per ? emptyState('Aucune progression pour cette période') : null);
}

function newDialog(cls, per) {
  const progs = P.ofClass('programmation', cls.id);
  const form = h('form', { class: 'form', onsubmit: (e) => e.preventDefault() },
    h('div', { class: 'grid-2' },
      field('Discipline', h('select', { name: 'subject' }, model.subjects().map(s => h('option', { value: s }, s)))),
      field('Niveau', h('select', { name: 'level' }, (cls.levels || []).map(l => h('option', { value: l }, l))))),
    field('Sous-domaine (facultatif)', h('input', { name: 'subdomain' })),
    field('Colonnes « fil rouge » supplémentaires (séparées par des virgules)', h('input', { name: 'extra', placeholder: 'ex. Calcul mental, Résolution de problèmes' })),
    field('Répartition', h('select', { name: 'owner' }, h('option', { value: '' }, '—'), model.owners(cls).map(([v, l]) => h('option', { value: v }, l)))),
    h('label', { class: 'inline' }, h('input', { type: 'checkbox', name: 'prefill', checked: true }), 'Préremplir avec les séquences prévues sur cette période'));
  modal({ title: 'Nouvelle progression', body: form, actions: [{ label: 'Annuler' }, { label: 'Créer', primary: true, onClick: async () => {
    const d = formData(form);
    const prog = progs.find(x => x.subject === d.subject && x.level === d.level);
    const seqs = d.prefill ? P.ofClass('sequence', cls.id).filter(s => s.periodId === per.id && s.subject === d.subject && (!s.levels?.length || s.levels.includes(d.level)))
      .sort((a, b) => (Number(a.number) || 0) - (Number(b.number) || 0)) : [];
    const rows = seqs.map((s, i) => ({ id: store.uid(), week: Math.min(i + 1, model.weeksOfPeriod(per).length), sequenceId: s.id, title: '', objective: s.objectifGeneral || '', support: '', status: 'À venir', adjustments: '', extra: {}, notionIds: [] }));
    const pr = await store.create('progression', { classId: cls.id, subject: d.subject, level: d.level, subdomain: d.subdomain, periodId: per.id, programmationId: prog?.id || null, owner: d.owner || prog?.owner || '',
      extraColumns: d.extra.split(',').map(x => x.trim()).filter(Boolean), rows }, `Progression ${d.subject} créée`);
    location.hash = `#/progression/${pr.id}`;
  } }] });
}

function rowsUpdate(prId, fn, label, quiet = true) {
  const pr = store.get(prId);
  return store.update(prId, { rows: fn(structuredClone(pr.rows || [])) }, label, { quiet });
}

function detail(id) {
  const pr = store.get(id);
  if (!pr || pr.deletedAt) return h('div', { class: 'page' }, pageHeader('Progression introuvable'), h('a', { href: '#/progressions' }, '← Progressions'));
  const cls = store.get(pr.classId); const year = store.get(cls.yearId);
  const periods = model.periodsOf(year);
  const pi = periods.findIndex(p => p.id === pr.periodId); const per = periods[pi];
  const weeks = model.weeksOfPeriod(per);
  const prog = pr.programmationId ? store.get(pr.programmationId) : null;
  const extras = pr.extraColumns || [];
  const rows = pr.rows || [];

  const rowEl = (r) => {
    const sug = P.suggestedStatus(r);
    const link = r.sessionId ? store.get(r.sessionId) : null;
    const seq = r.sequenceId ? store.get(r.sequenceId) : null;
    return h('tr', { 'data-testid': 'prog-row' },
      h('td', {}, h('button', { class: 'linklike', type: 'button', onclick: () => rowDialog(pr, r, weeks) },
        seq ? P.sequenceTitle(seq) : null, link ? h('div', {}, P.sessionTitle(link)) : null, r.title ? h('div', {}, r.title) : null, !seq && !link && !r.title ? h('span', { class: 'muted' }, '[n° et titre]') : null)),
      h('td', {}, bound({ type: 'textarea', compact: true, value: r.objective, placeholder: 'objectif précis', onSave: (v) => rowsUpdate(pr.id, rs => rs.map(x => x.id === r.id ? { ...x, objective: v } : x), 'Objectif') })),
      h('td', {}, bound({ type: 'textarea', compact: true, value: r.support, placeholder: 'manuel et pages vérifiées', onSave: (v) => rowsUpdate(pr.id, rs => rs.map(x => x.id === r.id ? { ...x, support: v } : x), 'Support') })),
      extras.map(c => h('td', {}, bound({ type: 'textarea', compact: true, value: r.extra?.[c], onSave: (v) => rowsUpdate(pr.id, rs => rs.map(x => x.id === r.id ? { ...x, extra: { ...(x.extra || {}), [c]: v } } : x), c) }))),
      h('td', {}, bound({ type: 'select', value: r.status || 'À venir', options: P.PROG_STATUSES, testid: 'row-status', onSave: (v) => rowsUpdate(pr.id, rs => rs.map(x => x.id === r.id ? { ...x, status: v } : x), `Statut : ${v}`, false) }),
        sug ? h('div', { class: 'muted small' }, `Journal : ${sug.done}/${sug.total} faite(s)`, (sug.done || sug.partial) && sug.status !== (r.status || 'À venir')
          ? h('button', { class: 'btn btn-link small', type: 'button', 'data-testid': 'apply-status', onclick: () => rowsUpdate(pr.id, rs => rs.map(x => x.id === r.id ? { ...x, status: sug.status } : x), `Statut : ${sug.status}`, false) }, `→ ${sug.status}`) : null) : null),
      h('td', {}, bound({ type: 'textarea', compact: true, value: r.adjustments, onSave: (v) => rowsUpdate(pr.id, rs => rs.map(x => x.id === r.id ? { ...x, adjustments: v } : x), 'Ajustements') })),
      h('td', { class: 'row-actions' }, iconBtn('edit', 'Liens et semaine', () => rowDialog(pr, r, weeks)),
        iconBtn('trash', 'Supprimer la ligne', async () => { await rowsUpdate(pr.id, rs => rs.filter(x => x.id !== r.id), 'Ligne supprimée', false); toast('Ligne supprimée', { action: 'Annuler', onAction: () => store.undo() }); })));
  };

  const notions = prog ? P.notionsOf(prog.id).filter(n => n.periodId === pr.periodId) : [];
  const ns = notions.map(n => ({ n, st: P.notionStatus(n) }));
  const reported = store.all('occurrence').filter(o => o.status === 'reportée' && o.date >= per.start && o.date <= per.end && store.get(o.sessionId)?.subject === pr.subject && o.classId === pr.classId);

  return h('div', { class: 'page' },
    h('p', {}, h('a', { href: '#/progressions', class: 'back' }, '← Progressions')),
    pageHeader(`Progression P${pi + 1} — ${pr.subject}`, { subtitle: `${cls.name} · ${pr.level} · du ${model.frDate(per.start)} au ${model.frDate(per.end)}`,
      actions: [
        h('button', { class: 'btn', type: 'button', 'data-testid': 'print-progression', onclick: () => printDocument(printProgression(pr), { orientation: 'landscape' }) }, icon('print', 16), 'Imprimer'),
        h('button', { class: 'btn btn-ghost-danger', type: 'button', 'aria-label': 'Mettre à la corbeille', onclick: async () => {
          if (!await confirmDialog('Mettre la progression à la corbeille ?', 'Vous pourrez la restaurer depuis Réglages › Corbeille.', { confirmLabel: 'Mettre à la corbeille', danger: true })) return;
          await store.remove(pr.id, 'Progression mise à la corbeille'); location.hash = '#/progressions';
        } }, icon('trash', 16))] }),
    h('section', { class: 'card' }, h('div', { class: 'grid-3' },
      bound({ label: 'Sous-domaine', type: 'text', value: pr.subdomain, suggestions: model.subjectDomains(pr.subject), onSave: (v) => store.update(pr.id, { subdomain: v }, 'Sous-domaine', { quiet: true }) }),
      ownerSelect(pr.id, cls),
      bound({ label: 'Colonnes fil rouge (virgules)', type: 'text', value: extras.join(', '), onSave: (v) => store.update(pr.id, { extraColumns: v.split(',').map(x => x.trim()).filter(Boolean) }, 'Colonnes') })),
      h('p', {}, h('strong', {}, 'Programmation de référence : '), prog ? h('a', { href: `#/programmation/${prog.id}` }, `${prog.subject} ${prog.level}`) : h('span', { class: 'muted' }, 'aucune'),
        prog?.validated?.ref ? ` · version validée : ${prog.validated.ref}${prog.validated.date ? ` (${model.frShort(prog.validated.date)})` : ''}` : '',
        !prog ? h('button', { class: 'btn btn-link', type: 'button', onclick: async () => {
          const match = P.ofClass('programmation', pr.classId).find(x => x.subject === pr.subject && x.level === pr.level);
          if (match) await store.update(pr.id, { programmationId: match.id }, 'Programmation reliée'); else toast('Aucune programmation de cette discipline et de ce niveau.', { kind: 'error' });
        } }, 'relier') : null)),
    h('section', { class: 'card' }, h('h2', {}, 'Progression semaine par semaine'),
      h('p', { class: 'muted small' }, 'Le statut se met à jour à la main après chaque séance. Le cahier journal propose un statut, que vous appliquez ou non : la programmation validée n’est jamais modifiée.'),
      h('div', { class: 'table-wrap' }, h('table', { class: 'table prog-table' },
        h('thead', {}, h('tr', {}, h('th', {}, 'Séquence / séance'), h('th', {}, 'Objectif précis'), h('th', {}, 'Support / exercices'), extras.map(c => h('th', {}, c)), h('th', {}, 'Statut'), h('th', {}, 'Ajustements'), h('th', {}, ''))),
        weeks.map(w => h('tbody', {},
          h('tr', { class: 'week-row' }, h('th', { colspan: 6 + extras.length },
            h('span', {}, `S${w.n}`), h('span', { class: 'muted small' }, ` · du ${model.frShort(w.monday)} au ${model.frShort(w.friday)}`),
            h('button', { class: 'btn btn-small', type: 'button', 'data-testid': `add-row-${w.n}`, onclick: () => rowsUpdate(pr.id, rs => [...rs, { id: store.uid(), week: w.n, title: '', objective: '', support: '', status: 'À venir', adjustments: '', extra: {}, notionIds: [] }], `Ligne ajoutée en S${w.n}`, false) }, '+ ligne'))),
          rows.filter(r => r.week === w.n).map(rowEl))),
        rows.some(r => !weeks.some(w => w.n === r.week)) ? h('tbody', {}, h('tr', { class: 'week-row' }, h('th', { colspan: 6 + extras.length }, 'Hors période')), rows.filter(r => !weeks.some(w => w.n === r.week)).map(rowEl)) : null)),
      h('p', { class: 'muted small' }, 'Légende : Réalisé · En cours · À venir · À reprendre · Reporté.')),
    h('section', { class: 'card' }, h('h2', {}, 'Bilan de période'),
      h('div', { class: 'grid-2' },
        h('div', {}, h('h3', {}, `Notions de la programmation (${ns.filter(x => x.st === 'terminée').length}/${ns.length} terminées)`),
          ns.length ? h('ul', { class: 'plain', 'data-testid': 'period-notions' }, ns.map(({ n, st }) => h('li', {}, badge(st, P.NOTION_KIND[st]), ' ', n.title))) : h('p', { class: 'muted' }, prog ? 'Aucune notion en programmation pour cette période.' : 'Reliez une programmation pour suivre les notions réalisées et restantes.')),
        h('div', {}, h('h3', {}, 'Séances reportées (cahier journal)'),
          reported.length ? h('ul', { class: 'plain' }, reported.map(o => h('li', {}, `${model.frShort(o.date)} — ${P.sessionTitle(store.get(o.sessionId))}`))) : h('p', { class: 'muted' }, 'Aucune.'))),
      sectionFields(pr.id, P.PROGRESSION_BILAN, { prefix: 'Bilan : ' })));
}

function rowDialog(pr, r, weeks) {
  const cls = store.get(pr.classId);
  const seqs = P.ofClass('sequence', pr.classId).filter(s => s.subject === pr.subject);
  const seqSel = h('select', { name: 'sequenceId' }, h('option', { value: '' }, '—'), seqs.map(s => h('option', { value: s.id, selected: s.id === r.sequenceId }, P.sequenceTitle(s))));
  const sesSel = h('select', { name: 'sessionId' });
  const fillSessions = () => sesSel.replaceChildren(h('option', { value: '' }, 'Toute la séquence'), ...(seqSel.value ? P.sessionsOfSequence(seqSel.value) : []).map(s => h('option', { value: s.id, selected: s.id === r.sessionId }, P.sessionTitle(s))));
  seqSel.addEventListener('change', fillSessions); fillSessions();
  const prog = pr.programmationId ? store.get(pr.programmationId) : null;
  const notions = prog ? P.notionsOf(prog.id).filter(n => n.periodId === pr.periodId || (r.notionIds || []).includes(n.id)) : [];
  const chosen = new Set(r.notionIds || []);
  const form = h('form', { class: 'form', onsubmit: (e) => e.preventDefault() },
    field('Semaine', h('select', { name: 'week' }, weeks.map(w => h('option', { value: w.n, selected: w.n === r.week }, `S${w.n} — ${model.frShort(w.monday)}`)))),
    h('div', { class: 'grid-2' }, field('Séquence', seqSel), field('Séance', sesSel)),
    field('Ou intitulé libre', h('input', { name: 'title', value: r.title || '', placeholder: 'ex. Consolidation / bilan P1' })),
    notions.length ? h('fieldset', {}, h('legend', {}, 'Notions de la programmation concernées'), h('div', { class: 'chips' }, notions.map(n => h('label', { class: 'chip' },
      h('input', { type: 'checkbox', checked: chosen.has(n.id), onchange: (e) => { e.target.checked ? chosen.add(n.id) : chosen.delete(n.id); } }), n.title)))) : null,
    seqs.length ? null : h('p', { class: 'muted small' }, `Aucune séquence de ${pr.subject} : créez-en dans Préparer › Séquences.`));
  modal({ title: 'Ligne de progression', body: form, actions: [{ label: 'Annuler' }, { label: 'Enregistrer', primary: true, onClick: async () => {
    const d = formData(form);
    await rowsUpdate(pr.id, rs => rs.map(x => x.id === r.id ? { ...x, week: Number(d.week), sequenceId: d.sequenceId || null, sessionId: d.sessionId || null, title: d.title, notionIds: [...chosen] } : x), 'Ligne de progression', false);
  } }] });
  void cls;
}

export function printProgression(pr) {
  const cls = store.get(pr.classId); const year = store.get(cls.yearId);
  const periods = model.periodsOf(year); const pi = periods.findIndex(p => p.id === pr.periodId); const per = periods[pi];
  const extras = pr.extraColumns || [];
  const rows = (pr.rows || []).slice().sort((a, b) => a.week - b.week);
  const label = (r) => [r.sequenceId ? P.sequenceTitle(store.get(r.sequenceId)) : '', r.sessionId ? P.sessionTitle(store.get(r.sessionId)) : '', r.title].filter(Boolean).join(' · ');
  return h('div', { class: 'print-doc' },
    h('header', { class: 'print-head print-head-center' }, h('h1', {}, `Progression P${pi + 1} — ${pr.subject}${pr.subdomain ? ' / ' + pr.subdomain : ''}`),
      h('p', {}, [cls.name, pr.level, per ? `du ${model.frShort(per.start)} au ${model.frShort(per.end)}` : '', pr.owner ? `Enseignante : ${model.ownerLabel(pr.owner, cls)}` : ''].filter(Boolean).join(' · '))),
    h('table', { class: 'print-table' },
      h('thead', {}, h('tr', {}, h('th', { style: { width: '5%' } }, 'Sem.'), h('th', {}, 'Séquence / séance'), h('th', {}, 'Objectif précis'), h('th', {}, 'Support / exercices'), extras.map(c => h('th', {}, c)), h('th', { style: { width: '9%' } }, 'Statut'), h('th', {}, 'Ajustements'))),
      h('tbody', {}, rows.map(r => h('tr', { class: `per-row p${(pi < 0 ? 0 : pi) % 5}` }, h('td', {}, h('strong', {}, `S${r.week}`)), h('td', {}, label(r)), h('td', {}, r.objective), h('td', {}, r.support), extras.map(c => h('td', {}, r.extra?.[c] || '')), h('td', {}, r.status), h('td', {}, r.adjustments))))),
    h('h2', { class: 'print-h2' }, 'Bilan de période'),
    h('table', { class: 'print-table' }, h('tbody', {}, P.PROGRESSION_BILAN.map(f => h('tr', {}, h('th', { style: { width: '28%' } }, f.label), h('td', {}, pr[f.key] || ''))))));
}

// ───────── Proposer la période suivante (brouillon modifiable, rien n'est écrit avant « Valider »)
function proposeDialog(cls, periods, cur) {
  const today = model.todayIso();
  const ci = Math.max(0, periods.indexOf(cur));
  const next = periods.find((p, i) => i > ci && p.start > today) || periods[Math.min(ci + 1, periods.length - 1)] || cur;
  const progs = P.ofClass('programmation', cls.id);
  const manuals = store.all('manual').filter(m => (m.chapters || []).length);
  const st = { to: next, source: 'programme', manualId: manuals[0]?.id || null, progIds: progs.map(p => p.id), rows: [], weeks: 1, stats: {} };
  const body = h('div', { class: 'propose' });
  const recompute = () => { const r = PR.propose({ cls, to: st.to, source: st.source, manualId: st.manualId, programmationIds: st.progIds }); Object.assign(st, { rows: r.rows, weeks: r.weeks, stats: r.stats }); draw(); };
  const draw = () => {
    const days = PR.classDays(cls, st.to);
    const wk = (r) => h('select', { 'aria-label': `Semaine de « ${r.title} »`, 'data-testid': 'prop-week', onchange: (e) => { r.week = Number(e.target.value); } },
      Array.from({ length: st.weeks }, (_, i) => h('option', { value: i + 1, selected: r.week === i + 1 }, `S${i + 1}`)));
    body.replaceChildren(
      h('div', { class: 'grid-2 propose-opts' },
        h('div', {},
          field('Période à préparer', h('select', { 'data-testid': 'prop-period', onchange: (e) => { st.to = periods.find(p => p.id === e.target.value); recompute(); } },
            periods.map((p, i) => h('option', { value: p.id, selected: p.id === st.to.id }, `P${i + 1} · ${model.frShort(p.start)} → ${model.frShort(p.end)}`)))),
          h('fieldset', { class: 'propose-src' }, h('legend', {}, 'Partir de'),
            h('label', { class: `propose-choice${st.source === 'programme' ? ' on' : ''}` }, h('input', { type: 'radio', name: 'prop-src', 'data-testid': 'prop-src-programme', checked: st.source === 'programme', onchange: () => { st.source = 'programme'; recompute(); } }),
              h('span', {}, h('strong', {}, 'Les programmes'), h('br'), h('span', { class: 'small muted' }, 'les notions de ta programmation pour cette période'))),
            h('label', { class: `propose-choice${st.source === 'manuel' ? ' on' : ''}` }, h('input', { type: 'radio', name: 'prop-src', 'data-testid': 'prop-src-manuel', disabled: !manuals.length, checked: st.source === 'manuel', onchange: () => { st.source = 'manuel'; recompute(); } }),
              h('span', {}, h('strong', {}, 'Mon manuel'), h('br'), manuals.length
                ? h('select', { 'data-testid': 'prop-manual', 'aria-label': 'Manuel', onchange: (e) => { st.manualId = e.target.value; st.source = 'manuel'; recompute(); } }, manuals.map(m => h('option', { value: m.id, selected: m.id === st.manualId }, `${m.title}${m.subject ? ` (${m.subject})` : ''}`)))
                : h('span', { class: 'small muted' }, 'ajoute d’abord le sommaire d’un manuel (Préparer › Manuels)'))))),
        h('div', {},
          h('p', { class: 'small', style: { margin: '0 0 6px' } }, h('strong', {}, 'Disciplines')),
          progs.length ? h('div', { class: 'chips' }, progs.map(p => h('label', { class: 'chip' }, h('input', { type: 'checkbox', checked: st.progIds.includes(p.id), onchange: (e) => { st.progIds = e.target.checked ? [...st.progIds, p.id] : st.progIds.filter(x => x !== p.id); recompute(); } }), `${p.subject}${p.level ? ` · ${p.level}` : ''}`)))
            : h('p', { class: 'muted small' }, 'Aucune programmation : crée-la dans Préparer › Programmations (les programmes officiels sont proposés).'),
          h('ul', { class: 'small propose-stats', 'data-testid': 'prop-stats' },
            h('li', {}, h('strong', {}, String(st.stats.done || 0)), ' notion(s) des périodes passées cochées faites'),
            h('li', {}, h('strong', {}, String(st.stats.reported || 0)), ' à reporter (pas terminées)'),
            h('li', {}, h('strong', {}, `${st.weeks} semaine(s)`), `, ${days} jour(s) de classe pour toi (vacances${model.hasBinome(cls) ? ' et jours du binôme' : ''} retirés)`)))),
      st.rows.length ? h('table', { class: 'table propose-table', 'data-testid': 'prop-table' },
        h('thead', {}, h('tr', {}, h('th', { 'aria-label': 'Garder' }), h('th', {}, 'Discipline'), h('th', {}, 'Notion ou chapitre (modifiable)'), h('th', {}, 'Source'), h('th', {}, 'Semaine'))),
        h('tbody', {}, st.rows.map(r => h('tr', { class: r.include ? '' : 'off', 'data-testid': 'prop-row' },
          h('td', {}, h('input', { type: 'checkbox', checked: r.include, 'aria-label': `Garder « ${r.title} »`, 'data-testid': 'prop-include', onchange: (e) => { r.include = e.target.checked; e.target.closest('tr').classList.toggle('off', !r.include); } })),
          h('td', { class: 'small' }, r.subject),
          h('td', {}, h('input', { value: r.title, 'aria-label': 'Intitulé', 'data-testid': 'prop-title', oninput: (e) => { r.title = e.target.value; } }), r.reported ? h('span', { class: 'tag tag-warn' }, r.fromPeriod ? `reporté de P${r.fromPeriod}` : 'reporté') : null),
          h('td', { class: 'small muted' }, r.src),
          h('td', {}, wk(r))))))
        : h('p', { class: 'muted', 'data-testid': 'prop-empty' }, st.source === 'manuel' ? 'Rien à proposer : relie les chapitres du sommaire à tes notions, ou tout est déjà fait.' : 'Rien à proposer pour cette période : pas de notion prévue ni à reporter.'),
      h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn btn-small', 'data-testid': 'prop-add', onclick: () => {
        const p = progs.find(x => st.progIds.includes(x.id)) || progs[0];
        st.rows.push({ key: store.uid(), include: true, programmationId: p?.id || null, subject: p?.subject || '', level: p?.level || '', title: '', notionIds: [], src: 'Ajout', reported: false, week: 1 }); draw();
        body.querySelectorAll('[data-testid=prop-title]').forEach((x, i, a) => { if (i === a.length - 1) x.focus(); });
      } }, '+ Ajouter une ligne'), h('span', { class: 'small muted' }, 'Rien n’est enregistré avant « Valider ». Les lignes déjà présentes dans tes progressions sont gardées.')));
  };
  recompute();
  modal({ title: '✦ Proposer la période suivante', wide: true, body, actions: [{ label: 'Annuler' }, { label: 'Valider', primary: true, testid: 'prop-apply', onClick: async () => {
    const n = await PR.apply(cls, st.to, st.rows);
    toast(n ? `${n} ligne(s) ajoutée(s) aux progressions de P${periods.indexOf(st.to) + 1}` : 'Rien de nouveau : tout était déjà dans tes progressions', { action: n ? 'Annuler' : null, onAction: () => store.undo() });
    selPeriod = st.to.id; rerender();
  } }] });
}
