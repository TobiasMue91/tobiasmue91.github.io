#!/usr/bin/env node
// Test suite for tools/css_unit_converter.html (CSS Unit Converter).
//
// The page promises a correct length in every CSS unit for the root size, parent size and viewport it states, figures
// rounded honestly (≈ when digits were dropped), and stylesheets where only the property values in the chosen unit
// change. The logic lives in the page's DOM-free <script id="core"> block, which this suite runs in Node's vm.
// What checks each promise:
//   units    the CSS Values 4 definitions (1in = 96px = 2.54cm = 25.4mm = 101.6Q = 72pt = 6pc) both ways; every pair of
//            absolute units on 3,000 random values against exact fractions worked out here from inches, rounded half
//            away from zero independently; rem/em/%/vw/vh/vmin/vmax against hand-worked cases and odd contexts
//   parse    one box as people fill it: units in any case, stray and non-breaking spaces, decimal comma, thousands in
//            three styles, a pasted declaration with !important, full-width digits, a Unicode minus, exponents,
//            dvh and friends, and the refusals (empty, junk, 1.2.3, ch, fr, an unknown unit, several values, too long)
//   format   rounding on decimal digits (1.005, 0.03125, -0.03125, 9.99995), trailing zeros, tiny values keep their
//            digits, huge ones an exponent CSS accepts, -0, the ≈ flag, and the working line under the result
//   context  settings that cannot work (0, negative, empty, absurd) are named per field
//   text     lists (bare numbers take the chosen unit, junk lines are reported by line) and stylesheets: selectors,
//            comments, strings, url(), @media conditions, 1px hairlines, negative and signed values, calc(), custom
//            properties, Q case; a 5 MB stylesheet in well under a few seconds with progress reported
//   page     (Chromium, needs `npx http-server -p 8099`) the real page on a phone: the worked example on arrival,
//            live results while typing, errors next to their field with every copy disabled, settings and presets,
//            copy, swap with undo, a shared link, the old history key read and the old darkMode key honoured, state kept
//            over a reload, a big stylesheet in the worker with cancel, no console errors, no request leaving the site
//
// No browser or server for anything but `page`, which is skipped when Chromium or the server is missing.
//
//   npm run test:cssunits                       # or: node test/css_unit_converter.mjs
//   node test/css_unit_converter.mjs units text  # named suites only

import {readFileSync} from 'fs';
import {fileURLToPath} from 'url';
import {dirname, join} from 'path';
import {createRequire} from 'module';
import vm from 'vm';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
const ALL = ['units', 'parse', 'format', 'context', 'text', 'page'];
const picked = process.argv.slice(2).filter(a => !a.startsWith('--'));
const suites = picked.length ? picked : ALL;
const arg = name => (process.argv.find(a => a.startsWith(`--${name}=`)) || '').slice(name.length + 3);
const PAGE = arg('page') || join(ROOT, 'tools', 'css_unit_converter.html');
const URL_BASE = arg('url') || 'http://localhost:8099/tools/css_unit_converter.html';

let failures = 0, passes = 0;
const check = (ok, what, detail) => { if (ok) passes++; else { failures++; console.log(`  FAIL  ${what}${detail !== undefined ? '\n          ' + detail : ''}`); } };
const J = v => JSON.stringify(v);
const eq = (got, want, what) => check(J(got) === J(want), what, `got ${J(got)}, want ${J(want)}`);
const section = name => console.log(`\n=== ${name} ===`);

const html = readFileSync(PAGE, 'utf8');
const src = html.match(/<script id="core">([\s\S]*?)<\/script>/)[1];
const ctx = {module: {exports: {}}};
vm.runInNewContext(src, ctx);
const C = ctx.module.exports;
const conv = (v, f, t, c, d = 4) => C.fmt(C.convert(v, f, t, c), d).text;

let seed = 20261203;
const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x80000000; };

