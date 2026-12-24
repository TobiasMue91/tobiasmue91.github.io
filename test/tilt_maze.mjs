// Tilt Maze: the boards, the ball, and the page around them.
//   npm run test:tiltmaze            # both parts, about half a minute
//   node test/tilt_maze.mjs rules    # without a browser, about 5 seconds
//   node test/tilt_maze.mjs page     # Playwright's Chromium, own server
// rules reads <script id="core"> out of the page. A seed in a link, and a time kept for a seed, stand for one set of boards:
// PINNED holds their checksums. When they change, old links and records point to other boards, so either keep the boards or
// give the store a new key.
import {readFileSync, existsSync, statSync} from 'node:fs';
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {join, extname} from 'node:path';

const ROOT = fileURLToPath(new URL('..', import.meta.url)), PAGE = 'games/tilt_maze.html';
const html = readFileSync(join(ROOT, PAGE), 'utf8');
const Core = Function(html.match(/<script id="core">([\s\S]*?)<\/script>/)[1] + ';return Core')();
const only = process.argv[2];
let passed = 0, failed = 0;
const ok = (c, what) => { if (c) passed++; else { failed++; console.error('FAIL ' + what); } };
const {BALL, HOLE, WALL, MAX, DT, G} = Core, dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const sum = b => Core.hash(JSON.stringify([b.W, b.H, b.line.map(p => [p.x, p.y].map(v => v.toFixed(3))), b.holes.map(h => [h.n, h.x.toFixed(3), h.y.toFixed(3)]), b.walls, b.rests])).toString(36);
const PINNED = {'2026-12-24': '1ae5kdr 9pyrq7 16e8ffw 12d0xf3 11s59z7', 'rosin-3540': '1blesr5 m8ar4a zgxi0c 1s5t7lf s9wcqd', 'long board 1': '1e9s9nk'};
const five = seed => Core.course(seed).map(f => f());

