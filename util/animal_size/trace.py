#!/usr/bin/env python3
"""Traces the outlines of tools/animal_size_comparison.html from PhyloPic and finds the line each is measured by.

    python util/animal_size/trace.py --lines                 after a change of a measure in animals.txt; no download
    python util/animal_size/trace.py "Red Panda"             trace one anew (its picture is named in outlines.json)
    python util/animal_size/trace.py "Aardvark" <uuid>       a new animal, or another picture for an old one
    then: node util/animal_size/build.mjs && npm run test:animalsize

To add an animal: find its picture on https://www.phylopic.org/ (the uuid is in the address), standing or seen from the side, all
feet on the ground, the mouth shut; write its line in animals.txt; run the third form. --lines prints the size of each outline as it
comes out of its one measurement: compare it with what is published, a wrong picture shows there. Animals face left and lie level:
FLIP and TURN below. A picture under CC BY is credited on the page and in the saved picture; anything -NC, -ND or -SA is refused.

Needs: potrace (apt), pip install pillow numpy scipy scikit-image
"""
import io, json, os, re, subprocess, sys, tempfile, urllib.request
import numpy as np
from PIL import Image, ImageChops, ImageDraw, ImageFilter
from scipy import ndimage as nd

HERE = os.path.dirname(os.path.abspath(__file__))
ANIMALS, OUT = os.path.join(HERE, 'animals.txt'), os.path.join(HERE, 'outlines.json')
Image.MAX_IMAGE_PIXELS = None

FLIP = set('Wolf,Walrus,Elephant Seal,Shrimp,Hippo,Camel,Grizzly Bear,Leopard,Jaguar,Cheetah,Gorilla,Chimpanzee,Horse,Zebra,Cow,Deer,Kangaroo,Sheep,Panda,Red Panda,Beaver,Meerkat,Hedgehog,Mouse,Rat,Frog,Snail,Ladybug,Ant,Cockroach,Fly,Scorpion,Ostrich,Swan,Peacock,Parrot,Turkey,Goose,Bluebird,Crocodile,Snake,Python,Dire Wolf,Moa,Elephant Bird,Sauropod,Giraffe'.split(','))
TURN = {'Anaconda': 90, 'Titanoboa': 90, 'Axolotl': -24, 'Crocodile': 19, **dict.fromkeys('Green Turtle,Leatherback Turtle,Beetle,Goliath Beetle,Cricket,Spider,Tarantula'.split(','), 90)}
# hair and rough edges smoothed, by a blur of this share of the length
SMOOTH = {'Giraffe': .004, 'Horse': .006, 'Hippo': .007, 'Camel': .006, 'Sunfish': .005, 'African Elephant': .004, 'Chimpanzee': .004, 'Beetle': .002, 'Goliath Beetle': .002, 'Tarantula': .002, 'Rooster': .002, 'Hedgehog': .002, 'Dire Wolf': .002, 'Moose': .002, 'Human': .0015,
          **dict.fromkeys('Donkey,Llama,Kiwi,Squirrel,Hyena,German Shepherd,Dog,Flea,Dodo,Wolf,Skunk,Emu'.split(','), .003)}
FAINT = {'Fly': 20, 'Meganeura': 30, 'Cockroach': 50, 'Cricket': 50, 'Bee': 40}                    # see-through wings and feelers count as well
CLOSE = {'Meganeura': .012, 'Fly': .006}                                                           # gaps between the veins of a wing
HOLES = {'Butterfly'}                                                                              # its pattern is kept
LARGEST = {'Sloth', 'Therizinosaurus', 'Hammerhead Shark', 'Lobster'}                              # without the branch, the scale bar, the label
CROP = {'Hamster': (0, 0, .79, 1), 'Therizinosaurus': (0, 0, 1, .985)}
ERASE = {'Mouse': [(.84, 1.1), (.84, .84), (1.1, .80), (1.1, 1.1)],                                 # the tip of its tail, which hung below its feet
         'African Elephant': [(-.1, .36), (.036, .36), (.036, .54), (-.1, .54)],                    # the tip of a tusk that looks like a horn on its trunk
         'Kangaroo': [(-.1, .592), (.083, .598), (.10, .66), (.112, .72), (.118, .752), (-.1, .78)]}  # the young one in its pouch
