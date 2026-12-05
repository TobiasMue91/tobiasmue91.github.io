#!/usr/bin/env node
// Test suite for games/snake.html (Serpentine).
//
// Runs the page's DOM-free <script id="core"> block in Node: movement, growth, the turn buffer,
// collisions per mode, lives and the hurt turn-away, burrowing, combos, levels and upgrade picks,
// and seeded determinism. A bot plays each mode to check that runs end and nothing throws.
// No browser, no server.   node test/snake.mjs
import {readFileSync} from 'fs';
import {fileURLToPath} from 'url';
import {dirname, join} from 'path';
import vm from 'vm';
const HERE = dirname(fileURLToPath(import.meta.url));
const html = readFileSync(join(HERE, '..', 'games', 'snake.html'), 'utf8');
const src = html.match(/<script id="core">([\s\S]*?)<\/script>/)[1];
const box = {module: {}}; vm.runInNewContext(src, box);
const C = box.module.exports;
let fails = 0, passes = 0;
const ok = (c, m) => { if (c) passes++; else { fails++; console.log('FAIL', m); } };

// movement and growth
let s = C.create({seed: 1, mode: 'classic'}); s.food = {x: 6, y: s.snake[0].y};
C.tick(s); ok(s.snake[0].x === 6 && s.snake.length === 3 && s.score === 10, 'eats food ahead');
C.tick(s); ok(s.snake.length === 4, 'grows one after eating');
// reverse is refused, buffered turns apply in order
s = C.create({seed: 2, mode: 'classic'});
ok(!C.setDir(s, 'left'), 'no reversing'); ok(C.setDir(s, 'up') && C.setDir(s, 'left'), 'two buffered turns');
C.tick(s); ok(s.dir === 'up', 'first buffered turn'); C.tick(s); ok(s.dir === 'left', 'second buffered turn');
// wall kills in classic, wraps in zen
s = C.create({seed: 3, mode: 'classic'}); s.food = {x: 0, y: 0};
for (let i = 0; i < 30 && !s.over; i++) C.tick(s);
ok(s.over && s.cause === 'wall', 'classic: wall ends run');
s = C.create({seed: 3, mode: 'zen'}); s.food = {x: 0, y: 0};
for (let i = 0; i < 30; i++) C.tick(s);
ok(!s.over, 'zen: wraps');
// self bite: game over in classic, trim in zen
const coil = st => { st.snake = [{x: 5, y: 5}, {x: 5, y: 6}, {x: 6, y: 6}, {x: 6, y: 5}, {x: 6, y: 4}]; st.dir = 'up'; st.food = {x: 0, y: 0}; C.setDir(st, 'right'); };
s = C.create({seed: 4, mode: 'classic'}); coil(s); C.tick(s); ok(s.over && s.cause === 'self', 'classic: self bite ends');
s = C.create({seed: 4, mode: 'zen'}); coil(s); const ev = C.tick(s); ok(!s.over && ev.some(e => e.type === 'cut'), 'zen: self bite cuts tail');
// moving into the cell the tail leaves is safe
s = C.create({seed: 5, mode: 'classic'}); s.snake = [{x: 5, y: 5}, {x: 5, y: 6}, {x: 6, y: 6}, {x: 6, y: 5}]; s.dir = 'up'; s.food = {x: 0, y: 0}; C.setDir(s, 'right');
C.tick(s); ok(!s.over, 'tail cell is free');
// arcade lives: a hit costs a life, protects, and turns away from the wall
s = C.create({seed: 6, mode: 'arcade'}); s.food = {x: 0, y: 0}; s.snake = [{x: 18, y: 9}, {x: 17, y: 9}, {x: 16, y: 9}];
let e2 = C.tick(s); ok(e2.some(e => e.type === 'hit') && s.lives === 2 && s.burrowT > 0 && s.dir !== 'right', 'arcade hit: life lost, protected, turned');
// burrow passes stones; you cannot surface inside one
s = C.create({seed: 7, mode: 'arcade'}); s.food = {x: 0, y: 0}; const hy = s.snake[0].y; s.stones.add(hy * 1000 + 7);
ok(C.burrow(s), 'burrow when charged'); ok(!C.burrow(s), 'no double burrow');
for (let i = 0; i < 3; i++) C.tick(s); ok(!s.over && s.lives === 3, 'burrow passes a stone');
// combo grows inside window, resets outside
s = C.create({seed: 8, mode: 'arcade'}); const y = s.snake[0].y;
s.food = {x: 6, y}; C.tick(s); s.food = {x: 7, y}; C.tick(s); ok(s.combo === 2, 'combo x2');
s.food = {x: 0, y: 0}; for (let i = 0; i < 30; i++) C.tick(s); ok(s.combo === 1, 'combo resets');
// level-up every 8 fruit, with three picks in arcade
s = C.create({seed: 9, mode: 'arcade'}); s.eaten = 7; s.food = {x: 6, y: s.snake[0].y};
C.tick(s); ok(s.level === 2 && s.pick && s.pick.length === 3, 'level up offers 3 picks');
const n = C.tick(s).length; ok(n === 0, 'paused while picking');
ok(C.choose(s, s.pick[0]) && !s.pick, 'choose resumes');
// determinism
const run = seed => { const t = C.create({seed, mode: 'arcade'}); for (let i = 0; i < 50; i++) C.tick(t); return JSON.stringify([t.snake, t.food, t.score]); };
ok(run(42) === run(42), 'same seed, same run');
// bots: every mode ends and stays consistent
for (const mode of ['arcade', 'classic', 'zen', 'hardcore']) {
  let ended = 0;
  for (let g = 0; g < 6; g++) {
    const t = C.create({seed: 100 + g, mode});
    for (let i = 0; i < 4000 && !t.over; i++) {
      if (t.pick) C.choose(t, t.pick[0]);
      const h = t.snake[0], f = t.fig || t.food, opts = ['up', 'down', 'left', 'right'].filter(d => d !== C.OPP[t.dir]);
      const safe = d => { const [dx, dy] = C.DIRS[d]; const x = h.x + dx, yy = h.y + dy; return x >= 0 && yy >= 0 && x < t.w && yy < t.h && !t.stones.has(yy * 1000 + x) && !t.snake.slice(0, -1).some(p => p.x === x && p.y === yy); };
      const want = f ? opts.filter(safe).sort((a, b) => { const d = q => { const [dx, dy] = C.DIRS[q]; return Math.abs(h.x + dx - f.x) + Math.abs(h.y + dy - f.y); }; return d(a) - d(b); })[0] : null;
      if (want && want !== t.dir) C.setDir(t, want);
      C.tick(t);
      if (t.burrowT <= 0 && mode !== 'zen' && !t.over && t.snake.slice(1).some(p => p.x === t.snake[0].x && p.y === t.snake[0].y)) { ok(false, mode + ': surfaced inside own body'); break; }
    }
    if (t.over || mode === 'zen') ended++;
  }
  ok(ended === 6, mode + ': bot runs finish');
}
console.log(`${passes} passed, ${fails} failed`); process.exit(fails ? 1 : 0);
