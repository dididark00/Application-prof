// Manuels : références configurables (Picot, Accès, Retz…) sans contenu prérempli,
// pages repérées et pièces jointes (scans, PDF), privées par défaut.
import * as store from '../store.js';
import * as model from '../model.js';
import { h, icon, toast, modal, field, formData, confirmDialog, badge, emptyState } from '../ui.js';
import { pageHeader, subTabs } from '../components.js';
import { bound, iconBtn } from '../forms.js';
import { filesBlock } from '../pedago-ui.js';
import * as PR from '../proposer.js';

/** Niveaux d'un manuel (ancien champ « level » repris). */
export const levelsOf = (m) => (m?.levels?.length ? m.levels : m?.level ? [m.level] : []);
const KINDS = ['manuel', 'guide du maître', 'cahier / fichier élève', 'méthode', 'site / ressource en ligne', 'autre'];
// Suggestions : seuls l'éditeur ou la collection sont proposés ; tout le reste est à compléter.
const SUGGEST = [{ title: 'Méthode Picot', publisher: '' }, { title: 'Accès', publisher: 'Accès Éditions' }, { title: '', publisher: 'Retz' }];

let openId = null;

export function render({ query, rerender }) {
  if (query.open) openId = query.open;
  const list = store.all('manual').sort((a, b) => (a.subject || '').localeCompare(b.subject || '') || a.title.localeCompare(b.title, 'fr'));
  return h('div', { class: 'page' },
    pageHeader('Manuels', { favKey: 'preparer/manuels', subtitle: 'Références communes à toutes vos classes et années.',
      actions: [h('button', { class: 'btn btn-primary', type: 'button', 'data-testid': 'new-manual', onclick: () => manualDialog() }, icon('plus', 16), 'Ajouter un manuel')] }),
    subTabs(),
    h('div', { class: 'card notice' }, h('p', {}, 'Les fiches de séance et de séquence citent un manuel avec des pages et exercices vérifiés. Le sommaire (tapé ou lu sur une photo, sur cet appareil) sert à proposer la période suivante dans l’ordre du manuel (Préparer › Progressions). Les scans et sommaires restent privés sur cet appareil.')),
    list.length ? h('div', { class: 'stack' }, list.map(m => card(m, rerender))) : emptyState('Aucun manuel', 'Ajoutez les manuels et guides que vous utilisez.'));
}

function card(m, rerender) {
  const open = openId === m.id;
  const uses = ['session', 'sequence'].flatMap(t => store.all(t)).filter(x => (x.manualRefs || []).some(r => r.manualId === m.id));
  return h('section', { class: 'card', 'data-testid': 'manual-card' },
    h('div', { class: 'card-head' },
      h('h2', {}, m.title, ' ', m.kind ? badge(m.kind, 'muted') : null, levelsOf(m).length ? badge(levelsOf(m).join(', ')) : null),
      h('div', { class: 'row' },
        h('button', { class: 'btn btn-small', type: 'button', 'data-testid': 'manual-open', onclick: () => { openId = open ? null : m.id; rerender(); } }, open ? 'Replier' : `Sommaire, pages et fichiers${(m.chapters || []).length ? ` (${m.chapters.length} ch.)` : ''}`),
        h('button', { class: 'btn btn-small', type: 'button', onclick: () => manualDialog(m) }, 'Modifier'),
        iconBtn('trash', 'Mettre à la corbeille', async () => {
          if (uses.length && !await confirmDialog('Manuel cité', `${uses.length} fiche(s) citent ce manuel. Elles afficheront « manuel supprimé » tant qu’il est à la corbeille.`, { confirmLabel: 'Mettre à la corbeille', danger: true })) return;
          await store.remove(m.id, `Manuel ${m.title} mis à la corbeille`); toast('Manuel mis à la corbeille', { action: 'Annuler', onAction: () => store.undo() });
        }))),
    h('p', { class: 'muted' }, [m.author, m.publisher, m.edition && `édition ${m.edition}`, m.subject].filter(Boolean).join(' · ') || 'Informations à compléter', uses.length ? ` · cité dans ${uses.length} fiche(s)` : ''),
    open ? h('div', {},
      sommaireBlock(m),
      h('h3', {}, 'Pages repérées'),
      h('div', { class: 'stack-sm' }, (m.pages || []).map(p => h('div', { class: 'copy-row' },
        bound({ type: 'text', value: p.page, placeholder: 'page(s)', compact: true, onSave: (v) => store.update(m.id, { pages: store.get(m.id).pages.map(x => x.id === p.id ? { ...x, page: v } : x) }, 'Page', { quiet: true }) }),
        bound({ type: 'text', value: p.note, placeholder: 'contenu (notion, exercices…)', compact: true, onSave: (v) => store.update(m.id, { pages: store.get(m.id).pages.map(x => x.id === p.id ? { ...x, note: v } : x) }, 'Page', { quiet: true }) }),
        iconBtn('x', 'Retirer', () => store.update(m.id, { pages: store.get(m.id).pages.filter(x => x.id !== p.id) }, 'Page retirée'))))),
      h('button', { class: 'btn btn-small', type: 'button', onclick: () => store.update(m.id, { pages: [...(m.pages || []), { id: store.uid(), page: '', note: '' }] }, 'Page ajoutée') }, '+ page'),
      filesBlock(m.id, { title: 'Pièces jointes (scans, PDF, images)' })) : null);
}

