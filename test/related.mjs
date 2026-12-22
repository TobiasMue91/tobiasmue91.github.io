#!/usr/bin/env node
// The suggestions under a tool and on a game's end screen: related.js, data/related.json, util/related.mjs.
//
//   node test/related.mjs                 # everything (rules, then the pages in Chromium)
//   node test/related.mjs rules           # the data only, no browser
//   node test/related.mjs wordle 2048     # named pages only
//   node test/related.mjs --shots=out/    # also save a picture of every end state, phone and desktop
//
// Promises: data/related.json is what util/related.mjs makes of today's catalogue; every entry is suggested
// somewhere and suggests two or three others. On a page: nothing of it is seen and nothing is fetched while a
// round runs; when the round is over (or under the tool) the links are there, inside the window's width, on top
// of nothing else and under nothing else; a tap in the first moment does nothing, a later one opens the page;
// without the network the element takes no space.
import {readFileSync, mkdirSync, existsSync} from 'fs';
import {createServer} from 'http';
import {spawnSync} from 'child_process';
import {createRequire} from 'module';
import {fileURLToPath} from 'url';
import {dirname, join, extname} from 'path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2), only = args.filter(a => !a.startsWith('--'));
const shots = (args.find(a => a.startsWith('--shots=')) || '').slice(8);
let passed = 0, failed = 0;
const ok = (cond, what, detail = '') => { if (cond) passed++; else { failed++; console.log('  FAIL  ' + what + (detail ? '\n          ' + detail : '')); } };

// ---------- the data ----------
const data = JSON.parse(readFileSync(join(ROOT, 'data/related.json'), 'utf8'));
const entries = ['games', 'tools'].flatMap(f => JSON.parse(readFileSync(join(ROOT, `data/${f}.json`), 'utf8')));
if (!only.length || only.includes('rules')) {
    const r = spawnSync('node', [join(ROOT, 'util/related.mjs'), '--check'], {encoding: 'utf8'});
    ok(r.status === 0, 'data/related.json is up to date', (r.stdout + r.stderr).trim());
    const suggested = new Set(Object.values(data).flatMap(d => d[3]));
    for (const e of entries) {
        const k = e.url.replace(/\.html$/, ''), d = data[k];
        ok(d && d[3].length >= 2 && d[3].length <= 3 && !d[3].includes(k) && new Set(d[3]).size === d[3].length, k + ' suggests two or three others');
        ok(suggested.has(k), k + ' is suggested somewhere');
        for (const to of d ? d[3] : []) ok(existsSync(join(ROOT, to + '.html')), `${k} -> ${to} exists`);
    }
}

