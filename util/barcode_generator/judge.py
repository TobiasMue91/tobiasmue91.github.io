"""Lets another program read the barcodes of tools/barcode_generator.html, and keeps some as vectors for its suite.

    pip install zxing-cpp pymupdf pillow
    python util/barcode_generator/judge.py            # 2,000 random codes of all eleven kinds; exit 1 if one is read wrong
    python util/barcode_generator/judge.py --write    # the same, then writes test/barcode_generator.vectors.json

The bars come out of a PDF drawn by the page's own core, at the bar widths of 203, 300 and 600 dpi printers, rendered at 300 dpi
by MuPDF and read by zxing-cpp. Run it after any change to the encoders, and with --write only once it finds nothing.
"""
import json
import subprocess
import sys
import tempfile
from pathlib import Path

import pymupdf
import zxingcpp
from PIL import Image

HERE = Path(__file__).resolve().parent
VECTORS = HERE.parents[1] / "test" / "barcode_generator.vectors.json"
KIND = {"ean13": "EAN-13", "isbn": "EAN-13", "upca": "EAN-13", "ean8": "EAN-8", "upce": "UPC-E", "code128": "Code 128", "gs1": "Code 128",
        "code39": "Code 39", "itf14": "ITF", "itf": "ITF", "codabar": "Codabar"}


def judge(case, page):
    pix = page.get_pixmap(dpi=300, colorspace="gray")
    # Code 39 without the "full ASCII" reading, in which /T means the digit 4
    only = {"formats": zxingcpp.BarcodeFormat.Code39Std} if case["type"] == "code39" else {}
    got = zxingcpp.read_barcodes(Image.frombytes("L", (pix.width, pix.height), pix.samples), ean_add_on_symbol=zxingcpp.EanAddOnSymbol.Read, **only)
    kinds, texts = {str(g.format) for g in got}, [g.text.replace(" ", "") if case["type"] in ("ean13", "isbn", "upca") else g.text for g in got]
    want = case["value"] + case["addon"]
    if case["type"] == "upca":
        want = "0" + want  # a UPC-A is an EAN-13 that starts with 0, and is given back as one
    if case["type"] == "upce":
        want = case["long"]
        texts = [t.lstrip("0") for t in texts] + [t for t in texts]
        return KIND["upce"] in kinds and (want.lstrip("0") in texts or case["value"] in texts), got
    if case["type"] == "codabar":
        want, texts = want.strip("ABCD"), [t.strip("ABCD") for t in texts]
    if case["type"] == "gs1" and str(got[0].content_type if got else "") != "ContentType.GS1":
        return False, got
    return KIND[case["type"]] in kinds and want in texts, got


def part(seed):
    with tempfile.TemporaryDirectory() as tmp:
        out = str(Path(tmp) / "cases")
        subprocess.run(["node", str(HERE / "cases.mjs"), str(seed), "500", out], check=True)
        cases, doc = json.loads(Path(out + ".json").read_text()), pymupdf.open(out + ".pdf")
        return cases, doc.page_count, [(c, judge(c, doc.load_page(i))) for i, c in enumerate(c for c in cases if "error" not in c)]


def main():
    bad, kept, total = 0, [], 0
    for seed in range(1, 5):
        cases, _, results = part(seed)
        for c in cases:
            total += 1
            if "error" in c:
                bad += 1
                print("refused", c)
        for c, (fine, got) in results:
            if not fine:
                bad += 1
                print("read wrong", {k: v for k, v in c.items() if k != "runs"}, [(str(g.format), g.text) for g in got])
        if seed == 1:
            kept = [[c["type"], c["raw"], c["value"], c["addon"], c["runs"]] for c in cases[:330]]
    print(f"{total} codes, {bad} wrong")
    if bad:
        sys.exit(1)
    if "--write" in sys.argv:
        VECTORS.write_text("[\n" + ",\n".join(json.dumps(k, ensure_ascii=False) for k in kept) + "\n]\n", encoding="utf-8", newline="\n")
        print("wrote", VECTORS.name)


if __name__ == "__main__":
    main()
