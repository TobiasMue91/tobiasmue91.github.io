"""Write games/index.html and tools/index.html: plain-HTML lists of every catalogue entry.

The homepage builds its cards with JavaScript, and most pages link to no other page, so a crawler that
does not run the catalogue's script finds the games and tools only through sitemap.xml. These two pages
are the static path to every entry: the homepage footer links to them, they are in the sitemap, and each
lists its entries by category with a real <a href>.

They are generated, never edited by hand. Run after adding, renaming or removing an entry:

    python util/hub_pages.py          # rewrite both pages from data/games.json and data/tools.json
    python util/hub_pages.py --check  # exit 1 if either page is out of date (nothing written)
"""
import argparse
import html
import json
import re
import sys
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SITE = 'https://www.gptgames.dev/'

HUBS = {
    'games': {
        'title': 'Free Browser Games – {n} Games to Play Online, No Download | GPTGames',
        'h1': 'All {n} browser games',
        'description': 'Every free browser game on GPTGames, {n} in all, by genre: arcade, puzzle, strategy, '
                       'card, board and word games that run in any browser on desktop or phone, no download or sign-up.',
        'intro': 'Every game on GPTGames, sorted by genre. Each one runs in your browser on a computer or a phone: '
                 'no download, no account, no ads.',
        'other': ('tools', 'all {n} free online tools'),
    },
    'tools': {
        'title': 'Free Online Tools – {n} Browser Tools, No Upload or Sign-up | GPTGames',
        'h1': 'All {n} online tools',
        'description': 'Every free online tool on GPTGames, {n} in all, by kind: converters, generators, calculators, '
                       'image, audio, text and developer tools that work in your browser, mostly without uploading anything.',
        'intro': 'Every tool on GPTGames, sorted by what it does. They run in your browser, and most never send '
                 'your files anywhere.',
        'other': ('games', 'all {n} free browser games'),
    },
}

# Category id -> heading, in the order the sections appear. Anything else lands under "More".
HEADINGS = {
    'games': [('arcade', 'Arcade'), ('puzzle', 'Puzzle'), ('strategy', 'Strategy'), ('board', 'Board games'),
              ('card', 'Card games'), ('word', 'Word games'), ('trivia', 'Trivia and quiz'),
              ('simulation', 'Simulation and sandbox'), ('multiplayer', 'Multiplayer')],
    'tools': [('converter', 'Converters'), ('generator', 'Generators'), ('calculator', 'Calculators'),
              ('image', 'Image tools'), ('audio', 'Audio tools'), ('video', 'Video tools'), ('text', 'Text tools'),
              ('developer', 'Developer tools'), ('educational', 'Learning'), ('utility', 'Utilities')],
}

STYLE = """
:root{color-scheme:light dark;--bg:#faf8f3;--fg:#1d1b17;--mute:#6b665c;--rule:#e3ded2;--link:#1f5fbf}
@media (prefers-color-scheme:dark){:root{--bg:#15161a;--fg:#ecebe6;--mute:#a19d93;--rule:#2c2d33;--link:#8ab4ff}}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--fg);font:16px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif}
main{max-width:1100px;margin:0 auto;padding:32px 20px 64px}
nav.top{display:flex;gap:18px;flex-wrap:wrap;font-size:15px}
a{color:var(--link)}
h1{font-size:clamp(28px,4vw,40px);line-height:1.15;margin:18px 0 8px}
.intro{color:var(--mute);max-width:68ch;margin:0 0 8px}
.toc{display:flex;flex-wrap:wrap;gap:6px 14px;margin:18px 0 8px;padding:0;list-style:none;font-size:15px}
h2{font-size:21px;margin:36px 0 10px;padding-bottom:6px;border-bottom:1px solid var(--rule)}
ul.list{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:12px 28px}
ul.list a{font-weight:600;text-decoration:none}
ul.list a:hover{text-decoration:underline}
ul.list p{margin:2px 0 0;color:var(--mute);font-size:14px}
footer{margin-top:48px;color:var(--mute);font-size:14px}
"""


