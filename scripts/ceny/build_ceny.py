"""Buduje ceny/data.json dla dashboardu /ceny/ (ceny efektywne CHB leków w programach lekowych NFZ).

Użycie:  CENY_SRC=/sciezka/do/zrodel python3 scripts/ceny/build_ceny.py
Źródła w CENY_SRC (domyślnie /home/user/src/), nazwy plików jak niżej:
  long/*.xlsx                       IV.3.2 w formacie długim (Dysk: Dane NFZ/03_Zestawienie_zbiorcze)
  def_RRRR_H1.xlsx, def_RRRR_Y.xlsx DEF_PL_CHEMIA z komunikatu DGL: I–VI oraz I–XII (NIE „koncowy”)
  def_RRRR_<miesiąc>.xlsx           raporty refundacyjne narastające (np. def_2026_IX.xlsx)
  icd/w1..w7/*.csv                  zestawienia ICD-10×EAN (7 kolejnych okien 4-kwartalnych)
  obw.xlsx                          obwieszczenie MZ (xlsx, arkusz B)
  zal1m.docx                        zał. 1m zarządzenia Prezesa NFZ (GTIN → kod substancji)
Pliki stałe w scripts/ceny/inputs/: cum_all.json (raporty miesięczne z Chrome), mah_rpl.json (MAH z RPL), nazwy_pl.json.
Przy nowym okresie zmień blok KONFIGURACJA (P, DEF, QS, MIES, WL, META).
Dawkowanie NIE jest tu liczone: strona czyta ceny/dawkowanie.csv.
"""
import pandas as pd, json, re, glob, collections, docx, unicodedata, openpyxl, math
import os
S = os.environ.get('CENY_SRC', '/home/user/src/').rstrip('/') + '/'
HERE = os.path.dirname(os.path.abspath(__file__)); REPO = os.path.dirname(os.path.dirname(HERE)); INP = os.path.join(HERE, 'inputs')
OUT = os.path.join(REPO, 'ceny', 'data.json')

# ---------- IV.3.2: jednostki i osoby ----------
L = pd.concat([pd.read_excel(f, dtype={'ow_kod': str, 'kod_swiadczenia': str, 'program_nr': str}) for f in sorted(glob.glob(S + 'long/*.xlsx'))], ignore_index=True)
L['ow_kod'] = L.ow_kod.astype(str).str.zfill(2)
L['kod'] = L.kod_swiadczenia.astype(str).str.strip()
L = L[(L.ow_kod == '00') & L.kod.str.startswith('5.08.09')].copy()
L['program_nr'] = L.program_nr.str.replace(r'B\.0+', 'B.', regex=True)
names = L.drop_duplicates('kod', keep='last').set_index('kod').nazwa_swiadczenia.to_dict()
P = ['2023_H1', '2023_H2', '2024_H1', '2024_H2', '2025_H1', '2025_H2', '2026_H1']
PL = [('I' if p.endswith('H1') else 'II') + ' półr. ' + p[:4] for p in P]
units = {}
for y in [2023, 2024, 2025, 2026]:
    a = L[L.okres == f'{y}_H1'].groupby('kod').jednostki.sum()
    units[f'{y}_H1'] = a
    if y < 2026:
        b = L[L.okres == f'{y}_rok'].groupby('kod').jednostki.sum()
        units[f'{y}_H2'] = b.sub(a, fill_value=0)

# programy na kod (osoby, I półr. 2026, gdy brak – 2025)
idx = json.load(open(os.path.join(REPO, 'przegladarka', 'data', 'index.json')))
pname = {p['code']: p['name'] for p in idx['programs']}
def progs_for(okres):
    h = L[L.okres == okres]
    return {k: [(r.program_nr, int(r.liczba_osob or 0)) for r in g.sort_values('liczba_osob', ascending=False).itertuples()] for k, g in h.groupby('kod')}
pr26 = progs_for('2026_H1'); pr25 = progs_for('2025_rok')
allprog = {}
for r in L[L.okres.isin(['2026_H1', '2025_rok'])].drop_duplicates('program_nr', keep='last').itertuples():
    allprog[r.program_nr] = pname.get(r.program_nr, r.program_nazwa.replace('PROGRAM LEKOWY - ', '').capitalize())

