// Pages under a Windows contrast theme ("forced colours"): the browser takes every background, shadow and gradient away and gives text, edges and
// links the visitor's own few colours. What a page draws with backgrounds alone is then gone.
//   node test/contrast_themes.mjs                     # every page of the catalogue
//   node test/contrast_themes.mjs minesweeper 2048    # named pages only
//   node test/contrast_themes.mjs --part 1/3          # every third page, to run parts side by side
//   node test/contrast_themes.mjs --light             # a light theme instead of a dark one
//   node test/contrast_themes.mjs --shots=dir         # keeps the pictures: <id>.png, and <id>.start.png behind a start button
//
// Until this suite nobody had looked: Minesweeper had no field, the Nonogram no grid, Mastermind no pegs, Yacht no dice, and no tab showed which one was open.
// Every page is opened once and photographed in both modes, on the first screen and behind a Start or Play button. Promises:
//   gone    a part without words (a cell, a piece, a colour sample) that stands out from what is around it still does under the theme
//   words   a word that could be read, and the icon on a button, still can be: the browser sees to nearly all of them, but not to a <mark> with a background of the page's own
//   faint   a drawing (canvas or SVG) has not lost a fifth of what stood out in it: dark ink on a sheet that the theme has taken away
//   alike   of buttons, tabs and tiles side by side that differ by their fill (picked, right, wrong) the theme still shows which differs
// Two cures: contrast.js (loaded by related.js, or by the page) gives buttons an edge and marks what is pressed, picked or checked; a board whose colours
// are its meaning says `@media (forced-colors: active) { #board { forced-color-adjust: none } }` and keeps its own, with its own background behind it.
// Not looked at: later screens, what lies over a canvas, and a real Windows.
// Needs Playwright's Chromium and no server.
import {createServer} from 'node:http';
import {readFileSync, existsSync, statSync, mkdirSync, writeFileSync} from 'node:fs';
import {join, extname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import {inflateSync} from 'node:zlib';

const {chromium} = createRequire(import.meta.url)('playwright');
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const args = process.argv.slice(2);
const at = args.indexOf('--part'), [part, parts] = at < 0 ? [1, 1] : args.splice(at, 2)[1].split('/').map(Number);
const names = args.filter(a => !a.startsWith('--')), light = args.includes('--light'), shots = args.find(a => a.startsWith('--shots='))?.slice(8);
if (shots) mkdirSync(shots, {recursive: true});
const pages = ['games', 'tools'].flatMap(k => JSON.parse(readFileSync(join(ROOT, `data/${k}.json`), 'utf8')).map(e => ({id: e.id, url: e.url || `${k}/${e.id}.html`})))
    .filter(e => !names.length || names.includes(e.id)).filter((e, i) => i % parts === part - 1);
if (!pages.length) { console.log('No page of that name.'); process.exit(2); }

// page -> [part of a finding as this script prints it, why it is right that way]
const MEANT = {
    death_by_ai: [['#pic', 'the mask, without its red disc'], ['#bulbs', 'lamps round the stage, for the look']],
    alibi: [['div.shade', 'a shadow over the table']],
    number_guess: [['i.hinge', 'the hinges of the safe']],
    color_flood: [['i.slack', 'moves to spare, drawn as a faint dashed box']],
    aye_or_nay: [['span.chip', 'an arrow up or down says the same as the colour']],
    crazy_eights: [['div.fr', 'cards on their way to a hand'], ['div.bk', 'the same'], ['div.cd', 'two cards: what they are stands on them']],
    radial_spectrum_visualizer: [['#openBtn', 'the main button beside a lesser one']],
    paste_to_download: [['span.clip', 'the clip of the clipboard']],
    number_to_words_converter: [['span.icon', 'a square before the headline']],
    fresh_oil: [['#lobby', 'the empty hall behind the title, still loading'], ['#c', 'the same']],
    rock_paper_scissors: [['#track', 'the empty tape, on which the rounds are printed']],
    tic_tac_toe_mp: [['#record', 'an empty line']],
    bingo: [['#ring', 'the time left, which runs down round the ball']],
    doodling: [['i.corner', 'the leather corners of the desk pad'], ['in #sheet', 'the binding of the pad is plain, and the dots appear one by one']],
    '8-ball': [['span.pips', 'stars still to earn, pale in both']],
    online_voice_recorder: [['#trace', 'the ruling of an empty display']],
    learn_piano: [['icon, Step', 'the steps of a lesson, frames now, the present one in the colour of what is picked']],
    mind_meter: [['#homeMeter', 'behind the sheet of the test just begun']],
    procession: [['#crowd', 'the crowd in the dark, which moves and has cards before it']],
    emoji_horde_survival: [['#field', 'a field full of what comes at the player']],
    emoji_horde: [['#stage', 'the same']],
    drawing_for_kids: [['in #sheet', 'the sheet behind the pictures to choose from']],
    virtual_art_gallery: [['#view', 'the hall before its library has come, which this suite does not let through']],
    image_editor: [['div.lamp', 'the lamp in the name']],
};

// A picture as rows of pixels; Chromium writes 8 bits, RGB or RGBA, not interlaced
const decode = png => {
    const w = png.readUInt32BE(16), h = png.readUInt32BE(20), n = png[25] === 6 ? 4 : 3, data = [];
    for (let i = 8; i < png.length;) { const len = png.readUInt32BE(i); if (png.toString('latin1', i + 4, i + 8) === 'IDAT') data.push(png.subarray(i + 8, i + 8 + len)); i += len + 12; }
    const raw = inflateSync(Buffer.concat(data)), row = w * n, out = Buffer.alloc(row * h);
    for (let y = 0; y < h; y++) {
        const f = raw[y * (row + 1)], from = y * (row + 1) + 1, to = y * row;
        raw.copy(out, to, from, from + row);
        if (f === 1) for (let x = n; x < row; x++) out[to + x] += out[to + x - n];
        else if (f === 2 && y) for (let x = 0; x < row; x++) out[to + x] += out[to + x - row];
        else if (f === 3) for (let x = 0; x < row; x++) out[to + x] += ((x >= n ? out[to + x - n] : 0) + (y ? out[to + x - row] : 0)) >> 1;
        else if (f === 4) for (let x = 0; x < row; x++) {
            const a = x >= n ? out[to + x - n] : 0, b = y ? out[to + x - row] : 0, c = x >= n && y ? out[to + x - row - n] : 0;
            const pa = Math.abs(b - c), pb = Math.abs(a - c), pc = Math.abs(a + b - 2 * c);
            out[to + x] += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
        }
    }
    return {w, h, at: (x, y) => { const i = (Math.min(h - 1, Math.max(0, Math.round(y))) * w + Math.min(w - 1, Math.max(0, Math.round(x)))) * n; return [out[i], out[i + 1], out[i + 2]]; }};
};
const far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
// How much there is to see in a box and just around it: the largest distance between any of its pixels and the one most of its rim has
const spread = (pic, r) => {
    const all = [], step = Math.max(1, Math.min(r.w, r.h) / 14);
    for (let y = r.y - 3; y <= r.y + r.h + 3; y += step) for (let x = r.x - 3; x <= r.x + r.w + 3; x += step) all.push(pic.at(x, y));
    // edges one pixel thin fall between the steps: cross them pixel by pixel in three places
    for (const t of [.3, .5, .7]) for (let d = -4; d <= 5; d++) all.push(pic.at(r.x + d, r.y + r.h * t), pic.at(r.x + r.w - d, r.y + r.h * t), pic.at(r.x + r.w * t, r.y + d), pic.at(r.x + r.w * t, r.y + r.h - d));
    return Math.max(...all.map(p => far(p, all[0])), ...all.map(p => far(p, all[all.length >> 1])));
};
const fill = (pic, r) => { const d = Math.min(5, r.w / 6, r.h / 6), p = [pic.at(r.x + d, r.y + r.h / 2), pic.at(r.x + r.w - d, r.y + r.h / 2), pic.at(r.x + r.w / 2, r.y + d), pic.at(r.x + r.w / 2, r.y + r.h - d)]; return [0, 1, 2].map(k => p.map(c => c[k]).sort((a, b) => a - b)[1]); };

// The same for words: only inside the box, for a frame around them is no word
const legible = (pic, r) => { let lo = 999, hi = -1; for (let y = r.y + 4; y <= r.y + r.h - 4; y++) for (let x = r.x + 4; x <= r.x + r.w - 4; x++) { const c = pic.at(x, y), v = c[0] * .3 + c[1] * .55 + c[2] * .15; lo = Math.min(lo, v); hi = Math.max(hi, v); } return hi - lo; };
// Of a button without words only the middle: its round corners show what lies behind it
const core = r => r.text?.startsWith('icon, ') ? {x: r.x + r.w * .2, y: r.y + r.h * .2, w: r.w * .6, h: r.h * .6} : r;
// In how many squares of a drawing something stands out from something else
const marks = (pic, r) => {
    let n = 0;
    for (let y = Math.max(0, r.y); y + 12 <= Math.min(pic.h, r.y + r.h); y += 12) for (let x = Math.max(0, r.x); x + 12 <= Math.min(pic.w, r.x + r.w); x += 12) {
        let lo = 999, hi = -1;
        for (let j = 0; j < 12; j += 2) for (let k = 0; k < 12; k += 2) { const c = pic.at(x + k, y + j), v = c[0] * .3 + c[1] * .55 + c[2] * .15; lo = Math.min(lo, v); hi = Math.max(hi, v); }
        n += hi - lo > 40;
    }
    return n;
};

// Runs in the page. First call: which parts to look at. Second call: where they are now, and how their words look
const collect = again => {
    // A main button beside a lesser one also differs by its fill, and nobody misses that: of buttons only what says it is picked
    const picked = e => [...e.attributes].filter(a => /^aria-(pressed|selected|checked|current)$/.test(a.name)).map(a => a.value).join() + [...e.classList].filter(c => /^(is-)?(on|active|selected|sel|current|picked|chosen|cur|open|done|right|wrong|hit|miss|correct)$/.test(c)).join() + !!e.querySelector('input:checked');
    const box = e => { const r = e.getBoundingClientRect(); return {x: r.x, y: r.y, w: r.width, h: r.height}; };
    const label = e => !e ? 'nothing' : (e.id ? '#' + e.id : e.tagName.toLowerCase() + (typeof e.className === 'string' && e.classList[0] ? '.' + e.classList[0] : ''));
    const style = e => { const s = getComputedStyle(e), b = getComputedStyle(e, '::before'), a = getComputedStyle(e, '::after'); return [s.color, s.borderTopColor, s.borderTopWidth, s.borderTopStyle, s.borderBottomWidth, s.borderBottomColor, s.outlineStyle, s.outlineWidth, s.outlineColor, s.textDecorationLine, s.fontWeight, s.opacity, s.backgroundColor, b.content, a.content, e.disabled].join(); };
    if (!again) {
        window.__parts = []; window.__sets = []; window.__words = [];
        window.__art = [...document.querySelectorAll('canvas,svg')].filter(e => { const r = box(e); return e.checkVisibility({opacityProperty: true, visibilityProperty: true}) && !e.parentElement.closest('svg') && r.w > 90 && r.h > 40 && r.y < innerHeight - 40 && r.x < innerWidth - 40; });
        const seen = e => e.checkVisibility({opacityProperty: true, visibilityProperty: true}) && !e.closest('svg,related-pages,home-screen,[data-gptgames-logo],select');
        const fits = r => r.w >= 11 && r.h >= 11 && r.x >= 4 && r.y >= 4 && r.x + r.w <= innerWidth - 4 && r.y + r.h <= innerHeight - 4 && r.w * r.h < innerWidth * innerHeight * .4;
        const onTop = (e, r) => { const t = document.elementFromPoint(r.x + r.w / 2, r.y + r.h / 2); return getComputedStyle(e).pointerEvents === 'none' || !!t && (t === e || e.contains(t) || t.contains(e)); };
        for (const e of document.body.querySelectorAll('*')) {
            if (window.__parts.length > 400) break;
            if (!seen(e)) continue;
            const r = box(e);
            if (window.__words.length < 500 && r.h < 60 && [...e.childNodes].some(n => n.nodeType === 3 && /[\p{L}\p{N}]{2}/u.test(n.data)) && fits(r) && onTop(e, r)) window.__words.push(e);
            else if (window.__words.length < 500 && e.matches('button,[role=button],a') && !e.innerText?.trim() && r.w > 15 && r.h > 15 && r.w < 90 && fits(r) && onTop(e, r)) window.__words.push(e);
            if (!fits(r) || !onTop(e, r)) continue;
            if (!/^(INPUT|TEXTAREA|SELECT|IMG|CANVAS|VIDEO|IFRAME|SVG|BR|A)$/i.test(e.tagName) && !e.innerText?.trim() && !e.querySelector('svg,img,canvas,video,input,iframe') && e.querySelectorAll('*').length < 6) window.__parts.push(e);
        }
        for (const p of document.body.querySelectorAll('*')) {
            if (window.__sets.length > 150) break;
            const kids = [...p.children].filter(k => /^(BUTTON|LABEL|LI|A|SPAN|DIV|TD|I|B)$/.test(k.tagName) && seen(k) && k.innerText?.trim() && k.innerText.length < 60 && fits(box(k)) && onTop(k, box(k)));
            const tag = kids[0]?.tagName, set = kids.filter(k => k.tagName === tag && k.classList[0] === kids[0].classList[0]);
            if (set.length > 1 && (/BUTTON|LABEL/.test(tag) || set.some(k => k.matches('[role],[tabindex],[onclick]')) || /tile|cell|key|tab|chip|opt|letter|seg/i.test(set[0].className))) window.__sets.push(set);
        }
    }
    return {art: window.__art.map(e => ({name: label(e), of: label(e.parentElement), seen: e.checkVisibility({opacityProperty: true, visibilityProperty: true}), ...box(e)})), words: window.__words.map(e => ({name: label(e), text: e.textContent.trim().slice(0, 24) || 'icon, ' + (e.getAttribute('aria-label') || e.title), ...box(e)})), parts: window.__parts.map(e => ({name: label(e), of: label(e.parentElement), ...box(e)})), sets: window.__sets.map(s => ({of: label(s[0].parentElement), each: s.map(e => ({name: label(e), state: picked(e), press: /BUTTON|LABEL|^A$/.test(e.tagName), text: e.innerText.trim().replace(/\s+/g, ' ').slice(0, 18), style: [e, ...e.querySelectorAll(':scope > *')].slice(0, 4).map(style).join(), ...box(e)}))}))};
};

const TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.svg': 'image/svg+xml', '.wasm': 'application/wasm', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg'};
const server = createServer((q, r) => {
    const f = join(ROOT, decodeURIComponent(new URL(q.url, 'http://x').pathname));
    if (!f.startsWith(ROOT) || !existsSync(f) || !statSync(f).isFile()) { r.writeHead(404).end(); return; }
    r.writeHead(200, {'content-type': TYPES[extname(f)] || 'application/octet-stream'}).end(readFileSync(f));
});
await new Promise(go => server.listen(0, '127.0.0.1', go));
const base = `http://127.0.0.1:${server.address().port}/`;
const browser = await chromium.launch();
let bad = 0, i = 0;
await Promise.all(Array.from({length: Math.min(6, pages.length)}, async () => {
    while (i < pages.length) {
        const {id, url} = pages[i++], lines = new Set(), mode = {colorScheme: light ? 'light' : 'dark'};
        const ctx = await browser.newContext({viewport: {width: 1280, height: 800}, serviceWorkers: 'block', reducedMotion: 'reduce', ...mode});
        const p = await ctx.newPage();
        try {
            await p.route(u => !u.href.startsWith(base) && u.protocol.startsWith('http'), r => r.abort());
            const look = async when => {
                const lines = new Set();
                await p.emulateMedia({...mode, forcedColors: 'none'}); await p.waitForTimeout(60);
                const was = await p.evaluate(collect, false), before = decode(await p.screenshot());
                await p.emulateMedia({...mode, forcedColors: 'active'}); await p.waitForTimeout(150);
                await p.waitForFunction(() => !document.querySelector('script[src$="related.js"],script[src$="contrast.js"]') || document.documentElement.hasAttribute('data-contrast'), null, {timeout: 20000, polling: 100});
                await p.waitForTimeout(100);
                const now = await p.evaluate(collect, true), png = await p.screenshot(), after = decode(png);
                if (shots) writeFileSync(join(shots, id + (when ? '.start' : '') + '.png'), png);
                const gone = new Map();
                was.parts.forEach((a, k) => {
                    const b = now.parts[k];
                    if (Math.abs(a.x - b.x) > 6 || Math.abs(a.y - b.y) > 6 || b.w < 8 || b.h < 8 || spread(before, a) < 48 || spread(after, b) > 30) return;
                    const key = `${b.name} in ${b.of}`;
                    gone.set(key, (gone.get(key) || 0) + 1);
                });
                for (const [key, n] of gone) lines.add(`gone: ${key}${n > 1 ? ` (${n})` : ''}${when}`);
                was.words.forEach((a, k) => {
                    const b = now.words[k];
                    if (Math.abs(a.x - b.x) < 6 && Math.abs(a.y - b.y) < 6 && legible(before, core(a)) > 60 && legible(after, core(b)) < 30) lines.add(`words: "${a.text}", ${a.name}${when}`);
                });
                was.art.forEach((a, k) => {
                    const b = now.art[k], n = marks(before, a), m = marks(after, b);
                    if (b.seen && n > 12 && m < n * .8) lines.add(`faint: ${a.name} in ${a.of}, ${m} of ${n}${when}`);
                });
                was.sets.forEach((s, k) => {
                    const t = now.sets[k].each, c = s.each.map(e => fill(before, e)), d = t.map(e => fill(after, e));
                    const lost = c.findIndex((x, m) => m && (!s.each[0].press || s.each[m].state !== s.each[0].state) && far(x, c[0]) > 40 && far(d[m], d[0]) < 25 && t[m].style === t[0].style);
                    if (lost > 0) lines.add(`alike: "${t[0].text}" and "${t[lost].text}", ${t[0].name} in ${s.of}${when}`);
                });
                return lines;
            };
            // What moves of its own accord looks different a moment later: only what is found twice counts
            const round = async when => { const one = await look(when); if (one.size) { const two = await look(when); for (const l of one) if ([...two].some(t => t.split(/ \(|, \d/)[0] === l.split(/ \(|, \d/)[0])) lines.add(l); } };
            await p.goto(base + url, {waitUntil: 'load', timeout: 30000}); await p.addStyleTag({content: '* { transition: none !important }'}); await p.waitForTimeout(400); await round('');
            await p.emulateMedia({...mode, forcedColors: 'none'});
            const start = p.locator('button:visible, a[role=button]:visible, [role=button]:visible').filter({hasText: /^\W*(start|play|new game|begin|deal|go|easy|roll)\b/i}).first();
            if (url.startsWith('games') && await start.count()) { await start.click({timeout: 1000}).catch(() => {}); await p.waitForTimeout(900); await round(', after start'); }
        } catch (e) { lines.add('could not be looked at: ' + e.message.split('\n')[0]); }
        await ctx.close();
        const left = [...lines].filter(l => !MEANT[id]?.some(([m]) => l.includes(m)));
        if (left.length) { bad++; console.log(`FAIL ${id}\n    ${left.slice(0, 12).join('\n    ')}`); }
    }
}));
await browser.close(); server.close();
console.log(`\n${pages.length - bad} pages passed, ${bad} failed`);
process.exit(bad ? 1 : 0);
