#!/usr/bin/env node
// Browser suite for games/cul_de_slash.html: the real page in headless Chromium. test/cul_de_slash.mjs checks the rules in Node;
// this one checks what only the page can get wrong. Needs cdn.jsdelivr.net for three.js.
//
//   npm run test:slash-browser                     # everything (about two minutes)
//   node test/cul_de_slash_browser.mjs reload book # named suites only
//
//   first   - desktop, phone and a phone held sideways: "Go outside", then a strike, a parry, a step and a walk through the real controls
//             (mouse and keys, or both thumbs, the left one's short flick included); every round button lies free under a finger; Ctrl+D and Alt+Left are left to the browser.
//   lesson  - the first minutes with the real controls, mouse and thumbs: walk up to the straw knight, strike, strike from above, step aside, parry, strike
//             back; nobody else wakes meanwhile, the blow waits for whoever needs longer, two stars are the prize; left and opened again it goes on; it can be skipped.
//   escape  - Escape opens the pause menu and the next one closes it, once each, also where the browser lets go of the mouse with the same key; and the
//             music keeps its tempo in the street, in a fight and with a menu open.
//   reload  - the page is left and opened again in the middle of a fight with a great foe, half way up the giant, before the last blow
//             and after the ending; each time the summer goes on at the same place, with the same wounds.
//   book    - a star buys a drawing by mouse and by thumb, the picture keeps it after a reload, the bought move is there; the pause menu's
//             "New summer" asks before it throws the old one away.
//   set     - the sliders in the pause menu change the sound, the look and the view and are kept; figures and bars appear over a foe that
//             was hit and stay away when they are off; a scratch lies on what was struck, never in the air beside a thin post.
//   picture - slow frames make the picture coarser, quick ones bring the fine one back.
//   summer  - a bot (test/cul_de_slash_bot.cjs) plays a whole summer and every event runs through the page's own eyes, ears and
//             signs without an error; then the second summer starts.
import {createServer} from 'http';
import {readFileSync, existsSync, statSync} from 'fs';
import {fileURLToPath} from 'url';
import {dirname, join, extname} from 'path';
import {createRequire} from 'module';
import {execSync} from 'child_process';

