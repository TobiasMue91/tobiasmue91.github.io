#!/usr/bin/env node
// Test suite for games/bubble_shooter.html (Plink, a bubble shooter with glass marbles).
//
// Runs the page's DOM-free <script id="core"> block in Node's vm; no browser, server or network.
// What it promises:
//   rules   - a seed always deals the same board and the same game for the same shots (the daily board is the
//             same for everyone); rows alternate long and short as rows push in; every shot snaps to an empty
//             cell that hangs from something; three of a colour pop and two do not; nothing is left floating
//             after a shot; only colours still on the board are dealt; the rivet count runs out into exactly one
//             new row; clearing the case pays the bonus and refills it.
//   pacing  - over many seeds a random shooter loses within a minute or so (about 23 shots), a careful bot that
//             looks at a quarter of the angles with a little aim error lasts far longer (about 150), and an
//             exhaustive bot longer still: the game rewards skill and still ends. Also counts what the core verb
//             achieves per shot (pops, drops, misses) so a cause that should be rare and is not shows up.
//
//   node test/bubble_shooter.mjs            # rules + a short pacing run (about 20 s)
//   node test/bubble_shooter.mjs rules      # rules only
//   node test/bubble_shooter.mjs pacing     # pacing only, with the per-seed table
import { readFileSync } from 'fs';
import vm from 'vm';
const html = readFileSync(new URL('../games/bubble_shooter.html', import.meta.url), 'utf8');
const src = html.match(/<script id="core">([\s\S]*?)<\/script>/)[1];
const ctx = {}; vm.createContext(ctx); vm.runInContext(src + ';this.Core = Core;', ctx);
const C = ctx.Core;
const mode = process.argv[2] || 'all';
let fail = 0, pass = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; if (fail < 40) console.log('  FAIL', m); } };

const LX = 5, LY = 0.5 + C.DANGER * C.RH + 1.6; // the breech sits about here on every layout
const angles = n => Array.from({ length: n + 1 }, (_, i) => C.AIM[0] + i * (C.AIM[1] - C.AIM[0]) / n);
const attached = (b, r, c) => r === 0 || C.neighbours(b, r, c).some(([rr, cc]) => C.get(b, rr, cc) >= 0);
function invariants(g, tag) {
  const b = g.board;
  b.rows.forEach((row, r) => ok(row.length === C.rowLen(b, r), `${tag}: row ${r} length`));
  ok(C.floating(b).length === 0, `${tag}: nothing floats`);
  let bad = 0; for (let r = 0; r < b.rows.length; r++) for (let c = 0; c < b.rows[r].length; c++) { const k = b.rows[r][c]; if (k < -1 || k >= g.ncol) bad++; }
  ok(!bad, `${tag}: colours in range`);
  const cs = C.colours(b);
  if (cs.length && !g.over) { ok(cs.includes(g.cur), `${tag}: loaded colour is on the board`); ok(cs.includes(g.next), `${tag}: next colour is on the board`); }
}

