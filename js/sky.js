// Ciel animé derrière l'appli (ambiances « sakura » et « nuit de Kyoto ») : le jour, ciel pastel clair ; le soir, ciel de nuit avec
// étoiles qui scintillent, quelques étoiles filantes, lune et rayons, ombre de Tokyo à l'horizon, collines et brume.
// Tout est dessiné sur l'appareil (un seul <canvas> derrière la page, rien n'est téléchargé).
// Réglages › Apparence › Ciel : animé (par défaut), fixe, ou sans ciel. Fixe si l'appareil demande moins d'animations.
// Jamais imprimé ; l'animation s'arrête quand l'onglet est caché.
import * as store from './store.js';

export const SKY_MODES = [['anime', 'Ciel animé (étoiles, étoiles filantes, lune)'], ['fixe', 'Ciel fixe (sans animation)'], ['non', 'Sans ciel']];
// Navigateur piloté par un robot (tests automatiques) : ciel fixe par défaut, pour ne pas les ralentir.
export const skyMode = () => { const def = navigator.webdriver ? 'fixe' : 'anime'; let m = def; try { m = store.getSettings().sky || def; } catch { /* stockage pas prêt */ } return SKY_MODES.some(x => x[0] === m) ? m : def; };

// Décor de saison : neige en hiver, pétales au printemps, lucioles en été, feuilles en automne.
export const SEASON_MODES = [['auto', 'Selon la saison'], ['hiver', 'Hiver : neige'], ['printemps', 'Printemps : pétales'], ['ete', 'Été : lucioles'], ['automne', 'Automne : feuilles'], ['non', 'Sans décor de saison']];
export const seasonOf = (d = new Date()) => { const m = d.getMonth(); return m === 11 || m < 2 ? 'hiver' : m < 5 ? 'printemps' : m < 8 ? 'ete' : 'automne'; };
export const seasonMode = () => { let m = 'auto'; try { m = store.getSettings().skySeason || 'auto'; } catch { /* */ } return SEASON_MODES.some(x => x[0] === m) ? m : 'auto'; };
export const currentSeason = () => { const m = seasonMode(); return m === 'auto' ? seasonOf() : m; };
let SEASON = 'non', fall = [];
let DAY = false;   // ciel de jour clair (ambiance sakura en mode clair)
let cv = null, ctx = null, W = 0, H = 0, DPR = 1, raf = 0, last = 0, t = 0, animate = false;
let layers = [], shoots = [], nextShoot = 2, motes = [], ridges = [], moon = null, rays = null, mist = null, city = null;

const rnd = (a, b) => a + Math.random() * (b - a);
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const ss = (a, b, x) => { const k = Math.min(1, Math.max(0, (x - a) / (b - a))); return k * k * (3 - 2 * k); };
const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };

// Bruit de valeur (texture de la lune, profil des collines)
const P = new Uint8Array(512), VAL = new Float32Array(256);
{ const p = [...Array(256).keys()]; for (let i = 255; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; } for (let i = 0; i < 512; i++) P[i] = p[i & 255]; for (let i = 0; i < 256; i++) VAL[i] = Math.random(); }
function vnoise(x, y) { const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, X = xi & 255, Y = yi & 255;
  const a = VAL[P[P[X] + Y]], b = VAL[P[P[X + 1] + Y]], c = VAL[P[P[X] + Y + 1]], d = VAL[P[P[X + 1] + Y + 1]];
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf); return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v; }
function fbm(x, y, o = 4) { let s = 0, a = .5, f = 1, n = 0; for (let i = 0; i < o; i++) { s += a * vnoise(x * f, y * f); n += a; a *= .5; f *= 2.03; x += 17.3; } return s / n; }

