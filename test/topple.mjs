#!/usr/bin/env node
// Test suite for games/topple.html (Topple).
//
// Runs the page's DOM-free <script id="core"> block in Node's vm; no browser, server or network.
// Topple is a one-button game: the top turns by itself and a hold charges where it points. Whether
// that is fun cannot be enumerated, but what it rests on can be measured:
//   physics - a top comes to rest on its own (rolling resistance), a held key turns into speed along
//             the arrow and stops the arrow, a hit hands the struck top the striker's speed, tops
//             leaning on each other are not counted as hits, the rim grips a top that ran there itself
//             but not one that was knocked there;
//   rules   - falling off, points to every top still on the tray, the shrinking tray, the match rule;
//   bots    - hundreds of rounds. Every round ends; a six-bot round is neither a flash nor a wait;
//             falls come from pushes, not from tops leaving by themselves (the count by cause found two
//             faults while this game was tuned); no seat is favoured; and timing matters: a bot that
//             waits for its arrow beats bots that press at random by a wide margin.
//
//   node test/topple.mjs                # everything; ROUNDS=100 shortens the bots suite
//   node test/topple.mjs physics rules  # named suites only
import {readFileSync} from 'fs';
import vm from 'vm';

const html = readFileSync(new URL('../games/topple.html', import.meta.url), 'utf8');
const src = html.match(/<script id="core">([\s\S]*?)<\/script>/)[1];
const ctx = {}; vm.createContext(ctx); vm.runInContext(src + ';this.Core = Core;', ctx);
const C = ctx.Core, P = C.P;
let fail = 0, pass = 0;
const ok = (c, m) => { if (c) { pass++; if (process.env.VERBOSE) console.log('  ok', m); } else { fail++; console.log('  FAIL', m); } };
const want = process.argv.slice(2);
const suite = (n, f) => { if (!want.length || want.includes(n)) { console.log(n); f(); } };
const sp = p => Math.hypot(p.vx, p.vy);

function two(seed = 1) {
  const s = C.create({n: 2, seed}); C.startRound(s);
  Object.assign(s.p[0], {x: -100, y: 0, a: 0}); Object.assign(s.p[1], {x: 100, y: 0, a: Math.PI});
  return s;
}

suite('physics', () => {
  let s = two(); s.p[1].x = 150; s.p[1].y = -180;
  Object.assign(s.p[0], {x: -200, y: 0, vx: 300, vy: 0});
  let t = 0; while (sp(s.p[0]) > 0 && t < 600) { C.step(s, [false, false]); t++; }
  ok(sp(s.p[0]) === 0 && t < 120, `a sliding top comes to rest by itself (${(t / 60).toFixed(2)} s)`);
  ok(s.p[0].x < 0 && s.p[0].alive, 'and well inside the tray');
  s = two(); s.p[1].x = 150; s.p[1].y = -180; const a0 = s.p[0].a;
  for (let k = 0; k < 30; k++) C.step(s, [true, false]);
  ok(s.p[0].a === a0, 'holding stops the arrow');
  ok(s.p[0].vx > 150 && Math.abs(s.p[0].vy) < 1e-9, 'and drives the top along it');
  const a1 = s.p[0].a; C.step(s, [false, false]);
  ok(Math.abs(s.p[0].a - a1 - P.spin * P.dt) < 1e-9, 'letting go turns the arrow again');
  // a hit hands over the speed
  s = two(); Object.assign(s.p[0], {x: -60, vx: 300}); Object.assign(s.p[1], {x: 0, vx: 0});
  for (let k = 0; k < 12; k++) C.step(s, [false, false]);
  ok(s.p[1].vx > 200 && s.p[1].vx > 5 * Math.abs(s.p[0].vx), `the struck top takes the striker's speed (${s.p[1].vx.toFixed(0)} vs ${s.p[0].vx.toFixed(0)})`);
  ok(s.p[1].lastHit === 0 && s.stats.hits === 1, 'and the hit is counted once, credited to the striker');
  // leaning is not hitting
  s = two(); Object.assign(s.p[0], {x: -20.5, a: 0}); Object.assign(s.p[1], {x: 20.5, a: Math.PI});
  for (let k = 0; k < 120; k++) C.step(s, [true, true]);
  ok(s.stats.hits === 0, 'two tops pushing against each other are not a stream of hits');
  // the rim: forgiving to your own charge, not to a knock
  const toRim = (knocked) => {
    const r = two(); r.p[1].x = -250; r.p[1].y = -150;
    Object.assign(r.p[0], {x: 190, y: 0, vx: 260, vy: 0, a: Math.PI / 2});
    if (knocked) { r.p[0].lastHit = 1; r.p[0].lastHitT = 0; }
    for (let k = 0; k < 120 && r.p[0].alive; k++) C.step(r, [false, false]);
    return r.p[0];
  };
  ok(toRim(false).alive, 'a top that slid to the rim by itself is caught by its lip');
  const k = toRim(true); ok(!k.alive && k.cause === 'push' && k.by === 1, 'the same slide after a knock goes over, credited to the knocker');
});

