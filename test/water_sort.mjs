// Glass Act, the water sort game: the rules, the deals, the tunes and the page around them.
//   npm run test:watersort            # both parts, about 7 seconds
//   node test/water_sort.mjs rules    # without a browser, about a second
//   node test/water_sort.mjs page     # Playwright's Chromium, own server
// rules reads <script id="core"> out of the page: pours by hand (hidden layers, padlocks, who goes on stage when), that random play never
// loses or invents a drop, that all 36 songs can be sorted without the spare bottle and get harder, and that every tune has as many
// chords as bars and full bars. A saved game is a list of pours, so the deals may not change: PINNED holds their checksum. When it does
// change, either keep the deals or give the save a new key.
// page: deals of the day can be solved, a round survives a reload and can be given up, a dead end offers the way back and takes it, undo
// brings a player down from the stage, a whole song by taps ends in the finale with the par and opens the next one, a damaged save.
import {readFileSync, existsSync, statSync} from 'node:fs';
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {join, extname} from 'node:path';

const ROOT = fileURLToPath(new URL('..', import.meta.url)), PAGE = 'games/water_sort.html';
const {Core, SONGS, Tune, TRACKS} = Function(readFileSync(join(ROOT, PAGE), 'utf8').match(/<script id="core">([\s\S]*?)<\/script>/)[1] + ';return {Core, SONGS, Tune, TRACKS}')();
const only = process.argv[2];
let passed = 0, failed = 0;
const ok = (c, what) => { if (c) passed++; else { failed++; console.error('FAIL ' + what); } };
const eq = (a, b, what) => ok(JSON.stringify(a) === JSON.stringify(b), `${what}: got ${JSON.stringify(a)}, wanted ${JSON.stringify(b)}`);
const PINNED = '8osxfu';

if (only !== 'page') {
    // ---- pours
    const state = (b, hid = [], lock = []) => ({b: b.map(x => [...x].map(Number)), hid: b.map((_, i) => hid[i] || 0), lock: b.map((_, i) => lock[i] ?? -1), out: b.map(() => 0), band: []});
    let s = state(['0011', '221', '', '2']);
    eq(Core.pour(s, 0, 1).n, 1, 'only as much is poured as fits'); eq(s.b.slice(0, 2), [[0, 0, 1], [2, 2, 1, 1]], 'and the rest stays');
    ok(!Core.pour(s, 1, 3), 'a colour goes on its own colour only'); ok(!Core.pour(s, 2, 0) && !Core.pour(s, 0, 0), 'nothing comes out of an empty bottle, nor into itself');
    s = state(['0001', '1', '']); let r = Core.pour(s, 0, 1); eq([r.joined, s.band, s.out], [-1, [], [0, 0, 0]], 'three of a colour do not make a player');
    s = state(['0002', '0', '']); s.b[0] = [1, 0, 0, 0]; r = Core.pour(s, 0, 1); eq([r.n, r.joined, s.out[1]], [3, 0, 1], 'a full bottle of one colour goes on stage');
    ok(!Core.pour(s, 0, 1) && !Core.pour(s, 1, 2), 'and takes no more part in the pouring');
    s = state(['2201', '1', ''], [3]); r = Core.pour(s, 0, 1); eq([r.shown, s.hid[0]], [1, 2], 'pouring the top off shows the layer below'); s = state(['2201', '1', ''], [3]); s.b[0] = [0, 2, 2, 1]; r = Core.pour(s, 0, 1); eq([r.shown, s.hid[0]], [2, 1], 'and all of its colour');
    s = state(['0001', '222', '02', '1'], [0, 0, 0, 0], [-1, -1, -1, 2]); ok(!Core.pour(s, 0, 3), 'nothing goes into a locked bottle'); r = Core.pour(s, 2, 1); eq([r.joined, r.opened, s.lock[3]], [2, [3], -1], 'the player on its padlock opens it'); ok(Core.pour(s, 0, 3), 'and then it does');
    s = state(['0022', '2200', '']); eq(Core.solve(s).length, 3, 'the shortest of all puzzles'); ok(Core.solve(state(['0101', '1010'])) === null, 'no way is no way');

    // ---- nothing is lost
    for (let k = 0; k < 200; k++) {
        const rnd = Core.rng('play' + k), d = Core.deal('drops' + k, {n: 3 + k % 7, murky: k % 5, locks: k % 3}), n = Math.max(...d.b.flat()) + 1;
        for (let i = 0; i < 80; i++) { const m = []; d.b.forEach((_, a) => d.b.forEach((_, z) => Core.pourable(d, a, z) && m.push([a, z]))); if (!m.length) break; Core.pour(d, ...m[rnd() * m.length | 0]); }
        const count = Array(n).fill(0); d.b.flat().forEach(c => count[c]++);
        ok(count.every(c => !c || c === 4) && d.b.every(b => b.length <= 4) && d.b.every((b, i) => d.hid[i] < Math.max(1, b.length)), `game ${k}: four of every colour, no bottle over its brim, no top hidden`);
        ok(d.band.every((c, i) => d.band.indexOf(c) === i && !d.lock.includes(c)), `game ${k}: who plays is there once, and his padlock is open`);
    }

    // ---- the 36 songs
    eq([SONGS.length, TRACKS.length], [36, 36], 'songs and deals');
    let sum = 0; const hard = [];
    TRACKS.forEach((t, i) => {
        const d = Core.deal(`t${i + 1}:${t.k}`, t), way = Core.solve(d), at = `song ${i + 1}`; for (const c of JSON.stringify(d)) sum = Math.imul(sum ^ c.charCodeAt(0), 16777619) >>> 0;
        ok(Core.fine(d), `${at}: no bottle is finished before the start`); ok(way, `${at} can be sorted`); if (!way) return;
        const c = Core.copy(d); ok(way.every(m => Core.pour(c, ...m)) && Core.solved(c), `${at}: the way leads to the end`);
        ok(new Set(c.band).size === t.n, `${at}: the whole band plays`); hard.push(Core.ease(d, Core.rng('hard' + i), 60));
    });
    eq(sum.toString(36), PINNED, 'the deals are the ones saved games were played on');
    const part = (a, b) => hard.slice(a, b).reduce((x, y) => x + y, 0) / (b - a), six = [0, 6, 12, 18, 24, 30].map(i => part(i, i + 6));
    ok(six.every((x, i) => !i || x < six[i - 1] + .02) && six[0] > .7 && six[5] < .15, `who never thinks ahead gets through less and less often: ${six.map(x => x.toFixed(2))}`);

    // ---- the tunes
    for (const song of SONGS) {
        const a = Tune.arrange(song); eq(a.chords, a.bars, `${song.t}: a chord for every bar`);
        ok(a.sums.every(x => Math.abs(x - song.m) < 1e-6), `${song.t}: every bar is full`); ok(a.parts.length === 9 && a.parts.every(p => p.length), `${song.t}: a part for each of the nine`);
    }
    ok(new Set(SONGS.map(x => x.t)).size === 36, 'no song twice');
}

