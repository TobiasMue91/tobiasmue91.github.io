#!/usr/bin/env node
// Test suite for games/firefly_jar.html.
//
// Firefly Jar is an incremental: every number pulls on every other, and the ways it goes wrong
// are invisible on the page. A season that takes three times as long as the one before, a
// multiplier that feeds another until a night earns fifty nights' worth, a wall of saving
// before a gate, a passive helper that plays better than the player. So the page keeps its
// rules in a <script id="core"> block with no DOM, and this runs that block in Node: bots with
// a person's reaction time and pointer speed play the whole year, on a phone-sized meadow and
// a desktop one, and the pacing targets are checked against what they did.
//
//   node test/firefly_jar.mjs                 # everything (about a minute)
//   node test/firefly_jar.mjs rules skill     # named suites only
//   node test/firefly_jar.mjs pace --report   # print the bots' year night by night
//   node test/firefly_jar.mjs pace --seed=7   # the same year on other seeds
//   node test/firefly_jar.mjs --page=old.html # run against another copy of the page
//
// Suites: rules, sky (weather, the moon, years), skill, pace.

import {readFileSync} from 'fs';
import {fileURLToPath} from 'url';
import {dirname, join} from 'path';
import vm from 'vm';

const HERE = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const pageArg = args.find(a => a.startsWith('--page='));
const PAGE = pageArg ? pageArg.slice(7) : join(HERE, '..', 'games', 'firefly_jar.html');
const REPORT = args.includes('--report');
const seedArg = args.find(a => a.startsWith('--seed='));
const SEED = seedArg ? +seedArg.slice(7) : 3;
const ALL = ['rules', 'sky', 'skill', 'pace'];
const picked = args.filter(a => !a.startsWith('--'));
const suites = picked.length ? picked : ALL;

let failures = 0, passes = 0;
const fail = (what, detail) => {
    failures++;
    console.log(`  FAIL  ${what}${detail ? '\n          ' + detail : ''}`);
};
const pass = what => {
    passes++;
    if (process.env.VERBOSE) console.log(`  ok    ${what}`);
};
const check = (ok, what, detail) => ok ? pass(what) : fail(what, detail);
const section = name => console.log(`\n=== ${name} ===`);

const HTML = readFileSync(PAGE, 'utf8');
const core = HTML.match(/<script id="core">([\s\S]*?)<\/script>/);
if (!core) {
    console.log('no <script id="core"> block in ' + PAGE);
    process.exit(1);
}
const ctx = vm.createContext({});
vm.runInContext(core[1] + '\nthis.FJ = FJ;', ctx);
const FJ = ctx.FJ;
const fmt = FJ.fmt, min = s => (s / 60).toFixed(1) + ' min';

const PHONE = {name: 'phone', W: 390, H: 844, vmax: 650};
const DESK = {name: 'desktop', W: 1280, H: 800, vmax: 1000};
const DT = 1 / 30, OVERHEAD = 8;       // seconds a person spends on the summary and the tree per night

/* ---------------- players ----------------
   A player looks at the meadow every `react` seconds, decides where to go, and moves the
   pointer there no faster than `vmax` pixels a second. The jar follows the pointer the way
   it does on the page. */
function player(opt) {
    const o = Object.assign({react: .3, vmax: 700, style: 'hunter'}, opt);
    let px = null, py = null, aim = null, look = 0;
    return (G, N) => {
        const P = N.P, jar = N.jar, d = (x, y) => Math.hypot(x - jar.x, y - jar.y);
        if (px === null) { px = jar.x; py = jar.y; }
        if (o.style === 'idle') return {x: jar.x, y: jar.y};
        look -= DT;
        if (look <= 0) {
            look = o.react;
            aim = decide(G, N, o, d);
        }
        let tx = px, ty = py;
        if (aim) {
            if (aim.f) { tx = aim.f.x; ty = aim.f.y; }
            else if (aim.aurora) { tx = jar.x + 60 > N.W - 30 ? 30 : jar.x + 60; ty = N.aurora ? FJ.auroraY(N, tx) : jar.y; }
            else { tx = aim.x; ty = aim.y; }
        }
        const dx = tx - px, dy = ty - py, dd = Math.hypot(dx, dy), st = o.vmax * DT;
        if (dd > st) { px += dx / dd * st; py += dy / dd * st; } else { px = tx; py = ty; }
        return {x: px, y: py};
    };
}
function decide(G, N, o, d) {
    const P = N.P, jar = N.jar, left = N.T - N.t, bank = N.lay.bank;
    // where the jar can be emptied: the lantern, flowers, the first stone of a path, and on
    // every other night a bud
    let drops = [{x: bank.x, y: bank.y}].concat(N.flowers, N.paths.map(p => p.pts[0]));
    if (N.buds.length && G.seasonNights % 2 === 0) drops = drops.concat(N.buds);
    const near = drops.reduce((b, q) => !b || d(q.x, q.y) < d(b.x, b.y) ? q : b, null);
    const atBank = jar.n > 0 && (d(bank.x, bank.y) < bank.r || N.flowers.some(f => d(f.x, f.y) < 42));
    if (atBank) return {x: jar.x, y: jar.y};
    if (jar.n >= P.cap || (jar.n > 0 && P.keep < 1 && left < d(near.x, near.y) / o.vmax + 1)) return {x: near.x, y: near.y};
    // the season's own mechanics are played by both players; they differ only in which fireflies they go for
    {
        if (N.aurora && N.aurora.dur - N.aurora.t > 1.5) return {aurora: true};
        if (N.trail) {
            const p = FJ.wispPos(N, N.trail.w[N.trail.next]);
            if (d(p.x, p.y) / o.vmax + .4 < N.trail.life - N.trail.t) return {x: p.x, y: p.y};
        }
        if (N.meteor) {
            const m = N.meteor, tt = d(m.x, m.y) / o.vmax + o.react;
            if (m.t + tt < 1.5) return {x: m.x + m.vx * tt, y: m.y + m.vy * tt};
        }
    }
    let best = null, bs = -1;
    for (const f of N.flies) {
        const tt = d(f.x, f.y) / o.vmax + o.react;
        let s;
        if (o.style === 'hunter') {
            // steers for the rarer lights it can reach: they are worth more than the common kind
            let v = (FJ.WORTH[f.k] - (f.k === 'f' ? 1 : 0)) * FJ.spotMul(N, f.x, f.y);
            s = v / (tt + .25);
        } else s = 1 / (tt + .01);
        if (s > bs) { bs = s; best = f; }
    }
    return best ? {f: best} : null;
}

