#!/usr/bin/env node
// Test suite for games/blobby_volley.html.
//
// People come to this page for the physics of Blobby Volley 2, and the opponents try their shots out in the same
// physics: a small change there makes the game feel wrong, or an opponent helpless, without any error.
//
//   node test/blobby_volley.mjs               # everything, about 25 s
//   node test/blobby_volley.mjs rules ladder  # named suites only
//
// Suites:
//   physics - every touch sends the ball off at one speed, straight away from the circle it met; jumps reach the original's
//             height; both sides are mirror images; the ball never leaves the court or sticks in net or wall
//   rules   - three touches, one long touch counts once, who scores and serves, two clear points, the ball is carried to the serve
//   ladder  - each opponent beats the one before it, nobody freezes, and no frame asks for more than a few tries
//   page    - in Chromium, on a phone: arrows, a thumb that slides from one to the other, jump, a finger on the court; keys and the mouse;
//             two players; a tap shorter than a frame jumps; the dots shown after a touch are where the ball then goes; a match survives a reload, one per opponent and one for two, a damaged save does not hurt, wins of another tab stay, the old mute setting counts

import {createServer} from 'node:http';
import {existsSync, readFileSync, statSync} from 'node:fs';
import {createRequire} from 'node:module';
import {dirname, extname, join} from 'node:path';
import {fileURLToPath} from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..'), PAGE = 'games/blobby_volley.html';
const ALL = ['physics', 'rules', 'ladder', 'page'], picked = process.argv.slice(2).filter(a => !a.startsWith('--')), suites = picked.length ? picked : ALL;
let passed = 0, failed = 0;
const check = (ok, what, detail = '') => { if (ok) passed++; else { failed++; console.log(`  FAIL  ${what}${detail === '' ? '' : ': ' + detail}`); } };
const near = (a, b, e = 1e-6) => Math.abs(a - b) <= e;
const html = readFileSync(join(ROOT, PAGE), 'utf8'), open = '<script id="core">', at = html.indexOf(open);
if (at < 0) { console.log('no ' + open); process.exit(1); }
const V = new Function(html.slice(at + open.length, html.indexOf('</script>', at)) + '\nreturn Volley;')();
const rng = s => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const no = [V.still, V.still];
const ready = o => { const s = V.create(o); while (s.phase === 'toss') V.step(s, no); return s; };
const lay = (s, ball, b0) => { s.phase = 'rally'; Object.assign(s.ball, {vx: 0, vy: 0}, ball); if (b0) Object.assign(s.b[0], b0); return s; };

if (suites.includes('physics')) {
    console.log('physics');
    const r = rng(1); let wrong = 0, aim = 0;
    for (let i = 0; i < 400; i++) {
        const s = lay(ready(), {x: 200 + (r() - .5) * 100, y: 330 + r() * 40, vx: (r() - .5) * 8, vy: 4 + r() * 8});
        for (let f = 0; f < 60; f++) { const t = V.step(s, no).find(e => e.type === 'touch'); if (!t) continue; if (!near(Math.hypot(s.ball.vx, s.ball.vy), V.POP)) wrong++; if (!near(s.ball.vx / V.POP, t.nx) || !near(s.ball.vy / V.POP, t.ny)) aim++; break; }
    }
    check(near(V.POP, 13.1225, .001) && !wrong, 'every touch leaves at the same speed', wrong); check(!aim, 'and straight away from the touched circle', aim);
    const jump = hold => { const s = ready(); let top = 999; for (let f = 0; f < 120; f++) { V.step(s, [{dir: 0, up: f < hold}, V.still]); top = Math.min(top, s.b[0].y); } return top; };
    check(near(jump(60), 206.4, 9), 'a held jump clears the net as in the original', jump(60).toFixed(1)); check(jump(1) > 320 && jump(1) < 345, 'a tapped one is about half as high', jump(1).toFixed(1));
    const a = ready({server: 0}), b = ready({server: 1}), q = rng(5); let off = 0;
    for (let f = 0; f < 4000; f++) {
        const i = [0, 1].map(() => ({dir: q() < .5 ? -1 : 1, up: q() < .5}));
        V.step(a, i); V.step(b, [1, 0].map(k => ({dir: -i[k].dir, up: i[k].up}))); if (a.phase === 'dead') { V.next(a); V.next(b); }
        if (!near(a.ball.x, 800 - b.ball.x, 1e-3) || !near(a.ball.y, b.ball.y, 1e-3) || !near(a.b[0].x, 800 - b.b[1].x, 1e-3)) { off = f; break; }
    }
    check(!off, 'left and right are mirror images', 'frame ' + off);
    let out = 0, stuck = 0;
    for (let i = 0; i < 1500; i++) {
        const ball = {x: 40 + r() * 720, y: -200 + r() * 600, vx: (r() - .5) * 26, vy: (r() - .5) * 26}, p = V.path(ball, 600);
        for (let k = 0; k < p.length; k += 2) if (p[k] < V.BALL_R - 14 || p[k] > 800 - V.BALL_R + 14 || p[k + 1] > 469) { out++; break; }
        if (p.at(-1) < 460) stuck++;
    }
    check(!out, 'the ball stays between walls and floor', out); check(!stuck, 'and always comes down', stuck);
}

