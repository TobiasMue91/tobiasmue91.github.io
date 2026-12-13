#!/usr/bin/env node
// Test suite for tools/random_number_generator.html (Random Number Generator: numbers, lists, no repeats, decimals,
// exclusions, astronomically large ranges).
//
// The page promises that every number it can give was equally likely, that it reads the range the way the person
// typed it, and that a list with "no repeats" never repeats. The arithmetic lives in the page's DOM-free
// <script id="core"> block, which this suite runs in Node's vm. Fairness is checked two ways: exactly, by feeding the
// samplers hand-picked 32-bit words and checking which are rejected (the bound that makes a draw unbiased), and
// statistically, by a chi-square test over Node's own crypto.getRandomValues at a significance of one in a million,
// so a fair core fails by chance about once in a million runs.
//   parse     what people type: 1 000, 1,000, 1,5, 1.234,5, −5, +3, 1e18, 10^100, 2**64, 0x1F, .5, "5 kg", full-width
//             digits; junk, empty, too long and too large with a plain reason
//   grid      ranges on a decimal grid: 0.5..3.5 as whole numbers is 1..3, negatives round the right way, reversed
//             bounds read as a range, auto decimal places from what was typed
//   plan      the errors: empty fields, count 0, count over the cap, more unique numbers than exist, every number
//             excluded, no whole number between 0.2 and 0.8; pool sizes with exclusions inside and outside the range
//   list      the exclude list: 3, 7, 10-12, -4 to -2, 20 .. 22, new lines, junk named back
//   reject    the samplers reject exactly the words above the largest multiple of n (n = 3, 6, 10, 2^32, 2^32+1,
//             2^53, 2^64+1) and never return n or more
//   nth       the i-th number of a range with holes equals a brute-force walk, 2,000 random cases
//   fair      chi-square: a d6, 1..100, -5..5, 0.00..1.00, a range above 2^32, one above 2^64, every ordered pair of
//             2 from 5 and triple of 3 from 5 with no repeats (both the dense and the sparse algorithm), positions of
//             a pick from a range with holes
//   unique    no repeats: 10,000 of 10,000 is a permutation; 6 of 49 sorted; 1,000 from 10^30 all different; the last
//             number left in a range with holes
//   huge      10^3000 ranges draw 3,001-digit numbers inside the bounds; 100,000 numbers of 1..10^18 in time
//   format    plain text for copying (-1234.50), display grouping and a true minus, the decimal comma given back as typed, copy separators,
//             CSV, the odds sentence
//   page      (Chromium, needs `npx http-server -p 8099`) the real page on a phone: a worked example on arrival, a new
//             draw on the button and on Enter, typing never draws (it shows what Generate will draw), errors next to
//             their field with a one-tap fix, presets, copy, URL parameters, settings kept over a reload, "don't repeat
//             earlier draws" to the end and back, a decimal comma given back, no console errors, no request off the site
//
//   npm run test:rng                                  # or: node test/random_number_generator.mjs
//   node test/random_number_generator.mjs parse fair  # named suites only

import {readFileSync} from 'fs';
import {fileURLToPath} from 'url';
import {dirname, join} from 'path';
import {createRequire} from 'module';
import {webcrypto} from 'crypto';
import vm from 'vm';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
const ALL = ['parse', 'grid', 'plan', 'list', 'reject', 'nth', 'fair', 'unique', 'huge', 'format', 'page'];
const picked = process.argv.slice(2).filter(a => !a.startsWith('--'));
const suites = picked.length ? picked : ALL;
const arg = name => (process.argv.find(a => a.startsWith(`--${name}=`)) || '').slice(name.length + 3);
const PAGE = arg('page') || join(ROOT, 'tools', 'random_number_generator.html');
const URL_BASE = arg('url') || 'http://localhost:8099/tools/random_number_generator.html';

let failures = 0, passes = 0;
const check = (ok, what, detail) => { if (ok) passes++; else { failures++; if (failures < 60) console.log(`  FAIL  ${what}${detail !== undefined ? '\n          ' + detail : ''}`); } };
const J = v => JSON.stringify(v, (k, x) => typeof x === 'bigint' ? x.toString() + 'n' : x);
const eq = (got, want, what) => check(J(got) === J(want), what, `got ${J(got)}, want ${J(want)}`);
const section = name => console.log(`\n=== ${name} ===`);

const html = readFileSync(PAGE, 'utf8');
const src = arg('core') ? readFileSync(arg('core'), 'utf8') : html.match(/<script id="core">([\s\S]*?)<\/script>/)[1];
const ctx = {module: {exports: {}}};
vm.runInNewContext(src, ctx);
const C = ctx.module.exports;

