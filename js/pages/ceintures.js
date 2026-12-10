// Ceintures de compétences : par domaine (calcul, tables, orthographe…), la ceinture obtenue par chaque élève,
// ceux qui sont prêts à passer la suivante, et un diplôme à imprimer. Domaines et couleurs modifiables.
import * as store from '../store.js';
import * as model from '../model.js';
import { h, toast, modal } from '../ui.js';
import { pageHeader, subTabs, needClass } from '../components.js';
import { printDocument } from '../print.js';

export const DEFAULT_LEVELS = [['Blanche', '#f4f1f7'], ['Jaune', '#fbe7a6'], ['Orange', '#fbc9a0'], ['Verte', '#bfe7cf'], ['Bleue', '#b9d6f3'], ['Violette', '#d9c6f2'], ['Marron', '#d8bfae'], ['Noire', '#4a3f4f']];
export const DEFAULT_DOMAINS = ['Calcul mental', 'Tables de multiplication', 'Orthographe', 'Conjugaison'];
export function config() {
  const c = store.getSettings().ceintures || {};
  return { domains: (c.domains?.length ? c.domains : DEFAULT_DOMAINS.map((n, i) => ({ id: `d${i + 1}`, name: n }))), levels: c.levels?.length ? c.levels : DEFAULT_LEVELS };
}
const passes = (cls) => store.all('belt').filter(x => x.classId === cls.id && !x.deletedAt);
/** Ceinture obtenue (indice, -1 si aucune) et « prêt » pour un élève et un domaine. */
export function stateOf(cls, studentId, domainId, all = passes(cls)) {
  const mine = all.filter(x => x.studentId === studentId && x.domainId === domainId);
  const got = mine.filter(x => x.status === 'réussi').reduce((m, x) => Math.max(m, x.level), -1);
  const ready = mine.find(x => x.status === 'prêt' && x.level === got + 1) || null;
  return { got, ready, last: mine.filter(x => x.status === 'réussi').sort((a, b) => (b.date || '').localeCompare(a.date || ''))[0] || null };
}
/** Élèves prêts à passer une ceinture (pour « Préparer la semaine »). */
export function readyList(cls) {
  const { domains, levels } = config(); const all = passes(cls); const out = [];
  for (const { student: s } of model.studentsOfClass(cls.id)) for (const d of domains) { const st = stateOf(cls, s.id, d.id, all); if (st.ready) out.push({ s, d, level: levels[st.got + 1]?.[0] || '' }); }
  return out;
}

function diploma(cls, s, d, lv) {
  const [name, color] = lv;
  return h('div', { class: 'print-doc belt-diploma', vars: { '--belt': color } },
    h('div', { class: 'belt-frame' },
      h('p', { class: 'belt-top' }, 'Diplôme'),
      h('h1', {}, `Ceinture ${name.toLowerCase()}`),
      h('p', { class: 'belt-dom' }, d.name),
      h('div', { class: 'belt-band', 'aria-hidden': 'true' }),
      h('p', { class: 'belt-who' }, `décernée à ${s.firstName}`),
      h('p', { class: 'belt-date' }, `${cls.name} · le ${model.frDate(model.todayIso(), { day: 'numeric', month: 'long', year: 'numeric' })}`),
      h('p', { class: 'belt-sign' }, 'Signature de la maîtresse :')));
}

function cellMenu(cls, s, d, st, levels, rerender) {
  const next = levels[st.got + 1];
  modal({ title: `${s.firstName} — ${d.name}`, body: h('div', { class: 'stack' },
    h('p', {}, st.got >= 0 ? `Ceinture obtenue : ${levels[st.got][0].toLowerCase()}${st.last ? ` (le ${model.frShort(st.last.date)})` : ''}.` : 'Pas encore de ceinture.'),
    next ? h('p', { class: 'small muted' }, `Prochaine : ${next[0].toLowerCase()}.`) : h('p', {}, 'Toutes les ceintures sont obtenues ♡')),
  actions: [{ label: 'Fermer' },
    ...(next ? [{ label: st.ready ? 'N’est plus prêt·e' : 'Prêt·e à passer', testid: 'belt-ready', onClick: async () => {
      if (st.ready) await store.remove(st.ready.id, 'Ceinture : plus prêt·e');
      else await store.create('belt', { classId: cls.id, studentId: s.id, domainId: d.id, level: st.got + 1, status: 'prêt', date: model.todayIso() }, `Ceinture : ${s.firstName} prêt·e`);
      rerender();
    } }, { label: `Ceinture ${next[0].toLowerCase()} réussie`, primary: true, testid: 'belt-pass', onClick: async () => {
      const ops = [{ create: { type: 'belt', data: { classId: cls.id, studentId: s.id, domainId: d.id, level: st.got + 1, status: 'réussi', date: model.todayIso() } } }];
      if (st.ready) ops.push({ id: st.ready.id, patch: { status: 'passé' } });
      await store.batch(ops, `Ceinture ${next[0].toLowerCase()} : ${s.firstName}`);
      toast(`${s.firstName} : ceinture ${next[0].toLowerCase()} en ${d.name.toLowerCase()} ♡`, { action: 'Diplôme', onAction: () => printDocument(diploma(cls, s, d, next)) }); rerender();
    } }] : []),
    ...(st.last ? [{ label: 'Imprimer le diplôme', testid: 'belt-diploma', onClick: () => printDocument(diploma(cls, s, d, levels[st.got])) }] : [])] });
}

