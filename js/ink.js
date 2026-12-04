// Notes manuscrites (stylet, Apple Pencil, souris ou doigt) : zone d'écriture enregistrée en tracés vectoriels,
// légers et nets à l'impression. Coordonnées logiques : 1000 de large, hauteur fixée à la création.
// Dès qu'un stylet est détecté, le doigt ne dessine plus (la paume posée sur l'écran ne laisse pas de trace).
import { h, toast } from './ui.js';

export const INK_COLORS = [['#1d1a2b', 'Noir'], ['#2456c9', 'Bleu'], ['#d0306a', 'Rose'], ['#1f8a5b', 'Vert'], ['#e07a1f', 'Orange']];
export const INK_SIZES = [[2, 'Fin'], [3.5, 'Moyen'], [6, 'Épais']];
const W = 1000;
export const hasInk = (ink) => !!(ink && Array.isArray(ink.strokes) && ink.strokes.length);
let penSeen = false;

/** Chemin lissé (courbes passant par les milieux) d'une suite de points [x, y, x, y…]. */
export function strokePath(p) {
  if (p.length < 4) return p.length === 2 ? `M ${p[0]} ${p[1]} l .1 .1` : '';
  let d = `M ${p[0]} ${p[1]}`;
  for (let i = 2; i < p.length - 2; i += 2) { const mx = (p[i] + p[i + 2]) / 2, my = (p[i + 1] + p[i + 3]) / 2; d += ` Q ${p[i]} ${p[i + 1]} ${mx} ${my}`; }
  return `${d} L ${p[p.length - 2]} ${p[p.length - 1]}`;
}

/** Image SVG des notes (pour l'impression et les aperçus). */
export function inkSvg(ink, { cls = 'ink-svg' } = {}) {
  if (!hasInk(ink)) return null;
  const NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg');
  // on recadre sur la hauteur réellement utilisée
  let maxY = 0; ink.strokes.forEach(s => { for (let i = 1; i < s.p.length; i += 2) maxY = Math.max(maxY, s.p[i]); });
  const hh = Math.min(ink.h || 400, Math.ceil(maxY + 20));
  svg.setAttribute('viewBox', `0 0 ${W} ${hh}`); svg.setAttribute('class', cls); svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', 'Notes manuscrites');
  for (const s of ink.strokes) {
    const path = document.createElementNS(NS, 'path'); path.setAttribute('d', strokePath(s.p)); path.setAttribute('fill', 'none');
    path.setAttribute('stroke', s.c || '#1d1a2b'); path.setAttribute('stroke-width', String(s.w || 3)); path.setAttribute('stroke-linecap', 'round'); path.setAttribute('stroke-linejoin', 'round');
    svg.append(path);
  }
  return svg;
}

/**
 * Zone d'écriture. get() renvoie les notes actuelles, save(ink) les enregistre (appelé à chaque trait terminé).
 * height : hauteur logique (pour 1000 de large).
 */