const crypto = () => C.makeSource(a => webcrypto.getRandomValues(a));
const fixed = words => { let i = 0; return {u32: () => { if (i >= words.length) throw new Error('source ran dry'); return words[i++] >>> 0; }}; };
const val = s => { const r = C.parseNumber(s); return r.ok ? C.format(r.k, r.places) : 'ERR'; };
const draws = (opts, src = crypto()) => { const p = C.plan(opts); if (!p.ok) throw new Error(J(p.errors)); return C.draw(p, src).map(v => C.format(v, p.places)); };

// Chi-square critical value at p = 1e-6 (Wilson–Hilferty), so a fair sampler fails about once in a million runs.
function chiOk(counts, what) {
  const n = counts.reduce((a, b) => a + b, 0), k = counts.length, e = n / k;
  const chi = counts.reduce((a, c) => a + (c - e) ** 2 / e, 0), df = k - 1, z = 4.753;
  const crit = df * (1 - 2 / (9 * df) + z * Math.sqrt(2 / (9 * df))) ** 3;
  check(chi < crit, `${what}: chi-square ${chi.toFixed(1)} < ${crit.toFixed(1)} (df ${df})`, counts.slice(0, 20).join(' '));
}

if (suites.includes('parse')) {
  section('parse');
  const cases = {
    '1': '1', '  42 ': '42', '+3': '3', '−5': '-5', '–5': '-5', '-0': '0', '007': '7',
    '1 000': '1000', '1 000 000': '1000000', "1'000": '1000', '1,000': '1000', '12,345,678': '12345678',
    '1,5': '1.5', '0,25': '0.25', '1,2345': '1.2345', '1.000.000': '1000000', '1,234.5': '1234.5', '1.234,5': '1234.5',
    '2.50': '2.50', '.5': '0.5', '-.5': '-0.5', '5.': '5',
    '1e18': '1000000000000000000', '1E3': '1000', '1.5e3': '1500', '2.5e-1': '0.25', '1e-3': '0.001',
    '10^3': '1000', '10 ^ 3': '1000', '2**10': '1024', '-10^2': '-100', '1.5^2': '2.25', '0^5': '0', '7^0': '1',
    '€ 4,99': '4.99', '4,99 €': '4.99', '$1,250': '1250', '-$5': '-5', '0x1F': '31', '0b101': '5', '0o17': '15', '5 kg': '5', '100%': '100', '12abc': '12', '１２': '12', '٣': '3',
  };
  for (const [s, want] of Object.entries(cases)) eq(val(s), want, `parse ${J(s)}`);
  eq(C.format(C.parseNumber('10^100').k, 0), '1' + '0'.repeat(100), '10^100 exactly');
  eq(C.parseNumber('3^700').k, 3n ** 700n, '3^700 exactly (the old page threw here)');
  eq(C.parseNumber('10^3000').k, 10n ** 3000n, '10^3000 exactly');
  for (const bad of ['', '   ', 'abc', '-', '1-2', '1,2,3', '1.2.3,4', '1,23,4', '--5', 'e5', '10^99999', '1e9999', '9'.repeat(4100), 'x'.repeat(5000)]) {
    const r = C.parseNumber(bad);
    check(!r.ok && typeof r.error === 'string' && r.error.length > 5, `rejects ${J(bad.slice(0, 20))}`, J(r));
  }
  check(C.parseNumber('').empty === true, 'empty is marked empty');
  eq(C.parseNumber('1,000').note, 'thousands', '1,000 notes that it was read as thousands');
  eq(C.parseNumber('1.5').places, 1, '1.5 has one place'); eq(C.parseNumber('2.50').places, 2, '2.50 keeps two places');
  eq(C.parseNumber('1.5e3').places, 0, '1.5e3 is whole');
}

