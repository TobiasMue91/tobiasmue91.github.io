// Parts of a page that lie on top of each other although each stands in the page's normal flow: a board under its own buttons, a title under a card.
//   node test/covered.mjs                      # every page of the catalogue
//   node test/covered.mjs color_flood bingo    # named pages only
//   node test/covered.mjs --part 1/2           # every second page, to run two halves side by side
//
// Half of Color Flood's first board lay under its colour buttons on most phones for as long as the game existed, and Bingo hid the last row of both cards.
// Every button could be reached, no text was cut and nothing threw, so no other suite saw it. The cause is mostly a board sized by "the height of the window
// less a fixed number", or by a floor that is too high, in a box that ends up lower than that: size it by its box (`container-type: size`, 100cqh) instead.
// Promises: on small and long phones, upright and sideways, on a tablet and in a low laptop window no two siblings in the flow paint more than 14 x 14 px over
// each other, on the first screen and behind a Start or Play button.
// Not looked at: what is placed absolutely or fixed, what shares a grid cell or was pulled over its neighbour by a negative margin, text that is cut by its own
// box, what is drawn on a canvas, and later screens. Heights in vh count as on a phone with its browser's bars in sight (see test/reach.mjs).
// Needs Playwright's Chromium and no server. Web fonts are not loaded, so widths can differ by a little.
import {createServer} from 'node:http';
import {readFileSync, existsSync, statSync} from 'node:fs';
import {join, extname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';

const {chromium} = createRequire(import.meta.url)('playwright');
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const args = process.argv.slice(2);
const at = args.indexOf('--part'), [part, parts] = at < 0 ? [1, 1] : args.splice(at, 2)[1].split('/').map(Number);
const pages = ['games', 'tools'].flatMap(k => JSON.parse(readFileSync(join(ROOT, `data/${k}.json`), 'utf8')))
    .filter(e => !args.length || args.includes(e.id)).filter((e, i) => i % parts === part - 1);
if (!pages.length) { console.log('No page of that name.'); process.exit(2); }

const SIZES = [[375, 553], [390, 664], [667, 331], [844, 340], [820, 1100], [1366, 620]];
// Overlaps that are meant: page -> [the pair as this script prints it, why]
const MEANT = {
    doodling: [['button.pen and button.pen', 'the picked pen slides out of its slot, over the next one']],
    procession: [['#road and div.dock', 'the road runs on behind the cards in hand'], ['div.me and #hand', 'the cards while they are dealt']],
    water_sort: [['#list and div.hang', 'the song button stands beside the hanging sign, inside its empty margin']],
    scatter: [['aside and div.board', 'only the empty end of the slanted title']],
    contents_may_vary: [['#tHandling and div.bars', 'two lines printed on a box, turned in space'], ['b and #tHandling', 'the same box']],
    css_grid_generator: [['button.cell and div.area', 'an area lies over the cells it covers: that is the tool']],
    lorem_ipsum: [['details.wide and button.shuffle', 'a closed fold spans the row, only its left end is used']],
    bloomplan: [['div.band and div.answer', 'the answer card is pulled up over the band']],
    markdown_converter: [['main and related-pages', 'only while its converter cannot load, as here']],
};

const TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.svg': 'image/svg+xml'};
const barred = html => html.replace(/(?<![\w.#$-])(-?\d*\.?\d+)l?vh\b/g, 'calc(var(--bars-away) * $1)')
    .replace(/<head[^>]*>/i, '$&<style>:root { --bars-away: 1vh } @media (max-width: 500px) { :root { --bars-away: calc(1vh + .82px) } } @media (max-height: 500px) { :root { --bars-away: calc(1vh + .44px) } }</style>');
const server = createServer((q, r) => {
    const f = join(ROOT, decodeURIComponent(new URL(q.url, 'http://x').pathname));
    if (!f.startsWith(ROOT) || !existsSync(f) || !statSync(f).isFile()) { r.writeHead(404).end(); return; }
    r.writeHead(200, {'content-type': TYPES[extname(f)] || 'application/octet-stream'}).end(extname(f) === '.html' ? barred(readFileSync(f, 'utf8')) : readFileSync(f));
});
await new Promise(go => server.listen(0, '127.0.0.1', go));
const base = `http://127.0.0.1:${server.address().port}/`;

// Runs in the page: pairs of siblings whose painted boxes meet
const look = () => {
    const css = new Map(), S = e => css.get(e) || (css.set(e, getComputedStyle(e)), css.get(e)), out = [];
    const name = e => e.id ? '#' + e.id : e.tagName.toLowerCase() + (e.classList[0] ? '.' + e.classList[0] : '');
    const flows = e => /static|relative/.test(S(e).position) && !/contents|none|inline$|table-column/.test(S(e).display) && S(e).float === 'none'
        && !['SCRIPT', 'STYLE', 'BR', 'TEMPLATE'].includes(e.tagName) && e.checkVisibility({opacityProperty: true, visibilityProperty: true});
    const pulled = e => ['marginTop', 'marginBottom', 'marginLeft', 'marginRight'].some(m => S(e)[m].startsWith('-'));
    const cell = e => { const s = S(e); return [s.gridRowStart, s.gridRowEnd, s.gridColumnStart, s.gridColumnEnd]; };
    const oneCell = (p, a, b) => { if (!/grid/.test(S(p).display)) return false; const x = cell(a), y = cell(b); return x[0] !== 'auto' && x[2] !== 'auto' && x[0] === y[0] && x[2] === y[2]; };
    // The box around what an element and everything in its flow paints, cut by whatever cuts it
    const box = (e, depth = 0) => {
        const q = e.getBoundingClientRect(), r = {l: q.left, t: q.top, r: q.right, b: q.bottom};
        if (depth > 6 || e.tagName === 'svg' || S(e).overflow !== 'visible') return r;
        for (const k of e.children) {
            if (!flows(k)) continue;
            const b = box(k, depth + 1);
            if (b.r - b.l < 1 || b.b - b.t < 1) continue;
            r.l = Math.min(r.l, b.l); r.t = Math.min(r.t, b.t); r.r = Math.max(r.r, b.r); r.b = Math.max(r.b, b.b);
        }
        return r;
    };
    // What of it can be seen: boxes with a fill, an edge or nothing further inside them. Two crooked outlines may meet where neither has anything
    const drawn = (e, depth = 0, list = []) => {
        const q = e.getBoundingClientRect(), s = S(e), kids = depth > 6 || e.tagName === 'svg' || s.overflow !== 'visible' ? [] : [...e.children].filter(flows);
        if (!kids.length || s.backgroundImage !== 'none' || !/, 0\)$|transparent/.test(s.backgroundColor) || parseFloat(s.borderTopWidth) > 0 || parseFloat(s.borderBottomWidth) > 0 || s.boxShadow !== 'none')
            list.push({l: q.left, t: q.top, r: q.right, b: q.bottom});
        for (const k of kids) drawn(k, depth + 1, list);
        return list;
    };
    const meet = (a, b) => Math.min(a.r, b.r) - Math.max(a.l, b.l) >= 14 && Math.min(a.b, b.b) - Math.max(a.t, b.t) >= 14;
    for (const parent of document.querySelectorAll('body, body *')) {
        if (parent.children.length < 2 || parent.closest('svg') || parent.tagName === 'SELECT' || !parent.checkVisibility()) continue;
        const kids = [...parent.children].filter(flows);
        if (kids.length < 2 || kids.length > 40) continue;
        const at = kids.map(k => box(k));
        for (let i = 0; i < kids.length; i++) for (let j = i + 1; j < kids.length; j++) {
            const a = at[i], b = at[j], w = Math.min(a.r, b.r) - Math.max(a.l, b.l), h = Math.min(a.b, b.b) - Math.max(a.t, b.t);
            if (w < 14 || h < 14 || pulled(kids[i]) || pulled(kids[j]) || oneCell(parent, kids[i], kids[j])) continue;
            const under = drawn(kids[i]), over = drawn(kids[j]);
            if (!under.some(x => over.some(y => meet(x, y)))) continue;
            out.push([`${name(kids[i])} and ${name(kids[j])}`, `${Math.round(w)} x ${Math.round(h)} px`]);
        }
    }
    return out;
};

const browser = await chromium.launch();
let bad = 0, i = 0;
const used = new Set();
await Promise.all(Array.from({length: Math.min(5, pages.length)}, async () => {
    while (i < pages.length) {
        const {id, url} = pages[i++], lines = [], seen = new Set();
        const ctx = await browser.newContext({viewport: {width: 390, height: 664}, hasTouch: true, isMobile: true, serviceWorkers: 'block'});
        const p = await ctx.newPage();
        try {
            await p.route(u => !u.href.startsWith(base) && u.protocol.startsWith('http'), r => r.abort());
            const round = async when => {
                for (const [width, height] of SIZES) {
                    await p.setViewportSize({width, height}); await p.waitForTimeout(220);
                    let met = await p.evaluate(look);
                    // Some pages settle a moment after a resize, and beside other work this browser now and then sends the event before the new size counts (Selfsame, one run in ten)
                    if (met.length) { await p.evaluate(() => { dispatchEvent(new Event('resize')); }); await p.waitForTimeout(700); met = await p.evaluate(look); }
                    for (const [pair, much] of met) {
                        if (MEANT[id]?.some(([m]) => m === pair)) { used.add(id + pair); continue; }
                        if (seen.has(when + pair)) continue;
                        seen.add(when + pair); lines.push(`${width}x${height}${when}: ${pair} lie on each other, ${much}`);
                    }
                }
            };
            await p.addInitScript(() => { Element.prototype.requestFullscreen = () => Promise.resolve(); }); // a full screen cannot be resized
            await p.goto(base + url, {waitUntil: 'load', timeout: 45000}); await p.waitForTimeout(600); await round('');
            await p.setViewportSize({width: 390, height: 664});
            const start = p.locator('button:visible, a[role=button]:visible, [role=button]:visible').filter({hasText: /^\W*(start|play|new game|begin|deal|go|easy)\b/i}).first();
            if (await start.count()) { await start.click({timeout: 1000}).catch(() => {}); await p.waitForTimeout(800); await round(' after start'); }
        } catch (e) { lines.push('could not be looked at: ' + e.message.split('\n')[0]); }
        await ctx.close();
        if (lines.length) { bad++; console.log(`FAIL ${id}\n    ${lines.slice(0, 9).join('\n    ')}`); }
    }
}));
await browser.close(); server.close();
if (args.length) for (const {id} of pages) for (const [pair] of MEANT[id] || []) if (!used.has(id + pair)) console.log(`note ${id}: "${pair}" did not meet this time`);
console.log(`\n${pages.length - bad} pages passed, ${bad} failed`);
process.exit(bad ? 1 : 0);