THIN = set('Jellyfish,Shrimp,Cockroach,Ant,Mosquito,Spider,Cricket,Dragonfly,Meganeura,Tarantula,Diplodocus,Microbe'.split(','))
LONG = {'Human': 1500, 'Butterfly': 4200, 'Microbe': 2600}                                         # characters of path allowed, else 2100


def get(url):
    return urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'silhouette-check/1.0'}), timeout=60).read()


def picture(uuid):
    """The PhyloPic image and what its licence asks for."""
    links = json.loads(get(f'https://api.phylopic.org/images/{uuid}'))
    attribution, links = links.get('attribution'), links['_links']
    lic = links['license']['href']
    if re.search(r'-(nc|nd|sa)', lic): sys.exit(f'{uuid}: {lic} cannot be used here')
    im = Image.open(io.BytesIO(get(links['rasterFiles'][0]['href']))).convert('RGBA')
    im.thumbnail((2048, 2048))
    return im, dict(phylopic=uuid, by=attribution or links['contributor']['title'], licence='CC BY ' + lic.split('/by/')[1].split('/')[0] if '/by/' in lic else 'CC0' if 'zero' in lic else 'public domain', taxon=links['self']['title'])


def box(m):
    return m.crop(m.point(lambda v: 255 * (v > 127)).getbbox())


def silhouette(id, im):
    """Black on white, facing left, lying level, without what does not belong to the animal."""
    small = max(im.size) < 1000
    if small:
        g = 1500 / max(im.size)
        im = im.resize((round(im.width * g), round(im.height * g)), Image.BICUBIC).filter(ImageFilter.GaussianBlur(g * .55))
    a = np.asarray(im)
    m = a[..., 3].astype(int) > FAINT.get(id, 110)
    if id in HOLES: m &= a[..., :3].mean(-1) < 150
    m = Image.fromarray((m * 255).astype('uint8'))
    if id in FLIP: m = m.transpose(Image.FLIP_LEFT_RIGHT)
    if id in TURN: m = m.rotate(TURN[id], expand=True, resample=Image.BICUBIC)
    m = box(m)
    if id in CROP: w, h = m.size; l, t, r, b = CROP[id]; m = box(m.crop((int(l * w), int(t * h), int(r * w), int(b * h))))
    if id in ERASE: w, h = m.size; m = m.copy(); ImageDraw.Draw(m).polygon([(x * w, y * h) for x, y in ERASE[id]], fill=0); m = box(m)
    if id in CLOSE:
        r = int(CLOSE[id] * max(m.size)); y, x = np.ogrid[-r:r + 1, -r:r + 1]
        m = box(Image.fromarray((nd.binary_fill_holes(nd.binary_closing(np.pad(np.asarray(m) > 127, r * 2), x * x + y * y <= r * r)) * 255).astype('uint8')))
    if id in SMOOTH and not small:
        p = 8; w, h = m.size; q = Image.new('L', (w + 2 * p, h + 2 * p), 0); q.paste(m, (p, p))
        m = box(q.filter(ImageFilter.GaussianBlur(SMOOTH[id] * max(w, h))).point(lambda v: 255 * (v > 118)))
    if id in LARGEST:
        a = np.asarray(m) > 127; lb, n = nd.label(a)
        m = box(Image.fromarray(((lb == 1 + int(np.argmax(nd.sum(a, lb, range(1, n + 1))))) * 255).astype('uint8')))
    return m


