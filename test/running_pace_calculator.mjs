#!/usr/bin/env node
// Test suite for tools/running_pace_calculator.html (Running Pace Calculator).
//
// Runs the page's DOM-free <script id="core"> block in Node. Expected values come from the definitions, worked out
// independently (Python, by hand), not from the page: 1 mile = 1609.344 m exactly, marathon 42.195 km, half 21.0975 km,
// Riegel's T2 = T1 * (D2/D1)^1.06. It also covers what runners type (race names, decimal commas, units, h:mm read
// from "3:30" for a marathon, speeds), the inputs that break tools, and the promise that splits add up to the finish.
//
//   node test/running_pace_calculator.mjs           # everything
//   node test/running_pace_calculator.mjs parse     # named suites only
//
// Suites: solve, parse, edges, splits, predict.

import {readFileSync} from 'fs';
import {fileURLToPath} from 'url';
import {dirname, join} from 'path';
import vm from 'vm';

const HERE = dirname(fileURLToPath(import.meta.url));
const html = readFileSync(join(HERE, '..', 'tools', 'running_pace_calculator.html'), 'utf8');
const src = html.match(/<script id="core">([\s\S]*?)<\/script>/)[1];
const ctx = {module: {exports: {}}};
vm.runInNewContext(src, ctx);
const P = ctx.module.exports;

