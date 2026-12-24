"""Writes the element data into tools/interactive_periodic_table.html (between DATA and END DATA).

    pip install --no-deps mendeleev          (its SQLite file is all that is read)
    python util/periodic_table/build.py <cache dir> <path to mendeleev/elements.db>

Pages that are not in the cache are downloaded into it. Every number has one source and, where there is a second one,
is compared with it; what differs by more than a rounding is printed, to be decided here and not in the page:

  atomic weight        IUPAC/CIAAW: standard values and uncertainties, and the values abridged to five digits
  no stable isotope    mass number of the longest-lived isotope known (Wikipedia's list, against IUPAC's)
  configuration        NIST ASD ground states (H-Hs); Mt-Og predicted
  ionization energy    NIST ASD, eV
  electron affinity    Wikipedia's data page (measured values with their papers); negative = no stable anion
  electronegativity    Pauling scale as revised by Allred, 1961
  radius               single-bond covalent radii of Pyykko and Atsumi, 2009
  melting, boiling     CRC Handbook (through mendeleev); where it has none, Wikipedia's list; in brackets there = predicted
  density              CRC Handbook at 20-25 C; gases from Wikipedia's list at 0 C and 1 atm
  spectral line        the strongest line NIST lists for the neutral atom between 400 and 700 nm
  oxidation states     the common ones after Greenwood & Earnshaw, with the overrides below
  names                Wikidata labels; discovery and the sentence on each element: notes.tsv, by hand
"""
import html, json, os, re, sqlite3, subprocess, sys, unicodedata

HERE = os.path.dirname(os.path.abspath(__file__))
PAGE = os.path.join(HERE, '..', '..', 'tools', 'interactive_periodic_table.html')
CACHE, DB = sys.argv[1], sys.argv[2]
SPARQL = ('SELECT ?z ?l WHERE { ?e wdt:P31 wd:Q11344; wdt:P1086 ?z; rdfs:label ?l. FILTER(LANG(?l) IN '
          '("de","fr","es","it","pt","nl","pl","la","en")) FILTER(?z<=118) }')
NIST = 'https://physics.nist.gov/cgi-bin/ASD/'
URLS = {
    'ciaaw.html': ['https://ciaaw.org/abridged-atomic-weights.htm'],
    'qmul.html': ['https://iupac.qmul.ac.uk/AtWt/'],
    'wiki.html': ['https://en.wikipedia.org/wiki/List_of_chemical_elements'],
    'wd_ea.html': ['https://en.wikipedia.org/wiki/Electron_affinity_(data_page)'],
    'nist_ie.txt': [NIST + 'ie.pl?spectra=H-Og&units=1&format=3&order=0&at_num_out=on&sp_name_out=on&ion_charge_out=on&el_name_out=on'
                    '&shells_out=on&conf_out=on&level_out=on&e_out=0&unc_out=on&biblio=on&submit=Retrieve+Data'],
    'wdn.json': ['-G', '-H', 'Accept: application/json', 'https://query.wikidata.org/sparql', '--data-urlencode', 'query=' + SPARQL],
}


def fetch(name, args=None):
    path = os.path.join(CACHE, name)
    if not os.path.exists(path):
        os.makedirs(os.path.dirname(path), exist_ok=True)
        subprocess.run(['curl', '-sfL', '-m', '60', '-o', path, *(args or URLS[name])], check=True)
    return open(path, encoding='latin1' if name == 'qmul.html' else 'utf8', errors='replace').read()


def cells(row):
    return [re.sub(r'\s+', ' ', html.unescape(re.sub('<[^>]+>', '', re.sub(r'<(style|sup)[^>]*>.*?</\1>', '', x, flags=re.S)))).strip()
            for x in re.findall(r'<t[dh].*?(?=<t[dh]|</tr>)', row, flags=re.S)]


def rows(page):
    return [cells(r) for r in re.findall(r'<tr.*?</tr>', page, flags=re.S)]


def number(s):
    """'(1743)' -> (1743.0, True): the value and whether brackets mark it as predicted. A range gives its middle."""
    s = s.replace('\u2212', '-').replace(' ', '')
    m = re.findall(r'\d+(?:\.\d+)?', s.split('\u00b1')[0])
    if not m:
        return None, False
    v = (float(m[0]) + float(m[1])) / 2 if '\u2013' in s and len(m) > 1 else float(m[0])
    return v, '(' in s


