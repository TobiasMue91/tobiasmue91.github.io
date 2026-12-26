"""Web fonts without the wait: writes Google's @font-face rules into the pages that ask for them.

A stylesheet link to fonts.googleapis.com in the head keeps the whole page blank until that host has answered: on a phone
0.7 s more than the page itself needs, and for ever where it does not answer. The rules it sends are short and the font
files they name keep their address (ones from 2015 still answer), so the page carries the rules itself and is there at once.

Write the link as Google gives it, then run this. It turns
    <link href="https://fonts.googleapis.com/css2?family=Caveat:wght@700&display=swap" rel="stylesheet">
into
    <style data-fonts="https://fonts.googleapis.com/css2?family=Caveat:wght@700&amp;display=swap">@font-face{...}</style>
takes out the preconnect to googleapis.com nobody needs any more and sees to the one to gstatic.com. To change a page's fonts,
change the address in data-fonts and run it with --renew.

  python util/fonts.py                    every page of the site
  python util/fonts.py games/snake.html   these pages
  python util/fonts.py --renew [pages]    ask Google again for what is written in already
  python util/fonts.py --check            exit 1 if a page still waits (test/first_paint.mjs asks the same and more)

Large Japanese, Chinese and Korean fonts come in some 120 parts: a page keeps those it has characters for in its source. A page whose
visitors type such a language loads the font from its script instead (tools/text_to_handwriting.html).
"""
import glob
import html
import re
import subprocess
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
# Google answers each browser a little differently. Firefox on Windows gets the plain files, with the hints for small
# sizes that Windows uses and every other system ignores.
AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0'
LINK = re.compile(r'<link\b(?![^>]*\bmedia="print")[^>]*\bhref="(https://fonts\.googleapis\.com/css2?\?[^"]+)"[^>]*>')
DONE = re.compile(r'<style data-fonts="([^"]+)">[^<]*</style>')
PRECONNECT = re.compile(r'[ \t]*<link\b(?=[^>]*rel="(?:preconnect|dns-prefetch)")(?=[^>]*href="https://fonts\.googleapis\.com/?")[^>]*>[ \t]*\n?')
GSTATIC = re.compile(r'<link\b(?=[^>]*rel="preconnect")(?=[^>]*href="https://fonts\.gstatic\.com/?")[^>]*>')


def pages():
    found = [p for kind in ('*.html', 'games/*.html', 'tools/*.html', 'tools/*/*.html', '*/index.html') for p in glob.glob(kind, root_dir=ROOT)]
    return sorted({p for p in found if not p.startswith(('node_modules', 'util', 'test'))})


def fetch(url):
    # Now and then the answer names the files by a key (/l/font?kit=...) instead of their lasting address: then ask again.
    # (&text=, for a few characters only, always gets such a key: main() drops it, the latin part does as well.)
    for _ in range(25):
        out = subprocess.run(['curl', '-sSf', '-m', '30', '--retry', '3', '-A', AGENT, url], capture_output=True, text=True)
        if out.returncode or '@font-face' not in out.stdout:
            raise SystemExit(f'{url}\n  no answer: {out.stderr.strip() or out.stdout[:200]}')
        if '/l/font' not in out.stdout:
            return out.stdout
        time.sleep(.3)
    raise SystemExit(f'{url}\n  only addresses with a key in 25 answers, try again later')


def characters(source):
    text = html.unescape(source)
    return {ord(c) for c in text} | {int(h, 16) for h in re.findall(r'\\u\{?([0-9a-fA-F]{4,6})', text)}


def rules(css, chars):
    """The @font-face rules, without spaces; of a font cut into numbered parts only the parts this page has characters for."""
    out = []
    for name, face in re.findall(r'(?:/\*\s*(.*?)\s*\*/\s*)?(@font-face\s*{[^}]*})', css):
        spans = re.findall(r'U\+([0-9a-f]+)(?:-([0-9a-f]+))?', face.partition('unicode-range:')[2], re.I)
        part = spans and re.fullmatch(r'|\[\d+\]', name)   # Google names the alphabets (latin, greek); the numbered parts have a number or nothing
        if part and not any(int(a, 16) <= c <= int(b or a, 16) for a, b in spans for c in chars if c > 126):
            continue
        out.append(re.sub(r'\s*([{}:;,])\s*', r'\1', re.sub(r'\s+', ' ', face)).replace(';}', '}').replace(') format', ')format'))
    return ''.join(out)


def head_of(text):
    """The part before </head> with its scripts blanked, so that a link written by a script or only meant without one is not taken for the page's own."""
    end = text.find('</head>')
    head = text[:end if end > 0 else len(text)]
    return re.sub(r'<script\b.*?</script>|<noscript>.*?</noscript>|<!--.*?-->', lambda m: ' ' * len(m.group()), head, flags=re.S)


def main():
    flags, names = [a for a in sys.argv[1:] if a.startswith('--')], [a for a in sys.argv[1:] if not a.startswith('--')]
    texts = {p: open(ROOT / p, encoding='utf-8', newline='').read()
             for p in (names or pages())}
    work = {p: [(m.span(), re.sub(r'&text=[^&]*', '', html.unescape(m[1]))) for pattern in ([LINK, DONE] if '--renew' in flags else [LINK]) for m in pattern.finditer(head_of(t))]
            for p, t in texts.items()}
    work = {p: sorted(w) for p, w in work.items() if w}
    if '--check' in flags:
        print('\n'.join(f'{p} waits for fonts.googleapis.com' for p in work) or 'no page waits for its fonts')
        sys.exit(bool(work))
    urls = sorted({u for w in work.values() for _, u in w})
    with ThreadPoolExecutor(8) as pool:
        css = dict(zip(urls, pool.map(fetch, urls)))
    for p, w in work.items():
        text, chars = texts[p], characters(texts[p])
        for (a, b), url in reversed(w):
            text = text[:a] + f'<style data-fonts="{html.escape(url)}">{rules(css[url], chars)}</style>' + text[b:]
        if len(re.findall(r'fonts\.googleapis\.com', DONE.sub('', PRECONNECT.sub('', text)))) == 0:
            text = PRECONNECT.sub('', text)
        if not GSTATIC.search(text):
            text = text.replace('<style data-fonts=', '<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>\n<style data-fonts=', 1)
        with open(ROOT / p, 'w', encoding='utf-8', newline='') as f:
            f.write(text)
        print(f'{p}: {len(text.encode()) - len(texts[p].encode()):+,} bytes')
    if not work:
        print('nothing to do')


if __name__ == '__main__':
    main()
