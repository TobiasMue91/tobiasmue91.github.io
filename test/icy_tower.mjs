#!/usr/bin/env node
// Test suite for games/icy_tower.html (Strike Anywhere).
//
// The game stands on one rule, speed is height, and on a tower that can always be climbed. Both are a handful of numbers, and
// changing one breaks something far away: a longer jump that outruns its own rescue made the best players die soonest. So
// the page keeps its rules in <script id="core"> with no DOM, and this runs them in Node. No browser, no server, a second.
//
//   world   every floor is within a standing jump's reach of the one below, inside the walls, the same for the same seed
//   rules   hops, leaps and spins, bounce and strike, chains and their bonus, the spare spark, brittle floors, water, saves
//   pacing  bots with a person's delay: practice pays, nobody climbs for ever, the first labels are within a beginner's reach
//
//   node test/icy_tower.mjs [world|rules|pacing] [--page=old.html]      VERBOSE=1 prints every assertion and the pacing table
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import vm from 'node:vm';

const args = process.argv.slice(2), pageArg = args.find(a => a.startsWith('--page='));
const PAGE = pageArg ? pageArg.slice(7) : fileURLToPath(new URL('../games/icy_tower.html', import.meta.url));
const suites = args.filter(a => !a.startsWith('--')), want = s => !suites.length || suites.includes(s);
const core = readFileSync(PAGE, 'utf8').match(/<script id="core">([\s\S]*?)<\/script>/);
if (!core) { console.log('no <script id="core"> block in ' + PAGE); process.exit(1); }
const T = vm.runInNewContext(core[1] + ';Tower');
let passes = 0, failures = 0;
const check = (ok, what, detail = '') => { if (ok) { passes++; if (process.env.VERBOSE) console.log('  ok    ' + what); } else { failures++; console.log(`  FAIL  ${what} ${detail}`); } };
const run = (S, secs, input = {dir: 0, jump: false}, each) => { for (let i = 0; i < secs / T.STEP && !S.over; i++) { T.step(S, typeof input === 'function' ? input(S) : input); if (each) each(S); } return S; };
const types = S => S.ev.map(e => e.type);

if (want('world')) {
    let worst = 0, out = 0, thinPair = 0, full = 0, early = 0;
    for (let seed = 1; seed <= 60; seed++) {
        const S = T.start(seed); T.floor(S, 600);
        for (let n = 1; n <= 600; n++) {
            const f = S.floors[n], p = S.floors[n - 1];
            if (f.x < T.WALL - 1 || f.x + f.w > T.W - T.WALL + 1) out++;
            worst = Math.max(worst, f.x - (p.x + p.w), p.x - (f.x + f.w));
            if (f.thin && p.thin) thinPair++;
            if (f.thin && n <= 100) early++;
            if ((n % 50 === 0 || T.ZONES.includes(n)) && f.w === T.W - 2 * T.WALL && !f.thin) full++;
        }
    }
    check(out === 0, 'floors stay between the walls', out); check(worst <= 92, 'the gap sideways to the next floor is short', worst);
    check(thinPair === 0, 'never two brittle floors in a row', thinPair); check(early === 0, 'none of them below floor 100', early); check(full === 60 * 13, 'every fiftieth floor, and the first of every label, spans the tower', full);
    const a = T.start(5), b = T.start(5), c = T.start(6); [a, b, c].forEach(S => T.floor(S, 80));
    check(JSON.stringify(a.floors) === JSON.stringify(b.floors) && JSON.stringify(a.floors) !== JSON.stringify(c.floors), 'a tower number is a tower');
    // the gap really is jumpable from a standstill on the edge of the floor below
    let stuck = 0;
    for (let seed = 1; seed <= 12; seed++) for (let n = 1; n < 400; n += 7) {
        const S = T.start(seed), p = T.floor(S, n - 1), f = T.floor(S, n), d = f.x > p.x + p.w ? 1 : f.x + f.w < p.x ? -1 : 0;
        Object.assign(S, {x: d > 0 ? p.x + p.w - 2 : d < 0 ? p.x + 2 : Math.max(f.x, p.x) + 4, y: (n - 1) * T.GAP, on: n - 1, last: n - 1, top: n - 1, water: -1e5, goal: -1e5});
        const c = f.x + f.w / 2; run(S, 1.2, s => ({dir: d * (Math.abs(c - s.x - s.vx * .25) > 9 ? Math.sign(c - s.x - s.vx * .25) * d : 0), jump: s.on === n - 1})); if (S.top < n) stuck++;
    }
    check(stuck === 0, 'every floor can be reached from a standstill below it', stuck);
}

