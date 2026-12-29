#!/usr/bin/env node
// Year Round (games/bicycle_ride.html): the ride, the calendar and what a picture is called.
//
//   node test/bicycle_ride.mjs            # everything, under a minute on four cores
//   node test/bicycle_ride.mjs rules      # the rules alone, no browser, about 15 seconds
//
// Promises, asked of the page's own scripts without a browser: the land is the same every time; hands off the bars the
// bicycle goes all the way from the pass to the house by the sea, on the road and dry, in 12 to 16 minutes, and in 8 to 12
// when she pedals; steered wildly it never stands still for long and never rides into water; the pools of November leave the
// road dry and the blue boat floats on the last of them; no fence lets a wheel through, and none stops one where it is not drawn; every month has two things or
// more to take a picture of, each in sight from the road for 60 m or more; one ring of the bell makes the animals look (and the caption say so) and
// a second one sends them off; a caption claims no more than the picture shows; dates, weekdays and leap years are right.
// In Chromium: a picture taken on the road carries its subject, its day and its ring, and is there after a reload together
// with the place on the road; a month she lets pass has a quiet picture until she takes one; the month changes by itself, after its page was shown with
// its picture and its day ringed; she leans into a bend; steering, pedalling and the camera are taught one after the other; the year ends in a calendar that can be saved, with the dog beside it, and whose months open large, and begins again only when asked to; a damaged save starts afresh; no errors on the way.
// The eye is free: a finger or the mouse drawn anywhere looks round, all the way, and the wheel or two fingers go nearer; it stays where it was
// put until she is steered on; the bicycle has keys and, on a phone, a stick. Every bridge ends on dry land, and a tree's far shape is made of
// its near one, so that nothing jumps when one takes the other's place.
// It cannot see whether the land is beautiful. After a change to the shaders or the plants look at a year of stills.
import {readFileSync, existsSync} from 'fs';
import {createServer} from 'http';
import {createRequire} from 'module';
import {fileURLToPath} from 'url';
import {dirname, join, extname} from 'path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..'), html = readFileSync(join(ROOT, 'games/bicycle_ride.html'), 'utf8');
let passed = 0, failed = 0;
const ok = (c, what, detail = '') => { if (c) passed++; else { failed++; console.log('  FAIL  ' + what + (detail !== '' ? '\n          ' + detail : '')); } };