if (only !== 'page') {
    // ---- boards
    let falls = 0, played = 0, sizes = [0, 0, 0, 0, 0];
    for (let k = 0; k < 60; k++) five('seed ' + k).forEach((b, i) => {
        const at = `board ${i + 1} of "seed ${k}"`;
        ok(b.line.every(p => b.holes.every(h => dist(p, h) >= HOLE + BALL - 1e-9)), `${at}: a ball on the line touches no hole`);
        ok(b.line.every(p => b.walls.every(w => Math.hypot(p.x - Math.min(w.x1, Math.max(w.x0, p.x)), p.y - Math.min(w.y1, Math.max(w.y0, p.y))) >= BALL)), `${at}: the line runs clear of the walls`);
        ok(b.line.every((p, n) => !n || dist(p, b.line[n - 1]) < 6), `${at}: the line is in one piece`);
        ok(b.holes.every((h, n) => b.holes.every((o, m) => m <= n || dist(h, o) > 2 * HOLE)), `${at}: no two holes run into each other`);
        ok(b.holes.every((h, n) => h.n === n + 1 && (!n || h.s >= b.holes[n - 1].s)), `${at}: holes are numbered along the line`);
        ok(b.rests.length === (Core.COURSE[i].rests || 0) && b.rests.every(r => dist(r, b.line[r.s]) < 1e-9 && b.holes.every(h => dist(h, r) > HOLE + BALL)), `${at}: return places lie on the line, away from holes`);
        ok(b.maker > 3 && b.maker < 60 && !Core.solve(b, 95).fell, `${at}: the maker finishes it`);
        sizes[i] += b.line.length;
        // someone less steady: the hand answers late and shakes
        const r = Core.rng('hand' + k + i), b1 = Core.newBall(b.start), h = Core.hand(b, 60, 7), late = [];
        for (let t = 0, n = 0; t < 40; t += DT, n++) {
            const w = h(b1); late.push({x: w.x + (r() - .5) * .03, y: w.y + (r() - .5) * .03});
            const ev = Core.step(b, b1, late[Math.max(0, n - 12)]);
            if (ev.fell) { falls++; break; }
            if (ev.home) break;
        }
        played++;
    });
    ok(falls < played * .25, `a slightly unsteady hand gets through most boards (${falls} falls on ${played})`);
    ok(sizes.every((s, i) => !i || s > sizes[i - 1] * .97) && sizes[4] > sizes[0] * 1.6, `boards grow longer along the course (${sizes.map(s => Math.round(s / 60))})`);
    const long = Core.make('long board 1', Core.LONG);
    ok(long.holes.length === 49, 'the long board has the 49 holes that records are counted in');
    for (const [seed, pin] of Object.entries(PINNED)) {
        const got = seed === 'long board 1' ? sum(long) : five(seed).map(sum).join(' ');
        ok(got === pin, `the boards of "${seed}" are the ones they were: got ${got}`);
    }
    // ---- the ball
    const bare = {W: 400, H: 400, cols: 10, rows: 10, holes: [], walls: [], step: new Array(121).fill(-1), line: [], goal: {x: -999, y: 0}};
    let b = Core.newBall({x: 60, y: 200});
    for (let t = 0; t < 1; t += DT) Core.step(bare, b, {x: .05, y: 0});
    const free = .5 * G * .05;
    ok(b.x - 60 > free * .5 && b.x - 60 < free, `it rolls less far in a second than without friction (${(b.x - 60).toFixed(1)} of ${free.toFixed(1)} mm)`);
    ok(b.y === 200, 'and straight');
    b.vx = 60; for (let t = 0; t < 3; t += DT) Core.step(bare, b, {x: 0, y: 0});
    ok(b.vx === 0 && b.vy === 0, 'on a level board it comes to rest');
    const x = b.x; for (let t = 0; t < 1; t += DT) Core.step(bare, b, {x: .004, y: 0}); ok(b.x === x, 'and a breath of tilt does not move it');
    for (const v of [100, 400, 900, 1600]) for (const y of [100, 131, 99]) {                     // 1600 mm/s is far beyond what any board allows
        const w = {...bare, walls: [{x0: 200 - WALL, x1: 200 + WALL, y0: 100, y1: 300}]}, q = Core.newBall({x: 150, y: 200}); q.vx = v; q.vy = (y - 100) * 3;
        let hit = 0, far = 0; for (let t = 0; t < .6; t += DT) { hit = Math.max(hit, Core.step(w, q, {x: MAX, y: 0}).hit || 0); if (q.y < 290) far = Math.max(far, q.x); }
        ok(hit > 0 && far <= 200 - WALL - BALL + 1e-6, `at ${v} mm/s it does not pass through a wall`);
    }
    const pit = {...bare, holes: [{x: 200, y: 200, n: 1}]};
    const roll = (y, v) => { const q = Core.newBall({x: 150, y}); q.vx = v; let lip = false; for (let t = 0; t < 2 && q.x < 260; t += DT) { const e = Core.step(pit, q, {x: .02, y: 0}); if (e.fell) return 'fell'; if (e.lip) lip = true; } return lip ? 'lip' : 'past'; };
    ok(roll(200, 60) === 'fell' && roll(203, 100) === 'fell', 'it falls into a hole it rolls over');
    ok(roll(200 + HOLE + .5, 80) === 'past', 'a hole its middle does not reach leaves it alone');
    ok(roll(200 + HOLE - .6, 120) === 'lip', 'a quick ball skims the rim and gets away');
}