const SPR = {};
function sprite(color) {
  if (SPR[color]) return SPR[color];
  const size = 64, c = canvas(size, size), g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, color); r.addColorStop(.25, color.replace(/[\d.]+\)$/, '.55)')); r.addColorStop(1, color.replace(/[\d.]+\)$/, '0)'));
  g.fillStyle = r; g.fillRect(0, 0, size, size); return (SPR[color] = c);
}
const COLORS = ['rgba(255,255,255,1)', 'rgba(255,220,244,1)', 'rgba(230,215,255,1)'];
const DAY_COLORS = ['rgba(255,255,255,1)', 'rgba(255,150,215,1)', 'rgba(180,150,255,1)', 'rgba(130,215,240,1)'];
let bokeh = [], clouds = [];
// petit nuage doux : plusieurs bulles blanches, liseré nacré
function cloud(x, y, w, a) {
  ctx.save(); ctx.globalAlpha = a; ctx.fillStyle = 'rgba(255,255,255,.85)'; ctx.shadowColor = 'rgba(220,190,255,.6)'; ctx.shadowBlur = 14;
  const hgt = w * .22; ctx.beginPath();
  [[0, .55, .3], [.22, .35, .34], [.45, .25, .38], [.68, .38, .3], [.86, .58, .22]].forEach(([fx, fy, fr]) => { ctx.moveTo(x + w * fx + w * fr * .6, y + hgt * fy); ctx.arc(x + w * fx, y + hgt * fy, w * fr * .6, 0, 6.28); });
  ctx.rect(x - w * .05, y + hgt * .45, w * 1.0, hgt * .5); ctx.fill(); ctx.restore();
}
const trail = () => DAY ? '255,120,200' : '255,209,239';
const moonPos = () => [W * .3, Math.max(70, H * .15)];