# --- sources
W = {int(r[0]): r for r in rows(fetch('wiki.html')) if len(r) == 16 and r[0].isdigit()}
ABR = {int(r[0]): r[3] for r in rows(fetch('ciaaw.html')) if len(r) == 5 and r[0].isdigit()}
STD = {}
for z, _, _, v in re.findall(r'\|(\d+)\|(\w+)\|([A-Za-z]+)\|\(?([\d.\s]+\(\d+\))', re.sub(r'\|+', '|', re.sub(r'<[^>]+>', '|', fetch('qmul.html')).replace('&nbsp;', ' '))):
    STD.setdefault(int(z), re.sub(r'\s', '', v))
EA = {}
for r in rows(fetch('wd_ea.html'))[:118]:
    if len(r) >= 6 and r[0].isdigit() and r[2] != 'Deuterium':
        EA.setdefault(int(r[0]), (float(re.sub(r'\(.*|\s', '', r[4]).replace('\u2212', '-')), r[5]))
IE = {}
for line in fetch('nist_ie.txt').split('\n')[1:]:
    x = [y.strip('"') for y in line.split('\t')]
    if len(x) > 8 and x[2] == '0':
        IE[int(x[0])] = (float(x[8]), bool(x[7]) and int(x[0]) > 2)
LANG = {}
for b in json.loads(fetch('wdn.json'))['results']['bindings']:
    LANG.setdefault(int(b['z']['value']), {})[b['l']['xml:lang']] = b['l']['value'].lower()
NOTES = {int(x[0]): x[1:] for x in (l.rstrip('\n').split('\t') for l in open(os.path.join(HERE, 'notes.tsv'), encoding='utf8'))}
db = sqlite3.connect(DB)
db.row_factory = sqlite3.Row
E = {r['atomic_number']: r for r in db.execute('select * from elements')}
OX = {}
for z, o in db.execute("select atomic_number, oxidation_state from oxidationstates where category='main' order by 2"):
    OX.setdefault(z, []).append(o)
OX.update({24: [2, 3, 6], 29: [1, 2], 46: [2, 4], 50: [2, 4], 75: [4, 7], 76: [4, 8], 79: [1, 3], 92: [4, 6], 102: [2]})
TOP = {z: a for z, a, _ in db.execute('select atomic_number, mass_number, max(abundance) from isotopes where abundance > 0 group by 1')}

# The form that stands for the element; mp None and a sign: s = turns into gas without melting, h = does not freeze at 1 atm
PHASE = {}
for r in db.execute('select * from phasetransitions'):
    PHASE.setdefault(r['atomic_number'], []).append((r['allotrope'], r['melting_point'], r['boiling_point']))
FORM = {15: 'white', 16: 'monoclinic', 34: 'gray', 50: 'white'}
NOPHASE = {2: (None, 4.22, 'h'), 6: (None, 4098.15, 's'), 33: (None, 889.15, 's')}
EN = {82: '1.87'}  # Pb(II); Pb(IV) is 2.33
CATS = {'a': (3, 11, 19, 37, 55, 87), 'e': (4, 12, 20, 38, 56, 88), 'p': (13, 31, 49, 50, 81, 82, 83, 84, 113, 114, 115, 116),
        'm': (5, 14, 32, 33, 51, 52), 'n': (1, 6, 7, 8, 15, 16, 34), 'h': (9, 17, 35, 53, 85, 117), 'g': (2, 10, 18, 36, 54, 86, 118)}
SPELL = {13: ['Aluminium', 'aluminum'], 16: ['Sulfur', 'sulphur'], 55: ['Caesium', 'cesium']}
PREDICTED = {109: '6d7 7s2', 110: '6d8 7s2', 111: '6d9 7s2'}


def plain(s):
    return unicodedata.normalize('NFKD', s.replace('\u0142', 'l')).encode('ascii', 'ignore').decode()


def conf(z):
    s = E[z]['electronic_configuration']
    if z in PREDICTED:
        s = '[Rn] 5f14 ' + PREDICTED[z]
    return re.sub(r'(\d[spdf])(?=\s|$)', r'\g<1>1', s)


