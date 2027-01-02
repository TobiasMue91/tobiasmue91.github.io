"""Write games/index.html and tools/index.html: plain-HTML lists of every catalogue entry.

The homepage builds its cards with JavaScript, and most pages link to no other page, so a crawler that
does not run the catalogue's script finds the games and tools only through sitemap.xml. These two pages
are the static path to every entry: the homepage footer links to them, they are in the sitemap, and each
lists its entries by category with a real <a href>. The categories, their names and their order are in
data/categories.json; every entry has exactly one (`category`).

A third page, ai-games/index.html, answers the searches for "gpt game(s)" / "ai html games": it lists the
games marked aiPowered in data/games.json (split into those that play with a language model and those that
use other machine learning, see AI_ROLE) and the playful AI tools named in AI_TOOLS.

It also stamps the entry counts into the homepage (between <!--n:games--> and <!--/n--> in index.html), so a
visitor and a crawler see true numbers before the script has run, and writes the showcase at the top of the homepage
(between <!--showcase--> and <!--/showcase-->) from data/home.json: six places, the first is the big one, each with a list of
games that take turns by the day. The page gets all of them as data, and the script below that block builds the six of the day;
without a script the first of every list stands there. `line` stands under a game's name, `short` takes its place on a phone,
`name` replaces a name too long for a tile. Pictures and clips are made by util/showcase.mjs.

And it writes the list of offline/index.html (between <!--offline-games--> and <!--/offline-games-->): every game that needs
nobody but the visitor's own device, which is all but the aiPowered ones and those whose page names Firebase or the AI proxy.
The rest of that page is written by hand.

The three lists are generated, never edited by hand. Run after adding, renaming or removing an entry:

    python util/hub_pages.py          # rewrite all three pages from data/games.json and data/tools.json
    python util/hub_pages.py --check  # exit 1 if any page is out of date (nothing written)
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

# The AI games page. Every aiPowered game is listed; AI_ROLE says in one line what the model does in it
# (a game missing here still appears, with its own description). Games in NO_LLM use machine learning but no
# language model and get their own section, so the intro's promise holds.
AI_ROLE = {
    'death_by_ai': 'You write your way out of a deadly predicament in free text; a language model judges whether you survive.',
    'mystery_ai': 'Four suspects are voiced by a language model you can ask anything; the case itself is seeded and fair.',
    'two_truths_one_lie': 'A language model writes three statements about any topic, one of them a lie, for you to catch.',
    'family_feud': 'A language model writes fresh survey questions and a hundred plausible answers for every board.',
    'who_wants_to_be_a_millionaire': 'A language model writes fresh questions on the topic you pick; a built-in bank fills in when it is offline.',
    'push_mine': 'A pose-detection model watches your camera and counts every push-up; no language model involved.',
}
NO_LLM = {'push_mine'}
# aiPowered tools that are toys rather than utilities: things a visitor looking for "AI games" plays with.
AI_TOOLS = ['app_creator', 'ai_game_challenge_generator', 'verbose_o_matic', 'quotosaurus', 'movie_script_generator',
            'argumentator']
AI_PAGE = {
    'path': 'ai-games',
    'title': 'GPT Games – {n} Free AI Games to Play Online with a Language Model | GPTGames',
    'h1': 'GPT games: {n} games you play with an AI',
    'description': 'Free GPT games in your browser: {n} AI games where a language model writes the questions, '
                   'voices the suspects or judges your answer, plus AI toys that build HTML games. No sign-up.',
    'intro': [
        'GPTGames is a collection of HTML games almost all written by language models. The games on this page go one '
        'step further: a language model also takes part while you play.',
        'Playing with a language model here means the model is a player or the game master, not a chat window. It '
        'writes a fresh quiz board, answers your questions in character, or reads the escape plan you typed and decides '
        'whether it works. The rules, the score and the board stay in ordinary code, so a round is fair and repeatable; '
        'the model supplies what code cannot: open-ended text in, judged text out.',
        'The requests go through a small proxy that holds the key, so you need no account and no API key of your own. '
        'If the model is slow or unreachable, most of these games fall back to a built-in set and keep working.',
    ],
}

# The sections these pages had until December 2026. Links to games/#puzzle still land where most of its entries went.
OLD_ANCHORS = {
    'games': {'arcade': 'quick-arcade', 'puzzle': 'puzzle-logic', 'strategy': 'cards-board-dice', 'board': 'cards-board-dice',
              'card': 'cards-board-dice', 'word': 'words-quiz', 'trivia': 'words-quiz', 'simulation': 'build-grow-idle',
              'multiplayer': 'cards-board-dice', 'more': 'explore-experiment'},
    'tools': {'converter': 'files-units', 'generator': 'css-colors-fonts', 'calculator': 'calculators-money',
              'image': 'photos-images', 'audio': 'video-audio', 'video': 'video-audio', 'text': 'text-writing',
              'developer': 'developer-security', 'educational': 'tests-curiosities', 'utility': 'time-planning',
              'more': 'tests-curiosities'},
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


def build(kind, entries, counts, categories):
    cfg = HUBS[kind]
    n = len(entries)
    esc = html.escape
    groups = defaultdict(list)
    for e in entries:
        groups[e.get('category')].append(e)
    sections = [(c['id'], c['name']) for c in categories]
    lost = [e['id'] for cat, group in groups.items() if cat not in dict(sections) for e in group]
    if lost:
        sys.exit(f'data/{kind}.json: no category from data/categories.json for {", ".join(lost)}')

    out = []
    for cat, heading in sections:
        items = sorted(groups[cat], key=lambda e: plain(e['title']).lower())
        lis = '\n'.join(
            f'<li><a href="../{esc(e["url"])}">{esc(plain(e["title"]))}</a><p>{esc(first_sentence(e.get("description")))}</p></li>'
            for e in items)
        old = ''.join(f'<span id="{a}"></span>' for a, c in OLD_ANCHORS[kind].items() if c == cat)
        out.append(f'<section id="{cat}">{old}\n<h2>{esc(heading)} <small>({len(items)})</small></h2>\n<ul class="list">\n{lis}\n</ul>\n</section>')

    other_kind, other_text = cfg['other']
    url = f'{SITE}{kind}/'
    title = cfg['title'].format(n=n)
    desc = cfg['description'].format(n=n)
    ai_link = f'<a href="../{AI_PAGE["path"]}/">GPT games: play with an AI</a>' if kind == 'games' else ''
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
<script src="../offline.js" defer></script>
</head>
<body>
<main>
<nav class="top" aria-label="Site"><a href="../">GPTGames home</a><a href="../daily/">Daily games</a><a href="../offline/">Play offline</a><a href="../{other_kind}/">{esc(other_text.format(n=counts[other_kind]))}</a>{ai_link}</nav>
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


def head(title, desc, url, note):
    esc = html.escape
    return f"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<!-- Generated by util/hub_pages.py from {note}. Do not edit by hand. -->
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
<script src="../offline.js" defer></script>
</head>
"""


