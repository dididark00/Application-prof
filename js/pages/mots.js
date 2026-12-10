// Mots : le mot du jour (liste à soi, un mot par jour de classe, qui revient une semaine plus tard)
// et la dictée de mots de la semaine, lue par la voix de l'appareil. Rien n'est envoyé nulle part.
import * as store from '../store.js';
import * as model from '../model.js';
import { h, toast, bigOverlay } from '../ui.js';
import { pageHeader, subTabs, needClass } from '../components.js';
import { speakFr, canSpeak } from '../jeux.js';
import { prevClassDay } from '../quotidien.js';

export const wordsOf = (cls) => store.all('word').filter(w => w.classId === cls.id && !w.deletedAt).sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || (a.createdAt || '').localeCompare(b.createdAt || ''));
/** Mot du jour : celui déjà montré aujourd'hui, sinon le prochain jamais montré. */
export function wordOfDay(cls, date = model.todayIso()) { const l = wordsOf(cls); return l.find(w => w.shownAt === date) || l.find(w => !w.shownAt) || null; }
/** Mots montrés il y a une semaine (rattrape week-ends et vacances). */
export function wordsBack(cls, date = model.todayIso()) {
  const hi = model.addDays(date, -7), lo = model.addDays(prevClassDay(cls, date), -7);
  return wordsOf(cls).filter(w => w.shownAt && w.shownAt <= hi && w.shownAt > lo);
}
export function parseWords(text) {
  return text.split('\n').map(l => l.trim()).filter(Boolean).map(l => { const [mot, def = '', phrase = ''] = l.split(/\s*[:|]\s*/); return { mot: mot.trim(), def: def.trim(), phrase: phrase.trim() }; }).filter(x => x.mot);
}

export function showWord(cls, w, back = []) {
  if (w && w.shownAt !== model.todayIso()) store.update(w.id, { shownAt: model.todayIso() }, 'Mot du jour', { quiet: true });
  bigOverlay({ testid: 'word-overlay', label: 'Mot du jour', className: 'word-big', children: [
    h('p', { class: 'word-kicker' }, 'Le mot du jour'),
    w ? [h('h1', { class: 'word-main', 'data-testid': 'word-main' }, w.mot),
      w.def ? h('p', { class: 'word-def' }, w.def) : null, w.phrase ? h('p', { class: 'word-phrase' }, `« ${w.phrase} »`) : null,
      canSpeak() ? h('button', { class: 'btn', type: 'button', 'data-testid': 'word-speak', onclick: () => speakFr([w.mot, w.def, w.phrase].filter(Boolean).join('. ')) }, '🔊 Écouter') : null] : null,
    back.length ? h('p', { class: 'word-back', 'data-testid': 'word-back' }, 'On se souvient ? ', back.map(x => x.mot).join(' · ')) : null,
  ] });
}
export function wordCard(cls, date) {
  const w = wordOfDay(cls, date), back = wordsBack(cls, date);
  if (!w && !back.length) return null;
  return h('section', { class: 'card', 'data-testid': 'today-word' },
    h('div', { class: 'card-head' }, h('h2', {}, '📝 Mot du jour'), h('button', { class: 'btn btn-small btn-primary', type: 'button', 'data-testid': 'word-project', onclick: () => showWord(cls, w, back) }, 'Projeter')),
    h('p', {}, w ? [h('strong', {}, w.mot), w.def ? ` — ${w.def}` : ''] : 'Liste terminée : ajoutez des mots.', back.length ? h('span', { class: 'small muted' }, ` · revient : ${back.map(x => x.mot).join(', ')}`) : null));
}

// ───────── Dictée de mots, lue par la voix de l'appareil (chaque mot deux fois, au rythme qu'on choisit)
export function dictate(words) {
  let i = 0, show = false;
  const say = () => { speakFr(words[i]); setTimeout(() => speakFr(words[i]), 2600); };
  const ov = bigOverlay({ testid: 'dict-overlay', label: 'Dictée', className: 'word-big', onClose: () => window.speechSynthesis?.cancel(),
    onKey: (e) => { if (e.key === 'ArrowRight') next(1); else if (e.key === 'ArrowLeft') next(-1); } });
  const next = (d) => { i = Math.max(0, Math.min(words.length - 1, i + d)); show = false; draw(); say(); };
  const draw = () => ov.set([
    h('p', { class: 'word-kicker', 'data-testid': 'dict-num' }, `Mot ${i + 1} / ${words.length}`),
    h('h1', { class: 'word-main', 'data-testid': 'dict-word' }, show ? words[i] : '• • •'),
    h('div', { class: 'live-nav' },
      h('button', { class: 'btn', type: 'button', disabled: i === 0, onclick: () => next(-1) }, '← Précédent'),
      h('button', { class: 'btn', type: 'button', 'data-testid': 'dict-again', onclick: () => speakFr(words[i]) }, '🔊 Répéter'),
      h('button', { class: 'btn', type: 'button', 'data-testid': 'dict-show', onclick: () => { show = !show; draw(); } }, show ? 'Cacher' : 'Montrer (correction)'),
      i < words.length - 1 ? h('button', { class: 'btn btn-primary', type: 'button', 'data-testid': 'dict-next', onclick: () => next(1) }, 'Mot suivant →') : null),
    i === words.length - 1 ? h('p', { class: 'word-phrase' }, 'Dernier mot. Correction : ', words.join(' · ')) : null]);
  draw(); say();
}

