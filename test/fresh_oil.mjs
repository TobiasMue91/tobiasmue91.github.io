#!/usr/bin/env node
// Test suite for games/fresh_oil.html (Fresh Oil, a ten-pin bowling game).
//
// Runs the page's DOM-free <script id="core"> block in Node; no browser, server or network.
// What it promises:
//   score   - ten-pin scoring: 300, 190, 150, open frames, the tenth frame's bonus balls, when a full rack comes back,
//             the marks on the sheet; the rivals bowl legal games and average what their night says.
//   lane    - oil decides the hook: a ball turns after the oil ends, a straight one stays straight, left and right are
//             mirror images, longer oil turns it later; every ball takes oil off its own track and never adds to the lane;
//             a ball through the same line ends up higher the more the lane is worn; every control moves the ball steadily.
//   pins    - a pocket hit mostly touches 1-3-5-9 and strikes most of the time, a flat or off-line one much less; nothing is
//             flung about, sinks into the deck or keeps moving; untouched pins stand where they stood.
//   pacing  - each night's first line finds the pocket on fresh oil, and following the lane beats standing still.
//
//   node test/fresh_oil.mjs            # everything (about 40 s)
//   node test/fresh_oil.mjs score|lane|pins|pacing
import { readFileSync } from 'fs';
const html = readFileSync(new URL('../games/fresh_oil.html', import.meta.url), 'utf8');
const C = new Function(html.match(/<script id="core">([\s\S]*?)<\/script>/)[1] + ';return Core')();
const mode = process.argv[2] || 'all', on = m => mode === 'all' || mode === m;
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; if (fail < 40) console.log('  FAIL', m); } };
const same = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m}: ${JSON.stringify(a)} is not ${JSON.stringify(b)}`);
const full = () => Array(10).fill(true), avg = a => a.reduce((x, y) => x + y, 0) / a.length;

if (on('score')) {
  same(C.total(Array(12).fill(10)), 300, 'twelve strikes'); same(C.total(Array(21).fill(5)), 150, 'all fives');
  same(C.total(Array.from({ length: 21 }, (_, i) => i % 2 ? 1 : 9)), 190, 'nine-spare throughout'); same(C.total(Array(20).fill(4)), 80, 'open frames');
  same(C.total([10, 3, 7, 9, 0]), 48, 'strike, spare, nine'); same(C.total([10, 10]), 0, 'a strike waits for its bonus'); same(C.sofar([10, 10]), 30, 'what two strikes are worth so far');
  same(C.next([10]), { frame: 1, ball: 0, fresh: true }, 'after a strike'); same(C.next([3]), { frame: 0, ball: 1, fresh: false }, 'after three');
  const nine = Array(9).fill(10);
  same(C.next([...nine, 10]), { frame: 9, ball: 1, fresh: true }, 'tenth, strike'); same(C.next([...nine, 10, 4]), { frame: 9, ball: 2, fresh: false }, 'tenth, strike and four');
  same(C.next([...nine, 4, 6]), { frame: 9, ball: 2, fresh: true }, 'tenth, spare'); same(C.next([...nine, 4, 5]), null, 'tenth, open'); same(C.next([...nine, 10, 10, 10]), null, 'finished');
  const m = r => C.frames(r).map((f, i) => C.marks(f, i).join(''));
  same(m([...nine, 10, 4, 6])[9], 'X4/', 'marks: strike, four, spare'); same(m([...nine, 0, 10, 10])[9], '–/X', 'marks: none, spare, strike'); same(m([0, 10, 3, 4]).slice(0, 2), ['–/', '34'], 'marks: a spare from nothing');
  const R = C.rng(3);
  for (const n of C.NIGHTS) for (const a of n.field) { const s = []; for (let g = 0; g < 3000; g++) { const r = []; for (let f = 0; f < 10; f++) r.push(...C.rivalFrame(a, f, R)); if (g < 200) ok(C.next(r) === null && C.frames(r).every(f => f.done), 'a rival bowls a whole legal game'); s.push(C.total(r)); } ok(Math.abs(avg(s) - a) < 7, `a rival of ${a} averages ${avg(s).toFixed(0)}`); }
}

if (on('lane')) {
  const o = C.oil(C.NIGHTS[0]), S = (a, t, hook, pace = 1) => ({ x: C.xOf(a), t: C.xOf(t), hook, pace }), solid = C.BALLS[1];
  for (const ball of C.BALLS) {
    const q = C.arrive(S(18.5, 10, -.55), ball, o); ok(q.brk > 28 && q.brk < 46, `${ball.id} turns where the oil ends (${q.brk.toFixed(0)} ft)`); ok(q.angle < -1.5 && q.angle > -8, `${ball.id} comes in at an angle (${q.angle.toFixed(1)})`);
    const z = C.arrive(S(12, 14, 0), ball, o); ok(Math.abs(z.board - (12 + 2 * C.HEAD / C.ARROWS)) < .6, `${ball.id} with no hook goes straight`);
    const l = C.arrive(S(24, 14, -.6), ball, o), r = C.arrive(S(16, 26, .6), ball, o); ok(Math.abs(l.board + r.board - 40) < .05, `${ball.id}: left and right mirror each other`);
  }
  const brk = i => C.arrive(S(20, 11, -.5), solid, C.oil({ ...C.NIGHTS[0], len: i })).brk; ok(brk(35) < brk(40) && brk(40) < brk(45), 'longer oil, later turn');
  const w = Float32Array.from(o), sum = a => a.reduce((x, y) => x + y, 0), line = S(18.5, 10, -.55); let last = C.arrive(line, solid, w).board, first = last, back = 0;
  for (let i = 0; i < 24; i++) { const before = sum(w), q = C.arrive(line, solid, w); C.wear(w, q.path, solid); ok(sum(w) < before, 'a ball takes oil away'); const b = C.arrive(line, solid, w).board; if (b < last - .15) back++; last = b; }
  ok(last > first + 4, `the same line comes in high on a worn lane (${first.toFixed(1)} to ${last.toFixed(1)})`); ok(back < 3, 'and it gets there steadily'); ok(w.every(v => v >= 0 && v <= 1), 'oil stays between none and full');
  const far = (30 * C.NB) + 2; ok(Math.abs(w[far] - o[far]) < .01, 'far from the track nothing changes');
  for (const [name, f, dir] of [['aim', d => S(18.5, 10 + d, -.55), 1], ['stand', d => S(18.5 + d, 10, -.55), -1], ['pace', d => S(18.5, 10, -.55, 1 + d * .02), -1], ['hook', d => S(18.5, 10, -.55 - d * .05), 1]]) {
    const v = [-2, -1.5, -1, -.5, 0, .5, 1, 1.5, 2].map(d => C.arrive(f(d), solid, o).board * dir); ok(v.every((x, i) => !i || (x >= v[i - 1] - .1 && x - v[i - 1] < 3.2)), `${name} moves the ball one way and without jumps: ${v.map(x => x.toFixed(1))}`);
  }
  const g = C.arrive(S(35, 5, 0), solid, o); ok(g.gut === 1, 'off the edge is the gutter');
}

if (on('pins')) {
  // a rolling ball set down in front of the pins on a chosen board and angle (degrees, turning left)
  const hit = (bd, ang, R, up = full()) => {
    const a = ang / 57.2958, v = 7.4, b = { x: C.xOf(bd) + Math.tan(a) * .16, s: C.HEAD - .16, vx: -v * Math.sin(a), vs: v * Math.cos(a), wr: v / C.BR, wx: 0, y: C.BR, gut: 0 }, w = C.world(up, b, R); let top = 0, sunk = 0;
    while (!C.done(w)) { C.pinStep(w, C.PDT); for (const p of w.pins) if (p && !p.out) { top = Math.max(top, Math.hypot(p.vx, p.vy, p.vs)); if (p.s < C.DECK - .1 && Math.abs(p.x) < C.LANE / 2 - .05 && p.y < 0) sunk++; } }
    return { w, top, sunk, left: w.pins.map(p => C.stands(p)), touch: [...w.touch].map(i => i + 1).sort((a, b) => a - b).join('-') };
  };
  const R = C.rng(8), rate = (bd, ang, n) => { let k = 0, sign = 0; for (let i = 0; i < n; i++) { const r = hit(bd + (R() - .5) * .4, ang, R); k += !r.left.some(Boolean); sign += /^1-3-5.*9/.test(r.touch); ok(r.top < 14, `no pin is flung (${r.top.toFixed(1)} m/s)`); ok(!r.sunk, 'no pin sinks into the deck'); ok(r.w.t < 3.7, 'the deck comes to rest'); } return [k / n, sign / n]; };
  const [pocket, sign] = rate(17.6, 4, 40), [light] = rate(15, 2, 24), [high] = rate(20.6, 4, 24);
  ok(pocket > .68, `the pocket strikes (${pocket})`); ok(sign > .5, `and the ball touches 1-3-5-9 (${sign})`); ok(light < pocket - .3, `light carries less (${light})`); ok(high < pocket - .3, `high carries less (${high})`);
  const one = full().map((_, i) => i === 9), r = hit(C.board(C.SPOTS[9][0]), 0, R, one); ok(!r.left.some(Boolean), 'a ball at the ten pin takes it');
  const m = hit(5, 0, R, one.map((_, i) => i === 6)); ok(m.left[6] && !m.w.pins[6].awake, 'an untouched pin never moves');
}

if (on('pacing')) {
  for (const n of C.NIGHTS) if (!n.used) { const o = C.oil(n), l = C.start(n), q = C.arrive(l, C.BALLS[1], o); ok(q.board > 16.4 && q.board < 19.2, `${n.id}: the first line finds the pocket (${q.board.toFixed(1)})`); }
  // two bots with the same steady hand, one follows the oil
  const night = (n, move, seed) => {
    const R = C.rng(seed), o = C.oil(n), line = C.start(n), B = C.BOARD, ball = C.BALLS[1]; let rolls = [], up = full();
    for (let i = 0; i < n.used; i++) { const q = C.rivalShot(i % 3, 1, R); C.wear(o, C.trace(q.shot, q.ball, o).path, q.ball); }
    for (let nx; nx = C.next(rolls);) {
      if (nx.fresh) up = full(); let s = { ...line };
      if (!nx.fresh) { const f = up.findIndex(Boolean), [px, ps] = C.SPOTS[f], x = -px * .55; s = { x, t: x + (px - x) * C.ARROWS / ps, hook: 0 }; }
      s.x += C.gauss(R) * .15 * B; s.t += C.gauss(R) * .35 * B; s.pace = 1 + C.gauss(R) * .012; const r = C.bowl(s, ball, o, up, R), down = up.filter(Boolean).length - r.left.filter(Boolean).length; C.wear(o, r.tr.path, ball);
      if (nx.fresh && move) { const d = Math.max(-3, Math.min(3, r.tr.board - 17.6)); if (Math.abs(d) > .7) { line.x -= d * .9 * B; line.t -= d * .45 * B; } }
      rolls.push(down); up = r.left; const after = C.next(rolls);
      if (!after || after.frame !== nx.frame) for (let k = 0; k < 3; k++) for (let b = 0; b < (R() < .4 ? 1 : 2); b++) { const q = C.rivalShot(k, nx.frame, R); C.wear(o, C.trace(q.shot, q.ball, o).path, q.ball); }
    }
    return C.total(rolls);
  };
  const G = 5, res = {};
  for (const i of [0, 4]) { const f = [], s = []; for (let g = 0; g < G; g++) { f.push(night(C.NIGHTS[i], true, 100 + g)); s.push(night(C.NIGHTS[i], false, 100 + g)); } res[C.NIGHTS[i].id] = [avg(f), avg(s)]; ok(avg(f) > avg(s) + 10, `${C.NIGHTS[i].id}: following the lane (${avg(f)}) beats standing still (${avg(s)})`); }
  ok(res.mon[0] > C.NIGHTS[0].field[2], 'whoever follows the oil can win the first night');
  console.log('  averages, following / still:', JSON.stringify(res));
}
console.log(`${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
