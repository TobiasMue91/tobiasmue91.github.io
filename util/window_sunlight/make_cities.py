#!/usr/bin/env python3
"""
Build data/window_sunlight/cities.txt, the place list tools/window_sunlight_calculator.html loads when its place
field is first used, and print the small start table (one big city per time zone) that is pasted into the page.

    python util/window_sunlight/make_cities.py <folder>

<folder> holds these files from https://download.geonames.org/export/dump/ (GeoNames, CC BY 4.0):
cities5000.zip, alternateNamesV2.zip, admin1CodesASCII.txt, countryInfo.txt.

Output, biggest places first, so a prefix search can stop early:
    line 1   time zone names, joined by "|"
    line 2   regions (US states, German Länder ...), joined by "|"
    line 3   countries as "CC=Name", joined by "|"
    then     name;CC;region index;lat*100;lon*100;zone index;other names joined by ","
Two decimals are about 1 km, which moves a sun time by under three seconds.
"""
import io
import json
import sys
import unicodedata
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent.parent
MIN_POP = 15000          # everywhere
MIN_POP_SMALL = 5000     # in countries where most visitors come from
DENSE = {'US', 'CA', 'GB', 'IE', 'DE', 'AT', 'CH', 'AU', 'NZ', 'NL', 'BE', 'DK', 'SE', 'NO', 'FI', 'IS', 'LU'}
ALT_POP = 50000
LANGS = {'en', 'de', 'fr', 'es', 'it', 'nl', 'pl', 'pt', 'sv', 'da', 'no', 'cs', 'tr', 'fi', 'hu', 'ro', 'hr'}


def fold(s):
    s = unicodedata.normalize('NFD', s.lower())
    return ''.join(c for c in s if not unicodedata.combining(c)).replace('ß', 'ss').replace('ø', 'o').replace('ł', 'l')


def main():
    src = Path(sys.argv[1])
    with zipfile.ZipFile(src / 'cities5000.zip') as z:
        rows = [l.split('\t') for l in z.read('cities5000.txt').decode('utf-8').splitlines()]
    keep = []
    for r in rows:
        pop = int(r[14] or 0)
        if r[7] in ('PPLH', 'PPLQ', 'PPLW', 'PPLCH'):    # historical, abandoned, destroyed
            continue
        if pop >= (MIN_POP_SMALL if r[8] in DENSE else MIN_POP) or r[7] == 'PPLC':
            keep.append((pop, r))
    keep.sort(key=lambda x: (-x[0], x[1][1]))
    big = {r[0]: r for pop, r in keep if pop >= ALT_POP}
    alts = {}
    with zipfile.ZipFile(src / 'alternateNamesV2.zip') as z:
        with z.open('alternateNamesV2.txt') as f:
            for line in io.TextIOWrapper(f, 'utf-8'):
                c = line.rstrip('\n').split('\t')
                if c[1] in big and c[2] in LANGS and not (c[6] == '1' or c[7] == '1'):   # colloquial, historic
                    alts.setdefault(c[1], []).append(c[3])
    admin = {}
    for l in (src / 'admin1CodesASCII.txt').read_text('utf-8').splitlines():
        code, name = l.split('\t')[:2]
        admin[code] = name
    zones, regions, zi, ri = [], [], {}, {}
    clean = lambda s: s.replace(';', ' ').replace('|', ' ').strip()

    def index(table, seen, v):
        if v not in seen:
            seen[v] = len(table)
            table.append(v)
        return seen[v]
    out = []
    for pop, r in keep:
        name, seen, other = clean(r[1]), {fold(r[1])}, []
        for a in [r[2]] + alts.get(r[0], []):
            a = clean(a).replace(',', ' ')
            if a and fold(a) not in seen and all(ord(ch) < 0x250 or ord(ch) in (0x2019,) for ch in a):
                seen.add(fold(a))
                other.append(a)
        reg = clean(admin.get(r[8] + '.' + r[10], ''))
        out.append(';'.join([name, r[8], str(index(regions, ri, reg)), str(round(float(r[4]) * 100)),
                             str(round(float(r[5]) * 100)), str(index(zones, zi, r[17])), ','.join(other)]).rstrip(';'))
    countries = {}
    for l in (src / 'countryInfo.txt').read_text('utf-8').splitlines():
        if l and l[0] != '#':
            c = l.split('\t')
            countries[c[0]] = c[4]
    dest = ROOT / 'data' / 'window_sunlight' / 'cities.txt'
    dest.parent.mkdir(parents=True, exist_ok=True)
    used = sorted({r[8] for _, r in keep})
    dest.write_text('\n'.join(['|'.join(zones), '|'.join(regions),
                               '|'.join(f'{c}={countries.get(c, c)}' for c in used)] + out) + '\n', 'utf-8')
    # the start table: the biggest place of each zone, by its zone's own name where that is a real place
    start = {}
    for pop, r in keep:
        z, leaf = r[17], r[17].split('/')[-1].replace('_', ' ')
        cur = start.get(z)
        if cur is None:
            start[z] = r
        elif fold(leaf) in (fold(r[1]), fold(r[2])) and fold(leaf) not in (fold(cur[1]), fold(cur[2])):
            start[z] = r
    line = '|'.join(';'.join([z, clean(r[1]), countries.get(r[8], r[8]), str(round(float(r[4]) * 100)), str(round(float(r[5]) * 100))])
                    for z, r in sorted(start.items()))
    (src / 'start.txt').write_text(line, 'utf-8')
    print(len(out), 'places,', dest.stat().st_size, 'bytes; start table', len(start), 'zones,', len(line.encode()), 'bytes ->', src / 'start.txt')


if __name__ == '__main__':
    main()
