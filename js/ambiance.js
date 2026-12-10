// Ambiance sonore de travail, fabriquée sur place (Web Audio) : aucun fichier, aucun service.
// Pluie, bruit doux (« brun ») ou forêt (souffle léger + quelques oiseaux). Volume bas par défaut.
export const KINDS = [['', 'Aucune'], ['pluie', 'Pluie'], ['calme', 'Bruit doux'], ['foret', 'Forêt']];
const KEY = 'classeur-ambiance';
let ctx = null, nodes = [], timers = [], kind = '';
const listeners = new Set();
export const current = () => kind;
export function prefs() { try { return { volume: 0.35, stopWithTimer: true, ...(JSON.parse(localStorage.getItem(KEY)) || {}) }; } catch { return { volume: 0.35, stopWithTimer: true }; } }
export function setPrefs(p) { try { localStorage.setItem(KEY, JSON.stringify({ ...prefs(), ...p })); } catch { /* préférence non gardée */ } if (master) master.gain.value = prefs().volume * 0.6; }
export function subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }
let master = null;

function noiseBuffer(type) {
  const len = ctx.sampleRate * 4, buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch); let last = 0, b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      if (type === 'brown') { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; }
      else if (type === 'pink') { b0 = 0.997 * b0 + w * 0.029591; b1 = 0.985 * b1 + w * 0.032534; b2 = 0.95 * b2 + w * 0.048056; d[i] = (b0 + b1 + b2 + w * 0.05) * 0.9; }
      else d[i] = w;
    }
  }
  return buf;
}
function loop(type, { filter = null, freq = 1000, q = 0.7, gain = 1 } = {}) {
  const src = ctx.createBufferSource(); src.buffer = noiseBuffer(type); src.loop = true;
  let out = src;
  if (filter) { const f = ctx.createBiquadFilter(); f.type = filter; f.frequency.value = freq; f.Q.value = q; out.connect(f); out = f; nodes.push(f); }
  const g = ctx.createGain(); g.gain.value = gain; out.connect(g); g.connect(master);
  src.start(); nodes.push(src, g);
  return g;
}
function drops() { // gouttes : petits clics filtrés, au hasard
  const t = setInterval(() => {
    for (let k = 0; k < 3; k++) {
      const o = ctx.createBufferSource(); o.buffer = ctx.createBuffer(1, 400, ctx.sampleRate); const d = o.buffer.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / 60);
      const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 2000 + Math.random() * 4000; f.Q.value = 2;
      const g = ctx.createGain(); g.gain.value = 0.08 + Math.random() * 0.12; const p = ctx.createStereoPanner?.(); 
      o.connect(f); f.connect(g); if (p) { p.pan.value = Math.random() * 2 - 1; g.connect(p); p.connect(master); } else g.connect(master);
      o.start(ctx.currentTime + Math.random() * 0.2);
    }
  }, 180);
  timers.push(t);
}
function birds() { // un chant bref de temps en temps
  const sing = () => {
    if (kind !== 'foret') return;
    const t0 = ctx.currentTime, n = 2 + Math.floor(Math.random() * 4), base = 2600 + Math.random() * 1600;
    for (let i = 0; i < n; i++) {
      const o = ctx.createOscillator(), g = ctx.createGain(), s = t0 + i * 0.16;
      o.type = 'sine'; o.frequency.setValueAtTime(base, s); o.frequency.exponentialRampToValueAtTime(base * (1.2 + Math.random() * 0.4), s + 0.08);
      g.gain.setValueAtTime(0.0001, s); g.gain.exponentialRampToValueAtTime(0.05, s + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, s + 0.12);
      o.connect(g); g.connect(master); o.start(s); o.stop(s + 0.14);
    }
    timers.push(setTimeout(sing, 3000 + Math.random() * 7000));
  };
  timers.push(setTimeout(sing, 1500));
}

export function play(k) {
  stop(false);
  if (!k) { emit(); return; }
  try {
    ctx ||= new (window.AudioContext || window.webkitAudioContext)();
    ctx.resume?.();
    master = ctx.createGain(); master.gain.value = prefs().volume * 0.6; master.connect(ctx.destination); nodes.push(master);
    if (k === 'pluie') { loop('pink', { filter: 'highpass', freq: 500, gain: 0.5 }); loop('white', { filter: 'lowpass', freq: 1800, gain: 0.15 }); drops(); }
    else if (k === 'calme') loop('brown', { filter: 'lowpass', freq: 600, gain: 0.9 });
    else if (k === 'foret') { loop('pink', { filter: 'bandpass', freq: 900, q: 0.4, gain: 0.25 }); birds(); }
    kind = k;
  } catch { kind = ''; }
  emit();
}
export function stop(notify = true) {
  for (const t of timers) { clearInterval(t); clearTimeout(t); }
  timers = [];
  for (const n of nodes) { try { n.stop?.(); } catch { /* déjà arrêté */ } try { n.disconnect(); } catch { /* déjà débranché */ } }
  nodes = []; master = null; kind = '';
  if (notify) emit();
}
function emit() { for (const fn of listeners) fn(kind); }
