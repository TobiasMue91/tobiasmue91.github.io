#!/usr/bin/env node
// Test suite for games/liquid_war.html (Liquid War).
//
//   node test/liquid_war.mjs          # rules and page, about half a minute
//   node test/liquid_war.mjs rules    # the DOM-free <script id="core"> alone, no browser
//   node test/liquid_war.mjs page     # the page alone, needs Playwright's Chromium
//
// Rules: every battlefield is one connected floor with passages wide enough to flow through, the same for the same seed
// and fair by symmetry; no fighter is ever lost, made, doubled or put in a wall; the same moves give the same battle. What
// the game stands on is measured, because it broke once without a sign: two fronts traded 300 fighters a second and an army
// sixty deep hit no harder than one three deep, so battles never ended. Hence: more mass wins, attacking beats
// sitting still, an army hit from all sides falls several times as fast as one hit from the front, a beaten remnant
// gives up, and a battle comes back from its save as it was.
// Page: the ladder count and links of the page before this one still work, the daily result keeps the format daily.js
// reads, a battle survives a reload and goes once it is left, a damaged save does no harm, two players share one board, and an
// upright phone shows the board upright with the player at the bottom.
import {readFileSync, existsSync} from 'node:fs';
import {createServer} from 'node:http';
import {join, extname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';

const ROOT = fileURLToPath(new URL('..', import.meta.url)), only = process.argv[2];
let passed = 0, failed = 0;
const ok = (c, what, detail = '') => { if (c) passed++; else { failed++; console.log('  FAIL  ' + what + ' ' + detail); } };

if (only !== 'page') {
    const html = readFileSync(join(ROOT, 'games/liquid_war.html'), 'utf8'), src = html.match(/<script id="core">([\s\S]*?)<\/script>/)[1];
    const L = new Function(src + '\nreturn LW;')(), {W, H} = L;           // not node:vm: its globals make this ten times slower
    for (const shape of L.SHAPES) for (const teams of [2, 3, 4]) for (const seed of ['a', 'b', 'c', 'd']) {
        const {wall, starts} = L.map(shape, seed, teams), name = `${shape}/${teams}/${seed}`, {size} = L.areas(wall, W, H);
        ok(size.length === 1, name + ' is one floor', size.join());
        ok(size[0] > W * H * .3, name + ' has room', size[0]);
        ok(starts.every(s => !wall[s]), name + ' starts on floor');
        ok(Buffer.from(wall).equals(Buffer.from(L.map(shape, seed, teams).wall)), name + ' is the same again');
        let odd = 0; for (let i = 0; i < wall.length; i++) odd += wall[i] !== wall[teams === 3 ? (H - 1 - (i / W | 0)) * W + i % W : W * H - 1 - i];
        ok(odd === 0, name + ' is fair', odd + ' cells differ');
        const thin = wall.slice(); L.widen(thin, W, H); let narrow = 0; for (let i = 0; i < wall.length; i++) narrow += wall[i] !== thin[i];
        ok(narrow === 0, name + ' has no passage under five cells', narrow);
    }
    const whole = s => {
        const n = new Array(s.teams).fill(0); let on = 0;
        for (let f = 0; f < s.total; f++) { n[s.team[f]]++; if (s.at[s.cell[f]] !== f || s.wall[s.cell[f]]) return 'fighter ' + f + ' is astray'; }
        for (const f of s.at) on += f >= 0; return on !== s.total ? on + ' on the board, not ' + s.total : n.join() !== s.n.join() ? 'counts differ' : '';
    };
    const mods = {spring: true, erosion: true, frenzy: true}, run = () => { const s = L.create({shape: 'caves', seed: 'same', teams: 4, level: 2, mods, humans: 1}); for (let i = 0; i < 900 && !s.over; i++) { if (i % 90 === 0) L.aim(s, 0, (i * 7) % W, (i * 3) % H); L.step(s); if (i % 100 === 0) ok(!whole(s), 'population holds at ' + i, whole(s)); } return s; };
    const a = run(), b = run(); ok(a.cell.join() === b.cell.join() && a.team.join() === b.team.join(), 'the same moves give the same battle');

    // an open tray, two armies led straight at each other
    const open = new Uint8Array(W * H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) open[y * W + x] = x < 3 || y < 12 || x > W - 4 || y > H - 13 ? 1 : 0;
    const at = (x, y) => y * W + x, middle = (s, t) => { let x = 0, y = 0, n = 0; for (let f = 0; f < s.total; f += 3) if (s.team[f] === t) { x += s.cell[f] % W; y += s.cell[f] / W | 0; n++; } return [x / n, y / n]; };
    const chase = (s, t) => L.aim(s, t, ...middle(s, 1 - t)), sit = (s, t) => L.aim(s, t, ...middle(s, t));
    const battle = (n, m, lead, seed = 'x', prepare) => { const s = L.create({W, H, wall: open, starts: [at(25, 48), at(W - 26, 48)], counts: [n, m], teams: 2, humans: 2, seed}); if (prepare) prepare(s); while (!s.over) { lead(s); L.step(s); } return s.over; };
    for (const seed of ['x', 'y']) {
        const mass = battle(3000, 2000, s => { chase(s, 0); chase(s, 1); }, seed); ok(mass.winner === 0 && mass.all && mass.time < 100, 'sixty beat forty', JSON.stringify(mass));
        const brave = battle(2500, 2500, s => { chase(s, 0); sit(s, 1); }, seed); ok(brave.winner === 0 && brave.all, 'attacking beats sitting still', JSON.stringify(brave));
        const ring = battle(2500, 2500, s => { chase(s, 0); sit(s, 1); }, seed, s => {
            const cells = [...open.keys()].filter(i => !open[i]).sort((p, q) => Math.hypot(p % W - 88, (p / W | 0) - 48) - Math.hypot(q % W - 88, (q / W | 0) - 48));
            s.at.fill(-1); for (let f = 0; f < s.total; f++) { s.at[cells[f]] = f; s.cell[f] = cells[f]; s.team[f] = f < 2500 ? 1 : 0; }
        });
        ok(ring.winner === 0 && ring.time < brave.time / 2, 'an army hit from all sides falls at least twice as fast', ring.time + ' against ' + brave.time);
    }
    const s = L.create({shape: 'rings', seed: 'k', teams: 3, level: 1, mods: {erosion: true}, humans: 1}); for (let i = 0; i < 400; i++) L.step(s);
    const kept = JSON.parse(JSON.stringify(L.pack(s))), r = L.unpack(kept), look = q => { let o = ''; for (let i = 0; i < q.at.length; i++) o += q.wall[i] ? '#' : q.at[i] < 0 ? '.' : q.team[q.at[i]]; return o; };
    ok(look(s) === look(r) && r.tick === s.tick && r.n.join() === s.n.join(), 'a battle comes back as it was'); for (let i = 0; i < 50; i++) L.step(r); ok(!whole(r), 'and can be fought on', whole(r));
    for (const bad of [{...kept, cells: 'xx'}, {...kept, cells: kept.cells.replace(/[A-Z]/g, 'A')}]) { let threw = false; try { L.unpack(bad); } catch (e) { threw = true; } ok(threw, 'a damaged save is refused'); }
}

if (only !== 'rules') {
    const {chromium} = createRequire(import.meta.url)('playwright');
    const T = {'.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml'};
    const server = createServer((q, r) => { const f = join(ROOT, new URL(q.url, 'http://x').pathname); if (!f.startsWith(ROOT) || !existsSync(f) || !extname(f)) return r.writeHead(404).end(); r.writeHead(200, {'content-type': T[extname(f)] || 'application/octet-stream'}).end(readFileSync(f)); });
    await new Promise(go => server.listen(0, '127.0.0.1', go));
    const url = `http://127.0.0.1:${server.address().port}/games/liquid_war.html`, browser = await chromium.launch();
    const visit = async (name, {store = {}, query = '', phone = false} = {}, f) => {
        const c = await browser.newContext({viewport: phone ? {width: 390, height: 844} : {width: 1000, height: 700}, hasTouch: phone, isMobile: phone}), p = await c.newPage(), errors = [];
        await p.route(u => !u.href.startsWith('http://127.0.0.1'), x => x.abort()); p.on('pageerror', e => errors.push(e.message));
        await p.goto(url + '?'); await p.evaluate(v => { localStorage.clear(); for (const k in v) localStorage.setItem(k, v[k]); window.onpagehide = null; }, store);
        const open = async () => { await p.goto(url + query); await p.evaluate(() => liquidWar.pixels(.5)); }; await open();
        const run = s => p.evaluate(s => { for (let i = 0; i < s * 30; i++) liquidWar.tick(1 / 30, true); }, s);
        try { await f(p, run, open); } catch (e) { ok(false, name, e.message.split('\n')[0]); } ok(!errors.length, name + ': no errors', errors.join()); await c.close();
    };
    const text = (p, s) => p.locator(s).textContent(), get = (p, k) => p.evaluate(k => localStorage.getItem(k), k), mode = p => p.evaluate(() => liquidWar.mode);
    const day = new Date().toISOString().slice(0, 10);
    await Promise.all([
        visit('old ladder', {store: {'liquidwar.ladder': '4'}}, async p => {
            ok(/Battle 5/.test(await text(p, '#bPlay')), 'four battles won before are still won', await text(p, '#bPlay')); await p.click('#bShelf');
            ok(await p.locator('.tile:not([disabled])').count() === 5, 'and five are open');
        }),
        visit('old link', {query: '?seed=weir-269&map=rings&teams=3&diff=2&size=2&mods=fog,odds'}, async p => {
            ok(await p.inputValue('#seed') === 'weir-269', 'a link opens its battlefield'); await p.click('#bFight');
            const o = await p.evaluate(() => liquidWar.g.opt); ok(o.shape === 'rings' && o.teams === 3 && o.level === 2 && o.pop === 2 && o.mods.fog && o.mods.odds, 'with its rules', JSON.stringify(o));
        }),
        visit('daily', {}, async p => {
            await p.click('#bToday'); await p.click('#bFightToday'); await p.evaluate(() => { liquidWar.begin(); liquidWar.end(1); }); ok(await get(p, 'liquidwar.daily.' + day) === 'lost with 0%', 'a lost daily is written');
            await p.evaluate(() => { liquidWar.fight(liquidWar.daily()); liquidWar.begin(); liquidWar.end(0); }); ok(await get(p, 'liquidwar.daily.' + day) === 'won with 100%', 'a better result replaces it');
            await p.evaluate(() => { liquidWar.fight(liquidWar.daily()); liquidWar.begin(); liquidWar.end(1); }); ok(await get(p, 'liquidwar.daily.' + day) === 'won with 100%', 'a worse one does not');
        }),
        visit('a battle', {phone: true}, async (p, run, open) => {
            await p.tap('#bPlay'); ok(await mode(p) === 'ready', 'Play leads straight to the first battle'); await run(1); ok(await p.evaluate(() => !liquidWar.g.tick), 'nothing moves before the first touch');
            const box = await p.evaluate(() => liquidWar.T.rect); ok(box[3] > box[2] && box[2] > 330, 'an upright phone gets an upright board', box.join());
            const you = await p.evaluate(() => document.querySelector('.cur.g0').getBoundingClientRect().top); ok(you > 422, 'and the player is at the bottom', you);
            await p.touchscreen.tap(195, 300); ok(await mode(p) === 'live', 'a touch begins it'); const c = await p.evaluate(() => [liquidWar.g.cur[0].x, liquidWar.g.cur[0].y]);
            ok(c[0] > 88 && Math.abs(c[1] - 48) < 4, 'and the pointer is where the finger is', c.join()); await run(8);
            const was = await p.evaluate(() => { document.getElementById('bPause').click(); return [liquidWar.g.n.join(), liquidWar.g.tick]; }); await open();
            ok(/Go on/.test(await text(p, '#bPlay')), 'after a reload the battle is offered'); await p.tap('#bPlay'); ok((await p.evaluate(() => [liquidWar.g.n.join(), liquidWar.g.tick])).join() === was.join(), 'as it was left', was.join() + ' / ' + await p.evaluate(() => liquidWar.g.n.join() + ',' + liquidWar.g.tick + liquidWar.mode));
            await p.touchscreen.tap(195, 300); await run(1); await p.tap('#bPause'); await p.waitForTimeout(450); await p.tap('#bLeave'); ok(/^Play/.test(await text(p, '#bPlay')) && !await get(p, 'liquidwar.battle'), 'a battle that was left is gone');
            await p.tap('#bPlay'); await p.evaluate(() => { liquidWar.begin(); liquidWar.end(0); }); await run(3); ok(/Every last drop/.test(await text(p, '#endHead')), 'the end says who won'); ok(/The Warren/.test(await text(p, '#bNext')), 'and leads to the next');
        }),
        visit('damaged saves', {store: {'liquidwar.battle': '{"conf":{"mods":[],"level":1},"b":{"cells":"?"}}', 'liquidwar.v2': '[[', 'liquidwar.ladder': 'x'}}, async p => { ok(/Battle 1/.test(await text(p, '#bPlay')), 'a damaged save starts afresh'); }),
        visit('two players', {}, async (p, run) => {
            await p.evaluate(() => { liquidWar.fight({kind: 'custom', name: '', seed: 'q', shape: 'pillars', teams: 2, level: 1, pop: 1, mods: [], humans: 2}); });
            await p.keyboard.down('d'); await p.keyboard.down('ArrowLeft'); await run(1); const x = await p.evaluate(() => liquidWar.g.cur.map(c => c.x)); await p.keyboard.up('d'); await p.keyboard.up('ArrowLeft');
            ok(x[0] > 60 && x[1] < 116, 'each has keys', x.join()); await p.keyboard.press('Space'); ok(await mode(p) === 'paused', 'space pauses'); await p.keyboard.press('Escape'); ok(await mode(p) === 'live', 'escape goes on');
        })
    ]);
    await browser.close(); server.close();
}
console.log(`${passed} passed, ${failed} failed`); process.exit(failed ? 1 : 0);
