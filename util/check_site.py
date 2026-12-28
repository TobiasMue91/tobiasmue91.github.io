"""Check that the files which describe the catalogue agree with each other and with the pages.

    python util/check_site.py        # list problems, exit 1 if there are any
    python util/check_site.py --fix  # first add missing og: tags (and set `updated` for those pages), then
                                     # set each sitemap <lastmod> to the entry's `updated` date

Errors: entries without a page, screenshot or description, without a category of data/categories.json, doubled ids, links missing from sitemap.xml or
sidebar.html (or left there after a page went), a <lastmod> that is not the entry's `updated` date, a
canonical or og:url that is not the page's own www address, a missing og: tag, a game without <related-pages>, an og:image that does not exist, stale lists
or counts from util/hub_pages.py, a game in data/home.json that does not exist, one in its showcase that lacks a picture or clip, a script of the site's own that a page loads and that is not there, an `updated` without its time (util/touch.py fills it in from git). Pages in games/ and tools/ that no entry lists are only named,
and so is a category that has grown past 40 entries or shrunk below 6: time to cut the groups anew.
"""
import argparse
import html
import json
import re
import subprocess
import sys
from collections import Counter
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

from touch import stamp

ROOT = Path(__file__).resolve().parent.parent
SITE = 'https://www.gptgames.dev/'
HUBS = {'', 'games/', 'tools/', 'ai-games/', 'daily/', 'offline/'}
FIELDS = ('id', 'title', 'description', 'url', 'screenshot', 'type', 'date', 'updated', 'category', 'tags')
# Pages that also live on a domain of their own and name it in their tags on purpose.
OWN_DOMAIN = {'bloomplan'}
OG = ('og:title', 'og:description', 'og:image', 'og:url')


def read(rel):
    return (ROOT / rel).read_text(encoding='utf-8', errors='replace')


def meta(page, name):
    """The href/content of the first <link>/<meta> tag that names `name`."""
    for tag in re.findall(r'<(?:link|meta)\b[^>]*>', page):
        if re.search(rf'(?:rel|property|name)=["\']?{re.escape(name)}["\'\s>]', tag):
            m = re.search(r'(?:href|content)=(?:"([^"]*)"|\'([^\']*)\'|([^\s>]+))', tag)
            return next((g for g in m.groups() if g is not None), None) if m else None
    return None


def head(page):
    # Only the head: some tools print example tags further down.
    m = re.search(r'</head>|<body', page, re.I)
    return page[:m.start()] if m else page


def fix_og(entries):
    """Give every page the og: tags it lacks, from its own <title>, description and catalogue screenshot."""
    done = []
    for e in entries:
        path = ROOT / e['url']
        page = path.read_bytes().decode('utf-8')
        top = head(page)
        missing = [t for t in OG if not meta(top, t)]
        if not missing:
            continue
        title = re.search(r'<title>([^<]*)', top)
        values = {
            'og:title': html.unescape(title[1]).strip() if title else e['title'],
            'og:description': html.unescape(meta(top, 'description') or e['description']).strip(),
            'og:image': SITE + e['screenshot'],
            'og:url': SITE + e['url'],
        }
        anchor = re.search(r'([ \t]*)<link\b[^>]*rel=["\']?canonical[^>]*>', top)
        if not anchor:
            print(f'{e["id"]}: no canonical to put the og: tags after')
            continue
        newline = '\r\n' if '\r\n' in page else '\n'
        tags = ''.join(f'{newline}{anchor[1]}<meta property="{t}" content="{html.escape(values[t])}">' for t in missing)
        path.write_bytes((page[:anchor.end()] + tags + page[anchor.end():]).encode('utf-8'))
        done.append(e['id'])

    now = stamp()
    for kind in ('games', 'tools') if done else ():
        path = ROOT / 'data' / f'{kind}.json'
        text = path.read_bytes().decode('utf-8')
        for e in entries:
            if e['id'] in done and e['url'].startswith(kind + '/'):
                start = text.index(f'"id": "{e["id"]}"')
                end = text.index('}', start)
                text = text[:start] + re.sub(r'("updated": ")[^"]*', rf'\g<1>{now}', text[start:end]) + text[end:]
                e['updated'] = now
        path.write_bytes(text.encode('utf-8'))
    print(f'og: tags added to {len(done)} pages')