if (suites.includes('grid')) {
  section('grid');
  const pl = o => { const p = C.plan(Object.assign({min: '1', max: '10', count: '1', places: 'auto'}, o)); return p.ok ? [C.format(p.lo, p.places), C.format(p.hi, p.places), p.places, String(p.pool)] : p.errors; };
  eq(pl({min: '1', max: '100'}), ['1', '100', 0, '100'], '1..100');
  eq(pl({min: '0.5', max: '3.5', places: 0}), ['1', '3', 0, '3'], '0.5..3.5 whole is 1..3');
  eq(pl({min: '-2.5', max: '2.5', places: 0}), ['-2', '2', 0, '5'], '-2.5..2.5 whole is -2..2');
  eq(pl({min: '-3.7', max: '-1.2', places: 0}), ['-3', '-2', 0, '2'], '-3.7..-1.2 whole is -3..-2');
  eq(pl({min: '0.5', max: '1.5'}), ['0.5', '1.5', 1, '11'], '0.5..1.5 auto: one place, 11 values');
  eq(pl({min: '0', max: '1', places: 2}), ['0.00', '1.00', 2, '101'], '0..1 two places: 101 values');
  eq(pl({min: '1', max: '2.25'}), ['1.00', '2.25', 2, '126'], 'places follow the most precise bound');
  eq(pl({min: '10', max: '1'}), ['1', '10', 0, '10'], 'reversed bounds read as 1..10');
  check(C.plan({min: '10', max: '1', count: 1}).swapped === true, 'reversed bounds are flagged');
  eq(pl({min: '5', max: '5'}), ['5', '5', 0, '1'], '5..5');
  eq(pl({min: '-5', max: '5'}), ['-5', '5', 0, '11'], '-5..5');
  eq(pl({min: '0.123', max: '0.124', places: 1}), {range: 'There is no number with 1 decimal place in that range'}, 'empty decimal grid');
  eq(pl({min: '0.2', max: '0.8', places: 0}), {range: 'There is no whole number between 0.2 and 0.8'}, 'no whole number in 0.2..0.8');
  eq(pl({min: '1', max: '1e18'}), ['1', '1000000000000000000', 0, '1000000000000000000'], '1..1e18');
}

if (suites.includes('plan')) {
  section('plan');
  const er = o => { const p = C.plan(Object.assign({min: '1', max: '100', count: '1'}, o)); return p.ok ? 'ok' : Object.keys(p.errors).sort().join(','); };
  eq(er({min: ''}), 'min', 'empty min'); eq(er({max: 'abc'}), 'max', 'junk max'); eq(er({min: '', max: ''}), 'max,min', 'both empty');
  eq(er({count: '0'}), 'count', 'count 0'); eq(er({count: '-3'}), 'count', 'count negative'); eq(er({count: '2.5'}), 'count', 'count 2.5');
  eq(er({count: '100000'}), 'ok', 'count 100,000 allowed'); eq(er({count: '100001'}), 'count', 'count above the cap');
  eq(er({count: ''}), 'ok', 'empty count means 1'); eq(er({count: '10,000'}), 'ok', 'count with a thousands comma');
  eq(er({count: '101', unique: true}), 'count', '101 unique of 100');
  eq(er({count: '100', unique: true}), 'ok', '100 unique of 100');
  eq(er({count: '101', unique: false}), 'ok', '101 with repeats of 100');
  eq(C.plan({min: '1', max: '100', count: '101', unique: true}).errors.count,
    'There are only 100 different numbers to pick from — ask for 100 or fewer, or allow repeats', 'the unique message');
  eq(C.plan({min: '5', max: '5', count: '5', unique: true}).errors.count,
    'There is only 1 number to pick from — ask for 1 or fewer, or allow repeats', 'singular message');
  eq(er({min: '1', max: '10', exclude: '1-10'}), 'exclude', 'every number excluded');
  eq(C.plan({min: '1', max: '10', exclude: '1-4', count: 7, unique: true}).errors.count,
    'There are only 6 different numbers left to pick from (4 excluded) — ask for 6 or fewer, or allow repeats', 'the unique message names the exclusions');
  eq(C.plan({min: '1', max: '10', exclude: '50', count: 9, unique: true}).pool, 10n, 'exclusions outside the range do not count (the old page counted 9 here)');
  eq(C.plan({min: '1', max: '10', exclude: '50', count: 10, unique: true}).ok, true, '10 unique of 1..10 excluding 50');
  eq(C.plan({min: '1', max: '10', exclude: '3, 3, 4', count: 1}).pool, 8n, 'a repeated exclusion counts once');
  eq(C.plan({min: '0', max: '1', places: 1, exclude: '0.5', count: 1}).pool, 10n, 'decimal exclusion');
  eq(er({exclude: 'abc'}), 'exclude', 'junk in exclude');
  eq(er({exclude: '50-200000'}), 'ok', 'a large exclusion clipped to the range');
  eq(er({min: '1', max: '1e9', exclude: '1-200000'}), 'exclude', 'an exclusion over the cap');
  eq(er({places: 13}), 'places', '13 decimal places');
  eq(C.plan({min: '1', max: '6', count: 1, unique: true}).unique, false, 'no repeats is moot for one number');
}