function manualDialog(m = null) {
  const form = h('form', { class: 'form', onsubmit: (e) => e.preventDefault() },
    m ? null : h('div', { class: 'row' }, h('span', { class: 'muted small' }, 'Raccourcis :'), SUGGEST.map(sg => h('button', { class: 'btn btn-small', type: 'button', onclick: () => {
      if (sg.title) form.querySelector('[name=title]').value = sg.title; if (sg.publisher) form.querySelector('[name=publisher]').value = sg.publisher;
    } }, sg.title || sg.publisher))),
    field('Titre', h('input', { name: 'title', required: true, value: m?.title || '' })),
    h('div', { class: 'grid-3' }, field('Auteur', h('input', { name: 'author', value: m?.author || '' })), field('Éditeur', h('input', { name: 'publisher', value: m?.publisher || '' })), field('Édition / année', h('input', { name: 'edition', value: m?.edition || '' }))),
    h('div', { class: 'grid-3' },
      field('Type', h('select', { name: 'kind' }, KINDS.map(k => h('option', { value: k, selected: m?.kind === k }, k)))),
      field('Discipline', h('select', { name: 'subject' }, h('option', { value: '' }, '—'), model.subjects().map(s => h('option', { value: s, selected: m?.subject === s }, s)))),
      h('div', {})),
    h('div', { class: 'field' }, h('label', {}, 'Niveaux (un ou plusieurs)'), h('div', { class: 'chips', 'data-testid': 'manual-levels' }, model.NIVEAUX.map(l => h('label', { class: 'chip' },
      h('input', { type: 'checkbox', name: `lvl-${l}`, checked: levelsOf(m).includes(l), 'data-testid': `manual-level-${l}` }), l)))),
    field('Notes', h('textarea', { name: 'notes', rows: 2 }, m?.notes || '')));
  modal({ title: m ? 'Modifier le manuel' : 'Ajouter un manuel', wide: true, body: form, actions: [{ label: 'Annuler' }, { label: 'Enregistrer', primary: true, onClick: async () => {
    const raw = formData(form);
    if (!raw.title) return false;
    const levels = model.NIVEAUX.filter(l => form.querySelector(`[name="lvl-${l}"]`)?.checked);
    const d = Object.fromEntries(Object.entries(raw).filter(([k]) => !k.startsWith('lvl-')));
    Object.assign(d, { levels, level: levels[0] || '' });
    if (m) await store.update(m.id, d, `Manuel ${d.title}`);
    else await store.create('manual', { ...d, pages: [], fileIds: [] }, `Manuel ${d.title} ajouté`);
  } }] });
}