const ALL = ['solve', 'parse', 'edges', 'splits', 'predict'];
const picked = process.argv.slice(2).filter(a => !a.startsWith('--'));
let fails = 0, passes = 0;
const check = (ok, what, detail) => { if (ok) passes++; else { fails++; console.log(`  FAIL  ${what}${detail ? '\n          ' + detail : ''}`); } };
const eq = (got, want, what) => check(JSON.stringify(got) === JSON.stringify(want), what, `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
const near = (got, want, tol, what) => check(Math.abs(got - want) <= tol, what, `got ${got}, want ${want} ±${tol}`);
const run = s => P.compute(Object.assign({find: 'pace', unit: 'km', dist: '', time: '', pace: ''}, s));
const F = P.fmt;

const suites = {
  solve() {
    let r = run({dist: 'marathon', time: '3:30:00'});
    eq([F(r.paceKm), F(r.paceMi), r.kmh.toFixed(2), r.mph.toFixed(2)], ['4:59', '8:01', '12.06', '7.49'], 'marathon 3:30:00');
    r = run({dist: '5', time: '25:00'}); eq([F(r.paceKm), F(r.paceMi)], ['5:00', '8:03'], '5 km in 25:00');
    r = run({dist: '10 mi', time: '1:20:00'}); eq([F(r.paceKm), F(r.paceMi)], ['4:58', '8:00'], '10 mi in 1:20:00');
    r = run({dist: '10', time: '1:20:00', unit: 'mi'}); eq(F(r.paceMi), '8:00', 'bare 10 in miles mode');
    r = run({find: 'time', dist: 'half', pace: '5:00'}); eq(F(r.s), '1:45:29', 'half at 5:00/km = 6329.25 s');
    r = run({find: 'time', dist: '42.195', pace: '4:58'}); eq(F(r.s), '3:29:34', 'marathon at 4:58/km');
    r = run({find: 'time', dist: '5 km', pace: '5:00 /mi'}); eq(F(r.s), '15:32', '5 km at 5:00/mi = 932.06 s');
    r = run({find: 'distance', time: '1:00:00', pace: '5:00'}); near(r.m, 12000, 1e-6, '1 h at 5:00/km'); eq(r.nearest.label, '10K', 'nearest race to 12 km');
    r = run({find: 'distance', time: '1:00:00', pace: '8:00', unit: 'mi'}); near(r.m, 7.5 * 1609.344, 1e-6, '1 h at 8:00/mi');
    r = run({find: 'distance', time: '30:00', pace: '12 km/h'}); near(r.m, 6000, 1e-6, 'speed as pace');
    r = run({find: 'distance', time: '1h', pace: '7.5 mph'}); near(r.m, 7.5 * 1609.344, 1e-6, 'mph');
    r = run({dist: '800 m', time: '2:30'}); eq(F(r.paceKm), '3:08', '800 m in 2:30');
    eq(F(run({dist: '400m', time: '0:50'}).paceKm), '2:05', '400 m in 50 s is not read as h:mm');
  },
  parse() {
    eq(P.parseDistance('Marathon', 'km').m, 42195, 'marathon word');
    eq(P.parseDistance('half marathon', 'mi').m, 21097.5, 'half word');
    eq(P.parseDistance('21,1', 'km').m, 21097.5, '21,1 in km mode is the half');
    eq(P.parseDistance('21,1', 'mi').m, 21.1 * 1609.344, '21,1 in miles mode is 21.1 miles');
    eq(P.parseDistance('13.1', 'mi').m, 21097.5, '13.1 in miles mode is the half');
    eq(P.parseDistance('13.1', 'km').m, 13100, '13.1 in km mode is 13.1 km');
    eq(P.parseDistance('26.2 mi', 'km').m, 42195, '26.2 mi is the marathon');
    eq(P.parseDistance('13,2 mi', 'km').m, 13.2 * 1609.344, 'decimal comma with miles'); eq(P.parseDistance('13,1 mi', 'km').m, 21097.5, '13,1 mi is the half');
    eq(P.parseDistance(' 10K ', 'mi').m, 10000, '10K in miles mode stays km');
    eq(P.parseDistance('5000 m', 'mi').m, 5000, 'metres');
    eq(P.parseDistance('１０', 'km').m, 10000, 'full-width digits');
    eq(P.parseTime('3:30:00').s, 12600, 'h:mm:ss');
    eq(P.parseTime('3h 30m').s, 12600, 'h m');
    eq(P.parseTime('3h30').s, 12600, '3h30');
    eq(P.parseTime('45 min').s, 2700, 'minutes word');
    eq(P.parseTime('45').s, 2700, 'bare number = minutes');
    eq(P.parseTime("45'30\"").s, 2730, "45'30\"");
    eq(P.parseTime('1,5 h').s, 5400, 'decimal comma hours');
    eq(P.parseTime('25:30.5').s, 1530.5, 'tenths');
    eq(P.parsePace('5:30', 'km').spm * 1000, 330, 'pace /km');
    near(P.parsePace('8:45/mi', 'km').spm * 1609.344, 525, 1e-9, 'explicit /mi overrides mode');
    near(P.parsePace('12 km/h', 'mi').spm * 1000, 300, 1e-9, 'km/h');
    near(P.parsePace('5′30″', 'km').spm * 1000, 330, 1e-9, 'prime marks');
    const r = run({dist: 'marathon', time: '3:30'}); eq(F(r.s), '3:30:00', '"3:30" for a marathon is h:mm'); check(!!r.notes.time, 'and says so');
    eq(F(run({dist: '5k', time: '3:30'}).s), '3:30:00', '"3:30" for 5K would be 42 s/km, so h:mm');
    eq(F(run({dist: '5k', time: '17:30'}).s), '17:30', '"17:30" for 5K is mm:ss');
  },
  edges() {
    for (const d of ['', '   ']) check(!run({dist: d, time: '25:00'}).ok && !run({dist: d, time: '25:00'}).errors.dist, `empty distance ${JSON.stringify(d)} is no error`);
    for (const d of ['0', '-5', 'abc', '5..0', '1e9']) check(!!run({dist: d, time: '25:00'}).errors.dist, `distance ${d} is an error`);
    for (const t of ['0', '0:00', '25:70', '1:60:00', 'soon']) check(!!run({dist: '5', time: t}).errors.time, `time ${t} is an error`);
    for (const p of ['0:00', '5:75', '-5:00', '0 km/h']) check(!!run({find: 'time', dist: '5', pace: p}).errors.pace, `pace ${p} is an error`);
    check(!!run({dist: '6000 km', time: '1:00:00'}).errors.dist, 'over 5,000 km refused');
    const big = run({dist: '4999', time: '999:00:00'}); check(big.ok && big.splits.length <= 61, 'huge distance: splits capped');
    check(!!run({find: 'distance', time: '999:00:00', pace: '1:00'}).errors.time, 'distance result over 5,000 km refused');
    eq(F(59.5), '1:00', 'fmt rounds 59.5 up'); eq(F(3599.6), '1:00:00', 'fmt carries into hours'); eq(F(0), '0:00', 'fmt zero');
  },
  splits() {
    let rows = P.splits(42195, 12600, 'km');
    eq(rows.length, 43, 'marathon: 42 km + rest'); eq(rows.at(-1).cum, 12600, 'last = finish'); near(rows.at(-1).m, 42195, 1e-9, 'last at 42.195');
    eq(rows.reduce((a, r) => a + r.split, 0), 12600, 'splits sum to finish');
    rows = P.splits(5000, 1500, 'km'); eq(rows.length, 5, '5K exact: no remainder row'); eq(rows.map(r => r.split), [300, 300, 300, 300, 300], '5:00 each');
    rows = P.splits(42195, 12600, 'mi'); eq(rows.length, 27, 'marathon in miles: 26 + rest');
    // seeded sweep: cumulative never decreases and always ends at the rounded total
    let seed = 7; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
    for (let i = 0; i < 2000; i++) {
      const m = 400 + rnd() * 99600, s = m * (0.15 + rnd() * 0.6); const u = rnd() < 0.5 ? 'km' : 'mi';
      rows = P.splits(m, s, u);
      if (rows.at(-1).cum !== Math.round(s) || rows.some((r, j) => j && r.cum < rows[j - 1].cum)) { check(false, `sweep ${m} ${s} ${u}`); break; }
    }
    passes++;
  },
  predict() {
    const r = run({dist: 'marathon', time: '3:30:00'}), by = k => F(r.predict.find(x => x.key === k).s);
    eq([by('5k'), by('10k'), by('half'), by('marathon'), by('50k')], ['21:54', '45:39', '1:40:43', '3:30:00', '4:11:23'], 'from a 3:30 marathon');
    const f = run({dist: '5k', time: '25:00'}); eq(F(f.predict.find(x => x.key === 'marathon').s), '3:59:47', 'marathon from 25:00 5K');
    check(run({dist: '800m', time: '2:30'}).predictWeak, 'under 1.5 km flagged as rough');
    check(!f.predictWeak, '5K not flagged');
    eq(f.zones.map(z => F(z.spm * 1000)), ['5:45', '5:15', '4:45', '4:30', '4:15'], 'training paces from 5:00/km');
  }
};

for (const name of picked.length ? picked : ALL) { console.log(`=== ${name} ===`); suites[name](); }
console.log(`\n${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
