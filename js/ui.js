// Petits outils d'interface, sans framework. Le texte est toujours inséré via
// textContent : aucune donnée saisie n'est interprétée comme du HTML.

/**
 * Pendant qu'on tape une année dans un champ date, le navigateur signale déjà « 0002 », « 0020 », « 0202 »…
 * Ces valeurs partielles sont ignorées : rien n'est enregistré ni redessiné avant l'année complète.
 */
export function partialDate(el) {
  return !!el && /^(date|month|datetime-local)$/.test(el.type) && !!el.value && Number(el.value.slice(0, 4)) < 1900;
}

const DATE_IDLE_MS = 1200;
/**
 * Champ date en cours de saisie au clavier : on attend que la date soit finie (sortie du champ, Entrée,
 * ou une courte pause) avant d'agir, sinon la page se redessinerait au milieu de la frappe.
 * Hors saisie (sélecteur de date fermé, champ non actif), l'action est immédiate.
 */
function dateSafe(el, fn) {
  let timer = null, last = null;
  const fire = () => { clearTimeout(timer); timer = null; if (!last || partialDate(el)) return; const ev = last; last = null; fn(ev); };
  if (!el.dataset.dateSafe) {
    el.dataset.dateSafe = '1';
    el.addEventListener('blur', () => el.dispatchEvent(new CustomEvent('datesafe-flush')));
    el.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter') el.dispatchEvent(new CustomEvent('datesafe-flush'));
      else el._typedAt = Date.now();
    });
  }
  el.addEventListener('datesafe-flush', fire);
  return (ev) => {
    if (partialDate(el)) return;
    const typing = /^(date|month|datetime-local)$/.test(el.type) && Date.now() - (el._typedAt || 0) < DATE_IDLE_MS;
    if (!typing) { fn(ev); return; }
    last = ev; clearTimeout(timer); timer = setTimeout(fire, DATE_IDLE_MS);
  };
}

export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k === 'vars' && typeof v === 'object') { for (const [vk, vv] of Object.entries(v)) el.style.setProperty(vk, vv); }
    else if ((k === 'onchange' || k === 'oninput') && tag === 'input' && typeof v === 'function') el.addEventListener(k.slice(2), dateSafe(el, v));
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k === 'value') el.value = v;
    else if (k === 'checked') el.checked = !!v;
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, v);
  }
  append(el, children);
  return el;
}
function append(el, children) {
  for (const c of children.flat(Infinity)) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
}

const ICONS = {
  up: '<path d="m18 15-6-6-6 6"/>',
  play: '<polygon points="7 4 20 12 7 20 7 4"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  copy: '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
  alert: '<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/>',
  chevleft: '<path d="m15 18-6-6 6-6"/>',
  chevright: '<path d="m9 18 6-6-6-6"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  book: '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5z"/><path d="M4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5"/>',
  calendar: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
  users: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8"/>',
  home: '<path d="M3 10.5 12 3l9 7.5V21H3z"/><path d="M9 21v-6h6v6"/>',
  briefcase: '<rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  more: '<circle cx="5" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="19" cy="12" r="1.5"/>',
  star: '<path d="m12 2 3.1 6.3 6.9 1-5 4.9 1.2 6.8L12 17.8 5.8 21l1.2-6.8-5-4.9 6.9-1z"/>',
  inbox: '<path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.5 5.1 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.5-6.9A2 2 0 0 0 16.8 4H7.2a2 2 0 0 0-1.7 1.1z"/>',
  file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/>',
  folder: '<path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>',
  link: '<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  print: '<path d="M6 9V2h12v7"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5M12 15V3"/>',
  upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m17 8-5-5-5 5M12 3v12"/>',
  undo: '<path d="M3 7v6h6"/><path d="M21 17a9 9 0 0 0-15-6.7L3 13"/>',
  user: '<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
  trash: '<path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/>',
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
  menu: '<path d="M3 6h18M3 12h18M3 18h18"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
  lock: '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
};