// ───────── Sommaire : un chapitre par ligne, relié à une notion de la programmation (c'est ce lien qui sert à proposer la période suivante)
function sommaireBlock(m) {
  const cls = model.currentClass();
  const notions = cls ? PR.notionsFor(cls, m.subject, levelsOf(m)) : [];
  const chapters = m.chapters || [];
  const save = (list, label) => store.update(m.id, { chapters: list }, label, { quiet: true });
  const patch = (c, p) => save((store.get(m.id).chapters || []).map(x => x.id === c.id ? { ...x, ...p } : x), 'Chapitre');
  return h('section', { class: 'sommaire', 'data-testid': 'sommaire' },
    h('div', { class: 'card-head' }, h('h3', {}, 'Sommaire'),
      h('div', { class: 'row wrap' },
        h('button', { class: 'btn btn-small', type: 'button', 'data-testid': 'sommaire-type', onclick: () => importDialog(m, notions, '') }, '⌨ Taper les chapitres'),
        h('button', { class: 'btn btn-small', type: 'button', 'data-testid': 'sommaire-photo', onclick: () => photoImport(m, notions) }, '📷 Photo du sommaire'))),
    chapters.length ? h('table', { class: 'table sommaire-table' },
      h('thead', {}, h('tr', {}, h('th', {}, 'Ch.'), h('th', {}, 'Titre'), h('th', {}, 'Pages'), h('th', {}, 'Notion de la programmation'), h('th', {}, 'Fait'), h('th', { 'aria-label': 'Retirer' }))),
      h('tbody', {}, chapters.map(c => h('tr', { 'data-testid': 'chapter-row', class: c.notionId ? '' : 'unlinked' },
        h('td', { class: 'ch-n' }, bound({ type: 'text', value: c.n, compact: true, onSave: (v) => patch(c, { n: v }) })),
        h('td', {}, bound({ type: 'text', value: c.title, compact: true, onSave: (v) => patch(c, { title: v }) })),
        h('td', { class: 'ch-p' }, bound({ type: 'text', value: c.pages, compact: true, onSave: (v) => patch(c, { pages: v }) })),
        h('td', {}, notions.length ? h('select', { 'aria-label': `Notion du chapitre « ${c.title} »`, 'data-testid': 'chapter-notion', onchange: (e) => patch(c, { notionId: e.target.value || null }) },
          h('option', { value: '' }, '? choisir la notion'), notions.map(n => h('option', { value: n.id, selected: n.id === c.notionId }, `${n.subdomain ? `${n.subdomain} · ` : ''}${n.title}`)))
          : h('span', { class: 'small muted' }, m.subject ? 'pas de programmation pour cette discipline' : 'indique la discipline du manuel')),
        h('td', {}, h('input', { type: 'checkbox', checked: !!c.done, 'aria-label': `Chapitre « ${c.title} » fait`, 'data-testid': 'chapter-done', onchange: (e) => patch(c, { done: e.target.checked }) })),
        h('td', {}, iconBtn('x', 'Retirer le chapitre', () => save((store.get(m.id).chapters || []).filter(x => x.id !== c.id), 'Chapitre retiré')))))))
      : h('p', { class: 'muted small' }, 'Ajoute les chapitres du sommaire : tape-les ou prends une photo de la page du sommaire. Chaque chapitre est relié à une notion de ta programmation pour proposer la période suivante dans l’ordre du manuel.'),
    chapters.length ? h('p', { class: 'small muted' }, `${chapters.filter(c => c.notionId).length} / ${chapters.length} chapitre(s) relié(s) à une notion. Le sommaire reste sur cet appareil : rien n’est publié ni envoyé.`) : null);
}

function importDialog(m, notions, text) {
  const ta = h('textarea', { rows: 10, 'data-testid': 'sommaire-text', placeholder: '1 Les nombres jusqu’à 1000 p. 40\n2 Le millier p. 42\n3 Comparer, ranger 46-49' }, text);
  const prev = h('div', { class: 'small', 'aria-live': 'polite' });
  const show = () => { const list = PR.parseSommaire(ta.value); prev.replaceChildren(list.length ? `${list.length} chapitre(s) reconnu(s)${list.length ? ` : ${list.slice(0, 3).map(c => c.title).join(', ')}${list.length > 3 ? '…' : ''}` : ''}` : 'Aucun chapitre reconnu pour l’instant.'); };
  ta.addEventListener('input', show); show();
  modal({ title: `Sommaire — ${m.title}`, wide: true, body: h('div', { class: 'form' },
    h('p', { class: 'small muted' }, 'Un chapitre par ligne : numéro (facultatif), titre, pages (facultatives). Corrige le texte si besoin avant d’ajouter.'), ta, prev),
    actions: [{ label: 'Annuler' }, { label: 'Ajouter au sommaire', primary: true, testid: 'sommaire-add', onClick: async () => {
      const list = PR.parseSommaire(ta.value); if (!list.length) return false;
      const cur = store.get(m.id).chapters || [];
      const add = list.map(c => ({ id: store.uid(), ...c, notionId: PR.matchNotion(c.title, notions)?.id || null, done: false }));
      await store.update(m.id, { chapters: [...cur, ...add] }, `${add.length} chapitre(s) ajouté(s) au sommaire`);
      const linked = add.filter(c => c.notionId).length;
      toast(`${add.length} chapitre(s) ajouté(s), ${linked} relié(s) automatiquement à une notion — vérifie les liens`);
    } }] });
}

function photoImport(m, notions) {
  const input = h('input', { type: 'file', accept: 'image/*', capture: 'environment', style: { display: 'none' } });
  input.addEventListener('change', async () => {
    const f = input.files?.[0]; input.remove(); if (!f) return;
    const status = h('p', { class: 'small', 'aria-live': 'polite' }, 'Lecture de la photo sur l’appareil…');
    const dlg = modal({ title: 'Lecture du sommaire', body: h('div', {}, status, h('p', { class: 'small muted' }, 'La photo est lue sur cet appareil : elle n’est envoyée nulle part.')), actions: [{ label: 'Fermer' }] });
    try {
      const O = await import('../ocr.js');
      if (!O.isSupported()) throw new Error('lecture des photos non disponible sur ce navigateur');
      const text = await O.recognize(f, { onStatus: (t) => { status.textContent = t; }, onProgress: (p) => { status.textContent = `Lecture du texte… ${p} %`; } });
      dlg.close();
      importDialog(m, notions, text);
    } catch (e) { status.textContent = `Lecture impossible : ${e.message}. Tu peux taper les chapitres à la place.`; }
  });
  document.body.append(input); input.click();
}