def path(id, m, sizes=((900, .8), (760, 1.0), (640, 1.0), (540, 1.1), (460, 1.2), (400, 1.2), (340, 1.2), (290, 1.2), (240, 1.2))):
    """potrace, then whole numbers in a box whose longer side is the first of the sizes that gives a short enough path."""
    for side, tol in sizes:
        f = side / max(m.size); w, h = max(2, round(m.width * f)) * 2, max(2, round(m.height * f)) * 2
        s = (m.filter(ImageFilter.GaussianBlur(.45 / f)) if f < 1 else m).resize((w, h), Image.LANCZOS)
        pad = Image.new('L', (w + 4, h + 4), 0); pad.paste(s, (2, 2))
        with tempfile.TemporaryDirectory() as tmp:
            pbm = os.path.join(tmp, 'a.pbm'); pad.point(lambda v: 0 if v > (104 if id in THIN else 124) else 255).convert('1').save(pbm)
            svg = subprocess.run(['potrace', '-s', '-a', '1.2', '-O', str(tol * 2), '-t', '30', '-o', '-', pbm], capture_output=True, text=True, check=True).stdout
        d, k = whole(svg, side / max(w, h), side, id in HOLES), side / max(w, h)
        if len(d) <= LONG.get(id, 2100): break
    return snug(dict(w=round(w * k), h=round(h * k), d=d))


def whole(svg, k, side, holes):
    tx, ty, sx, sy = map(float, re.search(r'translate\(([\d.]+),([\d.]+)\) scale\(([\d.-]+),([\d.-]+)\)', svg).groups())
    q = lambda p: (round((tx + sx * p[0] - 2) * k), round((ty + sy * p[1] - 2) * k))
    subs = []
    for d in re.findall(r'<path d="([^"]+)"', svg):
        tk = re.findall(r'[MmLlCcZz]|-?\d+', d); i = 0; c = (0, 0); cmd = None
        while i < len(tk):
            if tk[i].isalpha(): cmd = tk[i]; i += 1
            if cmd in 'Zz': subs[-1].append(('z', [])); c = start; continue
            pts = []
            for _ in range(3 if cmd in 'Cc' else 1):
                p = (int(tk[i]), int(tk[i + 1])); i += 2; pts.append((c[0] + p[0], c[1] + p[1]) if cmd.islower() else p)
            c = pts[-1]; Q = [q(p) for p in pts]
            if cmd in 'Mm': start = c; last = Q[0]; subs.append([('M', list(last))]); cmd = 'l' if cmd == 'm' else 'L'; continue
            if len({last, *Q}) == 1: continue
            nums = []; origin = last
            for p in Q: nums += [p[0] - origin[0], p[1] - origin[1]]
            subs[-1].append((cmd.lower(), nums)); last = Q[-1]
    def area(sub):
        x, y = x0, y0 = sub[0][1]; a = 0
        for _, r in sub[1:]:
            if r: a += x * (y + r[-1]) - (x + r[-2]) * y; x += r[-2]; y += r[-1]
        return (a + x * y0 - x0 * y) / 2
    big = max(map(area, subs), key=abs); out = last = ''
    for sub in subs:
        a = area(sub)
        if abs(a) < side * side * .00006 or (a * big < 0 and not holes and abs(a) < abs(big) * .004): continue
        for c, nums in sub:
            t = '' if c == last and c not in 'Mz' else c
            for n in nums: t += str(n) if n < 0 or (t and not t[-1].isdigit()) else ' ' + str(n)
            out += t; last = c
    return out


def flat(d, n=8):
    subs = []; tk = re.findall(r'[A-Za-z]|-?\d+', d); i = 0; x = y = 0
    while i < len(tk):
        if tk[i].isalpha(): cmd = tk[i]; i += 1
        if cmd == 'z': x, y = subs[-1][0]; continue
        if cmd == 'M': x, y = float(tk[i]), float(tk[i + 1]); i += 2; subs.append([(x, y)]); cmd = 'l'
        elif cmd == 'l': x += float(tk[i]); y += float(tk[i + 1]); i += 2; subs[-1].append((x, y))
        else:
            a = [float(v) for v in tk[i:i + 6]]; i += 6; P = [(x, y), (x + a[0], y + a[1]), (x + a[2], y + a[3]), (x + a[4], y + a[5])]
            for t in (k / n for k in range(1, n + 1)): u = 1 - t; subs[-1].append(tuple(u ** 3 * P[0][j] + 3 * u * u * t * P[1][j] + 3 * u * t * t * P[2][j] + t ** 3 * P[3][j] for j in (0, 1)))
            x, y = P[3]
    return subs