function makeMoon() {
  const R = Math.max(22, Math.min(W, H) * .045), S = Math.ceil(R * 2 * DPR) + 4, c = canvas(S, S), g = c.getContext('2d'), id = g.createImageData(S, S), D = id.data, rr = R * DPR;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const d = Math.hypot(x - S / 2, y - S / 2) / rr; if (d > 1.02) continue;
    const m = fbm(x / rr * 2.2, y / rr * 2.2, 5), maria = ss(.5, .64, m) * .06, limb = Math.pow(1 - Math.min(1, d) ** 2, .35);
    const k = (1 - maria) * (.72 + .28 * limb), i = (y * S + x) * 4;
    D[i] = 255 * k; D[i + 1] = (236 - 26 * (1 - limb)) * k; D[i + 2] = (250 - 10 * (1 - limb)) * k; D[i + 3] = 255 * Math.min(1, (1.02 - d) * 50); }
  g.putImageData(id, 0, 0); return { img: c, R };
}
function makeRays(R) {
  const L = Math.max(W, H) * 1.15, c = canvas(L, L), g = c.getContext('2d'); g.translate(L / 2, L / 2); g.filter = 'blur(6px)'; g.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 14; i++) { const a = rnd(-.1, 1.9), w = rnd(.012, .04), len = L * rnd(.3, .5);
    const lg = g.createRadialGradient(0, 0, 0, 0, 0, len); lg.addColorStop(0, `rgba(255,215,240,${rnd(.1, .2)})`); lg.addColorStop(1, 'rgba(255,215,240,0)');
    g.fillStyle = lg; g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, len, a - w, a + w); g.closePath(); g.fill(); }
  g.strokeStyle = 'rgba(230,210,255,.06)'; g.lineWidth = R * .5; g.beginPath(); g.arc(0, 0, R * 4.2, 0, 6.28); g.stroke();
  return { img: c, L };
}
function makeMist() {
  const w = W * 2, h = 220, c = canvas(w, h), g = c.getContext('2d');
  for (let i = 0; i < 60; i++) { const x = rnd(0, w), y = rnd(h * .3, h * .75), rx = rnd(80, 260), ry = rx * rnd(.12, .22), a = rnd(.05, .14);
    [x - w, x, x + w].forEach(xx => { g.save(); g.translate(xx, y); g.scale(1, ry / rx); const rg = g.createRadialGradient(0, 0, 0, 0, 0, rx);
      rg.addColorStop(0, `rgba(255,214,240,${a})`); rg.addColorStop(1, 'rgba(255,214,240,0)'); g.fillStyle = rg; g.beginPath(); g.arc(0, 0, rx, 0, 6.28); g.fill(); g.restore(); }); }
  return { img: c, w, h };
}
// Ombre de Tokyo : immeubles, tour de Tokyo et Skytree en silhouette lilas, fenêtres et balises
function makeCity() {
  const B = H * .77, c = canvas(W * DPR, H * DPR), g = c.getContext('2d'); g.scale(DPR, DPR);
  const sil = new Path2D(), lights = [], beacons = [];
  for (let x = -30; x < W + 30;) { const w = rnd(16, 54), mid = Math.exp(-(((x / W) - .58) ** 2) / .06);
    const h = H * (rnd(.02, .07) + mid * rnd(.03, .13)); sil.rect(x, B - h, w + .5, h + 2);
    if (Math.random() < .3) sil.rect(x + w * .3, B - h - h * rnd(.06, .16), w * .4, h * .2);
    if (Math.random() < .18) { sil.rect(x + w * .5 - .6, B - h - rnd(10, 26), 1.2, 30); beacons.push([x + w * .5, B - h - 24]); }
    for (let k = 0; k < Math.round(w * h / 1400); k++) if (Math.random() < .5) lights.push({ x: x + rnd(3, w - 3), y: B - rnd(4, h - 4), ph: rnd(0, 6.28), sp: rnd(.1, .4), c: pick(['255,214,240', '255,236,200', '210,225,255']) });
    x += w + rnd(0, 6); }
  const tx = W * .36, th = H * .3, tb = th * .3, tower = new Path2D(); tower.moveTo(tx - tb / 2, B);
  tower.quadraticCurveTo(tx - tb * .12, B - th * .45, tx - th * .012, B - th * .82); tower.lineTo(tx - 1.2, B - th); tower.lineTo(tx + 1.2, B - th); tower.lineTo(tx + th * .012, B - th * .82);
  tower.quadraticCurveTo(tx + tb * .12, B - th * .45, tx + tb / 2, B); tower.lineTo(tx + tb * .2, B); tower.quadraticCurveTo(tx, B - th * .16, tx - tb * .2, B); tower.closePath();
  sil.addPath(tower); sil.rect(tx - th * .055, B - th * .56, th * .11, th * .035); sil.rect(tx - th * .028, B - th * .79, th * .056, th * .022); beacons.push([tx, B - th]);
  const sx = W * .7, sh = H * .44, sw = sh * .06, st = new Path2D(); st.moveTo(sx - sw / 2, B); st.quadraticCurveTo(sx - sw * .2, B - sh * .5, sx - sw * .12, B - sh * .85); st.lineTo(sx - .9, B - sh); st.lineTo(sx + .9, B - sh); st.lineTo(sx + sw * .12, B - sh * .85);
  st.quadraticCurveTo(sx + sw * .2, B - sh * .5, sx + sw / 2, B); st.closePath(); sil.addPath(st);
  sil.ellipse(sx, B - sh * .55, sw * .55, sh * .022, 0, 0, 6.28); sil.ellipse(sx, B - sh * .7, sw * .38, sh * .014, 0, 0, 6.28); beacons.push([sx, B - sh]);
  const gr = g.createLinearGradient(0, B - H * .45, 0, B); if (DAY) { gr.addColorStop(0, 'rgba(176,150,225,.42)'); gr.addColorStop(.7, 'rgba(200,170,232,.36)'); gr.addColorStop(1, 'rgba(240,200,235,.25)'); }
  else { gr.addColorStop(0, 'rgba(78,50,128,.72)'); gr.addColorStop(.7, 'rgba(110,70,150,.62)'); gr.addColorStop(1, 'rgba(170,110,180,.4)'); }
  g.fillStyle = gr; g.fill(sil);
  g.save(); g.clip(tower); g.strokeStyle = 'rgba(200,170,240,.12)'; g.lineWidth = .6;
  for (let k = 0; k < 14; k++) { const y = B - th * k / 16; g.beginPath(); g.moveTo(tx - tb, y); g.lineTo(tx + tb, y - th * .05); g.moveTo(tx + tb, y); g.lineTo(tx - tb, y - th * .05); g.stroke(); } g.restore();
  const mg = g.createLinearGradient(0, B - H * .08, 0, B + 4); mg.addColorStop(0, DAY ? 'rgba(255,240,250,0)' : 'rgba(220,150,205,0)'); mg.addColorStop(1, DAY ? 'rgba(255,240,250,.6)' : 'rgba(225,155,210,.5)'); g.fillStyle = mg; g.fillRect(0, B - H * .08, W, H * .08 + 6);
  return { img: c, lights: DAY ? [] : lights.slice(0, 160), beacons };
}
const newMote = (anyY) => ({ x: rnd(0, W), y: anyY ? rnd(0, H) : H + 10, vy: -rnd(6, 18), vx: rnd(-4, 4), r: rnd(.6, 2), ph: rnd(0, 6.28), sp: rnd(.8, 2.2), c: DAY ? pick(['255,150,210', '170,150,255']) : pick(['255,205,235', '255,225,190']) });