export function render({ rerender }) {
  const cls = model.currentClass(); const miss = needClass();
  if (miss) return h('div', { class: 'page' }, pageHeader('Mots'), subTabs(), miss);
  const list = wordsOf(cls); const w = wordOfDay(cls);
  const mon = model.mondayOf(model.todayIso());
  const dict = store.all('dictation').find(d => d.classId === cls.id && d.week === mon && !d.deletedAt);
  const add = h('textarea', { rows: 4, 'data-testid': 'word-add', placeholder: 'Un mot par ligne : mot : définition : phrase d’exemple (définition et phrase facultatives)' });
  const dw = h('textarea', { rows: 3, 'data-testid': 'dict-words', placeholder: 'Les mots de la semaine, un par ligne ou séparés par des virgules' }, (dict?.words || []).join('\n'));
  const dictWords = () => dw.value.split(/[\n,;]+/).map(x => x.trim()).filter(Boolean);
  return h('div', { class: 'page' },
    pageHeader('Mots du jour et dictée', { favKey: 'aujourdhui/mots', subtitle: `${cls.name} · un mot par jour de classe, qui revient une semaine plus tard ; dictée lue par la voix de l’appareil` }),
    subTabs(),
    h('section', { class: 'card', 'data-testid': 'dict-card' }, h('h2', {}, 'Dictée de la semaine'),
      dw,
      h('div', { class: 'row' },
        h('button', { class: 'btn', type: 'button', 'data-testid': 'dict-save', onclick: async () => {
          const words = dictWords();
          if (dict) await store.update(dict.id, { words }, 'Mots de la semaine'); else await store.create('dictation', { classId: cls.id, week: mon, words }, 'Mots de la semaine');
          toast('Mots de la semaine enregistrés'); rerender();
        } }, 'Enregistrer'),
        h('button', { class: 'btn btn-primary', type: 'button', 'data-testid': 'dict-start', onclick: () => { const ws = dictWords(); if (!ws.length) { toast('Ajoutez des mots.', { kind: 'error' }); return; } dictate(ws); } }, '🔊 Dicter')),
      canSpeak() ? h('p', { class: 'small muted' }, 'Chaque mot est lu deux fois. La voix est celle de l’appareil : sa qualité dépend de la tablette ou de l’ordinateur.')
        : h('p', { class: 'small notice' }, 'Ce navigateur ne propose pas de voix : la dictée s’affiche, à lire soi-même.')),
    h('section', { class: 'card', 'data-testid': 'word-list' },
      h('div', { class: 'card-head' }, h('h2', {}, `Mots du jour (${list.filter(x => !x.shownAt).length} à venir)`),
        w ? h('button', { class: 'btn btn-small btn-primary', type: 'button', onclick: () => showWord(cls, w, wordsBack(cls)) }, 'Projeter le mot du jour') : null),
      list.length ? h('ol', { class: 'small' }, list.map(x => h('li', { class: x.shownAt ? 'muted' : '' }, h('strong', {}, x.mot), x.def ? ` — ${x.def}` : '', x.shownAt ? ` (vu le ${model.frShort(x.shownAt)})` : '',
        ' ', h('button', { class: 'btn btn-link small', type: 'button', onclick: () => store.remove(x.id, 'Mot retiré') }, 'retirer')))) : h('p', { class: 'muted small' }, 'Aucun mot pour l’instant.'),
      add,
      h('button', { class: 'btn', type: 'button', 'data-testid': 'word-add-save', onclick: async () => {
        const ws = parseWords(add.value); if (!ws.length) return;
        const base = list.length;
        await store.batch(ws.map((x, i) => ({ create: { type: 'word', data: { classId: cls.id, ...x, order: base + i, shownAt: null } } })), `${ws.length} mot(s) ajouté(s)`);
        rerender();
      } }, 'Ajouter ces mots')));
}
