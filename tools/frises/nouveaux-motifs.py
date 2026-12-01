#!/usr/bin/env python3
"""Ajoute des motifs originaux (CC0) à data/frises/frises.json : 10 par niveau et par type (identifiants -06 à -15).
Les motifs existants ne sont jamais modifiés. Relancer le script ne crée pas de doublon (il remplace seulement -06 à -15).
Repère : unité = un interligne Seyès, y = 0 ligne de base, y négatif vers le haut.
Usage : python3 tools/frises/nouveaux-motifs.py
"""
import json, math, pathlib

ROOT = pathlib.Path(__file__).resolve().parents[2]
LIB = ROOT / 'data' / 'frises' / 'frises.json'

def f(v):
    v = round(v, 3)
    return ('%g' % v) if v != int(v) else str(int(v))

# ───────────────────────── Tracés : segments ('L', p0, p1) ou ('C', p0, c1, c2, p1)
class Path:
    def __init__(self, x, y): self.start = (x, y); self.cur = (x, y); self.segs = []; self.closed = False
    def L(self, x, y): self.segs.append(('L', self.cur, (x, y))); self.cur = (x, y); return self
    def C(self, a, b, c, d, x, y): self.segs.append(('C', self.cur, (a, b), (c, d), (x, y))); self.cur = (x, y); return self
    def Z(self):
        if self.cur != self.start: self.segs.append(('L', self.cur, self.start))
        self.closed = True; self.cur = self.start; return self
    def d(self):
        out = ['M %s %s' % (f(self.start[0]), f(self.start[1]))]
        segs = self.segs[:-1] if self.closed and self.segs and self.segs[-1][0] == 'L' and self.segs[-1][2] == self.start else self.segs
        for s in segs:
            if s[0] == 'L': out.append('L %s %s' % (f(s[2][0]), f(s[2][1])))
            else: out.append('C %s %s %s %s %s %s' % tuple(f(v) for v in (*s[2], *s[3], *s[4])))
        if self.closed: out.append('Z')
        return ' '.join(out)
    def points(self):
        pts = [self.start]
        for s in self.segs: pts += [s[2]] if s[0] == 'L' else [s[2], s[3], s[4]]
        return pts

def seg_at(s, t):
    if s[0] == 'L':
        (x0, y0), (x1, y1) = s[1], s[2]
        return (x0 + (x1 - x0) * t, y0 + (y1 - y0) * t), math.degrees(math.atan2(y1 - y0, x1 - x0))
    p0, p1, p2, p3 = s[1], s[2], s[3], s[4]; u = 1 - t
    x = u**3 * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t**3 * p3[0]
    y = u**3 * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t**3 * p3[1]
    dx = 3 * u * u * (p1[0] - p0[0]) + 6 * u * t * (p2[0] - p1[0]) + 3 * t * t * (p3[0] - p2[0])
    dy = 3 * u * u * (p1[1] - p0[1]) + 6 * u * t * (p2[1] - p1[1]) + 3 * t * t * (p3[1] - p2[1])
    return (x, y), math.degrees(math.atan2(dy, dx))

def arrows(path, every=2):
    """Flèches de sens : au milieu de chaque côté (lignes), une sur deux portions de courbe."""
    out = []
    for i, s in enumerate(path.segs):
        if s[0] == 'L':
            ln = math.dist(s[1], s[2])
            if ln < .9: continue
            (x, y), a = seg_at(s, .6)
        else:
            if i % every: continue
            (x, y), a = seg_at(s, .55)
        out.append({'x': round(x, 4), 'y': round(y, 4), 'angle': round(a, 2)})
    return out[:12]

def stroke(path):
    return {'d': path.d(), 'start': {'x': path.start[0], 'y': path.start[1]}, 'end': {'x': round(path.cur[0], 4), 'y': round(path.cur[1], 4)}, 'arrows': arrows(path)}

def poly(pts, close=True):
    p = Path(*pts[0])
    for q in pts[1:]: p.L(*q)
    return p.Z() if close else p

# ───────────────────────── Primitives calligraphiques (largeur 2 chacune, enchaînées sur la ligne de base)
def bridge(p, x, h, w=2):            # pont
    p.C(x + .35 * w / 2, -1.3 * h / 2 if h > 1 else -.65 * h, x + .62 * w / 2, -h, x + w / 2, -h)
    p.C(x + w / 2 + .45 * w / 2, -h, x + w / 2 + .75 * w / 2, -.55 * h, x + w, 0)
    return ('M %s 0 C %s %s %s %s %s %s C %s %s %s %s %s 0 Z' % tuple(f(v) for v in (x, x + .35 * w / 2, -1.3 * h / 2 if h > 1 else -.65 * h, x + .62 * w / 2, -h, x + w / 2, -h, x + w / 2 + .45 * w / 2, -h, x + w / 2 + .75 * w / 2, -.55 * h, x + w)))
def cup(p, x, h, w=2):               # coupe (on descend puis on remonte) : part de -h
    p.C(x + .25 * w / 2, -.4 * h, x + .5 * w / 2, 0, x + w / 2, 0)
    p.C(x + w / 2 + .5 * w / 2, 0, x + w / 2 + .75 * w / 2, -.4 * h, x + w, -h)
    return ('M %s %s C %s %s %s 0 %s 0 C %s 0 %s %s %s %s Z' % tuple(f(v) for v in (x, -h, x + .25 * w / 2, -.4 * h, x + .5 * w / 2, x + w / 2, x + w / 2 + .5 * w / 2, x + w / 2 + .75 * w / 2, -.4 * h, x + w, -h)))