// ---- exact reference: lengths as fractions of an inch, decimals as BigInt fractions -------------------------------
const gcd = (a, b) => { a = a < 0n ? -a : a; b = b < 0n ? -b : b; while (b) [a, b] = [b, a % b]; return a; };
const F = (n, d = 1n) => { const g = gcd(n, d) || 1n; const s = d < 0n ? -1n : 1n; return [s * n / g, s * d / g]; };
const INCH = {px: F(1n, 96n), pt: F(1n, 72n), pc: F(1n, 6n), in: F(1n), cm: F(50n, 127n), mm: F(5n, 127n), Q: F(5n, 508n)};
const decF = s => { const neg = s[0] === '-'; s = s.replace('-', ''); const [i, f = ''] = s.split('.'); return F((neg ? -1n : 1n) * BigInt(i + f), 10n ** BigInt(f.length)); };
// round a fraction half away from zero to d decimals, written without trailing zeros
const roundF = ([n, d], places) => {
  const neg = n < 0n; if (neg) n = -n;
  const scale = 10n ** BigInt(places), q = (n * scale * 2n + d) / (2n * d);        // floor(x·10^p + 1/2)
  let s = q.toString().padStart(places + 1, '0');
  s = s.slice(0, s.length - places) + '.' + s.slice(s.length - places);
  s = s.replace(/\.?0+$/, '');
  return (neg && s !== '0' ? '-' : '') + s;
};
const exactConv = (vs, f, t) => { const v = decF(vs), a = INCH[f], b = INCH[t]; return F(v[0] * a[0] * b[1], v[1] * a[1] * b[0]); };

