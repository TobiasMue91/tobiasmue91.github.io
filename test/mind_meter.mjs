#!/usr/bin/env node
// Test suite for games/mind_meter.html.
//
// Runs the page's DOM-free <script id="core"> block in Node. The page is eighteen tests sharing one
// 0-100 scale, one save and one profile, so a change to one corner quietly moves another: a scale
// written the wrong way round makes a slower Trail read as better, a best kept with the wrong
// comparison throws away a record, a generator that sometimes builds an unanswerable trial (a
// matrix with two right tiles, a symmetric shape in Rotation, a scramble that is already solved)
// costs a player a life they did not lose. No browser, no server.
//
//   node test/mind_meter.mjs                  # everything
//   node test/mind_meter.mjs scale gens       # named suites only
//   node test/mind_meter.mjs --page=path.html # run against another copy of the page
//
// Suites: scale, save, profile, gens.

import {readFileSync} from 'fs';
import {fileURLToPath} from 'url';
import {dirname, join} from 'path';
import vm from 'vm';

const HERE = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const opt = (name, dflt) => { const a = args.find(x => x.startsWith(`--${name}=`)); return a ? a.split('=')[1] : dflt; };
const PAGE = opt('page', join(HERE, '..', 'games', 'mind_meter.html'));
const ALL = ['scale', 'save', 'profile', 'gens'];
const picked = args.filter(a => !a.startsWith('--'));
const suites = picked.length ? picked : ALL;

let failures = 0, passes = 0;
const fail = (what, detail) => { failures++; console.log(`  FAIL  ${what}${detail ? '\n          ' + detail : ''}`); };
const pass = what => { passes++; if (process.env.VERBOSE) console.log(`  ok    ${what}`); };
const check = (ok, what, detail) => ok ? pass(what) : fail(what, detail);
const section = name => console.log(`\n=== ${name} ===`);

const HTML = readFileSync(PAGE, 'utf8');
const core = HTML.match(/<script id="core">([\s\S]*?)<\/script>/);
if (!core) { console.log('no <script id="core"> block in ' + PAGE); process.exit(1); }
const ctx = vm.createContext({});
vm.runInContext(core[1] + '\nthis.MM = MM;', ctx);
const MM = ctx.MM;
const SEEDS = 400;

if (suites.includes('scale')) {
  section('scale');
  check(MM.TESTS.length === 18, '18 tests');
  check(new Set(MM.TESTS.map(t => t.id)).size === 18, 'test ids are unique');
  MM.DOMAINS.forEach((d, i) => check(MM.TESTS.some(t => t.d === i), `domain ${d.name} has tests`));
  for (const t of MM.TESTS) {
    const xs = t.scale.map(a => a[0]), lo = Math.min(...xs), hi = Math.max(...xs);
    let prev = null, mono = true, inRange = true;
    for (let k = 0; k <= 200; k++) {
      const raw = lo - (hi - lo) * 0.2 + (hi - lo) * 1.4 * k / 200, r = MM.rating(t.id, raw);
      if (r < 0 || r > 100 || !Number.isInteger(r)) inRange = false;
      if (prev != null && (t.lower ? r > prev : r < prev)) mono = false;
      prev = r;
    }
    check(mono, `${t.id}: a better raw score never gives a lower reading`);
    check(inRange, `${t.id}: readings are whole numbers 0-100`);
    const best = t.lower ? lo : hi, worst = t.lower ? hi : lo;
    check(MM.rating(t.id, best) === 100 && MM.rating(t.id, worst) === 0, `${t.id}: scale spans 0 to 100`);
    check(t.scale.some(a => a[1] === 50), `${t.id}: names the raw score that reads as typical (50)`);
    check(MM.better(t.id, t.lower ? 1 : 2, t.lower ? 2 : 1), `${t.id}: better() follows the scale's direction`);
  }
  check(MM.rating('nope', 3) === null && MM.rating('stroop_test', NaN) === null, 'unknown tests and bad scores read as null');
  check(MM.verdict(50) === 'typical' && MM.verdict(40) === 'typical' && MM.verdict(60) === 'typical', '40-60 is typical, as the meter band shows');
  check(MM.verdict(39) === 'below typical' && MM.verdict(61) === 'above typical' && MM.verdict(80) === 'high' && MM.verdict(10) === 'low', 'verdict words follow the bands');
}