if (only !== 'rules') {
    const {chromium} = createRequire(import.meta.url)('playwright');
    const TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.webp': 'image/webp'};
    const server = createServer((q, r) => { const f = join(ROOT, decodeURIComponent(q.url.split('?')[0])); if (!f.startsWith(ROOT) || !existsSync(f) || !statSync(f).isFile()) { r.writeHead(404); return r.end(); } r.writeHead(200, {'content-type': TYPES[extname(f)] || 'application/octet-stream'}); r.end(readFileSync(f)); });
    await new Promise(go => server.listen(0, '127.0.0.1', go));
    const url = `http://127.0.0.1:${server.address().port}/${PAGE}`;
    const browser = await chromium.launch({args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']});
    const PHONE = {viewport: {width: 390, height: 664}, hasTouch: true, isMobile: true}, DESK = {viewport: {width: 1000, height: 640}};
    const visit = async (name, kind, before, play, query = '') => {
        const c = await browser.newContext(kind), p = await c.newPage(), errs = [];
        p.on('pageerror', e => errs.push(e.message)); await p.route(/fonts\.g/, r => r.abort());
        if (before) await p.addInitScript(before);
        try { await p.goto(url + query); await p.waitForFunction(() => G.scene); await p.evaluate(blind); await play(p, (f, a) => p.evaluate(f, a), (f, t = 15000) => p.waitForFunction(f, null, {timeout: t})); } catch (e) { ok(false, `${name}: ${e.message.split('\n')[0]}`); }
        ok(!errs.length, `${name}: no errors (${errs[0]})`); await c.close();
    };
    const blind = () => { view.draw = () => { }; };        // software WebGL is slow, and no question here is about the picture
    const rolling = () => G.screen === 'play' && G.phase === 'roll' && G.ball;
    // plays with the maker's hand, many steps for every frame
    const auto = () => { let h, key; window.auto = setInterval(() => { for (let i = 0; i < 160 && !G.over && !G.paused && G.phase !== 'pan'; i++) {
        if (G.phase === 'roll' && G.ball) { const k = G.scene.key + G.rest; if (k !== key) { key = k; h = Core.hand(board(), 62, 7); } const w = h(G.ball); window.steer = () => { Hand.x = G.scene.side ? w.y : w.x; Hand.y = G.scene.side ? w.x : w.y; }; steer(); }
        tick(Core.DT); } }, 40); };

    const phone = angle => ({name: `phone, screen turned ${angle}`, before: `(() => {
        Object.defineProperty(screen.orientation, 'angle', {get: () => ${angle}}); DeviceOrientationEvent.requestPermission = async () => 'granted';
        // up, as the phone's own axes see it, from how the screen's right and lower edge are lowered against a steep, comfortable hold
        window.pose = [0, 0]; setInterval(() => {
            const [r, d] = pose, a = ${angle} * Math.PI / 180, e = .7 + d, sx = -Math.sin(r) * Math.cos(e) , sy = Math.sin(e), z = Math.cos(r) * Math.cos(e);
            const x = sx * Math.cos(a) + sy * Math.sin(a), y = -sx * Math.sin(a) + sy * Math.cos(a), deg = 180 / Math.PI;
            dispatchEvent(new DeviceOrientationEvent('deviceorientation', {alpha: 0, beta: Math.atan2(y, Math.hypot(x, z)) * deg, gamma: Math.atan2(-x, z) * deg}));
        }, 16); })()`});
    await Promise.all([
        ...[0, 90, 180, 270].map(angle => { const {name, before} = phone(angle); return visit(name, angle % 180 ? {...PHONE, viewport: {width: 740, height: 340}} : PHONE, before, async (p, ev, until) => {
            await p.tap('#go'); await until(rolling); await p.waitForTimeout(150);
            const read = async pose => { await ev(v => { window.pose = v; }, pose); await p.waitForTimeout(150); return ev(() => [Hand.mode, Hand.x, Hand.y]); };
            const [m, x0, y0] = await read([0, 0]), [, x1, y1] = await read([.12, 0]), [, x2, y2] = await read([0, .12]), [, x3] = await read([-.12, 0]), [, , y4] = await read([0, -.12]);
            ok(m === 'phone' && Math.abs(x0) < .01 && Math.abs(y0) < .01, `${name}: as it is held is level (${m} ${x0} ${y0})`);
            ok(x1 > .04 && Math.abs(y1) < .03 && x3 < -.04, `${name}: right edge down rolls right (${x1}, ${y1}, ${x3})`);
            ok(y2 > .04 && Math.abs(x2) < .03 && y4 < -.04, `${name}: lower edge down rolls down (${x2}, ${y2}, ${y4})`);
            await ev(() => { window.pose = [0, .3]; }); await p.waitForTimeout(100); await p.tap('#menu'); await p.tap('#resume');
            ok(await until(() => !G.paused && Hand.zero && Math.hypot(Hand.x, Hand.y) < .02, 5000).then(() => true, () => false), `${name}: carrying on after a pause sets it level again`);
        }); }),
        visit('phone without a sensor', PHONE, null, async (p, ev, until) => {
            await p.tap('#go'); await until(rolling);
            await ev(() => { const f = (t, x, y) => c.dispatchEvent(new PointerEvent(t, {pointerId: 1, clientX: x, clientY: y, pointerType: 'touch', bubbles: true, isPrimary: true})); window.f = f; f('pointerdown', 200, 400); f('pointermove', 250, 370); });
            await p.waitForTimeout(150); const [m, x, y] = await ev(() => [Hand.mode, Hand.x, Hand.y]);
            ok(m === 'finger' && x > .04 && y < -.02, `a drag tilts the board (${m} ${x} ${y})`);
            await ev(() => f('pointerup', 250, 370)); await p.waitForTimeout(150); ok(await ev(() => Math.hypot(Hand.x, Hand.y)) < .001, 'and letting go sets it level');
            // a fall: noted, back in under a second, the clock running on
            const was = await ev(() => { G.t = 5; const h = board().holes[1]; Object.assign(G.ball, {x: h.x, y: h.y}); G.t0 = performance.now(); return h.n; });
            await until(() => G.f[0].length === 1); await until(rolling);
            const [t, f, at] = await ev(() => [G.t, G.f[0], Math.hypot(G.ball.x - board().start.x, G.ball.y - board().start.y)]);
            ok(t > 5 && f[0] === was && at < 12, `a fall costs time and brings the ball back (${t} ${f} ${at})`);
            // half a course, a reload, the other half
            await ev(auto); await until(() => G.i === 2 && G.phase === 'roll', 30000); const before = await ev(() => [G.i, G.s]); await p.reload(); await until(() => G.scene); await ev(blind);
            ok(/carry on/i.test(await p.textContent('#go')), 'after a reload the first screen offers to carry on');
            await p.tap('#go'); await until(rolling); const after = await ev(() => [G.i, G.s, G.f[0].length, G.t]);
            ok(JSON.stringify(before) === JSON.stringify(after.slice(0, 2)) && after[2] === 1 && after[3] >= before[1][0] + before[1][1], `with the board, the times and the falls it had (${JSON.stringify([before, after])})`);
            await ev(auto); await until(() => G.over, 40000); await until(() => !$('end').hidden); const s = await ev(() => JSON.parse(localStorage['tiltmaze.v2'])), d = s.days[await ev(() => today())];
            ok(d && Math.abs(d.t - await ev(() => G.result.splits.reduce((a, b) => a + b))) < .01 && !s.runs.day, 'the finished course is kept as the day’s result, and the round is gone');
            ok(await p.locator('#table tr').count() === 6, 'the slip lists five boards');
        }),
        visit('desktop', DESK, null, async (p, ev, until) => {
            await p.click('#go'); await until(rolling); await p.waitForTimeout(200);
            ok(await ev(() => Hand.x === 0 && Hand.y === 0 && !G.running), 'the board stays level until the mouse moves, and the clock waits');
            await p.mouse.move(520, 330, {steps: 4}); await p.mouse.move(700, 330, {steps: 6}); await p.waitForTimeout(900); ok(await ev(() => Hand.mode === 'mouse' && Hand.x > .05), 'the mouse to the right tilts it right');
            for (const [key, axis, sign] of [['ArrowLeft', 'x', -1], ['d', 'x', 1], ['w', 'y', -1], ['ArrowDown', 'y', 1]]) { await p.keyboard.down(key); await p.waitForTimeout(120); const v = await ev(a => Hand[a], axis); await p.keyboard.up(key); ok(v * sign > .04, `${key} tilts it (${v})`); }
            await p.keyboard.press(']'); ok(await ev(() => sensIdx) === 2 && await ev(() => JSON.parse(localStorage['tiltmaze.v2']).feel) === 2, '] makes the tilt quicker, for good');
            await p.keyboard.press('Escape'); await until(() => !$('pause').hidden); const t = await ev(() => G.t); await p.waitForTimeout(400); ok(await ev(() => G.t) === t, 'a pause stops the clock');
            await p.keyboard.press('Escape'); await until(() => $('pause').hidden);
            await p.keyboard.press('r'); await p.waitForTimeout(100); ok(await ev(() => G.i === 0 && G.phase !== 'roll'), 'R puts the ball back');
        }),
        visit('a link with a name, an old visitor', DESK, "localStorage['tiltmaze.sens'] = 'quick'; localStorage['tiltmaze.best.rosin-3540'] = '61.2'", async (p, ev, until) => {
            ok(await ev(() => G.seed === 'rosin-3540' && sensIdx === 2), 'the link opens its boards; the tilt strength chosen on the old page still holds');
            ok(/rosin-3540/.test(await p.textContent('#go')), 'the button says which');
            await p.click('#third'); await p.fill('#name', 'Our Kitchen'); await p.click('#form .strip'); await until(rolling);
            ok(await ev(() => G.seed === 'our-kitchen') && /seed=our-kitchen/.test(p.url()), `a name typed in makes a course and an address to share (${p.url()})`);
        }, '?seed=rosin-3540'),
        visit('the long board, a damaged save', PHONE, "localStorage['tiltmaze.v2'] = '{\"feel\":9,\"runs\":{\"day\":{\"seed\":5}},\"best\":[],\"days\":null,\"long\":7'", async (p, ev, until) => {
            await p.tap('#second'); await until(rolling); await ev(() => { const h = board().holes[16]; Object.assign(G.ball, {x: h.x, y: h.y}); });
            await until(() => store.long.best); ok(await ev(() => store.long.best) === 17, 'a fall into hole 17 is a best of 17'); await until(rolling);
            ok(await ev(() => G.t === 0 && !G.running && G.lost.n === 17), 'the next ball starts at the top, the best try still drawn');
        })
    ]);
    await browser.close(); server.close();
}
console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