if (suites.includes('list')) {
  section('list');
  const L = s => { const r = C.parseList(s); return r.ok ? r.parts.map(p => C.format(p.from.k, p.from.places) + (p.to === p.from ? '' : '..' + C.format(p.to.k, p.to.places))) : 'ERR ' + r.error; };
  eq(L(''), [], 'empty');
  eq(L('13, 27, 42'), ['13', '27', '42'], 'comma list');
  eq(L('13,27,42'), ['13', '27', '42'], 'comma list without spaces');
  eq(L('3 7\n9;11'), ['3', '7', '9', '11'], 'spaces, new lines, semicolons');
  eq(L('10-12'), ['10..12'], 'range with a dash'); eq(L('10 - 12'), ['10..12'], 'range with spaced dash');
  eq(L('10–12, 20 .. 22, 30 to 31'), ['10..12', '20..22', '30..31'], 'en dash, .. and to');
  eq(L('-4 to -2'), ['-4..-2'], 'negative range'); eq(L('-4--2'), ['-4..-2'], 'negative range with dashes');
  eq(L('-3, -1'), ['-3', '-1'], 'negative numbers'); eq(L('0.5, 1e3'), ['0.5', '1000'], 'decimal and e-notation');
  check(L('3, banana').startsWith('ERR "banana"'), 'junk is named back', L('3, banana'));
  check(L('1-2-3').startsWith('ERR'), '1-2-3 is not a range');
  const p = C.plan({min: '1', max: '20', exclude: '12-10, 25-30', count: 1});
  eq(p.ex.map(Number), [9, 10, 11], 'a reversed range still excludes 10..12 (indices 9..11), the part outside is dropped');
}

if (suites.includes('reject')) {
  section('reject');
  const T = 2 ** 32;
  // n = 3: 2^32 mod 3 = 1, so the one word 2^32-1 is rejected; 2^32-2 is kept and gives (2^32-2) mod 3 = 2.
  eq(C.belowNum(fixed([T - 1, 5]), 3), 2, 'n=3 rejects 2^32-1'); eq(C.belowNum(fixed([T - 2]), 3), (T - 2) % 3, 'n=3 keeps 2^32-2');
  // n = 6: 2^32 mod 6 = 4; words from 2^32-4 up are rejected
  eq(C.belowNum(fixed([T - 4, T - 3, T - 1, 7]), 6), 1, 'n=6 rejects the top 4 words'); eq(C.belowNum(fixed([T - 5]), 6), (T - 5) % 6, 'n=6 keeps 2^32-5');
  eq(C.belowNum(fixed([T - 6, 0]), 10), 0, 'n=10 rejects 2^32-6'); eq(C.belowNum(fixed([T - 7]), 10), (T - 7) % 10, 'n=10 keeps 2^32-7');
  eq(C.belowNum(fixed([T - 1]), T), T - 1, 'n=2^32 takes every word');
  eq(C.belowNum(fixed([]), 1), 0, 'n=1 draws nothing');
  // n = 2^32+1 needs 33 bits: hi word masked to 1 bit; x = hi*2^32 + lo; reject x >= n
  eq(C.belowNum(fixed([1, 1, 0, 9]), T + 1), 9, 'n=2^32+1 rejects 2^32+1');
  eq(C.belowNum(fixed([3, 0]), T + 1), T, 'n=2^32+1 keeps 2^32 (high word masked)');
  eq(C.belowNum(fixed([0xFFFFFFFF, 0xFFFFFFFF]), 2 ** 53), 2 ** 53 - 1, 'n=2^53 masks the high word to 21 bits and can give 2^53-1');
  eq(C.belowNum(fixed([0x1FFFFF, 0xFFFFFFFF, 0, 1]), 2 ** 53 - 1), 1, 'n=2^53-1 rejects 2^53-1');
  const n64 = 2n ** 64n + 1n;   // 65 bits: top word masked to 1 bit
  eq(C.belowBig(fixed([1, 0, 1, 0, 0, 5]), n64), 5n, 'n=2^64+1 rejects 2^64+1'); eq(C.belowBig(fixed([7, 0, 0]), n64), 2n ** 64n, 'n=2^64+1 keeps 2^64');
  eq(C.belowBig(fixed([0, 0xDEADBEEF, 0x12345678]), n64), 0xDEADBEEF12345678n, 'n=2^64+1 joins words big-endian');
  const s = crypto();
  let okN = true; for (let i = 0; i < 20000; i++) { const n = 1 + (i * 7919) % 5000, x = C.belowNum(s, n); if (!(x >= 0 && x < n && Number.isInteger(x))) okN = false; }
  check(okN, '20,000 draws below n stay in [0, n)');
  let okB = true; for (let i = 0; i < 2000; i++) { const n = 10n ** BigInt(20 + i % 40) + BigInt(i), x = C.belowBig(s, n); if (!(x >= 0n && x < n)) okB = false; }
  check(okB, '2,000 big draws below n stay in [0, n)');
}