if (suites.includes('save')) {
  section('save');
  const s = MM.emptySave();
  let r = MM.record(s, 'trail_making', 30, 1);
  check(r.isBest && r.first, 'first run is a best and a first');
  r = MM.record(s, 'trail_making', 35, 2);
  check(!r.isBest && s.results.trail_making.best === 30, 'a slower Trail does not replace the best (lower is better)');
  r = MM.record(s, 'trail_making', 22, 3);
  check(r.isBest && s.results.trail_making.best === 22, 'a faster Trail is the new best');
  MM.record(s, 'stroop_test', 20, 4); MM.record(s, 'stroop_test', 18, 5);
  check(s.results.stroop_test.best === 20, 'higher is better where the scale says so');
  for (let i = 0; i < 60; i++) MM.record(s, 'math_test', i, i);
  check(s.results.math_test.runs.length === 40 && s.results.math_test.best === 59, 'history keeps the last 40 runs and the best survives trimming');
  const back = MM.normalize(JSON.parse(JSON.stringify(s)));
  check(JSON.stringify(back.results) === JSON.stringify(s.results), 'a saved and reloaded save is identical');
  const junk = MM.normalize({ results: { nope: { best: 3 }, stroop_test: { best: 'x', runs: [{ raw: 'a' }, { raw: 12, t: 1 }] } }, sound: 'yes', theme: 'neon', lastVisit: 'x' });
  check(!junk.results.nope && junk.results.stroop_test.best === 12 && junk.sound === true && junk.theme === null && junk.lastVisit === null, 'junk in the save is dropped, not trusted');
  check(MM.normalize(null).v === 2 && MM.normalize('x').results && Object.keys(MM.normalize(undefined).results).length === 0, 'missing save gives an empty one');

  // the old page's format
  const old = MM.emptySave();
  const scores = { 'Button Mashing': 65, 'Blind Timer Challenge': 420, 'Color Discrimination': 'Level 14', 'Trail Making': 41.2, 'Sound Localization': 12.5, 'Stroop Test': 22 };
  const hist = {
    'Button Mashing': [{ score: 50, scoreNum: 50, timestamp: 10 }, { score: 65, scoreNum: 65, timestamp: 20 }],
    'Color Discrimination': [{ score: 'Level 9', scoreNum: 9, timestamp: 30 }, { score: 'Level 14', scoreNum: 14, timestamp: 40 }],
    'Trail Making': [{ score: 41.2, scoreNum: 41.2, timestamp: 50 }, { score: 55, scoreNum: 55, timestamp: 60 }]
  };
  const n = MM.migrateOld(old, scores, hist);
  check(n === 6, 'every old test with data is migrated', 'migrated ' + n);
  check(Object.keys(MM.OLD_NAMES).length === 18 && Object.values(MM.OLD_NAMES).every(id => MM.BY_ID[id]), 'all 18 old names map to a test');
  check(old.results.button_mashing.best === 6.5 && old.results.button_mashing.runs.length === 2, 'presses in 10 s become taps per second, history kept');
  check(old.results.blind_timer_challenge.best === 0.42, 'milliseconds off become seconds off');
  check(old.results.color_discrimination.best === 14, '"Level 14" strings become numbers');
  check(old.results.trail_making.best === 41.2, 'an old Trail best stays the lower time');
  check(old.results.sound_localization.best > 70 && old.results.sound_localization.best <= 100, 'old pan error becomes a percent right');
  MM.migrateOld(old, scores, hist);
  check(old.results.button_mashing.runs.length === 2, 'migrating twice does not duplicate history');
  check(MM.migrateOld(MM.emptySave(), null, null) === 0, 'nothing to migrate is fine');
}