// spends like a person who lights whatever is cheapest, and turns the season once nothing
// cheaper than the gate is left to buy
function shop(G) {
    for (;;) {
        const r = FJ.ROOTS.filter(q => FJ.canBuy(G, q)).sort((a, b) => FJ.cost(G, a) - FJ.cost(G, b) || (a.id === 'deep' ? -1 : 1))[0];
        if (!r) break;
        FJ.buy(G, r.id);
    }
    if (G.roots.memory) FJ.relight(G);
    for (;;) {
        const c = FJ.NODES.filter(q => !q.gate && !q.final && FJ.canBuy(G, q)).sort((a, b) => FJ.cost(G, a) - FJ.cost(G, b))[0];
        if (!c) break;
        FJ.buy(G, c.id);
    }
    const gate = FJ.NODES.find(q => (q.gate || q.final) && FJ.canBuy(G, q));
    return gate ? FJ.buy(G, gate.id) : false;
}
function night(G, size, seed, style) {
    const N = FJ.newNight(G, size.W, size.H, seed), act = player({vmax: size.vmax, style});
    while (!N.over) { FJ.step(G, N, act(G, N), DT); N.events.length = 0; }
    return {N, s: FJ.endNight(G, N)};
}
function playYear(size, seed, G0) {
    const G = G0 || FJ.newGame(seed), log = [];
    let wall = 0, k = 0;
    while (!G.done && k < 400) {
        const {N, s} = night(G, size, seed * 1000 + k++, 'hunter');
        wall += N.T + OVERHEAD;
        const season = G.season, before = G.bought;
        const summerLv = FJ.NODES.filter(q => q.s === 0 && !q.gate).reduce((a, q) => a + FJ.lvl(G, q.id), 0);
        const r = shop(G);
        log.push({k, season, T: N.T, total: s.total, buds: s.buds, budsIn: s.budsIn, bought: G.bought - before, turned: !!r && r !== 'lit', wall,
            summerLv: FJ.NODES.filter(q => q.s === 0 && !q.gate).reduce((a, q) => a + FJ.lvl(G, q.id), 0), summerBefore: summerLv});
    }
    return {G, log, wall};
}

