#!/usr/bin/env python3
"""Makes the maps in tools/img/planets/ for the Planet & Star Size Comparison.

    python util/planets/build.py              fetches what is missing into ~/.cache/gptgames-planets and writes all maps (a minute, needs the network)
    python util/planets/build.py mars io      only these

Every map is a 1024 x 512 plate carrée (longitude -180 to 180, north up) as WebP. Sources, all in the public domain:
the map server of the U.S. Geological Survey's Astrogeology Science Center, the CGI Moon Kit of NASA's Scientific Visualization Studio, and
NASA/JPL's Photojournal. Black-and-white mosaics get the colour the body has to the eye. What no spacecraft has seen (the south of Pluto and Charon, the
north of Triton) is filled with the body's own ground, mirrored and faded: `unseen` in the page says so. Needs pillow and numpy.
"""
import sys, pathlib, urllib.request
import numpy as np
from PIL import Image, ImageFilter

HERE = pathlib.Path(__file__).resolve().parents[2]
OUT = HERE / 'tools/img/planets'
CACHE = pathlib.Path.home() / '.cache/gptgames-planets'
WMS = ('https://planetarymaps.usgs.gov/cgi-bin/mapserv?map=/maps/%s_simp_cyl.map&SERVICE=WMS&VERSION=1.1.1&REQUEST=GetMap&LAYERS=%s'
       '&STYLES=&SRS=EPSG:4326&BBOX=-180,-90,180,90&WIDTH=2048&HEIGHT=1024&FORMAT=image/jpeg')
PIA = 'https://images-assets.nasa.gov/image/%s/%s~orig.jpg'
W, H = 1024, 512


