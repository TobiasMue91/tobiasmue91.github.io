#!/usr/bin/env node
// Test suite for tools/password_strength_checker.html (Password Strength Checker).
//
// Runs the page's DOM-free <script id="core"> block in Node against tools/zxcvbn-4.4.2.js, the unmodified
// zxcvbn 4.4.2 dist file the page loads from this site (nothing to install). The page promises: the verdict and
// crack times are zxcvbn's own guess counts (checked against values from zxcvbn's README / demo),
// years 2020-2039 are recognised as years, durations read correctly at every unit boundary, the
// "typical site rules" are Unicode-aware, very long input is cut at 100 characters so the tab never
// freezes, and the generator uses every chosen set, stays in bounds and refuses an empty choice.
//
//   node test/password_strength_checker.mjs

import {readFileSync} from 'fs';
import {fileURLToPath} from 'url';
import {dirname, join} from 'path';
import vm from 'vm';

const HERE = dirname(fileURLToPath(import.meta.url));
const html = readFileSync(join(HERE, '..', 'tools', 'password_strength_checker.html'), 'utf8');
const core = html.match(/<script id="core">([\s\S]*?)<\/script>/)[1];
const ctx = {}; ctx.globalThis = ctx; vm.createContext(ctx); vm.runInContext(core, ctx);
const P = ctx.PWCore;
// The page's own self-hosted copy of zxcvbn: the test exercises exactly what ships.
const zsrc = readFileSync(join(HERE, '..', 'tools', 'zxcvbn-4.4.2.js'), 'utf8');
const zm = {exports: {}}; new Function('module', 'exports', zsrc)(zm, zm.exports);
const zxcvbn = zm.exports;
if (!/<script src="zxcvbn-4\.4\.2\.js"/.test(html)) { console.log('  FAIL page does not load zxcvbn-4.4.2.js'); process.exitCode = 1; }

let fail = 0, pass = 0;
const eq = (got, want, what) => { if (JSON.stringify(got) === JSON.stringify(want)) pass++; else { fail++; console.log(`  FAIL ${what}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`); } };
const ok = (c, what) => eq(!!c, true, what);

