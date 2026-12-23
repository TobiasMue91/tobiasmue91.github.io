// The title a search result shows says what the page is, and stays that way once the page's own script has run.
//   node test/titles.mjs                 # every page, about 40 seconds
//   node test/titles.mjs hangman         # named pages only
//
// Most visitors arrive from a search. A remake that gives a page a new name tends to take the searched words out of its
// title ("Fling", "Hot Seat", "Epoch Bench — timestamp instrument"), and a script that sets document.title for the round
// in progress takes them out of what Google indexes, which is the page after its scripts ran.
// Promises: (1) every catalogue page has a <title> that is more than its name, an og:title and a description of some
// substance; (2) on a first visit the title after loading is the one in the file.
// Not promised: that the words are the right ones - no script knows what people search for. CLAUDE.md, "Search is part of
// every page", says how to choose them. Needs Playwright's Chromium, no server.
import {createServer} from 'node:http';
import {readFileSync, existsSync, statSync} from 'node:fs';
import {join, extname, sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';

const {chromium} = createRequire(import.meta.url)('playwright');
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SHORTEST = 30, SHORTEST_DESCRIPTION = 50;
const LATER = new Set(['code_diff', 'everything_converter', 'image_editor', 'image_noise_reducer']); // in other sessions' hands when this was written; take a page out once its title is done

const names = process.argv.slice(2);
const pages = ['games', 'tools'].flatMap(k => JSON.parse(readFileSync(join(ROOT, `data/${k}.json`), 'utf8')))
    .filter(e => !names.length || names.includes(e.id));
let failed = 0;
const fail = m => { failed++; console.log('FAIL ' + m); };

const TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.svg': 'image/svg+xml', '.wasm': 'application/wasm'};
const server = createServer((q, r) => {
    const f = join(ROOT, decodeURIComponent(new URL(q.url, 'http://x').pathname));
    if (!f.startsWith(ROOT.endsWith(sep) ? ROOT : ROOT + sep) || !existsSync(f) || !statSync(f).isFile()) { r.writeHead(404).end(); return; }
    r.writeHead(200, {'content-type': TYPES[extname(f)] || 'application/octet-stream'}).end(readFileSync(f));
});
await new Promise(ok => server.listen(0, ok));
const base = `http://localhost:${server.address().port}/`;

const browser = await chromium.launch();
const parser = await browser.newPage(); // reads each file's head without running it
let next = 0;
async function worker() {
    while (next < pages.length) {
        const {id, url} = pages[next++];
        const context = await browser.newContext(); // a first visit each time: nothing saved
        try {
            await context.route(u => !u.href.startsWith(base), r => r.abort());
            const head = await parser.evaluate(src => {
                const d = new DOMParser().parseFromString(src, 'text/html'), m = n => d.querySelector(`meta[property="${n}"],meta[name="${n}"]`)?.content.trim() || '';
                return {title: d.title, og: m('og:title'), description: m('description')};
            }, readFileSync(join(ROOT, url), 'utf8'));
            if (head.title.length < SHORTEST && !LATER.has(id)) fail(`${id}: the title is only "${head.title}" - lead with what people search for, then what sets the page apart, then its name`);
            if (!head.og) fail(`${id}: no og:title`);
            if (head.description.length < SHORTEST_DESCRIPTION) fail(`${id}: the description is only "${head.description}"`);
            const page = await context.newPage();
            await page.goto(base + url, {waitUntil: 'domcontentloaded', timeout: 20000});
            await page.waitForTimeout(700);
            const now = await page.title();
            if (now !== head.title) fail(`${id}: a script turns the title "${head.title}" into "${now}" before the visitor has done anything`);
        } catch (e) { fail(`${id}: ${String(e).split('\n')[0]}`); }
        await context.close();
    }
}
await Promise.all(Array.from({length: 8}, worker));
await browser.close();
server.close();
console.log(failed ? `${failed} failed` : `titles: ${pages.length} pages, all fine`);
process.exit(failed ? 1 : 0);