if (only !== 'rules') {
    const {chromium} = createRequire(import.meta.url)('playwright');
    const TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.webp': 'image/webp'};
    const server = createServer((q, r) => { const f = join(ROOT, decodeURIComponent(new URL(q.url, 'http://x').pathname)); if (!f.startsWith(ROOT) || !existsSync(f) || !statSync(f).isFile()) { r.writeHead(404).end(); return; } r.writeHead(200, {'content-type': TYPES[extname(f)] || 'application/octet-stream'}).end(readFileSync(f)); });
    await new Promise(go => server.listen(0, '127.0.0.1', go));
    const base = `http://127.0.0.1:${server.address().port}/${PAGE}`, browser = await chromium.launch(), errors = [];
    const context = await browser.newContext({viewport: {width: 390, height: 844}, deviceScaleFactor: .25, hasTouch: true});
    await context.route(u => u.hostname !== '127.0.0.1', x => x.abort());
    const p = await context.newPage(); p.on('pageerror', e => errors.push(e.message)); p.on('console', m => m.type() === 'error' && !/ERR_FAILED/.test(m.text()) && errors.push(m.text()));
    const skip = t => p.evaluate(t => { const d = draw; draw = () => {}; for (let i = 0; i < t * 60; i++) tick(1 / 60); draw = d; tick(1 / 60); }, t); // only the last picture is drawn
    const tap = async i => { const [x, y] = await p.evaluate(i => [V[i].hx, V[i].hy - L.u], i); await p.touchscreen.tap(x, y); };
    const go = async q => { await p.goto(base + q); await p.waitForFunction('window.innerWidth && !!G && !!L'); await skip(2.5); };

    await go('?daily');
    const days = await p.evaluate(() => { const bad = [], songs = new Set(); for (let i = 0; i < 36; i++) { const d = new Date((579 * 36 + i) * 864e5).toISOString().slice(0, 10), g = program('d' + d); songs.add(g.song.t); if (!Core.solve(g.start)) bad.push(d); } return [bad, songs.size]; });
    eq(days[0], [], 'every deal of the day can be sorted'); eq(days[1], 36, 'and no song comes twice until all were played');
    eq(await p.evaluate(() => G.id), await p.evaluate(() => { const d = new Date(); return 'd' + d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }), '?daily opens the day by the visitor’s calendar');

    await go('?song=7'); const way = await p.evaluate(() => Core.solve(G.s));
    for (const [a, z] of way.slice(0, 5)) { await tap(a); await tap(z); await skip(2); }
    const was = await p.evaluate(() => [G.pours, JSON.stringify(G.s)]); eq(was[0], 5, 'two taps are a pour');
    await go('?song=7'); eq(await p.evaluate(() => [G.pours, JSON.stringify(G.s)]), was, 'a reload keeps the round');
    await p.click('#undo'); await skip(2); eq(await p.evaluate(() => G.pours), 4, 'undo reaches back over the reload');
    await p.click('#top'); await skip(8); eq(await p.evaluate(() => [G.pours, JSON.stringify(G.s) === JSON.stringify(program('t7').start), 't7' in JSON.parse(localStorage['glassact.v1']).games]), [0, true, false], '"From the top" gives the round up');

    // a player comes down again
    const join_ = await p.evaluate(() => { const s = Core.copy(G.s), w = Core.solve(s); return w.findIndex(m => Core.pour(s, ...m).joined >= 0) + 1; });
    for (const [a, z] of (await p.evaluate(() => Core.solve(G.s))).slice(0, join_)) { await tap(a); await tap(z); await skip(3); }
    eq(await p.evaluate(() => [G.s.band.length, document.querySelectorAll('#sign .on').length > 0]), [1, true], 'the first full bottle plays and shows its letters');
    await p.click('#undo'); await skip(2); eq(await p.evaluate(() => [G.s.band.length, document.querySelectorAll('#sign .on').length]), [0, 0], 'undo takes both back');

    // a dead end: play at random until the page calls it one
    await go('?song=17'); let stuck = false;
    for (let k = 0; k < 12 && !stuck; k++) stuck = await p.evaluate(k => { const d = draw; draw = () => {}; const r = Core.rng('lost' + k); G.stuck || open('t17', true); while (!G.stuck && !Core.solved(G.s)) { const m = []; G.s.b.forEach((_, a) => G.s.b.forEach((_, z) => Core.pourable(G.s, a, z) && !(Core.run(G.s, a) === G.s.b[a].length && !G.s.b[z].length) && m.push([a, z]))); if (!m.length) break; play(...m[r() * m.length | 0]); for (let i = 0; i < 90; i++) tick(1 / 60); } draw = d; return !!G.stuck; }, k);
    ok(stuck, 'a dead end is called one'); ok(await p.evaluate(() => /Rewind/.test(document.getElementById('hint').textContent)), 'and says what helps');
    await p.click('#undo'); await skip(12); eq(await p.evaluate(() => [!!G.stuck, !!Core.solve(G.s), G.pours > 0]), [false, true, true], 'Rewind goes back to where there is a way, not to the start');

    // a whole song by taps, with the finale and the next one
    await go('?song=2'); const par = await p.evaluate(() => Core.solve(G.s));
    for (const [a, z] of par) { await tap(a); await tap(z); await skip(1.8); } await skip(6);
    eq(await p.evaluate(() => [over, document.getElementById('card').inert, document.getElementById('cp').textContent]), [true, false, `★ ${par.length} pours, par is ${par.length}`], 'the finale shows pours and par');
    ok(await p.evaluate(() => [...document.querySelectorAll('#sign [data-k]')].every(x => x.classList.contains('on'))), 'and the whole title');
    await p.click('#next'); await skip(4); eq(await p.evaluate(() => [G.id, over, JSON.parse(localStorage['glassact.v1']).done[2].p]), ['t3', false, par.length], 'Next opens the third song');

    for (const bad of ['{', '[]', '{"v":1,"at":"x","done":5,"games":{"t1":[[9,9],"s",null]}}', 'null']) { await p.evaluate(b => { store = () => {}; localStorage['glassact.v1'] = b; }, bad).catch(() => p.evaluate(b => localStorage.setItem('glassact.v1', b), bad)); await go(''); eq(await p.evaluate(() => G.id), 't1', `a damaged save starts afresh: ${bad.slice(0, 20)}`); }
    eq(errors, [], 'no errors'); await browser.close(); server.close();
}
console.log(`water sort: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
