#!/usr/bin/env node
// Test suite for games/peggle.html (Peg Fever).
//
// Runs the page's DOM-free <script id="core"> block in Node: the twenty panels and the numbered
// patterns, the flight of the ball, what a shot counts, the six powers, the save, and bots that
// play it all. A peg moved by thirty units can close a pocket that no ball leaves, a changed
// bounce makes the aiming dots lie, a new point value empties or floods the free balls: none of
// it shows on a first look at the page. No browser, no server.
//
//   node test/peggle.mjs                  # everything (about half a minute; the suites can run side by side)
//   node test/peggle.mjs boards rules     # named suites only
//   node test/peggle.mjs --page=path.html # run against another copy of the page
//
// Suites:
//   boards   - twenty panels in four rooms and hundreds of patterns: enough pegs, 25 orange, two
//              green within reach, one purple, nothing in the walls, no two pegs in each other,
//              moving ones included; the same number always gives the same pattern
//   flight   - the ball stays in the frame and out of the pegs, the same shot flies the same way,
//              the dots show where it goes, aiming at a point passes through it, every shot ends
//   rules    - points and the multiplier's steps, sum times pegs, free balls, the bowl, trick
//              shots, a shot that hits nothing, the last orange peg, the jars, spare balls
//   powers   - each of the six does what its line says, and wears off
//   save     - a round comes back peg for peg and plays on identically; broken saves are refused
//   bots     - a careful player wins most rounds on every panel, a careless one still has a game

import {readFileSync} from 'fs';
import {fileURLToPath} from 'url';
import {dirname, join} from 'path';
import vm from 'vm';

const HERE = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const pageArg = args.find(a => a.startsWith('--page='));
const PAGE = pageArg ? pageArg.slice(7) : join(HERE, '..', 'games', 'peggle.html');
const ALL = ['boards', 'flight', 'rules', 'powers', 'save', 'bots'];
const picked = args.filter(a => !a.startsWith('--'));
const suites = picked.length ? picked : ALL;

let failures = 0, passes = 0;
const check = (ok, what, detail) => { if (ok) { passes++; if (process.env.VERBOSE) console.log(`  ok    ${what}`); } else { failures++; console.log(`  FAIL  ${what}${detail != null ? '\n          ' + detail : ''}`); } };
const section = name => console.log(`\n=== ${name} ===`);

const core = readFileSync(PAGE, 'utf8').match(/<script id="core">([\s\S]*?)<\/script>/);
if (!core) { console.log('no <script id="core"> block in ' + PAGE); process.exit(1); }
const ctx = vm.createContext({});
vm.runInContext(core[1] + '\nthis.P = PegCore;', ctx);
const P = ctx.P;

const count = (s, k) => s.kinds.filter((q, i) => q === k && !s.gone[i]).length;
const fly = (s, max = 60) => { const ev = []; let t = 0; while (s.phase === 'fly' && t < max) { ev.push(...P.step(s)); t += P.DT; } return {ev, t, end: ev.find(e => e.e === 'settle')}; };
// a board made by hand: only the pegs a test needs, the rest far away in one row
const only = (s, keep) => { s.gone = s.gone.map((_, i) => keep.includes(i) ? 0 : 1); };
const orangeFirst = s => { for (let a = -1.3; a < 1.3; a += .005) { const r = P.predict(s, a, 1, 3); if (r.stops[0] && s.kinds[r.stops[0][2]] === 'o') return a; } return null; };