def fix_sitemap(entries):
    text = read('sitemap.xml')
    changed = 0
    for e in entries:
        pattern = rf'(<loc>{re.escape(SITE + e["url"])}</loc>\s*<lastmod>)([^<]*)'
        m = re.search(pattern, text)
        if m and m[2] != e['updated']:
            text = text[:m.start(2)] + e['updated'] + text[m.end(2):]
            changed += 1
    if changed:
        (ROOT / 'sitemap.xml').write_text(text, encoding='utf-8', newline='\n')
    print(f'sitemap.xml: {changed} <lastmod> dates set')


def check(entries):
    errors = []
    for field in ('id', 'url', 'screenshot'):
        errors += [f'{field} used twice: {v}' for v, n in Counter(e.get(field) for e in entries).items() if n > 1]

    sitemap = dict(re.findall(rf'<loc>{re.escape(SITE)}([^<]*)</loc>\s*<lastmod>([^<]*)', read('sitemap.xml')))
    sidebar = {re.sub(rf'^({re.escape(SITE)}|/)', '', h) for h in re.findall(r'<li><a href="([^"]+)"', read('sidebar.html'))}
    urls = {e['url'] for e in entries}
    errors += [f'sitemap.xml lists a page that is not in the catalogue: {u}' for u in sorted(set(sitemap) - urls - HUBS)]
    errors += [f'sidebar.html links a page that is not in the catalogue: {u}' for u in sorted(sidebar - urls)]

    for e in entries:
        where, url = e['id'], e['url']
        errors += [f'{where}: no {f}' for f in FIELDS if not e.get(f)]
        if not re.fullmatch(r'\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ', e.get('updated', '')):
            errors.append(f'{where}: updated {e.get("updated")} is not a moment like 2026-12-22T01:15:44Z (run util/touch.py)')
        else:
            when = datetime.fromisoformat(e['updated'].replace('Z', '+00:00'))
            # `date` is a day on somebody's calendar, so its first hours can still be the day before in UTC
            if when > datetime.now(timezone.utc) + timedelta(minutes=10) or when.date() < date.fromisoformat(e['date']) - timedelta(days=1):
                errors.append(f'{where}: updated {e["updated"]} is in the future or before the release')
        if url not in sitemap:
            errors.append(f'{where}: not in sitemap.xml')
        elif sitemap[url] != e['updated']:
            errors.append(f'{where}: sitemap.xml says {sitemap[url]}, updated says {e["updated"]}')
        if url not in sidebar:
            errors.append(f'{where}: not in sidebar.html')
        if not (ROOT / e['screenshot']).exists():
            errors.append(f'{where}: {e["screenshot"]} does not exist')
        if not (ROOT / url).exists():
            errors.append(f'{where}: {url} does not exist')
            continue
        for src in re.findall(r'<script\b[^>]*?\ssrc=["\']?([^"\'\s>?#]+)', read(url)):
            if not re.match(r'[a-z]+:|//', src) and not re.search(r'[${}<\\]', src):
                file = ROOT / src.lstrip('/') if src.startswith('/') else (ROOT / url).parent / src
                if not file.exists():
                    errors.append(f'{where}: loads {src}, which does not exist')
        if url.startswith('games/') and 'related-pages' not in read(url):
            errors.append(f'{where}: no <related-pages> for the end of a round (see CLAUDE.md, adding a game)')
        page = head(read(url))
        errors += [f'{where}: no {t}' for t in OG if not meta(page, t)]
        for name in ('canonical', 'og:url'):
            found = meta(page, name)
            if found and found != SITE + url and where not in OWN_DOMAIN:
                errors.append(f'{where}: {name} is {found}')
        image = meta(page, 'og:image')
        local = re.match(r'https://(?:www\.)?gptgames\.dev/([^?#]+)', image or '')
        if local and not (ROOT / local[1]).exists():
            errors.append(f'{where}: og:image {local[1]} does not exist')

    for e in entries:
        lacking = [f'apps/{e["url"][:-5]}{end}' for end in ('.png', '.webmanifest') if not (ROOT / f'apps/{e["url"][:-5]}{end}').exists()]
        if lacking:
            errors.append(f'{e["id"]}: no {", ".join(lacking)} for the home screen (a line in util/app_icons/icons.txt, then node util/app_icons/build.mjs)')

    saves, nothing = json.loads(read('data/saves.json')), re.search(r'NOTHING = \[(.*?)\]', read('util/saves.mjs'))[1]
    for e in entries:
        page = e['url'][:-5]
        if page.startswith('games/') and page not in saves and f"'{page}'" not in nothing:
            errors.append(f'{e["id"]}: data/saves.json does not say where its scores are kept (node util/saves.mjs {e["id"]})')

    categories = json.loads(read('data/categories.json'))
    for e in entries:
        if e.get('category') not in {c['id'] for c in categories[e['url'].split('/')[0]]}:
            errors.append(f'{e["id"]}: category {e.get("category")} is not one of those in data/categories.json')

    games = {e['id'] for e in entries if e['url'].startswith('games/')}
    places = [[g['id'] for g in p['games']] for p in json.loads(read('data/home.json'))['showcase']]
    if len(places) != 6 or not all(places):
        errors.append('data/home.json: the showcase needs six places with at least one game each')
    shown = [gid for p in places for gid in p]
    for i, gid in [(i, gid) for i, p in enumerate(places) for gid in p]:
        where = f'data/home.json: {gid}'
        if gid not in games:
            errors.append(f'{where} is no game')
            continue
        if shown.count(gid) > 1:
            errors.append(f'{where} is in the showcase twice and could stand there twice on one day')
        # the first place is the big one, see util/showcase.mjs
        needs = [gid + f for f in (('_s.webm', '_s.mp4') if i else ('.webp', '.webm', '.mp4')) + ('_s.webp',)]
        lacking = [f for f in needs if not (ROOT / 'img' / 'showcase' / f).exists()]
        if lacking:
            errors.append(f'{where} has no {", ".join(lacking)} in img/showcase/ (run node util/showcase.mjs)')

    errors += [f'data/home.json: {gid} in five_minutes is no game' for gid in json.loads(read('data/home.json'))['five_minutes'] if gid not in games]

    hubs = subprocess.run([sys.executable, str(ROOT / 'util' / 'hub_pages.py'), '--check'], capture_output=True, text=True)
    if hubs.returncode:
        errors.append(f'{(hubs.stdout or hubs.stderr).strip()} (run util/hub_pages.py)')
    return errors


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--fix', action='store_true', help='first add missing og: tags and bring the <lastmod> dates in sitemap.xml up to date')
    args = ap.parse_args()
    entries = [e for kind in ('games', 'tools') for e in json.loads(read(f'data/{kind}.json'))]
    if args.fix:
        fix_og(entries)
        fix_sitemap(entries)
    errors = check(entries)
    listed = {e['url'] for e in entries}
    loose = [p.relative_to(ROOT).as_posix() for d in ('games', 'tools') for p in sorted((ROOT / d).glob('*.html'))
             if p.name != 'index.html' and p.relative_to(ROOT).as_posix() not in listed
             and 'http-equiv="refresh"' not in p.read_text(encoding='utf-8', errors='replace')]
    if loose:
        print(f'not in the catalogue ({len(loose)}): {", ".join(loose)}')
    for kind, groups in json.loads(read('data/categories.json')).items():
        for c in groups:
            n = sum(e.get('category') == c['id'] and e['url'].startswith(kind + '/') for e in entries)
            if not 6 <= n <= 40:
                print(f'category {c["id"]} has {n} entries; a group of 6 to 40 is easy to look through')
    print('\n'.join(errors) if errors else f'{len(entries)} entries, no problems')
    sys.exit(1 if errors else 0)


if __name__ == '__main__':
    main()