const LEAF_COLORS = ['#e8873a', '#d9542f', '#f2b544', '#b5532c', '#c9762e'];
function newFall(anyY) {
  const base = { x: rnd(-20, W + 20), y: anyY ? rnd(-H * .1, H) : rnd(-60, -10), ph: rnd(0, 6.28), rot: rnd(0, 6.28) };
  if (SEASON === 'hiver') return { ...base, r: rnd(1.2, 3.6), vy: rnd(14, 42), sw: rnd(6, 18) };
  if (SEASON === 'printemps') return { ...base, s: rnd(5, 10), vy: rnd(18, 38), vx: rnd(4, 16), sw: rnd(10, 26), vr: rnd(-1.5, 1.5), fl: rnd(1.2, 3), c: pick(['#ffd3e6', '#ffc0dc', '#fff0f6']) };
  if (SEASON === 'automne') return { ...base, s: rnd(8, 15), vy: rnd(20, 45), vx: rnd(-6, 14), sw: rnd(16, 34), vr: rnd(-1.2, 1.2), fl: rnd(.8, 2), c: pick(LEAF_COLORS) };
  return { ...base, y: rnd(H * .35, H * .95), r: rnd(1.2, 2.4), vx: rnd(-8, 8), vy: rnd(-6, 6), sp: rnd(.6, 1.6) };   // été : lucioles (pollen doré le jour)
}
function drawSeason(dt) {
  if (!fall.length) return;
  fall.forEach((f, k) => {
    if (SEASON === 'ete') {
      f.x += (f.vx + Math.sin(t * .5 + f.ph) * 6) * dt; f.y += (f.vy + Math.cos(t * .4 + f.ph) * 5) * dt;
      if (f.x < -20 || f.x > W + 20 || f.y < H * .25 || f.y > H) fall[k] = newFall(true);
      const a = Math.max(0, Math.sin(t * f.sp + f.ph)) ** 2; ctx.globalCompositeOperation = DAY ? 'source-over' : 'lighter'; ctx.globalAlpha = (DAY ? .55 : .9) * a;
      const s = f.r * 10; ctx.drawImage(sprite(DAY ? 'rgba(240,190,90,1)' : 'rgba(225,255,150,1)'), f.x - s / 2, f.y - s / 2, s, s); return;
    }
    f.y += f.vy * dt; f.x += ((f.vx || 0) + Math.sin(t * .8 + f.ph) * f.sw * .6) * dt; f.rot += (f.vr || 0) * dt;
    if (f.y > H + 20 || f.x > W + 40 || f.x < -40) fall[k] = newFall(false);
    ctx.globalCompositeOperation = 'source-over';
    if (SEASON === 'hiver') {
      ctx.globalAlpha = .85; const s = f.r * 4; ctx.drawImage(sprite('rgba(255,255,255,1)'), f.x - s / 2, f.y - s / 2, s, s);
      if (DAY) { ctx.globalAlpha = .45; ctx.strokeStyle = 'rgba(160,150,220,.8)'; ctx.lineWidth = .6; ctx.beginPath(); ctx.arc(f.x, f.y, f.r * .8, 0, 6.28); ctx.stroke(); }
      return;
    }
    ctx.save(); ctx.translate(f.x, f.y); ctx.rotate(f.rot); ctx.scale(Math.cos(t * f.fl + f.ph), 1); ctx.globalAlpha = .9; ctx.fillStyle = f.c;
    const s = f.s; ctx.beginPath();
    if (SEASON === 'printemps') { ctx.moveTo(0, s * .55); ctx.bezierCurveTo(-s * .5, s * .25, -s * .5, -s * .4, -s * .15, -s * .55); ctx.lineTo(0, -s * .42); ctx.lineTo(s * .15, -s * .55); ctx.bezierCurveTo(s * .5, -s * .4, s * .5, s * .25, 0, s * .55); ctx.fill(); }
    else { ctx.moveTo(0, -s * .6); ctx.bezierCurveTo(s * .45, -s * .3, s * .4, s * .3, 0, s * .6); ctx.bezierCurveTo(-s * .4, s * .3, -s * .45, -s * .3, 0, -s * .6); ctx.fill();
      ctx.strokeStyle = 'rgba(90,40,20,.45)'; ctx.lineWidth = .7; ctx.beginPath(); ctx.moveTo(0, -s * .55); ctx.lineTo(0, s * .75); ctx.stroke(); }
    ctx.restore();
  });
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
}
function build() {
  const area = (W * H) / (1440 * 900);
  layers = (DAY ? [70, 60, 30] : [210, 66, 16]).map((n, li) => Array.from({ length: Math.round(n * area) }, () => ({
    x: Math.random() * W, y: Math.random() * H * (DAY ? .65 : .55), r: [rnd(.4, 1), rnd(.9, 1.7), rnd(1.6, 2.6)][li], c: pick(DAY ? DAY_COLORS : COLORS),
    ph: Math.random() * 6.28, sp: rnd(.6, 2.2) * (li === 2 ? .8 : 1), sparkle: li === 2 ? Math.random() < (DAY ? .9 : .75) : li === 1 && Math.random() < (DAY ? .3 : .18), rot: Math.random() * 6.28, depth: [.15, .4, .9][li] })));
  motes = Array.from({ length: Math.round(16 * Math.min(1.4, W / 1280)) }, () => newMote(true));
  SEASON = currentSeason();
  const n = { hiver: 90, printemps: 34, ete: 26, automne: 26 }[SEASON] || 0;
  fall = Array.from({ length: Math.round(n * Math.min(1.5, area + .2)) }, () => newFall(true));
  clouds = DAY ? Array.from({ length: 7 }, (_, i) => ({ x: rnd(0, W), y: H * rnd(.08, .5), w: rnd(140, 300), sp: rnd(4, 10), a: rnd(.45, .75), seed: i * 7.3 })) : [];
  bokeh = DAY ? Array.from({ length: 14 }, () => ({ x: Math.random() * W, y: Math.random() * H * .7, r: rnd(50, 170), c: pick(['255,170,220', '205,180,255', '150,225,245', '255,200,170']), a: rnd(.12, .28), sp: rnd(.02, .07), ph: Math.random() * 6.28 })) : [];
  moon = makeMoon(); rays = makeRays(moon.R); mist = makeMist(); city = makeCity();
  ridges = [0, 1, 2].map(i => { const pts = [], base = H * (.75 + i * .075), seed = 3 + i * 13.7;
    for (let x = -90; x <= W + 90; x += 4) pts.push([x, base - (fbm(x * .0018 + seed, seed, 2) - .5) * (120 - i * 30)]); return { pts, i }; });
}