const HERE = dirname(fileURLToPath(import.meta.url)), ROOT = join(HERE, '..'), want = process.argv.slice(2), run = s => !want.length || want.includes(s);
let fails = 0; const ok = (c, m, more = '') => { if (!c) fails++; console.log((c ? 'ok    ' : 'FAIL  ') + m + (more !== '' ? `  (${more})` : '')); };
let chromium;
try { ({chromium} = await import('playwright')); } catch { try { ({chromium} = createRequire(join(execSync('npm root -g').toString().trim(), 'x'))('playwright')); } catch { console.log('skipped: playwright is not installed'); process.exit(0); } }
const TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.webp': 'image/webp'};
const server = createServer((q, r) => { const f = join(ROOT, decodeURIComponent(q.url.split('?')[0])); if (!f.startsWith(ROOT) || !existsSync(f) || !statSync(f).isFile()) return r.writeHead(404).end(); r.writeHead(200, {'content-type': TYPES[extname(f)] || 'application/octet-stream'}); r.end(readFileSync(f)); });
await new Promise(r => server.listen(0, '127.0.0.1', r));
const URL_ = `http://127.0.0.1:${server.address().port}/games/cul_de_slash.html`;
const browser = await chromium.launch({args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']});
const SIZES = {desktop: [960, 540, false], phone: [390, 844, true], sideways: [844, 390, true]};

async function open(name) {
    const [width, height, touch] = SIZES[name], ctx = await browser.newContext({viewport: {width, height}, hasTouch: touch, isMobile: touch}), page = await ctx.newPage();
    page.on('pageerror', e => ok(false, `${name}: no error`, e.message)); page.on('console', m => { if (m.type() === 'error' && !/404|Failed to load/.test(m.text())) ok(false, `${name}: no console error`, m.text().slice(0, 160)); });
    await page.goto(URL_); await ready(page); page.touch = touch; page.name_ = name; return page;
}
// the suite turns the clock by hand (HOLD), so that a slow machine sees the same game as a quick one
const ready = async page => { await page.waitForFunction(() => window.K && K.G && document.querySelector('#go').checkVisibility(), null, {timeout: 60000}); await page.evaluate(() => { window.HOLD = 1; K.V.free = true; }); await page.waitForTimeout(60); };
const press = (page, sel) => page.touch ? page.tap(sel) : page.click(sel);
const frames = (page, k) => page.evaluate(k => { for (let i = 0; i < k; i++) K.frame(1 / 60); }, k);
const state = page => page.evaluate(() => { const G = K.G, S = G.S, f = G.foes.find(f => KG(f)); function KG(f) { return K.KIND[f.k].great && f.awake; } return {x: +G.p.x.toFixed(1), z: +G.p.z.toFixed(1), hp: G.p.hp, climb: !!G.p.climb, wa: Math.round(G.p.wa || 0), im: S.im, courage: S.courage, nodes: Object.keys(S.nodes).length, end: !!S.end, foe: f ? f.k + ' ' + Math.round(f.hp) + ' ' + f.ph : ''}; });
async function again(page) { await page.evaluate(() => { K.save(); dispatchEvent(new Event('pagehide')); }); await page.reload(); await ready(page); await press(page, '#go'); await frames(page, 2); }

if (run('first')) for (const name of Object.keys(SIZES)) {
    const page = await open(name); await press(page, '#go'); await frames(page, 30);
    ok(await page.evaluate(() => K.V.on && document.querySelector('#title').hidden), `${name}: one press and the street is there`);
    const z = await page.evaluate(() => K.G.p.z), seen = () => page.evaluate(() => { const r = window.tl || {}; window.tl = {}; return r; });
    await page.evaluate(() => { window.tl = {}; for (const k of ['swing', 'step', 'parryup']) { const o = K.ON[k]; K.ON[k] = e => { tl[k] = 1; o && o(e); }; } const g = K.G, a = g.input || null; });
    if (page.touch) {
        const free = await page.evaluate(() => ['bParry', 'bStep', 'bSwap', 'bEye', 'bBook', 'bPause'].map(id => { const e = document.getElementById(id), r = e.getBoundingClientRect(); if (!r.width || !e.checkVisibility()) return ''; const t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return e.contains(t) && r.width >= 40 && r.height >= 40 ? '' : `${id} ${Math.round(r.width)}x${Math.round(r.height)} under ${t && t.id}`; }).filter(Boolean));
        ok(!free.length, `${name}: every button lies free and fits a finger`, free.join(', '));
        const cdp = await page.context().newCDPSession(page), W = SIZES[name][0], H = SIZES[name][1], touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', {type, touchPoints: pts.map(([x, y, id]) => ({x, y, id}))});
        await touch('touchStart', [[W * .2, H * .7, 1]]); await touch('touchMove', [[W * .2, H * .7 - 50, 1]]); await frames(page, 40); await touch('touchEnd', []);
        const z2 = await page.evaluate(() => K.G.p.z); ok(Math.abs(z2 - z) > .5, `${name}: the left thumb walks`, (z2 - z).toFixed(1));
        await touch('touchStart', [[W * .75, H * .45, 2]]); await touch('touchMove', [[W * .75 - 45, H * .45, 2]]); await touch('touchMove', [[W * .75 - 100, H * .45, 2]]); await touch('touchEnd', []); await frames(page, 3);
        ok((await seen()).swing, `${name}: a flick strikes`); await frames(page, 60);
        await page.tap('#bStep'); await frames(page, 3); ok((await seen()).step, `${name}: the step button steps`); await frames(page, 60);
        { /* a slow machine must not turn a flick into a walk: the page reads the events' own times */ const x = await page.evaluate(() => { const c = document.querySelector('#gl'), W = innerWidth, H = innerHeight, x0 = K.G.p.x, ev = (type, x, t) => { const e = new PointerEvent(type, {pointerId: 9, pointerType: 'touch', clientX: x, clientY: H * .7, bubbles: true}); Object.defineProperty(e, 'timeStamp', {value: t}); c.dispatchEvent(e); }; const cap = c.setPointerCapture; c.setPointerCapture = () => { }; K.G.p.hp = 8; K.V.yaw = 0; const go = ms => { const x0 = K.G.p.x; ev('pointerdown', W * .2, 1000); ev('pointermove', W * .2 - 50, 1000 + ms / 2); ev('pointerup', W * .2 - 50, 1000 + ms); for (let i = 0; i < 20; i++) K.frame(1 / 60); return K.G.p.x - x0; }; const quick = go(120); for (let i = 0; i < 60; i++) K.frame(1 / 60); const slow = go(600); c.setPointerCapture = cap; return [quick, slow]; });
            ok(x[0] < -1 && Math.abs(x[1]) < .5, `${name}: a short flick of the left thumb jumps that way, a long one does not`, x.map(v => v.toFixed(1)).join(', ')); await seen(); await frames(page, 60); }
        await page.tap('#bParry'); await frames(page, 1); ok(await page.evaluate(() => K.G.t - K.G.p.par < .5), `${name}: the parry button parries`);
    } else {
        await page.keyboard.down('w'); await frames(page, 40); await page.keyboard.up('w'); const z2 = await page.evaluate(() => K.G.p.z); ok(Math.abs(z2 - z) > .5, `${name}: W walks`, (z2 - z).toFixed(1));
        await page.mouse.move(480, 200); await page.mouse.down(); await page.mouse.up(); await frames(page, 3); ok((await seen()).swing, `${name}: a click strikes`); await frames(page, 60);
        await page.keyboard.press('Space'); await frames(page, 3); ok((await seen()).step, `${name}: Space steps aside`); await frames(page, 60);
        await page.mouse.down({button: 'right'}); await frames(page, 1); ok(await page.evaluate(() => K.G.t - K.G.p.par < .5), `${name}: the right button parries`); await page.mouse.up({button: 'right'});
        ok(await page.evaluate(() => [['KeyD', 'd', {ctrlKey: true}], ['ArrowLeft', 'ArrowLeft', {altKey: true}]].every(([code, key, m]) => dispatchEvent(new KeyboardEvent('keydown', {code, key, ...m, cancelable: true, bubbles: true})))), `${name}: Ctrl+D and Alt+Left stay the browser's`);
    }
    await page.context().close();
}

if (run('lesson')) for (const name of ['desktop', 'phone']) {
    const page = await open(name); await press(page, '#go'); await frames(page, 30); const at = () => page.evaluate(() => K.Le.s), [W, H] = SIZES[name], cdp = page.touch && await page.context().newCDPSession(page), touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', {type, touchPoints: pts.map(([x, y, id]) => ({x, y, id}))});
    const flick = async (dx, dy) => { if (page.touch) { await touch('touchStart', [[W * .7, H * .5, 2]]); await touch('touchMove', [[W * .7 + dx * .4, H * .5 + dy * .4, 2]]); await touch('touchMove', [[W * .7 + dx, H * .5 + dy, 2]]); await touch('touchEnd', []); } else { await page.mouse.move(W / 2, H / 2); await page.mouse.move(W / 2 + dx, H / 2 + dy); await page.mouse.down(); await page.mouse.up(); } await frames(page, 45); };
    const walk = async () => { const go = () => page.evaluate(() => { for (let i = 0; i < 400 && K.G.dist(K.Le.f) > 2.5; i++) K.frame(1 / 60); }); if (page.touch) { await touch('touchStart', [[W * .2, H * .7, 1]]); await touch('touchMove', [[W * .2, H * .7 - 50, 1]]); await go(); await touch('touchEnd', []); } else { await page.keyboard.down('w'); await go(); await page.keyboard.up('w'); } await frames(page, 2); };
    ok(await at() === 'walk', `${name}: a new summer begins with the straw knight`); await walk(); ok(await at() === 'strike', `${name}: walking up to it is the first step`); await flick(100, 0); await flick(-100, 0); ok(await at() === 'down', `${name}: two strikes the second`, await at()); await flick(0, 100); ok(await at() === 'step', `${name}: one from above the third`, await at());
    const wind = () => page.evaluate(() => { const f = K.Le.f; for (let i = 0; i < 900 && !(f.st === 'wind' && f.dur - f.t < .13); i++) K.frame(1 / 60); const t = f.t; for (let i = 0; i < 40; i++) K.frame(1 / 60); return [f.st, +(f.t - t).toFixed(3)]; });
    const w = await wind(); ok(w[0] === 'wind' && w[1] < .1, `${name}: the blow waits in the air`, String(w)); page.touch ? await page.tap('#bStep') : await page.keyboard.press('Space'); await frames(page, 50); ok(await at() === 'parry', `${name}: a step aside the fourth`, await at());
    await page.reload(); await ready(page); await press(page, '#go'); await frames(page, 5); ok(await at() === 'parry', `${name}: opened again it goes on there`, String(await at())); await page.evaluate(() => { K.G.p.z = 25; K.G.p.x = 0; }); const v = await wind(); ok(v[0] === 'wind', `${name}: it comes after whoever jumped away`, String(v)); page.touch ? await page.tap('#bParry') : await page.mouse.click(W / 2, H / 2, {button: 'right'}); await frames(page, 12); ok(await at() === 'now', `${name}: a parry the fifth`, await at());
    const hp = await page.evaluate(() => [K.G.stands[0].up, K.G.p.hp === K.G.max]); ok(!hp[0], `${name}: nobody else woke up`); await flick(100, 0); ok(await at() === null && (await state(page)).courage === 2, `${name}: and the strike back earns two stars`, `${(await state(page)).courage}`); await again(page); ok(await at() === null && (await state(page)).courage === 2, `${name}: once`);
    const q = await open(name); await press(q, '#go'); await frames(q, 5); await q.evaluate(() => document.querySelector('#bPause').click()); await press(q, '#pLes'); await frames(q, 5); ok(await q.evaluate(() => K.V.on && K.Le.s === null && K.G.S.courage === 2), `${name}: it can be skipped`); await q.context().close(); await page.context().close();
}

if (run('escape')) {
    const page = await open('desktop'); await press(page, '#go'); const scr = () => page.evaluate(() => K.V.scr), esc = (o = {}) => page.evaluate(o => { dispatchEvent(new KeyboardEvent('keydown', {code: 'Escape', key: 'Escape', bubbles: true, ...o})); }, o), wait = ms => page.waitForTimeout(ms); await wait(500);
    await page.evaluate(() => { window.asked = 0; const c = document.querySelector('#gl'), r = c.requestPointerLock.bind(c); c.requestPointerLock = (...a) => { asked++; return r(...a); }; });
    await esc(); await wait(60); ok(await scr() === 'pause', 'Escape opens the menu'); await esc({repeat: true}); await wait(400); await esc({repeat: true}); ok(await scr() === 'pause', 'holding it changes nothing'); await esc(); await wait(500); ok(await scr() === 'play' && await page.evaluate(() => asked) === 0, 'the next one closes it and does not ask for the mouse', `asked ${await page.evaluate(() => asked)} times`);
    await page.mouse.move(300, 300); const y0 = await page.evaluate(() => K.V.yaw); await page.mouse.move(380, 300); ok(await page.evaluate(() => K.V.yaw) !== y0, 'the view follows the free mouse'); await page.mouse.down(); await page.mouse.up(); ok(await page.evaluate(() => asked) === 1, 'and the next click takes it again'); await page.waitForFunction(() => K.V.locked, null, {timeout: 5000}).catch(() => {});
    await page.evaluate(() => { document.exitPointerLock(); }); await page.waitForFunction(() => K.V.scr === 'pause', null, {timeout: 3000}).catch(() => {}); await esc(); await wait(450); ok(await scr() === 'pause', 'where the browser lets go of the mouse with the same key the menu stays open', await scr()); await esc(); await wait(60); ok(await scr() === 'play', 'and closes with the next');
    const tempo = f => page.evaluate(async f => { const G = K.G; Object.defineProperty(G, 'fighting', {configurable: true, get: () => f, set() { }}); K.frame(1 / 60); const t = K.Mus.t, i = K.Mus.i, e = performance.now() + 700; while (performance.now() < e) { K.Mus.run(); await new Promise(r => setTimeout(r, 30)); } return K.Mus.i > i ? (K.Mus.t - t) / (K.Mus.i - i) : 0; }, f);
    const T = [await tempo(false), await tempo(true)]; await esc(); T.push(await tempo(true), await tempo(false)); ok(T[0] > .1 && T.every(t => Math.abs(t - T[0]) < .002), 'the music keeps its tempo in the street, in a fight and behind the menu', T.map(t => t.toFixed(3)).join(' ')); await page.context().close();
}

if (run('reload')) for (const name of ['desktop', 'phone']) {
    const page = await open(name); await press(page, '#go'); await frames(page, 5);
    const at = async (what, set) => { await page.evaluate(set); await frames(page, 2); const a = await state(page); await again(page); const b = await state(page); const near = Math.abs(a.x - b.x) < .8 && Math.abs(a.z - b.z) < .8 && Math.abs(a.wa - b.wa) < 4; ok(near && ['climb', 'im', 'courage', 'nodes', 'end'].every(k => a[k] === b[k]) && a.foe === b.foe, `${name}: left and opened again ${what}`, near && a.foe === b.foe ? b.foe : JSON.stringify([a, b])); };
    await at('in the fight with the garage door', () => { const G = K.G; G.S.im = 2; G.S.courage = 7; G.p.x = -40; G.p.z = 24; const f = G.foes.find(f => f.k === 'garage'); f.awake = true; f.hp = 200; });
    await at('half way up the giant', () => { const G = K.G; G.S.im = 5; for (const f of G.foes) if (f.k === 'garage') f.awake = false; const f = G.foes.find(f => f.k === 'giant'); f.ph = 1; f.awake = true; f.hp = 184; for (const w of ['wing0', 'wing1', 'wing2']) f.lost[w] = 1; G.p.climb = 1; G.p.wa = 50; G.p.x = 0; G.p.z = K.HILL.z - 3; });
    await at('before the last blow', () => { const G = K.G; G.p.climb = 0; G.p.wa = 99; const f = G.foes.find(f => f.k === 'giant'); f.ph = 2; f.spin = 'L'; f.hp = 40; G.p.top = 1; G.p.x = 0; G.p.z = K.HILL.z - 2; f.cool = 5; });
    await page.context().close();
}

if (run('book')) for (const name of ['desktop', 'phone']) {
    const page = await open(name); await press(page, '#go'); await page.evaluate(() => { K.G.S.courage = 9; }); await frames(page, 5); page.touch ? await page.tap('#bBook') : await page.keyboard.press('Tab'); await frames(page, 60);
    const before = (await state(page)).nodes, buy = page.locator('.nd.buy').first(); ok(await buy.count(), `${name}: something can be drawn`);
    if (page.touch) { await buy.tap({force: true}); await frames(page, 10); ok((await state(page)).nodes === before, `${name}: the first tap only reads`); await page.locator('#card .btn, #card button').first().tap(); } else await buy.click({force: true});
    await frames(page, 200); const a = await state(page); ok(a.nodes === before + 1 && a.courage < 9, `${name}: a star buys a drawing`, `${a.courage} left`);
    await again(page); ok((await state(page)).nodes === a.nodes, `${name}: it is still drawn after a reload`);
    page.touch ? await page.tap('#bPause') : await (await page.waitForFunction(() => K.V.locked, null, {timeout: 9000}), page.evaluate(() => document.exitPointerLock())); await page.waitForFunction(() => K.V.scr === 'pause', null, {timeout: 9000}).catch(() => {}); await frames(page, 3); ok(await page.evaluate(() => document.querySelector('#sNew').checkVisibility()), `${name}: ${page.touch ? 'the button' : 'letting go of the mouse'} pauses`); await press(page, '#sNew'); await frames(page, 2); ok((await state(page)).nodes === a.nodes, `${name}: "New summer" asks first`); await press(page, '#sNew'); await frames(page, 5); ok((await state(page)).nodes === 0, `${name}: and then starts afresh`);
    await page.context().close();
}

if (run('set')) for (const name of ['desktop', 'phone']) {
    const page = await open(name); await press(page, '#go'); await frames(page, 5); await page.evaluate(() => document.querySelector('#bPause').click());
    const set = (k, v) => page.evaluate(([k, v]) => { const e = document.querySelector('#s_' + k); if (e.type === 'checkbox') e.checked = v; else e.value = v; e.dispatchEvent(new Event('input')); e.dispatchEvent(new Event('change')); }, [k, v]);
    const f0 = await page.evaluate(() => K.cam.fov); await set('snd', 30); await set('mus', 0); await set('look', 200); await set('fov', 120); const a = await page.evaluate(() => ({f: K.cam.fov, m: K.Snd.mus ? K.Snd.mus.gain.value : 0, s: K.Snd.fx ? K.Snd.fx.gain.value : .14})); ok(Math.abs(a.f / f0 - 1.2) < .01 && a.m === 0 && a.s < .2, `${name}: the sliders change the view and the sound`, JSON.stringify(a));
    await again(page); ok(await page.evaluate(() => K.UI.snd === .3 && K.UI.mus === 0 && K.UI.look === 2 && K.UI.fov === 1.2), `${name}: and are kept`); await page.evaluate(() => document.querySelector('#sDef').click()); ok(await page.evaluate(() => K.UI.look === 1 && +document.querySelector('#s_look').value === 100), `${name}: and go back to what they were`);
    const fig = () => page.evaluate(() => { const G = K.G, f = G.foes.find(f => f.k === 'bin'); G.p.hp = G.max; G.p.x = f.x; G.p.z = f.z + 2; K.V.yaw = G.p.yaw = 0; f.awake = true; f.cool = 9; for (let i = 0; i < 10; i++) K.frame(1 / 60); G.harm(f, .4, 'strike', {dir: 'L'}); for (let i = 0; i < 6; i++) K.frame(1 / 60); return [document.querySelectorAll('#figs .fig').length, document.querySelectorAll('#figs .bar').length]; });
    const on = await fig(); await set('num', false); await frames(page, 90); const off = await fig(); ok(on[0] && on[1] && !off[0] && !off[1], `${name}: figures and bars over a foe, and none when they are off`, `${on} / ${off}`);
    const air = await page.evaluate(() => { const G = K.G, s = G.solids.find(s => s.id === 'tap'), M = K.W.scr, bad = []; for (const f of G.foes) f.gone = 1; for (let k = 0; k < 12; k++) { const a = k * .52, n = M.k; G.p.x = s.x + Math.sin(a) * 1.3; G.p.z = s.z + Math.cos(a) * 1.3; K.V.yaw = G.p.yaw = a; K.press('strike', 'LRD'[k % 3]); for (let i = 0; i < 40; i++) { G.p.x = s.x + Math.sin(a) * 1.3; G.p.z = s.z + Math.cos(a) * 1.3; K.frame(1 / 60); } for (let q = n; q < M.k; q++) for (let j = 0; j < 4; j++) { const o = (q % M.N) * 12 + j * 3; if (K.hyp(M.p[o] - s.x, M.p[o + 2] - s.z) > .5 || M.p[o + 1] > 1.2) bad.push(M.p[o + 1].toFixed(2)); } } return {n: M.k, bad}; }); ok(air.n > 0 && !air.bad.length, `${name}: a scratch lies on the post that was struck`, `${air.n} scratches ${air.bad.join(' ')}`);
    await page.context().close();
}

if (run('picture')) {
    const page = await open('phone'); await press(page, '#go'); const r = await page.evaluate(() => { K.V.px = 1; const o = [1]; for (let i = 0; i < 300; i++) K.pace(34); o.push(K.V.px); for (let i = 0; i < 6000; i++) { K.V.t += .0166; K.pace(16.6); } o.push(K.V.px); return o; });
    ok(r[1] < .8 && r[1] >= .55, 'slow frames make the picture coarser', r[1].toFixed(2)); ok(r[2] === 1, 'and quick ones bring the fine one back', r[2].toFixed(2)); await page.context().close();
}

if (run('summer')) {
    const page = await open('desktop'); await page.setViewportSize({width: 480, height: 270}); const bot = readFileSync(join(HERE, 'cul_de_slash_bot.cjs'), 'utf8');
    const R = await page.evaluate(({bot}) => {
        K.play(); K.V.auto = 1; let n = 0; const errs = {}, seen = {};
        class Game { constructor() { const g = K.G, step = g.step.bind(g); g.step = (dt, i) => { step(dt, i); for (const e of g.ev.slice()) { seen[e.k] = 1; if (!K.ON[e.k]) errs['nobody hears ' + e.k] = 1; else try { K.ON[e.k](e); } catch (x) { errs[e.k + ': ' + x.message] = 1; } } if (++n % 8 === 0) { K.V.yaw = g.p.yaw; try { K.frame(8 / 60); } catch (x) { errs['frame: ' + x.message] = 1; } } }; return g; } }
        const m = {exports: {}}; new Function('module', 'exports', bot)(m, m.exports); const r = m.exports.summer(Object.assign({}, K, {Game}))('normal', 3, 'fencer', {cpu: 170000});
        return {end: !!r.end, min: r.min, errs: Object.keys(errs), kinds: Object.keys(seen).length};
    }, {bot}).catch(e => ({errs: [e.message.slice(0, 300)]}));
    ok(R.end, 'a whole summer in the page', R.end ? `${(+R.min).toFixed(1)} minutes, ${R.kinds} kinds of events` : ''); ok(!R.errs.length, 'and nothing in it went wrong', R.errs.join('; '));
    await page.evaluate(() => { K.V.auto = 0; for (let i = 0; i < 1500; i++) K.frame(1 / 60); }); ok(await page.evaluate(() => document.querySelector('#eOpp').checkVisibility()), 'the last page offers the second summer');
    if (R.end) { ok(await page.waitForFunction(() => !document.pointerLockElement, null, {timeout: 4000}).then(() => true, () => false), 'the mouse is free there'); await page.click('#eOpp', {timeout: 5000}); await frames(page, 30); ok(await page.evaluate(() => K.G.S.opp || K.G.opp || K.G.S.run > 1), 'the second summer starts'); }
    await page.context().close();
}

await browser.close(); server.close(); console.log(fails ? `\n${fails} failed` : '\nall fine'); process.exit(fails ? 1 : 0);