// ---------- the pages: how to get each to the end of a round ----------
const until = (p, f, arg) => p.waitForFunction(f, arg, {timeout: 25000});
const GAMES = {
    '2048': async p => {
        await p.evaluate(() => { for (let i = 0; i < 9000 && !__g2048.game.over; i++) __g2048.tryMove(['left', 'down', 'right', 'up'][i % 4]); });
        await until(p, () => document.querySelector('.veil.show'));
    },
    color_flood: async p => {
        for (let i = 0; i < 40 && await p.evaluate(() => document.getElementById('card').hidden); i++) {
            const inks = p.locator('.sw:not(.off):not(.cur)');
            if (await p.evaluate(() => !document.getElementById('app').dataset.over)) await inks.nth(i % 2).click({timeout: 1500}).catch(() => {});
            await p.waitForTimeout(350);
        }
        await until(p, () => !document.getElementById('card').hidden);
    },
    family_feud: async p => {
        // the last round of a game against the house, reading the answers off the board
        await p.locator('#bSolo, .go:visible, .big:visible').first().click();
        await p.evaluate(() => { const s = __feud.S; s.rounds[3] = s.rounds[0]; s.r = 3; });
        for (let i = 0; i < 60 && await p.evaluate(() => document.getElementById('end').hidden); i++) {
            await p.evaluate(() => {
                const next = document.getElementById('nextB'), inp = document.getElementById('inp');
                if (next && !next.hidden) return next.click();
                if (inp && inp.offsetParent) { inp.value = __feud.S.rounds[3].a[window.__n = ((window.__n ?? -1) + 1) % __feud.S.rounds[3].a.length].name; (inp.form || inp.closest('form')).requestSubmit(); }
            });
            await p.waitForTimeout(400);
        }
        await until(p, () => !document.getElementById('end').hidden);
    },
    number_guess: async p => {
        await p.click('#free');
        for (let i = 0; i < 40 && !await p.evaluate(() => document.querySelector('.door.ended .sheet.show')); i++) {
            await p.evaluate(() => { const t = document.getElementById('try'); if (!t.disabled && !document.querySelector('.door.ended')) t.click(); });
            await p.waitForTimeout(500);
        }
        await until(p, () => document.querySelector('.door.ended .sheet.show'));
    },
    flappy_bird: async p => {
        await p.mouse.click(180, 280);
        await until(p, () => document.querySelector('#card.show'));
    },
    wordle: async p => {
        for (const w of ['CRANE', 'MOIST', 'BULKY', 'FADED', 'GHOST', 'WHIPS']) {
            const rows = () => p.evaluate(() => ((JSON.parse(localStorage.getItem('proof.v1') || '{}').daily || {}).rows || []).length);
            for (const before = await rows(); await rows() === before && await p.evaluate(() => document.getElementById('stats').hidden);) {
                for (let i = 0; i < 5; i++) await p.keyboard.press('Backspace');      // letters are dropped while a row still turns
                await p.keyboard.type(w); await p.keyboard.press('Enter'); await p.waitForTimeout(500);
            }
        }
        await until(p, () => !document.getElementById('stats').hidden);
    }
};
// every tool page that has the element; a few are looked at in all three windows, the rest on a phone and a desktop
const FULL = ['animal_size_comparison', 'opposite_finder', 'paste_to_download', 'fractal_viewer_3d'];
const TOOLS = entries.filter(e => e.url.startsWith('tools/') && readFileSync(join(ROOT, e.url), 'utf8').includes('<related-pages')).map(e => e.url.slice(6, -5));
const OPEN = {fractal_viewer_3d: async p => {
    await p.evaluate(() => document.getElementById('helpModal').classList.add('show')); await p.locator('#helpModal related-pages').waitFor();
}};

const TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png'};
const VIEWS = {phone: {viewport: {width: 390, height: 844}, isMobile: true, hasTouch: true}, small: {viewport: {width: 360, height: 640}, isMobile: true, hasTouch: true}, desktop: {viewport: {width: 1280, height: 800}}};