if (suites.includes('nth')) {
  section('nth');
  const s = crypto(); let ok = true, bad = '';
  for (let t = 0; t < 2000 && ok; t++) {
    const size = 1 + C.belowNum(s, 60), ex = [...new Set(Array.from({length: C.belowNum(s, size)}, () => C.belowNum(s, size)))].sort((a, b) => a - b);
    const keep = []; for (let v = 0; v < size; v++) if (!ex.includes(v)) keep.push(v);
    for (let i = 0; i < keep.length; i++) if (C.nth(ex, i, false) !== keep[i] || C.nth(ex.map(BigInt), BigInt(i), true) !== BigInt(keep[i])) { ok = false; bad = J({size, ex, i}); break; }
  }
  check(ok, 'nth equals a brute-force walk over 2,000 ranges with holes', bad);
}

if (suites.includes('fair')) {
  section('fair');
  const tally = (opts, n, keyOf, buckets) => {
    const counts = new Map(buckets.map(b => [b, 0])); const p = C.plan(opts); const s = crypto();
    for (let i = 0; i < n; i++) { const k = keyOf(C.draw(p, s).map(v => C.format(v, p.places))); if (!counts.has(k)) { check(false, `unexpected outcome ${k}`); return; } counts.set(k, counts.get(k) + 1); }
    return [...counts.values()];
  };
  const range = (a, b) => Array.from({length: b - a + 1}, (_, i) => String(a + i));
  // many numbers per draw: one draw of 600,000 dice
  { const p = C.plan({min: 1, max: 6, count: 100000}); const c = [0, 0, 0, 0, 0, 0]; const s = crypto(); for (let r = 0; r < 6; r++) for (const v of C.draw(p, s)) c[Number(v) - 1]++; chiOk(c, 'd6, 600,000 rolls'); }
  { const p = C.plan({min: 1, max: 100, count: 100000}); const c = new Array(100).fill(0); const s = crypto(); for (let r = 0; r < 5; r++) for (const v of C.draw(p, s)) c[Number(v) - 1]++; chiOk(c, '1..100, 500,000 picks'); }
  { const p = C.plan({min: -5, max: 5, count: 100000}); const c = new Array(11).fill(0); for (const v of C.draw(p, crypto())) c[Number(v) + 5]++; chiOk(c, '-5..5'); }
  { const p = C.plan({min: 0, max: 1, places: 2, count: 100000}); const c = new Array(101).fill(0); const s = crypto(); for (let r = 0; r < 3; r++) for (const v of C.draw(p, s)) c[Number(v)]++; chiOk(c, '0.00..1.00, 101 values'); check(c[0] > 0 && c[100] > 0, 'both ends of 0.00..1.00 come up'); }
  { const n = 3 * 2 ** 31; const p = C.plan({min: 0, max: n - 1, count: 100000}); const c = new Array(12).fill(0); for (const v of C.draw(p, crypto())) c[Math.floor(Number(v) / (n / 12))]++; chiOk(c, 'a range of 3·2^31 in twelfths (a modulo would favour the low two thirds)'); }
  { const n = 3n * 2n ** 63n; const p = C.plan({min: '0', max: String(n - 1n), count: 60000}); const c = new Array(12).fill(0); for (const v of C.draw(p, crypto())) c[Number(v * 12n / n)]++; chiOk(c, 'a range of 3·2^63 in twelfths'); }
  // all ordered pairs of 2 from 5 (sparse: Floyd), triples of 3 from 5 (dense: Fisher–Yates)
  { const keys = []; for (let a = 1; a <= 5; a++) for (let b = 1; b <= 5; b++) if (a !== b) keys.push(a + ',' + b);
    chiOk(tally({min: 1, max: 5, count: 2, unique: true}, 60000, v => v.join(','), keys), '2 of 5, no repeats: 20 ordered pairs'); }
  { const keys = []; for (let a = 1; a <= 5; a++) for (let b = 1; b <= 5; b++) for (let c = 1; c <= 5; c++) if (a !== b && b !== c && a !== c) keys.push([a, b, c].join(','));
    chiOk(tally({min: 1, max: 5, count: 3, unique: true}, 60000, v => v.join(','), keys), '3 of 5, no repeats: 60 ordered triples'); }
  { const keys = []; for (let a = 1; a <= 30; a++) for (let b = 1; b <= 30; b++) if (a !== b) keys.push(a + ',' + b);
    chiOk(tally({min: 1, max: 30, count: 2, unique: true}, 200000, v => v.join(','), keys), '2 of 30 (sparse path): 870 ordered pairs'); }
  { const keys = range(1, 20).filter(v => !['4', '5', '6', '13'].includes(v));
    chiOk(tally({min: 1, max: 20, exclude: '4-6, 13', count: 1}, 80000, v => v[0], keys), '1..20 without 4-6 and 13'); }
  { const p = C.plan({min: '1', max: '10^40', count: 1}); const c = new Array(10).fill(0); const s = crypto(); for (let i = 0; i < 50000; i++) { const v = C.draw(p, s)[0]; c[Number((v - 1n) * 10n / (10n ** 40n))]++; } chiOk(c, '1..10^40 in tenths'); }
}