def loop(p, x, h, w=2, down=False):  # boucle montante (ou descendante sous la ligne)
    s = 1 if down else -1; k = w / 2
    pts = [(.24 * k, .12 * h), (.48 * k, .25 * h), (.72 * k, .44 * h), (.91 * k, .64 * h), (.91 * k, h), (1.15 * k, h), (1.83 * k, h), (1.45 * k, .62 * h), (.72 * k, .44 * h), (.25 * k, .25 * h), (.9 * k, 0), (2 * k, 0)]
    P = [(x + a, s * b) for a, b in pts]
    p.C(*P[0], *P[1], *P[2]); p.C(*P[3], *P[4], *P[5]); p.C(*P[6], *P[7], *P[8]); p.C(*P[9], *P[10], *P[11])
    q = P[2]
    return 'M %s %s C %s %s %s %s %s %s C %s %s %s %s %s %s Z' % tuple(f(v) for v in (*q, *P[3], *P[4], *P[5], *P[6], *P[7], *P[8]))
def wave(p, x, a, w=4):              # une vague complète (crête puis creux), revient à 0
    p.C(x + w / 8, -a * 4 / 3, x + 3 * w / 8, -a * 4 / 3, x + w / 2, 0)
    p.C(x + 5 * w / 8, a * 4 / 3, x + 7 * w / 8, a * 4 / 3, x + w, 0)
    return 'M %s 0 C %s %s %s %s %s 0 Z' % tuple(f(v) for v in (x, x + w / 8, -a * 4 / 3, x + 3 * w / 8, -a * 4 / 3, x + w / 2))

def ring(p, x, h, w=2):              # rond (un « o » lié) posé sur la ligne
    r = h / 2; cx = x + w / 2; k = .5523 * r
    p.C(x + .3 * w / 2, -.2 * h, cx + r * .2, -.05 * h, cx + r, -r)   # liaison vers la droite du rond
    p.C(cx + r, -r - k, cx + k, -h, cx, -h)
    p.C(cx - k, -h, cx - r, -r - k, cx - r, -r)
    p.C(cx - r, -r + k, cx - k, 0, cx, 0)
    p.C(cx + k * .9, 0, x + w - .25, -.1, x + w, 0)
    return 'M %s %s C %s %s %s %s %s %s C %s %s %s %s %s %s C %s %s %s %s %s %s C %s %s %s %s %s %s Z' % tuple(f(v) for v in (
        cx + r, -r, cx + r, -r - k, cx + k, -h, cx, -h, cx - k, -h, cx - r, -r - k, cx - r, -r, cx - r, -r + k, cx - k, 0, cx, 0, cx + k, 0, cx + r, -r + k, cx + r, -r))

def cal_motif(seq):
    """seq : liste de (genre, hauteur). Commence en (0,0) ou (0,-h) pour une coupe."""
    first = seq[0]
    p = Path(0, -first[1] if first[0] == 'cup' else 0)
    fills = []; x = 0; slot = 0
    for kind, h in seq:
        if kind == 'cup' and p.cur[1] == 0: p.L(x, -h) if False else None
        if kind != 'cup' and p.cur[1] != 0:   # on revient sur la ligne avant un pont ou une boucle
            pass
        if kind == 'bridge': fd = bridge(p, x, h); w = 2
        elif kind == 'cup':
            if abs(p.cur[1] + h) > 1e-6: p.C(x - .0, p.cur[1], x, -h * .6, x, -h) if False else None
            fd = cup(p, x, h); w = 2
        elif kind == 'loop': fd = loop(p, x, h); w = 2
        elif kind == 'loopd': fd = loop(p, x, h, down=True); w = 2
        elif kind == 'ring': w = 2 if h <= 2 else 4; fd = ring(p, x, h, w)
        elif kind == 'wave': fd = wave(p, x, h); w = 4
        else: raise ValueError(kind)
        if fd: fills.append({'d': fd, 'paletteSlot': slot % 4}); slot += 1
        x += w
    ys = [y for _, y in p.points()]
    return p, fills, x, math.floor(min(ys) - .05), math.ceil(max(ys) + .05) if max(ys) > .05 else 0

# Les coupes partent d'en haut : pour les mélanger aux autres éléments, on les relie par une montée douce.
def cal_seq_ok(seq):
    out = []; prev_top = None
    for i, (k, h) in enumerate(seq):
        out.append((k, h))
    return out

