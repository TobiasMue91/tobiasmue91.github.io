"""The pixel typeface of games/space_invaders.html (Low Moon), drawn here and embedded there as WOFF2.

    pip install fonttools brotli
    python util/low_moon/font.py        # writes the font into the page, between url(data:font/woff2;base64, and )

At most five by seven pixels a letter, capitals only: small letters show the capital. Change a letter below and run it again.
"""
import base64
import io
import re
from pathlib import Path

from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen

PAGE = Path(__file__).resolve().parents[2] / 'games' / 'space_invaders.html'
LETTERS = {
    'A': '.###. #...# #...# ##### ##..# ##..# ##..#', 'B': '####. #...# #...# ####. ##..# ##..# ####.',
    'C': '.###. #...# #.... ##... ##... ##..# .###.', 'D': '####. #...# #...# ##..# ##..# ##..# ####.',
    'E': '##### #.... #.... ####. ##... ##... #####', 'F': '##### #.... #.... ####. ##... ##... ##...',
    'G': '.###. #...# #.... ##.## ##..# ##..# .###.', 'H': '#...# #...# #...# ##### ##..# ##..# ##..#',
    'I': '.###. ..#.. ..#.. .##.. .##.. .##.. .###.', 'J': '....# ....# ....# ...## ...## #..## .###.',
    'K': '#...# #..#. #.#.. ###.. ##.#. ##..# ##..#', 'L': '#.... #.... #.... ##... ##... ##... #####',
    'M': '#...# ##.## #.#.# #.#.# ##..# ##..# ##..#', 'N': '#...# ##..# #.#.# #.#.# ##.## ##..# ##..#',
    'O': '.###. #...# #...# ##..# ##..# ##..# .###.', 'P': '####. #...# #...# ####. ##... ##... ##...',
    'Q': '.###. #...# #...# ##..# ##.## ##..# .####', 'R': '####. #...# #...# ####. ##.#. ##..# ##..#',
    'S': '.#### #.... #.... .###. ...## ...## ####.', 'T': '##### ..#.. ..#.. .##.. .##.. .##.. .##..',
    'U': '#...# #...# #...# ##..# ##..# ##..# .###.', 'V': '#...# #...# #...# ##..# ##..# .#.#. ..#..',
    'W': '#...# #...# #...# #.#.# #.#.# ##.## #...#', 'X': '#...# #...# .#.#. ..#.. .#.#. ##..# ##..#',
    'Y': '#...# #...# .#.#. ..#.. .##.. .##.. .##..', 'Z': '##### ....# ...#. ..#.. .##.. ##... #####',
    '0': '.###. #...# #..## #.#.# ##..# ##..# .###.', '1': '..#.. .##.. ..#.. ..#.. .##.. .##.. .###.',
    '2': '.###. #...# ....# ..##. .##.. ##... #####', '3': '.###. #...# ....# ..##. ...## #..## .###.',
    '4': '#..#. #..#. #..#. ##### ...## ...## ...##', '5': '##### #.... ####. ....# ...## #..## .###.',
    '6': '.###. #.... #.... ####. ##..# ##..# .###.', '7': '##### ....# ...#. ..#.. .##.. .##.. .##..',
    '8': '.###. #...# #...# .###. ##..# ##..# .###.', '9': '.###. #...# #...# .#### ...## ...## .###.',
    '.': '..... ..... ..... ..... ..... .##.. .##..', ',': '..... ..... ..... ..... .##.. .##.. .#...',
    '!': '..#.. ..#.. ..#.. ..#.. ..#.. ..... ..#..', '?': '.###. #...# ....# ..##. ..#.. ..... ..#..',
    "'": '..#.. ..#.. .#... ..... ..... ..... .....', ':': '..... .##.. .##.. ..... .##.. .##.. .....',
    '-': '..... ..... ..... .###. ..... ..... .....', '+': '..... ..#.. ..#.. ##### ..#.. ..#.. .....',
    '/': '....# ....# ...#. ..#.. .#... #.... #....', '%': '##..# ##.#. ...#. ..#.. .#... .#.## #..##',
    '=': '..... ..... ##### ..... ##### ..... .....', '(': '...#. ..#.. ..#.. ..#.. ..#.. ..#.. ...#.',
    ')': '.#... ..#.. ..#.. ..#.. ..#.. ..#.. .#...', '·': '..... ..... ..... .##.. .##.. ..... .....',
    '×': '..... #...# .#.#. ..#.. .#.#. #...# .....', '←': '..... ..#.. .#... ##### .#... ..#.. .....',
    '→': '..... ..#.. ...#. ##### ...#. ..#.. .....',
}
ALIAS = {'’': "'", '–': '-'}
PX = 100


def trim(rows):
    """Letters are as wide as they are drawn, so that an I or a 1 leaves no hole in its word."""
    used = [i for i in range(5) if any(r[i] == '#' for r in rows)]
    return [r[used[0]:used[-1] + 1] for r in rows]


def glyph(rows):
    pen = TTGlyphPen(None)
    for r, row in enumerate(rows):
        for run in re.finditer('#+', row):
            x0, x1, y0, y1 = run.start() * PX, run.end() * PX, (6 - r) * PX - 1, (7 - r) * PX + 1
            pen.moveTo((x0, y0)), pen.lineTo((x0, y1)), pen.lineTo((x1, y1)), pen.lineTo((x1, y0)), pen.closePath()
    return pen.glyph()


names = {c: f'g{ord(c):04x}' for c in LETTERS}
glyphs = {'.notdef': TTGlyphPen(None).glyph(), 'space': TTGlyphPen(None).glyph(), **{names[c]: glyph(trim(r.split())) for c, r in LETTERS.items()}}
cmap = {32: 'space', 0xa0: 'space', **{ord(c): n for c, n in names.items()}, **{ord(c.lower()): n for c, n in names.items() if c.isalpha() and c.isascii()},
        **{ord(a): names[c] for a, c in ALIAS.items()}}
fb = FontBuilder(8 * PX, isTTF=True)
fb.setupGlyphOrder(list(glyphs))
fb.setupCharacterMap(cmap)
fb.setupGlyf(glyphs)
width = {'.notdef': 5, 'space': 3, **{names[c]: len(trim(r.split())[0]) for c, r in LETTERS.items()}}
fb.setupHorizontalMetrics({n: ((width[n] + 1) * PX, 0) for n in glyphs})
fb.setupHorizontalHeader(ascent=8 * PX, descent=-PX)
fb.setupNameTable({'familyName': 'Low Moon', 'styleName': 'Regular'})
fb.setupOS2(sTypoAscender=8 * PX, sTypoDescender=-PX, usWinAscent=8 * PX, usWinDescent=PX, sCapHeight=7 * PX, sxHeight=7 * PX)
fb.setupPost()
fb.font.flavor = 'woff2'
out = io.BytesIO()
fb.save(out)
data = base64.b64encode(out.getvalue()).decode()
page = PAGE.read_text(encoding='utf8')
new, n = re.subn(r'(url\(data:font/woff2;base64,)[A-Za-z0-9+/=]*(\))', lambda m: m[1] + data + m[2], page)
if n != 1:
    raise SystemExit('no place for the font in ' + str(PAGE))
PAGE.write_text(new, encoding='utf8')
print(f'{len(LETTERS)} letters, {len(data)} characters of base64')
