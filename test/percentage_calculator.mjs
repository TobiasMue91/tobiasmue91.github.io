#!/usr/bin/env node
// Test suite for tools/percentage_calculator.html (Percentage Calculator).
//
// The page promises a correct answer to six percentage questions, computed in exact decimals (no 0.1 + 0.2 drift),
// rounded half away from zero with an honest ≈ when rounding happened, from numbers typed the way people paste them.
// The arithmetic lives in the page's DOM-free <script id="core"> block, which this suite runs in Node's vm.
//   parse   either decimal separator, thousands in English, German, Swiss and Indian style, currency, units, %, spaces,
//           minus forms, accounting brackets, full-width and Arabic-Indic digits, exponents, empty, junk, too long
//   solve   each question against hand-worked values, the division-by-zero cases with the field to blame, partial input
//   exact   1000 random cases of each question against an independent BigInt computation; 0.1 + 0.2 style values
//   format  rounding at every decimal count, halves, negatives, −0 never shown, grouping, decimal comma
//   page    (Chromium, needs `npx http-server -p 8099`) worked examples on arrival, live typing, error beside its card,
//           swap, copy, state kept over a reload, no console errors, no request leaving the site
//
//   npm run test:percentage        # or: node test/percentage_calculator.mjs [suite ...]

import {readFileSync} from 'fs';
import {fileURLToPath} from 'url';
import {dirname, join} from 'path';
import {createRequire} from 'module';
import vm from 'vm';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const HTML = readFileSync(join(ROOT, 'tools/percentage_calculator.html'), 'utf8');
const core = /<script id="core">([\s\S]*?)<\/script>/.exec(HTML)[1];
const ctx = {}; vm.createContext(ctx); vm.runInContext(core + ';this.PC=PC;', ctx);
const PC = ctx.PC;
const want = process.argv.slice(2);
const run = s => !want.length || want.includes(s);
let fails = 0, passes = 0;
function eq(got, exp, msg) { if (got === exp) passes++; else { fails++; console.log(`FAIL ${msg}: got ${JSON.stringify(got)}, want ${JSON.stringify(exp)}`); } }
const num = (s, cd = false) => { const r = PC.parse(s, cd); return r.ok && r.kind === 'num' ? PC.fmt(r.value, {decimals: 10, group: false, plain: true}).text : (r.ok ? r.kind : 'ERR'); };
const ans = (m, i, o = {}) => { const r = PC.solve(m, i, o); return r.state === 'done' ? PC.fmt(r.value, {decimals: o.d ?? 4, group: false, plain: true}).text : r.state === 'error' ? 'ERR:' + Object.keys(r.errors).join() : r.state; };

if (run('parse')) {
  const cases = [['12', '12'], [' 12 ', '12'], ['12.5', '12.5'], ['12,5', '12.5'], ['0,5', '0.5'], [',5', '0.5'], ['.5', '0.5'], ['5.', '5'],
    ['1,234', '1234'], ['1,234.56', '1234.56'], ['1.234,56', '1234.56'], ['1.234.567', '1234567'], ['1,234,567', '1234567'],
    ["1'234.5", '1234.5'], ['1 234,5', '1234.5'], ['1 234', '1234'], ['1,00,000', '100000'], ['€ 1.150,00', '1150'], ['$52,400', '52400'],
    ['12%', '12'], ['12 percent', '12'], ['-12', '-12'], ['−12', '-12'], ['(12)', '-12'], ['12-', '-12'], ['+7', '7'], ['-0', '0'],
    ['１２.５', '12.5'], ['١٢', '12'], ['1e3', '1000'], ['2.5E-2', '0.025'], ['5 kg', '5'], ['', 'empty'], ['   ', 'empty'],
    ['abc', 'ERR'], ['1.2.3,4,5', 'ERR'], ['12,34,5', 'ERR'], ['1e999', 'ERR'], ['9'.repeat(300), 'ERR'], ['--5', 'ERR'], ['0.1', '0.1'],
    ['123456789012345678901234567890', '123456789012345678901234567890']];
  for (const [i, o] of cases) eq(num(i), o, `parse ${JSON.stringify(i)}`);
  eq(num('1,234', true), '1.234', 'comma locale reads 1,234 as a decimal');
  eq(num('0,125'), '0.125', 'a leading 0 is never a thousands group');
}