// ---------- the page's own rules ----------
const part = (from, to) => { const a = html.indexOf(from), b = html.indexOf(to, a); if (a < 0 || b < 0) { console.log(`  FAIL  the page has no "${a < 0 ? from : to}" any more`); process.exit(1); } return html.slice(a, b); };
const makeCore = new Function(part('function makeCore()', '/* ---------- shapes:') + ';return makeCore')(), makeRide = new Function(part('function makeRide(', '/* ---------- what one hears') + ';return makeRide')();
const Core = makeCore(); Core.bake(); const placed = Core.props(), trees = Core.plant(7), R = makeRide(Core, {trees, placed}), b = R.bike, ML = Core.ML;
{
    const C2 = makeCore(); C2.bake(); const p2 = C2.props(); let same = true; for (let i = 0; i < Core.W.H.length; i += 97) if (Core.W.H[i] !== C2.W.H[i]) same = false;
    ok(same && JSON.stringify(placed) === JSON.stringify(p2), 'the land and what stands on it are the same every time');
}
// what the bicycle does
const wetAt = () => !R.onDeck(b.x, b.z) && Core.at(Core.W.DR, b.x, b.z) < -.6;
const run = (input, T, z = -6) => { R.put(z, 3); let t = 0, side = 0, wet = 0, still = 0, worst = 0, bad = false; while (t < T && !b.home) { const i = input(t); R.step(1 / 60, i); t += 1 / 60; if (!Number.isFinite(b.x + b.y + b.z + b.yaw + b.v)) { bad = true; break; } side = Math.max(side, Math.abs(b.side)); if (wetAt()) wet++; still = b.v < .4 ? still + 1 / 60 : 0; worst = Math.max(worst, still); } return {t, side, wet, worst, bad, home: b.home, z: b.z}; };
{   // the fences: ridden at from the road, each holds; and beside the road where none is drawn the way is free
    const F = Core.FENCES, at = (z, o) => { R.put(z, 4); const n = R.near(Core.W.main, b.x, b.z, b.i), s = Math.sign(o); b.yaw = n.yaw + s * 1.1; let far = 0; for (let t = 0; t < 2.2; t += 1 / 60) { R.step(1 / 60, {push: 1, turn: s * .25}); far = Math.max(far, b.side * s); } return far; };
    const held = F.map(([a, e, o]) => [.2, .4, .6].map(k => +(Math.abs(o) - at(a + (e - a) * k, o)).toFixed(2)));
    ok(held.flat().every(d => d > .2), 'no fence lets her through', JSON.stringify(held));
    ok(html.split('Core.FENCES').length - 1 >= 3, 'the drawing, the wheels and the camera read one list of fences');
    const past = [1700, 1720, 3600, 3650].map(z => +at(z, z < 2000 ? 4.6 : -4.4).toFixed(1)); ok(past.every(d => d > 5.4), 'and where no fence stands nothing stops her', JSON.stringify(past));
}
{
    const a = run(() => ({}), 1300), p = run(() => ({push: 1}), 1300);
    ok(a.home && a.t > 720 && a.t < 960, 'hands off she reaches the house in 12 to 16 minutes', JSON.stringify(a));
    ok(a.side < 1.2 && !a.wet, 'and stays on the road', JSON.stringify(a));
    ok(p.home && p.t > 480 && p.t < 720 && p.side < 1.6, 'pedalling she is there in 8 to 12', JSON.stringify(p));
    for (const seed of [5, 6, 7, 8]) { const r = Core.rng(seed); let c = 0, till = 0; const w = run(t => { if (t > till) { till = t + .5 + r() * 3; c = (r() - .5) * 2.4; } return {turn: c}; }, 420, 480 * (seed * 2 - 10)); ok(!w.bad && !w.wet && w.worst < 12, `steered wildly (${seed}) she is never stuck and never in the water`, JSON.stringify(w)); }
    // straight against the wall of the hut: she swings off along it (without speed the bars turn nothing, and she stood there for good)
    for (const [x, z, yaw] of [[31, 158, Math.PI], [28, 142, 0], [25, 150, Math.PI / 2], [36, 151, -Math.PI / 2]]) { R.put(150, 4); Object.assign(b, {x, z, yaw}); let still = 0, worst = 0; for (let t = 0; t < 20; t += 1 / 60) { R.step(1 / 60, {turn: t < 1 ? .05 : 0}); still = b.v < .4 ? still + 1 / 60 : 0; worst = Math.max(worst, still); } ok(worst < 2, `ridden against the hut from ${x}, ${z} she gets away`, worst.toFixed(1) + ' s'); }
    // off the road and let go: she finds back
    for (let m = 0; m < 12; m++) { const w = run(t => ({turn: t < 3 ? (m & 1 ? .6 : -.6) : 0}), 40, m * ML + 300); ok(!w.wet && Math.abs(b.side) < 2.5, `let go beside the road she is back on it (${m + 1})`, 'side ' + b.side.toFixed(1)); }
}
// the pools of November lie beside the road and lower than it, and the boat floats on the last of them
{
    const L = Core.W.main; for (const q of Core.POOLS) { let near = 1e9, up = 1e9; for (let s = 0; s < L.n; s++) { const d = Core.poolD(q, L.x[s], L.z[s]); near = Math.min(near, d); if (d < 12) up = Math.min(up, L.y[s] - q.y); } ok(near > 2.5 && up > .4, `the pool at ${q.z} leaves the road dry`, `${near.toFixed(1)} m off, ${up.toFixed(2)} m below`); }
    const p = Core.props().find(p => p.id === 'boat'), q = Core.POOLS[Core.POOLS.length - 1]; ok(Core.poolD(q, p.x, p.z) < -1.5 && Math.abs(p.y - q.y) < .05, 'the blue boat is afloat');
}
// what there is to take a picture of
{
    const seen = {}; for (const s of R.subjects) if (!s.sky) seen[s.id] = 0;
    for (let z = 4; z < 5650; z += 6) { const m = R.monthAt(z), near = R.subjects.filter(s => s.m === m && s.pts && !(s.only && (z < s.only[0] || z > s.only[1]))); R.put(z, 4); R.flock(1); R.beasts(.001, 0); const e = [b.x, b.gy + 1.55, b.z]; for (const s of near) if (s.pts.some(p => { const q = p(); return q && Math.hypot(q[0] - e[0], q[1] - e[1], q[2] - e[2]) < s.far && R.clear(e, q, Math.max(1.5, s.r)); })) seen[s.id] += 6; }
    for (const [id, l] of Object.entries(seen)) ok(l >= 60, `${id} is in sight from the road`, l + ' m');
    for (let m = 0; m < 12; m++) ok(R.subjects.filter(s => s.m === m).length >= 2 && R.subjects.some(s => s.m === m && (s.live || s.id === 'balloon')), `month ${m + 1} has something alive (or a balloon) and something else to look at`);
    ok(new Set(R.subjects.map(s => s.id)).size === R.subjects.length && R.subjects.every(s => s.name && s.name.length < 28), 'every subject has a name that fits under a picture');
}
// a picture with a deer in it is a picture of a deer, the same one from behind the camera is not
{
    R.put(3990, 3); R.beasts(.01, 0); const d = R.herd.find(a => a.kind === 'stag'), e = [b.x, b.gy + 1.55, b.z], v = [d.x - e[0], d.y + 1.2 - e[1], d.z - e[2]], l = Math.hypot(...v), f = v.map(c => c / l), cam = (fwd, half) => ({eye: e, fwd, half, sun: [0, 1, 0], bow: null, night: 0});
    ok(R.inPicture(cam(f, .1), 8, b.z)?.s.id === 'stag', 'a stag in the middle is what the picture is of');
    ok(R.inPicture(cam(f.map(c => -c), .1), 8, b.z)?.s.id !== 'stag', 'a stag behind the camera is not');
    // and it says no more than one can see: a deer without her fawn is a deer
    R.put(2068, 3); R.beasts(.01, 0); const of = k => R.herd.find(a => a.kind === k), eye = [b.x, b.gy + 1.55, b.z], look = (a, h, half) => { const v = [a.x - eye[0], a.y + h - eye[1], a.z - eye[2]], l = Math.hypot(...v); return R.inPicture({eye, fwd: v.map(c => c / l), half, sun: [0, 1, 0], bow: null, night: 0}, 4, b.z)?.name; }, roe = of('roe'), fawn = of('fawn');
    ok(look(roe, .6, .2) === 'Roe deer and fawn', 'both in the picture', look(roe, .6, .2)); fawn.x += 60; ok(look(roe, .6, .2) === 'Roe deer', 'the fawn elsewhere: not in the caption', look(roe, .6, .2)); fawn.x -= 60; roe.x += 60; ok(look(fawn, .3, .15) === 'A fawn', 'the fawn alone', look(fawn, .3, .15)); roe.x -= 60;
    // a tree in the way: its crown hides what is behind it
    const T = trees; let hidden = 0, tried = 0; for (let i = 0; i < T.length && tried < 40; i += 8) { const k = T[i + 5], s = T[i + 3], h = 3.2 * Core.CROWN[k] * s; if (k !== Core.KIND.beech || T[i + 2] < 2000 || T[i + 2] > 2300) continue; tried++; const y = T[i + 1] + h * .6; if (!R.clear([T[i] - 30, y, T[i + 2]], [T[i] + 30, y, T[i + 2]], 1.5, 1)) hidden++; } ok(tried > 5 && hidden === tried, 'nothing is seen through the crown of a beech', hidden + ' of ' + tried);
    ok([100, 300, 700, 1200, 1700, 2100, 2600, 3100, 3600, 4000, 4500, 5000, 5500].map(R.placeAt).every((n, i, a) => n && n.length < 28 && a.indexOf(n) === i), 'a picture of nothing in particular says where it was taken');
    R.begin(90); ok(R.dayAt(90, 2027) === 1 && R.dayAt(479, 2027) === 31 && R.dayAt(481, 2027) === 1, 'the year begins on the first of January where she sets out'); R.begin();
}
// the bell
{
    R.put(3990, 3); R.beasts(.01, 0); const deer = R.herd.filter(a => a.kind === 'stag' || a.kind === 'hind'), far = () => deer.map(a => Math.hypot(a.x - b.x, a.z - b.z));
    R.bell(100); let t = 100; for (let i = 0; i < 60; i++) R.beasts(1 / 30, t += 1 / 30); ok(deer.every(a => a.mode === 'look'), 'one ring: the deer look up', deer.map(a => a.mode).join()); const d0 = far();
    R.bell(t); for (let i = 0; i < 120; i++) R.beasts(1 / 30, t += 1 / 30); const d1 = far(); ok(d1.every((d, i) => d > d0[i] + 6 || deer[i].gone), 'a second one: they are off', d0.map(d => d | 0) + ' -> ' + d1.map(d => d | 0));
}
// every bridge begins and ends on the land
{
    const gap = []; for (const q of Core.W.bridges) for (const t of [0, 1]) { const x = q.x0 + q.ux * q.len * t, z = q.z0 + q.uz * q.len * t, o = t ? .8 : -.8; if (Core.at(Core.W.DR, x, z) < 1) gap.push(`${Math.round(q.z)}: ends in the water`); const y0 = Core.at(Core.W.H, x + q.ux * o, z + q.uz * o), y1 = Core.at(Core.W.H, x, z); if (Math.abs(y0 - y1) > .4) gap.push(`${Math.round(q.z)}: a step of ${(y0 - y1).toFixed(2)}`); }
    ok(Core.W.bridges.length > 5 && !gap.length, 'every bridge ends on dry, level land', gap.join('; '));
}
// dates
{
    ok(R.daysIn(2028, 1) === 29 && R.daysIn(2027, 1) === 28 && R.daysIn(2100, 1) === 28 && R.daysIn(2027, 11) === 31, 'months are as long as they are, leap years too');
    let good = true; for (let y = 2024; y < 2040; y++) for (let m = 0; m < 12; m++) if (R.weekday(y, m, 1) !== (new Date(y, m, 1).getDay() + 6) % 7) good = false; ok(good, 'every month begins on the right weekday, Monday first');
    let last = 0, up = true; for (let z = 0; z < 5656; z += 2) { const v = R.monthAt(z) * 40 + R.dayAt(z, 2027); if (v < last) up = false; last = v; } ok(up && R.dayAt(1, 2027) === 1 && R.monthAt(5650) === 11 && R.dayAt(5650, 2027) >= 24, 'the days only go forward, from the first of January to Christmas');
    ok(R.yearFor(new Date(2026, 5, 30)) === 2026 && R.yearFor(new Date(2026, 6, 1)) === 2027, 'from July on it is next year\'s calendar');
}