suite('rules', () => {
  const s = C.create({n: 4, seed: 3}); C.startRound(s);
  s.p.forEach((p, k) => Object.assign(p, {x: [-60, 60, 0, 0][k], y: [0, 0, -60, 60][k]}));
  Object.assign(s.p[0], {x: -P.R0 + 1, vx: -200});
  C.step(s, [false, false, false, false]);
  ok(!s.p[0].alive && s.p[0].cause === 'self', 'a top past the rim falls; with nobody touching it, it fell by itself');
  ok(s.scores.join() === '0,1,1,1', 'every top still on the tray gets a point');
  s.t = P.shrinkAt + 10; const R = s.R; C.step(s, [0, 0, 0, 0]);
  ok(s.R < R && Math.abs(R - s.R - P.shrinkRate * P.dt) < 1e-9, 'after the shrink time the tray narrows smoothly, a little each tick');
  let t = 0; while (!s.over && t++ < 60 * 120) C.step(s, [0, 0, 0, 0]);
  ok(s.over, 'a round where nobody presses still ends: the tray shrinks to nothing');
  ok(s.stats.falls.shrink >= 2, 'and those tops are counted as taken by the shrinking tray');
  const m = C.create({n: 8, seed: 1});
  ok(C.target(8) === 28 && C.target(2) === 4, 'target is 4 x (players - 1)');
  m.scores = [28, 28, 0, 0, 0, 0, 0, 0]; ok(C.matchWinner(m) === -1, 'a tie at the top plays on');
  m.scores = [30, 28, 0, 0, 0, 0, 0, 0]; ok(C.matchWinner(m) === 0, 'a clear leader at the target wins');
});

function run(bots, rounds, seed) {
  const r = {wins: new Array(bots.length).fill(0), t: [], falls: {push: 0, self: 0, shrink: 0}, endless: 0, n: rounds};
  for (let k = 0; k < rounds; k++) {
    const s = C.create({n: bots.length, bots, seed: seed + k * 977}); C.startRound(s);
    while (!s.over && s.tick < 60 * 180) C.step(s, null);
    if (!s.over) r.endless++;
    r.t.push(s.t); if (s.winner >= 0) r.wins[s.winner]++;
    for (const c in s.stats.falls) r.falls[c] += s.stats.falls[c];
  }
  r.t.sort((a, b) => a - b); r.med = r.t[r.t.length >> 1]; r.max = r.t.at(-1);
  return r;
}

suite('bots', () => {
  const N = +process.env.ROUNDS || 300;
  const show = (name, r) => console.log(`  ${name.padEnd(18)} median ${r.med.toFixed(1)}s, longest ${r.max.toFixed(1)}s, wins ${r.wins.join('/')}, falls push ${r.falls.push} / self ${r.falls.self} / shrink ${r.falls.shrink}`);
  const six = run([2, 2, 2, 2, 2, 2], N, 1); show('6 timed', six);
  const one = run([2, 1, 1, 1, 1, 1], N, 2); show('1 timed, 5 random', one);
  const duel = run([2, 2], N, 4); show('2 timed', duel);
  const eight = run([2, 2, 2, 2, 2, 2, 2, 2], Math.ceil(N / 3), 6); show('8 timed', eight);
  ok(!six.endless && !one.endless && !duel.endless && !eight.endless, 'every round ends');
  ok(six.med > 8 && six.med < 30, 'a six-top round typically lasts 8 to 30 seconds');
  ok(six.max < 60 && duel.max < 60, 'no round outlasts the shrinking tray (about a minute)');
  const f = six.falls, all = f.push + f.self + f.shrink;
  ok(f.push / all > .8, 'among timed bots, falls come from pushes');
  ok(f.self / all < .05, 'a timed bot hardly ever leaves the tray by itself');
  const fair = six.wins.every(w => Math.abs(w - N / 6) < N / 6 * .45);
  ok(fair, 'no seat is favoured');
  ok(one.wins[0] / N > .4, `timing matters: a timed bot beats five random pressers in ${(100 * one.wins[0] / N).toFixed(0)}% of rounds (fair share 17%)`);
  ok(one.wins.slice(1).reduce((a, b) => a + b) / N > .15, 'but random pressing is not hopeless among its own kind');
});

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