def snug(p):
    """A feeler lost in tracing leaves an empty margin: back into a box that fits."""
    q = np.array([c for s in flat(p['d']) for c in s]); (x0, y0), (x1, y1) = q.min(0), q.max(0)
    if max(x0, p['w'] - x1, y0, p['h'] - y1) < 8: return p
    dx, dy = round(x0), round(y0)
    move = lambda m: f"M{int(m[1]) - dx}{'' if int(m[2]) < dy else ' '}{int(m[2]) - dy}"
    return dict(d=re.sub(r'M(-?\d+) ?(-?\d+)', move, p['d']), w=round(x1) - dx, h=round(y1) - dy)


def mask(p, s=1.0, pad=0):
    size = (int(p['w'] * s) + 2 * pad + 1, int(p['h'] * s) + 2 * pad + 1); m = Image.new('L', size, 0)
    for sub in flat(p['d']):
        if len(sub) > 2: l = Image.new('L', size, 0); ImageDraw.Draw(l).polygon([(x * s + pad, y * s + pad) for x, y in sub], fill=255); m = ImageChops.difference(m, l)
    return m


def bow(a, c, b, n=16):
    return [tuple((1 - t) ** 2 * a[j] + 2 * t * (1 - t) * c[j] + t * t * b[j] for j in (0, 1)) for t in [k / n for k in range(n + 1)]]


def canvas(p, s, pad):
    m = mask(p, s, pad); return m, ImageDraw.Draw(m), lambda x, y: (pad + x * p['w'] * s, pad + y * p['h'] * s)


def whale(p):
    """The picture has no flipper: 3 m of one, hanging back."""
    m, d, f = canvas(p, 2, 300)
    d.polygon([f(*q) for q in bow((.225, .85), (.27, 1.16), (.345, 1.40)) + bow((.345, 1.40), (.325, 1.12), (.285, .9))], fill=255)
    return path('Blue Whale', box(m), ((900, .8),))


def unicorn(horse):
    m, d, f = canvas(horse, 3, 500)
    d.polygon([f(.077, .10), f(.099, .066), f(-.012, -.165)], fill=255)
    return path('Unicorn', box(m), ((700, .8),))


def dragon(b):
    """A Brachiosaurus with wings, horns, a crest and a spade at the end of its tail."""
    m, d, f = canvas(b, 2.4, 1300)
    def wing(S, W, tips, R, bend=.34):
        pts = bow(S, ((S[0] + W[0]) / 2 - .02, (S[1] + W[1]) / 2 + .06), W, 14) + bow(W, ((W[0] + tips[0][0]) / 2, min(W[1], tips[0][1]) - .03), tips[0], 14)
        for a, c in zip(tips, tips[1:] + [R]): x, y = (a[0] + c[0]) / 2, (a[1] + c[1]) / 2; pts += bow(a, (x + (W[0] - x) * bend, y + (W[1] - y) * bend), c, 14)
        d.polygon([f(*p) for p in pts], fill=255); d.polygon([f(W[0] - .012, W[1] + .02), f(W[0] + .012, W[1]), f(W[0] - .022, W[1] - .07)], fill=255)
    wing((.31, .56), (.355, .02), [(.63, -.33), (.70, -.02), (.68, .23)], (.50, .60))
    wing((.285, .56), (.265, .05), [(.40, -.40), (.52, -.16), (.52, .1)], (.42, .56))
    for q in ([(.045, .005), (.075, .025), (.135, -.075)], [(.025, .004), (.052, 0), (.10, -.10)], [(.975, .865), (.985, .80), (1.075, .905), (.955, .955), (.985, .895)]): d.polygon([f(*p) for p in q], fill=255)
    body = np.asarray(mask(b, 2.4, 1300)) > 127
    for x in (.07 + i * .034 for i in range(24)):
        c = int(f(x, 0)[0]); ys = np.nonzero(body[:, c])[0]
        if len(ys) and not .27 < x < .52: k, y = 1 if x < .3 else .8 * (1 - (x - .3) * .9), ys[0]; d.polygon([(c - 18, y + 14), (c + 22, y + 22), (c + 26 * k + 6, y - 30 * k)], fill=255)
    return path('Dragon', box(m), ((900, .8),))