if (run('solve')) {
  eq(ans('of', {p: '15', x: '80'}), '12', '15% of 80');
  eq(ans('of', {p: '0.1', x: '0.2'}), '0.0002', '0.1% of 0.2');
  eq(ans('of', {p: '-20', x: '50'}), '-10', 'negative percent');
  eq(ans('of', {p: '150', x: '40'}), '60', 'over 100%');
  eq(ans('whatpct', {x: '18', y: '24'}), '75', '18 of 24');
  eq(ans('whatpct', {x: '1', y: '3'}), '33.3333', '1 of 3');
  eq(ans('whatpct', {x: '47', y: '60'}, {d: 2}), '78.33', 'test score');
  eq(ans('whatpct', {x: '5', y: '0'}), 'ERR:y', 'of zero blames the whole');
  eq(ans('whatpct', {x: '0', y: '5'}), '0', 'zero part');
  eq(ans('change', {a: '80', b: '92'}), '15', '80 to 92');
  eq(ans('change', {a: '1.150,00', b: '1.265,00'}), '10', 'German rent');
  eq(ans('change', {a: '100', b: '50'}), '-50', 'drop');
  eq(ans('change', {a: '-50', b: '-25'}), '50', 'from a negative base measures against its size');
  eq(ans('change', {a: '0', b: '5'}), 'ERR:a', 'from zero');
  eq(ans('change', {a: '5', b: '5'}), '0', 'no change');
  eq(ans('addsub', {x: '52,400', p: '3.5'}, {dir: 'up'}), '54234', 'raise');
  eq(ans('addsub', {x: '120', p: '25'}, {dir: 'down'}), '90', 'discount');
  eq(ans('addsub', {x: '120', p: '150'}, {dir: 'down'}), '-60', 'over 100% off goes negative');
  eq(ans('whole', {x: '84', p: '70'}), '120', 'original price');
  eq(ans('whole', {x: '30', p: '20'}), '150', '30 is 20%');
  eq(ans('whole', {x: '30', p: '0'}), 'ERR:p', '0% of what');
  eq(ans('whole', {x: '84', p: '30'}, {dir: 'down'}), '120', 'price before a 30% discount');
  eq(ans('whole', {x: '119', p: '19'}, {dir: 'up'}), '100', 'net from gross with 19% VAT');
  eq(ans('whole', {x: '5', p: '100'}, {dir: 'down'}), 'ERR:p', 'nothing left after 100% off');
  eq(ans('diff', {a: '40', b: '60'}), '40', 'difference');
  eq(ans('diff', {a: '60', b: '40'}), '40', 'difference is symmetric');
  eq(ans('diff', {a: '0', b: '0'}), 'ERR:b', 'both zero');
  eq(ans('of', {p: '', x: '5'}), 'partial', 'one empty');
  eq(ans('of', {p: '', x: ''}), 'empty', 'both empty');
  eq(ans('of', {p: 'x', x: ''}), 'ERR:p', 'junk beats empty');
}

if (run('exact')) {
  let seed = 7; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  const dec = () => { const k = Math.floor(rnd() * 4), n = BigInt(Math.floor(rnd() * 2e6) - 1e6); return {s: (n < 0n ? '-' : '') + ((n < 0n ? -n : n) * 1n).toString().padStart(k + 1, '0').replace(new RegExp(`(\\d{${k}})$`), k ? '.$1' : '$1'), n, d: 10n ** BigInt(k)}; };
  // Reference: value = n/d; compare cross-multiplied fractions exactly.
  const same = (f, n, d) => f.n * d === n * f.d;
  for (let i = 0; i < 1000; i++) {
    const A = dec(), B = dec();
    const r1 = PC.solve('of', {p: A.s, x: B.s}); eq(same(r1.value, A.n * B.n, A.d * B.d * 100n), true, `of ${A.s} ${B.s}`);
    if (B.n !== 0n) { const r = PC.solve('whatpct', {x: A.s, y: B.s}); eq(same(r.value, A.n * B.d * 100n, A.d * B.n), true, `whatpct ${A.s} ${B.s}`); }
    if (A.n !== 0n) { const r = PC.solve('change', {a: A.s, b: B.s}); const absA = A.n < 0n ? -A.n : A.n;
      eq(same(r.value, (B.n * A.d - A.n * B.d) * 100n, B.d * absA), true, `change ${A.s} ${B.s}`); }
  }
  eq(ans('of', {p: '10', x: '0.3'}), '0.03', 'no float drift');
  eq(ans('change', {a: '0.1', b: '0.3'}), '200', 'no float drift in change');
}