if (suites.includes('profile')) {
  section('profile');
  const s = MM.emptySave();
  let p = MM.profile(s);
  check(p.index === null && p.done === 0 && p.domains.every(d => d.rating === null), 'empty save has no index');
  check(MM.nextUp(s) === 'button_mashing', 'a new player starts with the first test');
  MM.record(s, 'button_mashing', 6, 1); // reads 50
  MM.record(s, 'stroop_test', 32, 1);   // reads 95
  p = MM.profile(s);
  check(p.domains[0].rating === 50 && p.domains[1].rating === 95 && p.index === 73, 'domain readings average their tests, index averages measured domains', JSON.stringify(p.domains));
  const nx = MM.nextUp(s);
  check(MM.BY_ID[nx].d >= 2 && p.tests[nx] == null, 'next up is untried and in a domain with nothing measured', nx);
  const full = MM.emptySave();
  MM.TESTS.forEach((t, i) => MM.record(full, t.id, t.scale[2][0], 1));
  MM.record(full, 'math_test', 0, 2); // still best is the earlier one
  const low = MM.emptySave(); MM.TESTS.forEach(t => MM.record(low, t.id, t.scale[2][0], 1));
  low.results.synonym_matching.best = 1;
  check(MM.nextUp(low) === 'synonym_matching', 'with everything tried, next up is the lowest reading');
}