def fetch(name, url):
    f = CACHE / (name + '.jpg')
    if not f.exists() or f.stat().st_size < 5000:
        CACHE.mkdir(parents=True, exist_ok=True)
        f.write_bytes(urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0 (maps for a web page)'}), timeout=90).read())
    return Image.open(f).convert('RGB')


def usgs(name, path, layer): return np.asarray(fetch(name, WMS % (path, layer)), float) / 255
def nasa(pia): return np.asarray(fetch(pia, PIA % (pia, pia)), float) / 255


def grey(a): return a @ [.299, .587, .114]


def tint(a, dark, light, lo=2, hi=98, gamma=1):
    """A grey mosaic in two colours: `dark` for its darkest ground, `light` for its brightest."""
    g = grey(a) if a.ndim == 3 else a
    p, q = np.percentile(g[g > .02], [lo, hi])
    t = np.clip((g - p) / (q - p), 0, 1.15)[..., None] ** gamma
    return np.array(dark) / 255 * (1 - t) + np.array(light) / 255 * t


def fill(a, hole):
    """Unseen ground: the seen part mirrored at the edge of the hole, column by column, softly joined and a little flat."""
    h, w = hole.shape
    hole = np.asarray(Image.fromarray((hole * 255).astype('uint8')).filter(ImageFilter.MaxFilter(9)), float) > 100
    out, mean, deep = a.copy(), a[~hole].mean(0), np.zeros((h, w, 1))
    seen = np.arange(h)
    for x in range(w):
        c = hole[:, x]
        if not c.any() or c.all(): continue
        ok = seen[~c]
        for y in seen[c]:
            e = ok[np.abs(ok - y).argmin()]                 # the nearest seen row, and as far behind it as y lies in front
            m = min(max(2 * e - y, ok.min()), ok.max())
            deep[y, x] = min(abs(e - y) / 170, 1)
            out[y, x] = a[m, x] if not hole[m, x] else a[e, x]
    soft = np.stack([np.asarray(Image.fromarray((np.clip(out[..., k], 0, 1) * 255).astype('uint8')).filter(ImageFilter.GaussianBlur(7)), float) / 255 for k in range(3)], -1)
    m = np.asarray(Image.fromarray((hole * 255).astype('uint8')).filter(ImageFilter.GaussianBlur(10)), float)[..., None] / 255
    return a * (1 - m) * ~hole[..., None] + (soft * (.8 - .6 * deep) + mean * (.2 + .6 * deep)) * m + out * (1 - m) * hole[..., None]


def poles(a, rows=10):
    """The last rows run into one colour: a map is noisy there, and the pole of a globe is one point."""
    for k in range(rows):
        t = 1 - k / rows
        for y in (k, a.shape[0] - 1 - k): a[y] = a[y] * (1 - t) + a[y].mean(0) * t
    return a


def small(a): return np.stack([np.asarray(Image.fromarray(np.clip(a[..., k] * 255, 0, 255).astype('uint8')).resize((W, H), Image.LANCZOS), float) / 255 for k in range(3)], -1)
def shift(a, deg): return np.roll(a, int(a.shape[1] * deg / 360), 1)
def pull(a, colour, k): return a * (1 - k) + grey(a)[..., None] * (np.array(colour) / np.mean(colour)) * k


def mollweide(a, w=2048, h=1024):
    """An elliptical map back to a plate carrée."""
    ink = grey(a) > .04
    ys, xs = np.where(ink)
    x0, x1, y0, y1 = xs.min(), xs.max(), ys.min(), ys.max()
    lat = (np.pi / 2 - (np.arange(h) + .5) / h * np.pi)[:, None]
    lon = ((np.arange(w) + .5) / w * 2 - 1)[None]
    t = lat.copy()
    for _ in range(30): t -= (2 * t + np.sin(2 * t) - np.pi * np.sin(lat)) / np.maximum(2 + 2 * np.cos(2 * t), 1e-6)
    cx, half = (x0 + x1) / 2, (x1 - x0) / 2
    px, py = cx + lon * np.cos(t) * half * .995, y0 + half / 2 - np.sin(t) * half / 2 * np.ones_like(lon)
    return a[np.clip(py, 0, a.shape[0] - 1).astype(int), np.clip(px, 0, a.shape[1] - 1).astype(int)]


def earth():
    a = usgs('earth', 'earth/earth', 'MODIS')
    sea = (a[..., 2] > a[..., 0] * 1.6) & (a[..., 2] > a[..., 1] * 1.5)
    s = np.asarray(Image.fromarray((sea * 255).astype('uint8')).filter(ImageFilter.GaussianBlur(1)), float)[..., None] / 255
    coast = np.asarray(Image.fromarray(((~sea) * 255).astype('uint8')).filter(ImageFilter.GaussianBlur(14)), float)[..., None] / 255
    blue = np.array([18, 52, 104]) / 255 * (1 - coast) + np.array([34, 92, 138]) / 255 * coast
    return np.clip(a * 1.25, 0, 1) * (1 - s) + blue * s


def pluto():
    a = nasa('PIA11707')
    a = np.asarray(Image.fromarray((a * 255).astype('uint8')).resize((2048, 1024), Image.LANCZOS), float) / 255
    return fill(pull(a, (200, 176, 150), .45) * 1.05, grey(a) < .03)


def charon():
    a = usgs('charon', 'pluto/charon', 'NEWHORIZONS_CHARON_MOSAIC')
    hole = np.zeros(a.shape[:2], bool)
    for x in range(a.shape[1]):
        c = np.where(grey(a)[:, x] > .985)[0]
        hole[:, x] = grey(a)[:, x] > .985 if len(c) > 150 else False
    hole = np.asarray(Image.fromarray((hole * 255).astype('uint8')).filter(ImageFilter.MedianFilter(15)), float) > 100
    g = fill(tint(np.where(hole[..., None], .5, a), (84, 80, 78), (196, 190, 184)), hole)
    cap = np.clip((190 - np.arange(1024)) / 150, 0, 1)[:, None, None]                    # its north is rusty: Mordor Macula
    return g * (1 - cap * .55) + g * np.array([1.05, .72, .58]) * cap * .55


def triton():
    a = usgs('triton', 'neptune/triton', 'TRITON_VOYAGER2')
    hole = grey(a) > .985
    hole = np.asarray(Image.fromarray((hole * 255).astype('uint8')).filter(ImageFilter.MedianFilter(9)), float) > 100
    return fill(pull(a, (214, 198, 188), .75) * 1.12, hole)


def ceres():
    a = mollweide(nasa('PIA20351'))
    hole = grey(a) < .05                                                                    # the zigzag edge of the map in the south, and its shadows
    hole[:780] = False
    for y in range(780, 1024): hole[y] |= hole[y - 1]
    hole[820:] = True
    return fill(pull(a, (150, 146, 140), .7) * 1.0, hole)


def vesta():
    a = nasa('PIA14703')
    a = np.asarray(Image.fromarray((a * 255).astype('uint8')).resize((2048, 748)), float) / 255
    a[690:, :400] = a[690:, 400:800][:, ::-1]                                              # the credit printed into the corner
    full = np.full((1024, 2048, 3), .5); full[276:] = a
    hole = np.zeros((1024, 2048), bool); hole[:276] = True
    return fill(tint(full, (74, 70, 64), (206, 198, 184), 1, 99.5), hole)


def patched(name, path, layer, dark, light, dim=.045, **k):
    a = usgs(name, path, layer)
    hole = np.asarray(Image.fromarray(((grey(a) < dim) * 255).astype('uint8')).filter(ImageFilter.MedianFilter(9)), float) > 100
    hole[200:824] = False
    return fill(tint(a, dark, light, **k), hole)


MAPS = {
    'mercury': lambda: tint(usgs('mercury_bw', 'mercury/mercury', 'MESSENGER'), (70, 65, 60), (226, 216, 203), 1.5, 99.6),
    'earth': earth,
    'moon': lambda: tint(np.asarray(fetch('moon', 'https://svs.gsfc.nasa.gov/vis/a000000/a004700/a004720/lroc_color_2k.jpg'), float) / 255, (66, 64, 62), (214, 210, 202), .5, 99.5),
    'mars': lambda: pull(usgs('mars', 'mars/mars', 'MDIM21_color'), (208, 132, 84), .72) * 1.28,
    'phobos': lambda: tint(usgs('phobos', 'mars/phobos', 'VIKING'), (58, 50, 44), (168, 150, 132), 1, 99),
    'jupiter': lambda: nasa('PIA07782') * 1.06,
    'io': lambda: pull(usgs('io', 'jupiter/io', 'SSI_VGR_color'), (232, 208, 128), .4) * 1.2,
    'europa': lambda: patched('europa', 'jupiter/europa', 'GALILEO_VOYAGER', (128, 96, 70), (240, 232, 214), .1, lo=1, hi=97),
    'ganymede': lambda: patched('ganymede', 'jupiter/ganymede', 'GALILEO_VOYAGER', (74, 66, 58), (206, 198, 186), .1, lo=1, hi=99.6),
    'callisto': lambda: patched('callisto', 'jupiter/callisto', 'GALILEO_VOYAGER', (54, 48, 42), (188, 176, 158), .06, lo=1, hi=99.6),
    'enceladus': lambda: tint(usgs('enceladus', 'saturn/enceladus', 'CASSINI'), (150, 160, 168), (250, 252, 253), .5, 97),
    'mimas': lambda: tint(usgs('mimas', 'saturn/mimas', 'CASSINI_MIMAS_MOSAIC'), (92, 92, 92), (222, 220, 216), .5, 99),
    'rhea': lambda: tint(usgs('rhea', 'saturn/rhea', 'CASSINI_VOYAGER'), (106, 104, 102), (232, 230, 226), .5, 99),
    'iapetus': lambda: tint(usgs('iapetus', 'saturn/iapetus', 'CASSINI_VOYAGER'), (48, 38, 30), (226, 220, 210), .5, 99),
    'triton': triton, 'pluto': pluto, 'charon': charon, 'ceres': ceres, 'vesta': vesta,
}

if __name__ == '__main__':
    OUT.mkdir(parents=True, exist_ok=True)
    for name in sys.argv[1:] or MAPS:
        a = poles(np.clip(small(MAPS[name]()), 0, 1))
        Image.fromarray((a * 255 + .5).astype('uint8')).save(OUT / (name + '.webp'), quality=74, method=6)
        print(f'{name:10} {(OUT / (name + ".webp")).stat().st_size / 1024:5.0f} KB  mean #%02x%02x%02x' % tuple((a.mean((0, 1)) * 255).astype(int)))
