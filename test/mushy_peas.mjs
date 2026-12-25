#!/usr/bin/env node
// Test suite for games/mushy_peas.html.
//
// The page keeps its park, its physics, its prices and its tools in a <script id="core"> block with no DOM; this runs
// that block alone in Node. One wrong number in there and a hotel falls over by itself, a tool arrives before the last
// one was any fun, or a splinter nobody can find stands between the player and the ending.
//
// There are two places: the park, and (once that is finished, for whoever wants it) the offices that sent the player there.
//
// The game in one line: 43,683 pieces stand on each other; what is broken stays broken, what loses its support falls,
// money buys the next tool, and at the end there is one pea.
//
//   npm run test:peas                     # everything (about ten seconds)
//   node test/mushy_peas.mjs stand save   # named suites only
//   node test/mushy_peas.mjs --page=old.html
//
// Suites:
//   stand   - the park stands: every structure woken and left alone for four seconds loses nothing.
//   fall    - support: a water tower with its legs cut comes down whole, a hotel without its ground floor too, and
//             neither leaves a piece hanging in the air.
//   shop    - prices, needs and levels: nothing for free, nothing sold twice, a tool becomes the one in hand.
//   free    - nothing traps the player: dropped into forty places of a half-destroyed park they get away from each.
//   save    - a save comes back equal, piece for piece; junk and other versions are refused and leave a fresh park;
//             what is in the air when one leaves has fallen, is paid for once, and a golden Pim among it is found.
//   skills  - who only ever presses E or R as soon as it is green gets upgrades for the newest tool, and with those it beats the
//             tools before it (the tenderiser once stayed the strongest until the masher came).
//   curve   - six casual players (test/mushy_peas_bot.js) reach the last pea; every tool comes in order, in time and with
//             enough of the park left for it; each tool's best minute beats the one before; no dead spell at the end.
//   offices - the second address: it stands, its prices and its save are its own (the park's is refused there and the other way
//             round), the fork pulls an office tower over from where one stands and casts again after a miss, neither the whisk
//             nor the drain comes down on the player, what the whisk throws breaks the building it is aimed at, and
//             four casual players reach the last stamp in 10 to 24 minutes with a new tool well before the old one is tired.

import { readFileSync } from 'fs';
import { createRequire } from 'module';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { runInThisContext } from 'vm';
import { Worker, isMainThread, workerData, parentPort } from 'worker_threads';

const HERE = dirname(fileURLToPath(import.meta.url)), args = process.argv.slice(2);
const PAGE = isMainThread ? (args.find(a => a.startsWith('--page=')) || '').slice(7) || join(HERE, '../games/mushy_peas.html') : workerData.page;
const html = readFileSync(PAGE, 'utf8'), at = html.indexOf('<script id="core">');
if (at < 0) throw new Error('no <script id="core"> in ' + PAGE);
runInThisContext(html.slice(at + 18, html.indexOf('</script>', at)));
const P = globalThis.PEAS, Bot = createRequire(import.meta.url)('./mushy_peas_bot.js');
const fresh = site => { const g = new P.Game(site ? { site } : undefined); for (const _ of g.boot()); return g; };
const still = { mx: 0, mz: 0, yaw: 0, pitch: 0, use: false };

