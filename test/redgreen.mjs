// Games that ask the player to tell colours apart can be played by somebody who cannot tell red from green (about 1 man in 12).
//   node test/redgreen.mjs                 # everything
//   node test/redgreen.mjs topple ludo     # named pages only
//   node test/redgreen.mjs --site=/path    # against another copy of the site
//
// Promises. Colours: where nothing but the colour says which is which, every pair of a palette stays a CIEDE2000 distance of 15 apart
// for the worse of the two eyes (Machado et al. 2009, full strength); under 12 two small things are taken for each other. 15 and not 20,
// because with four or more colours that still have to be called red, orange, green and purple there is no more to be had.
// Shapes: where colours alone cannot do it (eight tops, six stickers in changing light, beams of light) every colour has a shape or a
// letter of its own, it is really drawn, and where it is a setting it is off at first, remembered, and an older save survives it.
// Not promised: other kinds of colour blindness, and games that are not named here.
// What a palette does before it goes into a page: node .claude/skills/free-choice/probes/redgreen.mjs '#a3180f' '#4f9168' ...
// Needs Playwright's Chromium, no server. About 15 seconds.
import {createServer} from 'node:http';
import {readFileSync, existsSync, statSync} from 'node:fs';
import {join, extname, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import {pairs, de2000} from '../.claude/skills/free-choice/probes/redgreen.mjs';

const {chromium} = createRequire(import.meta.url)('playwright');
const args = process.argv.slice(2), site = args.find(a => a.startsWith('--site='));
const ROOT = site ? resolve(site.slice(7)) : fileURLToPath(new URL('..', import.meta.url));
const names = args.filter(a => !a.startsWith('--'));
let passed = 0, failed = 0;
const check = (page, ok, what, detail = '') => {
    if (ok) { passed++; if (process.env.VERBOSE) console.log(`ok   ${page}: ${what}`); } else { failed++; console.error(`FAIL ${page}: ${what} ${detail}`); }
};
const source = id => readFileSync(join(ROOT, 'games', id + '.html'), 'utf8');
// The value of `NAME = [...]` as it stands in the page.
const list = (id, name) => { const m = source(id).match(new RegExp(`\\b${name}\\s*=\\s*(\\[.*?\\]);`)); return m ? Function(`return ${m[1]}`)() : []; };
const apart = (id, what, colours, count, least = 15) => {
    const close = pairs(colours).filter(p => p.worst < least);
    check(id, colours.length === count, `${what}: ${count} colours found`, colours.length);
    check(id, !close.length, `${what}: no two of them look alike`, close.map(p => `${p.a} ${p.b} ${p.worst.toFixed(1)}`).join(', '));
};

// The distance itself, against published pairs (Sharma, Wu & Dalal 2005).
if (!names.length) for (const [a, b, d] of [[[50, 2.6772, -79.7751], [50, 0, -82.7485], 2.0425], [[60.2574, -34.0099, 36.2677], [60.4626, -34.1751, 39.4387], 1.2644], [[50, 2.5, 0], [73, 25, -18], 27.1492]])
    check('CIEDE2000', Math.abs(de2000(a, b) - d) < 1e-4, `distance ${d}`, de2000(a, b));

const TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png'};
const server = createServer((q, r) => {
    const f = join(ROOT, decodeURIComponent(new URL(q.url, 'http://x').pathname));
    if (!f.startsWith(ROOT) || !existsSync(f) || !statSync(f).isFile()) return r.writeHead(404).end();
    r.writeHead(200, {'content-type': TYPES[extname(f)] || 'application/octet-stream'}).end(readFileSync(f));
});
await new Promise(go => server.listen(0, '127.0.0.1', go));
const base = `http://127.0.0.1:${server.address().port}/games/`, browser = await chromium.launch();

// Opens a game; window.drawn() starts a new count and says a moment later which marks and single letters the canvases got.
async function open(id, {save, query = '', ...options} = {}) {
    const context = await browser.newContext({viewport: {width: 900, height: 700}, ...options});
    await context.route(u => /^https?:$/.test(u.protocol) && u.hostname !== '127.0.0.1', r => r.abort());
    await context.addInitScript(save => {
        for (const [k, v] of Object.entries(save || {})) if (localStorage.getItem(k) === null) localStorage.setItem(k, JSON.stringify(v));
        const C = CanvasRenderingContext2D.prototype, {fill, fillText} = C; let paths = new Set(), marks = 0, letters = {};
        C.fill = function (...a) { if (a.includes('evenodd')) { marks++; if (a[0] instanceof Path2D) paths.add(a[0]); } return fill.apply(this, a); };
        C.fillText = function (t, ...a) { if (/^[RGBYMCW]$/.test(t)) letters[t] = (letters[t] || 0) + 1; return fillText.call(this, t, ...a); };
        window.drawn = (ms = 400) => { paths = new Set(); marks = 0; letters = {}; return new Promise(r => setTimeout(() => r({paths: paths.size, marks, letters}), ms)); };
    }, save);
    const page = await context.newPage(); page.on('pageerror', e => check(id, false, 'no error on the page', e.message));
    await page.goto(base + id + '.html' + query); await page.waitForTimeout(900);
    return page;
}
const different = (id, what, marks, count) => check(id, marks.length === count && marks.every(Boolean) && new Set(marks).size === count, `${what}: ${count} different shapes`, JSON.stringify(marks).slice(0, 200));

const PAGES = {
    async rubiks_cube(id) {
        apart(id, 'stickers', list(id, 'STICKER'), 6);
        const old = {stats: {}, sound: false, taught: true, ran: true, run: null, level: 'medium'}, page = await open(id, {save: {'rubik.v2': old}});
        const state = () => page.evaluate(() => [document.querySelector('#marks').getAttribute('aria-pressed'), JSON.parse(localStorage.getItem('rubik.v2'))]);
        await page.click('#play'); await page.waitForTimeout(2600);
        check(id, (await state())[0] === 'false' && !(await page.evaluate(() => drawn())).marks, 'plain stickers at first');
        const [, a] = await Promise.all([page.click('#marks'), page.evaluate(() => drawn())]);
        check(id, a.marks > 5, 'the button draws shapes on them, in the middle of a round', a.marks);
        const [on, kept] = await state();
        check(id, on === 'true' && kept.marks === true && kept.level === 'medium' && kept.sound === false && kept.taught === true, 'kept in the save, with what an older save held', JSON.stringify(kept));
        await page.reload(); await page.waitForTimeout(900);
        check(id, (await state())[0] === 'true', 'still on after a reload');
        const [shapes, turned] = await page.evaluate(() => {
            const key = (rings, f = p => p) => rings && rings.map(r => r.map(f).map(p => p.map(v => (Math.round(v * 1e3) / 1e3 || 0).toFixed(3)).join()).sort().join(' ')).sort().join('|');
            return [MARKS.map(m => key(m) || 'none'), MARKS.every(m => !m || key(m) === key(m, ([x, y]) => [-y, x]))];
        });
        different(id, 'stickers', shapes, 6);
        check(id, turned, 'every shape looks the same after a quarter turn, as a sticker has no "up"');
    },
    async topple(id) {
        const page = await open(id);
        different(id, 'tops, beside the names in the lobby', await page.evaluate(() => [...new Set([...document.querySelectorAll('svg.mark')].filter(m => m.getClientRects().length).map(m => m.querySelector('path').getAttribute('d')))]), 8);
        await page.evaluate(() => { for (let i = 0; i < 8; i++) TP.modes[i] = 'bot'; TP.startMatch(); });
        const d = await page.evaluate(() => drawn(500));
        check(id, d.paths === 8, 'all eight on the tops', d.paths);
    },
    async ludo(id) {
        apart(id, 'pawns', list(id, 'HEX'), 4);
        const css = source(id), vars = [0, 1, 2, 3].map(i => (css.match(new RegExp(`--c${i}:\\s*(#[0-9a-f]{6})`, 'i')) || [])[1]);
        check(id, String(vars) === String(list(id, 'HEX')), 'board and pawns in the same colours', vars);
        const page = await open(id);
        const marks = await page.evaluate(() => MARK); different(id, 'pawns', marks, 4);
        const drawnMarks = await page.evaluate(ms => ms.map(m => document.querySelectorAll(`path[d="${m}"]`).length), marks);
        check(id, drawnMarks.every(n => n >= 2), 'each on its pawns and in its yard', drawnMarks);
    },
    async scatter(id) { apart(id, 'drones', list(id, 'colors'), 4); },
    async mind_meter(id) {
        const inks = list(id, 'COLORS');
        apart(id, 'Stroop, light', inks.map(c => c[1]), 4); apart(id, 'Stroop, dark', inks.map(c => c[2]), 4); apart(id, 'Count', list(id, 'CNT_COL'), 3);
        for (const [i, colorScheme] of [[1, 'light'], [2, 'dark']]) {
            const page = await open(id, {colorScheme});
            await page.evaluate(() => __MM.open('stroop_test')); await page.waitForTimeout(500);
            await page.locator('button:visible').filter({hasText: /^\W*start/i}).first().click(); await page.waitForSelector('.swatch', {timeout: 8000});
            const shown = await page.evaluate(() => [...document.querySelectorAll('.swatch')].map(s => s.style.backgroundColor)), hex = c => 'rgb(' + [1, 3, 5].map(k => parseInt(c.slice(k, k + 2), 16)).join(', ') + ')';
            check(id, String(shown) === String(inks.map(c => hex(c[i]))), `Stroop shows the inks for ${colorScheme}`, shown);
        }
    },
    async lumenwright(id) {
        const page = await open(id, {query: '?level=31'}), sum = o => Object.values(o).reduce((a, b) => a + b, 0);
        check(id, !sum((await page.evaluate(() => drawn())).letters), 'no letters at first');
        await page.keyboard.press('l'); await page.waitForTimeout(300);
        const every = await page.evaluate(() => { const n = {}; return new Promise(r => { const f = CanvasRenderingContext2D.prototype.fillText; let frames = 0;
            CanvasRenderingContext2D.prototype.fillText = function (t, ...a) { if (/^[RGBYMCW]$/.test(t)) n[t] = (n[t] || 0) + 1; return f.call(this, t, ...a); };
            const tick = () => { if (++frames === 1) for (const k in n) delete n[k]; frames > 10 ? r(n) : requestAnimationFrame(tick); }; requestAnimationFrame(tick); }); });
        // Level 31 has 9 lasers and detectors and 2 coated glasses, but some 20 stretches of light.
        check(id, sum(every) / 10 > 25 && ['R', 'G', 'B', 'W'].every(k => every[k]), 'with "Colour letters" the beams have theirs, too', JSON.stringify(every));
        await page.reload(); await page.waitForTimeout(900);
        check(id, sum((await page.evaluate(() => drawn())).letters) > 0, 'still on after a reload');
    },
};
for (const n of names) if (!PAGES[n]) { console.error(`${n}: not in the table of this suite`); process.exit(1); }
await Promise.all(Object.entries(PAGES).filter(([id]) => !names.length || names.includes(id)).map(([id, run]) => run(id).catch(e => check(id, false, 'could be tried', e.message.split('\n')[0]))));
await browser.close(); server.close();
console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