/* ---------------- rules ---------------- */
function rules() {
    section('rules');
    const W = 800, H = 700;
    const fresh = () => { const G = FJ.newGame(7); return {G, N: FJ.newNight(G, W, H, 11)}; };
    const at = (N, f, dark) => { f.x = N.jar.x; f.y = N.jar.y; f.ph = dark ? .8 : N.P.on / 2; f.sp = 0; };

    // the fix for the prototype's frustration: a dark firefly is always there for the taking,
    // and since version 2 a flash changes nothing about what a catch is worth
    {
        const {G, N} = fresh(); N.flies = [N.flies[0]]; N.flies[0].k = 'n'; at(N, N.flies[0], true);
        FJ.step(G, N, {x: N.jar.x, y: N.jar.y}, DT);
        check(N.jar.n === 1, 'a dark firefly inside the jar is caught at once', `jar holds ${N.jar.n}`);
        const dark = N.jar.val;
        const b = fresh(); b.N.flies = [b.N.flies[0]]; b.N.flies[0].k = 'n'; at(b.N, b.N.flies[0], false);
        FJ.step(b.G, b.N, {x: b.N.jar.x, y: b.N.jar.y}, DT);
        check(Math.abs(b.N.jar.val - dark) < 1e-9, 'a firefly is worth the same caught in the flash or between flashes', `${b.N.jar.val} vs ${dark}`);
    }
    // the rarer kinds are worth what their pages say
    {
        const {G, N} = fresh(); N.flies = [];
        for (const k of ['b', 'w', 'f', 'c', 'j']) { const f = {k, x: N.jar.x, y: N.jar.y, ph: 0, T: 2, sp: 0, a: 0, extra: true}; N.flies = [f]; N.jar.items = [{v: 0, k: 'n'}]; N.jar.n = 1; N.jar.val = 0; const before = 0;
            FJ.step(G, N, {x: N.jar.x, y: N.jar.y}, DT); const got = N.jar.val - before;
            check(Math.abs(got - FJ.WORTH[k] * N.P.value) < 1e-6 || (k === 'f' && N.st.eaten > 0), `a ${k} is worth ×${FJ.WORTH[k]}`, `got ${got}`); }
        check(N.st.eaten === 1, 'a femme fatale eats one firefly from the jar', `eaten ${N.st.eaten}`);
    }
    // a glow-worm stays on her grass stem
    {
        const G = FJ.newGame(4); G.lv.glowworm = 1; const N = FJ.newNight(G, W, H, 2);
        for (let i = 0; i < 60; i++) FJ.step(G, N, null, DT);
        const w = N.flies.find(f => f.k === 'w'); const x = w && w.x, y = w && w.y;
        for (let i = 0; i < 120; i++) FJ.step(G, N, null, DT);
        check(w && w.x === x && w.y === y && FJ.glowOf(N, w) > .4, 'a glow-worm sits still in the grass and never goes dark');
    }
    // synchronous fireflies arrive together and flash together, in bursts
    {
        const G = FJ.newGame(4); G.season = 3; for (let i = 1; i <= 3; i++) G.gates['gate' + i] = 1; G.lv.carolinus = 1;
        const N = FJ.newNight(G, W, H, 3); N.flockT = 0; FJ.step(G, N, null, DT);
        const cloud = N.flies.filter(f => f.k === 'c');
        let lit = 0, dark = 0, together = true;
        for (let i = 0; i < 300; i++) { FJ.step(G, N, null, DT); const g = cloud.map(f => FJ.glowOf(N, f) > .3); if (g.some(x => x) && !g.every(x => x)) together = false; g[0] ? lit++ : dark++; }
        check(cloud.length >= 8 && together && lit > 20 && dark > 100, `a cloud of ${cloud.length} flashes in unison, dark most of the time`, `lit ${lit} dark ${dark} together ${together}`);
    }
    // Brimming Jar: a jar that reaches the lantern full counts more
    {
        const G = FJ.newGame(7); G.lv.hunter = 1; const N = FJ.newNight(G, W, H, 11); N.flies = [];
        N.jar.items = Array.from({length: N.P.cap}, () => ({v: 1})); N.jar.n = N.P.cap; N.jar.val = N.P.cap;
        const b = N.lay.bank; N.jar.x = b.x; N.jar.y = b.y;
        for (let i = 0; i < 60; i++) FJ.step(G, N, {x: b.x, y: b.y}, DT);
        check(Math.abs(N.earned - N.P.cap * 1.5) < 1e-9, `a brimming jar of ${N.P.cap} counts ×1.5`, `earned ${N.earned}`);
    }
    // A catch at the lantern is separate from the load a player brought.
    {
        const {G, N} = fresh(), b = N.lay.bank;
        Object.assign(N.jar, {x:b.x, y:b.y, n:6, val:6, items:Array.from({length:6}, () => ({k:'n', v:1}))});
        N.flies = [N.flies[0]]; at(N, N.flies[0], true);
        for (let i=0; i<20; i++) FJ.step(G, N, b, DT);
        const drops = N.events.filter(q => q.e === 'bank');
        check(N.events.filter(q => q.e === 'catch' && q.pouring).length === 1 && N.st.caught === 1,
            'the extra light picked up during a pour is identified as a new catch');
        check(drops.length === 7 && drops.reduce((sum, d) => sum + d.v, 0) === N.earned && !N.jar.n,
            'all seven lights count once, including the extra catch');
    }
    // every page of the field journal makes all light 4% brighter
    {
        const G = FJ.newGame(1), v0 = FJ.params(G).value;
        FJ.discover(G, null, 'n'); FJ.discover(G, null, 'n'); FJ.discover(G, null, 'w');
        check(Math.abs(FJ.params(G).value / v0 - 1.08) < 1e-9 && G.journal.n.n === 2, 'two journal pages make light ×1.08; a second meeting only counts');
    }
    // a full jar catches nothing and says so
    {
        const {G, N} = fresh(); N.jar.n = N.P.cap; at(N, N.flies[0], true);
        FJ.step(G, N, {x: N.jar.x, y: N.jar.y}, DT);
        check(N.jar.n === N.P.cap && N.events.some(e => e.e === 'full'), 'a full jar leaves fireflies alone and warns');
    }
    // the lantern empties the jar into the night's light; dawn takes what is left unless kept
    {
        const {G, N} = fresh(); N.flies = [];
        N.jar.items = [{v: 1}, {v: 3}, {v: 1}]; N.jar.n = 3; N.jar.val = 5;
        const b = N.lay.bank; N.jar.x = b.x; N.jar.y = b.y;
        for (let i = 0; i < 30; i++) FJ.step(G, N, {x: b.x, y: b.y}, DT);
        check(N.jar.n === 0 && N.earned === 5, 'the lantern takes the whole jar', `jar ${N.jar.n}, earned ${N.earned}`);
        const c = fresh(); c.N.jar.items = [{v: 2}, {v: 2}]; c.N.jar.n = 2; c.N.jar.val = 4; c.N.flies = []; c.N.earned = 0;
        c.N.over = true; const s = FJ.endNight(c.G, c.N);
        check(s.lost === 2 && s.total === 0, 'at sunrise an unkept jar flies away', `lost ${s.lost}, total ${s.total}`);
        const d = fresh(); d.G.lv.night = 1; d.G.lv.dawn = 2; const N2 = FJ.newNight(d.G, W, H, 3);
        N2.jar.items = [{v: 2}, {v: 2}]; N2.jar.n = 2; N2.jar.val = 4; N2.over = true;
        check(FJ.endNight(d.G, N2).total === 4, 'Late Homecoming keeps the jar at sunrise');
    }
    // nights have an end, however the tree is lit
    {
        const G = FJ.newGame(1);
        for (const n of FJ.NODES) if (!n.gate && !n.final) G.lv[n.id] = n.max;
        for (const r of FJ.ROOTS) G.roots[r.id] = r.max;
        const T = FJ.params(G).time;
        check(T <= 80, `the longest night is ${T} s (limit 80)`);
    }
    // turning the season: crown dark, gates and roots kept, rings paid, memory of levels kept
    {
        const G = FJ.newGame(1); G.lv = {night: 3, bright: 5, sync: 1}; G.ever = {night: 3, bright: 5, sync: 1};
        const gate = FJ.byId.gate1; G.light = FJ.cost(G, gate);
        const r = FJ.buy(G, 'gate1');
        check(r === 'season' && G.season === 1, 'the Autumn gate turns the season');
        check(FJ.lvl(G, 'night') === 0 && FJ.lvl(G, 'gate1') === 1, 'the crown goes dark, the gate stays lit');
        check(G.rings === FJ.RINGS[0] && G.light === Math.round(gate.base * .02), `closing Summer pays ${FJ.RINGS[0]} rings and starts Autumn with 2% of the gate`);
        const full = FJ.byId.bright.base;
        check(FJ.cost(G, FJ.byId.bright) === Math.ceil(full * .25), 'a lantern lit before costs a quarter to light again');
        G.roots.oldwood = 1;
        check(FJ.cost(G, FJ.byId.bright) === Math.ceil(full * .1), 'Old Wood brings it down to a tenth');
        G.light = 1e6; G.roots.memory = 1; FJ.relight(G);
        check(FJ.lvl(G, 'bright') === 5 && FJ.lvl(G, 'night') === 3 && FJ.lvl(G, 'glass') === 0, 'Relight lights what burned before, and nothing else');
        const G2 = FJ.newGame(1); G2.roots.embers = 1; G2.light = FJ.byId.gate1.base; G2.lv.sync = 1; G2.lv.eye = 1; G2.lv.bright = 1;
        FJ.buy(G2, 'gate1');
        check(G2.light === Math.round(FJ.byId.gate1.base * .06), 'Embers starts the season with 6% of the last gate', `light ${G2.light}`);
    }
    // the same seed plays the same night
    {
        const a = FJ.newGame(5), b = FJ.newGame(5);
        const ra = night(a, PHONE, 99, 'hunter').s.total, rb = night(b, PHONE, 99, 'hunter').s.total;
        check(ra === rb, 'a night is reproducible from its seed', `${ra} vs ${rb}`);
    }
    // will-o'-wisps: a finished trail lays a path; the catch dropped at its stone walks home
    {
        const G = FJ.newGame(2); G.season = 1; G.gates.gate1 = 1; G.lv.wisp = 1;
        const N = FJ.newNight(G, W, H, 5); N.flies = []; N.spawnQ = []; N.trailT = 0;
        FJ.step(G, N, null, DT);
        check(!!N.trail, 'a trail rises when its time comes');
        let guard = 0;
        while (N.trail && guard++ < 50) { const p = FJ.wispPos(N, N.trail.w[N.trail.next]); N.jar.x = p.x; N.jar.y = p.y; FJ.step(G, N, {x: p.x, y: p.y}, DT); N.flies = []; }
        check(N.paths.length === 1 && N.st.trails === 1, 'touching the wisps in order lays a path', `paths ${N.paths.length}`);
        const s0 = N.paths[0].pts[0], before = N.earned;
        N.jar.items = [{v: 10}, {v: 10}]; N.jar.n = 2; N.jar.val = 20; N.jar.x = s0.x; N.jar.y = s0.y;
        FJ.step(G, N, {x: s0.x, y: s0.y}, DT);
        check(N.jar.n === 0 && N.paths[0].items.length === 2, 'the first stone takes the jar');
        for (let i = 0; i < 30 * 20 && N.paths[0].items.length; i++) { FJ.step(G, N, {x: 5, y: 5}, DT); N.flies = []; if (N.trail) N.trail = null; }
        check(Math.abs(N.earned - before - 20 * N.P.pathMul) < 1e-6, 'and what it took arrives at the lantern', `+${N.earned - before}`);
    }
    // buds keep light for three nights and give it back grown
    {
        const G = FJ.newGame(3); G.season = 3; for (let i = 1; i <= 3; i++) G.gates['gate' + i] = 1; G.light = 1e9;
        G.lv.bud = 0; FJ.buy(G, 'bud');
        check(G.buds.length === 2, 'Buds plants two buds');
        let N = FJ.newNight(G, W, H, 1); const bd = N.buds[0];
        N.jar.items = [{v: 100}]; N.jar.n = 1; N.jar.val = 100; N.jar.x = bd.x; N.jar.y = bd.y; N.flies = [];
        FJ.step(G, N, {x: bd.x, y: bd.y}, DT);
        check(G.buds[0].stored === 100, 'emptying the jar over a bud stores it');
        const grow = N.P.budGrow; let bloom = 0;
        for (let k = 0; k < 3; k++) { N.over = true; bloom = FJ.endNight(G, N).buds; N = FJ.newNight(G, W, H, 2 + k); }
        check(Math.abs(bloom - 100 * Math.pow(1 + grow, 3)) < 1e-6, `after three nights it blooms: 100 → ${bloom.toFixed(1)}`);
    }
    // A discarded tab must not reroll the night, duplicate a discovery or sever a bud from the tree.
    {
        const {G, N} = fresh(), aim = {x: 400, y: 430};
        at(N, N.flies[0], true);
        for (let i = 0; i < 51; i++) FJ.step(G, N, aim, DT);
        const saved = JSON.stringify(FJ.snapshot(G, N)), Y = FJ.load(JSON.parse(saved)), M = FJ.restore(Y);
        check(M && M.t === N.t && M.jar.n === N.jar.n && M.jar.n > 0 && !Y.meadow, 'a paused jar and clock survive a round trip');
        for (let i = 0; i < 150; i++) for (const [g, n] of [[G, N], [Y, M]]) FJ.step(g, n, aim, DT);
        check(JSON.stringify(FJ.snapshot(G, N)) === JSON.stringify(FJ.snapshot(Y, M)), 'random flight and catches continue on the exact same timeline');
        check(!FJ.restore(FJ.load({...G, meadow: {jar: {}}})), 'a broken night can be discarded');
        check(!FJ.snapshot(Y, null).meadow && !FJ.restore(FJ.load(G)), 'no round appears in a legacy or completed save');
    }
    {
        const G = FJ.newGame(81);
        G.season = 3; G.lv.bud = 1; G.buds = [{fx:.3, fy:.79, stored:50, nights:1}];
        G.paths = [[[.8,.4],[.4,.6]]];
        const N = FJ.newNight(G, W, H, 5);
        N.paths[0].items.push({s:N.paths[0].len/2, v:3, m:0});
        const Y = FJ.load(JSON.parse(JSON.stringify(FJ.snapshot(G, N)))), M = FJ.restore(Y);
        FJ.reframe(M, PHONE.W, PHONE.H);
        const path = M.paths[0], end = path.pts.at(-1), bank = M.lay.bank;
        check(M.buds[0].b === Y.buds[0] && M.jar.x === PHONE.W/2, 'rotation preserves the spring bud and centres the jar');
        check(end.x === bank.x && end.y === bank.y && Math.abs(path.items[0].s/path.len-.5)<1e-8, 'a light stays halfway home on the rotated path');
        FJ.reframe(M, W, H);
        check(Math.abs(M.P.R-N.P.R)<1e-8 && M.t === N.t, 'turning back recovers the original radius without taking time');
    }
}