function sparkle(x, y, len, rot, a, lw, color = '#fff') {
  ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.strokeStyle = color; ctx.lineCap = 'round'; ctx.lineWidth = lw; ctx.globalAlpha = a * .9;
  ctx.beginPath(); ctx.moveTo(-len, 0); ctx.lineTo(len, 0); ctx.moveTo(0, -len); ctx.lineTo(0, len); ctx.stroke();
  ctx.lineWidth = lw * .55; ctx.globalAlpha = a * .4; const l2 = len * .45; ctx.rotate(Math.PI / 4); ctx.beginPath(); ctx.moveTo(-l2, 0); ctx.lineTo(l2, 0); ctx.moveTo(0, -l2); ctx.lineTo(0, l2); ctx.stroke(); ctx.restore();
}
const RIDGE = [['rgba(170,120,210,.85)', 'rgba(110,70,160,.95)'], ['#5a3a8e', '#352062'], ['#2b1849', '#150a28']];
const RIDGE_DAY = [['rgba(255,214,236,.75)', 'rgba(246,196,228,.85)'], ['rgba(228,204,246,.85)', 'rgba(212,186,242,.92)'], ['rgba(204,180,238,.9)', 'rgba(188,162,232,.96)']];
function drawMist(y, speed, alpha) { const off = ((t * speed) % mist.w + mist.w) % mist.w; ctx.globalAlpha = alpha; ctx.drawImage(mist.img, -off, y, mist.w, mist.h); ctx.drawImage(mist.img, mist.w - off, y, mist.w, mist.h); ctx.globalAlpha = 1; }