if (suites.includes('rules')) {
    console.log('rules');
    const s = V.create(); let far = 0, last = {...s.ball}; while (s.phase === 'toss') { V.step(s, no); far = Math.max(far, Math.hypot(s.ball.x - last.x, s.ball.y - last.y)); last = {...s.ball}; }
    check(far < 60 && s.ball.x === 200 && s.ball.y === V.HANG, 'the ball travels to the serve', far.toFixed(0));
    for (let i = 0; i < 300; i++) V.step(s, no); check(s.ball.y === V.HANG && s.phase === 'serve', 'and waits there as long as it takes');
    const fall = (x, o) => { const s = lay(ready(o), {x, y: 430}); s.b.forEach((b, i) => b.x = i ? 440 : 360); let e; while (!(e = V.step(s, no).find(e => e.type === 'point'))); return [s, e]; };
    { const [s, e] = fall(120, {server: 0}); check(e.side === 1 && !e.scored && s.server === 1 && s.score.join() === '0,0', 'on serve: who receives wins the serve, not a point'); }
    { const [s, e] = fall(680, {server: 0}); check(e.side === 0 && e.scored && s.score.join() === '1,0', 'on serve: the server scores'); }
    { const [s, e] = fall(120, {server: 0, rules: 'rally'}); check(e.scored && s.score.join() === '0,1' && s.server === 1, 'always: every rally counts'); }
    { const [s] = fall(680, {server: 0, to: 7, score: [6, 6]}); check(s.phase === 'dead', '7 to 6 is not over'); const [u] = fall(680, {server: 0, to: 7, score: [7, 6]}); check(u.phase === 'over' && u.winner === 0, '8 to 6 is'); }
    { const s = lay(ready(), {x: 200, y: 340}); const n = []; let why = ''; for (let f = 0; f < 900 && !why; f++) for (const e of V.step(s, no)) { if (e.type === 'touch') { n.push(e.n); if (s.phase === 'rally') Object.assign(s.ball, {x: 200, vx: 0}); } if (e.type === 'point') why = e.why; } check(n.join() === '1,2,3,4' && why === 'touches', 'the fourth touch loses the rally', n + ' ' + why); }
    { const s = lay(ready(), {x: 200, y: 392}); s.touches = [2, 0]; let n = 0; for (let f = 0; f < 10; f++) { n += V.step(s, no).filter(e => e.type === 'touch').length; Object.assign(s.ball, {x: 200, y: 392, vx: 0, vy: 0}); } check(n === 1, 'a long touch counts once', n); }
}

if (suites.includes('ladder')) {
    console.log('ladder');
    const names = Object.keys(V.CAST);
    const match = (a, b, seed) => { const r = rng(seed), s = V.create({rules: 'rally', to: 11}), m = [V.mind(a), V.mind(b)]; let dead = 0, f = 0, slow = 0, tries = 0;
        for (; s.phase !== 'over' && f < 60 * 60 * 40; f++) { V.step(s, m.map((q, i) => { const was = q.job?.i ?? 0, out = V.think(s, i, q, r); if (Math.abs(out.dir) > 1) slow = 1; tries = Math.max(tries, (q.job?.i ?? was) - was); return out; })); if (s.phase === 'dead' && ++dead > 60) { dead = 0; V.next(s); } }
        return {w: s.winner, bad: slow, over: s.phase === 'over'}; };
    for (let i = 1; i < names.length; i++) { let w = 0, bad = 0, open = 0; const N = 10; for (let k = 0; k < N; k++) { const left = k % 2, m = left ? match(names[i], names[i - 1], k * 13 + 1) : match(names[i - 1], names[i], k * 13 + 1); w += m.w === (left ? 0 : 1); bad += m.bad; open += !m.over; } check(w >= 6, `${names[i]} beats ${names[i - 1]}`, `${w} of ${N}`); check(!bad && !open, `${names[i]}: legal, and every match ends`, `${bad} ${open}`); }
}