/* ---------------- sky ----------------
   Weather and the moon make nights different from each other. Each has to do what its forecast
   says, none may make a night hard to play, and a year after the first must come round faster
   without skipping a season. */
// a night under the asked-for sky: the sky follows from the night's number, so look for one
function under(G, w, moon) {
    for (let k = 3; k < 2000; k++) { G.nights = k; G.seasonNights = 1 + k; const x = FJ.skyFor(G); if (x.w === w && (moon === undefined ? x.moon % 4 !== 0 : x.moon === moon)) return G; }
    throw new Error(`no ${w} night`);
}
function sky() {
    section('sky');
    const W = 800, H = 700;
    {
        const G = FJ.newGame(9);
        let first = true;
        for (let k = 0; k < 3; k++) { G.nights = k; G.seasonNights = k; if (FJ.skyFor(G).w !== 'clear') first = false; }
        check(first, 'the first three nights are clear, for learning the jar');
        for (let s = 0; s < 5; s++) {
            const cnt = {};
            for (let k = 3; k < 403; k++) { G.season = s; G.nights = k; G.seasonNights = 1 + k % 9; const w = FJ.skyFor(G).w; cnt[w] = (cnt[w] || 0) + 1; }
            const kinds = Object.keys(cnt).length, top = Math.max(...Object.values(cnt)) / 400;
            check(kinds >= 4 && top <= .45, `${FJ.SEASONS[s]} has ${kinds} kinds of night, none more than ${(100 * top).toFixed(0)}% of them`);
            G.nights = 30; G.seasonNights = 0; const a = FJ.skyFor(G).w; G.seed = 12345; const b = FJ.skyFor(G).w; G.seed = 9;
            check(a === b, `${FJ.SEASONS[s]} always opens under its own sky (${a})`);
        }
        const moons = []; for (let k = 0; k < 16; k++) { G.nights = k; moons.push(FJ.skyFor(G).moon); }
        check(moons.slice(0, 8).join() === moons.slice(8).join() && new Set(moons).size === 8, 'the moon goes through its eight phases every eight nights');
    }
    const fresh = (w, moon, season) => { const G = FJ.newGame(7); if (season) { G.season = season; for (let i = 1; i <= season; i++) G.gates['gate' + i] = 1; } under(G, w, moon); return {G, N: FJ.newNight(G, W, H, 11)}; };
    const worth = (G, N, x, y) => { N.flies = [{k: 'n', x, y, ph: .8, T: 3, sp: 0, a: 0}]; N.jar.x = x; N.jar.y = y; N.jar.n = 0; N.jar.val = 0; N.jar.items = []; FJ.step(G, N, {x, y}, DT); return N.jar.val; };
    // after the rain: more fireflies, and a puddle doubles the one above it
    {
        const c = fresh('clear'), r = fresh('rain');
        check(Math.abs(r.N.pop / c.N.pop - 1.3) < .12, `after rain the meadow holds ${(r.N.pop / c.N.pop).toFixed(2)}× the fireflies`);
        const lay = r.N.lay, ok = r.N.puddles.length >= 2 && r.N.puddles.every(p => Math.hypot(p.x - lay.bank.x, p.y - lay.bank.y) > lay.bank.r);
        check(ok, `${r.N.puddles.length} puddles lie in the grass, clear of the lantern`);
        const p = r.N.puddles[0], v1 = worth(r.G, r.N, p.x, p.y - 34), v0 = worth(r.G, r.N, 40, 120);
        check(Math.abs(v1 / v0 - 2) < 1e-9 && r.G.journal.rain, 'a firefly caught over a puddle brings its reflection along, ×2, and a journal page', `${v1} vs ${v0}`);
    }
    // a storm far away: every flash of lightning, the fireflies answer, and catches count double for a moment
    {
        const {G, N} = fresh('storm'); N.boltT = 0; FJ.step(G, N, null, DT);
        check(N.events.some(e => e.e === 'lightning'), 'the storm throws lightning');
        for (let i = 0; i < 4; i++) FJ.step(G, N, null, DT);
        const ns = N.flies.filter(f => f.k === 'n'), lit = ns.filter(f => FJ.glowOf(N, f) > .3).length;
        check(lit / ns.length > .9, `the fireflies flash back at it (${lit} of ${ns.length})`);
        const v1 = worth(G, N, 400, 300); for (let i = 0; i < 100; i++) FJ.step(G, N, null, DT); N.boltT = 999; const v0 = worth(G, N, 400, 300);
        check(Math.abs(v1 / v0 - 2) < 1e-9 && G.journal.storm, 'right after a flash a catch counts ×2; three seconds later it does not', `${v1} vs ${v0}`);
    }
    // fog: the lantern's light carries further
    {
        for (const w of ['fog', 'clear']) {
            const {G, N} = fresh(w), b = N.lay.bank; N.flies = []; N.jar.items = [{v: 1}]; N.jar.n = 1; N.jar.val = 1;
            const x = b.x + b.r * 1.35, y = b.y; N.jar.x = x; N.jar.y = y;
            for (let i = 0; i < 20; i++) FJ.step(G, N, {x, y}, DT);
            check((N.jar.n === 0) === (w === 'fog'), w === 'fog' ? 'in fog the jar empties from further away' : 'on a clear night it has to come closer');
        }
    }
    // snow slows the fireflies, a full moon makes them flash less often, a dark one brings more
    {
        const sp = N => { const ns = N.flies.filter(f => f.k === 'n'); return ns.reduce((a, f) => a + f.sp, 0) / ns.length; };
        const c = fresh('clear', undefined, 2), sn = fresh('snow', undefined, 2);
        check(Math.abs(sp(sn.N) / sp(c.N) - .85) < .06, `snow slows the fireflies to ${(100 * sp(sn.N) / sp(c.N)).toFixed(0)}%`);
        const T = N => { const ns = N.flies.filter(f => f.k === 'n'); return ns.reduce((a, f) => a + f.T, 0) / ns.length; };
        const full = fresh('clear', 4), half = fresh('clear', 2), dark = fresh('clear', 0);
        check(T(full.N) / T(half.N) > 1.35, `under a full moon they flash ${(T(full.N) / T(half.N)).toFixed(2)}× as seldom`);
        check(dark.N.pop > half.N.pop, `a moonless night brings more fireflies (${dark.N.pop} vs ${half.N.pop})`);
        for (let i = 0; i < 30 * 5; i++) FJ.step(full.G, full.N, {x: 5, y: 5}, DT);
        check(!!full.G.journal.moon, 'a night under the full moon gets its journal page');
    }
    // wind: the fireflies drift downwind and crowd along that edge
    {
        const {G, N} = fresh('wind');
        for (let i = 0; i < 30 * 25; i++) FJ.step(G, N, null, DT);
        const ns = N.flies.filter(f => f.k === 'n'), lee = ns.filter(f => N.wind > 0 ? f.x > W / 2 : f.x < W / 2).length;
        check(lee / ns.length > .75 && ns.every(f => f.x > -5 && f.x < W + 5), `in the wind ${lee} of ${ns.length} fireflies drift downwind, and none leave the meadow`);
    }
    // no weather makes a night much worse than a clear one
    {
        const lit = (G, s) => { G.season = s; for (let i = 1; i <= s; i++) G.gates['gate' + i] = 1; for (const n of FJ.NODES) if (n.s === s && !n.gate && !n.final) G.lv[n.id] = Math.min(n.max, 2); };
        for (const [w, s] of [['rain', 0], ['storm', 0], ['fog', 1], ['wind', 1], ['snow', 2]]) {
            let a = 0, b = 0;
            for (let k = 0; k < 3; k++) {
                const G1 = FJ.newGame(20 + k); lit(G1, s); under(G1, 'clear'); a += night(G1, PHONE, 900 + k, 'hunter').s.total;
                const G2 = FJ.newGame(20 + k); lit(G2, s); under(G2, w); b += night(G2, PHONE, 900 + k, 'hunter').s.total;
            }
            check(b / a >= .8, `${w}: a night earns ${(b / a).toFixed(2)}× a clear one`);
        }
    }
    // years: the Milky Way hangs the tree in the sky, and another year keeps the journal and the stars
    {
        const G = FJ.newGame(3); G.season = 4; G.nights = 60; for (let i = 1; i <= 4; i++) G.gates['gate' + i] = 1;
        for (const n of FJ.NODES) if (n.s <= 3 && !n.gate && !n.final && n.id !== 'jar' && n.id !== 'nectar') G.ever[n.id] = 1;
        for (const n of FJ.NODES) if (n.s === 4 && !n.gate && !n.final) { G.lv[n.id] = 1; G.ever[n.id] = 1; }
        FJ.discover(G, null, 'n'); FJ.discover(G, null, 'b');
        G.light = FJ.cost(G, FJ.byId.milky); const r = FJ.buy(G, 'milky');
        const c = G.stars[0], lit = FJ.NODES.filter(n => n.id === 'jar' || n.gate || n.final || G.ever[n.id]).length;
        // every star hangs on a line, and nothing that was never lit is among them
        const hung = new Set(c.links.flat());
        check(r === 'end' && G.stars.length === 1 && c.year === 1 && c.pts.length === lit && hung.size === lit, `the Milky Way hangs this year's tree in the sky: ${c.pts.length} stars, ${c.links.length} lines`);
        const Y = FJ.nextYear(G, 77), fresh1 = FJ.newGame(77); fresh1.journal = G.journal;
        check(Y.year === 2 && Y.stars.length === 1 && Object.keys(Y.journal).length === 2 && !Y.done && Y.season === 0 && !Object.keys(Y.lv).length && !Object.keys(Y.roots).length, 'another year starts from summer with an empty tree, and keeps the journal and the stars');
        check(Math.abs(FJ.params(Y).value / FJ.params(fresh1).value - FJ.YEAR_MUL) < 1e-9, `every year behind you makes all light ×${FJ.YEAR_MUL}`);
        const old = JSON.parse(JSON.stringify(G)); delete old.stars; old.year = undefined;
        check(FJ.load(old).stars.length === 1, 'a year finished before constellations existed gets its own when loaded');
    }
}