function draw(dt) {
  if (DAY) return drawDay(dt);
  // fond
  const bg = ctx.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, '#0c0822'); bg.addColorStop(.55, '#2a1550'); bg.addColorStop(1, '#b0619e'); ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
  const hx = W * .57, hy = H * .8, hg = ctx.createRadialGradient(hx, hy, 0, hx, hy, W * .6);
  hg.addColorStop(0, `rgba(255,160,205,${.3 + .03 * Math.sin(t * .4)})`); hg.addColorStop(.5, 'rgba(220,120,190,.14)'); hg.addColorStop(1, 'rgba(220,120,190,0)'); ctx.fillStyle = hg; ctx.fillRect(0, 0, W, H);
  // lune, rayons, halo
  const [mx, my] = moonPos(), R = moon.R;
  ctx.globalCompositeOperation = 'lighter';
  ctx.save(); ctx.translate(mx, my); ctx.rotate(t * .012); ctx.globalAlpha = .3 + .08 * Math.sin(t * .5); ctx.drawImage(rays.img, -rays.L / 2, -rays.L / 2); ctx.restore(); ctx.globalAlpha = 1;
  const mg = ctx.createRadialGradient(mx, my, R * .8, mx, my, R * 7); mg.addColorStop(0, `rgba(255,205,238,${.34 + .04 * Math.sin(t * .8)})`); mg.addColorStop(.3, 'rgba(255,190,230,.14)'); mg.addColorStop(1, 'rgba(255,190,230,0)');
  ctx.fillStyle = mg; ctx.fillRect(mx - R * 7, my - R * 7, R * 14, R * 14);
  drawStars(dt);
  ctx.drawImage(moon.img, mx - moon.img.width / DPR / 2, my - moon.img.height / DPR / 2, moon.img.width / DPR, moon.img.height / DPR);
  drawLand(dt);
}