# ---------- zał. 1m: GTIN -> kod substancji ----------
d = docx.Document(S + 'zal1m.docx'); g2c = {}; cur = None
for r in d.tables[0].rows[2:]:
    c = [x.text.strip() for x in r.cells]
    if c[1].startswith('5.08'): cur = c[1]
    if cur and re.fullmatch(r'\d{8,14}', c[7] or ''): g2c[c[7].zfill(14)] = cur

# ---------- DEF: refundacja na EAN ----------
def rd(f):
    x = pd.read_excel(S + f, sheet_name='Programy lekowe', dtype={'Kod EAN': str}); x = x[x['Kod EAN'].notna()]
    x['ean'] = x['Kod EAN'].str.zfill(14)
    return x
meta = {}
def cum_of(f):
    x = rd(f)
    for r in x.itertuples(): meta[r.ean] = (r._3, r._4)  # substancja, nazwa handlowa
    return x.groupby('ean')['Kwota refundacji'].sum().to_dict()
CUM = {}
CUM['2023_6'] = cum_of('def_2023_H1.xlsx'); CUM['2023_12'] = cum_of('def_2023_Y.xlsx')
CUM['2024_6'] = cum_of('def_2024_H1.xlsx'); CUM['2024_12'] = cum_of('def_2024_Y.xlsx')
CUM['2025_6'] = cum_of('def_2025_H1.xlsx'); CUM['2025_12'] = cum_of('def_2025_IXII.xlsx')
CUM['2026_6'] = cum_of('def_2026_H1.xlsx'); CUM['2026_8'] = cum_of('def_2026_VIII.xlsx'); CUM['2026_9'] = cum_of('def_2026_IX.xlsx')
for k, v in json.load(open(os.path.join(INP, 'cum_all.json'))).items():
    CUM[k] = {e.zfill(14): x for e, x in v.items()}
def cum(y, m, e):
    return 0 if m == 0 else CUM[f'{y}_{m}'].get(e, 0)
def half(p, e):
    y = int(p[:4])
    return cum(y, 6, e) if p.endswith('H1') else cum(y, 12, e) - cum(y, 6, e)
QS = [(2024, 1), (2024, 2), (2024, 3), (2024, 4), (2025, 1), (2025, 2), (2025, 3), (2025, 4), (2026, 1), (2026, 2), (2026, 3)]
def Q(y, q, e): return cum(y, 3 * q, e) - cum(y, 3 * q - 3, e)
rom = {1: 'I', 2: 'II', 3: 'III', 4: 'IV'}
VP = [f'{rom[q]} kw. {y}' for y, q in QS] + ['VII 2026', 'VIII 2026', 'IX 2026']; VM = [3] * 11 + [1, 1, 1]

# EAN -> kod (zał. 1m, a gdy brak – jednoznaczna nazwa substancji)
def norm(s): return re.sub(r'[^a-z]', '', unicodedata.normalize('NFKD', str(s).lower()))
code_by_name = collections.defaultdict(set)
for k, v in names.items(): code_by_name[norm(v.split(' - ')[0])].add(k)
def ean2code(e):
    if e in g2c and g2c[e] in names: return g2c[e]
    cs = code_by_name.get(norm(meta[e][0]), set())
    return next(iter(cs)) if len(cs) == 1 else None
emap = {e: ean2code(e) for e in meta}

# ---------- cena za jednostkę (kraj, wszystkie programy) ----------
eans_by_code = collections.defaultdict(list)
for e, c in emap.items():
    if c: eans_by_code[c].append(e)
price = {}
for c, es in eans_by_code.items():
    row = []
    for p in P:
        rf = sum(half(p, e) for e in es); u = units[p].get(c, 0)
        row.append(round(rf / u, 4) if u > 0 and rf > 0 else None)
    price[c] = row

# ---------- obwieszczenie MZ (część B) ----------
def fnum(s):
    try: return float(str(s).replace(' ', '').replace('\xa0', '').replace(',', '.'))
    except Exception: return None
wb = openpyxl.load_workbook(S + 'obw.xlsx', read_only=True)
OBW = {}
for r in list(wb['B'].iter_rows(values_only=True))[2:]:
    if not r or not r[4]: continue
    g = str(r[4]).strip().zfill(14)
    pg = sorted({m.group(0).rstrip('.') for m in re.finditer(r'B\.\d+', str(r[12] or ''))}, key=lambda x: int(x[2:]))
    OBW[g] = dict(subst=r[1], name=r[2], pack=r[3], zbyt=fnum(r[8]), urz=fnum(r[9]), hurt=fnum(r[10]), lim=fnum(r[11]), progs=pg)