# ───────────────────────── Bibliothèque des nouveaux motifs
CAL = {
 'CP': [
  ('Grandes vagues', 'Onduler régulièrement', 'Fais monter puis descendre le crayon sans t’arrêter.', [('wave', 1)], ['ondulations']),
  ('Ponts de deux interlignes', 'Ponts réguliers plus hauts', 'Monte jusqu’à la deuxième ligne et redescends sur la ligne de base.', [('bridge', 2), ('bridge', 2)], ['ponts']),
  ('Coupes profondes', 'Coupes régulières', 'Pars en haut, descends jusqu’à la ligne de base puis remonte.', [('cup', 2), ('cup', 2)], ['coupes']),
  ('Les ronds de la chenille', 'Ronds liés', 'Trace un rond en tournant vers la gauche, puis relie-le au suivant.', [('ring', 1), ('ring', 1)], ['liaisons']),
  ('Grandes boucles', 'Boucles montantes de deux interlignes', 'Garde toutes les boucles à la même hauteur.', [('loop', 2), ('loop', 2)], ['boucles montantes']),
  ('Ponts et petites boucles', 'Alterner deux gestes', 'Un pont, puis une petite boucle, et on recommence.', [('bridge', 1), ('loop', 1)], ['ponts', 'boucles montantes']),
  ('Vaguelettes', 'Petites ondulations régulières', 'Fais de petites vagues qui touchent à peine les lignes.', [('wave', .5)], ['ondulations']),
  ('Les arceaux', 'Petits ponts serrés', 'Fais quatre petits ponts serrés, tous de la même taille.', [('bridge', 1)] * 2, ['ponts']),
  ('Boucles qui descendent', 'Boucles sous la ligne', 'Descends sous la ligne, tourne et remonte.', [('loopd', 1), ('loopd', 1)], ['boucles descendantes']),
  ('Ronds et ponts', 'Alterner un rond et un pont', 'Un rond, puis un pont, sans lever le crayon.', [('ring', 1), ('bridge', 1)], ['liaisons', 'ponts']),
 ],
 'CE1': [
  ('Boucles de deux tailles', 'Changer la hauteur des boucles', 'Une petite boucle, puis une grande boucle.', [('loop', 1), ('loop', 2)], ['boucles montantes']),
  ('Ponts et boucles', 'Enchaîner pont et boucle', 'Un pont de deux interlignes puis une petite boucle.', [('bridge', 2), ('loop', 1)], ['ponts', 'boucles montantes']),
  ('Boucles en haut et en bas', 'Alterner le sens des boucles', 'Une boucle au-dessus de la ligne, une boucle en dessous.', [('loop', 1), ('loopd', 1)], ['boucles montantes', 'boucles descendantes']),
  ('Longues boucles descendantes', 'Boucles de deux interlignes sous la ligne', 'Descends loin sous la ligne et remonte bien droit.', [('loopd', 2), ('loopd', 2)], ['boucles descendantes']),
  ('Vagues hautes et basses', 'Changer l’amplitude', 'Une grande vague puis une petite.', [('wave', 1), ('wave', .5)], ['ondulations']),
  ('Ronds et boucles', 'Rond lié puis boucle', 'Un rond, puis une boucle, sans lever le crayon.', [('ring', 1), ('loop', 1)], ['liaisons', 'boucles montantes']),
  ('Grands ronds liés', 'Ronds de deux interlignes', 'Trace de grands ronds bien fermés et relie-les.', [('ring', 2), ('ring', 2)], ['liaisons']),
  ('Pont, pont, boucle', 'Rythme à trois temps', 'Deux ponts puis une boucle, et on recommence.', [('bridge', 1), ('bridge', 1), ('loop', 2), ('loop', 1)], ['ponts', 'boucles montantes']),
  ('Coupes de deux tailles', 'Coupes alternées', 'Une coupe profonde puis une petite coupe.', [('cup', 2), ('cup', 1)], ['coupes']),
  ('Ronds et boucles du bas', 'Rond puis boucle sous la ligne', 'Un rond posé sur la ligne puis une boucle qui descend.', [('ring', 1), ('loopd', 1)], ['liaisons', 'boucles descendantes']),
 ],
 'CE2': [
  ('Lianes hautes', 'Boucles de trois interlignes', 'Monte haut et redescends bien droit sur la ligne.', [('loop', 3), ('loop', 3)], ['boucles montantes']),
  ('Les boucles du l et du e', 'Grandes et petites boucles', 'Une grande boucle (l), puis une petite (e).', [('loop', 3), ('loop', 1)], ['boucles montantes']),
  ('Boucles en miroir', 'Boucles de deux interlignes en haut et en bas', 'Une grande boucle au-dessus, une grande boucle en dessous.', [('loop', 2), ('loopd', 2)], ['boucles montantes', 'boucles descendantes']),
  ('Vague et boucle', 'Enchaîner ondulation et boucle', 'Une vague puis une boucle, sans lever le crayon.', [('wave', 1), ('loop', 2), ('loop', 1)], ['ondulations', 'boucles montantes']),
  ('Ronds et lianes', 'Rond lié puis grande boucle', 'Un rond puis une grande boucle.', [('ring', 1), ('loop', 3)], ['liaisons', 'boucles montantes']),
  ('Collier double', 'Rythme boucle, boucle, pont', 'Deux petites boucles puis un grand pont.', [('loop', 1), ('loop', 1), ('bridge', 2), ('bridge', 1)], ['boucles montantes', 'ponts']),
  ('Les trois ponts', 'Ponts de trois hauteurs', 'Un pont d’un interligne, puis de deux, puis de trois.', [('bridge', 1), ('bridge', 2), ('bridge', 3), ('bridge', 2)], ['ponts']),
  ('Ponts et boucles du bas', 'Pont puis boucle descendante', 'Un pont, puis une boucle qui descend sous la ligne.', [('bridge', 2), ('loopd', 2)], ['ponts', 'boucles descendantes']),
  ('Petits ronds et grands ponts', 'Changer de taille', 'Un petit rond puis un grand pont.', [('ring', 1), ('bridge', 3)], ['liaisons', 'ponts']),
  ('Guirlande de lanternes hautes', 'Boucle haute et vague', 'Une grande boucle puis une vague.', [('loop', 3), ('loop', 2), ('wave', 1)], ['boucles montantes', 'ondulations']),
 ],
 'CM1': [
  ('Escalier de boucles', 'Boucles d’une, deux puis trois hauteurs', 'Fais grandir la boucle à chaque fois, puis recommence.', [('loop', 1), ('loop', 2), ('loop', 3), ('loop', 2)], ['boucles montantes']),
  ('Lianes et ronds', 'Coordonner trois gestes', 'Une grande boucle, un rond, une petite boucle.', [('loop', 3), ('ring', 1), ('loop', 1), ('bridge', 1)], ['boucles montantes', 'liaisons']),
  ('Boucles haut-bas-haut', 'Alterner trois boucles', 'Boucle en haut, boucle en bas, boucle en haut.', [('loop', 2), ('loopd', 2), ('loop', 2), ('loopd', 1)], ['boucles montantes', 'boucles descendantes']),
  ('Les quatre ponts', 'Ponts qui montent puis descendent', 'Pont d’un, de deux, de trois puis de deux interlignes.', [('bridge', 1), ('bridge', 2), ('bridge', 3), ('bridge', 2)], ['ponts']),
  ('Cascade de boucles descendantes', 'Boucles de plus en plus longues', 'Fais descendre la boucle un peu plus à chaque fois.', [('loopd', 1), ('loopd', 2), ('loopd', 3), ('loopd', 2)], ['boucles descendantes']),
  ('Dentelle de boucles', 'Trois petites boucles et un pont', 'Trois petites boucles serrées puis un grand pont.', [('loop', 1), ('loop', 1), ('loop', 1), ('bridge', 2)], ['boucles montantes', 'ponts']),
  ('Vague, rond et liane', 'Enchaîner ondulation, rond et boucle', 'Une vague, un rond puis une grande boucle.', [('wave', 1), ('ring', 1), ('loop', 3)], ['ondulations', 'liaisons', 'boucles montantes']),
  ('Ronds de trois tailles', 'Ronds liés de tailles différentes', 'Un petit rond, un moyen, un grand, puis un moyen.', [('ring', 1), ('ring', 2), ('ring', 3), ('ring', 2)], ['liaisons']),
  ('Volutes du jardin', 'Boucles en haut et ponts', 'Grande boucle, pont, boucle sous la ligne, pont.', [('loop', 3), ('bridge', 1), ('loopd', 2), ('bridge', 1)], ['boucles montantes', 'ponts', 'boucles descendantes']),
  ('Vagues et lanternes basses', 'Ondulations et boucles descendantes', 'Une vague puis deux boucles qui descendent.', [('wave', 1), ('loopd', 2), ('loopd', 1)], ['ondulations', 'boucles descendantes']),
 ],
 'CM2': [
  ('Broderie des cinq gestes', 'Enchaîner cinq gestes différents', 'Pont, boucle, rond, boucle du bas, vague.', [('bridge', 2), ('loop', 3), ('ring', 1), ('loopd', 2), ('wave', 1)], ['ponts', 'boucles montantes', 'liaisons', 'boucles descendantes', 'ondulations']),
  ('Escalier montant et descendant', 'Boucles qui montent puis descendent sous la ligne', 'Boucles d’une, deux, trois hauteurs, puis sous la ligne.', [('loop', 1), ('loop', 2), ('loop', 3), ('loopd', 1), ('loopd', 2), ('loopd', 3)], ['boucles montantes', 'boucles descendantes']),
  ('Guirlande des ronds royaux', 'Ronds et lianes alternés', 'Un rond, une grande boucle, un rond, une petite boucle.', [('ring', 2), ('loop', 3), ('ring', 1), ('loop', 1)], ['liaisons', 'boucles montantes']),
  ('Arabesque des vagues', 'Vagues de trois amplitudes', 'Petite, moyenne puis grande vague.', [('wave', .5), ('wave', 1), ('wave', 1.5)], ['ondulations']),
  ('Dentelle des ponts', 'Ponts serrés et boucles', 'Trois ponts d’un interligne puis une grande boucle, deux fois.', [('bridge', 1), ('bridge', 1), ('bridge', 1), ('loop', 3), ('bridge', 1), ('bridge', 1), ('bridge', 1), ('loopd', 3)], ['ponts', 'boucles montantes', 'boucles descendantes']),
  ('Cascade des ronds', 'Ronds et boucles descendantes', 'Rond, boucle du bas, rond, grande boucle du bas.', [('ring', 1), ('loopd', 1), ('ring', 2), ('loopd', 3)], ['liaisons', 'boucles descendantes']),
  ('Ruban des quatre saisons', 'Vague, pont, coupe et boucle', 'Une vague, un pont, puis une grande boucle et un rond.', [('wave', 1), ('bridge', 2), ('loop', 3), ('ring', 1)], ['ondulations', 'ponts', 'boucles montantes', 'liaisons']),
  ('Volutes en miroir', 'Grandes boucles en haut et en bas', 'Boucle de trois interlignes en haut, puis en bas.', [('loop', 3), ('loopd', 3), ('loop', 2), ('loopd', 2)], ['boucles montantes', 'boucles descendantes']),
  ('Collier des princesses', 'Petites boucles, rond et grand pont', 'Deux petites boucles, un rond, un pont de trois interlignes.', [('loop', 1), ('loop', 1), ('ring', 1), ('bridge', 3)], ['boucles montantes', 'liaisons', 'ponts']),
  ('Grande arabesque', 'Enchaînement long et régulier', 'Garde la même régularité du début à la fin.', [('loop', 2), ('bridge', 1), ('loop', 3), ('bridge', 1), ('ring', 1), ('loopd', 2)], ['boucles montantes', 'ponts', 'liaisons', 'boucles descendantes']),
 ],
}
# Les coupes ne se mélangent pas aux autres gestes (elles partent d’en haut) : on les garde dans des motifs à part.

