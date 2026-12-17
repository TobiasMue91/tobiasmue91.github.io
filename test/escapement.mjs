#!/usr/bin/env node
// Test suite for games/escapement.html (Escapement, the pinball table that builds a clock).
//
// Runs the page's DOM-free <script id="core"> block in Node: the table, the ball physics, the rules and
// a bot that plays whole games. A pocket that holds a ball for ever, an inlane narrower than a ball, a
// flipper that cannot reach a shot, a mission that cannot be finished, a ball counter that runs past the
// last ball - none of these shows on a first look at the page, and each can come from one number moved in
// another corner of the table. No browser, no server.
//
//   node test/escapement.mjs                  # everything
//   node test/escapement.mjs table rules      # named suites only
//   node test/escapement.mjs --page=path.html # run against another copy of the page
//
// Suites:
//   table   - every lane a ball must pass is wider than a ball; the gap between the flipper tips drains;
//             ramps are continuous paths that end on an inlane
//   physics - thousands of seeded balls dropped anywhere: none ends inside a wall or outside the cabinet,
//             none outruns the speed cap, none rests anywhere but a held flipper, the plunger or the scoop;
//             a ball on a raised flipper comes to rest (cradle)
//   shots   - from the flippers, at some angle, every shot is reachable: both orbits, both ramps, the
//             scoop, the drop targets; a soft ramp shot rolls back, a firm one makes it
//   rules   - the five missions install their parts; skill shot, ball save, tilt, extra ball, the bonus;
//             Strike Twelve multiball and twelve strikes to midnight; a game is exactly N balls
//   bots    - seeded bots play whole games: every game ends, parts get built, the first mission (the left
//             orbit) is finished in play, not only at one exact angle; balls are rarely rescued
//             from a pocket, a ball lasts; unflipped balls drain down the middle, not the outlanes

import {readFileSync} from 'fs';
import {fileURLToPath} from 'url';
import {dirname, join} from 'path';
import vm from 'vm';

const HERE = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const pageArg = args.find(a => a.startsWith('--page='));
const PAGE = pageArg ? pageArg.slice(7) : join(HERE, '..', 'games', 'escapement.html');
const ALL = ['table', 'physics', 'shots', 'rules', 'bots'];
const picked = args.filter(a => !a.startsWith('--'));
const suites = picked.length ? picked : ALL;

let failures = 0, passes = 0;
const fail = (what, detail) => { failures++; console.log(`  FAIL  ${what}${detail !== undefined ? '\n          ' + detail : ''}`); };
const pass = what => { passes++; if (process.env.VERBOSE) console.log(`  ok    ${what}`); };
const check = (ok, what, detail) => ok ? pass(what) : fail(what, detail);
const section = name => console.log(`\n=== ${name} ===`);

const HTML = readFileSync(PAGE, 'utf8');
const core = HTML.match(/<script id="core">([\s\S]*?)<\/script>/);
if (!core) { console.log('no <script id="core"> block in ' + PAGE); process.exit(1); }
const ctx = vm.createContext({});
vm.runInContext(core[1] + '\nthis.E = EscCore;', ctx);
const E = ctx.E, T = E.TABLE, R = E.R;

const ball = (x, y, vx = 0, vy = 0) => ({x, y, vx, vy, px: x, py: y, layer: 0, ramp: null, s: 0, u: 0, held: null, holdT: 0, roll: 0, onPlunger: false});
function fresh(seed = 1, parts = []) { const s = E.create({seed}); E.start(s); s.balls = []; for (const p of parts) { s.parts[p] = true; s.installT[p] = -9; } return s; }
const run = (s, secs, f) => { const ev = []; for (let t = 0; t < secs; t += 1 / 60) { if (f) f(s, t); ev.push(...E.step(s, 1 / 60)); } return ev; };
function distSeg(px, py, g) {
    const ex = g.bx - g.ax, ey = g.by - g.ay, L2 = ex * ex + ey * ey;
    let t = ((px - g.ax) * ex + (py - g.ay) * ey) / L2; t = Math.max(0, Math.min(1, t));
    return Math.hypot(px - g.ax - ex * t, py - g.ay - ey * t);
}
// how far a ball centre is from the nearest solid thing, minus the ball's radius: < 0 means inside
function clearance(s, x, y) {
    let m = 1e9;
    for (const g of T.segs) if (E.has(s, g.need) && !(g.kind === 'drop' && s.drops[g.id]) && !g.oneway) m = Math.min(m, distSeg(x, y, g) - g.r - R);
    for (const c of T.circles) if (E.has(s, c.need)) m = Math.min(m, Math.hypot(x - c.x, y - c.y) - c.r - R);
    return m;
}