if (want('rules')) {
    const peak = vx => { const S = T.start(1); S.water = S.goal = -1e6; S.vx = vx; let y = 0; for (let i = 0; i < 200; i++) { S.x = 240; S.vx = vx; T.step(S, {dir: Math.sign(vx), jump: i < 2}); y = Math.max(y, S.y); if (S.vy < 0) break; } return y / T.GAP; };
    check(peak(0) > 1.15 && peak(0) < 1.3, 'a standing hop clears one floor', peak(0));
    check(peak(T.VMAX / 2) > 2 && peak(T.VMAX / 2) < 3, 'a half-speed leap clears two');
    check(peak(T.VMAX) > 5 && peak(T.VMAX) < 5.2, 'a full run clears five', peak(T.VMAX));
    let up = true; for (let v = 40; v <= T.VMAX; v += 40) up &&= peak(v) > peak(v - 40); check(up, 'faster is always higher');

    check(Array.from({length: T.VMAX + 1}, (_, vx) => vx).every(vx => T.lift({vx, on: 0, dir: Math.sign(vx)}) === Math.floor(peak(vx))), 'jump indicator matches the reachable floor');

    // Holding jump must not earn a chain without any steering.
    let free = 0;
    for (let i = 1; i <= 1000; i++) {
        const S = run(T.start(i), 1.4, {dir: 0, jump: true});
        if (S.jumps || S.best || S.bonus || S.ev.some(e => e.up > 1)) free++;
    }
    check(!free, 'no free chains on the first thousand towers', free);
    {
        const jump = vx => {
            const S = T.start(7);
            const drag = T.VMAX - T.nextSpeed({vx: T.VMAX, dir: 0, on: 0});
            S.vx = vx + Math.sign(vx) * drag;
            T.step(S, {dir: 0, jump: true});
            return S;
        };
        check(jump(0).ev[0].kind === 'hop' && jump(320).ev[0].kind === 'leap', 'hop and running leap have distinct cues');
        check([-1, 1].every(d => jump(479.99 * d).ev[0].kind === 'leap' && jump(480 * d).ev[0].kind === 'spin'), 'spin starts at 75% in either direction');
        const S = jump(480);
        run(S, .25, {dir: -1, jump: false});
        const R = T.unpack(JSON.parse(JSON.stringify(T.pack(S))));
        check(S.vx < 480 && T.kind(R.launch) === 'spin' && R.launch === S.launch && S.vy === R.vy, 'braking and saving preserve the original spin');
        const old = T.pack(S); delete old.launch; delete old.spark;
        const legacy = T.unpack(old);
        check(legacy.launch === null && legacy.spark === 'empty' && legacy.vx === R.vx, 'saves from before spins resume in flight');
    }

    // walls
    const toWall = (when, start) => { const S = T.start(1); Object.assign(S, {x: 380, vx: 600, dir: 1, turned: 9}); let hit = -1; run(S, .6, s => ({dir: when(s, hit) ? -1 : 1, jump: false}), s => { if (hit < 0 && (s.hit || s.strikes)) hit = s.time; }); return S; };
    const plain = toWall(() => false); check(types(plain).includes('bump') && !plain.strikes, 'holding on into the wall is a bounce');
    const late = toWall((s, hit) => hit >= 0 && s.time - hit > .12); check(late.strikes === 1, 'a flick a moment after the wall still strikes');
    const lost = toWall((s, hit) => hit >= 0 && s.time - hit > .3); check(lost.strikes === 0, 'much later it does not');
    { const S = T.start(1); Object.assign(S, {x: 425, vx: 600, dir: 1, turned: 9}); T.step(S, {dir: 1, jump: false}); run(S, .1, {dir: -1, jump: false}); check(S.strikes === 1 && S.vx < -580, 'a flick just before it strikes, and no speed is lost', S.vx); }
    { const S = T.start(1); Object.assign(S, {x: 425, vx: 600, dir: 1, turned: 9}); while (!S.hit) T.step(S, {dir: 1, jump: false}); check(Math.abs(S.vx + 600 * .72) < 12, 'an unflicked bounce keeps 72 percent', S.vx); }
    { const S = T.start(1); Object.assign(S, {x: 430, vx: 90, dir: 1}); run(S, .3, {dir: 1, jump: false}); check(S.vx >= 0 && !types(S).includes('bump'), 'a slow walk into the wall just stops'); }

    // chains
    const hop = (S, n) => { S.y = n * T.GAP + 1; S.x = S.floors[n].x + S.floors[n].w / 2; S.vx = 0; S.vy = -60; S.on = -1; S.water = S.goal = S.y - 200; run(S, .1); };
    { const S = T.start(3); T.floor(S, 60); hop(S, 3); hop(S, 7); hop(S, 12); check(S.chain === 12 && S.jumps === 3 && T.score(S) === 120, 'leaps of two and more add up', S.chain); hop(S, 13); check(S.chain === 0 && T.score(S) === 130 + 144, 'one short hop ends the chain and pays its square', T.score(S)); }
    { const S = T.start(3); T.floor(S, 60); hop(S, 4); hop(S, 5); check(S.bonus === 0, 'one leap alone is no chain'); }
    { const S = T.start(3); T.floor(S, 60); hop(S, 4); hop(S, 9); S.water = S.goal = -1e5; run(S, T.CHAIN + .1); check(S.jumps === 0 && S.bonus === 81, 'three seconds without a landing burn it out', S.bonus); }

    // A linked 20 floors buys one rescue. An assisted landing pays no extra chain.
    {
        const S = T.start(7); T.floor(S, 70);
        for (const n of [4, 9, 14, 18]) hop(S, n);
        check(S.spark === 'empty', '18 linked floors are not enough');
        hop(S, 20);
        const R = T.unpack(JSON.parse(JSON.stringify(T.pack(S))));
        check(R.spark === 'ready' && types(S).includes('spark'), 'a 20-floor chain earns a spark that survives saving');
        R.water = R.goal = R.y + 16;
        T.step(R, {dir: 0, jump: false});
        check(!R.over && R.spark === 'rising' && R.vy > 0 && types(R).includes('rescue') && R.bonus === 400, 'water uses the spark and banks the chain');
        const A = T.unpack(JSON.parse(JSON.stringify(T.pack(R))));
        run(A, 1.4);
        check(A.spark === 'spent' && A.on > 20 && !A.jumps && A.bonus === 400, 'a resumed rescue lands on ice and does not start a chain');
        T.floor(A, 65);
        for (const n of [29, 34, 39, 44, 49]) hop(A, n);
        check(A.spark === 'spent' && !types(A).includes('spark'), 'a second chain cannot refill the spark');
        run(A, 60);
        check(A.over && types(A).includes('out'), 'the next fall ends the run');
    }

    {
        const S = T.start(3); T.floor(S, 60); hop(S, 4);
        check(T.liveScore(S) === 40, 'the score never promises a one-jump bonus');
        hop(S, 9);
        check(T.liveScore(S) === 90 + 81, 'a guaranteed chain counts in the total immediately');
        const R = T.unpack(JSON.parse(JSON.stringify(T.pack(S))));
        T.finish(R); T.finish(R);
        check(T.score(R) === T.liveScore(S) && T.liveScore(R) === T.score(R), 'ending a resumed climb pays that bonus exactly once');
    }

    // brittle floors
    { const S = T.start(3); let n = 101; while (!T.floor(S, n).thin) n++; S.top = S.last = n - 1; hop(S, n); check(S.on === n, 'a brittle floor holds at first'); run(S, T.CRACK + .1); check(S.floors[n].t === 0 && S.y < n * T.GAP, 'and breaks under whoever stays'); }

    // water
    { const S = T.start(2); run(S, 20); check(!S.over && !S.moving, 'the water waits for the first floors'); T.floor(S, 30); hop(S, T.WAIT); check(S.moving && types(S).includes('melt'), 'and starts at floor five'); run(S, 60); check(S.over, 'standing still ends the climb'); }
    { const S = T.start(2); T.floor(S, 80); hop(S, 40); S.water = S.goal = 40 * T.GAP - T.CHASE; S.on = -1; S.y = 40 * T.GAP + 200; S.vy = 1100; S.water0 = S.water; run(S, .3); check(S.water - S.water0 < 40, 'a high jump does not pull the water up after it', S.water - S.water0); }
    { const S = T.start(2); S.moving = true; const v = T.speed(S); S.level = 3; check(T.speed(S) > v * 2, 'it rises faster with time'); }

    // A late wall turn must still work when the page is restored between the hit and the turn.
    {
        const S = T.start(1); Object.assign(S, {x: 425, vx: 600, dir: 1, turned: 9});
        run(S, .08, {dir: 1, jump: false});
        const R = T.unpack(JSON.parse(JSON.stringify(T.pack(S))));
        check(!!R.hit && R.hit.t === S.hit.t, 'the late turn window survives a reload');
        for (const game of [S, R]) T.step(game, {dir: -1, jump: false});
        check(R.strikes === 1 && R.vx === S.vx, 'the restored turn keeps the same speed');
    }

    // a run kept
    { const S = T.start(9); run(S, 6, s => ({dir: Math.sin(s.time * 2) > 0 ? 1 : -1, jump: s.time % 1 > .5})); S.ev = []; const R = T.unpack(JSON.parse(JSON.stringify(T.pack(S)))); check(!!R, 'a run comes back');
      const go = s => ({dir: Math.sin(s.time * 3) > 0 ? 1 : -1, jump: true}); run(S, 2, go); run(R, 2, go); check(R && R.x === S.x && R.y === S.y && T.score(R) === T.score(S), 'and goes on exactly as it was'); }
    check([null, {}, {seed: 1}, {...T.pack(T.start(1)), cracked: [null]}, {...T.pack(T.start(1)), y: 'x'}, {...T.pack(T.start(1)), x: null}, {...T.pack(T.start(1)), over: true}].every(o => T.unpack(o) === null), 'a damaged one is refused');
}

