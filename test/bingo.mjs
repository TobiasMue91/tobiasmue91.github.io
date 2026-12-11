#!/usr/bin/env node
// Test suite for games/bingo.html (Eyes Down, speed bingo).
//
// Runs the page's DOM-free <script id="core"> block in Node's vm; no browser, server or network.
// What it promises: every card is a legal 75-ball card (column ranges, no repeats, free centre);
// a seed always deals the same cards and balls, so the daily game is the same for everyone; the
// first ball is on the top card; only called numbers can be dabbed; a line pays once; and over
// many seeds a perfect dabber gets a few bingos in 50 balls - neither none nor a flood.
//
//   node test/bingo.mjs
import {readFileSync} from 'fs';
import vm from 'vm';
const html = readFileSync(new URL('../games/bingo.html', import.meta.url), 'utf8');
const src = html.match(/<script id="core">([\s\S]*?)<\/script>/)[1];
const ctx = {}; vm.createContext(ctx); vm.runInContext(src + ';this.Core = Core;', ctx);
const C = ctx.Core;
let fail = 0, pass = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL', m); } };

const counts = [];
for (let seed = 1; seed <= 500; seed++) {
  const g = C.game(seed);
  g.cards.forEach(card => {
    ok(card[12] === 0, 'free centre');
    ok(new Set(card).size === 25, 'no repeats ' + seed);
    card.forEach((n, k) => { if (k !== 12) { const c = k % 5; ok(n > c * 15 && n <= c * 15 + 15, `column range ${seed}`); } });
  });
  ok(g.draw.length === C.BALLS && new Set(g.draw).size === C.BALLS, 'draw unique ' + seed);
  ok(g.cards[0].includes(g.draw[0]), 'first ball on top card ' + seed);
  ok(JSON.stringify(C.game(seed).draw) === JSON.stringify(g.draw), 'deterministic ' + seed);
  // rules
  const n = g.cards[1].find(x => x && !g.draw.includes(x));
  if (n) { const k = g.cards[1].indexOf(n); g.called = C.BALLS; ok(!C.dab(g, 1, k, 0).ok, 'uncalled number refused'); g.called = 0; }
  ok(!C.claim(g).ok, 'no bingo on an empty card');
  // a perfect player: dab everything at once, claim after each ball
  for (let b = 0; b < C.BALLS; b++) {
    g.called = b + 1;
    g.cards.forEach((c, ci) => { const k = c.indexOf(g.draw[b]); if (k >= 0) ok(C.dab(g, ci, k, 0.5).ok, 'called dabs'); });
    C.claim(g);
    ok(!C.claim(g).ok, 'a line pays once');
  }
  counts.push(g.bingos);
}
const mean = counts.reduce((a, b) => a + b) / counts.length, zero = counts.filter(x => x === 0).length / counts.length;
console.log(`perfect player: ${mean.toFixed(2)} bingos per game, ${(zero * 100).toFixed(1)}% with none`);
ok(mean > 1.5 && mean < 8, 'bingo count in a sane band');
ok(zero < 0.1, 'almost every game has a bingo');
console.log(`${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