def build_ai(data, counts):
    esc = html.escape
    games = [e for e in data['games'] if e.get('aiPowered')]
    llm = sorted((e for e in games if e['id'] not in NO_LLM), key=lambda e: plain(e['title']).lower())
    other = sorted((e for e in games if e['id'] in NO_LLM), key=lambda e: plain(e['title']).lower())
    tools_by_id = {e['id']: e for e in data['tools'] if e.get('aiPowered')}
    toys = [tools_by_id[i] for i in AI_TOOLS if i in tools_by_id]

    def li(e, role=None):
        text = role or first_sentence(e.get('description'))
        return f'<li><a href="../{esc(e["url"])}">{esc(plain(e["title"]))}</a><p>{esc(text)}</p></li>'

    sections = [('llm', 'Games played with a language model', llm, True),
                ('toys', 'AI toys: make games, challenges and nonsense', toys, False),
                ('ml', 'AI games without a language model', other, True)]
    out, toc = [], []
    for sid, heading, items, use_role in sections:
        if not items:
            continue
        lis = '\n'.join(li(e, AI_ROLE.get(e['id']) if use_role else None) for e in items)
        out.append(f'<section id="{sid}">\n<h2>{esc(heading)} <small>({len(items)})</small></h2>\n<ul class="list">\n{lis}\n</ul>\n</section>')
        toc.append(f'<li><a href="#{sid}">{esc(heading)}</a></li>')
    n = len(llm)
    cfg = AI_PAGE
    url = f'{SITE}{cfg["path"]}/'
    intro = '\n'.join(f'<p class="intro">{esc(p)}</p>' for p in cfg['intro'])
    return head(cfg['title'].format(n=n), cfg['description'].format(n=n), url, 'data/games.json and data/tools.json') + f"""<body>
<main>
<nav class="top" aria-label="Site"><a href="../">GPTGames home</a><a href="../daily/">Daily games</a><a href="../offline/">Play offline</a><a href="../games/">{esc(f'all {counts["games"]} free browser games')}</a><a href="../tools/">{esc(f'all {counts["tools"]} free online tools')}</a></nav>
<h1>{esc(cfg['h1'].format(n=n))}</h1>
{intro}
<ul class="toc">
{chr(10).join(toc)}
</ul>
{chr(10).join(out)}
<footer>GPTGames is an open-source collection of browser games and tools, mostly written by language models. <a href="../">Back to the arcade</a>.</footer>
</main>
</body>
</html>
"""


def stamp_counts(page, data):
    entries = [e for v in data.values() for e in v]
    n = {'games': len(data['games']), 'tools': len(data['tools']), 'all': len(entries),
         'ai': sum(bool(e.get('aiPowered')) for e in entries)}
    return re.sub(r'<!--n:(\w+)-->.*?<!--/n-->', lambda m: f'<!--n:{m[1]}-->{n[m[1]]}<!--/n-->', page)


