#!/usr/bin/env node
// Test suite for games/nine_holes.html (Nine Holes, mini golf).
//
// Runs the page's DOM-free <script id="core"> block in Node. The page draws what the core decides, so the promises
// live here: a course code is the same nine holes everywhere; the ball rolls further the harder it is hit, stops on
// flat carpet, never leaves the course, drops into the cup only when it arrives slowly and lips out when it does not;
// every hole the generator hands out has a hole-in-one that really goes in, is never aced by simply aiming at the
// cup, joins tee and cup without swimming, and carries a par between 2 and 5, gentler holes first.
//
//   node test/nine_holes.mjs                  # everything (about 20 s)
//   node test/nine_holes.mjs physics seed     # named suites only
//   node test/nine_holes.mjs --page=path.html
//
// Suites: seed, physics, holes, outline. No browser, server or dependency needed.
//
// The core is loaded with new Function rather than node:vm: inside a vm context every Math call crosses the
// sandbox and the simulation runs ten times slower.

import {readFileSync} from 'fs';
import {fileURLToPath} from 'url';
import {dirname, join} from 'path';

const HERE = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const opt = (name, dflt) => { const a = args.find(x => x.startsWith(`--${name}=`)); return a ? a.split('=')[1] : dflt; };
const PAGE = opt('page', join(HERE, '..', 'games', 'nine_holes.html'));
const ALL = ['seed', 'physics', 'holes', 'outline'];
const picked = args.filter(a => !a.startsWith('--'));
const suites = picked.length ? picked : ALL;

let failures = 0, passes = 0;
const fail = (what, detail) => { failures++; console.log(`  FAIL  ${what}${detail ? '\n          ' + detail : ''}`); };
const pass = what => { passes++; if (process.env.VERBOSE) console.log(`  ok    ${what}`); };
const check = (ok, what, detail) => ok ? pass(what) : fail(what, detail);

const html = readFileSync(PAGE, 'utf8');
const m = html.match(/<script id="core">([\s\S]*?)<\/script>/);
if (!m) { console.log('no <script id="core"> in ' + PAGE); process.exit(1); }
const C = new Function(m[1] + ';return Core;')();
const K = C.K;

const run = it => { let r; while (!(r = it.next()).done); return r.value; };
const holeOf = (seed, i) => run(C.makeHole(seed, i));
const flat = (w = 90) => { const h = C.emptyHole(w, 7); C.carve(h, 1, 1, w - 2, 5); h.cup = {x: 999, y: 999}; h.tee = {x: 2.5, y: 3.5}; return h; };
const playable = (h, x, y) => { const c = C.cellAt(h, x, y); return c !== C.WALL; };

