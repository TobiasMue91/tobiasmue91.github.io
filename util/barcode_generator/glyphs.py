"""Writes the OCR-B outlines of tools/barcode_generator.html into the page: `const OCRB = {...}` and the web font of its own.

    python util/barcode_generator/glyphs.py ocrb10.otf

The font is ocrb10.otf from https://ctan.org/pkg/ocr-b-outline (Norbert Schwarz, outlines by Zdenek Wagner: "you may freely
use, modify, and/or distribute any of these files, without limitation"). OCR-B is the face the EAN and UPC standards name for
the digits under the bars. They are drawn as outlines, so a saved SVG or PDF needs no font. Needs fonttools and brotli.
"""
import base64
import io
import json
import re
import sys
from pathlib import Path

from fontTools.pens.basePen import BasePen
from fontTools.subset import Options, Subsetter
from fontTools.ttLib import TTFont

PAGE = Path(__file__).resolve().parents[2] / "tools" / "barcode_generator.html"
CHARS = [chr(c) for c in range(32, 127)]


class Pen(BasePen):
    """M, L, C and Z with whole numbers, y down, relative to the point before: short, and trivial to read back."""

    def __init__(self, glyphs):
        super().__init__(glyphs)
        self.out, self.at = [], (0, 0)

    def put(self, op, *points):
        nums = []
        for x, y in points:
            x, y = round(x), -round(y)
            nums += [x - self.at[0], y - self.at[1]]
        self.at = (round(points[-1][0]), -round(points[-1][1]))
        self.out.append(op + " ".join(map(str, nums)))

    def _moveTo(self, p): self.put("m", p)
    def _lineTo(self, p): self.put("l", p)
    def _curveToOne(self, a, b, c): self.put("c", a, b, c)
    def _closePath(self): self.out.append("z")


def main(path):
    font = TTFont(path)
    cmap, glyphs = font.getBestCmap(), font.getGlyphSet()
    out, widths = {}, set()
    for ch in CHARS:
        pen = Pen(glyphs)
        glyphs[cmap.get(ord(ch)) or cmap[0x2019]].draw(pen)
        out[ch] = "".join(pen.out).replace(" -", "-")
        widths.add(round(glyphs[cmap.get(ord(ch)) or cmap[0x2019]].width))
    assert len(widths) == 1, widths
    options = Options()
    options.flavor, options.hinting, options.layout_features = "woff2", False, []
    sub = Subsetter(options)
    sub.populate(text="".join(CHARS))
    sub.subset(font)
    font.flavor, data = "woff2", io.BytesIO()
    font.save(data)
    line = f"const OCRB = {{w: {widths.pop()}, g: {json.dumps(out, ensure_ascii=False, separators=(',', ':'))}}};"
    face = f"@font-face{{font-family:OCRB;font-display:block;src:url(data:font/woff2;base64,{base64.b64encode(data.getvalue()).decode()}) format('woff2')}}"
    html = PAGE.read_text(encoding="utf-8")
    html, a = re.subn(r"const OCRB = .*", lambda _: line, html)
    html, b = re.subn(r"@font-face\{font-family:OCRB.*", lambda _: face, html)
    assert (a, b) == (1, 1), (a, b)
    PAGE.write_text(html, encoding="utf-8", newline="\n")
    print(f"outlines {len(line)} bytes, web font {len(face)} bytes, {len(CHARS)} characters")


if __name__ == "__main__":
    main(sys.argv[1])