// ------------------------------------------------------------------ boards
function boards() {
    section('boards');
    check(P.BOARDS.length === 20 && P.ROOMS.length === 4, 'twenty panels, four rooms');
    check([0, 1, 2, 3].every(r => P.BOARDS.filter(b => b.room === r).length === 5), 'five panels a room');
    check(new Set(P.BOARDS.map(b => b.id)).size === 20 && new Set(P.BOARDS.map(b => b.name)).size === 20, 'every panel has its own name');
    const pats = Array.from({length: 300}, (_, i) => P.pattern(i < 150 ? i + 1 : 20261200 + i));
    for (const b of [...P.BOARDS, ...pats]) {
        const s = P.create({board: b, seed: 5, power: 'guide'}), name = b.name;
        const bad = [];
        if (b.things.length < 55 || b.things.length > 95) bad.push(b.things.length + ' pegs');
        if (count(s, 'o') !== 25) bad.push(count(s, 'o') + ' orange');
        if (count(s, 'g') !== 2) bad.push(count(s, 'g') + ' green');
        if (count(s, 'p') !== 1) bad.push(count(s, 'p') + ' purple');
        // round pegs, at a few moments of whatever moves
        for (const t of [0, 1.3, 2.9, 5.1, 7.7]) {
            const at = b.things.map(p => P.place(p, t, {})), round = at.filter(p => p.R == null && p.x1 == null);
            for (const p of round) if (p.x < P.PEG || p.x > P.W - P.PEG || p.y < 58 || p.y > P.H - 50 || Math.hypot(p.x - P.PIVOT.x, p.y - P.PIVOT.y) < P.BARREL + P.PEG + P.BALL) { bad.push(`a peg at ${p.x | 0},${p.y | 0}`); break; }
            pair: for (let i = 0; i < round.length; i++) for (let j = i + 1; j < round.length; j++) if (Math.hypot(round[i].x - round[j].x, round[i].y - round[j].y) < 2 * P.PEG - 5) { bad.push(`two pegs in each other at ${round[i].x | 0},${round[i].y | 0} (t ${t})`); break pair; }
        }
        check(!bad.length, name + ' is a fair board', bad.join(', '));
    }
    const a = JSON.stringify(P.pattern(20261224).things);
    check(a === JSON.stringify(P.pattern(20261224).things), 'a number is always the same pattern');
    check(new Set(pats.map(p => JSON.stringify(p.things))).size === pats.length, 'and each number another one');
    const k = seed => P.create({board: P.BOARDS[0], seed, power: 'guide'}).kinds.join('');
    check(k(3) === k(3) && k(3) !== k(4), 'the colours follow the seed');
}

// ------------------------------------------------------------------ flight
function flight() {
    section('flight');
    let inside = 0, outside = 0, stuck = 0, shots = 0, longest = 0, lies = 0, told = 0;
    const r = P.mulberry(99), Q = {};
    for (const b of [...P.BOARDS, ...Array.from({length: 20}, (_, i) => P.pattern(i * 37 + 1))]) for (let n = 0; n < 6; n++) {
        const s = P.create({board: b, seed: n, power: 'multi'}); s.t = r() * 9;
        const a = (r() * 2 - 1) * 1.45, guess = P.predict(s, a, 1, 4); shots++;
        P.shoot(s, a); let t = 0, first = null, step = 0;
        while (s.phase === 'fly' && t < 60) {
            for (const e of P.step(s)) if (e.e === 'hit' && !first) first = e; t += P.DT;
            if (++step % 4 === 0) for (const q of s.live) {
                if (q.id && t < 1) continue; // the balls of a multiball leap out of a crowd
                if (q.x < P.BALL - 1.5 || q.x > P.W - P.BALL + 1.5 || q.y < P.BALL - 2) outside++;
                s.things.forEach((p, i) => { if (s.gone[i] || p.m || p.R != null || p.x1 != null) return; if (Math.hypot(p.x - q.x, p.y - q.y) < P.BALL + P.PEG - 6) inside++; });
            }
        }
        if (t >= 60) stuck++; longest = Math.max(longest, t);
        if (guess.stops[0]) { told++; if (!first || first.i !== guess.stops[0][2]) lies++; }
    }
    check(!outside, 'the ball never leaves the frame', outside + ' steps');
    check(inside < 5, 'the ball sinks into no peg, but for an instant between a peg and the wall', inside + ' steps');
    check(!stuck, `every one of ${shots} shots ends`, stuck + ' did not');
    check(longest < 40, 'and none drags on', longest.toFixed(1) + ' s');
    check(told > 100 && !lies, `the dots name the first peg hit, ${told} times of ${told}`, lies + ' lies');
    const run = () => { const s = P.create({board: P.BOARDS[4], seed: 8, power: 'multi'}); P.shoot(s, .31); const e = fly(s); return JSON.stringify([e.end, s.gone, s.t]); };
    check(run() === run(), 'the same shot flies the same way');
    // aiming at a point: the free flight passes through it
    const s = P.create({board: P.BOARDS[0], seed: 1, power: 'guide'}); only(s, []); let far = 0;
    for (let x = 60; x <= 540; x += 60) for (let y = 200; y <= 780; y += 58) { const p = P.predict(s, P.aimAt(x, y), 1, 4); let d = 1e9; for (let i = 1; i < p.pts.length; i++) { const [ax, ay] = p.pts[i - 1], [bx, by] = p.pts[i], L = Math.hypot(bx - ax, by - ay) || 1, u = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / L / L)); d = Math.min(d, Math.hypot(ax + (bx - ax) * u - x, ay + (by - ay) * u - y)); } if (d > 9) far++; }
    check(!far, 'the ball goes through the point one aims at', far + ' points missed');
}

