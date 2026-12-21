#!/usr/bin/env node
// Test suite for games/curling.html (Bonspiel, a curling game).
//
// Runs the page's DOM-free <script id="core"> block in Node's vm; no browser, server or network.
// What it promises:
//   rules   - a throw is a pure function of its numbers and uses no Math function but sqrt and imul, so the daily
//             stone is the same everywhere; an aimed stone stops where it was called, with either curl; sweeping
//             carries it on and straightens it; a stone short of the hog line or over the back line is off; stones
//             never overlap at rest and a knock never adds energy; nobody can knock a stone out before the fourth
//             throw; only the nearer side scores, stones touching the house count, the scorer gives up the last
//             stone, a blank end keeps it, and a draw after three ends plays on.
//   daily   - every day has a board that yellow leads, whose stated best can really be reached, and which most
//             shots do not solve.
//   pacing  - bots against the rivals of the ladder: a decent thrower beats the first rink far more often than the
//             last, the last is beatable, and throwing every stone at the button does not climb the ladder.
//
//   node test/curling.mjs            # everything (about 50 s)
//   node test/curling.mjs rules|daily|pacing
import { readFileSync } from 'fs';
import vm from 'vm';
const html = readFileSync(new URL('../games/curling.html', import.meta.url), 'utf8');
const src = html.match(/<script id="core">([\s\S]*?)<\/script>/)[1];
const ctx = {}; vm.createContext(ctx); vm.runInContext(src + ';this.Core = Core;', ctx);
const C = ctx.Core, K = C.K, mode = process.argv[2] || 'all';
let fail = 0, pass = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; if (fail < 40) console.log('  FAIL', m); } };
const on = m => mode === 'all' || mode === m;
const S = (x, y, t = 0) => ({ x, y, vx: 0, vy: 0, c: 0, t, out: false });
const shot = (x, Y, c = 1) => ({ x, Y, c, sl: C.aim(x, Y, c) });
const energy = st => st.reduce((e, p) => e + (p.out ? 0 : p.vx * p.vx + p.vy * p.vy), 0);

if (on('rules')) {
  const used = new Set([...src.matchAll(/Math\.(\w+)/g)].map(m => m[1]));
  ok([...used].every(f => ['sqrt', 'imul', 'min', 'max', 'abs'].includes(f)), 'only exact Math functions: ' + [...used]);
  for (const c of [1, -1]) for (const x of [-1.4, -.6, 0, .6, 1.4]) for (const Y of [15.2, 16.5, 17.5, 18.8]) {
    const s = shot(x, Y, c), [p] = C.play([], s, 0), t = `${x}/${Y}/${c}`;
    ok(p && Math.hypot(p.x - x, p.y - Y) < .12, `stops where called ${t}`);
    const q = C.free(C.launch(s.sl, Y, c, 0), 1), z = C.free(C.launch(s.sl, Y, c, 0), 0);
    ok(q.y > z.y + .3, `sweeping carries it on ${t}`);
    const bend = p => Math.abs(p.x - s.sl * (p.y - K.START)) / (p.y - K.START);
    ok(bend(q) < bend(z), `sweeping straightens it ${t}`);
  }
  ok(C.play([], shot(0, K.HOG - .1), 0).length === 0, 'short of the hog line is off');
  ok(C.play([], shot(0, 20.8), 0).length === 0, 'over the back line is off');
  const R = C.rng(11);
  for (let g = 0; g < 60; g++) {
    let st = C.opening(g % 2);
    for (let i = 0; i < 8; i++) {
      const s = shot((R() - .5) * 3, 14.5 + R() * 6.4, R() < .5 ? 1 : -1), safe = i < K.SAFE, before = st.length;
      const a = C.play(st, s, i % 2, 0, safe), b = C.play(st, s, i % 2, 0, safe);
      ok(JSON.stringify(a) === JSON.stringify(b), `same throw, same rest ${g}/${i}`);
      if (safe) ok(a.length >= before, `nothing knocked out early ${g}/${i}`);
      ok(a.every((p, j) => a.every((q, k) => k <= j || Math.hypot(p.x - q.x, p.y - q.y) > 2 * K.SR - .004)), `no overlap at rest ${g}/${i}`);
      const w = C.clone(st); w.push(C.launch(s.sl, s.Y, s.c, 0));
      let e = energy(w), n = 0, up = 0; while (C.moving(w) && n++ < 2600) { C.step(w, 0); const f = energy(w); if (f > e + 1e-9) up++; e = f; }
      ok(!up, `no energy from nowhere ${g}/${i}`); ok(n < 2600, `comes to rest ${g}/${i}`);
      st = a;
    }
  }
  const T = K.TEE, cnt = (...s) => { const c = C.count(s); return [c.team, c.n].join(); };
  ok(cnt() === '-1,0', 'empty house'); ok(cnt(S(0, T), S(.6, T), S(1, T, 1), S(1.5, T)) === '0,2', 'counts up to the first rival stone');
  ok(cnt(S(0, T - K.HOUSE - K.SR + .01, 1)) === '1,1', 'touching the house counts'); ok(cnt(S(0, T - K.HOUSE - K.SR - .01)) === '-1,0', 'a guard does not');
  const m = C.match(1); ok(C.turn(m) === 0, 'the side without the hammer throws first'); m.thrown = 7; ok(C.turn(m) === 1 && C.leftAfter(m) === 0, 'the hammer throws last');
  m.stones = [S(0, T)]; C.closeEnd(m); ok(m.score.join() === '1,0' && m.hammer === 1, 'the scorer gives up the hammer');
  m.stones = []; C.closeEnd(m); ok(m.score.join() === '1,0' && m.hammer === 1, 'a blank end keeps the hammer');
  m.stones = [S(0, T, 1)]; C.closeEnd(m); ok(!C.over(m) && m.end === 3, 'a draw plays on'); m.stones = [S(0, T)]; C.closeEnd(m); ok(C.over(m), 'an extra end settles it');
}

