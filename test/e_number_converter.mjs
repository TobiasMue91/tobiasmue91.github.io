#!/usr/bin/env node
// Test suite for tools/e_number_converter.html (E Number Converter).
//
// The page promises: a number in E notation, scientific notation, words, a game suffix, aa letters or plain digits comes
// out in all the other forms exact to the last digit, says how it was read where games or countries disagree, and never
// loses what was typed. The logic lives in the page's DOM-free <script id="core"> block, run here in Node's vm:
//   names     every -illion of Wikipedia's "Names of large numbers" (short and long scale) both ways; every name up to
//             10^3002 read back to its power; the dictionary's and the Conway-Guy spellings
//   letters   aa from 10^15 as the FAQs of Animal Valley and Fix & Rent have it, the other starting points, az to ba, zz to
//             aaa; every suffix and letter code read back; the suffixes this page used before
//   exact     thousands of random values against BigInt: written out, split, read back from every form
//   input     what people paste: signs, separators in seven styles, superscripts, LaTeX, Fortran, lost superscripts, other
//             scripts' digits; what is ambiguous and the other reading offered; what is refused and with which words
//   round     to significant digits with the carry (999.95 is 1000), halves away from nought, next group when it carries
//   old       what the page gave before its remake, value by value, and its #v= links
//   huge      a million digits, exponents of a billion, in bounded time
//   page      (Chromium, needs `npx http-server -p 8099`) example, live results, copy, undo, error and unfinished states,
//             the other reading, list and comparison, links old and new, reload, table and filter, 100,000 lines, no
//             console errors, nothing typed leaving the browser
//
//   npm run test:enumber                          # or: node test/e_number_converter.mjs
//   node test/e_number_converter.mjs exact        # named suites only