if (suites.includes('gens')) {
  section('gens');
  const G = MM.GEN;
  let bad = [];
  // matrices: exactly one option fits, and it fits every rule
  for (let seed = 1; seed <= SEEDS; seed++) for (const level of [0, 3, 6, 10, 15]) {
    const m = G.matrix(MM.rng(seed), level), keys = m.options.map(o => [o.s, o.c, o.n, o.f].join());
    if (new Set(keys).size !== m.options.length) bad.push(`dup options seed ${seed} L${level}`);
    if (m.options.length !== 6 || m.options[m.correct] !== m.answer) bad.push(`answer missing seed ${seed}`);
    // each attribute of the answer follows from row 3's two shown cells by the rule
    for (const a of ['s', 'c', 'n', 'f']) {
      const ru = m.rules[a], row = [m.cells[6][a], m.cells[7][a]];
      let want = null;
      if (ru.kind === 'const' || ru.kind === 'row') want = row[0];
      else if (ru.kind === 'prog') want = ru.vals[2];
      else want = ru.vals.find(v => !row.includes(v));
      if (m.answer[a] !== want) bad.push(`rule ${ru.kind} broken for ${a} seed ${seed}`);
      if (ru.kind === 'latin') for (let r = 0; r < 2; r++) { const vs = [0, 1, 2].map(c => m.cells[r * 3 + c][a]); if (new Set(vs).size !== 3) bad.push(`latin row ${r} repeats seed ${seed}`); }
    }
  }
  check(!bad.length, 'matrices: one right tile, six distinct options, every rule holds', bad.slice(0, 3).join('; '));

  bad = [];
  for (let seed = 1; seed <= SEEDS; seed++) for (const n of [0, 4, 9, 20]) {
    const q = G.sequence(MM.rng(seed), n), t = q.shown.concat([q.answer]);
    if (!t.every(Number.isInteger) || q.answer < 0 || q.answer > 99999) bad.push(`${q.kind} seed ${seed}: ${t}`);
    if (q.shown.length !== 5) bad.push('length');
    if (q.kind === 'arith' && t[5] - t[4] !== t[1] - t[0]) bad.push('arith');
    if (q.kind === 'fib' && t[5] !== t[4] + t[3]) bad.push('fib');
  }
  check(!bad.length, 'sequences: whole, non-negative, the shown rule gives the answer', bad.slice(0, 3).join('; '));

  bad = [];
  for (let seed = 1; seed <= SEEDS; seed++) for (const n of [0, 5, 12, 30]) {
    const q = G.math(MM.rng(seed), n), [a, op, b] = q.text.split(' '), A = +a, B = +b;
    const v = op === '+' ? A + B : op === '-' ? A - B : op === '×' ? A * B : A / B;
    if (v !== q.answer || !Number.isInteger(v) || v < 0) bad.push(q.text + ' = ' + q.answer);
  }
  check(!bad.length, 'arithmetic: answers are right, whole and not negative', bad.slice(0, 3).join('; '));

  bad = [];
  const R = G._rot;
  for (let seed = 1; seed <= SEEDS; seed++) for (const n of [0, 8, 20, 40]) {
    const q = G.rotation(MM.rng(seed), n);
    if (!R.isChiral(q.cells)) bad.push('symmetric shape seed ' + seed);
    if (new Set(q.cells.map(c => c.join())).size !== q.cells.length) bad.push('overlapping cells');
    if (q.a1 === q.a2) bad.push('same angle');
  }
  check(!bad.length, 'rotation: shapes have no mirror symmetry, so "same" and "mirrored" never coincide', bad.slice(0, 3).join('; '));
  check(R.isChiral([[0, 0], [1, 0], [2, 0], [2, 1]]) && !R.isChiral([[0, 0], [1, 0], [2, 0], [1, 1]]), 'chirality check: L is chiral, T is not');

  bad = [];
  for (let seed = 1; seed <= SEEDS; seed++) for (const lv of [0, 4, 10]) {
    const q = G.count(MM.rng(seed), lv), real = q.items.filter(i => i.s === q.target.s && i.c === q.target.c).length;
    if (real !== q.answer || !q.options.includes(q.answer) || new Set(q.options).size !== 4 || q.options.some(o => o < 1)) bad.push('seed ' + seed);
  }
  check(!bad.length, 'count: the answer is the real count and among four distinct options', bad.slice(0, 3).join('; '));

  bad = [];
  for (let seed = 1; seed <= SEEDS; seed++) {
    const used = {}, q = G.synonym(MM.rng(seed), seed % 12, used);
    const pair = MM.SYN.find(p => p.includes(q.word) && p.includes(q.answer));
    if (!pair || new Set(q.options).size !== 4 || !q.options.includes(q.answer) || q.options.includes(q.word)) bad.push(q.word);
  }
  check(!bad.length, 'synonyms: the answer is the pair, four distinct options, the word itself is never an option', bad.slice(0, 3).join('; '));
  const allSyn = MM.SYN.flat(); check(new Set(allSyn).size === allSyn.length, 'no word appears in two synonym pairs');

  bad = [];
  for (let seed = 1; seed <= SEEDS; seed++) for (const solved of [0, 3, 8, 14]) {
    const q = G.scramble(MM.rng(seed), solved, {});
    if (q.letters.slice().sort().join('') !== q.word.split('').sort().join('') || (q.letters.join('') === q.word && new Set(q.word).size > 1)) bad.push(q.word);
  }
  check(!bad.length, 'scramble: tiles are the word\'s letters and never already in order', bad.slice(0, 3).join('; '));

  bad = [];
  for (let seed = 1; seed <= SEEDS; seed++) for (const lv of [0, 10, 30]) {
    const q = G.shade(MM.rng(seed), lv);
    if (q.idx < 0 || q.idx >= q.n * q.n || q.odd[2] === q.base[2] || q.odd[2] < 5 || q.odd[2] > 95) bad.push('seed ' + seed);
    const f = G.flash(MM.rng(seed), lv);
    if (f.pts.length !== f.count || f.ms < 90) bad.push('flash seed ' + seed);
    const face = G.face(MM.rng(seed), lv);
    if (!face.options.includes(face.emotion) || new Set(face.options).size !== 4) bad.push('face seed ' + seed);
  }
  check(!bad.length, 'shade, flash and faces build answerable trials', bad.slice(0, 3).join('; '));
  check(G.shade(MM.rng(1), 0).gap > G.shade(MM.rng(1), 20).gap, 'shade gets harder with level');

  let inc = 0, N = 4000; const r = MM.rng(7);
  for (let i = 0; i < N; i++) { const q = G.stroop(r, 4); if (q.word !== q.ink) inc++; }
  check(inc / N > 0.7 && inc / N < 0.8, 'stroop: about three in four words are in a clashing ink', (inc / N).toFixed(3));
  let hist = [], match = 0; const r2 = MM.rng(9);
  for (let i = 0; i < 3000; i++) { const c = G.nbackNext(r2, hist, 2); if (hist.length >= 2 && c === hist[hist.length - 2]) match++; hist.push(c); }
  check(match / 3000 > 0.27 && match / 3000 < 0.4, 'n-back: about a third of letters match', (match / 3000).toFixed(3));
  const pts = G.scatter(MM.rng(3), 16, 0.2, 0.09);
  let minD = 9; for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) minD = Math.min(minD, Math.hypot(pts[i].x - pts[j].x, pts[i].y - pts[j].y));
  check(pts.length === 16 && minD > 0.15, 'trail nodes are spread out enough to tap', minD.toFixed(3));
  const a = G.matrix(MM.rng(42), 5), b = G.matrix(MM.rng(42), 5);
  check(JSON.stringify(a) === JSON.stringify(b), 'the same seed builds the same trial');
}

console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