if (on('daily')) {
  const days = Array.from({ length: 12 }, (_, i) => new Date(Date.UTC(2026, 11, 21 + i * 9)).toISOString().slice(0, 10));
  for (const d of days) {
    const p = C.puzzle(C.hashStr(d)); ok(!!p, 'a board for ' + d); if (!p) continue;
    ok(C.count(p.stones).team === 1, 'yellow leads ' + d);
    const r = C.count(C.play(p.stones, p.shot, 0)); ok(r.team === 0 && r.n === p.par, 'the best can be reached ' + d);
    ok(p.par >= 2 && p.share < .2, `not solved by any shot ${d} (${(p.share * 100).toFixed(0)}%)`);
  }
}

if (on('pacing')) {
  const N = 24, decent = { sd: .35, sweep: .4, look: 6, samples: 2, hit: 0, guard: 0 };
  const button = () => shot(0, K.TEE);
  const wins = (A, B, n) => { let w = 0; for (let i = 1; i <= n; i++) {
    const R = C.rng(i), m = C.match(B.hammer);
    while (!C.over(m) && m.end < 9) { while (m.thrown < 8) {
      const t = C.turn(m), sk = t ? B : A, s = sk.fixed ? sk.fixed() : C.think(m.stones, t, C.leftAfter(m), sk, R);
      m.stones = C.play(m.stones, { ...s, Y: C.clampY(s.Y + C.miss(sk, R)) }, t, 0, C.safe(m)); m.thrown++; } C.closeEnd(m); }
    if (m.score[0] > m.score[1]) w++; } return w / n; };
  const first = wins(decent, C.RIVALS[0], N), last = wins(decent, C.RIVALS[4], N), dumb = wins({ ...decent, fixed: button }, C.RIVALS[1], N);
  console.log(`  decent bot beats the Smithy ${(first * 100).toFixed(0)}%, the Laird ${(last * 100).toFixed(0)}%; always-the-button beats the Post Office ${(dumb * 100).toFixed(0)}%`);
  ok(first >= .6, 'the first rink is welcoming'); ok(last >= .08 && last <= .5, 'the last rink is hard but beatable'); ok(dumb <= .25, 'one shot for everything does not climb');
}
console.log(`curling: ${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
