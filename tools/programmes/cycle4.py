# Programme du cycle 4 (version consolidée en vigueur à la rentrée 2020, BOEN n° 31 du 30 juillet 2020).
# Lit le PDF officiel (pdfplumber), ignore le texte supprimé (rouge barré), garde la colonne de gauche des tableaux,
# et extrait les intitulés en tirets des rubriques « Compétences travaillées », « Attendus de fin de cycle »,
# « Compétences (et connaissances) associées » ; en histoire-géographie, les repères annuels de programmation par classe.
# Usage : python3 cycle4.py programme-cycle-4.pdf ../../data/programmes
import json, re, sys, subprocess, collections
import pdfplumber

PDF, OUT = sys.argv[1], sys.argv[2]
RED = (1.0, 0.0, 0.0)
C4 = ['5e', '4e', '3e']
# (id, titre, discipline, préfixe, pages du PDF (1-based, incluses), mode)
PACKS = [
    ('fr2020c4', 'Français — cycle 4 (2020)', 'Français', 'FR', (12, 33), 'std'),
    ('ma2020c4', 'Mathématiques — cycle 4 (2020)', 'Mathématiques', 'MA', (127, 137), 'std'),
    ('hg2020c4', 'Histoire-géographie — cycle 4 (2020)', 'Histoire-géographie', 'HG', (79, 91), 'hg'),
    ('pc2020c4', 'Physique-chimie — cycle 4 (2020)', 'Physique-chimie', 'PC', (96, 104), 'std'),
    ('svt2020c4', 'Sciences de la vie et de la Terre — cycle 4 (2020)', 'SVT', 'SVT', (107, 114), 'std'),
    ('te2020c4', 'Technologie — cycle 4 (2020)', 'Technologie', 'TE', (117, 124), 'std'),
    ('ap2020c4', 'Arts plastiques — cycle 4 (2020)', 'Arts plastiques', 'AP', (48, 51), 'std'),
    ('em2020c4', 'Éducation musicale — cycle 4 (2020)', 'Éducation musicale', 'EM', (54, 57), 'std'),
    ('eps2020c4', 'EPS — cycle 4 (2020)', 'EPS', 'EPS', (66, 69), 'std'),
]
START = re.compile(r'^(Compétences travaillées|Attendus de fin de cycle|Compétences et connaissances associées|Connaissances et compétences associées|Compétences associées)\b')
STOP = re.compile(r'^(Connaissances$|Repères de progressivité|Exemples? de situations|Croisements entre|Repères de progression|Démarches et contenus|Pour aller plus loin)')

def page_lines(pdf, pno, maxx=None):
    page = pdf.pages[pno - 1]
    ws = page.extract_words(extra_attrs=['fontname', 'size', 'non_stroking_color'], keep_blank_chars=False, x_tolerance=2)
    ws = [w for w in ws if tuple(w['non_stroking_color'] or ()) != RED and w['size'] >= 9 and 70 < w['top'] < 780]
    rows = collections.defaultdict(list)
    for w in ws: rows[round(w['top'] / 2.5)].append(w)
    out = []
    for k in sorted(rows):
        r = sorted(rows[k], key=lambda w: w['x0'])
        allw = ' '.join(w['text'] for w in r)
        if maxx and re.match(r'^Classe de [345]', allw): out.append({'p': pno, 'x': round(r[0]['x0']), 'size': 11, 'bold': True, 'italic': False, 'text': allw, 'full': allw}); continue
        if maxx: r = [w for w in r if w['x0'] < maxx]
        if not r or r[0]['x0'] > 290: continue  # ligne seulement dans la colonne de droite (exemples, domaines du socle)
        # colonne de gauche : on coupe au premier grand écart après x = 180
        left = [r[0]]
        for a, b in zip(r, r[1:]):
            if (b['x0'] - a['x1'] > 12 and b['x0'] > 180) or (b['x0'] > 295 and b['x0'] - a['x1'] > 4.5): break
            left.append(b)
        t = ' '.join(w['text'] for w in left)
        out.append({'p': pno, 'x': round(left[0]['x0']), 'size': max(w['size'] for w in left), 'bold': all('Bold' in w['fontname'] for w in left), 'italic': all('Italic' in w['fontname'] or 'Oblique' in w['fontname'] for w in left), 'text': t, 'full': ' '.join(w['text'] for w in r)})
    return out

VOC = set()
def join_split(s):
    toks = s.split(' '); out = []; i = 0
    while i < len(toks):
        if i + 1 < len(toks):
            a, b = toks[i], toks[i + 1]
            ca = re.sub(r'^.*’', '', re.sub(r'^\W+|\W+$', '', a)); cb = re.sub(r'^\W+|\W+$', '', b)
            if ca and cb and ca.isalpha() and cb[:1].islower() and (ca + cb).lower() in VOC and (ca.lower() not in VOC or cb.lower() not in VOC or len(ca) <= 2):
                out.append(a + b); i += 2; continue
        out.append(toks[i]); i += 1
    return ' '.join(out)
def tidy(s):
    s = re.sub(r'\s+', ' ', s).strip()
    s = re.sub(r'(\s\d(, \d)*)+$', '', s)
    s = join_split(s)
    s = re.sub(r'\s+([,.;:)])', r'\1', s); s = re.sub(r'\(\s+', '(', s); s = re.sub(r'\s*’\s*', '’', s)
    s = re.sub(r'(\w)- (\w)', lambda m: m.group(1) + '-' + m.group(2) if m.group(1).islower() else m.group(0), s)
    return s.strip(' ;')