if (mode === 'all' || mode === 'rules') {
  // determinism: same seed, same shots -> same game
  for (let seed = 1; seed <= 40; seed++) {
    const A = C.newGame(seed), B = C.newGame(seed);
    ok(JSON.stringify(A.board) === JSON.stringify(B.board), 'same board ' + seed);
    const R = C.rng(seed * 7);
    for (let i = 0; i < 40 && !A.over; i++) {
      const a = C.AIM[0] + R() * (C.AIM[1] - C.AIM[0]);
      const before = C.clone(A.board), cur = A.cur;
      const ea = C.shoot(A, LX, LY, a), eb = C.shoot(B, LX, LY, a);
      ok(!!ea && JSON.stringify(ea) === JSON.stringify(eb), `same shot ${seed}/${i}`);
      // the snap cell was empty and hangs from something
      ok(C.get(before, ea.cell.r, ea.cell.c) < 0, `snap cell empty ${seed}/${i}`);
      ok(attached(before, ea.cell.r, ea.cell.c), `snap cell attached ${seed}/${i}`);
      ok(ea.k === cur, 'fires the loaded colour');
      ok(ea.popped.length === 0 || ea.popped.length >= 3, 'pops come in threes or more');
      ok(ea.popped.every(m => m.k === cur), 'only the shot colour pops');
      invariants(A, `seed ${seed} shot ${i}`);
    }
  }
  // three pop, two do not: build a board by hand
  {
    const g = C.newGame(1);
    g.board = { rows: [new Array(10).fill(-1)], shift: 0 };
    g.board.rows[0][4] = 2; g.board.rows[0][5] = 2;
    const two = C.resolve(C.clone(g.board), { r: 0, c: 6 }, 3);
    ok(two.popped.length === 0, 'a different colour does not pop');
    const three = C.resolve(C.clone(g.board), { r: 0, c: 6 }, 2);
    ok(three.popped.length === 3, 'three of a colour pop');
    // a chain hanging from one marble drops when its anchor pops
    const b = { rows: [new Array(10).fill(-1), new Array(9).fill(-1), new Array(10).fill(-1)], shift: 0 };
    b.rows[0][4] = 1; b.rows[0][5] = 1; b.rows[1][4] = 3; b.rows[2][4] = 0; b.rows[2][5] = 4;
    const cut = C.resolve(b, { r: 0, c: 3 }, 1);
    ok(cut.popped.length === 3 && cut.dropped.length === 3, 'cutting the anchor drops what hung from it');
    ok(C.count(b) === 0, 'the case is empty after the cut');
  }
  // misses run the rivets out into exactly one row, and the limit tightens on schedule
  {
    const g = C.newGame(77);
    g.board = { rows: [[0, 1, 2, 3, 4, 0, 1, 2, 3, 4]], shift: 0 };
    let rowsBefore = g.rowsAdded, pushes = 0, guard = 0;
    while (pushes < 3 && guard++ < 200) {
      // aim straight up at whatever is above and insist on a miss by loading a colour that cannot make three
      const lim = g.limit, m0 = g.misses;
      const ev = C.shoot(g, LX, LY, -Math.PI / 2 + (guard % 7 - 3) * .12);
      if (!ev) break;
      if (ev.popped.length) continue;
      if (ev.pushed) { pushes++; ok(m0 + 1 === lim, `row comes after exactly ${lim} misses`); ok(g.misses === 0, 'rivets refill'); }
      else ok(g.misses === m0 + 1, 'a miss uses one rivet');
      if (g.over) break;
    }
    ok(g.rowsAdded - rowsBefore === pushes, 'one row per run of misses');
    ok(C.limitFor(0) === 6 && C.limitFor(4) === 5 && C.limitFor(8) === 4 && C.limitFor(40) === 1, 'rivet schedule 6,5,4..1');
  }
  // clearing the case pays the bonus and refills it
  {
    const g = C.newGame(5);
    g.board = { rows: [new Array(10).fill(-1)], shift: 0 };
    g.board.rows[0][4] = 2; g.board.rows[0][5] = 2; g.cur = 2;
    const ev = C.shoot(g, LX, LY, -Math.PI / 2 - .02);
    ok(ev && ev.cleared && ev.gained >= 2000, 'clearing pays the bonus');
    ok(C.count(g.board) > 30, 'the case refills');
    invariants(g, 'after clear');
  }
  // a game ends when a marble stays past the line
  {
    let ended = 0;
    for (let seed = 1; seed <= 30; seed++) {
      const g = C.newGame(seed); let n = 0;
      while (!g.over && n++ < 400) C.shoot(g, LX, LY, C.AIM[0] + .02);
      ended += g.over; if (g.over) ok(C.lowest(g.board) >= C.DANGER, 'over means past the line');
    }
    ok(ended === 30, 'shooting into one corner always ends the game');
  }
  console.log(`rules: ${pass} passed, ${fail} failed`);
}

