#!/usr/bin/env node
// Test suite for games/darts.html (Oche).
//
// The board, the rules, the ways out and the arithmetic of the hand sit in the page between "core:" and "/core";
// this runs that part in Node. A wrong wire or a wrong way out does not crash, it only gives bad advice or a wrong
// score, which nobody can tell from the page. The last suite plays the page in Chromium.
//
//   npm run test:darts                  # everything, about 15 seconds
//   node test/darts.mjs rules routes    # named suites only; only `page` needs the browser
//
// Suites:
//   board   - every bed is where a real board has it, wires to the millimetre, and spot() is inside its bed
//   rules   - down to exactly zero on a double or the bull; past zero, one left or a single to finish is a bust
//   routes  - a way out is offered for exactly the scores that have one (checked against a search written here),
//             adds up, ends on a double, and is the usual one for the scores every player knows
//   hand    - where a hand of a given scatter should aim, against the published result (Tibshirani, Price and Taylor,
//             "A statistician plays darts", 2011), and that a hand that lands low is told to aim high
//   ladder  - the five rivals get harder in order, and even the first takes a leg off a beginner now and then
//   daily   - every day has a number that three darts can finish, the same one for everybody
//   page    - a flick throws and is scored, a slow release does not, keys play, a leg survives a reload, a damaged
//             save starts afresh, and today's puzzle keeps its first result
import {readFileSync} from 'node:fs';
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import path from 'node:path';