# zawartość opakowania w jednostce rozliczeniowej NFZ
def num(s): return float(s.replace(' ', '').replace('\xa0', '').replace(',', '.'))
UNIT_MULT = {'mg': ('MG', 1), 'g': ('MG', 1000), 'mcg': ('MCG', 1), 'µg': ('MCG', 1), 'μg': ('MCG', 1), 'j.m.': ('JM', 1), 'j.': ('JM', 1), 'jednostek': ('JM', 1), 'tys. j.m.': ('JM', 1000)}
def unit_kind(u):
    u = u.upper()
    if u in ('1 MG',): return 'MG', 1
    if u in ('1 MCG', '0.001 MG'): return 'MCG', 1
    if u == '1 G': return 'MG', 1 / 1000
    if u in ('1 J.M.', '1 J.'): return 'JM', 1
    if u == '1000 J.M.': return 'JM', 1 / 1000
    if u == '1 ML': return 'ML', 1
    return 'CNT', 1  # fiolka, opakowanie, zestaw, ampułko-strzykawka …
def pack_units(name, pack, unit):
    kind, mult = unit_kind(unit)
    name = name or ''; pack = str(pack or '')
    mc = re.match(r'\s*(\d+)(?!\d)(?!\s*(?:[,.]\d+)?\s*ml)', pack); count = int(mc.group(1)) if mc else 1
    vol = re.search(r'(\d+(?:[,.]\d+)?)\s*ml', pack)
    if '+' in pack and kind != 'CNT': return None
    if kind == 'CNT': return 1 if unit.upper() in ('1 OP.', '1 ZEST.') else count
    if kind == 'ML': return count * num(vol.group(1)) if vol else None
    last = re.split(r',\s', name)[-1]
    if '+' in last: return None
    m = re.search(r'(\d[\d\s]*(?:[,.]\d+)?)\s*(tys\. j\.m\.|mg|g|mcg|µg|μg|j\.m\.|j\.|jednostek)(?:\s*/\s*(\d+(?:[,.]\d+)?)?\s*(ml|g|dawk))?', last, re.I)
    if not m: return None
    val = num(m.group(1)); uk, um = UNIT_MULT.get(m.group(2).lower(), (None, 1))
    if uk is None or (uk == 'MG') != (kind == 'MG') or (uk == 'MCG') != (kind == 'MCG') or (uk == 'JM') != (kind == 'JM'):
        if not (kind == 'MCG' and uk == 'MG'): return None
        um = 1000
    val *= um
    if m.group(4):  # stężenie na ml
        if m.group(4).lower() != 'ml' or not vol: return None
        per = num(m.group(3)) if m.group(3) else 1
        return round(count * val * num(vol.group(1)) / per * mult, 4)
    return round(count * val * mult, 4)

# ---------- pacjenci ICD-10 × EAN ----------
W = sorted(glob.glob(S + 'icd/w*/'))
WL = ['IV kw. 2024', 'I kw. 2025', 'II kw. 2025', 'III kw. 2025', 'IV kw. 2025', 'I kw. 2026', 'II kw. 2026']
pat = {}
for i in range(7):
    f = glob.glob(S + f'icd/w{i+1}/*.csv')[0]
    x = pd.read_csv(f, sep=';', dtype=str, encoding='utf-8', encoding_errors='replace')
    x['e'] = x.KOD_EAN_LEKU.str.zfill(14)
    n = pd.to_numeric(x.LICZBA_PACJENTOW, errors='coerce')
    x['lo'] = n.fillna(1); x['hi'] = n.fillna(4)
    for e, r in x.groupby('e')[['lo', 'hi']].sum().iterrows():
        pat.setdefault(e, [None] * 7)[i] = [int(r.lo), int(r.hi)]

# ---------- MAH (RPL) i polskie nazwy substancji ----------
MAH_RPL = json.load(open(os.path.join(INP, 'mah_rpl.json')))
PLN = json.load(open(os.path.join(INP, 'nazwy_pl.json')))

