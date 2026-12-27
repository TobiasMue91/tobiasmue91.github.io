// Phones: every button and field on the screen can be got at, held upright and held sideways.
//   node test/reach.mjs                    # every page of the catalogue
//   node test/reach.mjs hangman icy_tower  # named pages only
//   node test/reach.mjs --part 1/2         # every second page, to run two halves side by side
//
// A page that sets overflow:hidden and is a little too tall or too wide has controls outside the screen that no finger
// can scroll to, and nothing shows it: the document is exactly as wide as the screen. Icy Tower had no start button and
// Hangman no letters on a phone held sideways, and Drawing for Kids had no way to save on one held upright.
// Promises: on a small phone with the browser's bars showing (375 x 553, 667 x 331 turned over, and 844 x 340 for a long one) every visible control of the
// first screen, and in games of the screen behind the start button, is on the screen or can be scrolled to by hand.
// 100vh is not what is in sight: browsers on phones count it with their bars slid away, and a page that does not scroll never
// makes them slide. The PDF Editor, sized 100vh, had its whole row of tools under Safari's bar, and no window here showed it, as
// a headless one has no bars. So pages are served with every vh as long as it is on such a phone; svh, dvh and % stay as they are.
// Boxes over the page (dialogs, fixed panels), closed ones as well, may not be let grow taller than what is in sight.
// Not looked at: drawers and sheets parked outside on purpose, what lies under a full-screen layer, and later screens.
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
    .filter(e => !args.length || args.includes(e.id)).map(e => e.url).filter((u, i) => i % parts === part - 1);

const TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.svg': 'image/svg+xml'};
// 82 px of bars on a phone held upright, 44 on one held sideways
const barred = html => html.replace(/(?<![\w.#$-])(-?\d*\.?\d+)l?vh\b/g, 'calc(var(--bars-away) * $1)')
    .replace(/<head[^>]*>/i, '$&<style>:root { --bars-away: calc(1vh + .82px) } @media (orientation: landscape) { :root { --bars-away: calc(1vh + .44px) } }</style>');
const server = createServer((q, r) => {
    const f = join(ROOT, decodeURIComponent(new URL(q.url, 'http://x').pathname));
    if (!f.startsWith(ROOT) || !existsSync(f) || !statSync(f).isFile()) { r.writeHead(404).end(); return; }
    const body = extname(f) === '.html' ? barred(readFileSync(f, 'utf8')) : readFileSync(f);
    r.writeHead(200, {'content-type': TYPES[extname(f)] || 'application/octet-stream'}).end(body);
});
await new Promise(go => server.listen(0, '127.0.0.1', go));
const base = `http://127.0.0.1:${server.address().port}/`;

// Runs in the page: the controls that are neither on the screen nor within reach of a scrolling finger
const look = () => {
    const root = document.documentElement, body = document.body, W = innerWidth, H = innerHeight, out = [];
    const css = e => getComputedStyle(e), rolls = v => /auto|scroll/.test(v), stops = v => /hidden|clip/.test(v);
    // The window takes its overflow from <html>, or from <body> when <html> has none
    const own = css(root).overflowX !== 'visible' || css(root).overflowY !== 'visible', win = css(own ? root : body);
    const still = [root, body].some(e => /none/.test(css(e).touchAction));
    const boxOf = e => { const q = e.getBoundingClientRect(); return {l: q.left, r: q.right, t: q.top, b: q.bottom}; };
    const holds = s => s.transform !== 'none' || s.translate !== 'none' || s.filter !== 'none' || /paint|layout|strict|content/.test(s.contain);
    // One axis: a box seen through a scroller comes to rest inside it, if it lies within what the scroller can show
    const bring = (lo, hi, from, to, before, after) => {
        if (lo >= from - 1 && hi <= to + 1) return [lo, hi];
        if (lo < from - before - 1 || hi > to + after + 1) return null;
        return [from, Math.min(to, from + hi - lo)];
    };
    const reach = e => {
        const q = boxOf(e), size = {x: q.r - q.l, y: q.b - q.t};
        let fixed = false, wait = false; // wait: absolutely placed, so only a positioned ancestor holds it
        for (let a = e; a && a !== root; a = a.parentElement) {
            const s = css(a);
            if (a !== e) {
                if (fixed && !holds(s)) continue;
                if (wait && s.position === 'static' && !holds(s)) continue;
                if (fixed) fixed = false;
                wait = false;
                if (a !== body || own) {
                    const c = a.getBoundingClientRect(), hand = !/none/.test(s.touchAction);
                    for (const [k, lo, hi, o, more, pos] of [['x', 'l', 'r', s.overflowX, a.scrollWidth - a.clientWidth, a.scrollLeft], ['y', 't', 'b', s.overflowY, a.scrollHeight - a.clientHeight, a.scrollTop]]) {
                        if (o === 'visible') continue;
                        const from = k === 'x' ? c.left + a.clientLeft : c.top + a.clientTop, to = from + (k === 'x' ? a.clientWidth : a.clientHeight);
                        const can = rolls(o) && hand && more > 1, got = bring(q[lo], q[hi], from, to, can ? pos : 0, can ? more - pos : 0);
                        if (got) [q[lo], q[hi]] = got;
                        // Cut by a box that is itself on the screen: a closed fold, a carousel or an editor's hidden field, unless that box is the page
                        else if ((k === 'x' ? to - from < W * .9 : to - from < H * .9)) return true;
                    }
                }
            }
            if (s.position === 'fixed') fixed = true;
            else if (s.position === 'absolute') wait = true;
        }
        const roll = !fixed && !still, d = document.scrollingElement;
        const x = roll && !stops(win.overflowX), y = roll && !stops(win.overflowY);
        const gx = bring(q.l, q.r, 0, W, x ? scrollX : 0, x ? d.scrollWidth - W - scrollX : 0);
        const gy = bring(q.t, q.b, 0, H, y ? scrollY : 0, y ? d.scrollHeight - H - scrollY : 0);
        const part = (lo, hi, max) => (Math.min(hi, max) - Math.max(lo, 0));
        return (gx || part(q.l, q.r, W) > size.x * .6) && (gy || part(q.t, q.b, H) > size.y * .6);
    };
    // Under a layer over the whole screen (a menu, a test in progress) nothing can be tapped anyway
    let top = document.elementFromPoint(W / 2, H / 2), layer = null;
    for (; top && top !== body && top !== root; top = top.parentElement) {
        const q = top.getBoundingClientRect();
        if (css(top).position === 'fixed' && q.width >= W * .95 && q.height >= H * .95) layer = top;
    }
    // A drawer or sheet waiting outside or behind the toolbar, a link for keyboards that comes in when it has the focus
    const parked = e => {
        for (let a = e; a && a !== body; a = a.parentElement) {
            const s = css(a), q = a.getBoundingClientRect(), placed = /fixed|absolute/.test(s.position) || s.transform !== 'none' || s.translate !== 'none', outside = q.right <= 1 || q.left >= W - 1 || q.bottom <= 1 || q.top >= H - 1;
            if (+s.opacity < .05 || a.inert || a.getAttribute('aria-hidden') === 'true') return true;
            if (outside && placed) return true;
            if (placed && q.bottom > H && q.top > H / 2) { const o = document.elementFromPoint(Math.max(1, Math.min(W - 1, (q.left + q.right) / 2)), Math.min(H - 1, (q.top + H) / 2)); if (o && !a.contains(o) && !o.contains(a)) return true; }
        }
        return false;
    };
    for (const e of document.querySelectorAll('button,a[href],input:not([type=hidden]):not([type=file]),select,textarea,[role=button],[onclick]')) {
        const q = e.getBoundingClientRect(), s = css(e);
        if (q.width < 8 || q.height < 8 || s.visibility !== 'visible' || s.pointerEvents === 'none' || !e.checkVisibility() || layer && !layer.contains(e) || parked(e) || reach(e)) continue;
        out.push((e.id || e.getAttribute('aria-label') || e.innerText || e.className || e.tagName).toString().trim().replace(/\s+/g, ' ').slice(0, 24));
    }
    return out;
};
// Runs in the page: boxes over it, open or not, that may grow taller than the screen, so that their last line stays below it
const tall = () => [...document.querySelectorAll('body *')].filter(e => {
    const s = getComputedStyle(e), high = v => /px$/.test(v) && parseFloat(v) > innerHeight + 1;
    if (!high(s.maxHeight) && !(s.position === 'fixed' && s.pointerEvents !== 'none' && /auto|scroll/.test(s.overflowY) && high(s.height))) return false;
    if (!/auto|scroll/.test(s.overflowY) && e.tagName !== 'DIALOG') return false;
    for (let a = e; a && a !== document.body; a = a.parentElement) if (a.tagName === 'DIALOG' || getComputedStyle(a).position === 'fixed') return true;
    return false;
}).map(e => (e.id || e.className || e.tagName).toString().slice(0, 24));
// checkVisibility: what lies in a closed <details> has a box all the same
// Runs in the page: into the game, by the button that says so
const start = () => {
    const onTop = e => { // what a finger would hit, after scrolling to it
        e.scrollIntoView({block: 'center'});
        const q = e.getBoundingClientRect(), o = document.elementFromPoint((q.left + q.right) / 2, (q.top + q.bottom) / 2);
        return !!o && (e.contains(o) || o.contains(e));
    };
    const b = [...document.querySelectorAll('button,[role=button]')].find(e => e.checkVisibility({opacityProperty: true, visibilityProperty: true})
        && /^\W*(play|start|new game|begin|tee off|strike|enter|go\b|let.s|deal|drive|quick|drop|barfly|apprentice|easy)/i.test(e.innerText || e.getAttribute('aria-label') || '') && onTop(e));
    if (b) b.click();
    return !!b;
};

let failed = 0, next = 0, started = 0;
const fail = s => { failed++; console.error('FAIL ' + s); };
const UP = {width: 375, height: 553}, SIDE = {width: 667, height: 331}, LONG = {width: 844, height: 340};
const browser = await chromium.launch();
await Promise.all(Array.from({length: 4}, async () => {
    while (next < pages.length) {
        const url = pages[next++];
        const ctx = await browser.newContext({viewport: UP, isMobile: true, hasTouch: true, serviceWorkers: 'block'});
        await ctx.route(u => u.hostname !== '127.0.0.1', r => r.abort());
        try {
            const p = await ctx.newPage();
            await p.addInitScript(() => { Element.prototype.requestFullscreen = async () => {}; }); // a full screen cannot be turned here
            p.on('dialog', d => d.dismiss().catch(() => {}));
            const boxes = new Set();
            // A control on its way in is not lost: what is out of reach has to stay there
            const check = async where => {
                await p.waitForTimeout(250);
                let lost = await p.evaluate(look);
                for (let i = 0; i < 2 && lost.length; i++) { await p.waitForTimeout(600); const again = await p.evaluate(look); lost = lost.filter(x => again.includes(x)); }
                let high = await p.evaluate(tall); // just after a turn a closed box may still have the old measure
                if (high.length) { await p.waitForTimeout(600); const again = await p.evaluate(tall); high = high.filter(x => again.includes(x)); }
                for (const box of high) if (!boxes.has(box)) { boxes.add(box); fail(`${url}, ${where}: may grow taller than the screen: ${box}`); }
                if (lost.length) fail(`${url}, ${where}: out of reach: ${lost.slice(0, 5).join(' | ')}${lost.length > 5 ? ` and ${lost.length - 5} more` : ''}`);
            };
            await p.goto(base + url, {waitUntil: 'domcontentloaded', timeout: 30000});
            await check('upright');
            await p.setViewportSize(SIDE);
            await check('sideways');
            await p.setViewportSize(LONG);
            await check('sideways, a long phone');
            await p.setViewportSize(SIDE);
            if (url.startsWith('games/') && await p.evaluate(start)) {
                started++;
                await check('sideways, in the game');
                await p.setViewportSize(UP);
                await check('upright, in the game');
            }
        } catch (e) { fail(`${url}: ${e.message.split('\n')[0]}`); }
        await ctx.close();
    }
}));
await browser.close();
server.close();
console.log(`${pages.length} pages, ${started} games started, ${failed} failed`);
process.exit(failed ? 1 : 0);