/* ---------------- skill ----------------
   Sweeping is the verb, and nobody should be punished for sweeping. What rewards attention is
   knowing the rarer lights by their colour and rhythm and steering for them. Three players on
   the same meadow with the same lanterns lit: one steers for the rare lights it can reach, one
   sweeps up whatever is nearest, one leaves the jar where it is. */
function skill() {
    section('skill');
    const upTo = s => G => { G.season = s; for (let i = 1; i <= s; i++) G.gates['gate' + i] = 1; for (const n of FJ.NODES) if (n.s <= s && !n.gate && !n.final) G.lv[n.id] = n.max; };
    const setups = [
        ['early summer', G => { G.lv.night = 1; G.lv.bright = 2; G.lv.cap = 1; }],
        ['late summer', upTo(0)],
        ['late autumn', upTo(1)],
        ['late spring', upTo(3)],
    ];
    const ratios = [];
    for (const size of [PHONE, DESK]) for (const [name, lit] of setups) {
        const res = {};
        for (const style of ['hunter', 'sweeper', 'idle']) {
            let sum = 0;
            for (let k = 0; k < 4; k++) { const G = FJ.newGame(1); lit(G); sum += night(G, size, 500 + k, style).s.total; }
            res[style] = sum / 4;
        }
        const r = res.hunter / res.sweeper;
        // with nothing rare on the meadow yet, steering is only sweeping by another name
        if (name === 'early summer') check(r >= .9, `${size.name}, ${name}: steering costs nothing (×${r.toFixed(2)})`);
        // on a phone the whole meadow is within reach, so a sweeper picks up most rare lights anyway
        else { ratios.push(r); check(r >= .97, `${size.name}, ${name}: steering for the rare lights never costs (×${r.toFixed(2)})`); }
        check(res.sweeper >= res.hunter * .6, `${size.name}, ${name}: sweeping is not punished (${(100 * res.sweeper / res.hunter).toFixed(0)}% of the steerer)`);
        check(res.idle <= res.hunter * .12, `${size.name}, ${name}: the jars in the grass never play the game for you (${(100 * res.idle / res.hunter).toFixed(1)}%)`);
    }
    const mean = ratios.reduce((a, b) => a + b, 0) / ratios.length;
    check(mean >= 1.12, `once rare lights are about, steering earns ×${mean.toFixed(2)} of sweeping`);
}