def std(L):
    items = []; dom = sub = ''; on = False; cur = None
    def flush():
        nonlocal cur
        if cur:
            lab = tidy(cur['label'])
            if 8 <= len(lab) <= 300 and lab[0].isupper(): items.append({**cur, 'label': lab})
        cur = None
    for l in L:
        t = l['text'].strip()
        if not t or t.startswith('D’après le BOEN') or t.startswith('©'): continue
        if l['size'] >= 13: flush(); dom = t; sub = ''; on = False; continue
        if START.match(t) and (l['bold'] or len(t) < 60):
            flush(); on = True
            if t.startswith('Attendus'): sub = 'Attendus de fin de cycle'
            continue
        if l['bold'] and STOP.match(t) or (not l['bold'] and t in ('Connaissances',)): flush(); on = False; continue
        if l['bold'] and not t.startswith('-') and len(t) < 100 and t[0].isupper() and not re.search(r"(,|\b(et|de|des|la|le|les|du|en|à|un|une|d’|l’))$", t):
            flush(); sub = t; continue
        if l['bold'] and not t.startswith('-'): flush(); on = False; continue
        if not on: continue
        if l['italic']: flush(); continue
        if t.startswith('- ') or t.startswith('» ') or t.startswith('• '):
            flush(); cur = {'domain': dom, 'sub': sub, 'label': t[2:], 'page': l['p']}; continue
        if cur and 75 <= l['x'] < 200: cur['label'] += ' ' + t; continue
        flush(); on = False if len(t) > 60 and not cur else on
    flush()
    return items

def hg(L):
    items = []; dom = ''; level = None; theme = ''; cur = None
    def flush():
        nonlocal cur
        if cur:
            lab = tidy(cur['label'])
            if 6 <= len(lab) <= 200: items.append({**cur, 'label': lab})
        cur = None
    for l in L:
        t = l['text'].strip(); full = l['full'].strip()
        if not t or t.startswith('D’après le BOEN') or t.startswith('©'): continue
        if l['size'] >= 13 and t in ('Histoire', 'Géographie'): flush(); dom = t; level = None; continue
        m = re.match(r'^Classe de ([345])', full)
        if m: flush(); level = m.group(1) + 'e'; theme = ''; continue
        if not level: continue
        if l['bold'] and re.match(r'^Thème \d', t): flush(); theme = t; continue
        if l['bold'] and l['x'] < 80 and theme and not t.startswith('-') and len(t) < 60: theme = (theme + ' ' + t).strip(); continue
        if l['x'] < 80 and t.startswith('- '): flush(); cur = {'domain': dom, 'sub': theme, 'label': t[2:], 'page': l['p'], 'levels': [level]}; continue
        if cur and 76 <= l['x'] < 120 and not t.startswith('- '): cur['label'] += ' ' + t; continue
        flush()
    flush()
    return items

pdf = pdfplumber.open(PDF)
raw = subprocess.run(['pdftotext', PDF, '-'], capture_output=True, text=True).stdout
norm = lambda s: re.sub(r'\s+', ' ', re.sub(r"[^\w’']+", ' ', s.lower().replace("'", '’'))).strip()
T = norm(raw)
VOC.update(w.lower() for w in re.findall(r"[A-Za-zÀ-ÿœŒæ]+", raw))
idx = json.load(open(f'{OUT}/index.json'))
idx = [x for x in idx if not x['id'].endswith('2020c4')]
for pid, title, subject, prefix, (a, b), mode in PACKS:
    L = [l for p in range(a, b + 1) for l in page_lines(pdf, p, 200 if mode == 'hg' else None)]
    for l in L:
        if l['size'] >= 13: l['text'] = join_split(re.sub(r'\s+', ' ', l['text']))
    its = hg(L) if mode == 'hg' else std(L)
    seen = set(); out = []; n = collections.Counter(); bad = 0
    for it in its:
        lv = it.get('levels') or C4
        key = (norm(it['label']), tuple(lv))
        if key in seen: continue
        seen.add(key)
        tag = lv[0].upper() if len(lv) == 1 else 'C4'
        n[tag] += 1
        w = re.findall(r"\w+[’']?\w*", it['label'])
        frags = [' '.join(w[i:i + 3]) for i in range(0, max(1, len(w) - 2))]
        miss = [f for f in frags if norm(f) not in T]
        rec = {'code': f'{prefix}.{tag}.{n[tag]:02d}', 'domain': it['domain'], 'subdomain': it.get('sub') or '', 'label': it['label'], 'levels': lv, 'page': it['page']}
        if miss: rec['check'] = True; bad += 1
        out.append(rec)
    json.dump({'id': pid, 'title': title, 'subject': subject, 'items': out}, open(f'{OUT}/{pid}.json', 'w'), ensure_ascii=False, separators=(',', ':'))
    idx.append({'id': pid, 'title': title, 'subject': subject, 'count': len(out), 'levels': sorted({l for i in out for l in i['levels']}, key=C4.index)})
    print(pid, len(out), 'à relire :', bad, '| domaines :', ', '.join(sorted({i['domain'] for i in out}))[:160])
json.dump(idx, open(f'{OUT}/index.json', 'w'), ensure_ascii=False, indent=0)
