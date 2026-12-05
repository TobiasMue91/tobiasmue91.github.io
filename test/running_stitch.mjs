#!/usr/bin/env node
// Test suite for games/running_stitch.html (Running Stitch).
//
// Runs the page's DOM-free <script id="core"> block in Node's vm; no browser, server or network.
// The game's promise is that no thread is a wall for good: every needle dips under the cloth now and
// then, and the gap it leaves can be slipped through. So this checks
//   gap   - a needle sent straight through another thread's gap survives and counts a slip, the same
//           needle sent through a solid stretch of that thread is snipped with cause 'trail', and a
//           needle never collides with the thread it has just laid;
//   rules - hoop deaths, points to every survivor when a thread is snipped (simultaneous ones alike),
//           and the match-win rule;
//   bots  - hundreds of six-bot rounds: every round ends (no gridlock, no endless circling), bots slip
//           through gaps in most rounds, deaths by cause are plausible (snips on spawn are rare), and
//           against a control run with gaps switched off, slips go to zero.
//
//   node test/running_stitch.mjs              # everything
//   node test/running_stitch.mjs gap rules    # named suites only
import {readFileSync} from 'fs';
import vm from 'vm';

const html = readFileSync(new URL('../games/running_stitch.html', import.meta.url), 'utf8');
const src = html.match(/<script id="core">([\s\S]*?)<\/script>/)[1];
const ctx = {}; vm.createContext(ctx); vm.runInContext(src + ';this.Core = Core;', ctx);
const C = ctx.Core;
let fail = 0, pass = 0;
const ok = (c, m) => { if (c) { pass++; if (process.env.VERBOSE) console.log('  ok', m); } else { fail++; console.log('  FAIL', m); } };
const want = process.argv.slice(2);
const suite = (n, f) => { if (!want.length || want.includes(n)) { console.log(n); f(); } };

// A lays a horizontal thread from x=100 rightwards at y=280: drawing for 100 ticks, a gap, drawing again.
// B waits below, then runs straight up through x = crossX.
function crossing(crossX) {
  const s = C.create({W: 800, H: 560, n: 3, seed: 5});
  C.startRound(s);
  const [A, B, Z] = s.p;
  Object.assign(A, {x: 100, y: 280, a: 0, phase: 'draw', left: 100});
  Object.assign(B, {x: crossX, y: 400, a: -Math.PI / 2, held: true});
  Object.assign(Z, {x: 700, y: 60, a: 0, held: true}); // a third needle keeps the round from ending
  for (let t = 0; t < 100 + C.P.gap + 120; t++) C.step(s, [0, 0, 0]);
  const gapX0 = 100 + 100 * C.P.speed, gapX1 = gapX0 + C.P.gap * C.P.speed;
  A.held = true; B.held = false;
  for (let t = 0; t < 140 && B.alive; t++) C.step(s, [0, 0, 0]);
  return {s, A, B, gapX0, gapX1};
}

suite('gap', () => {
  const probe = crossing(0);
  const mid = (probe.gapX0 + probe.gapX1) / 2;
  const through = crossing(mid);
  ok(through.A.alive && through.A.phase === 'draw', 'the thread layer is alive and drawing again after its gap');
  ok(through.B.alive, `a needle crossing the gap's middle (x=${mid.toFixed(1)}) survives`);
  ok(through.B.slips === 1 && through.s.stats.slips === 1, 'and counts exactly one slip');
  ok(through.B.y < 280 - 40, 'and ends up on the far side of the thread');
  for (const x of [probe.gapX0 - 30, probe.gapX1 + 30, 150]) {
    const solid = crossing(x);
    ok(!solid.B.alive && solid.B.cause === 'trail' && solid.B.killer === 0, `a needle crossing the solid thread at x=${x} is snipped by it`);
    ok(Math.abs(solid.B.y - 280) < 8, 'right at the thread, not before');
  }
  // the gap must be wide enough to be a target, not a pixel: every offset in the middle of it passes
  let passed = 0, tried = 0;
  for (let x = probe.gapX0 + 6; x <= probe.gapX1 - 6; x += 1) { tried++; if (crossing(x).B.alive) passed++; }
  ok(tried >= 5 && passed === tried, `the middle of the gap is passable across its width (${passed}/${tried})`);
  // no self-collision with the thread just laid, also while turning as tightly as possible
  const s = C.create({W: 800, H: 560, n: 2, seed: 9}); C.startRound(s);
  Object.assign(s.p[0], {x: 400, y: 280, a: 0}); Object.assign(s.p[1], {x: 50, y: 50, held: true});
  for (let t = 0; t < 100; t++) C.step(s, [1, 0]);
  ok(s.p[0].alive, 'a needle turning hard does not snag on the thread it has just laid');
  for (let t = 0; t < 400 && s.p[0].alive; t++) C.step(s, [1, 0]);
  ok(!s.p[0].alive && s.p[0].cause === 'self', 'but a full circle back onto its own older thread snips it');
  // with gaps off, nothing dips
  const g = C.create({W: 800, H: 560, n: 2, seed: 3, gaps: false}); C.startRound(g);
  for (let t = 0; t < 400; t++) C.step(g, [0, 0]);
  ok(g.p.every(p => p.phase === 'draw'), 'with gaps switched off no needle ever leaves a gap');
});