export function icon(name, size = 20) {
  const span = document.createElement('span');
  span.className = 'ico';
  span.setAttribute('aria-hidden', 'true');
  span.innerHTML = `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${ICONS[name] || ''}</svg>`;
  return span;
}

// ───── Toasts (avec action facultative, ex. « Annuler »)
export function toast(message, { action, onAction, kind = 'info', timeout = 6000 } = {}) {
  const host = document.getElementById('toasts');
  const t = h('div', { class: `toast toast-${kind}`, role: kind === 'error' ? 'alert' : 'status' },
    h('span', {}, message));
  if (action) {
    t.append(h('button', { class: 'btn btn-link', onclick: async () => { t.remove(); await onAction(); } }, action));
  }
  t.append(h('button', { class: 'icon-btn', 'aria-label': 'Fermer', onclick: () => t.remove() }, icon('x', 16)));
  host.append(t);
  if (action === 'Annuler') t.dataset.undo = '1';
  // Trois messages au plus : les plus anciens laissent la place, mais un « Annuler » récent reste (un rappel ne le chasse pas).
  while (host.children.length > 3) ([...host.children].find(x => x !== t && !x.dataset.undo) || host.firstElementChild).remove();
  if (timeout) setTimeout(() => t.remove(), timeout);
  return t;
}