function settingsDialog(rerender) {
  const c = config();
  const doms = h('textarea', { rows: 5, 'data-testid': 'belt-domains' }, c.domains.map(d => d.name).join('\n'));
  const lvs = h('textarea', { rows: 8, 'data-testid': 'belt-levels' }, c.levels.map(([n, col]) => `${n} ${col}`).join('\n'));
  modal({ title: 'Domaines et ceintures', body: h('div', { class: 'form' },
    h('label', {}, 'Domaines (un par ligne)', doms),
    h('label', {}, 'Ceintures dans l’ordre (nom, puis couleur facultative #rrggbb)', lvs),
    h('p', { class: 'small muted' }, 'Renommer un domaine garde les ceintures déjà obtenues ; un domaine retiré est seulement masqué.')),
  actions: [{ label: 'Annuler' }, { label: 'Enregistrer', primary: true, testid: 'belt-settings-save', onClick: async () => {
    const names = doms.value.split('\n').map(x => x.trim()).filter(Boolean);
    const domains = names.map((n, i) => ({ id: c.domains[i]?.id || `d${Date.now()}${i}`, name: n }));
    const levels = lvs.value.split('\n').map(x => x.trim()).filter(Boolean).map((l, i) => { const m = l.match(/#[0-9a-f]{6}\b/i); return [l.replace(/#[0-9a-f]{6}\b/i, '').trim() || `Niveau ${i + 1}`, m ? m[0] : DEFAULT_LEVELS[i % DEFAULT_LEVELS.length][1]]; });
    if (!domains.length || !levels.length) { toast('Au moins un domaine et une ceinture.', { kind: 'error' }); return false; }
    await store.setSettings({ ceintures: { domains, levels } }); rerender();
  } }] });
}

export function render({ rerender }) {
  const cls = model.currentClass(); const miss = needClass();
  if (miss) return h('div', { class: 'page' }, pageHeader('Ceintures'), subTabs(), miss);
  const { domains, levels } = config(); const all = passes(cls);
  const students = model.studentsOfClass(cls.id, { date: model.todayIso() }).map(x => x.student);
  const ready = readyList(cls);
  const dark = (col) => { const n = parseInt(col.slice(1), 16); return ((n >> 16) * 299 + ((n >> 8) & 255) * 587 + (n & 255) * 114) / 1000 < 120; };
  return h('div', { class: 'page' },
    pageHeader('Ceintures de compétences', { favKey: 'classe/ceintures', subtitle: `${cls.name} · touchez une case pour noter « prêt·e » ou « réussie », et imprimer le diplôme`,
      actions: [h('button', { class: 'btn', type: 'button', 'data-testid': 'belt-settings', onclick: () => settingsDialog(rerender) }, 'Domaines et ceintures…')] }),
    subTabs(),
    h('div', { class: 'belt-legend' }, levels.map(([n, col]) => h('span', { class: 'belt-pill', vars: { '--belt': col }, style: { color: dark(col) ? '#fff' : '#2a1d36' } }, n))),
    ready.length ? h('p', { class: 'banner', 'data-testid': 'belt-ready-list' }, `À faire passer : ${ready.map(r => `${r.s.firstName} (${r.d.name}, ${r.level.toLowerCase()})`).join(' · ')}`) : null,
    h('section', { class: 'card belt-wrap' }, h('table', { class: 'table belt-table' },
      h('thead', {}, h('tr', {}, h('th', {}, 'Élève'), domains.map(d => h('th', {}, d.name)))),
      h('tbody', {}, students.map(s => h('tr', {}, h('th', {}, s.firstName), domains.map(d => {
        const st = stateOf(cls, s.id, d.id, all); const lv = levels[st.got];
        return h('td', {}, h('button', { type: 'button', class: `belt-cell${st.ready ? ' ready' : ''}`, 'data-testid': 'belt-cell', 'data-student': s.id, 'data-domain': d.id,
          vars: { '--belt': lv ? lv[1] : 'transparent' }, style: { color: lv && dark(lv[1]) ? '#fff' : '#2a1d36' }, onclick: () => cellMenu(cls, s, d, st, levels, rerender),
          title: st.ready ? 'Prêt·e à passer la suivante' : '' }, lv ? lv[0] : '—', st.ready ? ' ★' : ''));
      })))))));
}