// ---------------------------------------------------------------------------------------------------------------------
if (suites.includes('units')) {
  section('units');
  eq(C.UNITS, ['px', 'rem', 'em', '%', 'vw', 'vh', 'vmin', 'vmax', 'pt', 'pc', 'in', 'cm', 'mm', 'Q'], 'the fourteen units, the old eleven first');
  const def = {};
  eq([conv(1, 'in', 'px', def), conv(1, 'in', 'cm', def), conv(1, 'in', 'mm', def), conv(1, 'in', 'Q', def), conv(1, 'in', 'pt', def), conv(1, 'in', 'pc', def)],
    ['96', '2.54', '25.4', '101.6', '72', '6'], '1in = 96px = 2.54cm = 25.4mm = 101.6Q = 72pt = 6pc (the old page said 25.4002mm)');
  eq([conv(12, 'pt', 'px', def), conv(16, 'px', 'pt', def), conv(1, 'pc', 'pt', def), conv(10, 'mm', 'cm', def), conv(4, 'Q', 'mm', def)],
    ['16', '12', '12', '1', '1'], '12pt = 16px exactly (the old page said 15.999996), 1pc = 12pt, 4Q = 1mm');
  eq(conv(1, 'cm', 'px', def, 6), '37.795276', '1cm = 37.795276px');
  eq(conv(1, 'px', 'mm', def, 6), '0.264583', '1px = 0.264583mm');
  let bad = 0, first = '';
  const abs = Object.keys(INCH);
  for (let i = 0; i < 3000; i++) {
    const vs = (rnd() < 0.5 ? '-' : '') + Math.floor(rnd() * 5000) + (rnd() < 0.7 ? '.' + String(Math.floor(rnd() * 1000)).padStart(3, '0') : '');
    const f = abs[Math.floor(rnd() * abs.length)], t = abs[Math.floor(rnd() * abs.length)], d = 2 + Math.floor(rnd() * 5);
    const got = C.fmt(C.convert(parseFloat(vs), f, t, def), d).text, want = roundF(exactConv(vs, f, t), d);
    if (got !== want && want !== '0' && want !== '-0') { bad++; if (!first) first = `${vs}${f} -> ${t} at ${d}: got ${got}, want ${want}`; }
  }
  check(bad === 0, 'every pair of absolute units on 3,000 random values matches exact fractions', `${bad} differ, e.g. ${first}`);
  // relative units
  eq([conv(24, 'px', 'rem', def), conv(1.5, 'rem', 'px', def), conv(24, 'px', 'em', def), conv(24, 'px', '%', def)], ['1.5', '24', '1.5', '150'], '24px = 1.5rem = 1.5em = 150% at 16px');
  eq([conv(50, 'vw', 'px', def), conv(960, 'px', 'vw', def), conv(24, 'px', 'vh', def), conv(100, 'vh', 'px', def)], ['960', '50', '2.2222', '1080'], 'vw and vh of 1920 × 1080');
  eq([conv(10, 'vmin', 'px', def), conv(10, 'vmax', 'px', def)], ['108', '192'], 'vmin and vmax take the shorter and the longer side');
  const phone = {vw: 375, vh: 812};
  eq([conv(10, 'vmin', 'px', phone), conv(10, 'vmax', 'px', phone), conv(100, 'vw', 'rem', phone)], ['37.5', '81.2', '23.4375'], 'vmin and vmax on a portrait phone');
  const c10 = {root: 10, parent: 20};
  eq([conv(24, 'px', 'rem', c10), conv(24, 'px', 'em', c10), conv(1, 'rem', 'em', c10), conv(50, '%', 'px', c10)], ['2.4', '1.2', '0.5', '10'], 'rem and em from their own settings (root 10, parent 20)');
  const box = {pctOf: 'width', container: 1200};
  eq([conv(300, 'px', '%', box), conv(25, '%', 'px', box), conv(33, '%', 'rem', box)], ['25', '300', '24.75'], '% of a 1200px container when chosen');
  eq(conv(16, 'px', 'rem', {root: 18}), '0.8889', 'a root of 18: 16px ≈ 0.8889rem');
  eq(conv(16, 'px', 'rem', {root: 0.5}), '32', 'a root below 1px still divides');
  eq(conv(0, 'px', 'rem', def), '0', '0 is 0, not a dash (the old page showed —)');
  eq(conv(-8, 'px', 'rem', def), '-0.5', 'negative values convert (negative margins)');
  for (const u of C.UNITS) {
    const back = C.convert(C.convert(37.25, 'px', u, def), u, 'px', def);
    check(Math.abs(back - 37.25) < 1e-9, `round trip px -> ${u} -> px`, back);
  }
  eq(C.convertAll(16, 'px', def).rem, 1, 'convertAll gives every unit');
}

