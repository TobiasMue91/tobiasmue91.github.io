#!/usr/bin/env node
// Browser suite for games/mushy_peas.html: the real page in headless Chromium. test/mushy_peas.mjs checks the rules in Node;
// this one checks what only the page can get wrong.
//
//   phone, sideways, desktop - one sitting each, from the Start button to the ending and on: a casual player whose every
//              move goes through the page's own controls (left thumb, right thumb, the round button, jump; a caught mouse and keys
//              on the desktop). Orders are bought with real taps (E R T, Tab) on the ticket or in the price list and must sell exactly the
//              one that was tapped. All the while the round button lies free, no letter stays for longer than its time,
//              and nothing is left over from the last big moment. In the middle the page is reloaded and carries on. After
//              the last pea: the letter, "Look round", a walk over the field, the menu, a reload, and "start over".
//   buttons  - at seven screen sizes every ticket, tool, price-list entry and menu switch is hit at its middle by a real tap,
//              does its own job and nobody else's, and is large enough for a finger.
//   offices, offices_desk, offices_buttons - the same sitting and the same taps at the second address.
//   visit    - at four sizes: nothing speaks of the offices before the park is finished; then the last letter, the menu and the title
//              lead there and back, and each place comes back as it was left.
//   price    - an order "reduced to clear" gets cheaper while things fall: a tap on it holds although its price moves under the finger.
//              And ten taps in a row on the same spot are ten orders, although each new ticket still swings into place.
//   mouse    - a real mouse and keyboard: the first click takes the mouse, moving it turns, holding swings, Esc gives it back and
//              opens the menu, "Back to work" takes it again; Ctrl+D is left to the browser.
//   picture  - a slow device gets a coarser picture, never below 1.35 pixels on a sharp screen, and gets the fine one back.
//              It also keeps the time: slow frames are not slow motion. A golden Pim near by glints and counts only when found, not rolled flat;
//              a ticket hangs short until it can be paid.
//   surface  - every surface there is, whole and cracked, is drawn high in the air at four places with the eye moving along: what flies
//              looks the same all the way (its pattern once hung on the place in the world, and flickered with every hand's breadth).
//              And the glove bends at the wrist through a blow without a jump.
//
//   loading  - while the page loads its park goes up, drawn by a worker: with nothing saved, half way, in the finished field and at the
//              offices it looks from where the title then looks, shows only what the save left standing, and hands over a picture
//              that is the same one; the button is not there before it works, the tin does not move, turning the phone half way
//              is no harm, and without a worker the page opens all the same.
//
//   npm run test:peas-browser             # everything (about two minutes; needs cdn.jsdelivr.net for three.js)
//   node test/mushy_peas_browser.mjs phone buttons      # named suites only
//   SHOTS=dir node test/mushy_peas_browser.mjs phone    # and a picture at every tool and at every step of the ending

import {createServer} from 'http';
import {readFileSync, existsSync, statSync} from 'fs';
import {fileURLToPath} from 'url';
import {dirname, join, extname} from 'path';
import {createRequire} from 'module';
import {execSync} from 'child_process';