# ---------- produkty ----------
def title(s): return ' '.join(w.capitalize() if len(w) > 2 else w.lower() for w in str(s).split())
prods = collections.OrderedDict(); warn = collections.Counter()
recent = set(CUM['2026_9']) | set(CUM['2025_12'])
for e, c in emap.items():
    if not c or c not in price: continue
    if e not in recent and not any(half(p, e) for p in P[-4:]): continue
    o = OBW.get(e)
    brand = (o['name'].split(',')[0].strip() if o else str(meta[e][1]).split(',')[0].strip())
    nm = names[c]; unit = nm.split(' - ')[-1].strip(); subst = nm.split(' - ')[0].strip()
    key = brand + '|' + c
    pr = prods.get(key)
    if not pr:
        prog = pr26.get(c) or pr25.get(c) or []
        form = 'podskórnie' if ' - SC - ' in nm else ('doustnie' if 'DOUSTNIE' in nm else ('dożylnie' if 'POZAJELITOWO' in nm or ' - IV - ' in nm else ''))
        pr = prods[key] = dict(id=re.sub(r'\W', '', key), brand=brand, kod=c, subst=PLN.get(c, title(subst)), lat=title(subst), form=form,
                               unit=unit, mah=MAH_RPL.get(re.sub(r'\W', '', key)), dose=None, doseMg=None,
                               progs=[{'p': p, 'n': allprog.get(p, p), 'os': n} for p, n in prog], cena=price[c], skus=[])
    pk = pack_units(o['name'], o['pack'], unit) if o else None
    if o and pk is None: warn['pack'] += 1
    sku = dict(ean=e, n=(o['name'] if o else str(meta[e][1])), pack=(o['pack'] if o else None), mg=pk,
               v=[round(Q(y, q, e)) for y, q in QS] + [round(cum(2026, m, e) - cum(2026, m - 1, e)) for m in (7, 8, 9)],
               pat=pat.get(e, [None] * 7),
               list=({k2: o[k2] for k2 in ('zbyt', 'urz', 'hurt', 'lim', 'progs')} if o else None))
    pr['skus'].append(sku)
out = []
for pr in prods.values():
    pr['one'] = len(eans_by_code[pr['kod']]) == 1
    for s in pr['skus']: s['one'] = pr['one']
    # koszt praktyczny: 4 kwartały ÷ pacjenci tego samego okna
    pc = []
    for w in range(7):
        qs = QS[w:w + 4]
        ref = sum(Q(y, q, s['ean']) for s in pr['skus'] for y, q in qs)
        lo = sum((s['pat'][w] or [0, 0])[0] for s in pr['skus']); hi = sum((s['pat'][w] or [0, 0])[1] for s in pr['skus'])
        pc.append([round(ref / hi), round(ref / lo), lo, hi] if lo and ref > 0 else None)
    pr['prak'] = pc
    pr['v9'] = sum(s['v'][-1] + s['v'][-2] + s['v'][-3] for s in pr['skus'])
    # wiarygodność opakowania: cena efektywna względem hurtowej
    li = max((i for i, v in enumerate(pr['cena']) if v), default=None)
    for s in pr['skus']:
        s['chk'] = None
        if li is not None and s['mg'] and s['list'] and s['list']['hurt']:
            r = pr['cena'][li] * s['mg'] / s['list']['hurt']; s['chk'] = round(r, 3)
            if r < 0.12 or r > 1.4: s['bad'] = 1; warn['ratio'] += 1
    if pr['v9'] <= 0 and not any(pr['cena'][-2:]): continue
    out.append(pr)
out.sort(key=lambda p: -p['v9'])
# programy w selektorze: tylko te, które mają produkty
used = collections.Counter(g['p'] for p in out for g in p['progs'])
PR = sorted([{'p': k, 'n': allprog.get(k, k), 'np': used[k]} for k in used], key=lambda x: (int(re.sub(r'\D', '', x['p']) or 0)))
data = dict(VP=VP, VM=VM, PL=PL, WL=WL, PR=PR, prods=out,
            meta=dict(gen='2026-12-09', ref='raporty refundacyjne NFZ do IX 2026', iv32='IV.3.2 do I półr. 2026', obw='obwieszczenie MZ od 1.10.2026', icd='ICD-10×EAN do II kw. 2026'))
json.dump(data, open(OUT, 'w'), ensure_ascii=False, separators=(',', ':'))
print('produkty', len(out), 'SKU', sum(len(p['skus']) for p in out), 'programy', len(PR), 'ostrzeżenia', dict(warn), 'rozmiar', os.path.getsize(OUT))
print('bez mg', sum(1 for p in out for s in p['skus'] if s['mg'] is None), 'bez obw', sum(1 for p in out for s in p['skus'] if not s['list']))
unm = [e for e, c in emap.items() if c is None]; print('EAN bez kodu', len(unm))