# ───────────────────────── Motifs géométriques (tracés au quadrillage)
def R(x, y, w, h): return [(x, y), (x + w, y), (x + w, y + h), (x, y + h)]
def T(x0, x1, top, base=0): return [(x0, base), ((x0 + x1) / 2, top), (x1, base)]

def geo(spec):
    """spec : liste d'éléments ('poly', pts, fermé, aplat?) ; renvoie strokes, fills, bornes."""
    strokes, fills = [], []; slot = 0; ys = []
    for kind, pts, closed, fill in spec:
        p = poly(pts, closed); strokes.append(stroke(p)); ys += [y for _, y in pts]
        if closed and fill: fills.append({'d': p.d(), 'paletteSlot': slot % 4}); slot += 1
    return strokes, fills, math.floor(min(ys)), math.ceil(max(ys)) if max(ys) > 0 else 0
def P(pts, closed=True, fill=True): return ('poly', pts, closed, fill)
def zig(x0, n, w, h, base=0): return [(x0 + i * w, base if i % 2 == 0 else base - h) for i in range(n + 1)]

GEO = {
 'CP': [
  ('Les zigzags', 'Tracer des obliques régulières', 'Monte et descends en suivant les carreaux.', 4, [P(zig(0, 2, 2, 4), False)], 'continu'),
  ('Les créneaux', 'Tracer des segments verticaux et horizontaux', 'Monte de deux carreaux, avance, descends, avance.', 4, [P([(0, 0), (0, -2), (2, -2), (2, 0), (4, 0)], False)], 'continu'),
  ('Les escaliers', 'Repérer des marches régulières', 'Monte d’un carreau, avance d’un carreau, puis redescends.', 8, [P([(0, 0), (0, -1), (1, -1), (1, -2), (2, -2), (2, -3), (3, -3), (3, -4), (5, -4), (5, -3), (6, -3), (6, -2), (7, -2), (7, -1), (8, -1), (8, 0)], False)], 'continu'),
  ('Les tentes', 'Tracer des triangles', 'Trace le sol, puis les deux côtés de la tente.', 4, [P([(0, 0), (2, -4), (4, 0)]), P([(2, -1.5), (2, 0)], False, False)], 'discret'),
  ('Les croix', 'Tracer des croix dans un carré', 'Trace un trait debout puis un trait couché qui se croisent au milieu.', 4, [P([(2, -4), (2, 0)], False, False), P([(0, -2), (4, -2)], False, False), P([(1, -3), (3, -3), (3, -1), (1, -1)], True, True)], 'discret'),
  ('Les échelles', 'Tracer des parallèles', 'Trace les deux montants, puis les barreaux.', 4, [P([(0, 0), (0, -4)], False, False), P([(4, 0), (4, -4)], False, False), P([(0, -1), (4, -1)], False, False), P([(0, -3), (4, -3)], False, False), P([(0, -3), (4, -3), (4, -1), (0, -1)], True, True)], 'discret'),
  ('Les dents de scie', 'Oblique puis verticale', 'Monte en biais, puis redescends tout droit.', 4, [P([(0, 0), (2, -3), (2, 0), (4, -3), (4, 0)], False)], 'continu'),
  ('Les rectangles', 'Tracer des rectangles', 'Trace un rectangle de deux carreaux sur quatre.', 4, [P(R(1, -4, 2, 4))], 'discret'),
  ('Les petits et grands carrés', 'Comparer des tailles', 'Un grand carré, puis un petit carré.', 8, [P(R(0, -4, 4, 4)), P(R(5, -2, 2, 2))], 'discret'),
  ('Les drapeaux de la fête', 'Tracer des triangles pointe en bas', 'Trace la ficelle puis les fanions.', 8, [P([(0, -4), (8, -4)], False, False), P([(0, -4), (2, -1), (4, -4)]), P([(4, -4), (6, -1), (8, -4)])], 'discret'),
 ],
 'CE1': [
  ('Les chevrons', 'Tracer des angles réguliers', 'Trace des pointes tournées vers la droite.', 4, [P([(0, -4), (2, -2), (0, 0)], False, False), P([(2, -4), (4, -2), (2, 0)], False, False)], 'discret'),
  ('Les sabliers', 'Deux triangles opposés', 'Trace le haut, la diagonale, le bas puis l’autre diagonale.', 4, [P([(0, -4), (4, -4), (0, 0), (4, 0)])], 'discret'),
  ('Les flèches', 'Assembler un rectangle et un triangle', 'Trace la tige, puis la pointe.', 8, [P([(0, -3), (4, -3), (4, -4), (7, -2), (4, 0), (4, -1), (0, -1)])], 'discret'),
  ('Les créneaux du château', 'Segments de deux longueurs', 'Monte, fais un créneau, redescends.', 8, [P([(0, 0), (0, -3), (1, -3), (1, -4), (3, -4), (3, -3), (5, -3), (5, -4), (7, -4), (7, -3), (8, -3), (8, 0)], False)], 'continu'),
  ('Les losanges enchaînés', 'Losanges qui se touchent', 'Trace les losanges les uns après les autres.', 4, [P([(0, -2), (2, -4), (4, -2), (2, 0)])], 'discret'),
  ('Les nœuds papillon', 'Triangles qui se rejoignent', 'Trace les deux triangles qui se touchent au milieu.', 8, [P([(1, -4), (4, -2), (1, 0)]), P([(7, -4), (4, -2), (7, 0)])], 'discret'),
  ('Les fenêtres', 'Carré et croisillon', 'Trace le carré, puis la croix au milieu.', 8, [P(R(1, -4, 4, 4)), P([(3, -4), (3, 0)], False, False), P([(1, -2), (5, -2)], False, False)], 'discret'),
  ('Les escaliers doubles', 'Marches de deux carreaux', 'Monte de deux en deux, puis redescends.', 8, [P([(0, 0), (0, -2), (2, -2), (2, -4), (6, -4), (6, -2), (8, -2), (8, 0)], False)], 'continu'),
  ('Les zigzags jumeaux', 'Tracer deux lignes parallèles', 'Trace un zigzag, puis un deuxième juste en dessous.', 4, [P(zig(0, 2, 2, 2, -2), False, False), P(zig(0, 2, 2, 2, 0), False, False)], 'continu'),
  ('Les bougies', 'Rectangle et flamme', 'Trace la bougie, puis la flamme pointue.', 4, [P(R(1, -3, 2, 3)), P([(2, -3), (2.8, -4), (2, -5), (1.2, -4)])], 'discret'),
 ],
 'CE2': [
  ('La grecque', 'Tracer une frise à angles droits', 'Avance, monte, tourne, redescends : suis les carreaux.', 8, [P([(0, 0), (6, 0), (6, -4), (2, -4), (2, -2), (4, -2), (4, -3)], False, False), P([(6, 0), (8, 0)], False, False)], 'continu'),
  ('Les hexagones', 'Polygone à six côtés', 'Trace les six côtés en suivant les points du quadrillage.', 8, [P([(1, -2), (2, -4), (4, -4), (5, -2), (4, 0), (2, 0)])], 'discret'),
  ('Les tours', 'Assembler des rectangles', 'Trace la tour, ses créneaux et sa porte.', 8, [P([(1, 0), (1, -6), (2, -6), (2, -5), (3, -5), (3, -6), (4, -6), (4, -5), (5, -5), (5, -6), (6, -6), (6, 0)]), P([(3, 0), (3, -2), (4, -2), (4, 0)], False, False)], 'discret'),
  ('Les diamants', 'Polygone et diagonales', 'Trace le contour du diamant puis ses facettes.', 8, [P([(1, -5), (3, -7), (5, -7), (7, -5), (4, 0)]), P([(1, -5), (7, -5)], False, False), P([(3, -7), (4, -5), (5, -7)], False, False)], 'discret'),
  ('Les sapins étagés', 'Triangles superposés', 'Trace trois étages de branches puis le tronc.', 8, [P([(1, -2), (4, -4), (7, -2)]), P([(2, -4), (4, -6), (6, -4)]), P([(3, -6), (4, -7), (5, -6)]), P(R(3.5, -2, 1, 2), True, False)], 'discret'),
  ('Le damier', 'Repérer des cases', 'Trace la grille puis colorie une case sur deux.', 8, [P(R(0, -4, 8, 4), True, False), P([(4, -4), (4, 0)], False, False), P([(0, -2), (8, -2)], False, False), P(R(0, -4, 4, 2)), P(R(4, -2, 4, 2))], 'discret'),
  ('Les triangles imbriqués', 'Triangles emboîtés', 'Trace le grand triangle, puis le petit à l’intérieur.', 8, [P([(0, 0), (4, -6), (8, 0)]), P([(2, -1), (4, -4), (6, -1)])], 'discret'),
  ('Les carrés imbriqués', 'Carrés emboîtés', 'Trace un grand carré, un moyen, puis un petit.', 8, [P(R(1, -6, 6, 6)), P(R(2, -5, 4, 4)), P(R(3, -4, 2, 2))], 'discret'),
  ('Les pointes alternées', 'Triangles pointe en haut et en bas', 'Une pointe vers le haut, une vers le bas.', 8, [P([(0, 0), (2, -4), (4, 0)]), P([(4, -4), (6, 0), (8, -4)])], 'discret'),
  ('Les tipis', 'Triangles et parallèles', 'Trace le tipi, puis les perches qui dépassent.', 8, [P([(1, 0), (4, -6), (7, 0)]), P([(3.33, -7), (4, -6), (4.67, -7)], False, False), P([(4, 0), (4, -2)], False, False)], 'discret'),
 ],
 'CM1': [
  ('La grecque double', 'Frise à angles droits sur deux étages', 'Suis le chemin carreau par carreau sans lever le crayon.', 8, [P([(0, 0), (0, -6), (6, -6), (6, -2), (2, -2), (2, -4), (4, -4)], False, False), P([(0, 0), (8, 0), (8, -6)], False, False)], 'continu'),
  ('Les étoiles à quatre branches', 'Tracer des pointes symétriques', 'Trace les quatre pointes autour du centre.', 8, [P([(4, -8), (5, -5), (8, -4), (5, -3), (4, 0), (3, -3), (0, -4), (3, -5)])], 'discret'),
  ('Les losanges imbriqués', 'Losanges emboîtés', 'Trace le grand losange, puis le petit au milieu.', 8, [P([(0, -4), (4, -8), (8, -4), (4, 0)]), P([(2, -4), (4, -6), (6, -4), (4, -2)])], 'discret'),
  ('La spirale carrée', 'Tourner en rétrécissant', 'Fais le tour en rentrant d’un carreau à chaque fois.', 8, [P([(0, 0), (0, -7), (7, -7), (7, -1), (2, -1), (2, -5), (5, -5), (5, -3), (4, -3)], False)], 'discret'),
  ('Les maisons à étage', 'Assembler des figures', 'Trace la maison, le toit, la porte et la fenêtre.', 8, [P([(1, 0), (1, -5), (4, -8), (7, -5), (7, 0)]), P(R(2, -4, 2, 2), True, False), P([(5, 0), (5, -3), (6, -3), (6, 0)], False, False)], 'discret'),
  ('La tresse de chevrons', 'Chevrons qui s’emboîtent', 'Trace un chevron, puis un autre juste au-dessus.', 4, [P([(0, -1), (2, -3), (4, -1)], False, False), P([(0, -4), (2, -6), (4, -4)], False, False), P([(0, -7), (2, -8), (4, -7)], False, False)], 'continu'),
  ('Les fusées', 'Rectangle, triangle et ailerons', 'Trace le corps, la pointe, puis les ailerons.', 8, [P([(3, 0), (3, -5), (4, -8), (5, -5), (5, 0)]), P([(3, -2), (1, 0), (3, 0)]), P([(5, -2), (7, 0), (5, 0)])], 'discret'),
  ('Les sabliers imbriqués', 'Sabliers dans un rectangle', 'Trace le rectangle, puis les deux diagonales.', 8, [P(R(1, -8, 6, 8), True, False), P([(1, -8), (7, 0)], False, False), P([(7, -8), (1, 0)], False, False), P([(1, -8), (7, -8), (4, -4)]), P([(1, 0), (7, 0), (4, -4)])], 'discret'),
  ('Les pyramides', 'Marches de plus en plus étroites', 'Trace chaque étage plus étroit que le précédent.', 8, [P([(0, 0), (0, -2), (1, -2), (1, -4), (2, -4), (2, -6), (3, -6), (3, -8), (5, -8), (5, -6), (6, -6), (6, -4), (7, -4), (7, -2), (8, -2), (8, 0)])], 'discret'),
  ('Les vitraux', 'Rectangle et diagonales', 'Trace le cadre, puis les diagonales qui se croisent.', 8, [P(R(1, -8, 6, 8), True, False), P([(1, -8), (7, 0)], False, False), P([(7, -8), (1, 0)], False, False), P([(1, -4), (7, -4)], False, False), P([(1, -8), (4, -4), (1, 0)]), P([(7, -8), (4, -4), (7, 0)])], 'discret'),
 ],
 'CM2': [
  ('Les étoiles à six branches', 'Superposer deux triangles', 'Trace un triangle pointe en haut, puis un pointe en bas.', 8, [P([(1, -2), (4, -8), (7, -2)]), P([(1, -6), (7, -6), (4, 0)])], 'discret'),
  ('La grecque en escalier', 'Frise à angles droits en escalier', 'Suis le chemin en comptant les carreaux.', 8, [P([(0, 0), (2, 0), (2, -2), (4, -2), (4, -4), (6, -4), (6, -6), (2, -6), (2, -4)], False, False), P([(6, -4), (8, -4), (8, 0)], False, False)], 'continu'),
  ('Le nid d’abeilles', 'Hexagones qui se touchent', 'Trace les hexagones les uns contre les autres.', 8, [P([(0, -4), (1, -6), (3, -6), (4, -4), (3, -2), (1, -2)]), P([(4, -4), (5, -6), (7, -6), (8, -4), (7, -2), (5, -2)])], 'discret'),
  ('Les carrés tournés', 'Carré dans un carré, tourné', 'Trace le carré, puis relie les milieux de ses côtés.', 8, [P(R(0, -8, 8, 8)), P([(4, -8), (8, -4), (4, 0), (0, -4)]), P(R(2, -6, 4, 4))], 'discret'),
  ('Les chevrons entrelacés', 'Chevrons en sens opposés', 'Un chevron vers le haut, un vers le bas, qui se croisent.', 8, [P([(0, -2), (4, -6), (8, -2)], False, False), P([(0, -6), (4, -2), (8, -6)], False, False), P([(2, -4), (4, -6), (6, -4), (4, -2)])], 'discret'),
  ('Les lanternes géométriques', 'Polygone et parallèles', 'Trace le chapeau, le corps et le pied de la lanterne.', 8, [P([(3, -8), (5, -8), (6, -7), (2, -7)]), P([(2, -7), (6, -7), (7, -4), (6, -1), (2, -1), (1, -4)]), P([(3, -1), (3, 0), (5, 0), (5, -1)], False, False), P([(4, -7), (4, -1)], False, False)], 'discret'),
  ('Les remparts', 'Rectangles et créneaux réguliers', 'Trace la tour, les créneaux, puis la porte en arc brisé.', 12, [P([(0, 0), (0, -7), (1, -7), (1, -8), (2, -8), (2, -7), (4, -7), (4, -8), (5, -8), (5, -7), (7, -7), (7, -8), (8, -8), (8, -7), (10, -7), (10, -8), (11, -8), (11, -7), (12, -7), (12, 0)]), P([(5, 0), (5, -3), (6, -4), (7, -3), (7, 0)], False, False)], 'discret'),
  ('Les rosaces carrées', 'Quatre losanges autour d’un centre', 'Trace les quatre losanges qui se touchent au centre.', 8, [P([(4, -4), (3, -6), (4, -8), (5, -6)]), P([(4, -4), (6, -5), (8, -4), (6, -3)]), P([(4, -4), (5, -2), (4, 0), (3, -2)]), P([(4, -4), (2, -3), (0, -4), (2, -5)])], 'discret'),
  ('Les doubles flèches', 'Flèche à deux pointes', 'Trace la tige, puis une pointe à chaque bout.', 12, [P([(0, -4), (3, -7), (3, -5), (9, -5), (9, -7), (12, -4), (9, -1), (9, -3), (3, -3), (3, -1)])], 'discret'),
  ('Les pavés en perspective', 'Parallélogrammes', 'Trace la face avant, puis le dessus en biais.', 8, [P(R(0, -4, 6, 4)), P([(0, -4), (2, -6), (8, -6), (6, -4)]), P([(6, -4), (8, -6), (8, -2), (6, 0)])], 'discret'),
 ],
}