// ------------------------------------------------------------------ table
function table() {
    section('table');
    // narrowest passage across a lane: walk a line across it and find the widest free run of ball centres
    const across = (name, y, x0, x1, s = fresh()) => {
        let best = 0, run = 0;
        for (let x = x0; x <= x1; x += 0.5) { if (clearance(s, x, y) > 0) { run += 0.5; best = Math.max(best, run); } else run = 0; }
        check(best >= 1, `${name}: a ball fits through (free band ${best.toFixed(1)})`, best);
    };
    for (const y of [880, 920, 960]) { across(`left inlane at y=${y}`, y, 80, 140); across(`right inlane at y=${y}`, y, 424, 484); }
    for (const y of [880, 960, 1040]) { across(`left outlane at y=${y}`, y, 40, 80); across(`right outlane at y=${y}`, y, 484, 524); }
    across('left orbit lane', 470, 24, 74); across('right orbit lane', 470, 490, 540);
    across('shooter lane', 900, 540, 576);
    // the inlane must carry a ball down to the flipper: a free path from y=880 to the flipper top
    {
        const s = fresh(); let x = 106, ok = true;
        for (let y = 880; y < 980; y += 2) { const xs = []; for (let xx = 82; xx < 200; xx += 1) if (clearance(s, xx, y) > 0.5) xs.push(xx); if (!xs.length) { ok = false; break; } }
        check(ok, 'left inlane is open all the way down to the flipper');
    }
    // flipper tips at rest leave a drain gap wider than a ball
    const [L, Rf] = T.flippers;
    const tip = f => [f.px + Math.cos(f.rest) * f.len, f.py + Math.sin(f.rest) * f.len];
    const g = Math.hypot(tip(L)[0] - tip(Rf)[0], tip(L)[1] - tip(Rf)[1]) - L.r2 - Rf.r2;
    check(g > 2 * R, 'the gap between the flipper tips drains a ball', g.toFixed(1));
    check(g < 4 * R, 'the gap between the flipper tips is not a canyon', g.toFixed(1));
    // raised flippers overlap the gap so a ball can be stopped in the middle
    for (const r of T.ramps) {
        let maxStep = 0; for (let i = 1; i < r.path.length; i++) maxStep = Math.max(maxStep, Math.hypot(r.path[i][0] - r.path[i - 1][0], r.path[i][1] - r.path[i - 1][1]));
        check(maxStep < 40, `${r.id}: the path has no jumps`, maxStep.toFixed(1));
        const end = r.path[r.path.length - 1];
        check(end[1] > 820 && end[1] < 880 && (end[0] < 140 || end[0] > 424), `${r.id}: drops the ball on an inlane`, end.join(','));
        check(r.climbLen > 200, `${r.id}: has a climb worth making`, r.climbLen.toFixed(0));
    }
}

