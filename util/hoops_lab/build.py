"""Build the standalone German playtest: python util/hoops_lab/build.py path/to/output.html"""
import argparse
from pathlib import Path

HERE = Path(__file__).resolve().parent
GAME = HERE.parents[1] / "games/sunset_hoops.html"


def build():
    source = GAME.read_text(encoding="utf-8")

    def part(start, end):
        # Fail visibly if the game no longer supplies the expected shared code.
        i = source.index(start)
        return source[i:source.index(end, i)]

    page = (HERE / "lab.html").read_text(encoding="utf-8")
    blocks = {
        "engine": part('  <script id="rules">', '    let render = makeCourt') + "</script>",
        "sound": part('      <button id="sound"', '    </header>'),
        "camera": "<script>" + part("    function scene()", "    function startInput") + "</script>",
        "controls": (HERE / "controls.js").read_text(encoding="utf-8"),
    }
    for key, block in blocks.items():
        marker = f"<!-- {key} -->"
        assert page.count(marker) == 1
        page = page.replace(marker, block)
    return page


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    with args.output.open("x", encoding="utf-8") as out:
        out.write(build())