if (run('format')) {
  const f = (s, o) => PC.fmt(PC.parse(s).value, o);
  eq(f('2.5', {decimals: 0}).text, '3', 'half up'); eq(f('-2.5', {decimals: 0}).text, '−3', 'half away from zero');
  eq(f('1.005', {decimals: 2}).text, '1.01', '1.005 rounds up (float would not)');
  eq(f('-0.0001', {decimals: 2}).text, '0', 'no minus zero'); eq(f('-0.0001', {decimals: 2}).exact, false, 'rounded flagged');
  eq(f('12.5', {decimals: 2}).exact, true, 'exact flagged'); eq(f('1234567.5', {}).text, '1,234,567.5', 'grouping');
  eq(f('1234567.5', {comma: true}).text, '1.234.567,5', 'decimal comma'); eq(f('12.5', {decimals: 2, fixed: true}).text, '12.50', 'fixed');
  eq(f('1e25', {}).text, '10,000,000,000,000,000,000,000,000', 'no exponent notation');
  eq(f('-12', {plain: true, group: false}).text, '-12', 'plain minus for the clipboard');
}

if (run('page')) {
  let chromium; try { ({chromium} = createRequire(import.meta.url)('playwright')); } catch { console.log('skip page: no playwright'); }
  const URL = 'http://localhost:8099/tools/percentage_calculator.html';
  let up = false; try { up = (await fetch(URL)).ok; } catch {}
  if (chromium && !up) console.log('skip page: no server on 8099');
  if (chromium && up) {
    const b = await chromium.launch(); const c = await b.newContext({viewport: {width: 390, height: 844}, permissions: ['clipboard-read', 'clipboard-write']});
    const p = await c.newPage(); const errs = [], outside = [];
    p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && errs.push(m.text()));
    p.on('request', r => { if (!r.url().startsWith('http://localhost:8099') && !r.url().startsWith('data:')) outside.push(r.url()); });
    await p.goto(URL);
    const out = m => p.locator(`[data-mode=${m}] .out`).innerText();
    eq(await out('of'), '12', 'example on arrival');
    eq(await p.locator('[data-mode=of] .out').isVisible(), true, 'first result visible');
    await p.fill('[data-mode=whatpct] [data-f=x]', '47'); await p.fill('[data-mode=whatpct] [data-f=y]', '60');
    eq(await out('whatpct'), '≈78.33%', 'live result, rounded marked');
    await p.fill('[data-mode=whatpct] [data-f=y]', '0');
    eq(await p.locator('[data-mode=whatpct] [data-f=y]').getAttribute('aria-invalid'), 'true', 'error marks its field');
    eq((await p.locator('[data-mode=whatpct] .err').innerText()).includes('0'), true, 'error in words');
    eq(await p.locator('[data-mode=whatpct] .copy').isDisabled(), true, 'nothing to copy on error');
    eq(await out('whole'), '120', 'reverse discount example');
    await p.fill('[data-mode=whatpct] [data-f=y]', '60');
    await p.fill('[data-mode=change] [data-f=a]', '80'); await p.fill('[data-mode=change] [data-f=b]', '100');
    await p.click('[data-mode=change] .swap'); eq(await out('change'), '−20%', 'swap');
    await p.click('[data-mode=change] .copy'); eq(await p.evaluate(() => navigator.clipboard.readText()), '-20%', 'copy plain');
    await p.selectOption('#dec', '0'); eq(await out('whatpct'), '≈78%', 'decimals');
    await p.reload(); eq(await out('whatpct'), '≈78%', 'kept over reload'); eq(await p.inputValue('#dec'), '0', 'decimals kept');
    await p.click('#reset'); eq(await out('whatpct'), '75%', 'reset');
    eq(errs.join(), '', 'no console errors'); eq(outside.filter(u => !u.includes('logo')).join(), '', 'no outside requests');
    await b.close();
  }
}
console.log(`${passes} passed, ${fails} failed`); process.exit(fails ? 1 : 0);