function drawStars(dt) {
  ctx.globalCompositeOperation = DAY ? 'source-over' : 'lighter';
  // étoiles
  layers.forEach(L => L.forEach(s => {
    const tw = .5 + .5 * Math.sin(t * s.sp + s.ph), a = .25 + .75 * tw * tw, x = ((s.x - t * 6 * s.depth) % W + W) % W, r = s.r * (.75 + .5 * tw);
    ctx.globalAlpha = a; const g = r * 9; ctx.drawImage(sprite(s.c), x - g / 2, s.y - g / 2, g, g);
    if (s.sparkle) sparkle(x, s.y, r * (5 + 9 * tw) * (DAY ? 1.15 : 1), s.rot + t * .15, a, Math.max(.6, r * (DAY ? .55 : .45)), DAY ? s.c.replace(',1)', ',.9)') : '#fff'); }));
  ctx.globalAlpha = 1;
  // étoiles filantes
  nextShoot -= dt;
  if (nextShoot <= 0) { nextShoot = rnd(5, 10); const ang = rnd(.35, .6); shoots.push({ x: rnd(W * .3, W * 1.05), y: rnd(-20, H * .25), vx: -Math.cos(ang) * rnd(700, 1000), vy: Math.sin(ang) * rnd(700, 1000), life: 0, max: rnd(.9, 1.4) }); }
  shoots = shoots.filter(s => (s.life += dt) < s.max);
  shoots.forEach(s => { const a = Math.sin(Math.PI * s.life / s.max), hx2 = s.x + s.vx * s.life, hy2 = s.y + s.vy * s.life, tx = hx2 - s.vx * .14, ty = hy2 - s.vy * .14;
    const lg = ctx.createLinearGradient(hx2, hy2, tx, ty); lg.addColorStop(0, `rgba(255,255,255,${a})`); lg.addColorStop(.2, `rgba(${trail()},${a * .8})`); lg.addColorStop(1, `rgba(${trail()},0)`);
    ctx.strokeStyle = lg; ctx.lineWidth = 2.2; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(hx2, hy2); ctx.lineTo(tx, ty); ctx.stroke();
    ctx.globalAlpha = a; ctx.drawImage(sprite('rgba(255,255,255,1)'), hx2 - 13, hy2 - 13, 26, 26); ctx.globalAlpha = 1; });
  ctx.globalCompositeOperation = 'source-over';
}
function drawLand(dt) {
  // ville, brume, collines
  ctx.drawImage(city.img, 0, 0, W, H);
  ctx.globalCompositeOperation = 'lighter';
  city.lights.forEach(l => { ctx.globalAlpha = .25 + .35 * (.5 + .5 * Math.sin(t * l.sp + l.ph)); ctx.drawImage(sprite(`rgba(${l.c},1)`), l.x - 2.5, l.y - 2.5, 5, 5); });
  city.beacons.forEach(([x, y], i) => { ctx.globalAlpha = .2 + .8 * Math.max(0, Math.sin(t * 2.2 + i * 1.3)) ** 3; ctx.drawImage(sprite('rgba(255,120,190,1)'), x - 5, y - 5, 10, 10); });
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  drawMist(H * .66, 7, .9);
  ridges.forEach(({ pts, i }) => {
    ctx.beginPath(); ctx.moveTo(pts[0][0], H); pts.forEach(p => ctx.lineTo(p[0], p[1])); ctx.lineTo(pts[pts.length - 1][0], H); ctx.closePath();
    const g = ctx.createLinearGradient(0, H * .6, 0, H); g.addColorStop(0, (DAY ? RIDGE_DAY : RIDGE)[i][0]); g.addColorStop(1, (DAY ? RIDGE_DAY : RIDGE)[i][1]); ctx.fillStyle = g; ctx.fill();
    ctx.strokeStyle = DAY ? `rgba(255,255,255,${.6 - i * .12})` : `rgba(255,205,240,${.28 - i * .07})`; ctx.lineWidth = 1; ctx.beginPath(); pts.forEach((p, k) => k ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])); ctx.stroke();
    if (i === 0) drawMist(H * .72, 12, .8); if (i === 1) drawMist(H * .8, 18, .5); });
  // poussières de lumière qui montent
  ctx.globalCompositeOperation = DAY ? 'source-over' : 'lighter';
  motes.forEach((m, k) => { m.y += m.vy * dt; m.x += (m.vx + Math.sin(t * .7 + m.ph) * 6) * dt; if (m.y < -20) motes[k] = newMote(false);
    const tw = .5 + .5 * Math.sin(t * m.sp + m.ph); ctx.globalAlpha = .15 + .45 * tw; const s = m.r * 10 * (.7 + .5 * tw); ctx.drawImage(sprite(`rgba(${m.c},1)`), m.x - s / 2, m.y - s / 2, s, s); });
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  drawSeason(dt);
}
// Ciel de jour : dégradé pastel, halos de lumière qui flottent, étoiles nacrées, ombre de Tokyo pâle, collines claires
function drawDay(dt) {
  const bg = ctx.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, '#ffe1f3'); bg.addColorStop(.55, '#efe3ff'); bg.addColorStop(1, '#dff6fb'); ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
  const [sx, sy] = moonPos(), sg = ctx.createRadialGradient(sx, sy, 0, sx, sy, Math.max(W, H) * .45);
  sg.addColorStop(0, `rgba(255,250,240,${.75 + .05 * Math.sin(t * .5)})`); sg.addColorStop(.25, 'rgba(255,235,245,.35)'); sg.addColorStop(1, 'rgba(255,235,245,0)'); ctx.fillStyle = sg; ctx.fillRect(0, 0, W, H);
  bokeh.forEach(b => { const x = b.x + Math.sin(t * b.sp + b.ph) * 40, y = b.y + Math.cos(t * b.sp * .8 + b.ph) * 30;
    const rg = ctx.createRadialGradient(x, y, 0, x, y, b.r); rg.addColorStop(0, `rgba(${b.c},${b.a})`); rg.addColorStop(1, `rgba(${b.c},0)`); ctx.fillStyle = rg; ctx.beginPath(); ctx.arc(x, y, b.r, 0, 6.28); ctx.fill(); });
  clouds.forEach(c => { c.x += c.sp * dt; if (c.x > W + 40) c.x = -c.w - 40; cloud(c.x, c.y + Math.sin(t * .2 + c.seed) * 4, c.w, c.a); });
  drawStars(dt);
  drawLand(dt);
}