import {readFileSync} from 'fs';
import {fileURLToPath} from 'url';
import {dirname, join} from 'path';
import {createRequire} from 'module';
import vm from 'vm';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const ALL = ['names', 'letters', 'exact', 'input', 'round', 'old', 'huge', 'page'];
const picked = process.argv.slice(2).filter(a => !a.startsWith('--'));
const suites = picked.length ? picked : ALL;
let failures = 0, passes = 0;
const check = (ok, what, detail) => { if (ok) passes++; else { failures++; if (failures < 60) console.log(`  FAIL  ${what}${detail !== undefined ? '\n          ' + detail : ''}`); } };
const eq = (got, want, what) => check(JSON.stringify(got) === JSON.stringify(want), what, `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
const section = name => { if (!suites.includes(name)) return false; console.log(`=== ${name} ===`); return true; };

const src = readFileSync(join(ROOT, 'tools', 'e_number_converter.html'), 'utf8').match(/<script id="core">([\s\S]*?)<\/script>/)[1];
const ctx = {module: {exports: {}}};
vm.runInNewContext(src, ctx);
const N = ctx.module.exports;
const F = (s, o) => { const r = N.parse(s, o); if (!r.ok) throw new Error(`${s}: ${r.msg}`); return N.forms(r.v, o); };
const e = (s, o) => { const r = N.parse(s, o); return r.ok ? N.forms(r.v, o).e_ : 'x'; };

if (section('names')) {
  // index n of the short scale, and the long scale name of 10^(3n+3) (Wikipedia, traditional European)
  const W = `1 million million|2 billion milliard|3 trillion billion|4 quadrillion billiard|5 quintillion trillion|6 sextillion trilliard|7 septillion quadrillion|8 octillion quadrilliard
9 nonillion quintillion|10 decillion quintilliard|11 undecillion sextillion|12 duodecillion sextilliard|13 tredecillion septillion|14 quattuordecillion septilliard|15 quindecillion octillion
16 sexdecillion octilliard|17 septendecillion nonillion|18 octodecillion nonilliard|19 novemdecillion decillion|20 vigintillion decilliard|21 unvigintillion undecillion|22 duovigintillion undecilliard
23 tresvigintillion duodecillion|24 quattuorvigintillion duodecilliard|25 quinvigintillion tredecillion|26 sesvigintillion tredecilliard|27 septemvigintillion quattuordecillion|28 octovigintillion quattuordecilliard
29 novemvigintillion quindecillion|30 trigintillion quindecilliard|33 trestrigintillion septendecillion|36 sestrigintillion octodecilliard|37 septentrigintillion novemdecillion|39 noventrigintillion vigintillion
40 quadragintillion vigintilliard|50 quinquagintillion quinvigintilliard|60 sexagintillion trigintilliard|70 septuagintillion quintrigintilliard|80 octogintillion quadragintilliard|90 nonagintillion quinquadragintilliard
100 centillion quinquagintilliard|101 uncentillion unquinquagintillion|110 decicentillion quinquinquagintilliard|111 undecicentillion sesquinquagintillion|120 viginticentillion sexagintilliard|121 unviginticentillion unsexagintillion
130 trigintacentillion quinsexagintilliard|200 ducentillion centilliard|300 trecentillion quinquagintacentilliard|400 quadringentillion ducentilliard|500 quingentillion quinquagintaducentilliard|600 sescentillion trecentilliard
700 septingentillion quinquagintatrecentilliard|800 octingentillion quadringentilliard|900 nongentillion quinquagintaquadringentilliard|1000 millinillion quingentilliard`.split(/[|\n]/).map(l => l.split(' '));
  for (const [n, short, long] of W) {
    eq(N.nameOf(3 * n + 3), short, `name of 10^${3 * n + 3}`);
    if (n > 1) eq(N.longName(3 * n + 3), long, `long scale name of 10^${3 * n + 3}`);
    eq(e('1 ' + short), `1e${3 * n + 3}`, `reads ${short}`);
  }
  for (let n = 1; n < 1000; n++) eq(e(`7 ${N.illion(n)}s`), `7e${3 * n + 3}`, `reads ${N.illion(n)} back`);
  eq(new Set(Array.from({length: 1100}, (_, i) => N.illion(i + 1))).size, 1100, 'no two names alike');
  for (const n of [1000, 1001, 1003, 2345, 999999]) eq(e(`1 ${N.illion(n)}`), `1e${3 * n + 3}`, `reads ${N.illion(n)} back`);
  eq(N.illion(1000003), 'millinillitrillion', 'the million-and-third');
  for (const [w, x] of [['sedecillion', 51], ['novendecillion', 60], ['trevigintillion', 72], ['sexvigintillion', 81], ['septenvigintillion', 84], ['Quinquavigintillion', 78], ['sextrigintillion', 111],
    ['novemtrigintillion', 120], ['septenquadragintillion', 144], ['milliard', 9], ['billiard', 15], ['crore', 7], ['lakh', 5], ['googol', 100], ['hundred', 2]]) eq(e('1 ' + w), `1e${x}`, `reads ${w}`);
  eq(e('2 thousand million'), '2e9', 'thousand million');
}

if (section('letters')) {
  // Both FAQs: K 10^3, M 10^6, B 10^9, T 10^12, AA 10^15, AB 10^18, AC, AD ... AZ, then BA, BB
  for (const [w, x] of [['K', 3], ['M', 6], ['B', 9], ['T', 12], ['AA', 15], ['AB', 18], ['AC', 21], ['AZ', 90], ['BA', 93], ['BB', 96]]) eq(e('1.5' + w), `1.5e${x}`, `1.5${w}`);
  for (const [start, w, x] of [['6', 'ac', 12], ['6', 'zz', 2031], ['9', 'aa', 9], ['12', 'aa', 12], ['18', 'ab', 21], ['36', 'aa', 36], ['a', 'a', 3], ['a', 'c', 9], ['a', 'z', 78], ['a', 'aa', 81]]) eq(e('1' + w, {start}), `1e${x}`, `${w} with ${start}`);
  for (const start of N.STARTS) for (let x = 3; x < 2100; x += 3) {
    const l = N.letterOf(x, start);
    if (l == null) { check(false, `letters for ${x} with ${start}`); continue; }
    if (/^[a-z]+$/.test(l)) eq(N.letterPower(l, start), x, `${l} back with ${start}`);
    else eq(e('1' + l, {start}), `1e${x}`, `${l} back with ${start}`);
  }
  eq([N.letterOf(2040, '15'), N.letterOf(2043, '15')], ['zz', 'aaa'], 'zz goes on with aaa');
  for (let x = 3; x <= 303; x += 3) { eq(e('2' + N.shortOf(x)), `2e${x}`, `suffix ${N.shortOf(x)} back`); eq(e('2 ' + N.shortOf(x).toLowerCase()), `2e${x}`, `suffix ${N.shortOf(x)} in small letters`); }
  eq(new Set(N.table('15').map(r => r.suffix).filter(Boolean)).size, 101, 'every suffix is its own');
  // where a suffix is an aa code within reach as well, the other reading is offered, and it is that reading
  for (const [w, x] of [['ce', 183], ['dc', 255], ['bn', 132], ['ct', 228]]) { const r = N.parse('3' + w), n = r.notes.find(n => n.fix); eq(n && e(n.fix), `3e${x}`, `other reading of ${w}`); }
  check(!N.parse('1.5Qi').notes.length, 'no fuss about Qi');
  // the suffixes of the page before its remake
  const OLD = 'K M B T Qa Qi Sx Sp Oc No Dc Ud Dd Td Qad Qid Sxd Spd Ocd Nod Vg Uvg Dvg Tvg Qavg Qivg Sxvg Spvg Ocvg Novg Tg Utg Dtg Ttg Qatg Qitg Sxtg Sptg Octg Notg Qag Uqag Dqag Tqag Qqag Qiqag Sxqag Spqag Ocqag Noqag Qig Uqig Dqig Tqig Qqig Qiqig Sxqig Spqig Ocqig Noqig Sxg Usxg Dsxg Tsxg Qasxg Qisxg Sxsxg Spsxg Ocsxg Nosxg Spg Uspg Dspg Tspg Qaspg Qispg Sxspg Spspg Ocspg Nospg Ocg Uocg Docg Tocg Qaocg Qiocg Sxocg Spocg Ococg Noocg Nog Unog Dnog Tnog Qanog Qinog Sxnog Spnog Ocnog Nonog Ce'.split(' ');
  eq(OLD.length, 101, 'all the old suffixes');
  OLD.forEach((w, i) => eq(e('1' + w), `1e${3 * i + 3}`, `old suffix ${w}`));
}

if (section('exact')) {
  let seed = 20261224;
  const rnd = n => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor(seed / 2147483648 * n); };
  const bigOf = (d, x) => BigInt(d) * 10n ** BigInt(x);
  for (let k = 0; k < 6000; k++) {
    const len = 1 + rnd(24), d = String(1 + rnd(9)) + Array.from({length: len - 1}, () => rnd(3) ? rnd(10) : 0).join(''), x = rnd(90), neg = rnd(4) === 0, sg = neg ? '-' : '';
    // d × 10^x, written as d.ddd e n
    const text = `${sg}${d[0]}${d.length > 1 ? '.' + d.slice(1) : ''}e${x + d.length - 1}`, v = N.parse(text).v, want = sg + bigOf(d, x).toString();
    if (N.full(v, 'none') !== want) check(false, `${text} written out`, N.full(v, 'none')); else passes++;
    const f = N.forms(v);
    for (const [style, sep] of [['en', ','], ['space', '\u202f'], ['de', '.']]) if (N.full(v, style) !== want.replace(/\B(?=(\d{3})+$)/g, sep)) check(false, `${text} grouped ${style}`, N.full(v, style)); else passes++;
    for (const [form, back] of [['written out', want], ['with commas', f.full], ['E', f.e_], ['sheet', f.sheet], ['scientific', f.sci], ['engineering', f.engText], ['name', f.name], ['suffix', f.suffix], ['letters', f.letters]]) {
      const r = N.parse(back);
      let u = r.ok && r.v;
      if (u && r.notes.some(n => n.fix) && N.compare(u, v)) u = r.notes.filter(n => n.fix).map(n => N.parse(n.fix).v).find(w => !N.compare(w, v));     // 1,234 or 1ce: the other reading is offered
      if (!u || N.compare(u, v) !== 0) check(false, `${text} back from ${form}`, back); else passes++;
    }
  }
  // fractions: moving the point by hand
  for (let k = 0; k < 2000; k++) {
    const d = String(1 + rnd(999999999)), x = rnd(60), text = `${d}e-${x}`;
    const pad = d.padStart(x + 1, '0'), want = (pad.slice(0, pad.length - x) + (x ? '.' + pad.slice(pad.length - x) : '')).replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '');
    eq(N.full(N.parse(text).v, 'none'), want, `${text} written out`);
    if (N.compare(N.parse(want).v, N.parse(text).v)) check(false, `${want} read back`); else passes++;
  }
  for (const [s, w] of [['6.02214076e23', '602,214,076,000,000,000,000,000'], ['1.602176634e-19', '0.0000000000000000001602176634'], ['6.62607015e-34', '0.000000000000000000000000000000000662607015'],   // SI 2019
    ['299792458', '299,792,458'], ['1.7976931348623157e308', '179,769,313,486,231,57' + '0' + ',000'.repeat(97)], ['1.234567890123456789e20', '123,456,789,012,345,678,900'], ['1e0', '1'], ['100e-2', '1'], ['0.1e1', '1']]) eq(F(s).full, w, `${s} written out`);
  eq([F('6.02214076e23').si, F('1.602176634e-19').si, F('2.5e-6').si], ['602.214076 zetta', '160.2176634 zepto', '2.5 micro'], 'SI prefixes');
  eq([F('1.5e18').sheet, F('4.2e-10').sheet, F('5').sheet], ['1.5E+18', '4.2E-10', '5E+00'], 'as a spreadsheet writes it');
  eq(['4.87123E+13', '1.5e18', '-1000001', '1e9', '1234567', '999', '1000.5', '123456789012345678901', '2e63'].map(s => F(s).spoken), ['48 trillion, 712 billion, 300 million', '1 quintillion, 500 quadrillion', '-1 million, 1', '1 billion', '1 million, 234 thousand, 567', '', '', '', '2 vigintillion'], 'as it is said');
  eq(N.lines(' 1e3 \r\n\n2e6\r3').length, 3, 'lines');
  const sorted = ['-1e9', '-5', '-0.1', '0', '1e-9', '0.5', '999', '1K', '1001', '3.2ab', '1aca', '1e9999'];
  for (let i = 0; i < sorted.length; i++) for (let j = 0; j < sorted.length; j++) eq(Math.sign(N.compare(N.parse(sorted[i]).v, N.parse(sorted[j]).v)), Math.sign(i - j), `${sorted[i]} against ${sorted[j]}`);
  const times = (a, b) => N.full(N.ratio(N.parse(a).v, N.parse(b).v));
  eq([times('3.2ac', '450ab'), times('1e18', '1e15'), times('2', '3'), times('9.99999', '1')], ['7.111', '1,000', '0.6667', '10'], 'how many times larger');
}

if (section('input')) {
  const T = `1.5e18|1.5E18|1.5E+18|1.5 e 18|1.5e+18|1.5e018|1,5e18|15e17|0.15e19|1.5x10^18|1.5 x 10^18|1.5 X 10^18|1.5×10^18|1.5 × 10¹⁸|1.5·10^18|1.5*10^18|1.5*10**18|1.5 × 10^(18)|1.5 \\times 10^{18}|1.5 × 10^+18
1.5 x 1018|1.5D18|1.5 quintillion|1.5quintillion|1.5 Quintillions|1.5 QUINTILLION|1500000000000000000|1,500,000,000,000,000,000|1.500.000.000.000.000.000|1 500 000 000 000 000 000|1\u202f500\u202f000\u202f000\u202f000\u202f000\u202f000
1'500'000'000'000'000'000|1’500’000’000’000’000’000|1_500_000_000_000_000_000|+1.5e18|$1.5e18|1.5e18 $|  1.5e18  |=1.5e18|1.5Qi|1.5 qi|1.5ab|1.5AB|1.5 ab|1500Qa|1,500,000T|1.5e6 trillion|1.5e15 thousand|1.5e18 kg|approx. 1.5e18 m/s|~1.5 × 1018 mol−1|１.５e１８|\u200b1.5e18|1.5 quint|1.5 trilliard`.split(/[|\n]/);
  for (const s of T) eq(e(s), s.includes('trilliard') ? '1.5e21' : '1.5e18', `reads ${JSON.stringify(s)}`);
  for (const [s, w] of [['e18', '1e18'], ['10^18', '1e18'], ['10¹⁸', '1e18'], ['10⁻⁷', '1e-7'], ['1.5x10^-7', '1.5e-7'], ['1.5 x 10−7', '1.5e-7'], ['1.5×10⁻⁷', '1.5e-7'], ['6.022 x 1023', '6.022e23'], ['million', '1e6'], ['ab', '1e18'], ['.5', '5e-1'], ['5.', '5e0'], ['5.e3', '5e3'], ['0.00001234', '1.234e-5'],
    ['-5', '-5e0'], ['- 5', '-5e0'], ['−2.5e6', '-2.5e6'], ['(5)', '-5e0'], ['-$5', '-5e0'], ['$-5', '-5e0'], ['0', '0'], ['-0', '0'], ['0000', '0'], ['0e5', '0'], ['0.000', '0'], ['007', '7e0'],
    ['1,5', '1.5e0'], ['0,125', '1.25e-1'], ['1234,5', '1.2345e3'], ['1,234,567.89', '1.23456789e6'], ['1.234.567,89', '1.23456789e6'], ['1 234 567,89', '1.23456789e6'], ['12,34,567', '1.234567e6'], ['12,5 million', '1.25e7'], ['1,234e5', '1.234e5'], ['1.234e5', '1.234e5'],
    ['1e1e6', '1e1000000'], ['1e1,000,000', '1e1000000'], ['ee6', '1e1000000'], ['1.5e1.5e6', '1.5e1500000'], ['٣٫٥', '3.5e0'], ['1٬234٬567', '1.234567e6'], ['3bn', '3e9'], ['5mm', '5e6'], ['1tr', '1e12'], ['2 mio', '2e6'], ['5q', '5e15']]) eq(e(s), w, `reads ${s}`);
  // both readings of a lone mark, and the one offered
  const other = (s, o) => { const r = N.parse(s, o), n = r.notes.find(n => n.fix); return [N.full(r.v), n ? N.full(N.parse(n.fix, o).v) : null]; };
  eq(other('1,500'), ['1,500', '1.5'], '1,500');
  eq(other('1.500'), ['1.5', '1,500'], '1.500');
  eq(other('1.234'), ['1.234', '1,234'], '1.234');
  eq(other('1.500', {comma: true}), ['1,500', '1.5'], '1.500 for a visitor who writes 1.000,5');
  eq(other('1,500', {comma: true}), ['1.5', '1,500'], '1,500 for the same');
  eq(other('40.250 ab'), ['40,250,000,000,000,000,000', '40,250,000,000,000,000,000,000'], '40.250 ab');
  eq(other('-1,500 million'), ['-1,500,000,000', '-1,500,000'], '-1,500 million');
  eq(other('0.125'), ['0.125', null], '0.125 is clear');
  eq(other('1234.567'), ['1,234.567', null], '1234.567 is clear');
  eq(other('5Q'), ['5,000,000,000,000,000', '5,000,000,000,000,000,000'], 'Q for quadrillion or quintillion');
  // behind a power a letter is a unit, 3e8 m is not 300 million million, and the page says that it left it out
  for (const [s, w] of [['3e8 m/s', '3e8'], ['6,02214076 × 1023 mol−1', '6.02214076e23'], ['1.38 × 10⁻²³ J/K', '1.38e-23'], ['3e8 m', '3e8'], ['5e3 K', '5e3'], ['1.5e18%', '1.5e18']]) check(e(s) === w && /left out/.test(N.parse(s).notes.map(n => n.t).join()) || s.endsWith('%'), `${s} is ${w}`, JSON.stringify(N.parse(s)));
  eq(e(N.parse('5e3M').notes[0].fix), '5e9', 'unless it was a suffix after all');
  check(N.parse('1.23457E+12').notes.some(n => /Excel/.test(n.t)), 'a rounded spreadsheet number is pointed out');
  for (const [s, w] of [['6,02214076e23', '6.02214076'], ['2,5 million', '2.5'], ['1,234e5', '1.234'], ['1,5', '1.5']]) check(N.parse(s).notes.some(n => n.mark && n.t.endsWith(`read as ${w}.`)), `the comma in ${s} is mentioned`, JSON.stringify(N.parse(s).notes));
  check(!N.parse('1.5e18').notes.length, 'nothing to say about 1.5e18');
  // refusals: soft ones are only unfinished
  for (const s of ['1.5e', '1.5e+', '1.5E-', '1.5 x', '1.5 x 10', '1.5 x 10^', '1.5 × 10^-', '-', '.', '$', '1.5 mill', '1.5 quintilli', '1.5 thou']) check(N.parse(s).soft === true, `${s} is unfinished`, JSON.stringify(N.parse(s)));
  for (const [s, w] of [['abc', /not a number name/], ['1.5e2.5', /whole number/], ['12.5 zillion', /not a fixed amount/], ['Infinity', /no last number/], ['NaN', /no last number/], ['1,23,4', /do not add up/], ['1.2.3', /do not add up/], ['1,2.3,4', /do not add up/], ['1,234,56', /do not add up/],
    ['0x1F', /hexadecimal/], ['50%', /%/], ['5c', /on its own/], ['1e1234567890123456', /15 digits/], ['1.5 foo bar', /not a number name/], ['hello 5', /number/], ['<img src=x>', /./]]) { const r = N.parse(s); check(!r.ok && !r.soft && w.test(r.msg), `${s} is refused in words`, JSON.stringify(r)); }
  for (const s of ['1 2 3', '1e3 2e6', '1.5Qi, 3Qa', '5;6']) { const r = N.parse(s); check(!r.ok && /several/.test(r.msg) && r.fix.includes('\n') && N.lines(r.fix).every(l => N.parse(l).ok), `${s} is several numbers`, JSON.stringify(r)); }
  for (const s of ['', '   ', '\n\t', '\u00a0']) check(N.parse(s).empty, 'empty');
  eq(N.parse('5c').start, 'a', 'single letters lead to the setting');
}

if (section('round')) {
  const d = (s, digits) => { const f = F(s, {digits}); return [f.e_, f.name, f.suffix]; };
  eq(d('999999', 4), ['1e6', '1 million', '1M'], '999,999');
  eq(d('999950', 4), ['1e6', '1 million', '1M'], '999,950, a half');
  eq(d('999949', 4), ['9.999e5', '999.9 thousand', '999.9K'], '999,949');
  eq(d('1234.5', 4), ['1.235e3', '1.235 thousand', '1.235K'], '1234.5, a half');
  eq(d('-1234.5', 4), ['-1.235e3', '-1.235 thousand', '-1.235K'], 'away from nought');
  eq(d('999.99', 3), ['1e3', '1 thousand', '1K'], '999.99');
  eq(d('1.0049999999999999999999', 3)[0], '1e0', '1.00499…');
  eq(d('1.005', 3)[0], '1.01e0', '1.005, which a float gets wrong');
  eq(d('0.00009995', 3)[0], '1e-4', '0.00009995');
  eq(F('1234567.891', {digits: 3}).full, '1,234,567.891', 'the number written out is never rounded');
  eq(F('12345678', {}).suffix, '12.345678M', 'nothing is rounded unasked');
}

if (section('old')) {
  // [input, scientific, full, suffix, power that aa letters had] as the old page gave them, aa from 10^6
  for (const [s, sci, full, suf, aa] of [['1.5e18', '1.5e18', '1,500,000,000,000,000,000', '1.5Qi', '1.5ae'], ['1500T', '1.5e15', '1,500,000,000,000,000', '1.5Qa', '1.5ad'], ['1.5ac', '1.5e12', '1,500,000,000,000', '1.5T', '1.5ac'],
    ['1,5', '1.5e0', '1.5', '1.5', '1.5'], ['1,500', '1.5e3', '1,500', '1.5K', '1.5K'], ['1,234,567.89', '1.235e6', '1,234,567.89', '1.235M', '1.235aa'], ['0.00001234', '1.234e-5', '0.00001234', null, null],
    ['123456789012345678901234567890', '1.235e29', '123,456,789,012,345,678,901,234,567,890', '123.5Oc', '123.5ah'], ['1e400', '1e400', '10' + ',000'.repeat(133), null, '10fb'], ['1aa', '1e6', '1,000,000', '1M', '1aa']]) {
    const f = F(s, {start: '6', digits: 4});
    eq([f.e_, f.full, f.suffix, f.letters], [sci, full, suf, aa], `old ${s}`);
  }
}

if (section('huge')) {
  const timed = (what, limit, fn) => { const t = performance.now(), r = fn(), ms = performance.now() - t; check(ms < limit, `${what} in ${limit} ms`, `${Math.round(ms)} ms`); return r; };
  const M = '7' + '123456789'.repeat(111111);
  const f = timed('a million digits', 1500, () => { const f = F(M); f.full; return f; });
  eq(f.full.replace(/,/g, ''), M, 'a million digits come out as they went in');
  eq(f.e, 999999, 'and their power');
  eq(timed('10^1000000', 500, () => F('1e1000000').full.length), 1333334, 'a one with a million zeros');
  eq(F('1e1000001').full, null, 'beyond that it is not written out');
  eq(F('1e1000000000').e_, '1e1000000000', 'an exponent of a billion');
  eq(F('1.5e-999999999999999').e_, '1.5e-999999999999999', 'and fifteen digits of it');
  timed('nonsense of a million letters', 1500, () => N.parse('a'.repeat(1e6)));
  timed('a million spaces and signs', 1500, () => N.parse('1' + ' '.repeat(1e6) + '-' + '('.repeat(1000)));
  timed('a million spaces between figures', 1500, () => N.parse('1 '.repeat(5e5) + '1,1'));
  timed('a million separators', 1500, () => N.parse('1,'.repeat(5e5)));
  timed('a long name', 500, () => N.parse('1 ' + 'illi'.repeat(1e5) + 'on'));
  timed('100,000 lines', 3000, () => { for (let i = 0; i < 1e5; i++) N.write(N.parse(`${i}.25ab`).v, 'full'); });
}

if (section('page')) {
  const {chromium} = createRequire(import.meta.url)('playwright');
  const URL_ = 'http://localhost:8099/tools/e_number_converter.html', b = await chromium.launch(), bad = [], sent = [];
  const open = async (path = '', o = {}) => {
    const c = await b.newContext({viewport: {width: 1100, height: 900}, ...o}), p = await c.newPage();
    await p.addInitScript(() => { navigator.clipboard.writeText = async t => { window.copied = t; }; });          // the pages run side by side and would share the real one
    p.on('pageerror', x => bad.push(String(x)));
    p.on('console', m => { if (m.type() === 'error' && !/fonts\.g|ERR_/.test(m.text() + m.location().url)) bad.push(m.text()); });
    p.on('request', r => sent.push(r.url() + (r.postData() || '')));
    await p.goto(URL_ + path, {waitUntil: 'domcontentloaded'});
    return p;
  };
  const out = p => p.evaluate(() => [...document.querySelectorAll('#rows .v')].map(v => (v.querySelector(':scope > span') || v).textContent));
  const clip = p => p.evaluate(() => window.copied);
  const num = p => p.evaluate(() => document.querySelector('.num')?.textContent.replace(/[^\d.,−]/g, ''));
  await Promise.all([
    (async () => {                                                   // arriving, typing, copying, undo
      const p = await open();
      eq(await p.inputValue('#q'), '1.5e18', 'the example is there');
      eq(await out(p), ['1.5e18', '1.5 quintillion', '1.5Qi', '1.5ab', '1.5 × 1018'], 'and its result');
      await p.keyboard.type('-2.5Qa');                               // the example is selected, so typing replaces it
      eq(await p.inputValue('#q'), '-2.5Qa', 'typing replaces the example');
      await p.click('#copy'); eq(await clip(p), '-2,500,000,000,000,000', 'copies with a plain minus');
      await p.click('#bare'); eq(await clip(p), '-2500000000000000', 'copies without commas');
      for (const [i, w] of ['-2.5e15', '-2.5 quadrillion', '-2.5Qa', '-2.5aa', '-2.5 × 10¹⁵'].entries()) { await p.locator('.ic').nth(i).click(); eq(await clip(p), w, `copies row ${i}`); }
      await p.fill('#q', '12.5 zillion');
      eq(await p.getAttribute('#q', 'aria-invalid'), 'true', 'an error is marked on the field');
      eq(await p.$$eval('.try button', b => b.map(x => N.forms(N.parse(x.firstChild.textContent).v).e_)), ['1.25e7', '1.25e16', '1.25e19', '1.25e19'], 'the ways offered use the figure typed, and work');
      await p.locator('.try button').first().click(); eq((await out(p))[0], '1.25e7', 'and can be chosen');
      await p.click('#clear'); eq(await p.inputValue('#q'), '', 'cleared');
      await p.keyboard.press('Control+z'); eq(await p.inputValue('#q'), '12.5 million', 'undo brings it back');
      await p.keyboard.press('Escape'); eq(await p.inputValue('#q'), '', 'Escape clears');
      await p.click('#back'); eq(await p.inputValue('#q'), '12.5 million', 'and one click brings it back');
      await p.keyboard.press('Control+a'); await p.keyboard.type('1.5e');
      check(await p.evaluate(() => document.getElementById('lcd').classList.contains('waiting') && document.getElementById('lcd').inert), 'an unfinished number waits');
      await p.keyboard.type('3'); eq((await out(p))[2], '1.5K', 'and goes on');
      check(!await p.evaluate(() => document.getElementById('lcd').inert), 'and can be copied again');
      await p.fill('#q', '1,500'); await p.click('[data-fix]'); eq(await p.inputValue('#q'), '1.5', 'the other reading is one click');
      await p.selectOption('#style', 'de'); await p.fill('#q', '1.500'); eq(await num(p), '1.500', 'a visitor who writes 1.000,5'); eq((await out(p))[2], '1,5K', 'gets a decimal comma');
      await p.selectOption('#style', 'en'); await p.fill('#q', '999999'); await p.selectOption('#digits', '4'); eq((await out(p))[1], '1 million', 'rounding'); eq(await num(p), '999,999', 'leaves the number alone');
      await p.selectOption('#digits', '0'); await p.fill('#q', '5c'); await p.click('#fix'); eq((await out(p))[0], '5e9', 'single letters');
      await p.reload(); eq([await p.inputValue('#q'), (await out(p))[3]], ['5c', '5c'], 'a reload keeps input and setting');
      await p.selectOption('#aa', '15'); await p.fill('#q', '3.14159'); eq(await p.locator('#rows li').count(), 3, 'nothing is said about names and suffixes below a thousand but that');
      await p.fill('#q', '48.7T'); eq((await out(p))[3], '48.7T', 'aa keeps its row');
      await p.fill('#q', 'approx. 6,02214076 × 1023 mol−1'); check(/^1023 read as 1023, flattened by copying\. More/.test(await p.textContent('#note')), 'several guesses make one line'); eq(await p.evaluate(() => document.querySelector('#note details').innerHTML.split('<br>').length), 4, 'with all four behind it');
      await p.fill('#q', '3.2ac'); await p.selectOption('#aa', '6'); eq((await out(p))[0], '3.2e12', 'aa moved');
    })(),
    (async () => {                                                   // long numbers, lists
      const p = await open();
      await p.fill('#q', '7.5e303'); check(/285 zeros/.test(await p.textContent('.gap')), 'a long number is folded');
      await p.click('#copy'); eq((await clip(p)).replace(/,/g, ''), '75' + '0'.repeat(302), 'and copied whole');
      await p.click('.gap'); eq((await num(p)).replace(/,/g, ''), '75' + '0'.repeat(302), 'and unfolded');
      await p.fill('#q', '1e-100'); await p.click('#copy'); eq(await clip(p), '0.' + '0'.repeat(99) + '1', 'a small one');
      await p.fill('#q', '1e5000000'); check(/5,000,000 zeros/.test(await p.textContent('#lcd')) && !await p.$('#copy'), 'too long to write');
      await p.fill('#q', '3.2ac'); await p.click('#addline'); await p.keyboard.type('450ab');
      check(/^3\.2ac is larger: about 7\.111 times 450ab/.test(await p.textContent('.sum')), 'two are compared', await p.textContent('.sum'));
      await p.selectOption('#aa', '6'); eq(await p.$$eval('.list td:nth-child(2) > span', s => s.map(x => x.textContent)), ['3.2e12', '4.5e11'], 'aa can be set for a list');
      await p.locator('.list .ic').nth(1).click(); eq(await clip(p), '4.5e11', 'one line of a list can be copied');
      await p.fill('#q', '1.5e18\n2,5 million\nn/a\n40Qi'); eq(await p.locator('.list .bad').count(), 1, 'one line is not readable');
      await p.selectOption('#form', 'suffix'); await p.click('#copy'); eq(await clip(p), '1.5Qi\n2.5M\n\n40Qi', 'lines keep their places in the copy');
      await p.evaluate(() => { const q = document.getElementById('q'); q.value = Array.from({length: 1e5}, (_, i) => i + '.5Qi').join('\n'); q.dispatchEvent(new Event('input')); });
      check(await p.waitForFunction(() => document.querySelectorAll('.list tr').length === 200, null, {timeout: 20000}).then(() => true, () => false), '100,000 lines show 200');
      await p.click('#copy'); eq((await clip(p)).split('\n').length, 100000, 'and copy all');
    })(),
    (async () => {                                                   // links and the table
      let p = await open('#v=1.5ac'); eq((await out(p))[0], '1.5e12', 'an old link means what it meant');
      await p.reload(); eq((await out(p))[0], '1.5e12', 'after a reload, too');
      await p.fill('#q', '1.5ac'); await p.goto(URL_ + '?x'); eq(await p.inputValue('#aa'), '15', 'its aa is not kept');
      p = await open('#v=1.5%20%C3%97%2010%5E18'); eq((await out(p))[0], '1.5e18', 'an old link in full');
      p = await open('#v=%'); check(await p.evaluate(() => document.getElementById('note').textContent.length > 0), 'a broken link does no harm');
      p = await open(); await p.fill('#q', '3.2 ac'); await p.selectOption('#aa', '6'); eq(await p.evaluate(() => location.search + location.hash), '', 'nothing typed goes in the address');
      await p.click('#share'); const link = await clip(p); check(link.endsWith('?q=3.2+ac&aa=6'), 'a link on request', link);
      p = await open(link.slice(link.indexOf('?'))); eq((await out(p))[0], '3.2e12', 'which opens the same');
      await p.fill('#q', '7'); await p.reload(); eq(await p.inputValue('#q'), '7', 'and a reload keeps later typing');
      eq(await p.locator('#ref tr').count(), 21, 'the table starts short'); await p.click('#more'); eq(await p.locator('#ref tr').count(), 131, 'and opens');
      for (const [w, x] of [['Qi', '18'], ['e27', '27'], ['10^18', '18'], ['octillion', '27'], ['19', '18'], ['1e303', '303']]) { await p.fill('#find', w); eq(await p.locator('#ref tr td').first().textContent(), '10' + x, `finds ${w}`); }
      await p.fill('#find', 'nothing'); check(await p.isVisible('#nofind'), 'says when nothing fits');
      await p.fill('#find', 'Vg'); await p.locator('#ref button').first().click(); eq((await out(p))[2], '1Vg', 'a row converts');
      eq(await p.locator('#ref tr[aria-current]').count(), 1, 'and is marked');
    })(),
    (async () => {                                                   // comparing first thing, from the example
      const p = await open(); await p.click('#addline'); eq(await p.inputValue('#q'), '', 'the example makes way');
      await p.keyboard.type('3.4ac'); await p.keyboard.press('Enter'); await p.keyboard.type('8,250 ab');
      check(/^8,250 ab is larger: about 2\.426 times 3\.4ac/.test(await p.textContent('.sum')), 'and two typed lines are compared');
      await p.click('[data-swap]'); eq([await p.inputValue('#q'), /^3\.4ac is larger: about 412\.1 times/.test(await p.textContent('.sum'))], ['3.4ac\n8.25ab', true], 'the other reading of a comma, which turns the verdict round');
      await p.click('#clear'); eq(await p.textContent('#addline'), 'Back to one number', 'clearing keeps to two numbers'); await p.click('#addline'); await p.keyboard.type('5K'); await p.keyboard.press('Enter'); eq(await p.inputValue('#q'), '5K', 'and back to one');
      const d = await open('', {locale: 'de-DE'}); check(/as in German: 1\.5 trillion/.test(await d.textContent('#rows')), 'the long scale for those who count in it');
      check(!/long scale/.test(await p.textContent('#rows')), 'and for nobody else');
    })(),
    (async () => {                                                   // a phone
      const p = await open('', {viewport: {width: 360, height: 640}, isMobile: true, hasTouch: true});
      const y = await p.evaluate(() => document.getElementById('copy').getBoundingClientRect().bottom); check(y < 640, 'the result can be copied without scrolling');
      await p.tap('#q'); await p.waitForTimeout(100); await p.keyboard.type('6.022 x 10^23'); eq((await out(p))[0], '6.022e23', 'a tap on the example selects it');
      for (const t of ['7.5e303', '1.234567890123456789012345678901234567890e40', '3.2ac\n12345678901234567890', '1e3002', 'x'.repeat(300)]) { await p.fill('#q', t); eq(await p.evaluate(() => document.documentElement.scrollWidth), 360, `fits with ${t.slice(0, 20)}`); }
      eq(await p.evaluate(() => [...document.querySelectorAll('input,select,textarea')].filter(x => parseFloat(getComputedStyle(x).fontSize) < 16).length), 0, 'no field small enough to zoom');
    })()
  ]);
  eq(bad, [], 'no errors in the console');
  eq(sent.filter(u => !/^(blob|data):/.test(u) && !/localhost:8099\/|^https:\/\/fonts\./.test(u)), [], 'no request to anywhere else');
  await b.close();
}

console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