// ------------------------------------------------------------------ rules
function rules() {
    section('rules');
    check([0, 9, 10, 14, 15, 18, 19, 21, 22, 25].map(P.heat).join() === '1,1,2,2,3,3,5,5,10,10', 'x2, x3, x5 and x10 come at 10, 15, 19 and 22 orange pegs', [0, 9, 10, 14, 15, 18, 19, 21, 22, 25].map(P.heat).join());
    // sum times pegs, on many shots
    let wrong = 0, free = 0, balls = 0, coins = 0, zeros = 0, styles = 0, bowls = 0;
    const r = P.mulberry(4);
    for (let n = 0; n < 160; n++) {
        const s = P.create({board: P.BOARDS[n % 20], seed: n, power: 'guide'}), before = s.balls;
        P.shoot(s, (r() * 2 - 1) * 1.4); const {ev, end} = fly(s);
        const hits = ev.filter(e => e.e === 'hit'), sum = hits.reduce((a, e) => a + e.pts, 0), bonus = ev.filter(e => e.e === 'style').reduce((a, e) => a + e.pts, 0);
        if (end.total !== sum * hits.length + bonus || s.score !== end.total) wrong++;
        const caught = ev.filter(e => e.e === 'bowl').length, earned = P.FREE.filter(f => end.total >= f).length; bowls += caught; styles += ev.filter(e => e.e === 'style').length;
        if (end.free !== caught + earned + (end.coin ? 1 : 0)) free++; if (s.balls !== before - 1 + end.free) balls++;
        if (!hits.length && !caught) { zeros++; if (end.coin) coins++; }
        let o = 0; for (const e of hits) { if (e.k === 'o') o++; if (e.pts !== {b: 10, o: 100, g: 10, p: 500}[e.k] * P.heat(o)) wrong++; }
    }
    check(!wrong, 'a shot is worth its points times its pegs, plus its tricks', wrong + ' shots');
    check(!free, 'free balls come from the bowl, 25,000, 75,000 and 125,000, and from luck after a miss', free);
    check(!balls, 'the balls are counted right', balls);
    check(bowls > 5 && styles > 0, 'the bowl and the trick shots do happen', bowls + ' bowls, ' + styles + ' tricks');
    // nothing hit: about every second ball comes back
    for (let n = 0; n < 200; n++) { const s = P.create({board: P.BOARDS[0], seed: n, power: 'guide'}); only(s, []); s.t = n % 7; P.shoot(s, .4); const {end} = fly(s); if (!end.caught) { zeros++; if (end.coin) coins++; } }
    check(coins / zeros > .35 && coins / zeros < .65, 'a ball that hits nothing comes back about half the time', (coins / zeros).toFixed(2));
    // the lit pegs leave, the purple one moves
    { const s = P.create({board: P.BOARDS[1], seed: 2, power: 'guide'}); P.shoot(s, .2); const {end} = fly(s); check(end.list.length && end.list.every(i => s.gone[i] && !s.lit[i]), 'the pegs that were hit are gone after the shot'); check(count(s, 'p') === 1, 'there is always one purple peg while blue ones are left'); }
    // the last orange peg
    let jars = 0, wins = 0;
    for (let n = 0; n < 40; n++) {
        const s = P.create({board: P.BOARDS[n % 20], seed: n, power: 'guide'}), a = orangeFirst(s); if (a == null) continue; const i = P.predict(s, a, 1, 3).stops[0][2];
        s.kinds.forEach((k, j) => { if (k === 'o' && j !== i) { s.gone[j] = 1; s.oranges++; } }); const b = P.predict(s, a, 1, 3).stops[0]; if (!b || b[2] !== i) continue;
        s.balls = 4; P.shoot(s, a); const {ev, end} = fly(s); wins++; const J = ev.filter(e => e.e === 'jar');
        if (s.phase === 'won' && ev.some(e => e.e === 'fever') && J.length === 1 && !ev.some(e => e.e === 'bowl') && end.jars === J[0].pts && end.spare === 3 * P.LEFT_BALL && s.score === end.total + end.jars + end.spare) jars++;
    }
    check(wins > 20 && jars === wins, 'the last orange peg wins: the bowl makes way for the jars, spare balls count 10,000 each', jars + ' of ' + wins);
    { const s = P.create({board: P.BOARDS[0], seed: 1, power: 'guide'}); s.gone.fill(1); const i = s.kinds.indexOf('o'); s.gone[i] = 0; s.oranges = 24; let a = null; for (let q = -1.4; q < 1.4 && a == null; q += .004) if (P.predict(s, q, 1, 3).stops[0]) a = q; P.shoot(s, a); const {ev, end} = fly(s); check(end.full && ev.find(e => e.e === 'jar').pts === 100000, 'with every peg gone each jar is worth 100,000'); }
    { const s = P.create({board: P.BOARDS[0], seed: 1, power: 'guide'}); s.balls = 1; let k = 0; do { s.phase = 'aim'; s.balls = 1; P.shoot(s, 1.2 - k * .02); fly(s); } while (s.balls && ++k < 40); check(s.phase === 'lost' && !P.shoot(s, 0), 'without a ball left the round is over'); }
}