out, report = [], []
for z in range(1, 119):
    e, w = E[z], W[z]
    sym, name = e['symbol'], (SPELL[z][0] if z in SPELL else e['name'])
    assert w[1] == sym
    cat = next((c for c, zs in CATS.items() if z in zs), 'l' if 57 <= z <= 71 else 'c' if 89 <= z <= 103 else 't')
    guess = ''  # letters of the values that are predictions
    if z == 82:  # the one weight whose uncertainty is given with a decimal point, 207.2(1.1)
        mass, unc, short = '207.2', 1.1, '207.2'
    elif z in STD:
        val, unc = re.match(r'([\d.]+)\((\d+)\)', STD[z]).groups()
        dec = len(val.split('.')[1])
        mass, unc, short = val, int(unc) * 10 ** -dec, ABR[z].split(' ')[0]
        assert abs(float(short) - float(val)) < 0.006 * max(1, float(val) / 100), (sym, short, val)
        if abs(round(float(val), len(short.split('.')[1])) - float(short)) > 1e-9:
            report.append(f'{sym}: weight {val} is abridged to {short}')
    else:
        mass, unc, short = w[7].strip('[]'), 0, w[7]
    if z in NOPHASE:
        mp, bp, sign = NOPHASE[z]
    else:
        sign = ''
        forms = PHASE.get(z, [(None, None, None)])
        mp, bp = next(((m, b) for a, m, b in forms if a == FORM.get(z)), forms[0][1:])
        wm, gm = number(w[9])
        wb, gb = number(w[10])
        for lab, a, b, tol in (('mp', mp, wm, .01), ('bp', bp, wb, .02)):
            if a and b and abs(a - b) / b > tol:
                report.append(f'{sym}: {lab} {a:.0f} K taken, Wikipedia has {b:.0f} K')
        if mp is None and wm:
            mp, guess = wm, guess + 'm'
        elif gm or z in (85, 87):  # nobody has seen a drop of astatine or francium: extrapolated
            guess += 'm'
        if bp is None and wb:
            bp, guess = wb, guess + ('b' if gb or z in (85, 87) else '')
        elif gb:
            guess += 'b'
    rho, gr = number(w[8])
    gas = w[15] == 'gas'
    if not gr and not gas:
        if abs(rho - e['density']) / rho > .02:
            report.append(f'{sym}: density {e["density"]} taken, Wikipedia has {rho}')
        rho = e['density']
    if gr:
        guess += 'd'
    en = EN.get(z) or (re.search(r'\d\.\d+', w[12]) or [None])[0]  # as text: 2.20 is not 2.2
    if en and (z > 96 or z == 87):
        guess += 'e'
    ie, gi = IE.get(z, (None, False))
    if gi:
        guess += 'i'
    ea, how = EA.get(z, (None, ''))
    if ea is not None and ea > 0 and how:
        guess += 'a'
    if z > 108:
        guess += 'c'
    if z == 7:
        ea = -7
    year, who, about = NOTES[z]
    names = {plain(n) for k, n in LANG[z].items()} | {n for n in LANG[z].values()} | {SPELL.get(z, ['', ''])[1]}
    names = sorted(n for n in names if n and n != name.lower())
    page = fetch(f'lines/{sym}.txt', [NIST + f'lines1.pl?spectra={sym}+I&limits_type=0&low_w=400&upp_w=700&unit=1&de=0&format=3&line_out=0&en_unit=0'
                 '&output=0&bibrefs=1&show_obs_wl=1&show_calc_wl=1&order_out=0&show_av=2&intens_out=on&allowed_out=1&forbid_out=1&submit=Retrieve+Data&remove_js=on']) \
        if os.path.exists(os.path.join(CACHE, 'lines', sym + '.txt')) or '--lines' in sys.argv else ''
    best = (0, 0)
    for line in page.split('\n')[1:]:
        x = [y.strip('"') for y in line.split('\t')]
        if len(x) > 2 and re.match(r'\d', x[2]) and re.match(r'[\d.]+$', x[0] or x[1]):
            best = max(best, (float(re.match(r'\d+', x[2])[0]), float(x[0] or x[1])))
    group = 0 if cat in 'lc' else int(w[4]) if w[4].isdigit() else 0
    r3 = lambda v: None if v is None else float(f'{v:.6g}')
    out.append([sym, name, cat, group, int(w[5]), w[6][0], short, mass, r3(unc), conf(z), r3(mp), r3(bp), sign, r3(rho), en,
                r3(ie), r3(ea), round(e['covalent_radius_pyykko']), OX.get(z, []), year if year == 'Ancient' else int(year), who, about,
                ' '.join(n.replace(' ', '_') for n in names), TOP.get(z, 0) if unc else 0, round(best[1], 1), guess])

print('\n'.join(report))
data = 'const RAW = [\n' + ',\n'.join(json.dumps(r, ensure_ascii=False, separators=(',', ':')) for r in out) + '\n];'
if '--print' in sys.argv:
    print(data)
else:
    page = open(PAGE, encoding='utf8').read()
    new, n = re.subn(r'(/\* DATA[^\n]*\n).*?(\n/\* END DATA)', lambda m: m[1] + data + m[2], page, flags=re.S)
    assert n == 1, 'no place for the data in the page'
    open(PAGE, 'w', encoding='utf8').write(new)
    print(len(out), 'elements,', len(data), 'bytes')