// ---------------------------------------------------------------------------------------------------------------------
if (suites.includes('parse')) {
  section('parse');
  const ok = (t, v, u, what) => { const r = C.parseLength(t); check(r.ok && r.value === v && r.unit === u, `${what}: ${J(t)} -> ${v} ${u}`, J(r)); return r; };
  const no = (t, code, what, re) => { const r = C.parseLength(t); check(!r.ok && r.code === code && (!re || re.test(r.msg)), `${what}: ${J(t)} refused (${code})`, J(r)); return r; };
  ok('24', 24, null, 'a bare number takes the menu unit');
  ok('24px', 24, 'px', 'number and unit');
  ok('  24 PX ', 24, 'px', 'spaces and capitals');
  ok('1,5rem', 1.5, 'rem', 'decimal comma');
  ok('1,25', 1.25, null, 'decimal comma, two decimals');
  ok('.5em', 0.5, 'em', 'leading dot');
  ok('5.', 5, null, 'trailing dot');
  ok('-8px', -8, 'px', 'negative');
  ok('−8px', -8, 'px', 'Unicode minus');
  ok('+4pt', 4, 'pt', 'plus sign');
  ok('24 px', 24, 'px', 'non-breaking space');
  ok('１６ｐｘ', 16, 'px', 'full-width digits and letters');
  ok('1e3px', 1000, 'px', 'exponent');
  ok('100 %', 100, '%', 'percent with a space');
  ok('2Q', 2, 'Q', 'Q');
  ok('2q', 2, 'Q', 'q in lower case');
  ok('12 points', 12, 'pt', 'a unit in words');
  ok('3 pixels', 3, 'px', 'pixels');
  ok('2"', 2, 'in', 'inch mark');
  ok('font-size: 14px;', 14, 'px', 'a pasted declaration');
  ok('margin-top: -1.5rem !important;', -1.5, 'rem', 'with !important');
  ok('--gap: 8px', 8, 'px', 'a custom property');
  ok('-0px', 0, 'px', 'minus zero is zero');
  let r = ok('1,000px', 1000, 'px', 'comma before three digits: thousands');
  check(/thousands/.test(r.note || ''), '  and says how it was read', r.note);
  ok('1.000,5px', 1000.5, 'px', 'German thousands and decimal');
  ok('1,000.5px', 1000.5, 'px', 'English thousands and decimal');
  ok('1 000px', 1000, 'px', 'space as thousands');
  r = ok('50dvh', 50, 'vh', 'dvh');
  check(/vh/.test(r.note || ''), '  noted as vh of the viewport set', r.note);
  ok('10svw', 10, 'vw', 'svw');
  no('', 'empty', 'empty');
  no('   ', 'empty', 'only spaces');
  no('abc', 'number', 'no number', /number/);
  no('px', 'number', 'a unit alone');
  no('1.2.3px', 'number', 'three dots', /one number/);
  no('24 pixles', 'unit', 'a typo in the unit', /isn’t a CSS unit/);
  no('3ch', 'unit', 'ch needs the font', /font/);
  no('2ex', 'unit', 'ex needs the font', /font/);
  no('1fr', 'unit', 'fr has no length', /grid/);
  no('45deg', 'unit', 'an angle', /angle/);
  no('10cqw', 'unit', 'container query units', /container/);
  no('8px 16px', 'many', 'two values', /one value/);
  no('9'.repeat(400) + 'px', 'long', 'far too long');
  no('1e400px', 'big', 'beyond a double');
}

// ---------------------------------------------------------------------------------------------------------------------
if (suites.includes('format')) {
  section('format');
  const f = (n, d, want, exact, what) => { const r = C.fmt(n, d); check(r.text === want && (exact === undefined || r.exact === exact), `${what}: ${n} at ${d} -> ${want}${exact === undefined ? '' : exact ? ' exact' : ' ≈'}`, J(r)); };
  f(1.5, 4, '1.5', true, 'trailing zeros go');
  f(1.005, 2, '1.01', false, 'half up on the decimal digits, not the binary ones');
  f(0.03125, 4, '0.0313', false, 'half away from zero');
  f(-0.03125, 4, '-0.0313', false, 'negative halves away from zero too');
  f(9.99995, 4, '10', false, 'carry through the nines');
  f(2 / 3, 4, '0.6667', false, 'two thirds');
  f(0.1 + 0.2, 4, '0.3', true, 'float noise is not a rounding');
  f(0, 4, '0', true, 'zero');
  f(-0, 4, '0', true, 'minus zero');
  f(1e-7, 4, '1e-7', true, 'tiny values keep their digits instead of showing 0');
  f(0.00001234, 4, '0.00001234', true, 'small values in plain digits');
  f(6.25e18, 4, '6.25e18', true, 'past 1e15 an exponent, which CSS accepts');
  f(1e20 / 19.2, 4, '5.20833e18', false, '  marked ≈ when digits go');
  f(123456789012.5, 4, '123456789012.5', true, 'below 1e15 plain digits');
  f(1e22, 4, '1e22', true, 'a round huge value');
  f(123456789.123456, 4, '123456789.1235', false, 'many digits');
  f(1 / 3, 6, '0.333333', false, 'six decimals');
  eq(C.fmt(Infinity).text, '—', 'infinity is never shown as a number');
  eq(C.working(24, 'px', 'rem', {}), '24px ÷ 16px (root font size) = 1.5rem', 'working: px to rem');
  eq(C.working(1.5, 'rem', 'px', {}), '1.5rem × 16px (root font size) = 24px', 'working: rem to px');
  eq(C.working(13.5, 'pt', 'rem', {}), '13.5pt = 18px = 1.125rem', 'working: through px');
  eq(C.working(24, 'px', 'vh', {}), '24px ÷ 10.8px (1% of 1080px viewport height) ≈ 2.2222vh', 'working: ≈ when rounded');
  eq(C.basis('%', {}).why, '1% of 16px parent font', 'basis names the % reference');
  eq(C.basis('%', {pctOf: 'width', container: 900}).why, '1% of 900px container', '  or the container');
}