def first_sentence(text, limit=150):
    text = re.sub(r'\s+', ' ', text or '').strip()
    m = re.match(r'(.+?[.!?])(\s|$)', text)
    s = m.group(1) if m else text
    if len(s) > limit:
        s = s[:limit].rsplit(' ', 1)[0].rstrip(',;:–—-') + '…'
    return s


def plain(title):
    return re.sub(r'\s+', ' ', html.unescape(title or '')).strip()


def build(kind, entries, counts):
    cfg = HUBS[kind]
    n = len(entries)
    esc = html.escape
    groups = defaultdict(list)
    known = {c for c, _ in HEADINGS[kind]}
    for e in entries:
        cat = next((c for c in e.get('categories') or [] if c in known), 'more')
        groups[cat].append(e)
    sections = [(c, h) for c, h in HEADINGS[kind] if groups[c]] + ([('more', 'More')] if groups['more'] else [])

    out = []
    for cat, heading in sections:
        items = sorted(groups[cat], key=lambda e: plain(e['title']).lower())
        lis = '\n'.join(
            f'<li><a href="../{esc(e["url"])}">{esc(plain(e["title"]))}</a><p>{esc(first_sentence(e.get("description")))}</p></li>'
            for e in items)
        out.append(f'<section id="{cat}">\n<h2>{esc(heading)} <small>({len(items)})</small></h2>\n<ul class="list">\n{lis}\n</ul>\n</section>')

    other_kind, other_text = cfg['other']
    url = f'{SITE}{kind}/'
    title = cfg['title'].format(n=n)
    desc = cfg['description'].format(n=n)
    toc = '\n'.join(f'<li><a href="#{c}">{esc(h)}</a></li>' for c, h in sections)
    return f"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<!-- Generated by util/hub_pages.py from data/{kind}.json. Do not edit by hand. -->
<title>{esc(title)}</title>
<meta name="description" content="{esc(desc)}">
<link rel="canonical" href="{url}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="GPTGames">
<meta property="og:title" content="{esc(title)}">
<meta property="og:description" content="{esc(desc)}">
<meta property="og:url" content="{url}">
<meta property="og:image" content="{SITE}img/og-cover.png">
<link rel="icon" type="image/png" sizes="32x32" href="../img/favicon-32x32.png">
<style>{STYLE}</style>
</head>
<body>
<main>
<nav class="top" aria-label="Site"><a href="../">GPTGames home</a><a href="../{other_kind}/">{esc(other_text.format(n=counts[other_kind]))}</a></nav>
<h1>{esc(cfg['h1'].format(n=n))}</h1>
<p class="intro">{esc(cfg['intro'])}</p>
<ul class="toc">
{toc}
</ul>
{chr(10).join(out)}
<footer>GPTGames is an open-source collection of browser games and tools, mostly written by language models. <a href="../">Back to the arcade</a>.</footer>
</main>
</body>
</html>
"""


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--check', action='store_true', help='report stale pages, write nothing')
    args = ap.parse_args()
    data = {k: json.loads((ROOT / 'data' / f'{k}.json').read_text(encoding='utf-8')) for k in HUBS}
    counts = {k: len(v) for k, v in data.items()}
    stale = []
    for kind, entries in data.items():
        path = ROOT / kind / 'index.html'
        page = build(kind, entries, counts)
        old = path.read_text(encoding='utf-8').replace('\r\n', '\n') if path.exists() else ''  # a CRLF checkout is not stale
        if old == page:
            continue
        stale.append(path.relative_to(ROOT).as_posix())
        if not args.check:
            path.write_text(page, encoding='utf-8', newline='\n')
    verb = 'out of date' if args.check else 'written'
    print(f'{verb}: {", ".join(stale)}' if stale else 'hub pages up to date')
    sys.exit(1 if args.check and stale else 0)


if __name__ == '__main__':
    main()
