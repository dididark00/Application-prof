// « Lancer la séance » : la fiche projetée phase par phase (titre, consigne, minuteur de la phase).
// Flèches ← → ou boutons pour changer de phase ; « Mes notes » affiche le reste de la phase (pour soi).
import * as store from '../store.js';
import * as P from '../pedago.js';
import { h, bigOverlay } from '../ui.js';
import { beep } from '../timer.js';
import { speakFr, canSpeak } from '../jeux.js';

const NOTES = [['but', 'But'], ['enseignant', 'Ce que je fais / dis'], ['eleves', 'Ce que font les élèves'], ['reponses', 'Réponses attendues'], ['relances', 'Relances'],
  ['difficultes', 'Difficultés anticipées'], ['differenciation', 'Différenciation'], ['tableau', 'Au tableau'], ['correction', 'Correction'], ['autonomie', 'Si terminé']];
const fmt = (sec) => `${Math.floor(Math.max(0, sec) / 60)}:${String(Math.max(0, Math.round(sec)) % 60).padStart(2, '0')}`;

export function phasesToShow(s) { return (s?.phases || []).filter(ph => ph && (ph.title || ph.kind)); }
export function consigneOf(ph) { return ph.consigne || (ph.kind === 'bilan' ? ph.question : '') || ''; }

export function launchSession(sessionId) {
  const s = store.get(sessionId); if (!s) return;
  const phases = phasesToShow(s);
  let i = 0, notes = false, left = 0, endAt = null, tick = null, rang = false;
  const dur = () => (Number(phases[i]?.duration) || 0) * 60;
  const reset = () => { endAt = null; left = dur(); rang = false; };
  const remaining = () => (endAt ? (endAt - Date.now()) / 1000 : left);
  const go = (n) => { i = Math.min(phases.length - 1, Math.max(0, n)); reset(); draw(); };
  const toggle = () => { if (endAt) { left = remaining(); endAt = null; } else if (dur() || left) { endAt = Date.now() + Math.max(1, remaining()) * 1000; } draw(); };
  const stopTick = () => { clearInterval(tick); tick = null; };
  const ov = bigOverlay({ testid: 'live-overlay', label: `Séance : ${s.title || ''}`, className: 'live-big', onClose: stopTick,
    onKey: (e) => { if (e.key === 'ArrowRight' || e.key === 'PageDown') go(i + 1); else if (e.key === 'ArrowLeft' || e.key === 'PageUp') go(i - 1); else if (e.key === ' ' && !e.target.closest?.('button')) { e.preventDefault(); toggle(); } } });
  function draw() {
    if (!phases.length) { ov.set([h('h1', { class: 'big-title' }, s.title || 'Séance'), h('p', { class: 'live-consigne' }, 'Cette fiche n’a pas encore de phases.')]); return; }
    const ph = phases[i], r = remaining(), total = dur();
    if (endAt && r <= 0 && !rang) { rang = true; endAt = null; left = 0; beep(); }
    const title = ph.title || P.PHASE_KINDS[ph.kind]?.label || `Phase ${i + 1}`;
    const cons = consigneOf(ph);
    const extra = NOTES.filter(([k]) => ph[k]).map(([k, l]) => h('div', {}, h('b', {}, `${l} : `), ph[k]));
    ov.set([
      h('div', { class: 'live-top' }, h('span', { class: 'live-seance' }, P.sessionTitle(s)), h('span', { class: 'live-step', 'data-testid': 'live-step' }, `Phase ${i + 1} / ${phases.length}`)),
      h('div', { class: 'live-dots' }, phases.map((_, k) => h('button', { type: 'button', class: `live-dot${k === i ? ' on' : k < i ? ' done' : ''}`, 'aria-label': `Phase ${k + 1}`, onclick: () => go(k) }))),
      h('h1', { class: 'big-title', 'data-testid': 'live-title' }, title),
      cons ? h('p', { class: 'live-consigne', 'data-testid': 'live-consigne' }, cons) : null,
      cons && canSpeak() ? h('button', { class: 'btn btn-small', type: 'button', 'data-testid': 'live-speak', title: 'Lire la consigne à voix haute (voix de l’appareil)', onclick: () => speakFr(cons) }, '🔊 Lire la consigne') : null,
      ph.modalite ? h('p', { class: 'live-modalite' }, ph.modalite) : null,
      total ? h('div', { class: `live-timer${endAt ? ' running' : ''}${rang ? ' over' : ''}` },
        h('div', { class: 'live-bar' }, h('span', { style: { width: `${Math.max(0, Math.min(100, (r / total) * 100))}%` } })),
        h('strong', { 'data-testid': 'live-time' }, fmt(r)),
        h('button', { class: 'btn', type: 'button', 'data-testid': 'live-timer-toggle', onclick: toggle }, endAt ? 'Pause' : r < total && r > 0 ? 'Reprendre' : 'Démarrer le minuteur'),
        h('button', { class: 'btn', type: 'button', onclick: () => { if (endAt) endAt += 60000; else left += 60; draw(); } }, '+1 min')) : null,
      notes && extra.length ? h('div', { class: 'live-notes', 'data-testid': 'live-notes' }, extra) : null,
      h('div', { class: 'live-nav' },
        h('button', { class: 'btn', type: 'button', 'data-testid': 'live-prev', disabled: i === 0, onclick: () => go(i - 1) }, '← Précédente'),
        extra.length ? h('button', { class: 'btn', type: 'button', 'data-testid': 'live-notes-toggle', onclick: () => { notes = !notes; draw(); } }, notes ? 'Masquer mes notes' : 'Mes notes') : null,
        h('button', { class: 'btn btn-primary', type: 'button', 'data-testid': 'live-next', disabled: i === phases.length - 1, onclick: () => go(i + 1) }, 'Suivante →')),
    ]);
  }
  reset(); draw();
  tick = setInterval(() => { if (!document.body.contains(ov.el)) { stopTick(); return; } if (endAt) draw(); }, 250);
}