// ---------------------------------------------------------------------------------------------------------------------
if (suites.includes('context')) {
  section('context');
  eq(C.checkContext({}), {}, 'defaults are fine');
  eq(Object.keys(C.checkContext({root: 0})), ['root'], 'a root of 0 is named');
  eq(Object.keys(C.checkContext({parent: -4, vw: NaN})), ['parent', 'vw'], 'negative and empty are named per field');
  check(/more than 0/.test(C.checkContext({vh: 0}).vh), 'in plain words', C.checkContext({vh: 0}).vh);
  eq(Object.keys(C.checkContext({container: 1e12})), ['container'], 'absurd sizes are refused');
}

// ---------------------------------------------------------------------------------------------------------------------
if (suites.includes('text')) {
  section('text');
  const T = (text, o) => C.convertText(text, Object.assign({from: 'px', to: 'rem'}, o || {}));
  let r = T('16px\n1.5rem\n  100 %  \n50VW\n-5px\nabc\n1,5px\n1.2.3px\n10 pt\n\n2Q\n3em;\n24');
  eq(r.mode, 'list', 'a list is a list');
  eq(r.text, '1rem\n1.5rem\n  100 %  \n60rem\n-0.3125rem\nabc\n0.0938rem\n1.2.3px\n0.8333rem\n\n0.1181rem\n3rem\n1.5rem',
    'every length becomes rem; bare numbers count as px; junk and % (a share of what?) stay');
  eq(r.converted, 8, '  8 converted: a line already in rem is not counted');
  eq(r.marks.length, 8, '  nor marked');
  eq(r.skipped.map(s => s.line), [3, 6, 8], '  junk lines reported by line number (the old page dropped them silently)');
  eq(T('16\n24', {to: 'pt'}).text, '12pt\n18pt', 'list to pt');
  eq(T('1rem\r\n2rem', {to: 'px'}).text, '16px\n32px', 'Windows line ends');
  const css = `.card {\n  padding: 24px 16px;\n  margin: 0 auto -8px;\n  border: 1px solid #ddd;\n  background: url(a-8px.png);\n  font-size: 14px; /* was 10px */\n  content: "4px";\n  width: calc(100% - 32px);\n  --gap: 8px;\n  top: +4px;\n  outline: 0.5px dotted;\n}\n@media (min-width: 768px) {\n  .card { padding: 32px; }\n}\n.mt-8px:hover { margin-top: 0px }`;
  r = T(css);
  eq(r.mode, 'css', 'CSS is CSS');
  eq(r.text, `.card {\n  padding: 1.5rem 1rem;\n  margin: 0 auto -0.5rem;\n  border: 1px solid #ddd;\n  background: url(a-8px.png);\n  font-size: 0.875rem; /* was 10px */\n  content: "4px";\n  width: calc(100% - 2rem);\n  --gap: 0.5rem;\n  top: +0.25rem;\n  outline: 0.5px dotted;\n}\n@media (min-width: 768px) {\n  .card { padding: 2rem; }\n}\n.mt-8px:hover { margin-top: 0rem }`,
    'values convert; selectors, comments, strings, url(), @media conditions and hairlines do not');
  eq([r.converted, r.media, r.hairlines], [9, 1, 2], '  counts: converted, left in @media, hairlines kept');
  eq(r.marks.map(m => r.text.slice(m[0], m[1])).slice(0, 3), ['1.5rem', '1rem', '-0.5rem'], '  marks point at the new values');
  check(r.marks.every(m => m[2] === true), '  every value exact, so none marked rounded');
  eq(T('15px\n10pt', {to: 'rem'}).others, 1, 'a list line in a third unit is counted, so the page can say so');
  eq(T('a{b:1px 3px}', {hairlines: false}).marks.map(m => m[2]), [true, true], 'marks carry whether the figure is exact');
  eq(T('a{b:1px}', {to: 'vh', hairlines: false}).marks.map(m => m[2]), [false], '  or rounded');
  r = T(css, {hairlines: false, media: true});
  check(/border: 0\.0625rem/.test(r.text) && /min-width: 48rem/.test(r.text), 'both options off and on: hairlines and @media convert', r.text);
  eq(T('a { margin: var(--space-8px) 8px; grid-area: icon-2px }').text, 'a { margin: var(--space-8px) 0.5rem; grid-area: icon-2px }', 'names that end in a length stay names');
  eq(T('padding: 8px 16px; margin: 4px').text, 'padding: 0.5rem 1rem; margin: 0.25rem', 'declarations without braces (a style attribute)');
  eq(T('a { width: 2in }', {from: 'in', to: 'cm'}).text, 'a { width: 5.08cm }', 'other units: in to cm');
  eq(T('a { width: 2Q; height: 2q }', {from: 'Q', to: 'mm'}).text, 'a { width: 0.5mm; height: 0.5mm }', 'Q in either case');
  eq(T('a { width: 2REM }', {from: 'rem', to: 'px'}).text, 'a { width: 32px }', 'units in capitals');
  eq(T('@import url("x.css"); a{b:1px 2px}').text, '@import url("x.css"); a{b:1px 0.125rem}', '@import untouched');
  eq(T('a{b:"unterminated 4px\n;c:8px}').text, 'a{b:"unterminated 4px\n;c:0.5rem}', 'an unterminated string ends at the line');
  eq(T('a{b:8px /* open comment 8px').text, 'a{b:0.5rem /* open comment 8px', 'an open comment runs to the end');
  eq(T('').converted, 0, 'empty text');
  // big
  const block = '.c{padding:24px 16px;margin:0 auto -8px;font-size:14px}\n';
  const bigText = block.repeat(Math.ceil(5e6 / block.length));
  let calls = 0;
  const t0 = Date.now();
  r = C.convertText(bigText, {from: 'px', to: 'rem'}, () => calls++);
  const ms = Date.now() - t0;
  check(r.converted === bigText.split('\n').length * 4 - 4, 'a 5 MB stylesheet converts every value', r.converted);
  check(calls > 10, '  reporting progress', calls);
  check(ms < 4000, `  in ${ms} ms`);
}