if (suites.includes('unique')) {
  section('unique');
  const perm = draws({min: 1, max: 10000, count: 10000, unique: true});
  eq(new Set(perm).size, 10000, '10,000 of 1..10,000 are all different'); eq([...perm].map(Number).sort((a, b) => a - b).every((v, i) => v === i + 1), true, 'and are a permutation');
  check(perm.slice(0, 20).join() !== range20(), 'and come in random order');
  function range20() { return Array.from({length: 20}, (_, i) => i + 1).join(); }
  const lot = draws({min: 1, max: 49, count: 6, unique: true, sort: 'asc'});
  eq(lot.length, 6, '6 of 49'); check(lot.every((v, i) => i === 0 || Number(v) > Number(lot[i - 1])), '6 of 49 sorted ascending, all different', lot.join());
  const desc = draws({min: 1, max: 1000, count: 50, unique: true, sort: 'desc'}); check(desc.every((v, i) => i === 0 || Number(v) < Number(desc[i - 1])), 'descending');
  eq(new Set(draws({min: '1', max: '10^30', count: 1000, unique: true})).size, 1000, '1,000 from 10^30 all different');
  eq(draws({min: 1, max: 10, exclude: '1-4, 6-10', count: 1}), ['5'], 'the one number left');
  const big = draws({min: 1, max: 20, exclude: '2-19', count: 2, unique: true}).sort(); eq(big, ['1', '20'], 'the two numbers left');
  const rep = draws({min: 1, max: 2, count: 200}); check(new Set(rep).size === 2 && rep.length === 200, 'repeats allowed fills 200 from 1..2');
  eq(draws({min: 7, max: 7, count: 3}), ['7', '7', '7'], '7..7 three times');
}

if (suites.includes('huge')) {
  section('huge');
  const lo = 10n ** 3000n, hi = 2n * 10n ** 3000n;
  const p = C.plan({min: '10^3000', max: '2*10^3000'.replace('2*', '2') === '' ? '' : '2' + '0'.repeat(3000), count: 20});
  check(p.ok, '10^3000..2·10^3000 plans', J(p.errors));
  if (p.ok) { const v = C.draw(p, crypto()); check(v.every(x => x >= lo && x <= hi && x.toString().length === 3001), '20 numbers of 3,001 digits inside the bounds'); }
  const p2 = C.plan({min: '-10^500', max: '10^500', count: 200}); const v2 = C.draw(p2, crypto());
  check(v2.some(x => x < 0n) && v2.some(x => x > 0n) && v2.every(x => x >= -(10n ** 500n) && x <= 10n ** 500n), '±10^500 gives both signs inside the bounds');
  let t = Date.now(); const v3 = draws({min: 1, max: '1e18', count: 100000}); const ms = Date.now() - t;
  check(v3.length === 100000 && ms < 4000, `100,000 numbers of 1..10^18 in ${ms} ms`);
  t = Date.now(); const v4 = draws({min: 1, max: '1e18', count: 100000, unique: true}); const ms4 = Date.now() - t;
  check(new Set(v4).size === 100000 && ms4 < 6000, `100,000 different numbers of 1..10^18 in ${ms4} ms`);
  t = Date.now(); draws({min: '1', max: '10^1000', count: 2000}); const ms5 = Date.now() - t;
  check(ms5 < 4000, `2,000 numbers of 1,000 digits in ${ms5} ms`);
}