// ───── Fenêtres modales
export function modal({ title, body, actions = [], wide = false, onClose }) {
  const backdrop = h('div', { class: 'modal-backdrop' });
  const close = () => { backdrop.remove(); document.removeEventListener('keydown', onKey); onClose && onClose(); };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  const box = h('div', { class: `modal ${wide ? 'modal-wide' : ''}`, role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
    h('header', { class: 'modal-head' }, h('h2', {}, title),
      h('button', { class: 'icon-btn', 'aria-label': 'Fermer', onclick: close }, icon('x'))),
    h('div', { class: 'modal-body' }, body),
    actions.length ? h('footer', { class: 'modal-foot' }, actions.map(a =>
      h('button', { class: `btn ${a.primary ? 'btn-primary' : ''} ${a.danger ? 'btn-danger' : ''}`, type: 'button', 'data-testid': a.testid || null,
        onclick: async (ev) => {
          const btn = ev.currentTarget; const all = [...box.querySelectorAll('.modal-foot .btn')];
          // Pendant une action longue (restauration, import…) : boutons grisés et indicateur, pour ne pas croire que rien ne se passe.
          const t = setTimeout(() => { btn.classList.add('busy'); all.forEach(b => { b.disabled = true; }); box.setAttribute('aria-busy', 'true'); }, 150);
          let r;
          try { r = await a.onClick?.(); } finally { clearTimeout(t); btn.classList.remove('busy'); all.forEach(b => { b.disabled = false; }); box.removeAttribute('aria-busy'); }
          if (r !== false) close();
        } }, a.label))) : null);
  backdrop.append(box);
  backdrop.addEventListener('mousedown', (e) => { if (e.target === backdrop) close(); });
  document.addEventListener('keydown', onKey);
  document.body.append(backdrop);
  const first = box.querySelector('input, select, textarea');
  // Focus immédiat (pas de délai : un délai pourrait détourner une saisie déjà commencée).
  (first || box.querySelector('button')).focus();
  return { close, el: box };
}

export function confirmDialog(title, message, { confirmLabel = 'Confirmer', danger = false } = {}) {
  return new Promise((resolve) => {
    let answered = false;
    modal({ title, body: h('p', {}, message), onClose: () => { if (!answered) resolve(false); },
      actions: [
        { label: 'Annuler', onClick: () => { answered = true; resolve(false); } },
        { label: confirmLabel, primary: !danger, danger, onClick: () => { answered = true; resolve(true); } },
      ] });
  });
}

// ───── Formulaires
export function field(label, input, hint) {
  const id = input.id || `f-${Math.random().toString(36).slice(2, 9)}`;
  input.id = id;
  return h('div', { class: 'field' }, h('label', { for: id }, label), input, hint ? h('small', { class: 'hint' }, hint) : null);
}
export function formData(form) {
  const out = {};
  for (const el of form.querySelectorAll('[name]')) {
    if (el.type === 'checkbox') out[el.name] = el.checked;
    else out[el.name] = el.value.trim();
  }
  return out;
}

export function download(filename, content, mime = 'application/octet-stream') {
  const blob = content instanceof Blob ? content : new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = h('a', { href: url, download: filename });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

// iPad / iPhone : une extension inconnue du système (ex. « .classeur ») rend les fichiers grisés dans le sélecteur.
// Dans ce cas on n'impose pas de filtre : le contenu du fichier est vérifié à la lecture.
export const isApple = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const KNOWN_EXT = new Set(['.json', '.csv', '.txt', '.pdf', '.xlsx', '.png', '.jpg', '.jpeg']);
export function pickerAccept(accept) {
  if (!accept || !isApple()) return accept;
  return accept.split(',').map(x => x.trim()).some(x => x.startsWith('.') && !KNOWN_EXT.has(x.toLowerCase())) ? '' : accept;
}
export function pickFiles({ accept = '', multiple = true } = {}) {
  accept = pickerAccept(accept);
  return new Promise((resolve) => {
    const input = h('input', { type: 'file', accept, multiple, style: { display: 'none' } });
    input.addEventListener('change', () => { resolve([...input.files]); input.remove(); });
    document.body.append(input);
    input.click();
  });
}

export function formatSize(n) {
  if (n == null) return '';
  if (n < 1024) return `${n} o`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} Ko`;
  return `${(n / 1024 / 1024).toFixed(1).replace('.', ',')} Mo`;
}

export function safeUrl(u) {
  try { const url = new URL(u); return ['http:', 'https:'].includes(url.protocol) ? url.href : null; } catch { return null; }
}

export function emptyState(title, text, ...actions) {
  return h('div', { class: 'empty' }, h('p', { class: 'empty-title' }, title), text ? h('p', {}, text) : null, actions.length ? h('div', { class: 'row' }, actions) : null);
}

export function badge(text, kind = '') { return h('span', { class: `badge ${kind ? 'badge-' + kind : ''}` }, text); }

/** Plein écran pour la classe (Échap, changement de page ou bouton Fermer pour sortir).
 *  Renvoie { el, close, set(children) } : set() remplace le contenu sans fermer. */
export function bigOverlay({ testid, label = '', className = '', children = [], fullscreen = true, onClose, onKey } = {}) {
  let closed = false;
  const body = h('div', { class: 'big-body' }, children);
  const close = () => {
    if (closed) return; closed = true;
    ov.remove(); document.removeEventListener('keydown', key); removeEventListener('hashchange', close);
    if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
    onClose?.();
  };
  const key = (e) => { if (e.key === 'Escape') close(); else onKey?.(e); };
  const ov = h('div', { class: `big-overlay ${className}`, 'data-testid': testid, role: 'dialog', 'aria-label': label },
    h('button', { class: 'btn big-close', type: 'button', 'data-testid': `${testid}-close`, onclick: close }, 'Fermer'), body);
  document.body.append(ov); document.addEventListener('keydown', key); addEventListener('hashchange', close);
  if (fullscreen && !navigator.webdriver) {
    ov.requestFullscreen?.().catch(() => {});
    document.addEventListener('fullscreenchange', function f() { if (!document.fullscreenElement && document.body.contains(ov)) { document.removeEventListener('fullscreenchange', f); close(); } });
  }
  return { el: ov, close, set: (ch) => body.replaceChildren(...[].concat(ch).filter(Boolean)) };
}