if (mode === 'all' || mode === 'pacing') {
  const full = mode === 'pacing';
  const AS = angles(full ? 100 : 60);
  function pick(g, kind) {
    if (kind === 'random') return { a: AS[Math.floor(g.R() * AS.length)] };
    let best = null; const careful = kind === 'careful';
    for (const sw of (careful && g.R() < .6 ? [0] : [0, 1])) {
      const k = sw ? g.next : g.cur;
      for (const a0 of (careful ? AS.filter(() => g.R() < .25) : AS)) {
        const a = careful ? a0 + (g.R() - .5) * .05 : a0;
        const t = C.trace(g.board, LX, LY, a); if (!t.cell) continue;
        const b = C.clone(g.board), o = C.resolve(b, t.cell, k);
        let s = o.popped.length + o.dropped.length * 2.5;
        if (!o.popped.length) s = C.neighbours(b, t.cell.r, t.cell.c).filter(([r, c]) => C.get(b, r, c) === k).length * .3 - t.cell.r * .02;
        s -= C.lowest(b) * .01;
        if (!best || s > best.s) best = { s, a, sw };
      }
    }
    return best;
  }
  function play(seed, kind, cap) {
    const g = C.newGame(seed); let pops = 0, drops = 0, miss = 0, dropShots = 0;
    while (!g.over && g.shots < cap) {
      const p = pick(g, kind); if (p.sw) C.swap(g);
      const ev = C.shoot(g, LX, LY, p.a); if (!ev) break;
      pops += ev.popped.length; drops += ev.dropped.length; if (!ev.popped.length) miss++; if (ev.dropped.length) dropShots++;
    }
    return { shots: g.shots, score: g.score, pops, drops, miss, dropShots, rows: g.rowsAdded, over: g.over };
  }
  const median = a => { const s = a.slice().sort((x, y) => x - y); return s[s.length >> 1]; };
  const runs = { random: full ? 60 : 40, careful: full ? 24 : 8, greedy: full ? 12 : 4 };
  const res = {};
  for (const kind of ['random', 'careful', 'greedy']) {
    const rs = []; for (let s = 1; s <= runs[kind]; s++) rs.push(play(1000 + s, kind, kind === 'random' ? 400 : 700));
    res[kind] = rs;
    const sum = f => rs.reduce((a, r) => a + f(r), 0), shots = sum(r => r.shots);
    console.log(`${kind.padEnd(8)} median shots ${String(median(rs.map(r => r.shots))).padStart(4)}  mean score ${Math.round(sum(r => r.score) / rs.length)}  pops/shot ${(sum(r => r.pops) / shots).toFixed(2)}  drops/shot ${(sum(r => r.drops) / shots).toFixed(2)}  shots with a drop ${(100 * sum(r => r.dropShots) / shots).toFixed(0)}%  misses ${(100 * sum(r => r.miss) / shots).toFixed(0)}%  capped ${rs.filter(r => !r.over).length}`);
    if (full) console.log('   shots per game', rs.map(r => r.shots).join(' '));
  }
  const mr = median(res.random.map(r => r.shots)), mc = median(res.careful.map(r => r.shots)), mg = median(res.greedy.map(r => r.shots));
  ok(mr >= 12 && mr <= 45, `a random shooter loses quickly (median ${mr} shots)`);
  ok(mc >= 3 * mr, `a careful bot lasts far longer than a random one (${mc} vs ${mr})`);
  ok(mg >= mc * .8, `an exhaustive bot lasts at least about as long as a careful one (${mg} vs ${mc})`);
  ok(res.random.every(r => r.over), 'every random game ends');
  const shots = res.careful.reduce((a, r) => a + r.shots, 0), drops = res.careful.reduce((a, r) => a + r.dropShots, 0);
  ok(drops / shots > .05 && drops / shots < .5, `drops are a regular event, not the rule (${(100 * drops / shots).toFixed(0)}% of careful shots)`);
  console.log(`pacing: ${pass} passed, ${fail} failed (cumulative)`);
}
if (fail) { console.log(`FAILED ${fail}`); process.exit(1); }
console.log('ok');