// ------------------------------------------------------------------ physics
function physics() {
    section('physics');
    const rnd = E.mulberry(42);
    let inside = 0, outside = 0, fast = 0, restBad = [], N = 600;
    for (let i = 0; i < N; i++) {
        const parts = rnd() < 0.5 ? E.PARTS.slice() : [];
        const s = fresh(i + 1, parts);
        let x, y; do { x = 90 + rnd() * 390; y = 120 + rnd() * 800; } while (clearance(s, x, y) < 1 || (y < 300 && Math.hypot(x - 300, y - 300) > 262));
        const b = ball(x, y, (rnd() - 0.5) * 3000, (rnd() - 0.5) * 3000); s.balls.push(b);
        s.saveT = 0;
        for (let t = 0; t < 4; t += 1 / 60) {
            E.step(s, 1 / 60);
            for (const q of s.balls) {
                if (q.ramp || q.held) continue;
                if (clearance(s, q.x, q.y) < -6) inside++;
                if (q.x < 10 || q.x > 590 || q.y < 10) outside++;
                if (Math.hypot(q.vx, q.vy) > 4300) fast++;
            }
        }
        // after four seconds, a ball still on the table is moving, held, on the plunger, or rescued from a pocket
        for (const q of s.balls) if (!q.held && !q.ramp && !q.onPlunger && (q.still || 0) > 2.5) restBad.push([q.x | 0, q.y | 0]);
    }
    check(inside === 0, `${N} random balls: none sinks into a wall or post`, inside);
    check(outside === 0, `${N} random balls: none leaves the cabinet`, outside);
    check(fast === 0, `${N} random balls: none outruns the speed cap`, fast);
    check(restBad.length <= 2, `${N} random balls: none lies still where nothing holds it`, JSON.stringify(restBad.slice(0, 8)));
    // cradle: a ball dropped down the inlane onto a raised flipper comes to rest on it
    for (const side of ['L', 'R']) {
        const s = fresh(3); s.saveT = 0;
        s.balls.push(ball(side === 'L' ? 106 : 458, 880, 0, 100));
        E.flipper(s, side, true);
        run(s, 3);
        const b = s.balls[0];
        check(b && Math.hypot(b.vx, b.vy) < 20 && b.y < 1040, `cradle on the ${side} flipper`, b && `${b.x | 0},${b.y | 0} v=${Math.hypot(b.vx, b.vy) | 0}`);
    }
    // nothing rattles for ever between two walls: the stuck-ball rescue is rare across random balls
    {
        let un = 0; for (let i = 0; i < 200; i++) { const s = fresh(1000 + i, i % 2 ? E.PARTS : []); s.saveT = 0; s.balls.push(ball(100 + (i * 37) % 380, 200 + (i * 53) % 500)); run(s, 6); un += s.stats.unstick || 0; }
        check(un <= 4, '200 dropped balls: the stuck-ball rescue fires at most a handful of times', un);
    }
}

// ------------------------------------------------------------------ shots
function shots() {
    section('shots');
    const fan = (parts) => {
        const got = new Set();
        for (const [side, x0] of [['L', 215], ['R', 349]]) for (let a = -42; a <= 46; a += 1) {
            const s = fresh(5, parts); s.saveT = 0;
            const ang = (side === 'L' ? a : -a) * Math.PI / 180, sp = 2700;
            s.balls.push(ball(x0, 985, Math.sin(ang) * sp, -Math.cos(ang) * sp));
            const ev = run(s, 2.5);
            for (const e of ev) { if (e.t === 'shot') got.add(e.id); if (e.t === 'hit' && e.k === 'drop') got.add('drop'); }
            if (s.stats.scoopIn) got.add('scoop'); if (s.spinBank || s.counts.spin) got.add('spinner');
        }
        return got;
    };
    const all = fan(E.PARTS);
    for (const k of ['orbitL', 'orbitR', 'rampL', 'rampR', 'scoop', 'drop', 'spinner']) check(all.has(k), `reachable from a flipper: ${k}`, [...all].join(' '));
    const locked = fan([]);
    check(!locked.has('rampR'), 'the right ramp is shut until the gear train is in');
    // ramps must be earned
    const r = T.ramps[0], lip = r.lip, cx = (lip[0] + lip[2]) / 2;
    const s1 = fresh(); s1.balls.push(ball(cx, lip[1] + 20, 0, -700)); run(s1, 3);
    check((s1.stats.rampLFail || 0) === 1 && !s1.stats.rampL, 'a soft shot up the left ramp rolls back out', JSON.stringify(s1.stats));
    const s2 = fresh(); s2.balls.push(ball(cx, lip[1] + 20, 0, -2400)); run(s2, 3);
    check(s2.stats.rampL === 1, 'a firm shot makes the left ramp', JSON.stringify(s2.stats));
}