if (suites.includes('format')) {
  section('format');
  eq(C.format(-123450n, 2), '-1234.50', 'format -1234.50'); eq(C.format(5n, 3), '0.005', 'format 0.005'); eq(C.format(-5n, 1), '-0.5', 'format -0.5'); eq(C.format(0n, 0), '0', 'format 0');
  eq(C.display(1234n, 0), '1234', 'four digits ungrouped'); eq(C.display(12345n, 0), '12\u202f345', 'five digits grouped (narrow no-break space)');
  eq(C.display(-1234567n, 2), '\u221212\u202f345.67', 'display with a true minus');
  eq(C.display(-1234567n, 2, ','), '\u221212\u202f345,67', 'display with a decimal comma');
  eq(C.format(499n, 2, ','), '4,99', 'plain text with a decimal comma');
  eq(C.joinOut([499n, 1999n], 2, 'comma', ','), '4,99; 19,99', 'comma-separated with a decimal comma uses semicolons');
  eq(C.csv([499n], 2, ','), 'n;number\n1;4,99\n', 'csv with a decimal comma uses semicolons');
  eq(C.plan({min: '4,99 €', max: '19,99 €', count: 1}).mark, ',', 'typing 4,99 asks for a decimal comma back');
  eq(C.plan({min: '1,000', max: '2,000', count: 1}).mark, '.', 'thousands commas do not');
  eq(C.joinOut([1n, -2n, 30n], 0, 'comma'), '1, -2, 30', 'copy with commas'); eq(C.joinOut([1n, 2n], 0, 'newline'), '1\n2', 'copy one per line');
  eq(C.joinOut([15n, 25n], 1, 'space'), '1.5 2.5', 'copy with spaces'); eq(C.joinOut([1n, 2n], 0, 'tab'), '1\t2', 'copy with tabs');
  eq(C.csv([4n, 8n], 0), 'n,number\n1,4\n2,8\n', 'csv');
  eq(C.oddsLine(C.plan({min: 1, max: 100, count: 1})), '1 to 100 · each of 100 whole numbers equally likely', 'odds line, one number');
  eq(C.oddsLine(C.plan({min: 1, max: 49, count: 6, unique: true})), '6 from 1 to 49 · no repeats · each of 49 whole numbers equally likely', 'odds line, unique');
  eq(C.oddsLine(C.plan({min: 0, max: 1, places: 2, count: 1})), '0.00 to 1.00 · each of 101 values (steps of 0.01) equally likely', 'odds line, decimals');
  eq(C.oddsLine(C.plan({min: 1, max: 10, exclude: '3', count: 1})), '1 to 10 · 1 excluded · each of 9 whole numbers equally likely', 'odds line, exclusions');
  eq(C.oddsLine(C.plan({min: 1, max: 28, exclude: '7 15 19 6', count: 1}), 2), '1 to 28 · 2 excluded · 2 drawn before · each of 24 whole numbers equally likely', 'odds line, drawing without putting back');
  eq(C.oddsLine(C.plan({min: 1, max: 3, exclude: '1 2', count: 1}), 2), '1 to 3 · 2 drawn before · only one number left', 'odds line, the last one left');
  eq(C.oddsLine(C.plan({min: 5, max: 5, count: 1})), '5 is the only number in the range', 'odds line, one-number range');
  eq(C.oddsLine(C.plan({min: '10^99', max: '10^100', count: 1})), '1×10⁹⁹ to 1×10¹⁰⁰ · each of ~9×10⁹⁹ whole numbers equally likely', 'odds line, astronomical');
  { const fr = []; const p = C.plan({min: 1, max: '1e18', count: 50000, unique: true}); C.draw(p, crypto(), f => fr.push(f));
    check(fr.length > 4 && fr.every((f, i) => f >= 0 && f <= 1 && (i === 0 || f >= fr[i - 1])), 'progress only moves forward, from 0 to 1', fr.map(f => f.toFixed(2)).join(' ')); }
}

if (suites.includes('page')) {
  section('page');
  let chromium;
  try { ({chromium} = createRequire(import.meta.url)('playwright')); } catch (e) { console.log('  skip: playwright not installed'); }
  if (chromium) await pageSuite(chromium);
}

