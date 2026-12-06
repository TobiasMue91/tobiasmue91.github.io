#!/usr/bin/env node
// Test suite for tools/calculator.html (Scientific Calculator).
//
// Runs the page's DOM-free <script id="core"> block in Node. The page promises answers a stranger can
// trust without checking, so expected values come from arithmetic done by hand or with BigInt, the
// IEEE/libm definitions of the transcendental functions (rounded to the 12 significant digits the page
// shows), and the conventions calculators share: ^ binds tighter than unary minus and is right
// associative, a + p% means a plus p percent of a, factorial of a fraction is Γ(x+1). Also: what people
// paste (decimal commas, thousands separators, × ÷ − x, currency signs, a trailing =) and inputs that
// break tools (empty, huge, deep nesting, malformed). No browser needed.
//
//   node test/calculator.mjs            # everything
//   node test/calculator.mjs exact trig # named suites only
//
// Suites: exact, prec, trig, funcs, parse, errors, format, edges.
import {readFileSync} from 'fs';
import {fileURLToPath} from 'url';
import {dirname, join} from 'path';
import vm from 'vm';

const HERE = dirname(fileURLToPath(import.meta.url));
const html = readFileSync(join(HERE, '..', 'tools', 'calculator.html'), 'utf8');
const ctx = {module: {exports: {}}};
vm.runInNewContext(html.match(/<script id="core">([\s\S]*?)<\/script>/)[1], ctx);
const C = ctx.module.exports;
const ALL = ['exact', 'prec', 'trig', 'funcs', 'parse', 'errors', 'format', 'edges'];
const picked = process.argv.slice(2);
let fails = 0, passes = 0;
const run = (s, env) => C.calc(s, env);
const ok = (s, want, env) => {
  const r = run(s, env), got = r.status === 'ok' ? r.text : r.status + ':' + r.title;
  if (got === want) passes++; else { fails++; console.log(`  FAIL  ${JSON.stringify(s).slice(0,60)} → ${got}, want ${want}`); }
};
const bad = (s, title, env) => {
  const r = run(s, env);
  if (r.status !== 'ok' && (!title || r.title === title)) passes++; else { fails++; console.log(`  FAIL  ${JSON.stringify(s)} should fail (${title}), got ${r.status} ${r.text || r.title}`); }
};
const T = {
  exact() {
    ok('0.1+0.2', '0.3'); ok('0.1*3', '0.3'); ok('1.1*1.1', '1.21'); ok('0.3-0.1', '0.2');
    ok('2+3*4', '14'); ok('(2+3)*4', '20'); ok('10-2-3', '5'); ok('100/10/2', '5');
    ok('1/3', '0.333333333333'); ok('2/3', '0.666666666667'); ok('1/3*3', '1');
    ok('2^10', '1024'); ok('2^-1', '0.5'); ok('-2^2', '-4'); ok('(-2)^2', '4'); ok('2^3^2', '512');
    ok('2^64', '18446744073709551616'); ok('9999999999*9999999999', '99999999980000000001');
    ok('5!', '120'); ok('0!', '1'); ok('20!', '2432902008176640000');
    ok('50%', '0.5'); ok('200+10%', '220'); ok('200-10%', '180'); ok('200*10%', '20'); ok('10% of 80', '8');
    ok('7 mod 3', '1'); ok('-7 mod 3', '2'); ok('7.5 mod 2', '1.5');
    ok('(1250 + 340) × 1.19', '1892.1'); ok('19.99*3', '59.97'); ok('1.15*100', '115');
  },
  prec() {
    const big = 2n ** 100n;
    const r = run('2^100'); if (r.approx && r.text === '1.26765060023e30') passes++; else { fails++; console.log('  FAIL 2^100', r.text); }
    ok('100!', '9.33262154439e157'); ok('1e21', '1e21'); ok('123456789*1e15', '1.23456789e23');
    ok('0.00000000012', '1.2e-10'); ok('0.000001', '0.000001'); ok('10^-12', '1e-12');
    ok('1/7', '0.142857142857'); ok('22/7', '3.14285714286'); ok('123456789012345', '123456789012345');
    ok('0.1234567890123', '0.1234567890123'); void big;
  },
  trig() {
    ok('sin(30)', '0.5'); ok('sin 90', '1'); ok('cos(90)', '0'); ok('cos(60)', '0.5'); ok('sin(180)', '0');
    ok('sin(-30)', '-0.5'); ok('sin(390)', '0.5'); ok('tan(45)', '1'); ok('tan(135)', '-1');
    bad('tan(90)', 'Undefined'); bad('tan(270)', 'Undefined');
    ok('asin(0.5)', '30'); ok('acos(0)', '90'); ok('atan(1)', '45'); ok('acos(-1)', '180');
    ok('sin(45)', '0.707106781187'); ok('sin(1)', '0.0174524064373');
    const rad = {deg: false};
    ok('sin(1)', '0.841470984808', rad); ok('sin(pi)', '0', rad); ok('cos(pi)', '-1', rad); ok('sin(pi/6)', '0.5', rad);
    ok('atan(1)*4', '3.14159265359', rad); bad('asin(2)', 'Not a real number');
  },
  funcs() {
    ok('sqrt(16)', '4'); ok('√16', '4'); ok('√2', '1.41421356237'); ok('sqrt(2.25)', '1.5'); ok('cbrt(-27)', '-3');
    ok('8^(1/3)', '2'); ok('(-8)^(1/3)', '-2'); ok('4^0.5', '2'); ok('2^0.5', '1.41421356237');
    ok('log(100)', '2'); ok('log(1000)', '3'); ok('log(0.01)', '-2'); ok('log(2)', '0.301029995664');
    ok('ln(e)', '1'); ok('ln(10)', '2.30258509299'); ok('log2(1024)', '10'); ok('exp(1)', '2.71828182846');
    ok('abs(-3.5)', '3.5'); ok('round(2.5)', '3'); ok('round(-2.5)', '-3'); ok('floor(-2.5)', '-3'); ok('ceil(2.1)', '3');
    ok('0.5!', '0.886226925453'); ok('pi', '3.14159265359'); ok('e', '2.71828182846'); ok('2pi', '6.28318530718');
    ok('5²', '25'); ok('2³+1', '9'); ok('2(3+4)', '14'); ok('(1+1)(2+2)', '8'); ok('2 sin(30)', '1');
  },
  parse() {
    ok('1,5+1', '2.5'); ok('1,234*2', '2468'); ok('1,234,567', '1234567'); ok('1.234,5', '1234.5'); ok('1,234.5', '1234.5');
    ok('3x4', '12'); ok('3 x 4', '12'); ok('6÷3', '2'); ok('6:3', '2'); ok('5−2', '3'); ok('2×3', '6'); ok('2**3', '8');
    ok('$19.99 * 2', '39.98'); ok('12 + 3 =', '15'); ok('  7  ', '7'); ok('1e3', '1000'); ok('2.5E-3', '0.0025');
    ok('sin(30', '0.5'); ok('((2+3', '5'); ok('.5+.5', '1'); ok('5.', '5'); ok('[2+3]*2', '10');
    ok('Ans*2', '20', {ans: C.Q(10n)}); ok('ANS+1', '11', {ans: C.Q(10n)});
  },
  errors() {
    bad('10/0', 'Division by zero'); bad('0/0', 'Division by zero'); bad('1 mod 0', 'Division by zero');
    bad('sqrt(-1)', 'Not a real number'); bad('ln(0)', 'Not a real number'); bad('log(-1)', 'Not a real number');
    bad('(-1)^0.5', 'Not a real number'); bad('(-3)!', 'Not a real number'); bad('3++*2'); bad('*2'); bad('2 3', 'Missing operator');
    bad('()', 'Empty brackets'); bad('2)', 'Unexpected “)”'); bad('foo(2)'); bad('1.2.3.4.5x'); bad('Ans', 'No answer yet');
    bad('10^400000'); ok('1e400*10', '1e401'); bad('9999!', 'Too large to calculate'); bad('2 = 3');
    const fx = run('3 ++ × 2').fix; if (fx && fx.from === 2 && fx.to === 6 && fx.text === '×') passes++; else { fails++; console.log('  FAIL fix', JSON.stringify(fx)); }
    const fx2 = run('2+3)').fix; if (fx2 && fx2.text === '' && fx2.from === 3) passes++; else { fails++; console.log('  FAIL fix )', JSON.stringify(fx2)); }
    const r = run('2+'); if (r.status === 'partial') passes++; else { fails++; console.log('  FAIL 2+ partial', r.status); }
    const e = run('3 + * 2'); if (e.from === 2 && e.to === 5 && e.title === 'Two operators in a row') passes++; else { fails++; console.log('  FAIL position', e.from, e.to); }
  },
  format() {
    const f = s => run(s).fraction;
    const eq = (a, b, w) => { if (a === b) passes++; else { fails++; console.log(`  FAIL ${w}: ${a} vs ${b}`); } };
    eq(f('1/3'), '1/3', 'fraction 1/3'); eq(f('0.3'), null, 'no fraction for 0.3'); eq(f('-5/6'), '-5/6', 'negative fraction'); eq(f('2'), null, 'integer');
    eq(run('1/3').approx, true, '1/3 approx'); eq(run('0.1+0.2').approx, false, '0.3 exact'); eq(run('sin(30)').approx, false, 'sin30 exact');
    eq(C.group('1234567.891', ','), '1,234,567.891', 'grouping'); eq(C.group('-1000', ' '), '-1 000', 'group negative');
    eq(run('2^100').exp, 30, 'sci exponent'); eq(run('1,5').notes[0], '1,5 read as 1.5', 'comma note');
    eq(run('sin(30').notes.includes('Closing bracket added at the end'), true, 'auto-close note');
  },
  edges() {
    eq0(run('').status, 'empty'); eq0(run('   ').status, 'empty'); eq0(run(null).status, 'empty');
    const long = Array(20000).fill('1').join('+'); ok(long, '20000');
    const deep = '('.repeat(1000) + '1' + ')'.repeat(1000); bad(deep, 'Too deeply nested');
    ok('('.repeat(100) + '1' + ')'.repeat(100), '1');
    ok('0.1'.padEnd(400, '1') + '*0', '0'); bad('é+1'); bad('٣+1');
    ok('-0', '0'); ok('0*-1', '0'); ok('1e-400', '1e-400') ;
    function eq0(a, b) { if (a === b) passes++; else { fails++; console.log('  FAIL', a, b); } }
  },
};
for (const n of ALL) if (!picked.length || picked.includes(n)) { console.log(`=== ${n} ===`); T[n](); }
console.log(`\n${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