function loop(now) {
  raf = 0;
  const dt = Math.min(.1, (now - last) / 1000);
  if (dt >= 1 / 31) { last = now; t += dt; draw(dt); }   // environ 30 images par seconde : suffisant et économe
  if (animate && !document.hidden) raf = requestAnimationFrame(loop);
}
function resize() {
  if (!cv) return;
  DPR = Math.min(1.5, window.devicePixelRatio || 1); W = innerWidth; H = innerHeight;
  cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR); ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  build(); draw(0);
}
function start() {
  if (raf) cancelAnimationFrame(raf), raf = 0;
  if (animate && !document.hidden) { last = performance.now(); raf = requestAnimationFrame(loop); }
}
function stop() {
  if (raf) cancelAnimationFrame(raf); raf = 0;
  cv?.remove(); cv = null; ctx = null; delete document.documentElement.dataset.sky;
}

/** À appeler après chaque application du thème : montre, fige ou retire le ciel. */
export function sync() {
  const root = document.documentElement, mode = skyMode();
  const on = mode !== 'non' && ['sakura', 'kyoto'].includes(root.dataset.ambiance) && typeof HTMLCanvasElement !== 'undefined';
  const day = root.dataset.mode !== 'sombre';
  if (!on) { if (cv) stop(); return; }
  const reduce = !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const wantAnim = mode === 'anime' && !reduce;
  if (cv && (day !== DAY || currentSeason() !== SEASON)) { DAY = day; resize(); }
  DAY = day;
  if (!cv) {
    cv = document.createElement('canvas'); cv.id = 'neko-sky'; cv.setAttribute('aria-hidden', 'true'); cv.dataset.testid = 'neko-sky';
    ctx = cv.getContext('2d'); if (!ctx) { cv = null; return; }
    document.body.prepend(cv); root.dataset.sky = 'on'; resize();
  }
  root.dataset.sky = 'on'; cv.dataset.variant = DAY ? 'jour' : 'nuit'; cv.dataset.season = SEASON;
  cv.dataset.anim = wantAnim ? 'on' : 'off';
  if (wantAnim !== animate || (wantAnim && !raf)) { animate = wantAnim; start(); }
}
addEventListener('resize', () => { if (cv) resize(); });
document.addEventListener('visibilitychange', () => { if (cv) start(); });
