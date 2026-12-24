// Achtung, die Kurve! (games/kurve.html): the rules, the bots and the matches a change to the look can break without anyone noticing.
//   node test/kurve.mjs                    # everything, about 25 s
//   node test/kurve.mjs --core             # only the rules, in Node, no browser
//   node test/kurve.mjs --page             # only the page, in Chromium
//   node test/kurve.mjs --bots             # only the ladder of the bots
//   node test/kurve.mjs --site=/path/to/copy
//
// Promises
//   core  a solid line ends a round, a hole lets every cart through its middle, the boards end it where the cart's side meets them, nobody
//         dies of the paint just laid; each crash is worth a point to everyone still driving, two at once give two; ten points per rival,
//         and two clear, win; signs do what their colour says (blue the taker, red ring the others, white wipes lines and holes) and wear
//         off; nobody crashes in a tunnel or in the moment after it; the same seed and the same hands give the same round.
//   bots  every round between bots ends, a Driver beats a Learner and a Racer beats a Driver, on the big field and on the phone's.
//   page  one tap starts, the player's keys are shown and steer from the first moment, a key takes a seat over from its bot, two keys of a
//         seat never fight a browser shortcut, a pad steers on a phone and two people get two pairs, a match is there after a reload also
//         under a ?seed= address as the old page wrote them, a damaged save starts afresh, Escape and a hidden tab stop the round, the
//         match card says who won and offers the next level, no errors anywhere.
// The rules are read out of the page between its two ===== lines. The page part needs Playwright's Chromium, no server.
import {createServer} from 'node:http';
import {readFileSync, existsSync, statSync} from 'node:fs';
import {join, extname, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import {Worker, isMainThread, parentPort, workerData} from 'node:worker_threads';

const args = process.argv.slice(2), site = args.find(a => a.startsWith('--site=')), part = ['core', 'bots', 'page'].find(p => args.includes('--' + p));
const ROOT = site ? resolve(site.slice(7)) : fileURLToPath(new URL('..', import.meta.url));
const load = () => new Function(readFileSync(join(ROOT, 'games/kurve.html'), 'utf8').match(/\/\/ ===== core[^\n]*\n([\s\S]*?)\/\/ ===== end of core/)[1] + ';return Core')();

if (!isMainThread) {                                  // rounds between bots, on a thread of their own
    const Core = load(), {field, levels, n, seed} = workerData, points = [0, 0, 0]; let unended = 0, ticks = 0, threaded = 0;
    for (let k = 0; k < n; k++) {
        const W = Core.round({field, seed: seed + k, seats: (k % 2 ? levels : [...levels].reverse()).map((bot, i) => ({i, bot})), signs: k % 3 === 0});
        while (!W.over && W.tick < 60 * 180) Core.step(W);
        if (!W.over) unended++;
        ticks += W.tick; for (const c of W.carts) { points[c.bot] += c.points; threaded += c.threaded; }
    }
    parentPort.postMessage({points, unended, seconds: ticks / 60 / n, threaded: threaded / n});
} else {
    let passed = 0, failed = 0;
    const check = (ok, what, detail = '') => { if (ok) { passed++; if (process.env.VERBOSE) console.log(`ok   ${what} ${detail}`); } else { failed++; console.error(`FAIL ${what} ${detail}`); } };

    function rules() {
        const Core = load();
        const people = n => Array.from({length: n}, (_, i) => ({i}));
        // a field with everybody where the test wants them, holes far away
        const field = (at, o = {}) => { const W = Core.round({field: 'yard', seed: 't', seats: people(at.length), ...o}); at.forEach(([x, y, a], i) => Object.assign(W.carts[i], {x, y, px: x, py: y, a, next: 1e9})); return W; };
        const run = (W, until, max = 3000) => { const seen = []; while (max-- && !until(W)) seen.push(...Core.step(W)); return seen; };
        const far = [[60, 440, 0], [60, 60, 0]];

        {   // a wall of paint from top to bottom, then somebody drives at it
            const W = field([[300, 30, Math.PI / 2], [60, 200, 0], [60, 440, 0]]); let e = run(W, w => !w.carts[1].alive);
            const c = W.carts[1], hit = e.find(v => v.type === 'crash' && v.cart === c);
            check(hit && hit.by.o === 0 && c.x < 300 && c.x > 300 - Core.LINE, 'a solid line ends the round at its edge', `x ${c.x.toFixed(1)}`);
            check(W.carts[0].points === 1 && W.carts[2].points === 1 && c.points === 0, 'everybody still driving gets a point', W.carts.map(k => k.points).join());
        }
        {   // the same wall, with a hole in it: through the middle from many angles
            let through = 0, n = 0, deadly = 0;
            for (let k = -4; k <= 4; k++) {
                n++;
                const a = k * .13, W = field([[300, 60, Math.PI / 2], [-1, -1, a], [60, 440, 0]]); W.carts[1].alive = false; W.carts[0].next = 150;
                run(W, w => w.holes.length); const h = W.holes[0], my = (h.y0 + h.y1) / 2; run(W, () => false, 60);
                Object.assign(W.carts[1], {alive: true, x: 300 - 40 * Math.cos(a), y: my - 40 * Math.sin(a), a});
                const e = run(W, w => !w.carts[1].alive || w.carts[1].x > 330, 200); if (W.carts[1].alive && e.some(v => v.type === 'thread' && v.cart.i === 1)) through++;
                Object.assign(W.carts[1], {alive: true, x: 260, y: my - Core.HOLE, a: 0}); run(W, w => !w.carts[1].alive || w.carts[1].x > 330, 200); if (!W.carts[1].alive) deadly++;
            }
            check(through === n, 'a hole lets a cart through its middle', `${through} of ${n}`); check(deadly === n, 'a hole beside the middle does not', `${deadly} of ${n}`);
        }
        {   // boards, on all four sides
            const at = [[480, 240, 0], [280, 400, Math.PI / 2], [79, 240, Math.PI], [280, 80, -Math.PI / 2]].map(p => { const W = field([p, ...far]); run(W, w => !w.carts[0].alive); return [W.carts[0].x, W.carts[0].y]; });
            check(Math.abs(at[0][0] - (559 - at[2][0])) < 2.5 && at[2][0] > 2 && at[2][0] < 8 && Math.abs(at[1][1] - (480 - at[3][1])) < 2.5, 'the boards stop a cart where its side meets them, alike on every side', JSON.stringify(at.map(p => p.map(v => +v.toFixed(1)))));
        }
        {   // the tightest circle: nothing for most of a turn, then its own line
            const W = field([[280, 240, 0], ...far]); W.carts[0].left = true; run(W, w => !w.carts[0].alive); const turn = W.carts[0].d / (2 * Math.PI * Core.TURN);
            check(turn > .8 && turn < 1.02, 'nobody dies of fresh paint, everybody of a full circle', `${turn.toFixed(2)} of a turn`);
        }
        {   // two nose to nose crash in one tick
            const W = field([[250, 240, 0], [309, 240, Math.PI], [60, 60, 0]]); run(W, w => w.over);
            check(W.over && W.last && W.last.i === 2 && W.carts[2].points === 2, 'two at once are worth two points', `${W.carts.map(c => c.points).join()}`);
        }
        check(Core.target(2) === 10 && Core.target(4) === 30 && Core.target(6) === 50, 'ten points for each rival');
        check(Core.winner([10, 9, 0, 0, 0, 0], [0, 1]) === -1 && Core.winner([11, 9, 0, 0, 0, 0], [0, 1]) === 0 && Core.winner([3, 0, 0, 34, 20, 0], [0, 3, 4]) === 3 && Core.winner([9, 1, 0, 0, 0, 0], [0, 1]) === -1 && Core.winner([99, 0, 0, 0, 0, 0], [0]) === -1, 'the target, and two clear');
        {
            const W = field([[280, 240, 0]]); run(W, w => w.over); check(W.over && W.carts[0].points === 0, 'alone, a round ends with the crash and gives no points');
        }

        // ---- the signs
        const take = (kind, before = () => { }) => { const W = field([[280, 240, 0], [100, 100, 0], [100, 380, 0]], {signs: true}); W.nextItem = 1e9; before(W); W.items = [{kind, x: W.carts[0].x + 6, y: W.carts[0].y, born: 0}]; Core.step(W); return W; };
        for (const [kind, s] of Object.entries(Core.SIGNS)) if (kind !== 'end') {
            const W = take(kind), on = W.carts.map(c => +(kind in c.fx)).join('');
            check(on === (s.mine ? '100' : '011'), `${kind}: ${s.mine ? 'the taker' : 'the others'}`, on);
            for (const c of W.carts) { c.left = true; } W.carts.forEach(c => { c.x = 280; c.y = 240; c.alive = c.i === (s.mine ? 0 : 1); }); W.over = false;
            let t = 0; const c = W.carts[s.mine ? 0 : 1]; while (kind in c.fx && t < 900) { W.segs = []; W.grid.clear(); c.x = 280; c.y = 240; Core.step(W); t++; }
            check(Math.abs(t - s.last) <= 1, `${kind} wears off`, `${t} of ${s.last} ticks`);
        }
        const turned = W => { const c = W.carts[1], a = c.a; c.left = true; for (let i = 0; i < 10; i++) Core.step(W); return c.a - a; };
        check(turned(take('swap')) > 0 && turned(take('fast')) < 0, 'oncoming traffic: left is right for the others');
        {
            const speed = kind => { const W = take(kind), c = W.carts[kind === 'cycle' ? 0 : 1], x = c.x; for (let i = 0; i < 20; i++) Core.step(W); return (c.x - x) / 20 / Core.SPEED; };
            check(speed('fast') > 1.3 && speed('cycle') < .8 && Math.abs(speed('wide') - 1) < .01, '130 races, the cycle path crawls');
            const wide = W => { Core.step(W); return W.segs.filter(s => s.o === 1).at(-1).r * 2; }; check(wide(take('wide')) > 2 * wide(take('swap')), 'a wide load lays a fat line');
        }
        {
            const W = take('end', w => { w.carts[0].next = 0; for (let i = 0; i < 60; i++) Core.step(w); }); check(W.segs.length <= 3 && !W.holes.length, 'the end of all limits wipes lines and holes', `${W.segs.length} left`);
            const c = W.carts[1]; Object.assign(c, {x: 200, y: 240, a: 0}); run(W, () => c.x > 279, 200); check(c.alive, 'and what was wiped no longer ends anybody');
        }
        {   // a tunnel under a wall of paint, and out of it with a wall right ahead
            const wall = W => { for (const x of [330, 280 + 3 * 70 + 6]) for (let y = 10; y < 470; y++) { const c = {x, y, i: 2, d: 0}, s = {x0: x, y0: y - 1, x1: x, y1: y, r: 2.5, o: 2, d: 0}; W.segs.push(s); const k = (x / 16 | 0) * 4096 + (y / 16 | 0); if (!W.grid.has(k)) W.grid.set(k, []); W.grid.get(k).push(s); void c; } };
            const W = take('tunnel'), c = W.carts[0]; wall(W); const laid = W.segs.filter(s => s.o === 0).length; run(W, () => c.x > 280 + 3 * 70 + 16 || !c.alive, 400);
            check(c.alive && c.x > 480, 'a tunnel goes under lines, and coming up is safe for a moment', `x ${c.x.toFixed(0)}`); check(W.segs.filter(s => s.o === 0).length === laid, 'and leaves no line');
        }
        {   // out of the box, signs appear by themselves, at most three, never under anybody's wheels
            const W = field([[280, 240, 0], [100, 100, 0], [100, 380, 0]], {signs: true}); let most = 0, near = 1e9; W.over = true; W.over = false;
            for (let i = 0; i < 3600; i++) { for (const c of W.carts) { c.left = true; c.alive = true; } const e = Core.step(W); W.segs = []; W.grid.clear(); W.over = false; for (const v of e) if (v.type === 'item') near = Math.min(near, ...W.carts.map(c => Math.hypot(c.x - v.x, c.y - v.y))); most = Math.max(most, W.items.length); }
            check(most > 0 && most <= 3 && near >= 59, 'at most three signs, none under a wheel', `${most}, ${near.toFixed(0)} away`);
        }
        {   // a sign that hides a line or a hole would be a trap: it is put up on clear road only
            let put = 0, near = 1e9;
            for (let k = 0; k < 40; k++) {
                const W = Core.round({field: k % 2 ? 'yard' : 'phone', seed: 'clear' + k, seats: people(5).map((p, i) => ({i, bot: 1})), signs: true}), seen = new Set();
                while (!W.over && W.tick < 3600) { Core.step(W); for (const it of W.items) if (!seen.has(it)) { seen.add(it); put++; for (const l of W.segs) near = Math.min(near, Math.hypot(l.x1 - it.x, l.y1 - it.y) - l.r); } }
            }
            check(put > 60 && near > 17, 'signs stand on clear road', `${put} signs, ${near.toFixed(1)} from the nearest line`);
        }
        // ---- a seed
        const trace = (seed, no = 1) => { const W = Core.round({field: 'yard', seed, no, seats: [{i: 0}, {i: 1, bot: 1}, {i: 3, bot: 0}, {i: 4, bot: 2}], signs: true}); while (!W.over && W.tick < 4000) { W.carts[0].left = W.tick % 90 < 30; W.carts[0].right = W.tick % 70 > 50; Core.step(W); } return W.tick + ':' + W.carts.map(c => [c.x.toFixed(4), c.y.toFixed(4), c.points, c.threaded]).join(); };
        check(trace('abc') === trace('abc'), 'the same seed and hands, the same round'); check(trace('abc') !== trace('abd') && trace('abc') !== trace('abc', 2), 'another seed or round, another road');
        {   // every start leaves room: six carts, no two on top of each other, nobody facing the boards at arm's length
            let gap = 1e9, wall = 1e9; for (const f in Core.FIELDS) for (let k = 0; k < 200; k++) { const W = Core.round({field: f, seed: 'g' + k, seats: people(6)}); for (const c of W.carts) { wall = Math.min(wall, c.x, c.y, W.w - c.x, W.h - c.y); for (const o of W.carts) if (o !== c) gap = Math.min(gap, Math.hypot(c.x - o.x, c.y - o.y)); } }
            check(gap > 45 && wall > 50, 'six carts start apart and off the boards, on every field', `${gap.toFixed(0)}, ${wall.toFixed(0)}`);
        }
    }

    async function ladder() {
        const jobs = [['yard', [0, 1, 0, 1], 36], ['phone', [0, 1, 0, 1], 60], ['yard', [1, 2, 1, 2], 44], ['yard', [1, 2, 1, 2], 44, 'k'], ['phone', [1, 2, 1, 2], 60], ['phone', [1, 2, 1, 2], 60, 'k']];
        let next = 0; const out = [];
        const one = data => new Promise((ok, no) => { const w = new Worker(new URL(import.meta.url), {workerData: data, argv: args}); w.on('message', ok); w.on('error', no); });
        await Promise.all([0, 1, 2, 3].map(async () => { while (next < jobs.length) { const k = next++, [field, levels, n, seed = 'b'] = jobs[k]; out[k] = {field, levels, ...await one({field, levels, n, seed})}; } }));
        if (process.env.VERBOSE || part) for (const r of out) console.log(`     ${r.field} ${r.levels.join('')}: ${r.points.join(' : ')}, ${r.seconds.toFixed(1)} s a round, ${r.threaded.toFixed(1)} holes`);
        check(out.every(r => !r.unended), 'every round between bots ends');
        check(out.every(r => r.seconds > 9 && r.seconds < 45), 'a round lasts seconds, not minutes', out.map(r => r.seconds.toFixed(0)).join());
        check(out.every(r => r.threaded > .8), 'holes are used', out.map(r => r.threaded.toFixed(1)).join());
        const sum = i => out.filter(r => r.levels.includes(i[0]) && r.levels.includes(i[1])).reduce((a, r) => [a[0] + r.points[i[0]], a[1] + r.points[i[1]]], [0, 0]);
        const [l, d] = sum([0, 1]), [d2, r2] = sum([1, 2]);
        check(d > l * 1.4, 'a Driver beats a Learner', `${d} : ${l}`); check(r2 > d2 * 1.06, 'a Racer beats a Driver', `${r2} : ${d2}`);
    }

    async function page() {
        let pw; try { pw = createRequire(import.meta.url)('playwright'); } catch { console.log('page: skipped, no Playwright'); return; }
        const TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.webp': 'image/webp'};
        const server = createServer((q, r) => { const f = join(ROOT, decodeURIComponent(new URL(q.url, 'http://x').pathname)); if (!f.startsWith(ROOT) || !existsSync(f) || statSync(f).isDirectory()) { r.writeHead(404); return r.end(); } r.writeHead(200, {'content-type': TYPES[extname(f)] || 'application/octet-stream'}); r.end(readFileSync(f)); });
        await new Promise(ok => server.listen(0, '127.0.0.1', ok));
        const base = `http://127.0.0.1:${server.address().port}/games/kurve.html`, browser = await pw.chromium.launch();
        const open = async (name, {query = '', save, phone, viewport = {width: 1280, height: 800}} = {}) => {
            const c = await browser.newContext(phone ? {...pw.devices['iPhone 13'], defaultBrowserType: undefined} : {viewport}); await c.route(u => u.hostname !== '127.0.0.1', r => r.abort());
            if (save !== undefined) await c.addInitScript(s => { if (!sessionStorage.seen) { sessionStorage.seen = 1; localStorage.setItem('kurve', s); } }, save);
            const g = await c.newPage(); g.setDefaultTimeout(9000); g.on('pageerror', e => check(false, name + ': no errors', e.message)); g.on('console', m => { if (m.type() === 'error' && !/ERR_FAILED|404/.test(m.text())) check(false, name + ': no errors', m.text()); });
            await g.goto(base + query); return g;
        };
        const at = (g, p) => g.waitForFunction(p => K.phase === p, p), saved = g => g.evaluate(() => JSON.parse(localStorage.kurve || '{}'));
        const mid = async g => { await g.evaluate(() => { K.M.scores[3] = 12; K.M.scores[0] = 9; K.M.no = 4; K.beginRound(); K.home(); localStorage.setItem('kurve', JSON.stringify(K.S)); }); };
        const seat = {seats: [1, 1, 0, 2, 1, 0], level: 1, signs: false, mute: true, won: [2, 0, 0], best: 44};
        const match = {seed: 'kept', no: 5, seats: [{i: 0, bot: 1}, {i: 3}], scores: [7, 0, 0, 6, 0, 0], threads: [0, 0, 0, 1, 0, 0], level: 1, signs: false};
        const jobs = {
            async desk() {
                const g = await open('desk'); await g.click('#start'); await at(g, 'play');
                const a = await g.evaluate(() => K.W.carts.find(c => c.i === 3).a); await g.keyboard.down('ArrowLeft'); await g.waitForTimeout(250);
                const r = await g.evaluate(() => { const c = K.W.carts.find(c => c.i === 3); return [c.left, c.a, K.W.carts.length, K.W.carts.filter(c => c.bot === undefined).length]; });
                check(r[0] && r[1] < a && r[2] === 4 && r[3] === 1, 'one click starts you against three bots, and your key steers', r.join());
                await g.keyboard.up('ArrowLeft'); check(await g.evaluate(() => !K.W.carts.find(c => c.i === 3).left), 'letting go ends the turn');
                await g.keyboard.press('Escape'); const t = await g.evaluate(() => [K.paused, K.W.tick]); await g.waitForTimeout(200); const u = await g.evaluate(() => K.W.tick);
                check(t[0] && t[1] === u && await g.isVisible('#resume'), 'Escape stops the round'); await g.keyboard.press('Escape'); await g.waitForFunction(u => K.W.tick > u || K.phase !== 'play', u);
                await g.evaluate(() => { Object.defineProperty(document, 'hidden', {get: () => true, configurable: true}); document.dispatchEvent(new Event('visibilitychange')); }); check(await g.evaluate(() => K.paused || !['play', 'count', 'outro'].includes(K.phase)), 'a hidden tab stops the round');
            },
            async seats() {
                const g = await open('seats'); await g.keyboard.press('q'); await g.keyboard.press('m'); const two = await g.evaluate(() => K.S.seats.join('')); check(two === '212110', 'the first to press a key is the player, not the seat the page guessed', two); await g.keyboard.press('ArrowLeft'); await g.keyboard.press('Space'); await at(g, 'play');
                const who = () => g.evaluate(() => K.W.carts.filter(c => c.bot === undefined).map(c => c.i).join('')); check(await who() === '023', 'a key takes the seat, from a bot too', await who());
                const r = await g.evaluate(() => {
                    const key = (code, o = {}) => { const e = new KeyboardEvent('keydown', {code, key: code.replace('Key', '').toLowerCase(), cancelable: true, bubbles: true, ...o}); dispatchEvent(e); return e.defaultPrevented; }, cart = i => K.W.carts.find(c => c.i === i);
                    const free = [key('ArrowLeft', {ctrlKey: true}), key('ArrowLeft', {altKey: true}), key('KeyQ', {metaKey: true}), key('Digit1', {ctrlKey: true})].some(Boolean) || cart(3).left || cart(0).left || cart(0).right;
                    const own = [key('KeyQ'), key('ArrowLeft'), key('KeyM')].every(Boolean) && cart(0).right && cart(3).left && cart(2).left; return [free, own]; });
                check(!r[0], 'browser shortcuts stay with the browser'); check(r[1], 'three people steer at once');
            },
            async kept() {
                const g = await open('kept'); await g.click('#start'); await at(g, 'play'); await mid(g); await g.reload(); check((await g.textContent('#start')).includes('Round 4') && await g.isVisible('#fresh'), 'a match is there after a reload', await g.textContent('#start'));
                await g.click('#start'); check(await g.evaluate(() => K.M.no === 4 && K.M.scores[3] === 12), 'and goes on with its scores');
                await g.evaluate(() => K.home()); await g.click('#fresh'); check(await g.evaluate(() => K.M.no === 1 && K.M.scores[3] === 0), 'New match starts from nothing');
            },
            async address() {
                const g = await open('address', {query: '?seed=1a2b3c', save: JSON.stringify({...seat, match})}); check((await g.textContent('#start')).includes('Round 5'), "an address of the old page, ?seed= alone, keeps the match");
                await g.click('#fresh'); check(await g.evaluate(() => K.M.seed) === '1a2b3c', 'and a new match takes its seed');
                const d = await open('dare', {query: '?seed=xyz&seats=112000&level=2&signs=1', save: JSON.stringify({...seat, match})}); await d.click('#start');
                check(await d.evaluate(() => K.M.seed === 'xyz' && K.M.no === 1 && K.M.signs && K.M.level === 2 && K.M.seats.map(s => s.i + ':' + s.bot).join() === '0:2,1:2,2:undefined'), 'a dare sets up its own match', await d.evaluate(() => JSON.stringify(K.M)));
                await at(d, 'play'); await d.evaluate(() => { K.M.no = 3; K.beginRound(); }); await d.evaluate(() => { K.S.match.no = 3; localStorage.setItem('kurve', JSON.stringify(K.S)); }); await d.reload(); check((await d.textContent('#start')).includes('Round 3'), 'a reload during a dare keeps it');
            },
            async damaged() {
                for (const save of ['{', 'null', '[]', '{"seats":[9],"level":7,"match":{"seed":4}}', JSON.stringify({...seat, match: {...match, scores: [1]}}), JSON.stringify({...seat, seats: [0, 0, 0, 0, 0, 0], match: {...match, seats: []}})]) {
                    const g = await open('damaged', {save}); await g.click('#start'); check(await g.evaluate(() => K.phase === 'count' && K.W.carts.length > 1 && K.M.no === 1), 'a damaged save starts afresh', save.slice(0, 50)); await g.context().close();
                }
            },
            async card() {
                const g = await open('card', {save: JSON.stringify({...seat, level: 0, won: [0, 0, 0], match: {...match, seats: [{i: 0, bot: 0}, {i: 3}], level: 0, scores: [3, 0, 0, 8, 0, 0]}})}); await g.click('#start'); await at(g, 'play');
                await g.evaluate(() => { K.W.carts.find(c => c.i === 0).x = -9; }); await at(g, 'town'); check((await g.textContent('#who')).startsWith('You'), 'the round card names the last one driving', await g.textContent('#who'));
                await g.waitForTimeout(450); await g.keyboard.press('Space'); await at(g, 'play'); await g.evaluate(() => { K.W.carts.find(c => c.i === 0).x = -9; }); await at(g, 'match');
                check(/You win/.test(await g.textContent('#champ')) && /Drivers/.test(await g.textContent('#again')), 'ten to three wins, and the next level waits', await g.textContent('#match h2'));
                const s = await saved(g); check(s.match === null && s.won[0] === 1, 'a finished match is not kept, the win is'); await g.waitForTimeout(450); await g.click('#again'); check(await g.evaluate(() => K.M.level === 1 && K.M.no === 1), 'on to the Drivers');
            },
            async phone() {
                const g = await open('phone', {phone: true}); await g.tap('#start'); await at(g, 'play'); check(await g.evaluate(() => K.W.field === 'phone' && document.querySelectorAll('.pad').length === 2), 'a phone gets a small field and two pads');
                const r = await g.evaluate(() => { const p = document.querySelectorAll('.pad')[0].getBoundingClientRect(), o = {pointerId: 5, pointerType: 'touch', clientX: p.x + p.width / 2, clientY: p.y + p.height / 2, bubbles: true, cancelable: true}, c = K.W.carts.find(c => c.i === 3); document.body.dispatchEvent(new PointerEvent('pointerdown', o)); const on = c.left; document.body.dispatchEvent(new PointerEvent('pointerup', o)); return [on, c.left, p.width >= 88, p.bottom <= innerHeight]; });
                check(r.join() === 'true,false,true,true', 'a pad steers while it is held, is big and on the screen', r.join());
                const two = await open('two', {phone: true, save: JSON.stringify({...seat, seats: [2, 1, 0, 2, 0, 0]})}); await two.tap('#start'); await at(two, 'play');
                const b = await two.evaluate(() => [...document.querySelectorAll('.pad')].map(e => { const p = e.getBoundingClientRect(); return p.top >= 0 && p.bottom <= innerHeight && p.width >= 60 ? p.y < innerHeight / 2 ? 'top' : 'bottom' : 'cut'; }).sort().join()); check(b === 'bottom,bottom,top,top', 'two people sit across the table', b);
            },
        };
        const list = Object.entries(jobs); let next = 0;
        await Promise.all([0, 1, 2].map(async () => { while (next < list.length) { const [name, job] = list[next++]; await job().catch(e => check(false, name, e.message.split('\n')[0])); } }));
        await browser.close(); server.close();
    }

    if (!part || part === 'core') rules();
    if (!part || part === 'bots') await ladder();
    if (!part || part === 'page') await page();
    console.log(`kurve: ${passed} passed, ${failed} failed`); process.exit(failed ? 1 : 0);
}