async function pageSuite(chromium) {
  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext({viewport: {width: 390, height: 844}, deviceScaleFactor: 1, isMobile: true, hasTouch: true, permissions: ['clipboard-read', 'clipboard-write']});
    const page = await ctx.newPage();
    const errors = [], offsite = [];
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('pageerror', e => errors.push(String(e)));
    page.on('request', r => { const u = r.url(); if (!u.startsWith('http://localhost') && !u.startsWith('data:') && !u.startsWith('blob:') && !/fonts\.(googleapis|gstatic)\.com/.test(u)) offsite.push(u); });
    try { await page.goto(URL_BASE, {waitUntil: 'load'}); } catch (e) { console.log('  skip: no server at ' + URL_BASE); return; }
    await page.evaluate(() => localStorage.clear()); await page.reload({waitUntil: 'load'});
    const result = () => page.$eval('#result', e => e.dataset.values || '');
    const first = await result();
    check(/^\d+$/.test(first) && +first >= 1 && +first <= 100, 'a worked example on arrival: one number from 1 to 100', first);
    const box = await page.$eval('#result', e => e.getBoundingClientRect().bottom); const btn = await page.$eval('#go', e => e.getBoundingClientRect().bottom);
    check(box < 844 && btn < 844, 'result and Generate visible without scrolling on a phone', `${box} ${btn}`);
    check(/^Example/.test(await page.$eval('#stubL', e => e.textContent)) && (await page.$eval('#histn', e => e.textContent)) === '',
      'the number on arrival is labelled Example and is not kept as a draw (a host\'s first draw is Draw 1)');
    const n0 = await page.$eval('#result', e => e.dataset.draw);
    await page.click('#go'); const n1 = await page.$eval('#result', e => e.dataset.draw);
    check(+n1 === +n0 + 1, 'Generate makes a new draw', `${n0} -> ${n1}`);
    eq(await page.$eval('#stubL', e => e.textContent), 'Draw 1', 'the first Generate is Draw 1');
    await page.fill('#max', '6'); await page.waitForTimeout(400);
    check((await result()) === '' && /1 to 6 · each of 6 whole numbers/.test(await page.$eval('#trust', e => e.textContent)) && +(await page.$eval('#result', e => e.dataset.draw)) === +n1,
      'typing never draws (a draw is an act): the ticket shows the new range ready');
    await page.focus('#max'); await page.keyboard.press('Enter');
    check(+(await page.$eval('#result', e => e.dataset.draw)) === +n1 + 1 && /^[1-6]$/.test(await result()), 'Enter draws from the new range');
    await page.fill('#max', 'abc'); await page.waitForTimeout(400);
    const err = await page.$eval('#max-err', e => e.textContent);
    check(/number/i.test(err), 'an error under the max field', err);
    check(await page.$eval('#ticket', e => e.classList.contains('stale')) && (await result()) === '', 'no old result is shown as current while the input is wrong');
    await page.fill('#max', '100'); await page.waitForTimeout(400);
    check((await page.$eval('#max-err', e => e.textContent)).trim() === '', 'the error goes away');
    await page.click('[data-preset="lotto"]'); await page.waitForTimeout(400);
    const lot = (await result()).split(',');
    check(lot.length === 6 && new Set(lot).size === 6 && lot.every((v, i) => i === 0 || +v > +lot[i - 1]) && lot.every(v => +v >= 1 && +v <= 49), 'the 6-of-49 preset', lot.join());
    await page.click('#copy'); const clip = await page.evaluate(() => navigator.clipboard.readText());
    eq(clip, lot.join(', '), 'Copy copies the numbers, comma-separated');
    await page.reload({waitUntil: 'load'});
    eq(await page.inputValue('#count'), '6', 'settings kept over a reload');
    await page.goto(URL_BASE + '?min=500&max=510&count=3&unique=1', {waitUntil: 'load'});
    const u = (await result()).split(',');
    check(u.length === 3 && new Set(u).size === 3 && u.every(v => +v >= 500 && +v <= 510), 'URL parameters set the draw', u.join());
    await page.goto(URL_BASE, {waitUntil: 'load'});
    await page.fill('#min', '1'); await page.fill('#max', '10'); await page.fill('#count', '20'); await page.waitForTimeout(400);
    const cerr = await page.$eval('#count-err', e => e.textContent);
    check(/only 10/.test(cerr), 'too many unique numbers: the error sits under How many', cerr);
    await page.click('[data-fix="count"]'); await page.click('#go');
    const ten = (await result()).split(',');
    check(ten.length === 10 && new Set(ten).size === 10, 'the one-tap fix "Pick 10" then draws 10 different numbers', ten.join());
    // draw without putting back: 1..3 gives each number once, then says so and offers to start over
    await page.goto(URL_BASE + '?min=1&max=3&count=1', {waitUntil: 'load'});
    await page.check('#pool'); const seen = [];
    for (let i = 0; i < 3; i++) { await page.click('#go'); seen.push(await result()); }
    eq([...seen].sort(), ['1', '2', '3'], "don't repeat earlier draws: 1..3 comes up once each");
    await page.click('#go');
    check(/Every number has been drawn/.test(await page.$eval('#result', e => e.textContent)), 'then the ticket says every number has been drawn');
    await page.click('[data-fix="restart"]'); await page.click('#go');
    check(/^[123]$/.test(await result()), 'Start over lets every number come up again');
    await page.uncheck('#pool');
    // a decimal comma typed is a decimal comma copied
    await page.fill('#min', '4,99 €'); await page.fill('#max', '19,99 €'); await page.fill('#count', '3'); await page.click('#go');
    await page.selectOption('#sep', 'newline'); await page.click('#copy');
    const prices = (await page.evaluate(() => navigator.clipboard.readText())).split('\n');
    check(prices.length === 3 && prices.every(x => /^\d{1,2},\d\d$/.test(x) && +x.replace(',', '.') >= 4.99 && +x.replace(',', '.') <= 19.99), 'prices typed as 4,99 € come back as 12,34, one per line', prices.join(' | '));
    check(errors.length === 0, 'no console errors', errors.join(' | '));
    check(offsite.length === 0, 'no request leaves the site', offsite.join(' '));
    await ctx.close();
  } finally { await browser.close(); }
}

console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
