#!/usr/bin/env node
// Test suite for tools/workout_rep_counter.html (Workout Rep Counter).
//
// Runs the page's DOM-free <script id="core"> block in Node. The page promises a count a person can trust
// without counting along, so this checks the rules that decide the number, not the drawing of it:
//   session  - +1 / -1 / set-to-N / finish set / rest / complete: totals are derived, never drift; "target"
//              fires once on the way up; an empty set is not logged; per-exercise set numbers.
//   parse    - what people type into the settings: stray words, spaces, decimal comma, "1:30", "1,5 min",
//              thousands separators, empty, negative, huge, non-ASCII digits and letters.
//   voice    - spoken commands from Web Speech transcripts, interim and final: number words to 999, "next set"
//              finishing one set (not two), repeated words each counting, homophones ("to", "for") ignored
//              mid-sentence, numbers waiting until they are complete.
//   camera   - joint angles against hand-computed geometry, the hysteresis tracker (no reps while still,
//              none from lost frames, none before the start position is seen), thresholds per sensitivity.
//   export   - the copied summary and the CSV (quoting, formula injection, grouping).
//   saves    - settings() and session() repair whatever localStorage hands back.
//
//   node test/workout_rep_counter.mjs              # everything
//   node test/workout_rep_counter.mjs voice camera # named suites only
//
// Plain Node, no browser or server.

import {readFileSync} from 'fs';
import {fileURLToPath} from 'url';
import {dirname, join} from 'path';
import vm from 'vm';

const HERE = dirname(fileURLToPath(import.meta.url));
const PAGE = process.env.PAGE || join(HERE, '..', 'tools', 'workout_rep_counter.html');
const ALL = ['session', 'parse', 'voice', 'camera', 'export', 'saves'];
const picked = process.argv.slice(2).filter(a => !a.startsWith('--'));
const suites = picked.length ? picked : ALL;