// ------------------------------------------------------------------ powers
function powers() {
    section('powers');
    // shoots until the green peg goes, on a board where the way to it is free
    const green = (power, seed) => { const s = P.create({board: P.BOARDS[seed % 20], seed, power}); for (let a = -1.35; a < 1.35; a += .012) { const q = P.predict(s, a, 1, 3).stops[0]; if (q && s.kinds[q[2]] === 'g') { P.shoot(s, a); return s; } } return null; };
    const each = (power, f) => { let n = 0, ok = 0; for (let seed = 0; seed < 60 && n < 12; seed++) { const s = green(power, seed); if (!s) continue; const r = fly(s); if (!r.ev.some(e => e.e === 'power') || s.phase !== 'aim') continue; n++; if (f(s, r.ev, r)) ok++; } return n > 5 && ok === n ? null : ok + ' of ' + n; };
    const says = (what, bad) => check(!bad, what, bad);
    const greens = ev => ev.filter(e => e.e === 'power').length;
    says('Super Guide lasts three balls a peg, and wears off', each('guide', (s, ev) => { if (s.guide !== 3 * greens(ev)) return false; let g = s.guide; for (let k = 0; k < 9 && s.phase === 'aim' && s.guide; k++) { s.balls = 9; P.shoot(s, 1.4); const e = fly(s).ev; g = g - 1 + 3 * greens(e); if (s.guide !== g) return false; } return true; }));
    says('Multiball adds two balls', each('multi', (s, ev) => ev.filter(e => e.e === 'out' || e.e === 'bowl').length === 1 + 2 * greens(ev)));
    says('Space Blast sets off the pegs around', each('blast', (s, ev) => { const at = ev.findIndex(e => e.e === 'power'), p = ev[at]; return ev.filter(e => e.chain).every(e => ev.some(q => q.e === 'power' && Math.hypot(q.x - e.x, q.y - e.y) < 106)) && s.things.every((t, i) => s.gone[i] || t.m || Math.hypot(P.middle(t).x - p.x, P.middle(t).y - p.y) >= 104); }));
    says('Fountain throws lost balls back, one a peg', each('fountain', (s, ev) => ev.filter(e => e.e === 'fountain').length + s.fountain === greens(ev)));
    says('Fireball waits for the next ball', each('fire', (s, ev) => s.fire === greens(ev)));
    { let hits = 0, plain = 0; for (let n = 0; n < 40; n++) for (const f of [1, 0]) { const s = P.create({board: P.BOARDS[n % 20], seed: n, power: 'guide'}); s.fire = f; P.shoot(s, (n - 20) / 25); const e = fly(s).end; f ? hits += e.hits : plain += e.hits; if (s.fire) failures++; } check(hits > plain, 'a fireball burns through more pegs than a ball knocks', hits + ' against ' + plain); }
    says('Blossom lights orange pegs, at most four', each('blossom', (s, ev) => { const c = ev.filter(e => e.chain); return c.length >= 1 && c.length <= 4 * greens(ev) && c.every(e => e.k === 'o'); }));
}