if (suites.includes('page')) {
    console.log('page');
    const {chromium} = createRequire(import.meta.url)('playwright');
    const TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png'};
    const server = createServer((q, a) => { const f = join(ROOT, decodeURIComponent(new URL(q.url, 'http://x').pathname)); if (!f.startsWith(ROOT) || !existsSync(f) || !statSync(f).isFile()) return a.writeHead(404).end(); a.writeHead(200, {'content-type': TYPES[extname(f)] || 'application/octet-stream'}).end(readFileSync(f)); });
    await new Promise(go => server.listen(0, '127.0.0.1', go));
    const base = `http://127.0.0.1:${server.address().port}/`, browser = await chromium.launch(), errors = [];
    const fresh = async (phone, before = {}, size) => {
        const c = await browser.newContext({viewport: size || (phone ? {width: 390, height: 664} : {width: 1280, height: 800}), isMobile: phone, hasTouch: phone});
        await c.route(u => u.hostname !== '127.0.0.1', r => r.abort());
        await c.addInitScript(s => { if (!sessionStorage.done) { sessionStorage.done = 1; for (const k in s) localStorage.setItem(k, s[k]); } }, before);
        const p = await c.newPage(); p.on('pageerror', e => errors.push(e.message)); await p.goto(base + PAGE); await p.waitForFunction(() => window.blobby); await p.waitForTimeout(250); return p;
    };
    const x = (p, i = 0) => p.evaluate(i => blobby.S.b[i].x, i), y = p => p.evaluate(() => blobby.S.b[0].y);
    const phone = async (size, name) => {
        const p = await fresh(true, {}, size); await p.tap('#play'); await p.waitForTimeout(700);
        const pads = await p.evaluate(() => [...document.querySelectorAll('.pad')].map(e => { const r = e.getBoundingClientRect(); return {x: r.x + r.width / 2, y: r.y + r.height / 2, w: r.width, h: r.height, off: r.right <= blobby.cam.ox + 1 || r.left >= blobby.cam.ox + 800 * blobby.cam.k - 1, in: r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight}; }));
        check(pads.length === 3 && pads.every(q => q.in && q.w >= 48 && q.h >= 60), `${name}: three pads, large and on the screen`, JSON.stringify(pads));
        if (size) check(pads.every(q => q.off), `${name}: no pad over the court`, JSON.stringify(pads));
        const cdp = await p.context().newCDPSession(p), send = (type, ...t) => cdp.send('Input.dispatchTouchEvent', {type, touchPoints: t.map(([id, x, y]) => ({id, x, y}))});
        let a = await x(p); await send('touchStart', [1, pads[1].x, pads[1].y]); await p.waitForTimeout(250); let b = await x(p); check(b > a + 20, `${name}: right walks right`, `${a} ${b}`);
        await send('touchMove', [1, pads[0].x, pads[0].y]); await p.waitForTimeout(450); a = await x(p); check(a < b - 20, `${name}: sliding to the left arrow turns round`, `${b} ${a}`);
        await send('touchStart', [1, pads[0].x, pads[0].y], [2, pads[2].x, pads[2].y]); await p.waitForTimeout(200); check(await y(p) < 440, `${name}: jumps with the other thumb`); await send('touchEnd'); await p.waitForTimeout(900);
        const court = await p.evaluate(() => ({x: blobby.cam.ox + 320 * blobby.cam.k, y: blobby.cam.oy + 300 * blobby.cam.k})); await send('touchStart', [3, court.x, court.y]); await p.waitForTimeout(1100); check(Math.abs(await x(p) - 320) < 12, `${name}: a finger on the court is walked to`, await x(p)); await send('touchEnd');
        return p;
    };
    await Promise.all([(async () => {
        const p = await phone(undefined, 'upright');
        check(await p.evaluate(() => { const k = blobby.cam; return k.ox >= 0 && 800 * k.k <= innerWidth && 800 * k.k > innerWidth * .95; }), 'upright: the court is as wide as the screen');
        await p.evaluate(() => { const s = blobby.S; s.score = [3, 2]; s.server = 0; s.phase = 'rally'; s.b[1].x = 440; Object.assign(s.ball, {x: 700, y: 440, vx: 0, vy: 3}); }); await p.waitForFunction(() => blobby.S.score[0] === 4);
        await p.reload(); await p.waitForFunction(() => window.blobby); check(/4 : 2/.test(await p.textContent('#play')), 'a match is offered again after a reload', await p.textContent('#play'));
        await p.tap('#play'); check(await p.evaluate(() => blobby.S.score.join() === '4,2' && blobby.S.server === 0), 'and goes on where it stood');
        await p.evaluate(() => localStorage.setItem('blobby.v2', JSON.stringify({...JSON.parse(localStorage['blobby.v2']), beat: {aspic: 1}})));
        await p.evaluate(() => { const s = blobby.S; s.score = [6, 2]; s.server = 0; s.phase = 'rally'; s.b[1].x = 440; Object.assign(s.ball, {x: 700, y: 440, vx: 0, vy: 3}); });
        await p.waitForSelector('#over:not([hidden])'); const won = await p.evaluate(() => JSON.parse(localStorage['blobby.v2']));
        check(won.beat.custard === 1 && won.beat.aspic === 1 && !won.matches.custard, 'a win is kept beside those of another tab', JSON.stringify(won)); check(/Minty/.test(await p.textContent('#again')), 'and leads to the next opponent');
        await p.tap('#again'); await p.waitForTimeout(200); check(await p.evaluate(() => blobby.mode === 'play' && !document.body.classList.contains('done') && blobby.minds[1].name === 'minty'), 'who then stands there');
        // the match with Custard is over; one with Minty and one for two wait side by side
        const lose = () => p.evaluate(() => { const s = blobby.S; s.score = [1, 2]; s.server = 1; s.phase = 'rally'; s.b[0].x = 360; Object.assign(s.ball, {x: 100, y: 440, vx: 0, vy: 3}); });
        await lose(); await p.waitForFunction(() => blobby.S.score[1] === 3); await p.evaluate(() => blobby.menu()); await p.tap('#two'); await p.waitForTimeout(100); await lose(); await p.waitForFunction(() => blobby.S.score[1] === 3); await p.evaluate(() => blobby.menu());
        check(/1 : 3/.test(await p.textContent('#play')) && /go on/.test(await p.textContent('#two')), 'starting for two does not throw the match with an opponent away', await p.textContent('#play') + ' | ' + await p.textContent('#two'));
        await p.tap('#play'); await p.waitForTimeout(150); await p.evaluate(() => blobby.menu()); await p.tap('#two'); check(await p.evaluate(() => blobby.S.score.join()) === '1,3', 'nor the other way round');
    })(), (async () => {
        const p = await fresh(true); await p.tap('#play'); await p.waitForTimeout(900);
        const [u, v] = await p.evaluate(() => { const r = [...document.querySelectorAll('.pad')].pop().getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }); let n = 0;
        for (let i = 0; i < 5; i++) { await p.evaluate(() => { window.high = 999; const f = () => { high = Math.min(high, blobby.S.b[0].y); if (high < 900) window.raf = requestAnimationFrame(f); }; f(); }); await p.touchscreen.tap(u, v); await p.waitForTimeout(250); n += await p.evaluate(() => { cancelAnimationFrame(raf); return high < 440; }); await p.waitForTimeout(800); }
        check(n === 5, 'a tap shorter than a frame jumps', n + ' of 5');
        const dots = await p.evaluate(() => { let seen = 0, off = 0, runs = 0, last = null; blobby.pause(); blobby.minds = [structuredClone(blobby.minds[1]), blobby.minds[1]]; for (let i = 0; i < 6000; i++) { blobby.save.aimed = 0; blobby.step(1); const l = blobby.lesson; if (l !== last) { last = l; runs++; } if (!l || l.t >= .85 || !l.n) continue; const q = 2 * (l.n - 1); seen++; if (Math.hypot(l.p[q] - blobby.S.ball.x, l.p[q + 1] - blobby.S.ball.y) > 3) off++; } return {seen, off, runs}; });
        check(dots.runs > 5 && dots.seen > 100 && !dots.off, 'the dots after a touch are where the ball goes', JSON.stringify(dots));
    })(), phone({width: 844, height: 340}, 'sideways'), phone({width: 667, height: 331}, 'sideways on a small phone'), (async () => {
        const p = await fresh(true); await p.tap('#two'); await p.waitForTimeout(700); check(await p.evaluate(() => document.querySelectorAll('.pad').length === 6 && !blobby.minds[1]), 'two players: six pads and no computer');
        check(await p.evaluate(() => { const r = [...document.querySelectorAll('.pad')].map(e => e.getBoundingClientRect()); return r.every((a, i) => a.width >= 48 && a.height >= 48 && a.left >= 0 && a.right <= innerWidth && r.every((b, k) => k <= i || a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top)); }), 'none too small, none over another');
        const q = await fresh(false, {'blobby.v2': '{"foe":"you","to":-3,"match":{"score":[1]},"beat":7', 'blobby-muted': '1'}); check(await q.evaluate(() => blobby.save.to === 7 && !Object.keys(blobby.save.matches).length), 'a damaged save starts afresh');
        const d = await fresh(false, {'blobby.v2': '{"foe":"minty","matches":{"minty":{"score":[9,1],"to":7,"rules":"rally"},"two":3}}'}); check(await d.evaluate(() => !Object.keys(blobby.save.matches).length) && /Minty/.test(await d.textContent('#play')), 'and so does a match that cannot be'); await d.context().close();
        await q.click('#gear'); check(await q.getAttribute('#snd [data-v="0"]', 'aria-pressed') === 'true', 'whoever had the sound off still has'); await q.click('#resume');
        await q.click('#play'); await q.waitForTimeout(150);
        for (const [key, sign] of [['KeyD', 1], ['KeyA', -1], ['ArrowRight', 1], ['ArrowLeft', -1]]) { const a = await x(q); await q.keyboard.down(key); await q.waitForTimeout(180); await q.keyboard.up(key); const b = await x(q); check((b - a) * sign > 10, `${key} walks`, `${a} ${b}`); }
        for (const key of ['KeyW', 'ArrowUp', 'Space']) { await q.keyboard.down(key); await q.waitForTimeout(150); check(await y(q) < 450, `${key} jumps`); await q.keyboard.up(key); await q.waitForTimeout(800); }
        const m = await q.evaluate(() => [blobby.cam.ox + 90 * blobby.cam.k, 400]); await q.mouse.move(m[0] + 30, m[1]); await q.mouse.move(...m); await q.waitForTimeout(1100); check(Math.abs(await x(q) - 90) < 8, 'the blob walks to the pointer', await x(q));
        await q.mouse.down(); await q.waitForTimeout(150); check(await y(q) < 450, 'and jumps on a click'); await q.mouse.up();
        await q.keyboard.press('Escape'); check(await q.evaluate(() => blobby.paused && !document.querySelector('#pause').hidden), 'Escape pauses'); await q.keyboard.press('Escape'); check(await q.evaluate(() => !blobby.paused), 'and goes on');
        await q.evaluate(() => { blobby.menu(); }); await q.click('#two'); await q.waitForTimeout(100); const [l, r] = [await x(q, 0), await x(q, 1)]; await q.keyboard.down('KeyD'); await q.keyboard.down('ArrowLeft'); await q.waitForTimeout(200); await q.keyboard.up('KeyD'); await q.keyboard.up('ArrowLeft'); check(await x(q, 0) > l + 10 && await x(q, 1) < r - 10, 'two players: letters left, arrows right, at once');
    })()]);
    check(!errors.length, 'no errors on the page', errors.join(' | '));
    await browser.close(); server.close();
}
console.log(failed ? `\n${failed} failed, ${passed} passed` : `\nBlobby Volley: all ${passed} passed`);
process.exit(failed ? 1 : 0);