let failures = 0, passes = 0;
const check = (ok, what, detail) => { if (ok) passes++; else { failures++; console.log(`  FAIL  ${what}${detail ? '\n          ' + detail : ''}`); } };
const eq = (got, want, what) => check(JSON.stringify(got) === JSON.stringify(want), what, `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
const near = (got, want, tol, what) => check(Math.abs(got - want) <= tol, what, `got ${got}, want ${want} ±${tol}`);
const section = name => console.log(`\n=== ${name} ===`);

const html = readFileSync(PAGE, 'utf8');
const src = html.match(/<script id="core">([\s\S]*?)<\/script>/)[1];
const ctx = {module: {exports: {}}};
vm.runInNewContext(src, ctx);
const C = ctx.module.exports;
const J = x => JSON.parse(JSON.stringify(x));

if (suites.includes('session')) {
  section('session');
  const st = C.settings({target: 3, sets: 2, rest: 60});
  let s = C.newSession(), r, t = 1000;
  r = C.sub(s, st, t); eq(r.s.reps, 0, '-1 at zero stays zero'); eq(J(r.ev), [], '-1 at zero: no event');
  r = C.add(s, st, t); s = r.s; eq(s.reps, 1, '+1'); eq(s.startedAt, 1000, 'clock starts at first rep');
  r = C.add(s, st, 2000); s = r.s; eq(J(r.ev), ['up'], 'rep 2: no target');
  r = C.add(s, st, 3000); s = r.s; eq(J(r.ev), ['target', 'up'], 'rep 3 reaches target');
  r = C.add(s, st, 3500); s = r.s; eq(J(r.ev), ['up'], 'rep 4 past target: no second chime');
  r = C.setCount(s, 2, st, 3600); r = C.add(r.s, st, 3700); eq(J(r.ev), ['target', 'up'], 'back to 3 from 2 chimes again');
  r = C.setCount(s, 1, st, 4000); eq(J(r.ev), ['down'], 'set count down past target: no chime');
  eq(C.totalReps(r.s), 1, 'total follows a lowered count (old page kept 10)');
  r = C.setCount(C.newSession(), 15, st, 1); eq(J(r.ev), ['target', 'up'], 'jump to 15 fires target once');
  eq(C.totalReps(r.s), 15, 'jump to 15: total 15');
  r = C.finish(C.newSession(), st, 1); eq(J(r.ev), ['empty'], 'finish at 0 reps refuses'); eq(r.s.log.length, 0, 'nothing logged');
  // full workout: 2 sets of squats
  s = C.add(C.newSession(), st, 1000, 3).s;
  r = C.finish(s, st, 10000); s = r.s;
  eq(J(r.ev), ['finish', 'rest'], 'set 1 -> rest'); eq(s.reps, 0, 'count back to 0'); eq(s.log.length, 1, 'one set logged');
  eq(C.phase(s, st, 10001), 'rest', 'phase rest'); near(C.restLeft(s, 10000), 60, 1e-9, '60 s rest');
  s = C.extendRest(s, 30, 15000); near(C.restLeft(s, 15000), 85, 1e-9, '+30 s at 55 left -> 85 (old page: 54 a second later)');
  near(C.restLeft(s, 16000), 84, 1e-9, '+30 s lasts');
  eq(C.phase(s, st, 10000 + 90001), 'count', 'rest over -> count');
  s = C.endRest(s); eq(s.restEnds, 0, 'skip clears rest');
  s = C.add(s, st, 100000, 2).s; r = C.finish(s, st, 110000); s = r.s;
  eq(J(r.ev), ['finish', 'complete'], 'last set -> complete, no rest'); eq(C.phase(s, st, 110001), 'done', 'phase done');
  eq(C.setsDone(s, 'Squats'), 2, 'two squat sets');
  const more = C.oneMore(s, st); eq(C.phase(more, st, 110001), 'count', 'one more set -> counting');
  r = C.finish(C.add(more, st, 110002).s, st, 110003); eq(J(r.ev), ['finish', 'complete'], 'extra set logs and completes again');
  eq(C.phase(r.s, st, 110004), 'done', 'done after the extra set'); eq(C.setsDone(r.s, 'Squats'), 3, 'three squat sets');
  eq(C.totalReps(s), 5, 'total 5');
  const st2 = C.settings({target: 3, sets: 2, rest: 60, exercise: 'pushups'});
  eq(C.phase(s, st2, 110001), 'count', 'new exercise starts at set 1');
  s = C.add(s, st2, 120000).s; eq(C.phase(s, st, 120001), 'count', 'reps in hand -> counting, even after the sets are done');
  const st0 = C.settings({rest: 0, sets: 5});
  r = C.finish(C.add(C.newSession(), st0, 1).s, st0, 2); eq(J(r.ev), ['finish'], 'rest 0: no rest');
  // custom names
  const sc = C.settings({exercise: 'custom', customName: '  Pull-ups '});
  eq(C.exerciseName(sc), 'Pull-ups', 'custom name trimmed');
  eq(C.exerciseName(C.settings({exercise: 'custom'})), 'Custom', 'unnamed custom');
  // immutability
  const s0 = C.newSession(); C.add(s0, st, 1); eq(s0.reps, 0, 'add does not mutate');
  // clock
  eq(C.clock(0), '0:00', 'clock 0'); eq(C.clock(59999), '0:59', 'clock 59.999 s'); eq(C.clock(61000), '1:01', 'clock 61 s');
  eq(C.clock(3600000), '1:00:00', 'clock 1 h'); eq(C.clock(3725000), '1:02:05', 'clock 1:02:05'); eq(C.clock(-5), '0:00', 'negative clock');
  const es = {startedAt: 1000, lastAt: 61000, restEnds: 0};
  eq(C.elapsed(es, 62000), 61000, 'elapsed runs'); eq(C.elapsed(es, 61000 + 600001), 60000, 'idle 10 min freezes at last action');
  eq(C.elapsed(C.newSession(), 5000), 0, 'no reps, no time');
  // huge
  s = C.setCount(C.newSession(), 1e9, st, 1).s; eq(s.reps, 99999, 'count capped at 99999');
  s = C.newSession(); for (let i = 0; i < 1000; i++) s = C.finish(C.add(s, C.settings({sets: 50, rest: 0}), i).s, C.settings({sets: 2000, rest: 0}), i).s;
  eq(C.totalReps(s), 1000, '1000 sets: total exact');
}

if (suites.includes('parse')) {
  section('parse');
  const W = (t, a = 1, b = 999) => { const r = C.parseWhole(t, a, b); return r.ok ? r.value : 'ERR'; };
  const cases = [['12', 12], [' 12 ', 12], ['12 reps', 12], ['reps: 12', 12], ['12.0', 12], ['12,0', 12], ['012', 12],
    [' 12 ', 12], ['999', 999], ['1', 1], ['0', 'ERR'], ['-5', 'ERR'], ['−5', 'ERR'], ['1000', 'ERR'], ['1,000', 'ERR'],
    ['12.5', 'ERR'], ['12,5', 'ERR'], ['', 'ERR'], ['   ', 'ERR'], ['abc', 'ERR'], ['1e3', 'ERR'], ['12abc34', 'ERR'], ['١٢', 'ERR'], ['zwölf', 'ERR']];
  for (const [t, want] of cases) eq(W(t), want, `whole ${JSON.stringify(t)}`);
  eq(W('1 000', 1, 5000), 1000, 'thousands with space'); eq(W('1.000', 1, 5000), 1000, 'thousands with dot');
  check(/no decimals/.test(C.parseWhole('12,5', 1, 999).error), 'decimal error says no decimals');
  check(/1 to 999/.test(C.parseWhole('0', 1, 999).error), 'range error names the range');
  check(/Too large/.test(C.parseWhole('1000', 1, 999).error), 'too large says so');
  const D = (t, a = 0, b = 1800, step = 1) => { const r = C.parseDuration(t, a, b, step); return r.ok ? r.value : 'ERR'; };
  const dcases = [['90', 90], ['90s', 90], ['90 s', 90], ['90 sec', 90], ['90 seconds', 90], ['1:30', 90], ['01:30', 90], ['0:45', 45],
    ['1m30s', 90], ['1m 30s', 90], ['1 min 30', 90], ['1 min 30 s', 90], ['1.5 min', 90], ['1,5 min', 90], ['2 minutes', 120], ['2m', 120],
    ['0', 0], ['0:00', 0], [' 60 ', 60], ['30:00', 1800], ['30:01', 'ERR'], ['-10', 'ERR'], ['-1:00', 'ERR'], ['', 'ERR'], ['abc', 'ERR'], ['1:75', 90 + 45],
    ['60.4', 60], ['60,6', 61]];
  for (const [t, want] of dcases) eq(D(t), want, `duration ${JSON.stringify(t)}`);
  const I = t => { const r = C.parseDuration(t, 0.5, 30, 0.5); return r.ok ? r.value : 'ERR'; };
  eq([I('3'), I('1,5'), I('1.5 s'), I('0.5'), I('0.2'), I('0.3'), I('31'), I('2.74')], [3, 1.5, 1.5, 0.5, 'ERR', 0.5, 'ERR', 2.5], 'cadence in 0.5 s steps');
  eq(C.fmtSec(90), '1:30 min', 'fmtSec 90'); eq(C.fmtSec(60), '1 min', 'fmtSec 60'); eq(C.fmtSec(45), '45 s', 'fmtSec 45'); eq(C.fmtSec(1.5), '1.5 s', 'fmtSec 1.5');
}

if (suites.includes('voice')) {
  section('voice');
  const run = (text, fin = true, from = 0) => J(C.voiceStep(C.words(text), from, fin));
  const acts = (text, fin = true) => run(text, fin).actions.map(a => a.type + (a.value !== undefined ? ':' + a.value : '')).join(' ');
  eq(acts('count'), 'add', 'count'); eq(acts('rep rep rep'), 'add add add', 'repeated words each count (old page dropped repeats)');
  eq(acts('Rep.'), 'add', 'punctuation and case');
  eq(acts('next set'), 'finish', '"next set" finishes ONE set (old page: two)');
  eq(acts('done'), 'finish', 'done'); eq(acts('set'), 'finish', 'set alone'); eq(acts('reset'), 'reset', 'reset');
  eq(acts('undo'), 'undo', 'undo'); eq(acts('skip'), 'skip', 'skip rest'); eq(acts('minus'), 'sub', 'minus');
  eq(acts('twelve'), 'count:12', 'twelve'); eq(acts('16'), 'count:16', 'digits 16'); eq(acts('sixteen'), 'count:16', 'sixteen (old page ignored 16-19)');
  eq(acts('twenty one'), 'count:21', 'twenty one'); eq(acts('twenty-one'), 'count:21', 'twenty-one'); eq(acts('ninety nine'), 'count:99', '99');
  eq(acts('one hundred'), 'count:100', 'one hundred'); eq(acts('one hundred and five'), 'count:105', 'one hundred and five');
  eq(acts('two hundred twelve'), 'count:212', '212'); eq(acts('100'), 'count:100', '100 (old page ignored)');
  eq(acts('zero'), 'count:0', 'zero sets 0'); eq(acts('0'), 'count:0', 'digit 0');
  eq(acts('one'), 'count:1', 'one sets 1'); eq(acts('one two three four'), 'count:1 count:2 count:3 count:4', 'counting aloud');
  eq(acts('eleven twelve'), 'count:11 count:12', 'eleven twelve stay apart');
  eq(acts('twenty twelve'), 'count:20 count:12', 'twenty twelve stay apart');
  eq(acts('set twelve'), 'count:12', 'set twelve'); eq(acts('5000'), 'count:999', 'huge number capped');
  eq(acts('to'), 'count:2', 'lone "to" heard for "two"'); eq(acts('go to the gym'), 'add', 'mid-sentence "to" is no number');
  eq(acts('for'), 'count:4', 'lone "for"');
  eq(acts('hello world'), '', 'chatter ignored'); eq(acts(''), '', 'empty'); eq(acts('   '), '', 'whitespace');
  eq(acts('wiederholung'), '', 'other language ignored');
  // interim: numbers wait, commands do not
  eq(run('twenty', false), {actions: [], next: 0}, 'interim "twenty" waits');
  eq(run('twenty one', true), {actions: [{type: 'count', value: 21}], next: 2}, 'final "twenty one"');
  eq(run('count', false), {actions: [{type: 'add'}], next: 1}, 'interim "count" acts at once');
  eq(run('count count', false, 1), {actions: [{type: 'add'}], next: 2}, 'only new words act');
  eq(run('next', false), {actions: [{type: 'finish'}], next: 1}, 'interim next');
  eq(run('next set', true, 1), {actions: [], next: 2}, '"set" after an acted "next"... ');
  eq(run('set', false), {actions: [], next: 0}, 'interim lone "set" waits (may be "set twelve")');
  eq(run('twelve rep', false), {actions: [{type: 'count', value: 12}, {type: 'add'}], next: 2}, 'number followed by a word is complete');
}

if (suites.includes('camera')) {
  section('camera');
  const P = (x, y, v = 0.9) => ({x, y, visibility: v});
  near(C.angleAt(P(0, 0), P(1, 0), P(1, 1), 1, 1), 90, 1e-9, 'right angle');
  near(C.angleAt(P(0, 0), P(1, 0), P(2, 0), 1, 1), 180, 1e-9, 'straight');
  near(C.angleAt(P(0, 0), P(1, 0), P(1 + Math.cos(Math.PI / 3), Math.sin(Math.PI / 3)), 1, 1), 120, 1e-9, '120 degrees');
  // normalised coordinates on a 640x480 frame: the angle must be taken in pixels
  near(C.angleAt(P(0, 0.5), P(0.5, 0.5), P(0.5, 0.5 + 0.5 * 640 / 480), 640, 480), 90, 1e-9, 'aspect corrected');
  check(Number.isNaN(C.angleAt(P(0, 0), P(0, 0), P(1, 1), 1, 1)), 'zero-length limb -> NaN');
  // a squatter: hip, knee, ankle at a given knee angle (left side), right side unseen
  // a squatter seen from the side: the shin points straight down from the knee, the thigh at `deg` from it
  const squat = (deg, vis = 0.9) => {
    const lm = Array.from({length: 33}, () => P(0.5, 0.5, 0.1)), a = deg * Math.PI / 180;
    lm[25] = P(0.5, 0.6, vis); lm[27] = P(0.5, 0.9, vis); lm[23] = P(0.5 + 0.3 * Math.sin(a), 0.6 + 0.3 * Math.cos(a), vis);
    return lm;
  };
  const SQ = C.exercise('squats').cam;
  for (const d of [175, 150, 120, 90, 70]) near(C.poseMetric(SQ, squat(d), 1, 1).value, d, 1e-6, `knee angle ${d}`);
  eq(C.poseMetric(SQ, squat(90, 0.2), 1, 1).value, null, 'low visibility -> no reading');
  eq(C.poseMetric(SQ, squat(90, 0.2), 1, 1).why, 'parts', '... and says which parts');
  eq(C.poseMetric(SQ, [], 1, 1).why, 'nobody', 'empty frame -> nobody');
  eq(C.poseMetric(null, squat(90), 1, 1).why, 'nobody', 'no camera rule (plank) -> nothing');
  // torso tilt for burpees
  const torso = (deg) => { const lm = Array.from({length: 33}, () => P(0.5, 0.5, 0.1)); const a = deg * Math.PI / 180;
    lm[23] = lm[24] = P(0.5, 0.6); lm[11] = lm[12] = P(0.5 + 0.3 * Math.sin(a), 0.6 - 0.3 * Math.cos(a)); return lm; };
  for (const d of [0, 30, 60, 90]) near(C.poseMetric(C.exercise('burpees').cam, torso(d), 1, 1).value, d, 1e-6, `torso ${d}`);
  // thresholds
  for (const e of C.EXERCISES.filter(e => e.cam)) for (let s = 1; s <= 10; s++) {
    const th = C.thresholds(e.cam, s); check(Math.abs(th.rest - th.work) >= 20, `${e.id} s${s}: thresholds ${th.work}/${th.rest} keep a 20-degree gap`);
  }
  eq(J(C.thresholds(SQ, 5)), {work: 105, rest: 155, dir: 'down'}, 'squat s5');
  check(C.thresholds(SQ, 10).work > C.thresholds(SQ, 1).work, 'higher sensitivity accepts shallower squats');
  // the tracker: feed angle sequences at 30 fps
  const feed = (vals, s = 5, cam = SQ) => { let tr = C.newTracker(), n = 0; const th = C.thresholds(cam, s);
    vals.forEach((v, i) => { const r = C.track(tr, v, i * 33, th); tr = r.tr; if (r.rep) n++; }); return n; };
  const cycle = (top, bottom, frames = 30) => Array.from({length: frames}, (_, i) => bottom + (top - bottom) * (0.5 + 0.5 * Math.cos(2 * Math.PI * i / frames)));
  const reps = k => [].concat(...Array.from({length: k}, () => cycle(170, 80)));
  eq(feed(reps(10)), 10, '10 full squats -> 10');
  eq(feed(Array(300).fill(130)), 0, 'standing half-way for 10 s -> 0 (old page counted one every 400 ms)');
  eq(feed(Array(300).fill(170)), 0, 'standing still -> 0');
  eq(feed([].concat(Array(30).fill(170), Array(30).fill(80), Array(30).fill(null))), 0, 'losing sight at the bottom -> no rep (old page added one)');
  eq(feed([].concat(Array(30).fill(80), Array(30).fill(170))), 0, 'starting in the squat: first rise is not a rep');
  eq(feed([].concat(cycle(170, 80), Array(20).fill(null), cycle(170, 80))), 2, 'gaps between reps change nothing');
  eq(feed([].concat(...Array.from({length: 10}, () => cycle(170, 125)))), 0, 'quarter squats at s5 -> 0');
  eq(feed([].concat(...Array.from({length: 10}, () => cycle(170, 125))), 10), 10, 'quarter squats at s10 -> 10');
  const noisy = reps(10).map((v, i) => v + 6 * Math.sin(i * 2.7));
  eq(feed(noisy), 10, '10 squats with ±6 degrees jitter -> 10');
  eq(feed([].concat(Array(10).fill(170), [80], Array(10).fill(170))), 0, 'one-frame glitch -> no rep');
  eq(feed([].concat(...Array.from({length: 20}, () => cycle(170, 80, 12)), Array(5).fill(170))), 20, 'fast reps (0.4 s each) still count');
  // jumping jacks go up
  const JJ = C.exercise('jumpingjacks').cam;
  eq(feed([].concat(...Array.from({length: 8}, () => cycle(20, 170))), 5, JJ), 8, '8 jumping jacks');
  eq(feed(Array(100).fill(90), 5, JJ), 0, 'arms held out -> 0');
}

if (suites.includes('export')) {
  section('export');
  const st = n => C.settings({exercise: n, sets: 9, rest: 0});
  let s = C.newSession(); const t0 = new Date(2026, 11, 12, 18, 4).getTime();
  const log = (ex, reps, t) => { s = C.finish(C.setCount(s, reps, st(ex), t).s, st(ex), t).s; };
  log('squats', 12, t0); log('squats', 12, t0 + 120000); log('squats', 10, t0 + 240000); log('pushups', 20, t0 + 400000); log('squats', 8, t0 + 552000);
  const sum = C.summary(s, t0 + 552000);
  eq(sum.split('\n'), ['Workout 2026-12-12 18:04', 'Squats: 12, 12, 10 (34 reps)', 'Push-ups: 20 (20 reps)', 'Squats: 8 (8 reps)', 'Total: 62 reps in 5 sets · 9:12'], 'summary');
  let s2 = C.newSession(); for (let i = 0; i < 4; i++) s2 = C.finish(C.setCount(s2, 12, st('squats'), t0 + i).s, st('squats'), t0 + i).s;
  eq(C.summary(s2, t0 + 3).split('\n')[1], 'Squats: 4 × 12 (48 reps)', 'equal sets collapse to 4 x 12');
  eq(C.summary(C.newSession(), 0), '', 'empty summary');
  const csv = C.csv(s).split('\r\n');
  eq(csv[0], 'set,exercise,set_of_exercise,reps,time', 'csv header'); eq(csv[1], '1,Squats,1,12,2026-12-12 18:04', 'csv row');
  eq(csv[4], '4,Push-ups,1,20,2026-12-12 18:10', 'csv per-exercise set number'); eq(csv[5], '5,Squats,4,8,2026-12-12 18:13', 'squats resume at 4');
  let s3 = C.newSession(); const odd = C.settings({exercise: 'custom', customName: '=HYPERLINK("x"), "curls"', rest: 0});
  s3 = C.finish(C.add(s3, odd, 1).s, odd, 1).s;
  eq(C.csv(s3).split('\r\n')[1], `1,"'=HYPERLINK(""x""), ""curls""",1,1,${C.stamp(1)}`, 'csv quotes and defuses formulas');
  const uni = C.settings({exercise: 'custom', customName: 'Klimmzüge 💪', rest: 0});
  eq(C.summary(C.finish(C.add(C.newSession(), uni, 1).s, uni, 1).s, 1).split('\n')[1], 'Klimmzüge 💪: 1 (1 reps)', 'non-ASCII names kept');
}

if (suites.includes('saves')) {
  section('saves');
  eq(J(C.settings(null)), J(C.DEFAULTS), 'nothing saved -> defaults');
  eq(C.settings({target: '20'}).target, 12, 'wrong type ignored');
  eq(C.settings({target: 0}).target, 1, 'target clamped up'); eq(C.settings({target: 5000}).target, 999, 'target clamped down');
  eq(C.settings({sets: -3}).sets, 1, 'negative sets'); eq(C.settings({rest: 1e9}).rest, 1800, 'huge rest');
  eq(C.settings({interval: 2.74}).interval, 2.5, 'interval to 0.5 s'); eq(C.settings({interval: 0}).interval, 3, 'interval 0 -> default');
  eq(C.settings({exercise: 'yoga'}).exercise, 'squats', 'unknown exercise'); eq(C.settings({mode: 'telepathy'}).mode, 'tap', 'unknown mode');
  eq(C.settings({target: NaN}).target, 1, 'NaN target');
  eq(J(C.session('garbage')), J(C.newSession()), 'garbage session');
  const s = C.session({reps: '7', log: [{name: 'Squats', reps: 12, at: 5}, {name: 'x', reps: 0}, null, {reps: 3}], startedAt: 5});
  eq(s.reps, 7, 'reps restored'); eq(s.log.length, 1, 'bad log rows dropped'); eq(s.startedAt, 5, 'start restored');
}

console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