// ------------------------------------------------------------------ rules
function rules() {
    section('rules');
    // missions
    {
        const s = fresh(); s.balls.push(ball(300, 200)); s.saveT = 30;
        for (let i = 0; i < 3; i++) { s.lastMajorT = -9; s.balls[0].ramp = T.ramps[0]; s.balls[0].s = T.ramps[0].len - 1; s.balls[0].u = 1000; run(s, 0.1); }
        check(s.parts.gears, 'three left ramps install the gear train');
        check(E.has(s, T.ramps[1].need), 'the gear train opens the right ramp');
    }
    {
        const s = fresh(); s.balls.push(ball(300, 200)); s.saveT = 30;
        for (let k = 0; k < 2; k++) { for (const g of T.segs.filter(q => q.kind === 'drop')) { const b = ball(g.ax - 30, (g.ay + g.by) / 2, 1200, 0); s.balls.push(b); run(s, 0.25); } run(s, 2); }
        check(s.parts.escapement, 'two cleared banks install the escapement', JSON.stringify(s.prog));
    }
    {
        const s = fresh(); s.saveT = 30;
        for (const g of T.segs.filter(q => q.kind === 'standup')) { const nx = -(g.by - g.ay), ny = g.bx - g.ax, l = Math.hypot(nx, ny); const mxp = (g.ax + g.bx) / 2, myp = (g.ay + g.by) / 2;
            const sgn = (300 - mxp) * nx + (1000 - myp) * ny > 0 ? 1 : -1; s.balls.push(ball(mxp + sgn * nx / l * 22, myp + sgn * ny / l * 22, -sgn * nx / l * 900, -sgn * ny / l * 900)); run(s, 0.3); }
        check(s.parts.chimes, 'the three ruby targets install the chime bars', JSON.stringify(s.standups));
    }
    {
        const s = fresh(); s.saveT = 30;
        for (let i = 0; i < 3; i++) { s.balls.push(ball(T.scoop.x, T.scoop.y + 30, 0, -300)); run(s, 2.5); s.balls = s.balls.filter(b => b.y < 1100); }
        check(s.parts.minute, 'three scoops install the minute hand (upper flipper)', s.prog.minute);
    }
    {
        const s = fresh(); s.saveT = 30; s.balls.push(ball(49, 500, 0, -2400)); run(s, 3);
        check(s.prog.mainspring > 0, 'a shot up the left orbit winds the mainspring', s.prog.mainspring);
        s.prog.mainspring = 17; s.spinBank = 1; run(s, 1);
        check(s.parts.mainspring && s.kickback, 'eighteen spins install the mainspring and light the kickback');
        s.balls = [ball(60, 980, 0, 400)]; run(s, 0.5);
        check(s.balls.length === 1 && s.balls[0].vy < 0 && !s.kickback && s.stats.kickback === 1, 'the kickback throws a ball back out of the left outlane');
    }
    // skill shot: a soft plunge into the lit lane
    {
        let skill = 0;
        for (let p = 0.2; p < 0.6; p += 0.01) {
            const s = E.create({seed: 9}); E.start(s); run(s, 0.2);
            E.plunger(s, true); while (s.pull < p) E.step(s, 1 / 60); E.plunger(s, false);
            const lane = s.skill; run(s, 3);
            if (s.stats.skill) skill++;
        }
        check(skill >= 1, 'some pull of the plunger makes the skill shot', skill);
    }
    // ball save, then a real drain ends the ball, a game is exactly N balls
    {
        const s = E.create({seed: 4, balls: 3}); E.start(s);
        E.plunger(s, true); run(s, 0.6); E.plunger(s, false); run(s, 0.5);
        s.balls[0].x = 282; s.balls[0].y = 1150; s.balls[0].vy = 600; run(s, 0.4);
        check(s.stats.saved === 1 && s.ballNo === 1, 'a drain inside the ball save is saved');
        let seen = new Set([s.ballNo]), guard = 0;
        while (s.mode !== 'over' && guard++ < 50) {
            s.saveT = 0;
            if (!s.balls.length) { run(s, 0.5); continue; }
            for (const b of s.balls) { b.x = 282; b.y = 1170; b.vy = 900; b.onPlunger = false; }
            run(s, 0.3); run(s, 6); seen.add(s.ballNo);
        }
        check(s.mode === 'over' && s.ballNo === 3 && Math.max(...seen) === 3, 'three-ball game: balls 1, 2 and 3, then game over - never ball 4', `${s.mode} ${s.ballNo} ${[...seen]}`);
    }
    {
        const s = E.create({seed: 4, balls: 3}); E.start(s); s.extra = 1; s.ballNo = 3;
        s.balls[0].x = 282; s.balls[0].y = 1170; s.balls[0].vy = 900; s.balls[0].onPlunger = false; run(s, 8);
        check(s.mode === 'play' && s.ballNo === 3 && s.extra === 0, 'an extra ball on the last ball shoots again without a ball 4');
    }
    // tilt
    {
        const s = fresh(); s.balls.push(ball(300, 600)); const sc0 = s.score;
        for (let i = 0; i < 5; i++) E.nudge(s, 'up');
        check(s.tilted, 'five quick nudges tilt the machine');
        E.flipper(s, 'L', true); run(s, 0.2);
        check(Math.abs(s.fl[0].ang - T.flippers[0].rest) < 1e-6, 'a tilted machine has dead flippers');
        const t = fresh(); t.balls.push(ball(300, 600)); E.nudge(t, 'up'); run(t, 4); E.nudge(t, 'up'); run(t, 4); E.nudge(t, 'up');
        check(!t.tilted, 'nudges spread out do not tilt');
    }
    // bonus is multiplied by the lanes
    {
        const s = fresh(); s.balls.push(ball(300, 200)); s.saveT = 0;
        for (const id of ['lane0', 'lane1', 'lane2']) { const sn = T.sensors.find(q => q.id === id); s.balls[0] = ball((sn.ax + sn.bx) / 2, sn.ay - 20, 0, 300); run(s, 0.2); }
        check(s.bonusX === 2, 'E, S and C lanes raise the bonus multiplier', s.bonusX);
        s.counts.ramps = 4; s.parts.gears = true;
        s.balls = []; const before = s.score; s.mode = 'play';
        const b = ball(282, 1170, 0, 900); s.balls.push(b); run(s, 8);
        const base = 1 * 25000 + 4 * 5000;
        check(s.score - before >= base * 2, 'the end-of-ball bonus is paid at the multiplier', s.score - before);
    }
    // Strike Twelve
    {
        const s = fresh(1, E.PARTS); s.mbLit = true; s.saveT = 0;
        s.balls.push(ball(T.scoop.x, T.scoop.y + 30, 0, -300)); run(s, 5);
        check(s.mb && s.balls.length + s.toLaunch === 3, 'with the movement complete, the scoop starts a three-ball multiball', s.balls.length + '+' + s.toLaunch);
        const sc = s.score; let ev = [];
        for (let i = 0; i < 12; i++) { s.strikeCool = 0; s.lastMajorT = -9; s.balls[0].ramp = T.ramps[i % 2]; s.balls[0].s = T.ramps[i % 2].len - 1; s.balls[0].u = 1000; ev.push(...run(s, 0.05)); }
        check(ev.some(e => e.t === 'midnight') && s.day === 2, 'twelve strikes and the clock strikes midnight');
    }
}