function play(seed, until = 60, site = 0) {                                        // one casual player; what they had when, and each minute's haul
    const g = fresh(site), tools = {}, minutes = [], bot = new Bot(g, seed, 1, true), rate = {}; let before = 0, big = 0, held = '', log = [];
    g.on = (t, a) => { if (t === 'bought' && P.ORDER[a].tool) tools[a] = { min: g.S.t / 60, left: g.left() }; if (t === 'tip') big = Math.max(big, a); };
    for (let m = 0; m < until && !g.S.done; m++) { for (let k = 0; k < 1800 && !g.S.done; k++) {
        bot.step(1 / 30); if (g.S.tool !== held) { held = g.S.tool; log = []; } if (k % 30) continue;
        log.push(g.W.gone); if (log.length > 61) log.shift(); if (log.length === 61) rate[held] = Math.max(rate[held] || 0, log[60] - log[0]);   // the best sixty seconds with this tool in hand
    } minutes.push({ gone: g.W.gone - before, tool: g.S.tool, big, left: g.left() }); before = g.W.gone; big = 0; }
    return { seed, done: g.S.done, min: g.S.t / 60, tools, minutes, rate, standing: g.W.standing, gone: g.W.gone, total: g.W.total };
}
// one tool at the same eight places for half a minute each: pieces a minute
function lab({ own, tool }) { const big = fresh().W.structs.filter(s => s.n > 50 && Math.hypot(s.x, s.z) > 25); let n = 0; for (let k = 0; k < 8; k++) { const g = fresh(), s = big[Math.floor((k + .5) / 8 * big.length)], D = Math.hypot(s.x, s.z); Object.assign(g.S.own, own); g.pick(tool); g.buy = () => false; g.pl.x = s.x * (1 + (s.r + 6) / D); g.pl.z = s.z * (1 + (s.r + 6) / D); const bot = new Bot(g, k + 1, 1, true); for (let q = 0; q < 900; q++) bot.step(1 / 30); n += g.W.gone; } return n / 4; }
if (!isMainThread) { parentPort.postMessage(workerData.lab ? lab(workerData.lab) : play(workerData.seed, 60, workerData.site)); }
else {
    const only = args.filter(a => !a.startsWith('--')); let fails = 0, n = 0;
    const ok = (c, what) => { n++; if (!c) { fails++; console.log('  FAIL ' + what); } };
    const suite = async (name, f) => { if (only.length && !only.includes(name)) return; const a = fails, t = Date.now(); await f(); console.log(`${fails === a ? 'ok  ' : 'FAIL'} ${name} (${((Date.now() - t) / 1000).toFixed(1)} s)`); };
    const airborne = (W, s) => { let k = 0; for (let i = s.a; i < s.b; i++) if (W.state[i] === 0 && W.y0[i] > 1.5) k++; return k; };

    await suite('stand', () => {
        const g = fresh(), W = g.W, seen = new Set(); for (const s of W.structs) W.touch(s); for (let k = 0; k < 240; k++) g.step(1 / 60, still);
        for (const s of W.structs) if (s.alive < s.n) seen.add(`${s.name} ${s.alive}/${s.n}`);
        ok(W.total > 40000, 'a park of more than 40,000 pieces: ' + W.total); ok(W.gone === 0 && !seen.size, 'nothing falls by itself: ' + [...seen].slice(0, 5));
    });
    await suite('fall', () => {
        for (const [name, low] of [['water tower', 2.5], ['Pod Hotel', 3]]) {
            const g = fresh(), W = g.W, s = W.structs.find(s => s.name === name); let cut = 0; for (let i = s.a; i < s.b; i++) if (W.y0[i] < low) { W.kill(i, 0, 0, 0, 'test'); cut++; }
            ok(cut < s.n * 0.35, `${name}: cutting the foot is a small part of it (${cut} of ${s.n})`); for (let k = 0; k < 1200; k++) g.step(1 / 60, still);
            ok(airborne(W, s) === 0, `${name}: nothing left hanging (${airborne(W, s)})`); ok(s.alive < s.n * 0.1, `${name}: it is down (${s.alive} of ${s.n} left)`);
        }
    });
    await suite('shop', () => {
        const g = fresh(), S = g.S; ok(!g.buy('h.pow') && g.lv('h.pow') === 0, 'no money, no order'); S.money = 1e12;
        ok(!g.open('cannon') && !g.buy('cannon'), 'the cannon waits for the carver');
        for (const o of P.ORDERS) if (o.tool) { const m = S.money, c = g.cost(o.id); ok(g.open(o.id) && c > 0, o.id + ' is on offer in its turn'); g.buy(o.id); ok(g.lv(o.id) === 1 && Math.abs(m - c - S.money) < 1, o.id + ' costs what it says'); ok(S.tool === o.id, o.id + ' is in hand once bought'); }
        for (const o of P.ORDERS) { let k = 0; while (g.open(o.id) && k++ < 20) { const c = g.cost(o.id); g.buy(o.id); ok(g.cost(o.id) > c, o.id + ' gets dearer'); } ok(g.lv(o.id) === o.max, `${o.id} ends at ${o.max}`); ok(!g.buy(o.id) && g.lv(o.id) === o.max, o.id + ' is not sold twice'); ok(o.short && o.short.length < 19, o.id + ' says in a few words what it does'); }
    });
    await suite('free', () => {
        const g = fresh(), bot = new Bot(g, 9, 1, true); while (g.left() > 0.55) bot.step(1 / 30);
        const R = P.rng(77), p = g.pl; g.S.tool = 'hammer'; g.pin.on = false; for (let k = 0; k < 90; k++) g.step(1 / 60, still);
        for (let n_ = 0; n_ < 40; n_++) { const a = R() * 6.283, d = 175 * Math.sqrt(R()); p.x = Math.sin(a) * d; p.z = Math.cos(a) * d; p.y = 0; p.vx = p.vy = p.vz = 0; const x = p.x, z = p.z; let far = 0; for (let q = 0; q < 4 && far < 2.5; q++) { p.yaw = q * 1.571; for (let k = 0; k < 150; k++) { g.step(1 / 60, { mx: 0, mz: 1, yaw: p.yaw, pitch: 0, use: false, jump: k % 40 < 2 }); far = Math.max(far, Math.hypot(p.x - x, p.z - z)); } } ok(far >= 2.5 && isFinite(p.y) && p.y > -1, `away from ${x | 0},${z | 0} (${far.toFixed(1)} m)`); }
    });
    await suite('save', () => {
        const g = fresh(), bot = new Bot(g, 4, 1, true); while (g.left() > 0.8) bot.step(1 / 30); for (let k = 0; k < 600; k++) g.step(1 / 60, still);
        const str = g.save(), h = fresh(); ok(typeof str === 'string' && str.length < 60000, 'a save is a string that fits: ' + str.length); ok(h.load(str) === true, 'it loads');
        ok(Math.abs(h.W.gone - g.W.gone) <= 40 && h.W.gone >= g.W.gone, `as much is gone: ${g.W.gone} and ${h.W.gone}`); let back = 0; for (let i = 0; i < g.W.n; i++) if (g.W.state[i] === 2 && h.W.state[i] === 0) back++; ok(back === 0, 'nothing broken stands again: ' + back);
        ok(h.S.money === g.S.money && JSON.stringify(h.S.own) === JSON.stringify(g.S.own) && h.S.tool === g.S.tool, 'money, orders and tool');
        const was = h.W.gone; for (let k = 0; k < 240; k++) h.step(1 / 60, still); ok(h.W.gone - was < 60, 'and it stands as it was left: ' + (h.W.gone - was));
        {   // left in the middle of a collapse: what was in the air is gone, paid for, and a golden Pim among it is found; the round one left behind is none the richer
            const f = fresh(), W = f.W, s = W.structs.find(s => s.name === 'Golden Pim'), S = f.S; S.money = S.earned = 5000; for (let i = s.a; i < s.b; i++) if (W.state[i] === 0) W.release1(i); let air = 0, au = 0; for (let i = 0; i < W.n; i++) if (W.state[i] === 1) { air++; if (W.mat[i] === P.M.GOLD) au++; }
            const n = f.save(), k = fresh(); k.load(n); ok(air > 0 && au === 1 && k.S.gold === 1, `a golden Pim in the air when one leaves is found (${k.S.gold}, ${air} in the air)`); ok(k.S.money > 5300 && k.S.earned === k.S.money, 'and paid for: ' + k.S.money.toFixed(0)); ok(S.money === 5000 && S.gold === 0 && f.save() === n, 'saving changes nothing here');
            const z = fresh(); z.load(k.save()); ok(z.S.money === k.S.money && z.S.gold === 1, 'and it is paid for once'); }
        for (const junk of ['', 'null', '{}', 'not json', '{"v":99}', str.slice(0, 200)]) { const f = fresh(); let r; try { r = f.load(junk); } catch (e) { r = 'threw ' + e.message; } ok(!r && f.W.gone === 0, 'refused: ' + junk.slice(0, 12) + ' ' + r); }
    });
    await suite('skills', async () => {
        // most people press E or R as soon as it is green and never read the tickets: that has to lead to the new tools
        for (const seed of [1, 2, 3]) { const g = fresh(), S = g.S, R = P.rng(seed), got = [];
            for (const t of P.TOOLS.slice(1)) { S.money = 1e9; g.buy(t); g.pick('hammer'); const first = g.rail().slice(0, 2); if (first.some(id => P.ORDER[id].col === t)) got.push(t); for (let k = 0; k < 8; k++) { const c = g.rail().slice(0, 2).filter(id => !P.ORDER[id].tool); if (c.length) g.buy(c[Math.floor(R() * c.length)]); } }
            ok(got.join() === P.TOOLS.slice(1).join(), `one of the first two tickets is for the newest tool, whatever is in hand (${got})`); ok(P.TOOLS.slice(1).every(t => P.ORDERS.some(o => o.col === t && !o.tool && g.lv(o.id))), 'and who only ever takes those has something for every tool'); }
        // the same eight places, the same shaky hand, upgrades as such a player has them a minute after buying: the new tool beats the old ones
        const hammer = { 'h.pow': 6, 'h.wide': 4, 'h.spd': 5, 'h.home': 1, 'h.quake': 2, 'y.reach': 3, 'y.run': 3 }, knife = { knife: 1, 'k.pow': 3, 'k.len': 3, 'k.push': 1 }, cannon = { cannon: 1, 'c.pow': 3, 'c.rate': 2, 'c.burst': 1 };
        const T = { knife: [{ ...hammer, 'h.pow': 5, 'h.wide': 3, 'h.spd': 4, 'h.quake': 0, knife: 1, 'k.pow': 2, 'k.len': 2, 'k.push': 1 }, ['hammer'], 1.15], cannon: [{ ...hammer, ...knife, ...cannon, 'c.pow': 2 }, ['hammer'], 1.3], cooker: [{ ...hammer, ...knife, ...cannon, cooker: 1, 'b.size': 1, 'b.pow': 1, 'b.n': 1 }, ['hammer', 'cannon'], 1.25] };
        const jobs = Object.entries(T).flatMap(([t, [own, old]]) => [t, ...old].map(tool => ({ own, tool, t }))), res = await Promise.all(jobs.map(lab => new Promise((yes, no) => { const w = new Worker(fileURLToPath(import.meta.url), { workerData: { lab, page: PAGE } }); w.on('message', yes); w.on('error', no); })));
        const n = (t, tool) => res[jobs.findIndex(j => j.t === t && j.tool === tool)]; for (const [t, [, old, by]] of Object.entries(T)) for (const o of old) { const a = n(t, t), b = n(t, o); console.log(`     ${t} ${a.toFixed(0)} pieces a minute, ${o} ${b.toFixed(0)}`); ok(a > b * by, `the ${t} outdoes the ${o} once it has its first upgrades (${a.toFixed(0)} and ${b.toFixed(0)})`); }
    });
    await suite('curve', async () => {
        const runs = await Promise.all([1, 2, 3, 4, 5, 6].map(seed => new Promise((res, rej) => { const w = new Worker(fileURLToPath(import.meta.url), { workerData: { seed, page: PAGE } }); w.on('message', res); w.on('error', rej); })));
        const BY = { knife: [1.5, 5], cannon: [5, 11], cooker: [7.5, 16], masher: [13, 24], microwave: [15, 30], pin: [17.5, 34] };
        for (const r of runs) {
            const t = r.tools, who = 'player ' + r.seed; console.log(`     ${who}: ${Object.entries(t).map(([k, v]) => `${k} ${v.min.toFixed(1)} (${(v.left * 100).toFixed(0)} %)`).join(', ')}, the end ${r.min.toFixed(1)}`);
            ok(r.done, who + ' squashes the last pea'); ok(r.gone >= r.total - 1, `${who}: the park is empty (${r.total - r.gone} left)`); ok(r.min > 22 && r.min < 60, `${who}: ${r.min.toFixed(1)} minutes`);
            for (const [k, [a, b]] of Object.entries(BY)) ok(t[k] && t[k].min >= a && t[k].min <= b, `${who}: ${k} at ${t[k] && t[k].min.toFixed(1)}, wanted ${a} to ${b}`);
            ok(t.pin && t.pin.left > 0.35, `${who}: the pin has a park to roll over (${(t.pin.left * 100).toFixed(0)} %)`); ok(t.pin && t.pin.min - t.microwave.min > 1, who + ': the microwave has more than a minute to itself');
            const R = r.rate, before = Math.max(R.hammer || 0, R.knife || 0, R.cannon || 0, R.cooker || 0); console.log('       best minute: ' + Object.entries(R).map(([k, v]) => k + ' ' + v).join(', '));
            ok(R.masher > before * 1.3, `${who}: the masher beats everything before it (${R.masher} and ${before})`); ok(R.pin > Math.max(5000, R.masher), `${who}: the pin has a minute of 5,000 pieces (${R.pin})`);
            const half = r.minutes.slice(-9).reduce((a, m) => a + m.gone, 0); ok(half > r.total * 0.36, `${who}: the last nine minutes take ${(half / r.total * 100).toFixed(0)} % of it`);
            const dead = r.minutes.slice(0, -3).filter(m => m.gone < 25 && m.left > 0.02).length; ok(dead <= 1, `${who}: ${dead} minutes in which next to nothing broke`);
        }
    });
    await suite('offices', async () => {
        const runs = [1, 2, 3, 4].map(seed => new Promise((res, rej) => { const w = new Worker(fileURLToPath(import.meta.url), { workerData: { seed, page: PAGE, site: 1 } }); w.on('message', res); w.on('error', rej); }));
        const park = fresh().save(), g = fresh(1), W = g.W, two = g.save(); for (const s of W.structs) W.touch(s); for (let k = 0; k < 240; k++) g.step(1 / 60, still); ok(W.total > 30000 && W.gone === 0, `offices: ${W.total} pieces, and nothing falls by itself (${W.gone})`);
        ok(!fresh(1).load(park), 'offices: the save of the park is refused here'); ok(!fresh().load(two), 'offices: and theirs in the park'); ok(fresh(1).load(two), 'offices: their own loads');
        {   const f = fresh(1), S = f.S; S.money = 1e12; for (const o of P.ORDERS) if (o.tool && !f.lv(o.id)) { ok(f.open(o.id), 'offices: ' + o.id + ' is on offer in its turn'); f.buy(o.id); ok(S.tool === o.id, 'offices: ' + o.id + ' is in hand once bought'); }
            for (const o of P.ORDERS) { let k = 0; while (f.open(o.id) && k++ < 20) { const c = f.cost(o.id); f.buy(o.id); ok(f.cost(o.id) > c, `offices: ${o.id} gets dearer`); } ok(f.lv(o.id) === o.max, `offices: ${o.id} ends at ${o.max}`); ok(o.short && o.short.length < 19, `offices: ${o.id} says in a few words what it does`); } }
        {   // hooked at the foot from twenty metres and pulled: down it comes, and not on its own spot
            const f = fresh(1), s = f.W.structs.find(s => s.name === 'Clause'), p = f.pl; f.S.own.fork = 1; f.pick('fork'); const D = Math.hypot(s.x, s.z) || 1, ux = -s.x / D, uz = -s.z / D; p.x = s.x + ux * (s.r + 14); p.z = s.z + uz * (s.r + 14); p.y = 0; let t = 0, most = 0; for (; t < 60 * 14 && s.alive > s.n * .3; t++) { const x = s.x - p.x, z = s.z - p.z; f.step(1 / 60, { mx: 0, mz: 0, yaw: Math.atan2(-x, -z), pitch: 0, use: !(f.line && f.line.loose) }); most = Math.max(most, s.alive); }
            ok(s.alive < s.n * .3, `offices: the fork has an office tower over within a quarter of a minute (${s.alive} of ${s.n} left after ${(t / 60).toFixed(1)} s)`); }
        {   const f = fresh(1); f.S.own.plug = 1; f.pick('plug'); let near = 1e9; for (let k = 0; k < 420; k++) { f.step(1 / 60, { mx: 0, mz: k > 200 ? 1 : 0, yaw: 0, pitch: -1.3, use: true }); if (f.drain.on > .1) near = Math.min(near, Math.hypot(f.drain.x - f.pl.x, f.drain.z - f.pl.z) - f.drain.mouth * 1.2); } ok(near > 0, `offices: the drain never opens under one's own feet (${near.toFixed(1)} m)`); }
        {   // held down, the fork casts again until it bites; the whisk never comes down on its owner; what it throws arrives, and hits
            const at = (f, s, y) => { const x = s.x - f.pl.x, z = s.z - f.pl.z; return { mx: 0, mz: 0, yaw: Math.atan2(-x, -z), pitch: Math.atan2(y - 1.6, Math.hypot(x, z)) }; };
            const beside = (f, a, b, d) => { const D = Math.hypot(b.x - a.x, b.z - a.z); f.pl.x = (a.x + b.x) / 2 - (b.z - a.z) / D * d; f.pl.z = (a.z + b.z) / 2 + (b.x - a.x) / D * d; f.pl.y = 0; };
            { const f = fresh(1), s = f.W.structs.find(s => s.name === 'Clause'), D = Math.hypot(s.x, s.z); f.S.own.fork = 1; f.pick('fork'); f.pl.x = s.x * (1 - 30 / D); f.pl.z = s.z * (1 - 30 / D); for (let k = 0; k < 90; k++) f.step(1 / 60, { ...at(f, s, 8), pitch: 1.4, use: true }); ok(!f.line, 'offices: nothing to hook in the sky'); let k = 0; for (; k < 120 && !f.line; k++) f.step(1 / 60, { ...at(f, s, 8), use: true }); ok(f.line, 'offices: the fork held down casts again after a miss'); }
            { const f = fresh(1); f.S.own.whisk = 1; f.pick('whisk'); let near = 1e9; for (let k = 0; k < 300; k++) { f.step(1 / 60, { mx: 0, mz: k > 150 ? 1 : 0, yaw: 0, pitch: -1.3, use: true }); if (f.twist.on > .1) near = Math.min(near, Math.hypot(f.twist.x - f.pl.x, f.twist.z - f.pl.z) - f.twist.r); } ok(near > 0, `offices: the whisk stays off the one who holds it (${near.toFixed(1)} m)`); }
            let hit = 0, tries = 0; for (const n of [3, 10, 30]) { const f = fresh(1), W = f.W, C = W.structs.filter(s => s.name === 'chambers'), A = C[n], T = C.filter(s => s !== A && Math.hypot(s.x - A.x, s.z - A.z) > 28).sort((p, q) => Math.hypot(p.x - A.x, p.z - A.z) - Math.hypot(q.x - A.x, q.z - A.z))[0]; f.S.own.whisk = 1; f.pick('whisk'); beside(f, A, T, 32);
                for (let k = 0; k < 180; k++) f.step(1 / 60, { ...at(f, A, 5), use: true }); for (let k = 0; k < 12; k++) f.step(1 / 60, { ...at(f, T, 6), use: true }); const t0 = T.alive; for (let k = 0; k < 200; k++) f.step(1 / 60, { ...at(f, T, 6), use: false }); tries++; if (T.alive < t0 - 8) hit++; }
            ok(hit >= 2, `offices: what the whisk throws breaks the building it is aimed at (${hit} of ${tries})`); }
        const BY = { fork: [1.2, 5], cooker: [2.8, 8], whisk: [5, 12], plug: [7, 16] };
        for (const r of await Promise.all(runs)) { const t = r.tools, who = 'offices, player ' + r.seed; console.log(`     ${who}: ${Object.entries(t).map(([k, v]) => `${k} ${v.min.toFixed(1)} (${(v.left * 100).toFixed(0)} %)`).join(', ')}, the end ${r.min.toFixed(1)}`); console.log('       best minute: ' + Object.entries(r.rate).map(([k, v]) => k + ' ' + v).join(', '));
            ok(r.done && r.gone >= r.total - 1, `${who}: all of it is gone`); ok(r.min > 10 && r.min < 24, `${who}: ${r.min.toFixed(1)} minutes`); for (const [k, [a, b]] of Object.entries(BY)) ok(t[k] && t[k].min >= a && t[k].min <= b, `${who}: ${k} at ${t[k] && t[k].min.toFixed(1)}, wanted ${a} to ${b}`);
            ok(t.plug && t.plug.left > .25, `${who}: the plug has a town to drain (${t.plug && (t.plug.left * 100).toFixed(0)} %)`); ok(r.rate.plug > Math.max(r.rate.hammer || 0, r.rate.fork || 0, r.rate.cooker || 0, r.rate.whisk || 0), `${who}: the plug has the best minute`); }
    });
    console.log(fails ? `${fails} of ${n} checks failed` : `all ${n} checks passed`); process.exit(fails ? 1 : 0);
}