const root = path.resolve(new URL('..', import.meta.url).pathname), html = readFileSync(path.join(root, 'games/darts.html'), 'utf8');
const src = html.slice(html.indexOf('/* core:'), html.indexOf('/* /core */'));
const CORE = new Function(src + ';return CORE')(), {NUM, R, hit, spot, bed, take, route, plan, fit, worth, rng, gauss, name} = CORE;
const ALL = ['board', 'rules', 'routes', 'hand', 'ladder', 'daily', 'page'], want = process.argv.slice(2).filter(a => !a.startsWith('--'));
const on = s => !want.length || want.includes(s);
let passed = 0, failed = 0;
const ok = (c, what) => { if (c) passed++; else { failed++; console.error('FAIL ' + what); } };
const eq = (a, b, what) => ok(JSON.stringify(a) === JSON.stringify(b), `${what}: got ${JSON.stringify(a)}, wanted ${JSON.stringify(b)}`);
const at = (deg, q) => hit(Math.sin(deg * Math.PI / 180) * q, -Math.cos(deg * Math.PI / 180) * q);
const constant = (re, what) => { const m = re.exec(html); ok(m, what + ' found in the page'); return m ? JSON.parse(m[1].replace(/'/g, '"').replace(/([[,])\./g, '$10.')) : null; };

if (on('board')) {
    eq(NUM, [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5], 'the numbers go round as on every board');
    NUM.forEach((n, i) => {
        for (const d of [-8.9, 0, 8.9]) for (const [q, m] of [[16.5, 1], [98.5, 1], [99.5, 3], [106.5, 3], [107.5, 1], [161.5, 1], [162.5, 2], [169.5, 2], [170.5, 0]])
            eq(at(i * 18 + d, q), m ? {n, m, v: n * m} : {n: 0, m: 0, v: 0}, `${n} at ${q} mm, ${d} degrees`);
    });
    eq([hit(0, 0).v, hit(6, 0).v, hit(7, 0).v, hit(15.5, 0).v, hit(0, 15.95).v], [50, 50, 25, 25, 3], 'bull and ring round it');
    for (let n = 1; n <= 20; n++) for (const m of [1, 2, 3]) { const [x, y] = spot({n, m}), h = hit(x, y); ok(h.n === n && h.m === m, `the mark for ${m} x ${n} sits in its own bed`); }
    eq([name(hit(...spot(bed('Bull')))), name(hit(...spot(bed('25')))), name(hit(...spot(bed('T19'))))], ['Bull', '25', 'T19'], 'names');
}

if (on('rules')) {
    const t = (l, s) => take(l, bed(s));
    eq(t(40, 'D20'), {left: 0, out: true}, '40 on double 20'); eq(t(50, 'Bull'), {left: 0, out: true}, '50 on the bull');
    eq(t(20, '20'), {left: 20, bust: true}, 'zero on a single'); eq(t(60, 'T20'), {left: 60, bust: true}, 'zero on a treble'); eq(t(25, '25'), {left: 25, bust: true}, 'zero on the outer bull');
    eq(t(21, '20'), {left: 21, bust: true}, 'one left'); eq(t(10, 'T20'), {left: 10, bust: true}, 'past zero'); eq(t(22, '20'), {left: 2}, 'two left is fine');
    eq(take(77, hit(0, -200)), {left: 77}, 'the wall costs nothing');
}

if (on('routes')) {
    const beds = [{v: 0, d: 0}, {v: 25, d: 0}, {v: 50, d: 1}]; for (let n = 1; n <= 20; n++) beds.push({v: n, d: 0}, {v: 2 * n, d: 1}, {v: 3 * n, d: 0});
    const out = [null, new Set(beds.filter(b => b.d).map(b => b.v))]; for (const k of [2, 3]) { out[k] = new Set(out[k - 1]); for (const s of out[k - 1]) for (const b of beds) out[k].add(s + b.v); }
    for (let k = 1; k <= 3; k++) for (let s = 0; s <= 501; s++) {
        const r = route(s, k); ok(!!r === out[k].has(s), `${s} with ${k}: ${r}`);
        if (r) { let l = s; r.forEach((b, i) => { const t = take(l, bed(b)); ok(i < r.length - 1 ? t.left && !t.bust : t.out, `${s}: ${r} plays out`); l = t.left; }); ok(r.length <= k, `${s} in ${k} darts`); }
    }
    for (const s of [159, 162, 163, 165, 166, 168, 169]) eq(route(s, 3), null, `${s} has no way out`);
    for (const [s, r] of [[170, 'T20 T20 Bull'], [167, 'T20 T19 Bull'], [160, 'T20 T20 D20'], [121, 'T20 11 Bull'], [100, 'T20 D20'], [96, 'T20 D18'], [81, 'T19 D12'], [61, 'T15 D8'], [50, null], [40, 'D20'], [32, 'D16'], [2, 'D1']]) {
        const g = route(s, 3).join(' '); if (r) ok(s === 121 || s === 61 ? route(s, 3).length <= 3 : g === r, `${s} goes ${g}, usually ${r}`); else ok(['Bull', '10 D20', '18 D16'].includes(g), `50 goes ${g}`);
    }
    for (let s = 2; s <= 501; s++) for (let k = 1; k <= 3; k++) { const p = plan(s, k); ok(p.length && !take(s, bed(p[0])).bust, `${s} with ${k}: aiming at ${p} never busts by hitting it`); }
}

if (on('hand')) {
    const best = (sd, mx = 0, my = 0) => worth({mx, my, xx: sd * sd, xy: 0, yy: sd * sd}, 4).best, near = (b, s, d) => Math.hypot(b.x - spot(bed(s))[0], b.y - spot(bed(s))[1]) < d;
    ok(near(best(5), 'T20', 9), 'a steady hand aims at treble 20'); ok(near(best(26), 'T19', 26), 'a middling one at treble 19');
    { const b = best(45), c = best(80); ok(b.x < 0 && b.y > 0 && Math.hypot(b.x, b.y) < 110 && c.x < 10 && Math.hypot(c.x, c.y) < 60, `the wilder, the nearer to the bull, from the lower left (${b.x}, ${b.y}; ${c.x}, ${c.y})`); }
    { const b = best(9, 0, 20); ok(b.y < spot(bed('T20'))[1] - 10, 'darts that land low: aim higher'); }
    const r = rng(4), e = Array.from({length: 4000}, () => [7 + 10 * gauss(r), -5 + 20 * gauss(r)]), f = fit(e);
    ok(Math.abs(f.mx - 7) < 1 && Math.abs(f.my + 5) < 1.5 && Math.abs(Math.sqrt(f.xx) - 10) < 1 && Math.abs(Math.sqrt(f.yy) - 20) < 1.5, 'the scatter is measured right');
    const w = worth(f, 6), v = w.at(...spot(bed('T20'))); let sum = 0; for (let i = 0; i < 40000; i++) sum += hit(spot(bed('T20'))[0] + 7 + 10 * gauss(r), spot(bed('T20'))[1] - 5 + 20 * gauss(r)).v;
    ok(Math.abs(sum / 40000 - v) < .5, `points promised (${v.toFixed(2)}) are the points thrown (${(sum / 40000).toFixed(2)})`);
}

if (on('ladder')) {
    const START = constant(/START=(\[[\d,]+\])/, 'starts'), SKILL = constant(/SKILL=(\[\[.*?\]\])/, 'skills'), FAV = constant(/FAV=(\[.*?\])/, 'favourites');
    const leg = (r, start, sd, nerve, fav) => { let l = start, n = 0; for (;;) { const from = l; for (let d = 3; d; d--) { const rt = route(l, d), a = spot(bed(rt || l <= 60 ? plan(l, d)[0] : fav)), s = sd * (rt && rt.length === 1 ? nerve : 1), t = take(l, hit(a[0] + gauss(r) * s, a[1] + gauss(r) * s)); n++; if (t.out) return n; if (t.bust) { l = from; break; } l = t.left; } if (n > 900) return n; } };
    const r = rng(9), N = 700, win = (sd, i) => { let w = 0; for (let k = 0; k < N; k++) { const a = Math.ceil(leg(r, START[i], sd, 1, 'T20') / 3), b = Math.ceil(leg(r, START[i], SKILL[i][0], SKILL[i][1], FAV[i]) / 3); w += a < b || a === b && k % 2 ? 1 : 0; } return w / N; };
    const table = [40, 30, 22, 16, 11].map(sd => START.map((_, i) => win(sd, i)));
    if (process.argv.includes('--table')) table.forEach((t, i) => console.log('scatter ' + [40, 30, 22, 16, 11][i] + ' mm wins', t.map(v => Math.round(v * 100) + '%').join('  ')));
    table.forEach((t, j) => t.forEach((v, i) => { if (i) ok(v <= t[i - 1] + .05, `rival ${i + 1} is no easier than the one before (row ${j}: ${t.map(v => v.toFixed(2))})`); }));
    ok(table[0][0] > .3 && table[0][0] < .75, `a first-timer against Dot: ${table[0][0]}`); ok(table[2][1] > .5, `a practised hand beats Len more often than not: ${table[2][1]}`); ok(table[4][4] > .35 && table[1][4] < .08, `Queenie is a match for the best: ${table[4][4]}, ${table[1][4]}`);
}

if (on('daily')) {
    const m = /const puzzle=(day=>\{.*?\});\n/s.exec(html), f = new Function('CORE', 'route', 'return ' + m[1])(CORE, route), seen = new Set();
    for (let i = 0; i < 800; i++) { const d = new Date(Date.UTC(2026, 11, 1) + i * 864e5).toISOString().slice(0, 10), n = f(d); seen.add(n); ok(n >= 61 && n <= 136 && route(n, 3), `${d}: ${n}`); ok(f(d) === n, d + ' is the same twice'); }
    ok(seen.size > 60, 'many different numbers: ' + seen.size);
}

if (on('page')) {
    const {chromium} = createRequire(import.meta.url)('playwright');
    const srv = createServer((q, s) => { try { const f = path.join(root, decodeURIComponent(q.url.split('?')[0])); const b = readFileSync(f); s.writeHead(200, {'content-type': {html: 'text/html', js: 'text/javascript', json: 'application/json'}[f.split('.').pop()] || 'application/octet-stream'}); s.end(b); } catch { s.writeHead(404); s.end(); } });
    await new Promise(r => srv.listen(0, r)); const url = `http://localhost:${srv.address().port}/games/darts.html`, b = await chromium.launch();
    const open = async (save, q = '', o = {}) => { const c = await b.newContext({viewport: {width: 390, height: 700}, ...o}), p = await c.newPage(); p.on('pageerror', e => ok(false, 'no error on the page: ' + e.message)); if (save) await p.addInitScript(s => { if (!sessionStorage.s) { sessionStorage.s = 1; localStorage.setItem('oche.v1', s); } }, typeof save === 'string' ? save : JSON.stringify(save)); await p.goto(url + q); await p.waitForFunction(() => window.oche && oche.ready); return p; };
    const leg = (o = {}) => ({mode: 'pub', rival: 0, start: 101, left: [60, 70], turn: 0, from: 60, darts: [], log: [[60], [70]], n: [3, 3], stage: 'play', bull: [1, 2], ...o});
    const G = p => p.evaluate(() => ({stage: oche.G.stage, left: oche.G.left, n: oche.G.n, turn: oche.G.turn, darts: oche.G.darts.length}));
    const flick = async (p, [dx, dy], ms = 12) => { const [x, y] = await p.evaluate(() => [oche.L.hand.x, oche.L.hand.y + 60]); await p.mouse.move(x, y); await p.mouse.down(); for (let i = 1; i <= 6; i++) { await p.waitForTimeout(ms); await p.mouse.move(x + dx * i, y + dy * i); } if (ms > 100) await p.waitForTimeout(200); await p.mouse.up(); };
    await Promise.all([
        (async () => { for (const [what, o, d] of [['phone', {}, [0, -14]], ['sideways', {viewport: {width: 844, height: 390}}, [-14, -3]], ['sideways, straight up', {viewport: {width: 844, height: 390}}, [0, -14]], ['desktop', {viewport: {width: 1280, height: 800}}, [0, -18]]]) {
            const p = await open(null, '', o); await flick(p, d); await p.evaluate(() => oche.step(.4)); eq((await G(p)).stage, 'bull', what + ': a flick throws the first dart'); await p.context().close(); } })(),
        (async () => { const p = await open({game: leg()}); await flick(p, [0, -5], 110); eq((await G(p)).n, [3, 3], 'a slow push keeps the dart in the hand');
            await p.evaluate(() => { const T = oche.CORE.spot(oche.CORE.bed('20')); oche.throwAt(...T); oche.step(.8); }); eq((await G(p)).left[0], 40, '60 less 20'); await p.reload(); await p.waitForFunction(() => window.oche && oche.ready);
            const g = await G(p); eq([g.left[0], g.darts, g.turn], [40, 1, 0], 'the leg is there after a reload, in the middle of a turn');
            await p.evaluate(() => { oche.throwAt(...oche.CORE.spot(oche.CORE.bed('D20'))); oche.step(3); }); eq((await G(p)).stage, 'over', 'double 20 ends it'); eq(await p.evaluate(() => [oche.S.wins, oche.S.beaten, JSON.parse(localStorage['oche.v1']).game]), [1, 1, null], 'won, counted, and nothing left to resume');
            await p.waitForSelector('#b-next'); await p.click('#b-next'); eq(await p.evaluate(() => [oche.G.stage, oche.G.rival]), ['title', 1], 'on to the next pub'); await p.context().close(); })(),
        (async () => { const p = await open({game: leg({left: [20, 70], from: 20})}); await p.evaluate(() => { oche.throwAt(...oche.CORE.spot(oche.CORE.bed('T20'))); oche.step(.5); }); eq((await G(p)).left[0], 20, 'a bust puts the score back'); await p.evaluate(() => oche.step(2.6)); eq((await G(p)).turn, 1, 'and ends the turn'); await p.context().close(); })(),
        (async () => { const p = await open({game: leg()}); const a = await p.evaluate(() => [...oche.aim]); await p.keyboard.press('ArrowRight'); const c = await p.evaluate(() => [...oche.aim]); ok(c[0] > a[0], 'an arrow key moves the mark'); await p.keyboard.down('Space'); await p.waitForTimeout(150); await p.keyboard.up('Space'); await p.evaluate(() => oche.step(.6)); eq((await G(p)).n[0], 4, 'Space throws'); await p.context().close(); })(),
        (async () => { for (const s of ['{"game":{"stage":"play","mode":"pub","turn":4}}', '[]', 'x', '{"rival":99,"beaten":-3,"errs":[1,null,["a",2]],"daily":7,"game":{"mode":"pub","stage":"play","turn":0,"left":[1,0]}}']) { const p = await open(s); eq((await G(p)).stage, 'title', 'a damaged save starts afresh: ' + s.slice(0, 30)); await p.context().close(); } })(),
        (async () => { const p = await open(null, '?daily'); const s = await p.evaluate(() => oche.G.start); eq((await G(p)).stage, 'play', '?daily opens the day\'s puzzle'); await p.evaluate(() => { for (let i = 0; i < 9; i++) { oche.throwAt(0, -200); oche.step(2.5); } oche.step(2); }); eq(await p.evaluate(() => [oche.S.daily.done, oche.S.daily.won, oche.S.daily.left]), [true, false, s], 'nine darts, not out');
            await p.waitForSelector('#b-puzzle'); await p.click('#b-puzzle'); await p.evaluate(() => { for (const b of oche.CORE.route(oche.G.start, 3)) { oche.step(1); oche.throwAt(...oche.CORE.spot(oche.CORE.bed(b))); oche.step(1); } oche.step(2); }); eq(await p.evaluate(() => [oche.G.stage, oche.S.daily.won]), ['over', false], 'a second try does not change the day\'s result'); await p.context().close(); })(),
    ]);
    await b.close(); srv.close();
}
console.log(`${passed} passed, ${failed} failed`); process.exit(failed ? 1 : 0);
