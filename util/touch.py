"""Set when a page last changed: `updated` in the catalogue and <lastmod> in sitemap.xml, which always agree.

    python util/touch.py snake qr_generator  # these pages change now; run it just before the commit
    python util/touch.py                     # give entries that carry only a day the time of their commit, from git

`updated` is a moment in UTC, 2026-12-22T01:15:44Z. Only that one field is edited, the rest of the file stays as it is.
An entry that names a day gets the last commit that touched its page on that day (a sweep over every page may have come
later, and the day was set with care), or the page's last commit at all if there was none.
"""
import json
import re
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SITE = 'https://www.gptgames.dev/'


def stamp(moment=None):
    """A moment (now, if none is given) the way the catalogue writes it."""
    return (moment or datetime.now(timezone.utc)).astimezone(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')


def commits(url):
    """When the page at `url` was committed, newest first, merges left out."""
    out = subprocess.run(['git', 'log', '--no-merges', '--format=%aI', '--', url], cwd=ROOT, capture_output=True, text=True, check=True)
    return [datetime.fromisoformat(t) for t in out.stdout.split()]


def moment_of(entry):
    """The commit behind an `updated` that is only a day, as a stamp; None if git does not know the page."""
    times = commits(entry['url'])
    that_day = [t for t in times if t.date().isoformat() == entry['updated']]
    return stamp((that_day or times)[0]) if times else None


def write(stamps):
    """Put {id: stamp} into data/*.json and sitemap.xml."""
    sitemap = (ROOT / 'sitemap.xml').read_bytes().decode('utf-8')
    for kind in ('games', 'tools'):
        path = ROOT / 'data' / f'{kind}.json'
        text = path.read_bytes().decode('utf-8')
        for entry in json.loads(text):
            when = stamps.get(entry['id'])
            if not when:
                continue
            start = re.search(rf'"id":\s*"{re.escape(entry["id"])}"', text).start()
            end = text.index('}', start)
            text = text[:start] + re.sub(r'("updated":\s*")[^"]*', rf'\g<1>{when}', text[start:end]) + text[end:]
            sitemap = re.sub(rf'(<loc>{re.escape(SITE + entry["url"])}</loc>\s*<lastmod>)[^<]*', rf'\g<1>{when}', sitemap)
        path.write_bytes(text.encode('utf-8'))
    (ROOT / 'sitemap.xml').write_bytes(sitemap.encode('utf-8'))


def main():
    if any(a in ('-h', '--help') for a in sys.argv[1:]):
        sys.exit(__doc__)
    entries = {e['id']: e for kind in ('games', 'tools') for e in json.loads((ROOT / 'data' / f'{kind}.json').read_text(encoding='utf-8'))}
    ids = sys.argv[1:]
    unknown = [i for i in ids if i not in entries]
    if unknown:
        sys.exit(f'not in the catalogue: {", ".join(unknown)}')
    if ids:
        stamps = dict.fromkeys(ids, stamp())
    else:
        stamps = {i: moment_of(e) for i, e in entries.items() if len(e.get('updated', '')) == 10}
    write(stamps)
    for i, when in stamps.items():
        print(f'{when or "no commit found    "}  {i}')


if __name__ == '__main__':
    main()