if (want('pacing')) {
    let rs = 1; const R = () => { rs = Math.imul(rs ^ rs >>> 15, 1 | rs); rs = rs + Math.imul(rs ^ rs >>> 7, 61 | rs) ^ rs; return ((rs ^ rs >>> 14) >>> 0) / 4294967296; };
    // decides 30 times a second, acts `lag` later; jumps at speed `v` or `edge` before the end of a floor; flicks some walls
    function play(seed, o) {
        rs = seed * 7919 + 1; const S = T.start(seed), q = []; let cur = {dir: 1, jump: false}, flicked = null, go = 1;
        while (!S.over && S.time < 600) {
            if ((S.time * 120 | 0) % 4 === 0) {
                let dir = go, jump = false;
                if (S.on >= 0) {
                    const f = T.floor(S, S.on), L = f.x - S.x, E = f.x + f.w - S.x, room = go > 0 ? E : -L, v = Math.abs(S.vx), full = f.w > 380;
                    if (!S.vx) dir = go = E > -L ? 1 : -1;
                    jump = v > o.v || (full ? room < 30 && !S.hit : room < o.edge + v * .05 || S.jumps && S.fuse < .8);
                } else if (S.vy < 300) {
                    let b = null; const n0 = Math.floor((S.y - 5) / T.GAP);
                    for (let n = n0; n > n0 - 4 && n >= 0; n--) {
                        const f = T.floor(S, n); if (f.t === 0) continue;
                        const t = (S.vy + Math.sqrt(S.vy * S.vy + 4400 * Math.max(0, S.y - n * T.GAP))) / 2200, lo = T.WALL + 10, hi = T.W - lo, c = f.x + f.w / 2;
                        let x = S.x + S.vx * t; if (x > hi) x = hi - (x - hi) * .8; if (x < lo) x = lo + (lo - x) * .8;
                        const cost = Math.abs(c - x) - f.w / 2 + (S.last >= n - 1 ? 60 : 0) + (n0 - n) * 25;
                        if (!b || cost < b.cost) b = {cost, d: Math.sign(c - x) || 1, inside: Math.abs(c - x) < f.w / 2 - 8};
                    }
                    if (b && R() < o.aim) dir = b.inside ? go : b.d;
                }
                if (S.hit && flicked !== S.hit) { flicked = S.hit; go = R() < o.flick ? -S.hit.side : go; if (go === S.hit.side) q.push([S.time + .3, {turn: -S.hit.side}]); dir = go; }
                if (S.on < 0 && Math.abs(S.vx) > 120) go = Math.sign(S.vx);
                q.push([S.time + o.lag, {dir, jump}]);
            }
            while (q.length && q[0][0] <= S.time) { const e = q.shift()[1]; if (e.turn) go = e.turn; else cur = e; }
            T.step(S, cur); S.ev.length = 0;
        }
        return S;
    }
    const mid = (a, q = .5) => [...a].sort((x, y) => x - y)[Math.floor(a.length * q)], tops = {};
    for (const [n, o] of Object.entries({first: {lag: .22, flick: .05, v: 300, edge: 50, aim: .5}, good: {lag: .12, flick: .85, v: 540, edge: 28, aim: 1}, expert: {lag: .05, flick: 1, v: 600, edge: 16, aim: 1}})) {
        const A = Array.from({length: 60}, (_, i) => play(i + 1, o)); tops[n] = mid(A.map(S => S.top));
        if (process.env.VERBOSE) console.log(`  ${n.padEnd(8)} seconds ${mid(A.map(S => S.time)).toFixed(0)}, floor ${[.1, .5, .9].map(q => mid(A.map(S => S.top), q)).join(' / ')}, chain ${mid(A.map(S => S.best))}`);
        check(A.every(S => S.over), `${n}: every climb ends`);
        if (n === 'first') check(mid(A.map(S => S.top), .25) >= 50, 'a clumsy climber sees the third label three times in four');
    }
    check(tops.good > tops.first && tops.expert > tops.good * 1.25, 'practice pays', JSON.stringify(tops));
}
console.log(failures ? `\n${failures} failed, ${passes} passed` : `\nall ${passes} passed`);
process.exit(failures ? 1 : 0);