// ------------------------------------------------------------------ save
function save() {
    section('save');
    let same = 0, n = 0;
    for (const b of [...P.BOARDS, P.pattern(12), P.pattern(20261224)]) {
        const s = P.create({board: b, seed: 77, power: P.POWERS[n % 6]}), r = P.mulberry(n);
        for (let k = 0; k < 3 && s.phase === 'aim'; k++) { P.shoot(s, (r() * 2 - 1)); if (P.save(s) !== null) failures++; fly(s); } if (s.phase !== 'aim') continue; n++;
        const o = JSON.parse(JSON.stringify(P.save(s))), q = P.load(b, o); if (!q) continue; q.t = s.t;
        const pic = z => JSON.stringify([z.kinds.map((k, i) => z.gone[i] ? '-' : k).join(''), z.balls, z.score, z.oranges, z.guide, z.fire, z.fountain, z.purple]);
        if (pic(s) !== pic(q)) continue; P.shoot(s, .37); P.shoot(q, .37); fly(s); fly(q); if (pic(s) === pic(q)) same++;
    }
    check(n > 15 && same === n, 'a round comes back peg for peg and plays on the same', same + ' of ' + n);
    const b = P.BOARDS[2], s = P.create({board: b, seed: 3, power: 'blast'}); P.shoot(s, .1); fly(s); const o = P.save(s);
    const broken = [null, undefined, 3, 'x', {}, [], {...o, gone: 'zz'}, {...o, gone: o.gone.slice(1)}, {...o, n: 4}, {...o, balls: 0}, {...o, balls: 'a'}, {...o, power: 'laser'}, {...o, score: -1}, {...o, oranges: 24}, {...o, gone: '1'.repeat(o.n)}];
    check(broken.every(q => P.load(b, q) === null), 'broken saves are refused', broken.findIndex(q => P.load(b, q) !== null));
    check(P.load(P.BOARDS[3], o) === null, 'a save of one panel does not open another');
}

// ------------------------------------------------------------------ bots
function bots() {
    section('bots');
    const play = (board, seed, tries, shake) => {
        const s = P.create({board, seed, power: 'guide'}), r = P.mulberry(seed + 99);
        while (s.phase === 'aim' && s.shots < 80) {
            let best = -1, ba = 0;
            for (let i = 0; i < tries; i++) { const a = (r() * 2 - 1) * 1.25, p = P.predict(s, a, s.guide ? 3 : 1, 2.6); let v = r() * .5; for (const q of p.stops) v += {o: 3, g: 2.5, p: 1.5, b: .5}[s.kinds[q[2]]]; if (v > best) { best = v; ba = a; } }
            P.shoot(s, ba + (r() + r() - 1) * shake); fly(s);
        }
        return s;
    };
    let all = 0, wins = 0; const hard = [], lines = [], scores = [];
    for (const b of P.BOARDS) { let w = 0; for (let k = 0; k < 6; k++) { const s = play(b, k * 7 + 1, 8, .012); all++; if (s.phase === 'won') { w++; wins++; scores.push(s.score); } } lines.push(b.name.replace('The ', '') + ' ' + w); if (w < 1) hard.push(b.name + ' ' + w); }
    scores.sort((a, b) => a - b);
    console.log('  won of 6: ' + lines.join(', ') + '\n  ' + Math.round(100 * wins / all) + '% of rounds, median winning score ' + scores[scores.length >> 1].toLocaleString('en-US') + ', best tenth from ' + scores[Math.floor(scores.length * .9)].toLocaleString('en-US'));
    check(!hard.length, 'a careful player can win every panel', hard.join(', '));
    check(wins / all > .55 && wins / all < .95, 'and wins most rounds, not all', (wins / all).toFixed(2));
    const gold = scores.filter(x => x >= 300000).length / scores.length;
    check(gold > .08 && gold < .55, 'the gold frame at 300,000 takes a good round', (100 * gold).toFixed(0) + '% of wins');
    let left = 0, w = 0; for (let k = 0; k < 30; k++) { const s = play(P.BOARDS[k % 5], k, 1, .03); if (s.phase === 'won') w++; else left += P.orangesLeft(s); }
    check(w >= 1 && w < 24 && left / (30 - w) < 12, 'who shoots at random loses most rounds in the first room, but comes close', w + ' of 30 won, ' + (left / (30 - w)).toFixed(1) + ' orange left');
}

const RUN = {boards, flight, rules, powers, save, bots};
for (const s of suites) { if (!RUN[s]) { console.log('no suite ' + s); process.exit(1); } RUN[s](); }
console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