suite('rules', () => {
  const s = C.create({W: 800, H: 560, n: 3, seed: 2}); C.startRound(s);
  Object.assign(s.p[0], {x: 797, y: 200, a: 0}); Object.assign(s.p[1], {x: 400, y: 300, a: Math.PI / 2, held: false});
  Object.assign(s.p[2], {x: 100, y: 100, a: Math.PI});
  C.step(s, [0, 0, 0]);
  ok(!s.p[0].alive && s.p[0].cause === 'wall', 'running into the hoop snips');
  ok(s.scores.join() === '0,1,1', 'every needle still sewing gets a point');
  for (let t = 0; t < 200 && !s.over; t++) C.step(s, [0, 0, 0]);
  ok(s.over && !s.p[2].alive && s.winner === 1 && s.scores.join() === '0,2,1', 'the round ends when one needle is left, and it is the winner');
  const t2 = C.create({W: 800, H: 560, n: 3, seed: 2}); C.startRound(t2);
  Object.assign(t2.p[0], {x: 797, y: 200, a: 0}); Object.assign(t2.p[1], {x: 797, y: 400, a: 0}); Object.assign(t2.p[2], {x: 300, y: 300, a: 0});
  C.step(t2, [0, 0, 0]);
  ok(t2.scores.join() === '0,0,2' && t2.over && t2.winner === 2, 'two snipped in the same tick score alike and both pay the survivor');
  const m = C.create({W: 800, H: 560, n: 6, seed: 1});
  ok(C.target(6) === 25 && C.target(2) === 5, 'target is 5 x (players - 1)');
  m.scores = [25, 24, 0, 0, 0, 0]; ok(C.matchWinner(m) === -1, 'no match win without a two-point lead');
  m.scores = [26, 24, 0, 0, 0, 0]; ok(C.matchWinner(m) === 0, 'a two-point lead at the target wins');
  m.scores = [20, 10, 0, 0, 0, 0]; ok(C.matchWinner(m) === -1, 'no match win below the target');
});

function runBots(gaps, rounds, seed, W = 800, H = 560) {
  const out = {rounds: 0, ticks: [], slips: 0, roundsWithSlip: 0, deaths: {wall: 0, trail: 0, self: 0}, early: 0, endless: 0, after: []};
  for (let r = 0; r < rounds; r++) {
    const s = C.create({W, H, n: 6, bots: [1, 1, 1, 1, 1, 1], seed: seed + r * 7919, gaps});
    C.startRound(s);
    let t = 0; const slipAt = [];
    while (!s.over && t < 60 * 180) { C.step(s, null); t++; for (const e of s.events) { if (e.t === 'die' && s.tick < 60) out.early++; if (e.t === 'slip') slipAt.push([e.i, e.tick]); } s.events.length = 0; }
    if (!s.over) out.endless++;
    for (const [i, tk] of slipAt) out.after.push(((s.p[i].alive ? s.tick : s.p[i].diedAt) - tk) / 60);
    out.rounds++; out.ticks.push(t); out.slips += s.stats.slips; if (s.stats.slips) out.roundsWithSlip++;
    for (const k in s.stats.deaths) out.deaths[k] += s.stats.deaths[k];
  }
  out.ticks.sort((a, b) => a - b);
  out.median = out.ticks[out.ticks.length >> 1] / 60; out.max = out.ticks[out.ticks.length - 1] / 60;
  return out;
}

suite('bots', () => {
  const N = +process.env.ROUNDS || 200;
  const on = runBots(true, N, 1), off = runBots(false, N, 1), tall = runBots(true, 40, 77, 560, 800);
  const fmt = o => `median ${o.median.toFixed(1)}s, longest ${o.max.toFixed(1)}s, slips ${o.slips} (${(100 * o.roundsWithSlip / o.rounds).toFixed(0)}% of rounds), deaths wall ${o.deaths.wall} / trail ${o.deaths.trail} / self ${o.deaths.self}, snipped in first second ${o.early}`;
  console.log('  gaps on :', fmt(on)); console.log('  gaps off:', fmt(off)); console.log('  portrait:', fmt(tall));
  ok(on.endless === 0 && tall.endless === 0, 'every round ends inside three minutes');
  ok(on.max < 150, 'the longest round stays under two and a half minutes');
  ok(on.median > 12 && on.median < 75, 'a typical round lasts between 12 s and 75 s');
  ok(on.roundsWithSlip / on.rounds > .5, 'bots slip through a gap in most rounds');
  ok(on.slips / on.rounds >= 1, 'at least one slip per round on average');
  ok(off.slips === 0, 'with gaps off there is nothing to slip through');
  const deaths = on.deaths.wall + on.deaths.trail + on.deaths.self;
  ok(on.early / deaths < .02, 'snips in the first second (spawn faults) are rare');
  ok(on.deaths.trail > on.deaths.wall, 'threads, not the hoop, are what mostly snips needles');
  const saved = on.after.filter(x => x >= 2).length / on.after.length;
  console.log(`  after a slip the needle sews on for 2 s or more in ${(100 * saved).toFixed(0)}% of cases`);
  ok(saved > .6, 'a slip is a real escape: most slipping needles sew on for at least two seconds after it');
});

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