const HERE = dirname(fileURLToPath(import.meta.url)), ROOT = join(HERE, '..'), SHOTS = process.env.SHOTS;
const want = process.argv.slice(2); let fails = 0, n = 0;
const ok = (c, m) => { n++; if (!c) { fails++; console.log('  FAIL ' + m); } };
let chromium;
try { ({chromium} = await import('playwright')); } catch { try { ({chromium} = createRequire(join(execSync('npm root -g').toString().trim(), 'x'))('playwright')); } catch { console.log('skipped: playwright is not installed'); process.exit(0); } }
const TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.webp': 'image/webp'};
const server = createServer((q, r) => { const f = join(ROOT, decodeURIComponent(q.url.split('?')[0])); if (!f.startsWith(ROOT) || !existsSync(f) || !statSync(f).isFile()) return r.writeHead(404).end(); r.writeHead(200, {'content-type': TYPES[extname(f)] || 'application/octet-stream'}).end(readFileSync(f)); });
await new Promise(r => server.listen(0, '127.0.0.1', r));
const URL_ = `http://127.0.0.1:${server.address().port}/games/mushy_peas.html?q=low`;
const browser = await chromium.launch({args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']});

async function open(name, w, h, touch, dpr = 1, site = 0) {
    const ctx = await browser.newContext({viewport: {width: w, height: h}, hasTouch: touch, isMobile: touch, deviceScaleFactor: dpr}), page = await ctx.newPage(); if (site) await page.addInitScript(() => { if (!localStorage.getItem('mushy_peas.at')) localStorage.setItem('mushy_peas.at', '2'); });
    page.on('pageerror', e => ok(false, `${name}: no error (${e.message})`)); page.on('console', m => { if (m.type() === 'error' && !/favicon|404/.test(m.text())) ok(false, `${name}: no console error (${m.text().slice(0, 160)})`); });
    page.on('dialog', d => d.accept()); await page.goto(URL_); await ready(page, touch, name === 'mouse'); return page;
}
async function ready(page, touch, lock) {                                // `lock`: the page may take the mouse
    await page.waitForFunction(() => window.PEASVIEW && PEASVIEW.ready, null, {timeout: 60000}); await page.evaluate(l => { PEASVIEW.V.manual = true; PEASVIEW.V.noLock = !l; }, !!lock); await page.waitForTimeout(150);
    if (touch) await page.tap('#play'); else await page.click('#play');
}
const frames = (page, k) => page.evaluate(k => { for (let i = 0; i < k; i++) PEASVIEW.tick(1 / 30); }, k);
const shot = async (page, name) => { if (!SHOTS) return; await page.evaluate(() => { for (let i = 0; i < 3; i++) PEASVIEW.draw(1 / 30); }); await page.screenshot({path: join(SHOTS, name + '.png')}); };

// what is on top at the middle of a thing, and how large the thing is
const under = (page, sel) => page.evaluate(sel => { const e = document.querySelector(sel); if (!e || !e.getClientRects().length) return {there: false}; const r = e.getBoundingClientRect(), b = e.className === 'tk' || /^tk /.test(e.className) ? e.offsetParent.getBoundingClientRect() : null;   // a ticket is aimed at where it comes to rest
    const x = b ? b.left + e.offsetLeft + e.offsetWidth / 2 : r.left + r.width / 2, y = b ? b.top + e.offsetTop + e.offsetHeight / 2 : r.top + r.height / 2, t = document.elementFromPoint(x, y); return {there: true, x, y, w: r.width, h: r.height, free: !!t && (t === e || e.contains(t) || t.id === 'rail' && e.className.startsWith('tk')), by: t ? t.id || t.className || t.tagName : 'outside the window'}; }, sel);
async function hit(page, touch, sel, who) {                               // a real tap at its middle; waits a moment for something that is still moving
    let u; for (let i = 0; i < 12; i++) { u = await under(page, sel); if (u.free) { await page.waitForTimeout(30); const v = await under(page, sel); if (Math.abs(v.x - u.x) + Math.abs(v.y - u.y) < 1) break; } await page.waitForTimeout(80); }
    if (!u.free) { ok(false, `${who}: ${sel} lies free (${u.there ? 'covered by ' + u.by : 'not there'})`); return false; }
    await page.evaluate(() => { window.landed = false; addEventListener('click', e => { window.landed = e.target.tagName + '.' + e.target.className + ' in ' + e.target.parentNode.id + e.target.parentNode.className; }, {once: true, capture: true}); });
    if (touch) await page.touchscreen.tap(u.x, u.y); else await page.mouse.click(u.x, u.y);
    await page.waitForFunction(() => window.landed !== false, null, {timeout: 5000}).catch(() => ok(false, `${who}: a tap on ${sel} arrives`)); return true;
}

// The bot of the Node suite decides; hands of its own carry it out on the page's controls.
const HANDS = `window.sit = (seed, touch) => {
    const {V, tick} = PEASVIEW, real = PEASVIEW.g, cv = document.querySelector('#gl'), use = document.querySelector('#use'), jump = document.querySelector('#jump'), H = {todo: null, bad: {}, memo: 0, held: false, last: 0};
    const at = (el, type, id, x, y) => el.dispatchEvent(new PointerEvent(type, {pointerId: id, pointerType: touch ? 'touch' : 'mouse', clientX: x, clientY: y, button: 0, bubbles: true, cancelable: true}));
    const key = (type, code) => document.body.dispatchEvent(new KeyboardEvent(type, {code, key: code, bubbles: true, cancelable: true}));
    const L = {down: false, x: innerWidth * .7, y: innerHeight * .45}, S = {down: false, x: 0, y: 0}, K = {};
    const look = (yaw, pitch) => {
        const k = touch ? .0052 * (V.fov / 80) : .0021; let dx = Math.atan2(Math.sin(V.yaw - yaw), Math.cos(V.yaw - yaw)) / k, dy = (V.pitch - pitch) / k; const m = 60, l = Math.hypot(dx, dy); if (l > m) { dx *= m / l; dy *= m / l; } if (l < .5) return;
        if (!touch) { const e = new PointerEvent('pointermove', {pointerType: 'mouse', pointerId: 1, movementX: Math.round(dx), movementY: Math.round(dy), bubbles: true}); cv.dispatchEvent(e); return; }
        if (L.down && (L.x + dx < innerWidth * .45 || L.x + dx > innerWidth - 4 || L.y + dy < 4 || L.y + dy > innerHeight - 4)) { at(cv, 'pointerup', 2, L.x, L.y); L.down = false; }
        if (!L.down) { L.x = innerWidth * .7; L.y = innerHeight * .45; at(cv, 'pointerdown', 2, L.x, L.y); L.down = true; }
        L.x += dx; L.y += dy; at(window, 'pointermove', 2, L.x, L.y); };
    const press = on => { if (touch) { if (on === H.held) return; H.held = on; const r = use.getBoundingClientRect(); at(use, on ? 'pointerdown' : 'pointerup', 3, r.left + r.width / 2, r.top + r.height / 2); } else if (on !== H.held) { H.held = on; at(cv, on ? 'pointerdown' : 'pointerup', 1, 0, 0); } };
    const walk = (x, z) => { if (touch) { const on = Math.hypot(x, z) > .1, cx = innerWidth * .18, cy = innerHeight * .8; if (on && !S.down) { at(cv, 'pointerdown', 1, cx, cy); S.down = true; } if (on) at(window, 'pointermove', 1, cx + x * 46, cy - z * 46); else if (S.down) { at(cv, 'pointerup', 1, cx, cy); S.down = false; } }
        else for (const [c, on] of [['KeyW', z > .3], ['KeyS', z < -.3], ['KeyD', x > .5], ['KeyA', x < -.5]]) if (on !== !!K[c]) { K[c] = on; key(on ? 'keydown' : 'keyup', c); } };
    const g = Object.create(real); g.buy = id => { if (!H.todo) H.todo = ['buy', id]; return false; }; g.pick = t => { if (!H.todo && real.S.tool !== t) H.todo = ['pick', t]; return false; };
    g.step = (dt, I) => { look(I.yaw, I.pitch); walk(I.mx, I.mz); press(!!I.use && !(real.S.shell === 7 && ++H.last % 20 < 10)); if (I.jump) { if (touch) { at(jump, 'pointerdown', 4, 0, 0); at(jump, 'pointerup', 4, 0, 0); } else { key('keydown', 'Space'); key('keyup', 'Space'); } } tick(dt); };
    if (!touch) Object.defineProperty(document, 'pointerLockElement', {configurable: true, get: () => V.board || V.menu || V.ended ? null : cv});
    const bot = new Bot(g, seed, 1, true);
    H.let = () => { press(false); walk(0, 0); if (L.down) { at(cv, 'pointerup', 2, L.x, L.y); L.down = false; } H.held = false; };
    const no = (k, d) => { H.bad[k] = H.bad[k] || d || 'at ' + (real.S.t / 60).toFixed(1); };
    H.go = (steps, until) => { const f = until && new Function('g', 'V', 'return ' + until); H.todo = null; let i = 0; for (; i < steps && !H.todo && !(f && f(real, V)); i++) { bot.step(1 / 30); H.memo = V.memoUp ? H.memo + 1 / 30 : 0; if (H.memo > 25) no('a letter stays for more than 25 seconds: ' + V.memoK); if (!isFinite(real.pl.x + real.pl.y + real.pl.z + V.yaw)) no('the player is nowhere'); if (real.pl.y < -1) no('the player has fallen through the ground');
        if (i % 90 === 0 && !real.S.done) { if (touch) { const r = use.getBoundingClientRect(), t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); if (!t || !use.contains(t)) no('the round button is covered by ' + (t ? t.id || t.className || t.tagName : 'nothing')); } for (const id of ['board', 'menu', 'end']) if (!document.getElementById(id).hidden) no('#' + id + ' is open in play'); } }
        if (H.todo) H.let(); return {todo: H.todo, bad: H.bad, i, t: real.S.t / 60, left: real.left(), done: real.S.done, tool: real.S.tool, shell: real.S.shell}; };
    window.H = H; };`;

async function sitting(name, w, h, touch, seed, site = 0) {
    const page = await open(name, w, h, touch, 1, site), bot = readFileSync(join(HERE, 'mushy_peas_bot.js'), 'utf8'); let r, taps = 0, last = '', reloaded = false, wall = Date.now();
    const sit = async s => { await page.addScriptTag({content: bot}); await page.addScriptTag({content: HANDS}); await page.evaluate(([s, t]) => sit(s, t), [s, touch]); };
    await sit(seed); await shot(page, name + '_0start'); const seen = new Set(), lost = {};
    for (let k = 0; k < 4000; k++) {
        r = await page.evaluate(() => H.go(900, 'g.S.done')); if (r.done || r.t > 75) break;
        if (r.tool !== last) { last = r.tool; if (last && !seen.has(last)) { seen.add(last); await frames(page, 20); await shot(page, `${name}_${seen.size}${last}`); } }
        if (r.todo) {
            const [what, id] = r.todo; if (what === 'pick') { if (r.shell < 0 && (touch ? await hit(page, touch, `#belt .tl[data-t="${id}"]`, name) : await page.evaluate(t => PEAS.TOOLS.filter(x => PEASVIEW.g.lv(x)).indexOf(t) + 1, id).then(d => page.keyboard.press('Digit' + d)).then(() => true))) ok(await page.evaluate(t => PEASVIEW.g.S.tool === t, id), `${name}: a tap on ${id} takes it in hand`); }
            else {
                const own = () => page.evaluate(() => JSON.stringify(PEASVIEW.g.S.own)); const a = JSON.parse(await own()); await frames(page, 4);
                const rail = await page.evaluate(id => { const t = document.querySelector(`#rail .tk[data-id="${id}"]`); return !!t && !(document.body.classList.contains('post') && getComputedStyle(document.querySelector('#shop')).pointerEvents === 'none'); }, id);
                if (rail && !touch) await page.keyboard.press('Key' + 'ERT'[await page.evaluate(id => [...document.querySelectorAll('#rail .tk')].findIndex(t => t.dataset.id === id), id)]);
                else if (rail) await hit(page, touch, `#rail .tk[data-id="${id}"]`, name);
                else if (await page.evaluate(() => { const e = document.querySelector('#all'); return getComputedStyle(e).pointerEvents !== 'none'; })) { if (touch) await hit(page, touch, '#all', name); else await page.keyboard.press('Tab'); await page.evaluate(id => document.querySelector(`#board .it[data-id="${id}"]`).scrollIntoView({block: 'center'}), id); await hit(page, touch, `#board .it[data-id="${id}"]`, name); if (await page.evaluate(() => PEASVIEW.V.board)) await hit(page, touch, '#board .x', name); }
                else { lost[id] = 1; await frames(page, 30); continue; }                                   // a letter lies over the rail on an upright phone: the player reads
                taps++; const b = JSON.parse(await own()), diff = Object.keys(b).filter(k => b[k] !== a[k]); ok(diff.join() === id && b[id] === (a[id] || 0) + 1, `${name}: a tap on ${id} buys it and nothing else (${diff.join() || 'nothing'} at ${r.t.toFixed(1)}${diff.length ? '' : ', it landed on ' + await page.evaluate(id => window.landed + ', ' + PEASVIEW.g.S.money + ' for ' + PEASVIEW.g.cost(id), id)})`); await frames(page, 6);
            }
        }
        if (!reloaded && (site ? r.tool === 'cooker' && r.left < .7 : r.tool === 'masher' && r.left < .68)) {
            reloaded = true; await frames(page, 120); const a = await page.evaluate(() => { H.let(); dispatchEvent(new Event('pagehide')); const {S, W} = PEASVIEW.g; let air = 0; for (let i = 0; i < W.n; i++) if (W.state[i] === 1 && i !== W.headI) air++; return [W.gone + air, JSON.parse(PEASVIEW.g.save()).money, Object.keys(S.own).length]; }); await page.reload(); await page.waitForFunction(() => window.PEASVIEW && PEASVIEW.ready, null, {timeout: 60000});
            ok(await page.textContent('#play') === 'Carry on', name + ': after a reload the button says "Carry on"'); await ready(page, touch); const b = await page.evaluate(() => { const {S, W} = PEASVIEW.g; return [W.gone, S.money, Object.keys(S.own).length]; });
            ok(b[0] >= a[0] && b[0] - a[0] < 200 && b[1] >= a[1] && b[1] - a[1] < a[1] * .02 + 500 && a[2] === b[2], `${name}: it carries on where it was (${a} and ${b})`); await sit(seed + 50);
        }
    }
    for (const [k, v] of Object.entries(r.bad)) ok(false, `${name}: ${k} (${v})`);
    ok(r.done, `${name}: the last pea is squashed (${(r.left * 100).toFixed(2)} % left after ${r.t.toFixed(1)} min${r.done ? '' : ', ' + await page.evaluate(() => { const {g, V, W} = PEASVIEW, l = []; for (let i = 0; i < W.n && l.length < 5; i++) if (W.state[i] !== 2) l.push(`${W.structs[W.st[i]].name} ${i} state ${W.state[i]} at ${W.x[i].toFixed(1)},${W.y[i].toFixed(1)},${W.z[i].toFixed(1)}`); return JSON.stringify({shell: g.S.shell, tool: g.S.tool, me: [g.pl.x | 0, g.pl.y | 0, g.pl.z | 0], pin: g.pin.on, use: V.use, head: g.head, eye: g.eye, standing: W.standing, l}); })})`); ok(seen.size >= (site ? 5 : 7), `${name}: every new tool in hand on the way (${[...seen]})`); ok(taps > 25, `${name}: ${taps} orders tapped`); if (!r.done) return page.context().close();
    // and on past the last big moment
    await page.evaluate(() => H.let()); for (let i = 1; i <= 5; i++) { await frames(page, 105); await page.waitForTimeout(120); await shot(page, `${name}_8end${i}`); } ok(await page.isVisible('#end'), name + ': the last letter comes'); await page.waitForTimeout(500);
    ok((site ? /35,772/ : /43,683/).test(await page.textContent('#end')) && await page.isVisible('#eNext') === !site && await page.textContent('#left b') === 'Nothing', name + ': everything counted, "Nothing" left standing'); await page.waitForFunction(() => document.querySelector('#end').getAnimations().every(a => a.playState === 'finished')); await hit(page, touch, '#eLook', name); await page.waitForTimeout(150); ok(!await page.isVisible('#end'), name + ': "Look round" puts the letter away');
    const walked = await page.evaluate(() => { const {g} = PEASVIEW, x = g.pl.x, z = g.pl.z; let far = 0; if (!document.body.classList.contains('touch')) document.body.dispatchEvent(new KeyboardEvent('keydown', {code: 'KeyW', bubbles: true})); else PEASVIEW.V.stick.y = -1; for (let i = 0; i < 900; i++) { PEASVIEW.tick(1 / 30); far = Math.max(far, Math.hypot(g.pl.x - x, g.pl.z - z)); } dispatchEvent(new Event('blur')); PEASVIEW.V.stick.y = 0; return far; });
    ok(walked > 60, `${name}: the field can be walked (${walked.toFixed(0)} m)`); await shot(page, name + '_9field'); ok(!await page.isVisible('#end') && !await page.isVisible('#memo.on'), name + ': and no letter comes back');
    await hit(page, touch, '#menuB', name); ok(await page.isVisible('#menu'), name + ': the menu opens on the field'); await hit(page, touch, '#resume', name); await page.evaluate(() => dispatchEvent(new Event('pagehide'))); await page.reload(); await page.waitForFunction(() => window.PEASVIEW && PEASVIEW.ready, null, {timeout: 60000});
    ok(await page.textContent('#play') === 'Back to the field', name + ': a reload comes back to the field'); await ready(page, touch); await frames(page, 60); ok(!await page.isVisible('#end') && await page.evaluate(() => PEASVIEW.g.W.standing) === 0, name + ': which is still empty');
    await hit(page, touch, '#menuB', name); await page.evaluate(() => document.querySelector('#again').scrollIntoView({block: 'center'})); await Promise.all([page.waitForNavigation({timeout: 60000}), hit(page, touch, '#again', name)]); await page.waitForFunction(() => window.PEASVIEW && PEASVIEW.ready, null, {timeout: 60000}); ok(await page.textContent('#play') === 'Start' && await page.evaluate(() => PEASVIEW.g.left() > .999), name + ': "start over" builds the park again');
    console.log(`     ${name}: ${r.t.toFixed(1)} minutes of play, ${taps} orders${Object.keys(lost).length ? ', ' + Object.keys(lost).length + ' put off by a letter' : ''}, ${((Date.now() - wall) / 1000).toFixed(0)} s`); await page.context().close();
}

const SIZES = [[320, 568], [360, 740], [390, 844], [430, 932], [568, 320], [740, 360], [932, 430]];
async function buttons(site = 0) {
    await Promise.all([0, 1, 2].map(async lane => { for (const [w, h] of (site ? [[320, 568], [390, 844], [740, 360]] : SIZES).filter((_, i) => i % 3 === lane)) {
        const who = `${w}x${h}`, page = await open(who, w, h, true, 1, site), big = async (sel, min) => { const u = await under(page, sel); ok(u.w >= min && u.h >= min, `${who}: ${sel} is large enough for a finger (${u.w | 0}x${u.h | 0})`); };
        await page.waitForTimeout(1100); await frames(page, 900);                                         // the first letter comes and goes
        for (const s of ['#use', '#jump', '#menuB', '#all']) { const u = await under(page, s); ok(u.free, `${who}: ${s} lies free (${u.by})`); await big(s, s === '#all' ? 28 : 38); }
        await page.evaluate(() => { PEASVIEW.g.S.money = 1e12; }); let guard = 0;                        // every ticket the rail ever shows
        for (;;) { await frames(page, 8); const ids = await page.evaluate(() => { const V = PEASVIEW.V; if (V.memoUp) document.querySelector('#memo').click(); return [...document.querySelectorAll('#rail .tk')].map(t => t.dataset.id); }); if (!ids.length || guard++ > 250) break; const id = ids[guard % ids.length], a = await page.evaluate(() => ({...PEASVIEW.g.S.own})); if (guard < 4) await big(`#rail .tk[data-id="${id}"]`, 40); if (!await hit(page, true, `#rail .tk[data-id="${id}"]`, who)) break; const b = await page.evaluate(() => ({...PEASVIEW.g.S.own})), d = Object.keys(b).filter(k => a[k] !== b[k]); ok(d.join() === id, `${who}: the ticket ${id} sells ${d.join() || 'nothing, the tap landed on ' + await page.evaluate(() => window.landed)}`); }
        ok(await page.evaluate(() => PEAS.ORDERS.every(o => PEASVIEW.g.lv(o.id) === o.max)), `${who}: every order can be bought from the rail`);
        for (const t of await page.evaluate(() => PEAS.TOOLS)) { await frames(page, 10); if (await hit(page, true, `#belt .tl[data-t="${t}"]`, who)) ok(await page.evaluate(() => PEASVIEW.g.S.tool) === t, `${who}: the belt hands over the ${t}`); await big(`#belt .tl[data-t="${t}"]`, 30); }
        await page.evaluate(() => { const S = PEASVIEW.g.S; for (const o of PEAS.ORDERS) if (!o.tool) delete S.own[o.id]; }); await frames(page, 8); for (let i = 0; i < 40 && await page.evaluate(() => PEASVIEW.V.memoUp || document.body.classList.contains('post')); i++) await frames(page, 30); await page.waitForTimeout(300); await hit(page, true, '#all', who);
        for (const id of await page.evaluate(() => [...document.querySelectorAll('#board .it')].map(e => e.dataset.id))) { const sel = `#board .it[data-id="${id}"]`; await page.evaluate(s => document.querySelector(s).scrollIntoView({block: 'center'}), sel); const a = await page.evaluate(() => ({...PEASVIEW.g.S.own})); if (!await hit(page, true, sel, who)) continue; const b = await page.evaluate(() => ({...PEASVIEW.g.S.own})), d = Object.keys(b).filter(k => a[k] !== b[k]); ok(d.join() === id, `${who}: ${id} in the price list sells ${d.join() || 'nothing'}`); }
        await page.evaluate(() => { document.querySelector('#board').scrollTop = 1e5; }); await hit(page, true, '#board .x', who); ok(!await page.isVisible('#board'), who + ': the price list closes'); await hit(page, true, '#menuB', who); ok(await page.isVisible('#menu'), who + ': the menu opens');
        for (const s of ['#sShake', '#sInv']) { await page.evaluate(s => document.querySelector(s).scrollIntoView({block: 'center'}), s); const a = await page.getAttribute(s, 'aria-pressed'); await hit(page, true, s, who); ok(await page.getAttribute(s, 'aria-pressed') !== a, `${who}: ${s} switches`); }
        for (const q of ['medium', 'low']) { const s = `#sQ [data-q="${q}"]`; await page.evaluate(s => document.querySelector(s).scrollIntoView({block: 'center'}), s); await hit(page, true, s, who); ok(await page.getAttribute(s, 'aria-pressed') === 'true', `${who}: the picture is set to ${q}`); }
        for (const s of ['#letters summary', '#again', '#resume']) { await page.evaluate(s => document.querySelector(s).scrollIntoView({block: 'center'}), s); const u = await under(page, s); ok(u.free, `${who}: ${s} can be reached (${u.by})`); }
        await hit(page, true, '#resume', who); ok(!await page.isVisible('#menu') && !await page.evaluate(() => PEASVIEW.V.paused), who + ': back to work'); await page.context().close();
    } }));
}
// the park is finished: the offices are one tap away in three places, the park another tap back, and neither forgets the other
async function visit() {
    await Promise.all([[320, 568], [390, 844], [740, 360], [1280, 720]].map(async ([w, h]) => {
        const who = `visit ${w}x${h}`, touch = w < 1000, page = await open(who, w, h, touch), at = () => page.evaluate(() => [PEASVIEW.g.S.site | 0, PEASVIEW.g.W.total, PEASVIEW.g.S.done, document.querySelector('#play').textContent].join()), wait = async () => { await page.waitForFunction(() => window.PEASVIEW && PEASVIEW.ready, null, {timeout: 60000}); await page.evaluate(() => { PEASVIEW.V.manual = PEASVIEW.V.noLock = true; }); await page.waitForTimeout(200); };
        const go = async sel => { await page.evaluate(s => document.querySelector(s).scrollIntoView({block: 'center'}), sel); await Promise.all([page.waitForNavigation({timeout: 60000}), hit(page, touch, sel, who)]); await wait(); };
        ok(await page.evaluate(() => ['#eNext', '#mNext', '#tNext'].every(s => document.querySelector(s).hidden)), who + ': before the end nothing speaks of a second address');
        await page.evaluate(() => { const {g, W} = PEASVIEW; for (let i = 0; i < W.n; i++) if (i !== g.headI && W.state[i] !== 2) W.kill(i, 0, 0, 0, 'test'); for (let i = 0; i < 60; i++) PEASVIEW.tick(1 / 30); g.S.shell = 7; g.S.done = true; g.S.tool = ''; g.on('squash', g.head ? g.head.x : 0, 0, g.head ? g.head.z : 0); for (let i = 0; i < 700; i++) PEASVIEW.tick(1 / 30); });
        await page.waitForTimeout(600); ok(await page.isVisible('#end'), who + ': the letter is there'); await page.waitForFunction(() => document.querySelector('#end').getAnimations().every(a => a.playState === 'finished'));
        const box = await page.evaluate(() => { const l = document.querySelector('.letter').getBoundingClientRect(), b = [...document.querySelectorAll('.letter .row button')].filter(e => !e.hidden).map(e => [e.id, e.getBoundingClientRect(), e.scrollWidth <= e.clientWidth + 1]); return b.filter(([, r, f]) => r.left < l.left || r.right > l.right || !f).map(b => b[0]).join() + (b.length === 3 ? '' : b.length); }); ok(box === '', `${who}: its three buttons lie on it, words and all (${box})`);
        await go('#eNext'); ok(await at() === '1,35772,false,Start', `${who}: "Visit them" goes there (${await at()})`); await hit(page, touch, '#play', who); await page.evaluate(() => { const {W} = PEASVIEW; for (let i = 0; i < 400; i++) W.kill(i, 0, 0, 0, 'test'); PEASVIEW.g.S.money = 777; for (let i = 0; i < 600; i++) PEASVIEW.tick(1 / 30); });
        await hit(page, touch, '#menuB', who); await go('#mNext'); ok(await at() === '0,43683,true,Back to the field', `${who}: the menu leads back to the park, which is a field (${await at()})`); ok(await page.isVisible('#tNext'), who + ': and its title offers the offices');
        await go('#tNext'); ok(await at() === '1,35772,false,Carry on' && await page.evaluate(() => PEASVIEW.g.W.gone >= 400 && PEASVIEW.g.S.money >= 777), `${who}: where everything is as it was left (${await at()})`); await page.context().close();
    }));
    const page = await open('link', 390, 844, true); await page.goto(URL_ + '&at=2'); await page.waitForFunction(() => window.PEASVIEW && PEASVIEW.ready, null, {timeout: 60000}); ok(await page.evaluate(() => PEASVIEW.g.S.site === 1 && !/at=/.test(location.search) && /q=low/.test(location.search)), 'visit: a link with at=2 opens the offices, once'); await page.context().close();
}
async function price() {
    {   // buying the same order again and again, as fast as a thumb can: a ticket that is still swinging into place takes the tap as well
        const page = await open('thumb', 390, 844, true); await page.waitForTimeout(1100); await frames(page, 900); await page.evaluate(() => { PEASVIEW.g.S.money = 1e6; if (PEASVIEW.V.memoUp) document.querySelector('#memo').click(); }); await page.waitForTimeout(700); await frames(page, 6); await page.waitForTimeout(700);
        const u = await under(page, '#rail .tk'), lv = () => page.evaluate(() => Object.values(PEASVIEW.g.S.own).reduce((a, b) => a + b, 0)), a = await lv(); for (let i = 0; i < 10; i++) { await page.touchscreen.tap(u.x, u.y); await frames(page, 4); await page.waitForTimeout(25 * i); } await page.waitForTimeout(200); const b = await lv(); ok(b - a === 10, `thumb: ten quick taps on the first ticket are ten orders (${b - a})`); await page.context().close();
    }
    const page = await open('price', 390, 844, true), cdp = await page.context().newCDPSession(page); await page.waitForTimeout(1100); await frames(page, 900);
    await page.evaluate(() => { const {g, W} = PEASVIEW; g.S.money = 1e9; let n = W.total * .034; for (let i = 0; i < W.n && n > 0; i++) if (i !== g.headI && W.state[i] === 0) { W.kill(i, 0, 0, 0, 'test'); n--; } PEASVIEW.tick(1 / 30); }); await frames(page, 60); await page.evaluate(() => { if (PEASVIEW.V.memoUp) document.querySelector('#memo').click(); }); await page.waitForTimeout(700); await frames(page, 6);
    const u = await under(page, '#rail .tk[data-id="knife"]'), cost = () => page.evaluate(() => PEASVIEW.g.cost('knife')), a = await cost(); ok(u.free, 'price: the carver is on the rail');
    await cdp.send('Input.dispatchTouchEvent', {type: 'touchStart', touchPoints: [{x: u.x, y: u.y}]}); await page.evaluate(() => { const {g, W} = PEASVIEW; let n = 90; for (let i = 0; i < W.n && n > 0; i++) if (i !== g.headI && W.state[i] === 0) { W.kill(i, 0, 0, 0, 'test'); n--; } for (let i = 0; i < 12; i++) PEASVIEW.tick(1 / 30); }); const b = await cost();
    await cdp.send('Input.dispatchTouchEvent', {type: 'touchEnd', touchPoints: []}); await page.waitForTimeout(300); ok(a !== b, `price: it has moved under the finger (${a}, ${b})`); ok(await page.evaluate(() => PEASVIEW.g.lv('knife')) === 1, 'price: a ticket whose price moves under the finger is still sold'); await page.context().close();
}
async function mouse() {
    const page = await open('mouse', 1100, 700, false), v = f => page.evaluate(f); await page.waitForTimeout(300); await frames(page, 90);
    if (!await v(() => !!document.pointerLockElement)) await page.mouse.click(550, 350); await page.waitForTimeout(200); ok(await v(() => document.pointerLockElement && document.pointerLockElement.id === 'gl'), 'mouse: a click takes the mouse');
    const y0 = await v(() => PEASVIEW.V.yaw); await v(() => { for (let i = 0; i < 10; i++) { const e = new PointerEvent('pointermove', {pointerType: 'mouse', pointerId: 1, movementX: 12, movementY: -1, bubbles: true}); document.querySelector('#gl').dispatchEvent(e); } }); ok(await v(() => PEASVIEW.V.yaw) < y0 - .05, 'mouse: moving it to the right turns right');
    const b0 = await v(() => PEASVIEW.g.S.blows); await page.mouse.down(); await frames(page, 120); await page.mouse.up(); ok(await v(() => PEASVIEW.V.use) === false, 'mouse: letting go stops'); ok(await v(() => PEASVIEW.g.S.blows) >= b0 + 2, 'mouse: holding keeps swinging');
    const z0 = await v(() => [PEASVIEW.g.pl.x, PEASVIEW.g.pl.z]); await page.keyboard.down('s'); await frames(page, 40); await page.keyboard.up('s'); const z1 = await v(() => [PEASVIEW.g.pl.x, PEASVIEW.g.pl.z]); ok(Math.hypot(z1[0] - z0[0], z1[1] - z0[1]) > 2, 'mouse: S walks back');
    await v(() => { addEventListener('keydown', e => { window.took = e.defaultPrevented; }); }); await page.keyboard.press('Control+d'); ok(await v(() => window.took === false && !PEASVIEW.V.keys.KeyD), 'mouse: Ctrl+D belongs to the browser');
    await v(() => document.exitPointerLock()); await page.waitForTimeout(250); ok(await page.isVisible('#menu'), 'mouse: Esc gives it back and opens the menu'); await page.waitForTimeout(1300); await page.click('#resume'); await page.waitForTimeout(400); ok(!await page.isVisible('#menu') && await v(() => !!document.pointerLockElement), 'mouse: "Back to work" takes it again');
    await page.keyboard.press('Tab'); await page.waitForTimeout(200); ok(await page.isVisible('#board') && await v(() => !document.pointerLockElement), 'mouse: Tab opens the price list and gives the mouse back'); await page.context().close();
}
async function picture() {
    {   // time and golden Pims are counted honestly: ten frames a second are as fast as sixty, and what the pin rolls flat nobody found
        const page = await open('honest', 390, 844, true); await page.waitForTimeout(700);
        const t = await page.evaluate(async () => { const {g, V} = PEASVIEW, step = g.step; let sum = 0, n = 0; g.step = (dt, I) => { sum += dt; return step.call(g, dt, I); }; V.manual = false; await new Promise(requestAnimationFrame); await new Promise(requestAnimationFrame); const t0 = performance.now(), s0 = sum, w0 = g.S.wall; let last = t0, due = 0; while (last - t0 < 5000) { await new Promise(requestAnimationFrame); const now = performance.now(); due += Math.min(.12, (now - last) / 1000); last = now; n++; } V.manual = true; g.step = step; return [(last - t0) / 1000, g.S.wall - w0, sum - s0, due, n]; });
        ok(Math.abs(t[1] - t[0]) < 0.6, `honest: the clock keeps time however slow the device (${t[1].toFixed(1)} of ${t[0].toFixed(1)} s in ${t[4]} frames)`); ok(t[2] > t[3] * .85, `honest: and the park moves as fast as on a quick one down to eight frames a second (${t[2].toFixed(1)} of ${t[3].toFixed(1)} s)`);
        const c = await page.evaluate(() => { const {g, W} = PEASVIEW, l = g.goldList.filter(i => W.state[i] !== 2); g.S.tool = 'hammer'; W.kill(l[0], 0, 0, 0, 'test'); PEASVIEW.tick(1 / 60); g.S.tool = 'pin'; W.kill(l[1], 0, 0, 0, 'test'); PEASVIEW.tick(1 / 60); return [g.S.gold, g.S.hand, JSON.parse(g.save()).hand]; }); ok(c[0] === 2 && c[1] === 1 && c[2] === 1, 'honest: a golden Pim the pin rolled flat was not found by anybody ' + c); await page.context().close();
    }
    {   // a golden Pim near by glints through what hides it, one that is far off or gone does not; a ticket hangs short until it can be paid
        const page = await open('glint', 390, 844, true); await page.waitForTimeout(700);
        const near = d => page.evaluate(d => { const {g, W, V} = PEASVIEW, i = g.goldList.find(i => W.state[i] === 0); V.use = false; let seen = 0; for (let k = 0; k < 420; k++) { Object.assign(g.pl, {x: W.x[i] + d, y: 0, z: W.z[i], vx: 0, vy: 0, vz: 0}); PEASVIEW.tick(1 / 60); if (PEASVIEW.glint === i) seen++; } return seen; }, d);
        const a = await near(9), b = await near(400); ok(a > 60 && a < 260, `glint: a golden Pim nine metres away glints now and then (${a} of 420 frames)`); ok(b === 0, `glint: from far away there is nothing to see (${b})`);
        const c = await page.evaluate(() => { const {g, W} = PEASVIEW, l = [...g.goldList]; for (const i of l) W.kill(i, 0, 0, 0, 'test'); let n = 0; for (let k = 0; k < 420; k++) { PEASVIEW.tick(1 / 60); if (PEASVIEW.glint >= 0) n++; } return n; }); ok(c < 60, `glint: one that has been found stops (${c})`);
        const tall = () => page.evaluate(() => { const t = document.querySelector('#rail .tk[data-id="knife"]'); return [t.offsetHeight, t.classList.contains('can')]; });
        await page.evaluate(() => { PEASVIEW.g.S.money = 0; for (let k = 0; k < 20; k++) PEASVIEW.tick(1 / 60); }); const p = await tall(); await page.evaluate(() => { PEASVIEW.g.S.money = 1e6; for (let k = 0; k < 20; k++) PEASVIEW.tick(1 / 60); }); const q = await tall(); ok(!p[1] && q[1] && q[0] > p[0] + 16 && p[0] <= 66 && p[0] >= 44, `ticket: short until it can be paid, then it drops (${p[0]}, ${q[0]})`); await page.context().close();
    }
    const page = await open('picture', 390, 844, true, 2.6), r = await page.evaluate(() => { const {Res} = PEASVIEW, a = [Res.k], run = (ms, s) => { for (let t = 0; t < s * 1000; t += ms) Res.frame(ms); a.push(Res.k); }; run(16.7, 40); run(48, 40); run(16.7, 90); run(300, 5); a.push(Res.max); return a; });
    ok(r[0] >= 1.35, 'picture: it opens sharp enough ' + r[0]); ok(r[1] === r[5] && r[1] >= 1.7, `picture: a quick phone gets the fine one (${r[1]})`); ok(r[2] >= 1.35 && r[2] < r[1], `picture: a slow one a coarser one, never blurry (${r[2]})`); ok(r[3] === r[5], `picture: and it comes back (${r[3]})`); ok(r[4] === r[3], 'picture: one long stop changes nothing'); await page.context().close();
}

async function surface() {
    for (const site of [0, 1]) {
        const page = await open('surface', 320, 320, false, 1, site), r = await page.evaluate(() => {
            const {W, pieces: P, cam, renderer: R, pic} = PEASVIEW, scene = P.group.parent, N = 96, rt = new pic.rt.constructor(N, N), buf = new Uint8Array(N * N * 4), d = P.texd, seen = new Map(), out = [], c2 = cam.clone(); c2.fov = 40; c2.aspect = 1; c2.updateProjectionMatrix();
            for (let i = 0; i < W.n; i++) { const k = W.tex[i] + '/' + W.mat[i] + '/' + W.shape[i]; if (P.slot[i] >= 0 && !seen.has(k)) seen.set(k, i); }
            for (const o of scene.children) o.visible = o === P.group; for (const m of P.meshes) m.visible = false; scene.background = null; const eye = P.uni.uCam.value;
            for (const [k, i] of seen) for (const dmg of [0, 150]) {
                const m = P.meshes[P.meshOf[i]], r = W.rad[i] * 3.4, pics = []; m.visible = true; m.frustumCulled = false; P.setBody(i, 511); P.setDamage(i, dmg);
                for (const [x, y, z] of [[0, 400, 0], [.21, 400.1, .13], [.9, 400.7, -.6], [-3.3, 402, 5.1]]) {
                    const b = 510 * 8; d.set([0, 0, 0, 1, x, y, z, 0], b); P.btex.needsUpdate = true; c2.position.set(W.x[i] + x + r * .6, W.y[i] + y + r * .45, W.z[i] + z + r * .66); c2.lookAt(W.x[i] + x, W.y[i] + y, W.z[i] + z); c2.updateMatrixWorld(); eye.copy(c2.position);
                    R.setRenderTarget(rt); R.setClearColor(0, 0); R.clear(); R.render(scene, c2); R.readRenderTargetPixels(rt, 0, 0, N, N, buf); pics.push(buf.slice());
                }
                let lit = 0, worst = 0; for (let p = 0; p < buf.length; p += 4) if (pics[0][p + 3]) lit++; for (const q of pics.slice(1)) { let s = 0; for (let p = 0; p < buf.length; p++) if (p % 4 < 3) s += Math.abs(q[p] - pics[0][p]); worst = Math.max(worst, s / 3 / Math.max(1, lit)); }
                out.push([k + (dmg ? ' cracked' : ''), lit, +worst.toFixed(2)]); P.setBody(i, 0); P.setDamage(i, 0); m.visible = false;
            }
            R.setRenderTarget(null); return out; });
        if (!site) { const w = await page.evaluate(() => { const {V, g, tick} = PEASVIEW, out = []; V.turn = null; g.S.tool = 'hammer'; for (let i = 0; i < 60; i++) tick(1 / 60); for (const side of [1, -1]) { V.side = side; g.swing = g.num('h.T'); const n = Math.ceil(g.swing * 120) + 10; for (let i = 0; i < n; i++) { tick(1 / 120); out.push(V.bend); } } return out; });
            const step = Math.max(...w.slice(1).map((v, i) => Math.abs(v - w[i]))); ok(Math.max(...w) > .3 && Math.max(...w) < 1.9 && step < .35, `hand: the wrist gives with the blow and never breaks (at most ${Math.max(...w).toFixed(2)}, ${step.toFixed(2)} in a frame)`); if (process.env.V) console.log('wrist', Math.max(...w), step); }
        const bad = r.filter(a => a[2] > 4).sort((a, b) => b[2] - a[2]); ok(r.length > 30 && r.filter(a => a[1] > 60).length > r.length * .95, `surface ${site + 1}: they are drawn (${r.filter(a => a[1] > 60).length} of ${r.length})`); ok(!bad.length, `surface ${site + 1}: what flies keeps its look, ${bad.length} of ${r.length} do not (${bad.slice(0, 6).map(a => a[0] + ': ' + a[2]).join(', ')})`);
        if (process.env.V) console.log(site + 1, r.length, 'worst', r.sort((a, b) => b[2] - a[2]).slice(0, 8).join(' | ')); await page.context().close();
    }
}

async function loading() {
    const save = async (site, done) => { const page = await open('loading', 320, 320, false, 1, site), o = await page.evaluate(done => { const {g, W, V} = PEASVIEW; g.mute = true; for (let i = 0; i < W.n; i++) if (done || W.structs[W.st[i]].z > 35) W.vanish ? W.vanish(i) : (W.state[i] = 2, W.gone++); g.S.ui.day = done ? 1.5 : .62; g.S.done = done; if (done) g.S.ui.end = 1; Object.assign(g.pl, {x: done ? 0 : -6, y: 0, z: done ? 60 : 120, yaw: .1, pitch: .04}); V.nosave = true; return g.save(); }, done); await page.context().close(); return o; };
    const half = await save(0, false), done = await save(0, true), two = await save(1, false);
    for (const [name, w, h, site, old, how] of [['new', 1000, 560, 0, null], ['new, upright', 390, 844, 0, null], ['offices', 1000, 560, 1, null], ['half way', 844, 390, 0, half], ['the field', 1000, 560, 0, done], ['offices half way', 390, 844, 1, two], ['turned', 844, 390, 0, null, 'turn'], ['no worker', 844, 390, 0, null, 'none']]) {
        const who = 'loading, ' + name, ctx = await browser.newContext({viewport: {width: how === 'turn' ? h : w, height: how === 'turn' ? w : h}}), page = await ctx.newPage(); page.on('pageerror', e => ok(false, `${who}: no error (${e.message})`)); page.on('console', m => { if (m.type() === 'error' && !/favicon|404/.test(m.text())) ok(false, `${who}: no console error (${m.text().slice(0, 160)})`); });
        await page.addInitScript(([site, old, how]) => { if (site) localStorage.setItem('mushy_peas.at', '2'); if (old) localStorage.setItem(site ? 'mushy_peas.two' : 'mushy_peas.v1', old); if (how === 'none') delete window.Worker; else { const st = setTimeout; window.setTimeout = (f, t, ...a) => st(f, t === 1600 ? 1e6 : t, ...a); }      // the drawing is kept, to be looked at
            window.TIN = []; const look = () => { const t = document.querySelector('.tin'), b = document.querySelector('#play'); if (t && b && !(window.PEASVIEW && PEASVIEW.ready)) { TIN.push(Math.round(t.getBoundingClientRect().top) + ' ' + Math.round(t.getBoundingClientRect().height)); if (!b.disabled || getComputedStyle(b).visibility !== 'hidden') window.EARLY = 1; } requestAnimationFrame(look); }; look(); }, [site, old, how]);
        await page.goto(URL_, {waitUntil: 'commit'}); if (how === 'turn') { await page.waitForFunction(() => document.body && document.body.classList.contains('up')); await page.setViewportSize({width: w, height: h}); }
        await page.waitForFunction(() => window.PEASVIEW && PEASVIEW.ready, null, {timeout: 60000}); await page.evaluate(() => { PEASVIEW.V.manual = true; }); await page.waitForTimeout(1300);
        const r = await page.evaluate(() => { const {cam, V, W} = PEASVIEW, a = RAISE.view().cam, t = document.querySelector('.tin').getBoundingClientRect(); return {off: Math.hypot(a.x - cam.position.x, a.y - cam.position.y, a.z - cam.position.z), turn: Math.abs(a.yaw - cam.rotation.y) + Math.abs(a.pitch - cam.rotation.x), fov: Math.abs(a.fov - cam.fov), up: RAISE.up - (W.total - W.gone), tin: [Math.round(t.top) + ' ' + Math.round(t.height), TIN.at(-1), t.top, innerHeight - t.bottom], early: window.EARLY, note: document.querySelector('#note').textContent, n: (W.total - W.gone).toLocaleString('en-GB'), play: document.querySelector('#play').textContent}; });
        ok(r.off < .02 && r.turn < .02 && r.fov < .1, `${who}: it looks from where the title looks (${r.off.toFixed(3)} m, ${r.turn.toFixed(3)}, ${r.fov.toFixed(2)})`); ok(!r.early, `${who}: no button before it works`); ok(r.tin[0].split(' ').every((v, i) => Math.abs(v - r.tin[1].split(' ')[i]) < 2), `${who}: the tin stands still (${r.tin[1]} -> ${r.tin[0]})`); ok(r.tin[2] >= 0 && r.tin[3] >= 0, `${who}: and is whole in sight`);
        ok(old === done ? /Not a piece/.test(r.note) && r.play === 'Back to the field' : r.note.includes(r.n) && r.play === (old ? 'Carry on' : 'Start'), `${who}: it says what there is (${r.play}: ${r.note})`); ok(!r.up, `${who}: as many pieces go up as stand (${r.up} off)`);
        if (how !== 'none') {                                            // both pictures, small, without the hand and the tin: the same one
            await page.addStyleTag({content: '#title,#hud{visibility:hidden!important}#title *{visibility:hidden!important}#gl{transition:none!important}'}); await page.evaluate(() => { PEASVIEW.V.noHands = true; PEASVIEW.draw(1 / 30); }); const real = await page.screenshot(); await page.addStyleTag({content: '#gl{display:none!important}'}); await page.waitForTimeout(150); const drawn = await page.screenshot(); if (SHOTS) { const {writeFileSync} = await import('fs'); writeFileSync(join(SHOTS, `loading_${name}_1.png`), drawn); writeFileSync(join(SHOTS, `loading_${name}_2.png`), real); }
            const d = await page.evaluate(async l => { const [a, b] = await Promise.all(l.map(async s => { const i = new Image(); i.src = 'data:image/png;base64,' + s; await i.decode(); const c = document.createElement('canvas'); c.width = 48; c.height = 32; const g = c.getContext('2d'); g.drawImage(i, 0, 0, 48, 32); return g.getImageData(0, 0, 48, 32).data; })); let s = 0; for (let i = 0; i < a.length; i++) if (i % 4 < 3) s += Math.abs(a[i] - b[i]); return s / (48 * 32 * 3); }, [real.toString('base64'), drawn.toString('base64')]);
            ok(d < 26, `${who}: the drawing and the thing are one picture (${d.toFixed(1)} of 255 apart)`); if (process.env.V) console.log(who, d.toFixed(1), JSON.stringify(r)); }
        await ctx.close();
    }
}

const ALL = {loading, phone: () => sitting('phone', 390, 844, true, 3), sideways: () => sitting('sideways', 844, 390, true, 6), desktop: () => sitting('desktop', 1280, 720, false, 4), offices: () => sitting('offices', 390, 844, true, 5, 1), offices_desk: () => sitting('offices_desk', 1280, 720, false, 2, 1), offices_buttons: () => buttons(1), visit, buttons: () => buttons(), price, mouse, picture, surface};
const jobs = Object.keys(ALL).filter(k => !want.length || want.includes(k)); const one = async k => { const t = Date.now(); try { await ALL[k](); } catch (e) { ok(false, `${k}: ${e.message.split('\n')[0]}`); } console.log(`done ${k} (${((Date.now() - t) / 1000).toFixed(0)} s)`); };
await Promise.all(jobs.filter(k => ['phone', 'sideways', 'desktop'].includes(k)).map(one)); await Promise.all(jobs.filter(k => ['offices', 'offices_desk', 'visit'].includes(k)).map(one)); for (const k of jobs) if (['offices_buttons', 'buttons', 'price', 'mouse', 'picture', 'surface', 'loading'].includes(k)) await one(k);
await browser.close(); server.close(); console.log(fails ? `${fails} of ${n} checks failed` : `all ${n} checks passed`); process.exit(fails ? 1 : 0);