export function inkPad({ get, save, height = 420, testid = 'ink-pad' } = {}) {
  let ink = { v: 1, h: height, strokes: [], ...(get() || {}) };
  if (!ink.h) ink.h = height;
  let color = INK_COLORS[0][0], size = INK_SIZES[1][0], erase = false, cur = null;
  const cv = h('canvas', { class: 'ink-canvas', 'data-testid': testid, 'aria-label': 'Zone d’écriture : écrivez au stylet, à la souris ou au doigt' });
  const ctx = cv.getContext('2d');
  const wrap = h('div', { class: 'ink-wrap', style: { aspectRatio: `${W} / ${ink.h}` } }, cv);
  const scale = () => cv.clientWidth / W;
  function fit() {
    const dpr = Math.min(2, window.devicePixelRatio || 1), cw = Math.max(1, cv.clientWidth), ch = Math.max(1, cv.clientHeight);
    if (cv.width !== Math.round(cw * dpr)) { cv.width = Math.round(cw * dpr); cv.height = Math.round(ch * dpr); }
    redraw();
  }
  function drawStroke(s) {
    if (!s.p.length) return;
    ctx.strokeStyle = s.c; ctx.lineWidth = s.w; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.stroke(new Path2D(strokePath(s.p)));
  }
  function redraw() {
    const k = cv.width / W; ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, cv.width, cv.height); ctx.setTransform(k, 0, 0, k, 0, 0);
    // lignes de cahier légères (non enregistrées, non imprimées)
    ctx.strokeStyle = 'rgba(120,110,170,.18)'; ctx.lineWidth = 1; for (let y = 40; y < ink.h; y += 40) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
    ink.strokes.forEach(drawStroke); if (cur) drawStroke(cur);
  }
  const pt = (e) => { const r = cv.getBoundingClientRect(), k = scale(); return [Math.round((e.clientX - r.left) / k * 10) / 10, Math.round((e.clientY - r.top) / k * 10) / 10]; };
  const persist = async () => { await save(ink.strokes.length ? { ...ink, strokes: ink.strokes } : null); };
  function eraseAt([x, y]) {
    const before = ink.strokes.length;
    ink.strokes = ink.strokes.filter(s => { for (let i = 0; i < s.p.length; i += 2) if (Math.hypot(s.p[i] - x, s.p[i + 1] - y) < 14) return false; return true; });
    if (ink.strokes.length !== before) redraw();
  }
  cv.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'pen') penSeen = true;
    if (e.pointerType === 'touch' && penSeen) return;         // paume posée pendant qu'on écrit au stylet
    e.preventDefault(); try { cv.setPointerCapture(e.pointerId); } catch { /* */ }
    const p = pt(e);
    if (erase) { cur = { erasing: true, p: [] }; eraseAt(p); return; }
    const pr = e.pointerType === 'pen' && e.pressure > 0 ? .6 + e.pressure * .8 : 1;
    cur = { c: color, w: Math.round(size * pr * 10) / 10, p: [...p] }; redraw();
  });
  cv.addEventListener('pointermove', (e) => {
    if (!cur) return; e.preventDefault();
    const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
    for (const ev of evs) { const p = pt(ev); if (cur.erasing) eraseAt(p); else { const n = cur.p.length; if (!n || Math.hypot(p[0] - cur.p[n - 2], p[1] - cur.p[n - 1]) > 1.2) cur.p.push(...p); } }
    if (!cur.erasing) redraw();
  });
  const end = async () => {
    if (!cur) return; const c = cur; cur = null;
    if (!c.erasing && c.p.length) ink.strokes.push(c);
    redraw(); await persist();
  };
  cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
  // Le doigt ne fait pas défiler la page pendant qu'on écrit dans la zone.
  cv.addEventListener('touchmove', (e) => { if (cur) e.preventDefault(); }, { passive: false });

  const btn = (label, on, onclick, extra = {}) => h('button', { type: 'button', class: `btn btn-small ${on ? 'btn-primary' : ''}`, onclick, ...extra }, label);
  const bar = h('div', { class: 'ink-bar row wrap' });
  function drawBar() {
    bar.replaceChildren(
      ...INK_COLORS.map(([c, l]) => h('button', { type: 'button', class: `ink-color ${!erase && color === c ? 'on' : ''}`, style: { background: c }, title: l, 'aria-label': `Couleur ${l}`, 'aria-pressed': String(!erase && color === c),
        'data-testid': `ink-color-${l.toLowerCase()}`, onclick: () => { color = c; erase = false; drawBar(); } })),
      h('span', { class: 'ink-sep' }),
      ...INK_SIZES.map(([s, l]) => btn(l, !erase && size === s, () => { size = s; erase = false; drawBar(); })),
      h('span', { class: 'ink-sep' }),
      btn('Gomme', erase, () => { erase = !erase; drawBar(); }, { 'data-testid': 'ink-erase', 'aria-pressed': String(erase) }),
      btn('↶ Dernier trait', false, async () => { if (!ink.strokes.length) return; ink.strokes.pop(); redraw(); await persist(); }, { 'data-testid': 'ink-undo' }),
      btn('Tout effacer', false, async () => { if (!ink.strokes.length) return; const old = ink.strokes; ink.strokes = []; redraw(); await persist();
        toast('Notes effacées', { action: 'Annuler', onAction: async () => { ink.strokes = old; redraw(); await persist(); } }); }, { 'data-testid': 'ink-clear' }),
      btn('Agrandir la zone', false, async () => { ink.h = Math.min(2400, ink.h + 300); wrap.style.aspectRatio = `${W} / ${ink.h}`; requestAnimationFrame(fit); await persist(); }, { 'data-testid': 'ink-grow' }));
  }
  drawBar();
  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => fit()) : null;
  ro?.observe(wrap); requestAnimationFrame(fit);
  return h('div', { class: 'ink-pad' }, bar, wrap,
    h('p', { class: 'small muted' }, 'Écrivez au stylet (Apple Pencil), à la souris ou au doigt. Avec un stylet, la paume posée sur l’écran ne laisse pas de trace. Enregistré à chaque trait ; imprimé avec la fiche.'));
}