// ---------- the page ----------
async function page() {
    let chromium; try { ({chromium} = createRequire(import.meta.url)('playwright')); } catch { console.log('  the page: skipped, Playwright is not installed'); return; }
    const TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png'};
    const server = createServer((q, s) => { const f = join(ROOT, decodeURIComponent(new URL(q.url, 'http://x').pathname)); if (!f.startsWith(ROOT) || !extname(f) || !existsSync(f)) { s.writeHead(404); return s.end(); } s.writeHead(200, {'content-type': TYPES[extname(f)] || 'application/octet-stream'}); s.end(readFileSync(f)); }).listen(0);
    const url = `http://localhost:${server.address().port}/games/bicycle_ride.html`, browser = await chromium.launch({args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']});
    const ctx = await browser.newContext({viewport: {width: 390, height: 664}, isMobile: true, hasTouch: true, acceptDownloads: true}), p = await ctx.newPage(), errors = [];
    p.on('pageerror', e => errors.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/ERR_FAILED|404/.test(m.text())) errors.push(m.text()); }); await p.route(/^https:/, r => r.abort());
    const up = () => p.waitForFunction(() => window.YR && YR.mode === 'cover' && YR.loaded, null, {timeout: 60000, polling: 200}), tap = id => p.evaluate(id => document.getElementById(id).click(), id), sim = (n, dt = .05) => p.evaluate(([n, dt]) => { YR.sim(n, dt); YR.step(1); }, [n, dt]), at = f => p.evaluate(f), till = (mode, n = 300) => p.evaluate(([m, n]) => { for (let i = 0; i < n && YR.mode !== m; i++) YR.sim(1, .05); YR.step(1); return YR.mode === m; }, [mode, n]);
    await p.goto(url); await up();
    ok(/^Bicycle Game/.test(await p.title()), 'the title is the page\'s own');
    await tap('go'); await sim(60); ok(await at(() => YR.mode) === 'ride', 'one tap and she rides');
    { const see = () => at(() => ['push', 'cam', 'block'].map(id => +!document.getElementById(id).hidden).join('')); await at(() => { YR.S.knows.turn = 1; for (let i = 0; i < 200 && document.getElementById('push').hidden; i++) YR.sim(1, .05); YR.step(1); }); const first = await see(); await p.keyboard.down('ArrowUp'); await sim(14); await p.keyboard.up('ArrowUp'); await sim(30); ok(first[0] === '1' && first[1] === '0' && (await see()).slice(0, 2) === '01', 'steering, then pedalling, then the camera: one thing at a time', first + ' ' + await see()); }
    await at(() => YR.jump(1990)); await sim(30); ok(!await at(() => document.getElementById('cam').classList.contains('up')), 'nothing about, and no ring round the camera'); await at(() => YR.jump(2560)); const ring = await p.evaluate(() => { let n = 0, was = false; for (let i = 0; i < 160; i++) { YR.sim(1, .05); YR.step(1, .001); const on = !document.getElementById('mark').hidden; if (on && !was) n++; was = on; } return [n, was]; }); ok(await at(() => document.getElementById('cam').classList.contains('up')), 'horses in sight, and a ring round it'); ok(ring[0] >= 1 && !ring[1], 'the pencil shows for a moment what it is that is worth a picture', String(ring));
    await at(() => YR.jump(3980)); await sim(20); await tap('cam'); await sim(30); ok(await at(() => { const b = [...document.querySelectorAll('#zoom button')], k = [1, 2, 4, 8].indexOf(YR.lens.want); return b.length === 4 && k > 1 && b[k].classList.contains('try'); }), 'the camera opens wide and one number of its zoom asks to be tapped', await at(() => String(YR.lens.want)));
    await at(() => document.querySelector('#zoom .try')?.click()); await sim(30); ok(await at(() => document.getElementById('tag').textContent) === 'Deer in the heather' && await at(() => !document.querySelector('#zoom .try')), 'close up it says what is in the picture, and the number is quiet', await at(() => document.getElementById('tag').textContent));
    await tap('call'); await sim(30); ok(/^(The stag looks|The hinds look) up$/.test(await at(() => document.getElementById('tag').textContent)), 'the bell is heard, and the name says so', await at(() => document.getElementById('tag').textContent));
    await tap('shut'); await sim(60); ok(/^sheet(The stag looks|The hinds look) up$/.test(await at(() => YR.mode + document.getElementById('scap').textContent)), 'the picture is in her hand, a print with its name on it');
    ok(await at(() => { const s = YR.S.shots[8]; return s.d === YR.R.dayAt(YR.R.bike.z, YR.S.y) && document.getElementById('sday').textContent.includes(s.d); }), 'and its day', await at(() => document.getElementById('sday').textContent)); ok(await at(() => { const c = YR.pics[8]; return (c.naturalWidth || c.width) > (c.naturalHeight || c.height) * 1.15; }), 'the picture is as wide as the window on the page', JSON.stringify(await at(() => [YR.pics[8].width, YR.pics[8].height])));
    await tap('ride'); await sim(60); ok(await at(() => YR.mode) === 'ride', 'and the ride goes on');
    // a month without a picture of hers gets a quiet one, which her own replaces
    await at(() => { YR.jump(1226); YR.sim(50, .05); for (let i = 0; i < 4; i++) YR.step(1); }); ok(await at(() => YR.S.shots[2]?.auto === 1 && !!YR.pics[2] && document.getElementById('print').hidden), 'March gets a quiet picture, and the page in the corner does not show it as hers', JSON.stringify(await at(() => [YR.S.shots, YR.R.bike.z]))); ok(await at(() => YR.pics[2].width >= YR.pics[8].width), 'as sharp as one of hers', JSON.stringify(await at(() => [YR.pics[2].width, YR.pics[8].width])));
    await tap('cam'); await sim(30); await tap('shut'); await sim(60); ok(await at(() => YR.S.shots[2] && !YR.S.shots[2].auto && !!YR.S.shots[2].c), 'her own takes its place'); await tap('ride'); await sim(60);
    await at(() => YR.jump(4312)); ok(await till('close') && await at(() => { YR.sim(24, .05); const o = document.querySelector('#mdays .on'); return document.getElementById('mname').textContent === 'September' && !document.getElementById('was').hidden && +o?.textContent === YR.S.shots[8].d && !o.classList.contains('auto'); }), 'at its end September\'s page shows her picture and its day with a ring'); ok(await till('card') && await at(() => document.getElementById('mname').textContent) === 'October', 'October begins with its page'); ok(await till('ride'), 'and goes on by itself'); ok(await at(() => document.getElementById('was').hidden && document.getElementById('cover').hidden), 'nothing of the page stays behind');
    await at(() => { YR.jump(4792); }); ok(await till('close') && await at(() => { YR.sim(24, .05); return document.getElementById('mname').textContent === 'October' && !document.querySelector('#mdays .on'); }), 'a month she let pass closes without a ring'); await till('ride');
    await at(() => { YR.jump(4312); delete YR.pics[8]; }); ok(await till('close') && await till('ride') && await at(() => !!YR.pics[8]), 'a picture that got lost (no storage in a private window) does not stop the month from ending'); await at(() => { YR.jump(3980); }); await sim(20); await tap('cam'); await sim(30); await tap('shut'); await sim(60); await tap('ride'); await sim(60); await at(() => YR.jump(4400)); await sim(60);
    const z = await at(() => { dispatchEvent(new Event('pagehide')); return YR.R.bike.z; }); await p.waitForTimeout(300);
    await p.reload(); await up(); ok(await at(() => document.querySelector('#go span').textContent) === 'Ride on in October', 'after a reload the cover says where she is'); await tap('go'); await sim(60);
    ok(Math.abs(await at(() => YR.R.bike.z) - z) < 60 && await at(() => !!YR.pics[8] && YR.S.shots[8].c === 'Deer in the heather'), 'the place and the picture are still there', JSON.stringify(await at(() => [YR.R.bike.z, Object.keys(YR.pics)])));
    // the eye is free: a finger anywhere turns it, all the way round, it stays where it was put, and only steering on brings the road back
    { await at(() => { YR.jump(2560); YR.sim(60); YR.S.knows.push = YR.S.knows.turn = 1; }); const drag = (dx, dy, n = 1) => p.evaluate(([dx, dy, n]) => { const c = document.getElementById('c'), ev = (t, x, y) => c.dispatchEvent(new PointerEvent(t, {pointerId: 7, clientX: x, clientY: y, bubbles: true})); for (let i = 0; i < n; i++) { ev('pointerdown', 200, 300); ev('pointermove', 200 + dx / 2, 300 + dy / 2); ev('pointermove', 200 + dx, 300 + dy); ev('pointerup', 200 + dx, 300 + dy); } YR.sim(25); YR.step(1); }, [dx, dy, n]), eye = () => at(() => { const v = YR.cam.s.v, b = YR.R.bike; return [YR.R.wrap(v.yaw - b.yaw), v.pitch, Math.hypot(v.eye[0] - b.x, v.eye[2] - b.z), YR.inp.turn]; });
        const e0 = await eye(); await drag(100, 0); const e1 = await eye(); ok(e1[0] < e0[0] - .3 && e1[3] === 0, 'a finger drawn to the right looks to the right, and does not steer', JSON.stringify([e0, e1])); await drag(0, -90); const e2 = await eye(); ok(e2[1] > e1[1] + .15, 'drawn up it looks up', JSON.stringify([e1, e2])); await sim(160); const e3 = await eye(); ok(Math.abs(e3[0] - e2[0]) < .6 && Math.abs(e3[1] - e2[1]) < .2, 'and stays where it was put', JSON.stringify([e2, e3]));
        await drag(0, 90); let round = 0, was = (await eye())[0]; for (let i = 0; i < 14; i++) { await drag(110, 0); const y = (await eye())[0]; round += Math.abs(Math.atan2(Math.sin(y - was), Math.cos(y - was))); was = y; } ok(round > 6.3, 'it goes all the way round', String(round));
        await p.evaluate(() => document.getElementById('c').dispatchEvent(new WheelEvent('wheel', {deltaY: 120, bubbles: true, cancelable: true}))); const d0 = (await eye())[2]; await p.evaluate(() => { for (let i = 0; i < 5; i++) document.getElementById('c').dispatchEvent(new WheelEvent('wheel', {deltaY: -120, bubbles: true, cancelable: true})); }); await sim(20); ok((await eye())[2] < d0 - 1, 'the wheel brings it nearer');
        await sim(70); await p.keyboard.down('ArrowLeft'); await sim(60); await p.keyboard.up('ArrowLeft'); await sim(30); ok(await at(() => !YR.cam.u) && Math.abs((await eye())[0]) < .9, 'steering on brings the road back before the wheel', JSON.stringify(await eye()));
        const st = await p.locator('#stick').boundingBox(); ok(st && st.width > 90, 'on a phone the bicycle has a stick of its own'); const push = (x, y) => p.evaluate(([x, y]) => { const s = document.getElementById('stick'), r = s.getBoundingClientRect(), o = {pointerId: 9, bubbles: true, cancelable: true, clientX: r.left + r.width * x, clientY: r.top + r.height * y}; s.dispatchEvent(new PointerEvent('pointerdown', o)); YR.sim(2); const v = [YR.inp.turn, YR.inp.push]; s.dispatchEvent(new PointerEvent('pointerup', o)); YR.sim(2); return [...v, YR.inp.turn, YR.inp.push]; }, [x, y]); const L = await push(.1, .5), U = await push(.5, .1); ok(L[0] > .7 && !L[1] && !L[2] && U[1] > .7 && !U[0] && !U[3], 'which steers and pedals, and lets go', JSON.stringify([L, U])); }
    // a tree is one shape from afar and from near: the far one is the near one with points moved together, so that nothing jumps
    ok(await at(() => YR.V.G.kinds.every(k => k[1].n < k[0].n && k[1].n > 60)), 'the far shape of every tree is made of the near one');
    // she leans into a bend: steering left tips the bicycle's own upward line to her left (it once leaned outwards, by 34 degrees)
    { await at(() => { YR.jump(2700); YR.sim(40); }); const tip = async key => { await p.keyboard.down(key); const s = await at(() => { YR.sim(24); YR.step(1); const m = YR.tilt, y = YR.R.bike.yaw; return m[4] * Math.cos(y) - m[6] * Math.sin(y); }); await p.keyboard.up(key); await at(() => YR.sim(40)); return s; }, l = await tip('ArrowLeft'), r = await tip('ArrowRight'); ok(l > .05 && r < -.05, 'she leans into the bend, not out of it', JSON.stringify([l, r])); }
    await at(() => YR.jump(5640)); await sim(500); ok(await at(() => YR.mode) === 'home', 'the road ends at the house'); await sim(200); ok(await p.locator('#hang').isVisible(), 'the calendar can be hung up'); await tap('hang'); await sim(60); ok(await at(() => YR.mode === 'end' && !!YR.V.card), 'and it hangs there on its nail, rolled up, when she comes in'); await sim(420);
    ok(await at(() => YR.mode) === 'pages' && await at(() => YR.S.done), 'the year ends in the calendar'); ok(await at(() => { const p = YR.pup(); return p && p.n > 9; }), 'on a phone the dog has followed her in, not under the calendar', JSON.stringify(await at(() => YR.pup() && [YR.pup().n, YR.pup().sit]))); const [d] = await Promise.all([p.waitForEvent('download', {timeout: 30000}).catch(() => null), tap('keep')]); ok(d && /^year-round-\d{4}\.jpg$/.test(d.suggestedFilename()), 'which can be kept');
    // each month can be seen as large as it was, turned on and back, and put away again
    { const look = () => at(() => [YR.mode, document.getElementById('cover').classList.contains('look'), document.getElementById('mname').textContent, document.getElementById('mcap').textContent, document.getElementById('pages').hidden].join()), own = await at(() => Object.keys(YR.S.shots).filter(m => YR.pics[m]).map(m => [+m, YR.S.shots[m].c])), NAMES = 'January February March April May June July August September October November December'.split(' ');
        const [m, c] = own[own.length - 2], [n, e] = own[own.length - 1]; ok(own.length > 1, 'the calendar has pictures to look at'); await p.evaluate(m => document.querySelectorAll('.mini')[m].click(), m); await sim(20); ok(await look() === ['pages', true, NAMES[m], c, true].join(), 'a month of the finished calendar opens as large as it was', await look());
        await tap('next'); await sim(40); ok(await look() === ['pages', true, NAMES[n], e, true].join() && await p.locator('#next').isDisabled(), 'one leafs on to the next', await look()); await p.keyboard.press('ArrowLeft'); await sim(40); ok((await look()).includes(NAMES[m]), 'and back', await look());
        await p.keyboard.press('Escape'); await sim(5); ok(await at(() => YR.mode === 'pages' && document.getElementById('cover').hidden && !document.getElementById('pages').hidden && YR.S.done), 'Escape puts the whole year back', await look()); }
    await tap('on'); await sim(80); ok(await at(() => !YR.S.done && !Object.keys(YR.S.shots).length && YR.R.bike.z < 200), 'another year starts with empty pages in January', JSON.stringify(await at(() => [YR.S, YR.R.bike.z])));
    await p.setViewportSize({width: 390, height: 844}); await at(() => YR.jump(5640)); await sim(500); await tap('hang'); await sim(40); await p.touchscreen.tap(200, 400); await sim(40); ok(await at(() => YR.mode) === 'pages', 'a tap skips the way in'); ok(await at(() => { const p = YR.pup(); return p && p.n === 8; }), 'and on a tall phone the dog sits under the calendar'); await p.setViewportSize({width: 390, height: 664}); await tap('on'); await sim(80);
    await at(() => { localStorage.setItem('bicycle_ride.v1', '{"z":"far","shots":[1,{'); }); await p.addInitScript(() => localStorage.setItem('bicycle_ride.v1', '{"z":"far","shots":{"3":7}}')); await p.reload(); await up(); await tap('go'); await sim(40);
    ok(await at(() => YR.mode === 'ride' && Number.isFinite(YR.R.bike.z)), 'a damaged save starts afresh');
    ok(!errors.length, 'no errors on the way', errors.slice(0, 4).join(' | ')); await browser.close(); server.close();
}
if (!process.argv.includes('rules')) await page();
console.log(`${passed} passed${failed ? `, ${failed} failed` : ''}`); process.exit(failed ? 1 : 0);