// ---------------------------------------------------------------------------------------------------------------------
if (suites.includes('page')) {
  section('page');
  let chromium = null;
  try { chromium = createRequire(import.meta.url)('playwright').chromium; } catch (e) { /* not installed */ }
  let up = false;
  try { up = (await fetch(URL_BASE, {method: 'HEAD'})).ok; } catch (e) { /* no server */ }
  if (!chromium || !up) console.log(`  skipped: ${!chromium ? 'Playwright not found' : 'no server at ' + URL_BASE + ' (npx http-server -p 8099)'}`);
  else await pageSuite(chromium);
}

async function pageSuite(chromium) {
  const browser = await chromium.launch();
  const origin = new URL(URL_BASE).origin;
  const bctx = await browser.newContext({viewport: {width: 390, height: 844}, deviceScaleFactor: 2, isMobile: true, hasTouch: true});
  await bctx.grantPermissions(['clipboard-read', 'clipboard-write'], {origin});
  const page = await bctx.newPage();
  const problems = [], outside = [];
  page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') problems.push(m.text()); });
  page.on('pageerror', e => problems.push(e.message));
  page.on('request', q => { const u = q.url(); if (!u.startsWith(origin) && !u.startsWith('blob:') && !u.startsWith('data:')) outside.push(u); });
  const txt = sel => page.$eval(sel, e => e.textContent.trim());
  const type = async (sel, v) => { await page.fill(sel, ''); await page.type(sel, v); };
  const rowv = u => page.$eval(`.row[data-u="${u}"] .v`, e => e.textContent);
  const clip = () => page.evaluate(() => navigator.clipboard.readText());
  const num = async () => (await txt('#num')).replace(/[a-z%]+$/i, '');
  const top = () => page.$eval('#how', e => Math.round(e.getBoundingClientRect().top));

  await page.goto(URL_BASE);
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.waitForTimeout(150);

  eq(await page.inputValue('#val'), '24', 'arrival: the worked example 24px');
  eq(await txt('#num'), '1.5rem', '  is 1.5rem, the unit with the number');
  eq(await page.inputValue('#to'), 'rem', '  rem');
  check(/Example/.test(await txt('#msg')), '  and says it is an example');
  eq(await txt('#how'), '24px ÷ 16px (root font size) = 1.5rem', '  with the working');
  check(/root font 16px.*viewport 390×844/.test(await txt('#sum')), '  the assumptions in one line, with a phone viewport on a phone', await txt('#sum'));
  check(await page.$eval('#val', e => e.inputMode === 'decimal'), '  number keyboard on phones');
  check(await page.$eval('#how', e => e.getBoundingClientRect().bottom < innerHeight), '  the result and its working without scrolling');
  eq(await page.evaluate(() => localStorage.getItem('cssUnitConverter.v1')), null, '  an untouched example is not stored');

  await page.tap('#val');
  await page.keyboard.type('28');
  eq([await page.inputValue('#val'), await num()], ['28', '1.75'], 'tapping the box and typing replaces the example (28px = 1.75rem)');
  const y0 = await top();
  await type('#val', '13,5pt');
  eq(await page.inputValue('#from'), 'pt', 'typing 13,5pt: the unit menu follows');
  eq(await num(), '1.125', '  1.125rem, live');
  eq(await rowv('px'), '18', '  18px in the table');
  await type('#val', '24');
  eq([await page.inputValue('#from'), await num()], ['px', '1.5'], '  a typed unit lasts only while it is typed: 24 is px again, 1.5rem');
  await type('#val', '24 pixles');
  check(await page.$eval('#conv', e => e.classList.contains('bad')), 'a bad unit: the field is marked');
  check(/isn’t a CSS unit/.test(await txt('#msg')), '  the message under it says why', await txt('#msg'));
  check(await page.$eval('#copy', e => e.disabled) && await page.$eval('.row[data-u=px]', e => e.disabled), '  every copy is disabled');
  eq(await top(), y0, '  nothing below moved');
  await type('#val', '');
  check(!await page.$eval('#conv', e => e.classList.contains('bad')), 'empty is not an error');
  await type('#val', '1440');
  await page.selectOption('#from', 'px');
  await page.selectOption('#to', 'rem');
  eq(await num(), '90', '1440px = 90rem');
  await page.click('#change');
  await type('#root', '0');
  check(/more than 0/.test(await page.$eval('#e-root', e => e.textContent)), 'a root of 0: said next to the field');
  eq(await rowv('rem'), '—', '  rem has no value');
  eq(await rowv('pt'), '1080', '  pt still does');
  await type('#root', '10');
  eq(await num(), '144', 'root 10: 1440px = 144rem');
  await page.click('#pres button[data-i="1"]');
  eq(await rowv('vw'), '384', 'small phone preset (375 wide): 1440px = 384vw');
  await page.click('#reset');
  eq(await num(), '90', 'reset');

  await page.click('.row[data-u="pt"]');
  await page.waitForTimeout(100);
  eq(await clip(), '1080pt', 'a row copies its value with the unit');
  await page.click('#copy');
  await page.waitForTimeout(100);
  eq(await clip(), '90rem', 'Copy copies the result');
  await page.click('#swap');
  eq([await page.inputValue('#val'), await page.inputValue('#from'), await num(), await page.inputValue('#to')], ['90', 'rem', '1440', 'px'], 'swap turns it round');
  await page.focus('#val');
  await page.keyboard.press('Control+z');
  eq(await page.inputValue('#val'), '1440', '  and undo gives the typed value back');

  await page.click('#share');
  await page.waitForTimeout(100);
  const link = await clip();
  check(/\?v=1440rem&to=px&vw=390&vh=844$/.test(link), 'Copy link carries value, unit, target and the viewport', link);
  await page.goto(URL_BASE + '?v=12pt&to=px&root=20');
  await page.waitForTimeout(150);
  eq([await num(), await rowv('rem')], ['16', '0.8'], 'a link opens on its value, unit and settings');

  // old keys
  await page.evaluate(() => { localStorage.clear(); localStorage.setItem('conversionHistory', JSON.stringify([{value: 16, unit: 'px', result: '1rem', time: 1}, {value: null, unit: 'px', result: 'Infinityrem', time: 2}])); localStorage.setItem('darkMode', 'true'); });
  await page.goto(URL_BASE);
  await page.waitForTimeout(150);
  eq(await page.$eval('#hist', e => e.textContent.replace(/×/g, '|')), '16px → 1rem|', 'the old history key is read, broken entries dropped');
  eq(await page.$eval('html', e => e.dataset.theme), 'dark', 'the old darkMode key is honoured');
  await page.evaluate(() => localStorage.setItem('conversionHistory', '{broken'));
  await page.reload();
  await page.waitForTimeout(150);
  eq(await num(), '1.5', 'a broken history key does not break the page (it did)');

  // kept over a reload
  await type('#val', '18');
  await page.click('#change');
  await type('#root', '20');
  await page.fill('#sin', 'a { margin: 40px }');
  await page.waitForTimeout(200);
  await page.reload();
  await page.waitForTimeout(150);
  eq([await page.inputValue('#val'), await page.inputValue('#root'), await txt('#sout')], ['18', '20', 'a { margin: 2rem }'], 'value, settings and pasted text survive a reload');

  // big sheet: worker, progress, cancel
  const big = '.c{padding:24px 16px}\n'.repeat(400000);
  await page.evaluate(t => { const el = document.getElementById('sin'); el.value = t; el.dispatchEvent(new Event('input')); }, big);
  await page.waitForTimeout(150);
  const busy = await page.$eval('#scancel', e => !e.hidden);
  check(busy, 'a 8 MB stylesheet runs in the background with a Cancel');
  if (busy) {
    await page.click('#scancel');
    check(/Stopped/.test(await txt('#sstat')), '  and stops when asked', await txt('#sstat'));
  }
  await page.evaluate(() => { const el = document.getElementById('sin'); el.dispatchEvent(new Event('input')); });
  await page.waitForFunction(() => /converted/.test(document.getElementById('sstat').textContent), null, {timeout: 20000}).catch(() => {});
  check(/800,000 values converted/.test(await txt('#sstat')), '  or finishes', await txt('#sstat'));
  await page.evaluate(() => { const el = document.getElementById('sin'); el.value = ''; el.dispatchEvent(new Event('input')); });

  eq(problems, [], 'no console errors or warnings');
  eq(outside, [], 'no request leaves the site');
  await browser.close();
}

console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