/* ---------------- pace ---------------- */
// minutes of bot time; a person takes about half as long again
const TARGET = {first: [11, 20], season: [9, 22], total: [60, 105]};
function pace() {
    section('pace');
    for (const size of [PHONE, DESK]) {
        const {G, log, wall} = playYear(size, SEED);
        const tag = size.name;
        check(G.done, `${tag}: the bot reaches the Milky Way`, `stuck in ${FJ.SEASONS[G.season]} after ${log.length} nights`);
        // season lengths
        let start = 0, starts = [0];
        const lens = [];
        for (const l of log) if (l.turned || (G.done && l === log[log.length - 1])) { lens.push(l.wall - start); start = l.wall; starts.push(l.k); }
        lens.forEach((t, s) => {
            const [lo, hi] = s === 0 ? TARGET.first : TARGET.season;
            check(t / 60 >= lo && t / 60 <= hi, `${tag}: ${FJ.SEASONS[s]} takes ${min(t)} (${lo}–${hi})`);
        });
        check(wall / 60 >= TARGET.total[0] && wall / 60 <= TARGET.total[1], `${tag}: the whole year takes ${min(wall)} (${TARGET.total.join('–')})`);
        check(log.every(l => l.T <= 80), `${tag}: no night is longer than 80 s`);
        // after a turn, the lanterns of summer come back three times as fast as they first did
        const first = log.filter(l => l.season === 0), lvEnd = Math.max(...first.map(l => l.summerBefore));
        const aim = Math.ceil(lvEnd * .8);
        const tFirst = first.find(l => l.summerLv >= aim).wall;
        for (let s = 1; s < 5; s++) {
            const ls = log.filter(l => l.season === s);
            if (!ls.length) continue;
            const s0 = ls[0].wall - ls[0].T - OVERHEAD, hit = ls.find(l => l.summerLv >= aim);
            const t = hit ? hit.wall - s0 : Infinity;
            check(tFirst / t >= 3, `${tag}: ${FJ.SEASONS[s]} relights summer ${(tFirst / t).toFixed(1)}× as fast as the first summer`);
        }
        // a curve, not a jump: once the old lanterns are relit, no night earns more than four
        // times the night before. Light put into a bud counts for the night that earned it, and a
        // bud blooming is the harvest of earlier nights, so it is left out. Midsummer is the
        // finale and is meant to run away (a bloom there can pay for three levels at once), but
        // over a week of nights rather than in one.
        let worst = 0, where = '', worstMid = 0;
        for (let s = 0; s < 5; s++) {
            const ls = log.filter(l => l.season === s).slice(5);
            for (let i = 1; i < ls.length; i++) {
                const made = l => l.total - l.buds + l.budsIn, r = made(ls[i]) / Math.max(1, made(ls[i - 1]));
                if (s === 4) worstMid = Math.max(worstMid, r);
                else if (r > worst) { worst = r; where = `${FJ.SEASONS[s]}, night ${ls[i].k}`; }
            }
        }
        check(worst <= 4, `${tag}: the steepest night-to-night rise is ×${worst.toFixed(1)} (${where})`);
        const midNights = log.filter(l => l.season === 4).length;
        check(worstMid <= 16 && midNights >= 7, `${tag}: Midsummer runs away over ${midNights} nights, at most ×${worstMid.toFixed(1)} a night`);
        // no wall of saving before a gate
        let dry = 0, longest = 0;
        for (const l of log) { dry = l.bought ? 0 : dry + 1; longest = Math.max(longest, dry); }
        check(longest <= 4, `${tag}: at most ${longest} nights in a row with nothing to light`);
        // the second year: the same seasons in the same order, faster, but not skipped through
        if (size === PHONE) {
            const two = playYear(size, SEED, FJ.nextYear(G, SEED + 1));
            let st = 0; const lens2 = [];
            for (const l of two.log) if (l.turned || l === two.log[two.log.length - 1]) { lens2.push(l.wall - st); st = l.wall; }
            const r = two.wall / wall;
            check(two.G.done && r >= .55 && r <= .85 && lens2.length === 5 && lens2.every(t => t >= 5 * 60), `${tag}: year two takes ${min(two.wall)}, ${(100 * r).toFixed(0)}% of the first, every season at least 5 min (${lens2.map(t => (t / 60).toFixed(1)).join(' / ')})`);
        }
        if (REPORT) {
            console.log(`\n  ${tag}: ${log.length} nights, ${min(wall)}`);
            for (const l of log) console.log(`    #${String(l.k + 1).padStart(3)} ${FJ.SEASONS[l.season].padEnd(9)} ${String(l.T).padStart(2)} s  ✦ ${fmt(l.total).padStart(7)}  lit ${String(l.bought).padStart(2)}${l.turned ? '  → season turns' : ''}`);
        }
    }
}

const RUN = {rules, sky, skill, pace};
for (const s of suites) {
    if (!RUN[s]) { console.log(`unknown suite ${s}; suites are ${ALL.join(', ')}`); process.exit(1); }
    RUN[s]();
}
console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