def stamp_showcase(page, games, home, names):
    esc = html.escape
    by_id = {e['id']: e for e in games}
    places = []
    for place in home['showcase']:
        places.append([])
        for shown in place['games']:
            gid = shown['id']
            if gid not in by_id:
                sys.exit(f'data/home.json: the showcase names {gid}, which is no game in data/games.json')
            name = shown.get('name') or (names.get(f'games/{gid}') or [plain(by_id[gid]['title'])])[0]
            places[-1].append([gid, name, shown['line'], shown['short']])
    rows = ',\n'.join('            [' + ',\n             '.join(json.dumps(g, ensure_ascii=False) for g in p) + ']' for p in places)
    data = f'[\n{rows}\n        ]'.replace('<', '\\u003c')
    # the same tiles as the script in index.html makes, for whoever runs none
    tiles = []
    for i, (gid, name, line, short) in enumerate(p[0] for p in places):
        pic = f'img/showcase/{gid}{"_s" if i else ""}.webp'
        tiles.append(f'            <li{"" if i else " class=\"big\""}><a href="games/{gid}.html"><img src="{pic}" width="640" height="360" alt="">'
                     f'<span class="show-text"><b>{esc(name)}</b><span>{esc(line)}</span><small>{esc(short)}</small></span></a></li>')
    tiles.append(f'            <li class="all"><a href="games/"><b>All {len(games)}</b><span>games<span class="on-phone"> play on a phone</span></span></a></li>')
    block = (f'<script type="application/json" id="places">{data}</script>\n'
             '        <noscript><ul class="show" aria-label="Six games to start with">\n' + '\n'.join(tiles) + '\n        </ul></noscript>')
    return re.sub(r'<!--showcase-->.*?<!--/showcase-->', lambda m: f'<!--showcase-->{block}<!--/showcase-->', page, flags=re.S)


# The relay only helps devices to find each other; such a game still has what it offers on one device.
ONLINE = re.compile(r'firebase\.js|firebasejs|(?<!/relay\.tobiasmue91\.)workers\.dev')


def stamp_offline(page, games, categories, names):
    esc = html.escape
    alone = [e for e in games if not e.get('aiPowered') and not ONLINE.search((ROOT / e['url']).read_text(encoding='utf-8', errors='replace'))]
    out = []
    for c in categories:
        lis = []
        for e in alone:
            if e.get('category') != c['id']:
                continue
            key = e['url'].removesuffix('.html')
            name, blurb = (names.get(key) or [plain(e['title']), first_sentence(e.get('description'), 90)])[:2]
            lis.append((name.lower(), f'<li data-k="{esc(key)}"><a href="../{esc(e["url"])}"><img src="../{esc(e["screenshot"])}" alt="" width="260" height="260" loading="lazy">'
                                      f'<span><b>{esc(name)}</b><span>{esc(blurb)}</span></span></a><button class="tick" type="button" role="checkbox" aria-checked="false" '
                                      f'aria-label="Keep {esc(name)} on this device"></button></li>'))
        if lis:
            out.append(f'<section>\n<h2>{esc(c["name"])}</h2>\n<ul class="games">\n' + '\n'.join(li for _, li in sorted(lis)) + '\n</ul>\n</section>')
    page = re.sub(r'<!--offline-games-->.*?<!--/offline-games-->', lambda m: '<!--offline-games-->' + '\n'.join(out) + '<!--/offline-games-->', page, flags=re.S)
    return re.sub(r'<!--offline-n-->.*?<!--/offline-n-->', f'<!--offline-n-->{len(alone)}<!--/offline-n-->', page)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--check', action='store_true', help='report stale pages, write nothing')
    args = ap.parse_args()
    data = {k: json.loads((ROOT / 'data' / f'{k}.json').read_text(encoding='utf-8')) for k in HUBS}
    counts = {k: len(v) for k, v in data.items()}
    categories = json.loads((ROOT / 'data' / 'categories.json').read_text(encoding='utf-8'))
    pages = {f'{k}/index.html': build(k, v, counts, categories[k]) for k, v in data.items()}
    pages[f'{AI_PAGE["path"]}/index.html'] = build_ai(data, counts)
    home = (ROOT / 'index.html').read_text(encoding='utf-8').replace('\r\n', '\n')
    shown, names = (json.loads((ROOT / 'data' / f).read_text(encoding='utf-8')) for f in ('home.json', 'related.json'))
    pages['index.html'] = stamp_showcase(stamp_counts(home, data), data['games'], shown, names)
    offline = (ROOT / 'offline' / 'index.html').read_text(encoding='utf-8').replace('\r\n', '\n')
    pages['offline/index.html'] = stamp_offline(offline, data['games'], categories['games'], names)
    stale = []
    for rel, page in pages.items():
        path = ROOT / rel
        old = path.read_text(encoding='utf-8').replace('\r\n', '\n') if path.exists() else ''  # a CRLF checkout is not stale
        if old == page:
            continue
        stale.append(path.relative_to(ROOT).as_posix())
        if not args.check:
            path.parent.mkdir(exist_ok=True)
            path.write_text(page, encoding='utf-8', newline='\n')
    verb = 'out of date' if args.check else 'written'
    print(f'{verb}: {", ".join(stale)}' if stale else 'hub pages up to date')
    sys.exit(1 if args.check and stale else 0)


if __name__ == '__main__':
    main()