async function pages() {
    let chromium;
    try { ({chromium} = createRequire(import.meta.url)('playwright')); } catch (e) { console.log('  skipped: Playwright is not installed'); return; }
    if (shots) mkdirSync(shots, {recursive: true});
    const server = createServer((q, s) => {
        const f = join(ROOT, decodeURIComponent(new URL(q.url, 'http://x').pathname));
        if (!f.startsWith(ROOT) || !extname(f) || !existsSync(f)) { s.writeHead(404); return s.end(); }
        s.writeHead(200, {'content-type': TYPES[extname(f)] || 'application/octet-stream'}); s.end(readFileSync(f));
    }).listen(0);
    const base = `http://localhost:${server.address().port}/`;
    const browser = await chromium.launch();
    const jobs = [...Object.keys(GAMES).map(id => ['games', id]), ...TOOLS.map(id => ['tools', id])]
        .filter(([, id]) => !only.length || only.includes(id)).flatMap(j => Object.keys(VIEWS).map(v => [...j, v]))
        .filter(([dir, id, v]) => dir === 'games' || FULL.includes(id) || only.length || v !== 'small');
    const worker = async () => {
        for (let job = jobs.shift(); job; job = jobs.shift()) {
            const [dir, id, view] = job, what = `${id} (${view})`;
            const ctx = await browser.newContext({...VIEWS[view], ...(id === 'family_feud' && {reducedMotion: 'reduce'}), deviceScaleFactor: shots ? 2 : 1});
            const p = await ctx.newPage(), errors = [];
            p.setDefaultTimeout(25000);
            let fetched = 0;
            p.on('pageerror', e => errors.push(e.message));
            p.on('request', r => { if (r.url().endsWith('related.json')) fetched++; });
            try {
                await p.goto(base + `${dir}/${id}.html`, {waitUntil: 'load'});
                await p.waitForTimeout(700);
                if (dir === 'games') {
                    ok(!fetched && !await p.evaluate(() => [...document.querySelectorAll('related-pages')].some(e => e.offsetParent)), what + ': nothing of it before the round is over');
                    // looks every frame, so the moment the links appear is not missed
                    await p.evaluate(() => { (function look() {
                        const n = [...document.querySelectorAll('related-pages')].map(e => e.shadowRoot && e.shadowRoot.querySelector('nav')).find(n => n && n.querySelector('a'));
                        if (n) window.__early = getComputedStyle(n).pointerEvents; else requestAnimationFrame(look);
                    })(); });
                    await GAMES[id](p);
                    ok(await p.evaluate(() => !!document.querySelector('related-pages:not([hidden])')), what + ': the end screen has its slot');
                } else if (OPEN[id]) await OPEN[id](p);
                const el = p.locator('related-pages:visible').last();
                await el.evaluate(e => e.scrollIntoView({block: 'center', behavior: 'instant'}));
                await p.waitForTimeout(1300);
                if (dir === 'games') { const early = await p.evaluate(() => window.__early); ok(early === 'none', what + ': the links wait a moment before they can be tapped', early); }
                if (shots) await p.screenshot({path: join(shots, `${id}_${view}.png`)});
                const last = el.locator('li a').last();
                await last.scrollIntoViewIfNeeded();
                const r = await el.evaluate(e => {
                    const out = [], w = document.documentElement.clientWidth;
                    for (const a of e.shadowRoot.querySelectorAll('a')) {
                        if (!a.offsetParent) continue;
                        a.scrollIntoView({block: 'center', behavior: 'instant'}); // clear of a bar pinned to the bottom, if the page leaves room for it
                        const b = a.getBoundingClientRect();
                        if (b.left < 0 || b.right > w + 1) out.push('outside the window: ' + a.textContent);
                        const hit = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
                        if (hit !== e) out.push('covered by ' + (hit && hit.outerHTML.slice(0, 80)) + ': ' + a.textContent);
                        if (a.scrollWidth > a.clientWidth + 1 && a.closest('li')) out.push('text runs over: ' + a.textContent);
                    }
                    return {out, n: e.shadowRoot.querySelectorAll('li').length};
                });
                ok(r.n >= 2 && r.n <= 3, what + ': two or three suggestions', String(r.n));
                ok(!r.out.length, what + ': every link is in the window and on top', r.out.join('\n          '));
                await p.mouse.move(150, 300); await p.mouse.wheel(300, 0); await p.waitForTimeout(120);
                ok(!await p.evaluate(() => scrollX), what + ': no sideways scrolling');
                await last.scrollIntoViewIfNeeded();
                await Promise.all([p.waitForURL(u => !u.pathname.includes(id), {timeout: 20000, waitUntil: 'commit'}), last.click()]);
                ok(true, what);
                if (view === 'phone') {
                    // the same page without the file: no gap, no error
                    const alone = await browser.newContext({...VIEWS[view], serviceWorkers: 'block'}), q = await alone.newPage(); // a worker would fetch past the block
                    await q.route('**/related.json', x => x.abort());
                    await q.goto(base + `${dir}/${id}.html`, {waitUntil: 'load'});
                    if (dir === 'tools') {
                        if (OPEN[id]) await OPEN[id](q);
                        await q.evaluate(() => [...document.querySelectorAll('related-pages')].at(-1).scrollIntoView());
                        await until(q, () => { const e = [...document.querySelectorAll('related-pages')].at(-1); return e.hidden && !e.offsetHeight; }).then(() => ok(true, what), () => ok(false, what + ': no space without the network'));
                    }
                    await alone.close();
                }
            } catch (e) { ok(false, what + ' ran', String(e.message || e).split('\n').slice(0, 4).join(' ')); }
            ok(!errors.length, what + ': no script errors', errors.join(' | '));
            await ctx.close();
        }
    };
    await Promise.all([worker(), worker(), worker(), worker()]);
    await browser.close();
    server.close();
}
if (!only.length || only.some(a => a !== 'rules')) await pages();
console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