// zxcvbn agreement (scores and guesses as zxcvbn 4.4.2 reports them)
const A = pw => P.analyze(zxcvbn, pw);
eq(A('password').score, 0, 'password score'); eq(A('password').label, 'Very weak', 'label'); eq(P.LABELS[3], 'Good', 'old label kept');
eq(A('password').parts[0].text, 'the 2nd most common password', 'rank text');
eq(A('Password1!').score, 1, 'Password1! score');
eq(A('correcthorsebatterystaple').score, 4, 'xkcd score');
eq(A('correcthorsebatterystaple').parts.length, 4, 'xkcd four words');
eq(A('123456789012').score, 1, 'digits');
eq(A('aaaaaaaaaaaaaaaaaaaa').parts[0].text, '“a” repeated 20 times', 'repeat');
eq(A('qwertyuiop').parts.some(p => /keyboard/.test(p.text)) || A('qwertyuiop').parts[0].text.includes('common password'), true, 'keyboard row');
eq(A('zxcvbnm,./').parts[0].text.includes('keyboard'), true, 'spatial');
eq(A('p@ssw0rd').parts[0].text.includes('look-alikes'), true, 'l33t');
eq(A('').empty, true, 'empty'); eq(A('').suggestions, [], 'empty no tips');
eq(A(' ').score, 0, 'space');
ok(A('ñandú€Ω日本語').score >= 2, 'unicode does not crash');
eq(A('Tr0ub4dor&3').score, 2, 'fast-hash cap: Fair'); eq(zxcvbn('Tr0ub4dor&3').score, 4, 'zxcvbn alone says 4');
eq(A('purple lamp river cactus').score, 4, 'passphrase stays very strong');
eq(A('purple lamp river cactus').parts.some(p => /^\s+$/.test(p.token)), false, 'no lone-space parts');
ok(/common/.test(A('correct horse battery staple').parts[1].text), 'spaced word named');
eq(A('Tr0ub4dor&3 ').score, 2, 'trailing space judged trimmed'); eq(A(' x ').policy.find(p=>p.id==='space').ok, false, 'rule sees raw');
// generated passwords: exact pool^length replaces zxcvbn's 10-per-character guess
{ const all = {upper: true, lower: true, digits: true, symbols: true}, g = 'aB3$' + 'xY7!'.repeat(3);
  const a = P.analyze(zxcvbn, g, {password: g, sets: all});
  eq(P.generatedGuesses(16, all).pool, 88, 'pool 26+26+10+26'); ok(Math.abs(a.log10 - 16 * Math.log10(88)) < 1e-9, 'exact guesses');
  eq(a.score, 4, 'generated 16 very strong'); ok(/exact count/.test(a.parts[0].text), 'generated part');
  ok(!P.analyze(zxcvbn, g + 'z', {password: g, sets: all}).parts.some(p => /exact count/.test(p.text)), 'edited password goes back to zxcvbn');
  eq(P.analyze(zxcvbn, '12345678', {password: '12345678', sets: {digits: true}}).score, 2, '8 random digits = 1e8: capped at Fair (seconds on a GPU)');
}
// recent years
ok(A('Summer2024').parts.some(p => p.text === 'a recent year'), '2024 is a year');
ok(A('Summer2024').guesses < zxcvbn('Summer2024').guesses / 50, 'year lowers guesses');
ok(A('2031').parts[0].text === 'a recent year', '2031');
eq(A('1999').parts[0].text, 'a recent year', '1999 (zxcvbn regex)');
// headline is offline slow hashing
const r = A('Password1!'); eq(r.headline.id, 'slow', 'headline'); eq(r.headline.seconds, r.guesses / 1e4, 'rate');
// huge input
const big = 'x9$Kq'.repeat(2000); const t0 = Date.now(); const rb = A(big);
ok(Date.now() - t0 < 2000, 'huge input fast'); eq(rb.truncated, true, 'truncated'); eq(rb.length, 10000, 'length counted');
const emoji = '🔒'.repeat(150); eq(A(emoji).length, 150, 'code points');
// durations
const D = P.duration;
eq(D(0), 'instantly'); eq(D(0.99), 'instantly'); eq(D(1), '1 second'); eq(D(59), '59 seconds'); eq(D(60), '1 minute');
eq(D(3600 * 5), '5 hours'); eq(D(86400 * 3), '3 days'); eq(D(31557600), '1 year'); eq(D(31557600 * 2500), '2,500 years');
eq(D(31557600 * 3.4e6), '3.4 million years'); eq(D(31557600 * 2e12), '2 trillion years');
eq(D(31557600 * 1e20), 'over a billion billion years'); eq(D(NaN), 'instantly');
eq(P.guessesText(3), '3'); eq(P.guessesText(18316), '18,316'); eq(P.guessesText(2.7e14), '270 trillion'); eq(P.guessesText(1e30), '10³⁰'); eq(P.guessesText(1e21), '1 sextillion');
// policy
const pol = pw => Object.fromEntries(P.policy(pw).map(x => [x.id, x.ok]));
eq(pol('Password1!'), {len12: false, lower: true, upper: true, digit: true, symbol: true, space: true}, 'policy');
eq(pol('ÄÖÜäöü١٢٣456789'), {len12: true, lower: true, upper: true, digit: true, symbol: false, space: true}, 'unicode classes');
eq(pol(' abc').space, false, 'leading space'); eq(pol('a b').symbol, false, 'inner space not symbol');
eq(pol('').len12, false, 'empty');
// generator
let seed = 7; const rnd = n => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
for (let i = 0; i < 200; i++) {
  const len = 8 + i % 25, g = P.generate(len, {upper: true, lower: true, digits: true, symbols: true}, rnd);
  if (g.length !== len || !/[A-Z]/.test(g) || !/[a-z]/.test(g) || !/\d/.test(g) || !/[^A-Za-z0-9]/.test(g)) { eq(g, 'all sets', 'gen ' + i); break; }
}
pass++;
eq(P.generate(16, {}, rnd), null, 'no sets');
eq(/^\d{20}$/.test(P.generate(20, {digits: true}, rnd)), true, 'digits only');
eq(P.generate(2, {upper: true, lower: true, digits: true}, rnd).length, 3, 'min = sets');
// the self-hosted copy is zxcvbn's published dist, byte for byte after the licence line
try { const {createRequire} = await import('module'); const f = createRequire(import.meta.url).resolve('zxcvbn/dist/zxcvbn.js'); const want = readFileSync(f, 'utf8').replace(/\n\/\/# sourceMappingURL.*\n?$/, ''); eq(zsrc.slice(zsrc.indexOf('\n') + 1).trimEnd(), want.trimEnd(), 'self-hosted copy unmodified'); } catch (e) { console.log('  (zxcvbn npm package not installed: skipped byte comparison)'); }
console.log(`${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