def line(id, measure, p):
    """The measured line on the outline: its length in units of the path (u) and its points as shares of the box."""
    how, w, h = measure.split('=')[0], p['w'], p['h']; t, n = how[0], [float(x) for x in re.findall(r'\d*\.?\d+', how[1:].replace('-', ' '))]
    if t == 'W': return w, [(0, .5), (1, .5)]
    if t == 'H': return h, [(.5, 0), (.5, 1)]
    if t == 'X': return (n[1] - n[0]) * w, [(n[0], .5), (n[1], .5)]
    if t == 'Y': return (n[1] - n[0]) * h, [(.5, n[0]), (.5, n[1])]
    if t == 'S':
        X = n[0] * w; top = min(a[1] + (b[1] - a[1]) * (X - a[0]) / (b[0] - a[0]) for s in flat(p['d']) for a, b in zip(s, s[1:] + s[:1]) if (a[0] - X) * (b[0] - X) <= 0 and a[0] != b[0])
        return h - top, [(n[0], top / h), (n[0], 1)]
    A, B = (n[0] * w, n[1] * h), (n[2] * w, n[3] * h)
    if t == 'L': return float(np.hypot(A[0] - B[0], A[1] - B[1])), [(n[0], n[1]), (n[2], n[3])]
    if t != 'P': sys.exit(f'{id}: measure {measure}')
    # P: along the middle of the body
    from skimage.graph import route_through_array
    from skimage.morphology import skeletonize
    s = 1000 / max(w, h); m = np.asarray(mask(p, s, 4)) > 127; bone = skeletonize(m); ys, xs = np.nonzero(bone)
    near = lambda q: min(zip(ys, xs), key=lambda c: (c[1] - 4 - q[0] * s) ** 2 + (c[0] - 4 - q[1] * s) ** 2)
    way = np.array(route_through_array(np.where(bone, 1, np.where(m, 40, 1e6)), near(A), near(B), fully_connected=True, geometric=True)[0], float)
    q = np.vstack([[A[1] * s + 4, A[0] * s + 4], nd.uniform_filter1d(way, 25, axis=0)[::12], [B[1] * s + 4, B[0] * s + 4]])
    return float(np.hypot(*np.diff(q, axis=0).T).sum()) / s, [((x - 4) / s / w, (y - 4) / s / h) for y, x in q]


def main(args):
    rows = [[c.strip() for c in l.rstrip('\n').split(' | ')] for l in open(ANIMALS, encoding='utf-8') if l.strip() and l[0] != '#']
    out = json.load(open(OUT, encoding='utf-8')) if os.path.exists(OUT) else {}
    if not args: sys.exit(__doc__)
    if args[0] != '--lines':
        id = args[0]
        if id not in [r[0] for r in rows]: sys.exit(f'{id}: write its line in animals.txt first')
        if id in ('Unicorn', 'Dragon'): out[id] = dict(composed=out[id]['composed'], **(unicorn(out['Horse']) if id == 'Unicorn' else dragon(out['Sauropod'])))
        else:
            im, meta = picture(args[1] if len(args) > 1 else out[id]['phylopic']); p = path(id, silhouette(id, im))
            out[id] = {**meta, **(whale(p) if id == 'Blue Whale' else p)}
    final = {}
    for id, _, _, _, measure, *_ in rows:
        o = out[id]; u, pts = line(id, measure, o); m = float(measure.split('=')[1]) / u
        final[id] = {'w': o['w'], 'h': o['h'], 'u': round(u, 1), 'line': [[round(x, 3), round(y, 3)] for x, y in pts], **{k: o[k] for k in ('phylopic', 'by', 'licence', 'taxon', 'composed') if k in o}, 'd': o['d']}
        if args[0] in ('--lines', id): print(f"{id}: {measure} makes it {o['w'] * m:.3g} x {o['h'] * m:.3g} m")
    with open(OUT, 'w', encoding='utf-8') as f: f.write('{\n' + ',\n'.join(json.dumps(k) + ': ' + json.dumps(v, separators=(',', ':'), ensure_ascii=False) for k, v in final.items()) + '\n}\n')


if __name__ == '__main__': main(sys.argv[1:])
