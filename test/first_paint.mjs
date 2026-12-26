// A page shows itself without waiting for any other host.
//   node test/first_paint.mjs            # every page, about a minute
//   node test/first_paint.mjs snake      # named pages only
//
// A stylesheet or a plain script of another host in the head keeps the page blank until that host has answered. The link to Google
// Fonts did it on 150 pages: 1.2 s instead of 0.5 s to the first picture at a round trip of 120 ms, and nothing at all behind a
// firewall that swallows the request.
// Promises: (1) with every other host silent (asked, never answering) each page paints something within PATIENCE; (2) its head names no
// foreign stylesheet or script the browser has to wait for; (3) fonts written in by util/fonts.py (<style data-fonts>) name the font files
// by their lasting address (/s/...), hold the Latin letters of each family asked for, and have the preconnect that makes them quick.
// (4) with every other host refusing, no page trips over a font it did not get.
// Not checked: that the fonts look right (they were compared by hand, see the pull request), what a page does without its libraries,
// how long a page's own script takes (test/opening.mjs). Needs Playwright's Chromium, no server and no network.
import {createServer} from 'node:http';
import {readFileSync, existsSync, statSync} from 'node:fs';
import {join, extname, sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';

const {chromium} = createRequire(import.meta.url)('playwright');
const ROOT = fileURLToPath(new URL('..', import.meta.url)), PATIENCE = 8000;
// Pages whose whole look is made by a library of another host: painted before it, they would be a heap of bare text. Take one out with its next remake.
const LATER = {
    argumentator: 'Vue writes the page', html_table_generator: 'Tailwind from a CDN', php_code_minifier: 'Tailwind from a CDN',
    image_noise_reducer: 'Bootstrap from a CDN',
};

const names = process.argv.slice(2);
const pages = ['games', 'tools'].flatMap(k => JSON.parse(readFileSync(join(ROOT, `data/${k}.json`), 'utf8')).map(e => ({id: e.id, path: (e.url || `${k}/${e.id}.html`).split('?')[0]})))
    .concat(['index', 'daily/index', 'games/index', 'tools/index', 'ai-games/index', 'offline/index', 'feedback/index', '404'].map(p => ({id: p, path: p + '.html'})))
    .filter(e => names.length ? names.includes(e.id) : true);
for (const n of names) if (!pages.some(e => e.id === n)) throw new Error('not in the catalogue: ' + n);
let failed = 0;
const fail = m => { failed++; console.log('FAIL ' + m); };

const TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.svg': 'image/svg+xml', '.wasm': 'application/wasm'};
const server = createServer((q, r) => {
    const f = join(ROOT, decodeURIComponent(new URL(q.url, 'http://x').pathname));
    if (!f.startsWith(ROOT.endsWith(sep) ? ROOT : ROOT + sep) || !existsSync(f) || !statSync(f).isFile()) return r.writeHead(404).end();
    r.writeHead(200, {'content-type': TYPES[extname(f)] || 'application/octet-stream'}).end(readFileSync(f));
});
await new Promise(ok => server.listen(0, '127.0.0.1', ok));
const base = `http://127.0.0.1:${server.address().port}/`;

const browser = await chromium.launch();
const parser = await browser.newPage();   // reads a page's source without running it
async function look({id, path}) {
    const source = readFileSync(join(ROOT, path), 'utf8');
    const head = await parser.evaluate(html => {
        const d = new DOMParser().parseFromString(html, 'text/html'), far = u => /^(https?:)?\/\//.test(u || '');
        return {
            waits: [
                ...[...d.head.querySelectorAll('link[rel~=stylesheet]')].filter(l => far(l.getAttribute('href')) && !l.closest('noscript') && (l.media || 'all') !== 'print' && !l.hasAttribute('disabled')).map(l => l.getAttribute('href')),
                ...[...d.head.querySelectorAll('script[src]')].filter(s => far(s.getAttribute('src')) && !s.defer && !s.async && s.type !== 'module').map(s => s.getAttribute('src')),
                ...[...d.head.querySelectorAll('style')].flatMap(s => s.textContent.match(/@import[^;]*\/\/[^;]*/g) || []),
            ],
            fonts: [...d.querySelectorAll('style[data-fonts]')].map(s => ({asked: s.dataset.fonts, rules: s.textContent})),
            preconnect: !!d.querySelector('link[rel=preconnect][href^="https://fonts.gstatic.com"][crossorigin]'),
        };
    }, source);
    if (!LATER[id]) for (const u of head.waits) fail(`${id}: the head waits for ${u.slice(0, 110)}${/fonts\.googleapis/.test(u) ? ' (run python util/fonts.py ' + path + ')' : ''}`);
    for (const {asked, rules} of head.fonts) {
        const faces = rules.match(/@font-face{[^}]*}/g) || [], odd = faces.filter(f => !/url\(https:\/\/fonts\.gstatic\.com\/s\/[^)]+\.woff2\)/.test(f));
        if (odd.length) fail(`${id}: a font without a lasting address: ${odd[0].slice(0, 200)}`);
        for (const [, name] of asked.matchAll(/family=([^:&]+)/g)) {
            const family = decodeURIComponent(name.replaceAll('+', ' '));
            // a face holds "A" when its range covers U+41, or when it names no range at all
            const latin = faces.some(f => f.includes(`font-family:'${family}'`) && (!f.includes('unicode-range') || [...f.matchAll(/U\+([0-9a-f]+)-([0-9a-f]+)/gi)].some(([, a, z]) => parseInt(a, 16) <= 65 && parseInt(z, 16) >= 65)));
            if (!latin) fail(`${id}: asks for ${family}, but holds no rule with its letters`);
        }
        if (!head.preconnect) fail(`${id}: no preconnect to fonts.gstatic.com`);
    }
    if (LATER[id]) return;
    const context = await browser.newContext({viewport: {width: 390, height: 664}, serviceWorkers: 'block'}), page = await context.newPage();
    try {
        await context.route(u => /^https?:$/.test(u.protocol) && u.hostname !== '127.0.0.1', () => {});   // asked, and never answered
        await page.goto(base + path, {waitUntil: 'commit'});
        const there = await page.waitForFunction(() => performance.getEntriesByName('first-contentful-paint').length > 0, null, {timeout: PATIENCE, polling: 100}).catch(() => null);
        if (!there) fail(`${id}: still blank after ${PATIENCE / 1000} s while other hosts do not answer`);
    } catch (e) { fail(`${id}: ${e.message.split('\n')[0]}`); }
    await context.close();
    if (!head.fonts.length) return;
    // With the rules in the page, document.fonts.load() rejects when a file cannot be had (it found no font at all before, and said nothing).
    const refused = await browser.newContext({viewport: {width: 390, height: 664}, serviceWorkers: 'block'}), other = await refused.newPage();
    other.on('pageerror', e => { if (/network error/i.test(e.message + e.name)) fail(`${id}: a font that cannot be loaded is an error nobody catches (document.fonts.load needs a .catch)`); });
    try {
        await refused.route(u => /^https?:$/.test(u.protocol) && u.hostname !== '127.0.0.1', r => r.abort());
        await other.goto(base + path, {waitUntil: 'load'});
        await other.waitForTimeout(500);
    } catch (e) { fail(`${id}: ${e.message.split('\n')[0]}`); }
    await refused.close();
}
const todo = [...pages], started = Date.now();
await Promise.all(Array.from({length: 5}, async () => { for (let p; p = todo.shift();) await look(p); }));
await browser.close(); server.close();
console.log(failed ? `${failed} failed` : `ok: ${pages.length} pages, ${Object.keys(LATER).length} of them known to wait, ${Math.round((Date.now() - started) / 1000)} s`);
process.exit(failed ? 1 : 0);