def main():
    lib = json.loads(LIB.read_text(encoding='utf-8'))
    keep = [m for m in lib['motifs'] if int(m['id'].rsplit('-', 1)[1]) <= 5]
    new = []
    for lv, items in CAL.items():
        for i, (title, goal, instr, seq, gestures) in enumerate(items):
            has_cup = any(k == 'cup' for k, _ in seq)
            if has_cup: assert all(k == 'cup' for k, _ in seq), title
            p, fills, width, top, bottom = cal_motif(seq)
            # largeur : on répète la séquence jusqu'à un multiple de 4
            reps = 1
            while (width * reps) % 4: reps += 1
            if reps > 1:
                p, fills, width, top, bottom = cal_motif(seq * reps)
            assert width % 4 == 0 and width <= 40, (title, width)
            new.append({'id': f'cal-{lv.lower()}-{i + 6:02d}', 'title': title, 'category': 'calligraphie', 'level': lv, 'difficulty': 1 + ['CP', 'CE1', 'CE2', 'CM1', 'CM2'].index(lv),
                        'goal': goal, 'instruction': instr, 'unitWidth': width, 'top': top, 'bottom': bottom, 'repeatMode': 'continu', 'gestureFamilies': gestures,
                        'strokes': [stroke(p)], 'fills': fills, 'source': 'Neko (CC0)'})
    for lv, items in GEO.items():
        for i, (title, goal, instr, width, spec, mode) in enumerate(items):
            strokes, fills, top, bottom = geo(spec)
            assert width % 4 == 0 and width <= 40, (title, width)
            new.append({'id': f'geo-{lv.lower()}-{i + 6:02d}', 'title': title, 'category': 'geometrie', 'level': lv, 'difficulty': 1 + ['CP', 'CE1', 'CE2', 'CM1', 'CM2'].index(lv),
                        'goal': goal, 'instruction': instr, 'unitWidth': width, 'top': top, 'bottom': bottom, 'repeatMode': mode, 'gestureFamilies': ['repérage sur quadrillage'] + (['parallélisme'] if 'parallèle' in (goal + instr).lower() else []),
                        'strokes': strokes, 'fills': fills, 'source': 'Neko (CC0)'})
    order = {'CP': 0, 'CE1': 1, 'CE2': 2, 'CM1': 3, 'CM2': 4}
    allm = keep + new
    allm.sort(key=lambda m: (m['category'] != 'calligraphie', order[m['level']], m['id']))
    lib['motifs'] = allm
    LIB.write_text(json.dumps(lib, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    print(len(keep), 'motifs d’origine +', len(new), 'nouveaux =', len(allm))

if __name__ == '__main__':
    main()