const S = {
  seed() {
    console.log('seed');
    const a = holeOf('gull-lane-123', 2), b = holeOf('gull-lane-123', 2), c = holeOf('gull-lane-124', 2);
    check(JSON.stringify(C.serialize(a)) === JSON.stringify(C.serialize(b)), 'a course code gives the same hole twice');
    check(JSON.stringify(C.serialize(a)) !== JSON.stringify(C.serialize(c)), 'another code gives another hole');
    check(C.cleanSeed('  Gull Lane!!123 ') === 'gull-lane-123', 'codes are cleaned to lower-case words and dashes', C.cleanSeed('  Gull Lane!!123 '));
    check(/^day-\d{4}-\d\d-\d\d$/.test(C.dailySeed(new Date(2026, 0, 5))) && C.dailySeed(new Date(2026, 0, 5)) === 'day-2026-01-05', 'today\'s course has a dated code');
    check(/^[a-z]+-[a-z]+-\d{3}$/.test(C.randomSeed()), 'a random code reads as two words and a number');
    for (const a of [0, 30, 45, 90, 135, 180, 225, 270, 333]) { const d = C.dirDeg(a), r = a * Math.PI / 180; check(Math.abs(d[0] - Math.cos(r)) < 1e-9 && Math.abs(d[1] - Math.sin(r)) < 1e-9, `own sine table matches at ${a} degrees`); }
    const hole = holeOf('tern-loop-555', 0), round = C.deserializeCheck ? null : C.revive(JSON.parse(JSON.stringify(C.serialize(hole))));
    check(round && round.g.length === hole.g.length && round.g.every((v, i) => v === hole.g[i]), 'a hole survives a trip through JSON (the cache and the worker)');
  },

  physics() {
    console.log('physics');
    const h = flat(); let last = 0;
    for (let i = 1; i <= 10; i++) { const s = C.sim(h, 2.5, 3.5, 0, i / 10); check(s.res === 'stop', `power ${i / 10}: the ball comes to rest`, s.res); check(s.x > last, `power ${i / 10} rolls further than ${(i - 1) / 10}`, `${s.x.toFixed(2)} <= ${last.toFixed(2)}`); last = s.x; }
    check(last - 2.5 > 40 && last - 2.5 < 70, 'a full putt carries 40 to 70 cells on flat carpet', (last - 2.5).toFixed(1));
    // a rail takes speed: the same putt along a narrow lane into the end wall ends short of where it would go
    const lane = C.emptyHole(14, 5); C.carve(lane, 1, 1, 12, 3); lane.cup = {x: 99, y: 99};
    const b = C.newBall(2.5, 2.5); C.hit(b, 0, 0.6); let hitWall = false, before = 0; const ev = [];
    while (!C.step(lane, b, ev)) { const sp = Math.hypot(b.vx, b.vy); if (ev.some(e => e.type === 'wall') && !hitWall) { hitWall = true; check(sp < before, 'a rail gives back less than it takes', `${sp.toFixed(2)} vs ${before.toFixed(2)}`); } before = sp; }
    check(hitWall, 'a hard putt down a short lane meets the end rail');
    check(playable(lane, b.x, b.y), 'and stays on the carpet');
    // a bumper gives energy back
    const bh = flat(30); bh.bumpers.push({x: 10.5, y: 3.5}); const bb = C.newBall(5.5, 3.5); C.hit(bb, 0, 0.3); const bev = []; let vin = 0;
    while (!C.step(bh, bb, bev)) { if (!bev.length) vin = Math.hypot(bb.vx, bb.vy); else break; }
    check(bev.some(e => e.type === 'bump') && Math.hypot(bb.vx, bb.vy) > vin * 1.05, 'a life-ring bumper throws the ball back faster than it came', `${Math.hypot(bb.vx, bb.vy).toFixed(2)} vs ${vin.toFixed(2)}`);
    // the cup: a slow ball drops, a fast one rides over the lip
    const ch = flat(40); ch.cup = {x: 12.5, y: 3.5};
    let slow = null, fast = null;
    for (let p = 0.02; p <= 1; p += 0.01) { const s = C.sim(ch, 2.5, 3.5, 0, p); if (s.res === 'cup' && slow === null) slow = p; if (slow !== null && s.res !== 'cup' && fast === null) fast = p; }
    check(slow !== null, 'a putt straight at an open cup can drop', String(slow));
    check(fast !== null && fast < 0.6, 'a putt too hard lips out and rolls on', String(fast));
    // water
    const wh = flat(30); for (let y = 1; y <= 5; y++) for (let x = 10; x <= 12; x++) wh.g[y * wh.w + x] = C.WATER;
    check(C.sim(wh, 2.5, 3.5, 0, 0.5).res === 'water', 'a ball rolling into the pool is wet');
    // slope: a ball let go on a slope runs off it, it never rests half way down
    const sh = flat(30); for (let y = 1; y <= 5; y++) for (let x = 8; x <= 12; x++) sh.g[y * sh.w + x] = C.SE;
    const ss = C.sim(sh, 9.5, 3.5, 90, 0.01);
    check(ss.res === 'stop' && ss.x > 12.9, 'a slope carries a resting ball off its low side', `${ss.res} at ${ss.x.toFixed(2)}`);
    // a slope that runs into a rail cannot keep the ball forever
    const st = C.emptyHole(12, 7); C.carve(st, 1, 1, 10, 5); st.cup = {x: 99, y: 99}; for (let y = 1; y <= 5; y++) for (let x = 7; x <= 10; x++) st.g[y * st.w + x] = C.SE;
    const sst = C.sim(st, 8.5, 3.5, 0, 0.05); check(sst.res === 'stop' && sst.t < 10, 'a ball pinned by a slope against a rail is declared at rest', `${sst.res} after ${sst.t.toFixed(1)} s`);
  },

  holes() {
    console.log('holes');
    for (const seed of ['tern-loop-555', 'day-2026-12-17', 'reed-ash-143']) {
      const pars = [];
      for (let i = 0; i < K.HOLES; i++) {
        const h = holeOf(seed, i), tag = `${seed} hole ${i + 1}`;
        pars.push(h.par);
        check(h.par >= 2 && h.par <= 5, `${tag}: par ${h.par} is between 2 and 5`);
        check(h.aces.length >= 1, `${tag}: the judge found a hole-in-one`);
        const [a, p] = h.aces[Math.floor(h.aces.length / 2)], s = C.sim(h, h.tee.x, h.tee.y, a, p, true);
        check(s.res === 'cup', `${tag}: replaying the ace (${a} deg, ${p.toFixed(3)}) drops it`, s.res);
        check(s.path.every(([x, y]) => playable(h, x, y)), `${tag}: the ace's path stays on the course`);
        const bear = C.bearing(h);
        const straight = h.aces.filter(([a]) => { let d = Math.abs(a - bear) % 360; if (d > 180) d = 360 - d; return d <= 2; }).length;
        check(straight <= 3, `${tag}: aiming straight at the cup is not the ace`, `${straight} straight aces`);
        check(!C.clearLine(h, h.tee.x, h.tee.y, h.cup.x, h.cup.y) || straight <= 1, `${tag}: an open line to the cup is never an easy ace`);
        // random putts never leave the course
        const r = C.mulberry32(i + 7); let out = 0;
        for (let k = 0; k < 60; k++) { const sr = C.sim(h, h.tee.x, h.tee.y, r() * 360, r()); if (sr.res !== 'water' && !playable(h, sr.x, sr.y)) out++; }
        check(out === 0, `${tag}: sixty random putts all end on the course`, `${out} ended off it`);
      }
      const first = pars.slice(0, 3).reduce((a, b) => a + b) / 3, lastp = pars.slice(6).reduce((a, b) => a + b) / 3;
      check(first <= lastp, `${seed}: the first three holes are no harder than the last three`, pars.join(' '));
    }
  },

  outline() {
    console.log('outline');
    const h = holeOf('tern-loop-555', 4);
    const loops = C.traceRegion(h, c => c !== C.WALL && c < 8, true);
    check(loops.some(l => l.outer), 'the green has an outer outline');
    let area = 0; for (const {pts} of loops) for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; area += (a[0] * b[1] - b[0] * a[1]) / 2; }
    let cells = 0; for (let i = 0; i < h.g.length; i++) { const v = h.g[i]; if (v !== C.WALL && v < 8) cells++; else if (v >= 8) cells += 0.5; }
    check(Math.abs(area - cells) < 1e-6, 'the outlines enclose exactly the playable cells (banks count half)', `${area} vs ${cells}`);
  },
};

for (const s of suites) { if (!S[s]) { console.log('unknown suite ' + s); process.exit(2); } S[s](); }
console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
