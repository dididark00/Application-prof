// Attraper un élément et le déposer dans une zone (souris, stylet ou doigt).
// Souris : on appuie et on bouge de quelques pixels. Doigt : appui long (0,3 s) puis on glisse — un simple glissement fait défiler la page.
// Un clic sans déplacement garde son effet habituel (ouvrir la fiche).
// zones : éléments portant data-drop (valeur libre) ; onDrop(valeur, zone) est appelé au lâcher sur une zone différente de la zone de départ.

export function draggable(el, { zoneSelector = '[data-drop]', onDrop, label = '' } = {}) {
  let start = null, timer = 0, ghost = null, over = null, from = null, dragging = false, moved = false;
  const zoneAt = (x, y) => document.elementFromPoint(x, y)?.closest?.(zoneSelector) || null;
  const zones = () => [...document.querySelectorAll(zoneSelector)];

  function begin(x, y) {
    dragging = true; moved = true;
    from = el.closest(zoneSelector);
    const r = el.getBoundingClientRect();
    ghost = el.cloneNode(true); ghost.classList.add('drag-ghost'); ghost.removeAttribute('data-testid'); ghost.setAttribute('aria-hidden', 'true');
    Object.assign(ghost.style, { width: `${r.width}px`, left: `${r.left}px`, top: `${r.top}px` });
    ghost.dataset.dx = String(x - r.left); ghost.dataset.dy = String(y - r.top);
    document.body.append(ghost);
    el.classList.add('drag-source'); document.documentElement.classList.add('is-dragging');
    zones().forEach(z => z.classList.add('drop-ok'));
    navigator.vibrate?.(12);
  }
  function moveTo(x, y) {
    ghost.style.left = `${x - Number(ghost.dataset.dx)}px`; ghost.style.top = `${y - Number(ghost.dataset.dy)}px`;
    ghost.style.visibility = 'hidden'; const z = zoneAt(x, y); ghost.style.visibility = '';
    if (z !== over) { over?.classList.remove('drop-over'); over = z; over?.classList.add('drop-over'); }
    // défilement automatique près des bords
    const m = 60; if (y < m) window.scrollBy(0, -12); else if (y > innerHeight - m) window.scrollBy(0, 12);
  }
  function end(drop) {
    clearTimeout(timer); timer = 0;
    if (dragging) {
      const z = over; ghost?.remove(); ghost = null; el.classList.remove('drag-source'); document.documentElement.classList.remove('is-dragging');
      zones().forEach(x => x.classList.remove('drop-ok', 'drop-over')); over = null; dragging = false;
      if (drop && z && z !== from) onDrop?.(z.dataset.drop, z);
    }
    start = null;
  }

  el.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    start = { x: e.clientX, y: e.clientY, id: e.pointerId, touch: e.pointerType !== 'mouse' }; moved = false;
    if (start.touch) timer = setTimeout(() => { if (start) { begin(start.x, start.y); try { el.setPointerCapture(start.id); } catch { /* */ } } }, 300);
  });
  el.addEventListener('pointermove', (e) => {
    if (!start) return;
    if (!dragging) {
      const d = Math.hypot(e.clientX - start.x, e.clientY - start.y);
      if (start.touch) { if (d > 10) end(false); return; }     // le doigt a bougé avant l'appui long : on laisse défiler
      if (d < 6) return;
      begin(start.x, start.y); try { el.setPointerCapture(e.pointerId); } catch { /* */ }
    }
    e.preventDefault(); moveTo(e.clientX, e.clientY);
  });
  el.addEventListener('pointerup', () => end(true));
  el.addEventListener('pointercancel', () => end(false));
  el.addEventListener('touchmove', (e) => { if (dragging) e.preventDefault(); }, { passive: false });
  el.addEventListener('contextmenu', (e) => { if (dragging || timer) e.preventDefault(); });
  // Après un glisser-déposer, le clic qui suit ne doit pas ouvrir la fiche.
  el.addEventListener('click', (e) => { if (moved) { e.stopImmediatePropagation(); e.preventDefault(); moved = false; } }, true);
  el.addEventListener('keydown', (e) => { if (e.key === 'Escape' && dragging) end(false); });
  if (label) el.setAttribute('aria-description', label);
  el.classList.add('is-draggable');
  return el;
}