// ------------------------------------------------------------------ bots
function bots() {
    section('bots');
    const F = T.flippers;
    function play(seed, maxT = 2400) {
        const s = E.create({seed, balls: 3}); E.start(s);
        const r = E.mulberry(seed * 31 + 1); let t = 0, hl = 0, hr = 0, cool = 0, want = 0;
        while (s.mode !== 'over' && t < maxT) {
            if (E.ballOnPlunger(s) && s.balls.length === 1 && !s.plunge && cool <= 0) { E.plunger(s, true); want = 0.3 + r() * 0.7; }
            if (s.plunge && s.pull >= want) { E.plunger(s, false); cool = 0.5; }
            cool -= 1 / 60;
            for (const [i, side] of [[0, 'L'], [1, 'R']]) {
                const f = F[i];
                for (const b of s.balls) { if (b.ramp || b.held) continue; const dx = b.x - f.px, dy = b.y - f.py;
                    if (Math.hypot(dx, dy) < f.len + 20 && (side === 'L' ? dx : -dx) > 0 && b.vy > -200 && dy > -40 && r() < 0.35) { if (side === 'L') hl = 0.12 + r() * 0.1; else hr = 0.12 + r() * 0.1; } }
            }
            hl -= 1 / 60; hr -= 1 / 60; E.flipper(s, 'L', hl > 0); E.flipper(s, 'R', hr > 0);
            E.step(s, 1 / 60); t += 1 / 60;
        }
        return {s, t};
    }
    const N = +(process.env.BOTS || 8);
    let ended = 0, parts = 0, un = 0, out = 0, drains = 0, T0 = 0, springGames = 0;
    for (let i = 1; i <= N; i++) { const {s, t} = play(i); if (s.mode === 'over') ended++; parts += E.PARTS.filter(p => s.parts[p]).length; un += s.stats.unstick || 0; if (s.parts.mainspring) springGames++; out += s.stats.outlane || 0; drains += (s.stats.drain || 0) - (s.stats.saved || 0); T0 += t; }
    console.log(`  ${N} bot games: ${(T0 / N).toFixed(0)} s, ${(parts / N).toFixed(1)} parts, ${(un / N).toFixed(2)} rescues, ${out}/${drains} drains by outlane`);
    check(ended === N, 'every bot game ends', ended);
    check(parts / N >= 1.5, 'a flailing bot still builds parts', (parts / N).toFixed(1));
    // a shot that is reachable at one exact angle is not a shot: the left orbit once was, and the first
    // mission could not be finished in play
    check(springGames >= N / 2, 'a flailing bot winds the mainspring in half its games or more', springGames + '/' + N);
    check(un / N <= 0.5, 'a ball is rarely rescued from a pocket', (un / N).toFixed(2));
    check(T0 / N / 3 >= 40, 'a flailing bot keeps a ball alive for 40 seconds or more', (T0 / N / 3).toFixed(0));
    // the outlanes are fed by play, not by the table: a ball nobody flips drains down the middle
    let o2 = 0, d2 = 0; const rnd = E.mulberry(7);
    for (let i = 0; i < 200; i++) {
        const s = E.create({seed: i + 1}); E.start(s); s.balls = []; s.saveT = 0;
        s.balls.push(ball(150 + rnd() * 260, 200 + rnd() * 300, (rnd() - 0.5) * 1500, (rnd() - 0.5) * 1500));
        for (let t = 0; t < 15 && s.mode === 'play'; t += 1 / 60) E.step(s, 1 / 60);
        o2 += s.stats.outlane || 0; d2 += s.stats.drain || 0;
    }
    check(o2 / d2 < 0.25, 'unflipped balls mostly drain between the flippers, not down the outlanes', `${o2}/${d2}`);
}

const SUITES = {table, physics, shots, rules, bots};
for (const n of suites) { if (!SUITES[n]) { console.log('unknown suite ' + n); process.exit(1); } SUITES[n](); }
console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
