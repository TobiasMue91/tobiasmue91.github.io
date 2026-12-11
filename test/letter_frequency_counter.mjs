#!/usr/bin/env node
// Test suite for tools/letter_frequency_counter.html (Letter Frequency Counter).
//
// Runs the page's DOM-free <script id="core"> block in Node. The tool promises that a letter is whatever
// Unicode calls a letter, in any alphabet (digits, spaces, punctuation and emoji are not), that capitals
// and small letters count together unless asked, that percentages are of the letters counted and are
// rounded once, that pairs and triples overlap and stop at a space unless asked to run across, that the
// index of coincidence is Σ n(n−1) / N(N−1), that the reference figures are the ones Wikipedia's
// "Letter frequency" article prints (English after Lewand, Cryptological Mathematics, 2000), and that
// a Caesar shift is only claimed when English fits one shift clearly better than every other, and
// what is copied or downloaded is what the table shows, safe to open in a spreadsheet.
// No browser, no server.
//
//   node test/letter_frequency_counter.mjs                 # everything
//   node test/letter_frequency_counter.mjs letters ngrams  # named suites only
//
// Suites: letters, unicode, case, fold, ngrams, chars, ic, percent, reference, shift, export, huge.

import {readFileSync} from 'fs';
import {fileURLToPath} from 'url';
import {dirname, join} from 'path';
import vm from 'vm';

const HERE = dirname(fileURLToPath(import.meta.url));
const PAGE = join(HERE, '..', 'tools', 'letter_frequency_counter.html');
const ALL = ['letters', 'unicode', 'case', 'fold', 'ngrams', 'chars', 'ic', 'percent', 'reference', 'shift', 'export', 'huge'];
const picked = process.argv.slice(2).filter(a => !a.startsWith('--'));
const suites = picked.length ? picked : ALL;

let failures = 0, passes = 0;
const check = (ok, what, detail) => { if (ok) passes++; else { failures++; console.log(`  FAIL  ${what}${detail ? '\n          ' + detail : ''}`); } };
const eq = (got, want, what) => check(JSON.stringify(got) === JSON.stringify(want), what, `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
const near = (got, want, what, tol = 1e-9) => check(Math.abs(got - want) <= tol, what, `got ${got}, want ${want}`);
const section = name => console.log(`\n=== ${name} ===`);

const html = readFileSync(PAGE, 'utf8');
const src = html.match(/<script id="core">([\s\S]*?)<\/script>/)[1];
const ctx = {module: {exports: {}}, Intl};
vm.runInNewContext(src, ctx);
const C = ctx.module.exports;
const A = (t, o, cb) => C.analyze(t, o, cb);
// {label: count} of everything counted (zeros left out)
const counts = r => Object.fromEntries(r.items.filter(i => i.count).map(i => [i.label, i.count]).sort((a, b) => a[0] < b[0] ? -1 : 1));
const labels = r => r.items.map(i => i.label);

if (suites.includes('letters')) {
  section('letters');
  let r = A('Hello, World!');
  eq(r.total, 10, 'Hello, World! has 10 letters');
  eq(counts(r), {D: 1, E: 1, H: 1, L: 3, O: 2, R: 1, W: 1}, 'Hello, World! counts');
  eq(r.distinct, 7, 'seven different letters');
  eq(C.ranking(r.items).join(''), 'LODEHRW', 'ranking: count first, ties in alphabet order');
  eq(r.items.length, 26, 'the whole A–Z is listed, zeros included');
  eq(labels(r).join(''), 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', 'listed in alphabet order');

  r = A('The quick brown fox jumps over the lazy dog');
  eq([r.total, r.distinct], [35, 26], 'pangram: 35 letters, all 26');
  eq([counts(r).O, counts(r).E, counts(r).H, counts(r).U], [4, 3, 2, 2], 'pangram: o4 e3 h2 u2');

  r = A('AAAaaa bbb');
  eq(counts(r), {A: 6, B: 3}, 'capitals and small letters together by default');

  for (const t of ['', '   ', '\n\t\r\n', null, undefined]) {
    r = A(t);
    eq([r.total, r.empty, r.items.length, r.ic], [0, true, 26, null], `empty input ${JSON.stringify(t)}: nothing counted, A–Z shown at zero`);
  }
  r = A('12345 !!! ??? 2026-12-10 €100,50');
  eq([r.total, r.empty, r.items.every(i => i.count === 0)], [0, false, true], 'digits and punctuation are not letters');
  eq(counts(A('a\tb\nc\r\nd')), {A: 1, B: 1, C: 1, D: 1}, 'tabs and line breaks separate letters, nothing more');
  eq(A('😀 emoji ✓ test').total, 9, 'emoji and symbols are not letters');
  eq(A('\ud800 a \udfff').total, 1, 'a lone surrogate is skipped, not a crash');
}

if (suites.includes('unicode')) {
  section('unicode');
  let r = A('Straße über café naïve');
  eq(r.total, 19, 'accented letters and ß are letters of their own');
  eq([counts(r)['ẞ'], counts(r)['Ü'], counts(r)['É'], counts(r)['Ï']], [1, 1, 1, 1], 'ß ü é ï each counted once, ß shown as capital ẞ');
  eq(labels(r).slice(26).join(''), 'ẞÉÏÜ', 'after A–Z come the other letters in code-point order');
  eq(r.items.length, 30, 'A–Z plus the four extra letters');

  r = A('Привет мир');
  eq(r.total, 9, 'Cyrillic letters count');
  eq(counts(r), {'В': 1, 'Е': 1, 'И': 2, 'М': 1, 'П': 1, 'Р': 2, 'Т': 1}, 'Привет мир counts, shown in capitals');
  eq(r.items.length, 7, 'no A–Z zero rows for a text without Latin letters');

  r = A('Hello Привет');
  eq(r.items.length, 26 + 6, 'mixed Latin and Cyrillic: A–Z then the Cyrillic letters used');
  eq(labels(r)[26], 'В', 'Cyrillic after Z');

  eq(A('café').total, 4, 'e + combining acute is one letter (é), not two');
  eq(counts(A('café'))['É'], 1, 'decomposed é counts as é');
  eq(A('日本語のテキスト').total, 8, 'Chinese and Japanese characters are letters');
  eq(A('नमस्ते').total, 4, 'Devanagari: consonants count, vowel signs and virama do not');
  eq(A('مرحبا').total, 5, 'Arabic letters count');

  r = A('ΣΟΦΟΣ σοφός');
  eq(counts(r)['Σ'], 3, 'Σ and σ are one letter');
  eq(counts(r)['ς'], 1, 'final ς stays its own row and is labelled ς, not a second Σ');
  eq(new Set(labels(r)).size, labels(r).length, 'no two rows share a label');
  r = A('straße STRASSE');
  eq(counts(r)['ẞ'], 1, 'ß is labelled with capital ẞ, not SS');
  eq(counts(r).S, 4, 'SS in capitals is two S (plus the s of straße)');
  eq(new Set(labels(A('İstanbul Iİiı'))).size, labels(A('İstanbul Iİiı')).length, 'Turkish dotted and dotless I never share a label');
}

if (suites.includes('case')) {
  section('case');
  let r = A('AAAaaa bbb', {caseSensitive: true});
  eq(counts(r), {A: 3, a: 3, b: 3}, 'case-sensitive keeps A and a apart');
  eq(r.items.length, 52, 'case-sensitive lists A–Z and a–z');
  eq(labels(r).slice(0, 4).join(''), 'AaBb', 'capital before small letter');
  eq(r.items.every(i => i.ref === undefined), true, 'no reference column while case-sensitive');
  eq(counts(A('Hello', {caseSensitive: true})), {H: 1, e: 1, l: 2, o: 1}, 'Hello case-sensitive');
  r = A('Hello, World!', {unit: 'bigram', caseSensitive: true});
  eq(counts(r).He, 1, 'case-sensitive pairs keep their case');
}

if (suites.includes('fold')) {
  section('fold');
  let r = A('Straße über café naïve', {fold: true});
  eq(r.total, 20, 'ß becomes ss: one letter more');
  eq([counts(r).S, counts(r).E, counts(r).U, counts(r).I], [3, 4, 1, 1], 'é→e, ü→u, ï→i, ß→ss');
  eq(r.items.length, 26, 'folded Latin text lists only A–Z');
  eq(counts(A('Æsir Œuvre Øl Łódź', {fold: true})), {A: 1, D: 1, E: 3, I: 1, L: 2, O: 3, R: 2, S: 1, U: 1, V: 1, Z: 1}, 'æ œ ø ł ó ź folded');
  eq(counts(A('Привет', {fold: true}))['Е'], 1, 'folding leaves Cyrillic alone');
  eq(counts(A('йё', {fold: true})), {'Е': 1, 'И': 1}, 'й and ё fold to и and е, as their decomposition says');
}

if (suites.includes('ngrams')) {
  section('ngrams');
  let r = A('the cat, the hat', {unit: 'bigram'});
  eq(counts(r), {AT: 2, CA: 1, HA: 1, HE: 2, TH: 2}, 'pairs stay inside words');
  eq(r.total, 8, 'eight pairs');
  eq(r.items.length, 5, 'n-gram list holds only what occurs');
  eq(counts(A('aaaa', {unit: 'bigram'})), {AA: 3}, 'pairs overlap: aaaa holds three AA');
  eq(counts(A('abcd', {unit: 'trigram'})), {ABC: 1, BCD: 1}, 'triples overlap');
  eq(A('a b c', {unit: 'bigram'}).total, 0, 'no pairs across spaces by default');
  eq(counts(A('a b c', {unit: 'bigram', across: true})), {AB: 1, BC: 1}, 'pairs across spaces when asked');
  eq(A('WKHTX LFNEU', {unit: 'bigram', across: true}).total, 9, 'cipher in groups of five: 9 pairs across the gap');
  eq(counts(A("don't", {unit: 'bigram'})), {DO: 1, ON: 1}, "an apostrophe breaks a pair: do, on, then a lone t");
  eq(counts(A('aß', {unit: 'bigram', fold: true})), {AS: 1, SS: 1}, 'folded ß makes two letters inside a pair');
  eq(A('x', {unit: 'trigram'}).total, 0, 'too short for a triple: nothing, no crash');
  eq(A('12 34', {unit: 'bigram'}).total, 0, 'digits make no pairs');
  eq(A('the then', {unit: 'trigram'}).items.map(i => i.label).sort(), ['HEN', 'THE'], 'trigram labels');
  eq(C.byCount(A('the cat, the hat', {unit: 'bigram'}).items).map(i => i.label), ['AT', 'HE', 'TH', 'CA', 'HA'], 'pairs ranked by count, ties alphabetical');
  eq(A('the', {unit: 'bigram'}).ic, null, 'no index of coincidence for pairs');
  const ub = C.byKey(A('über ubiq', {unit: 'bigram'}).items).map(i => i.label);
  check(Math.abs(ub.indexOf('ÜB') - ub.indexOf('UB')) === 1, 'ÜB sorts beside UB, not after Z', JSON.stringify(ub));
}

if (suites.includes('chars')) {
  section('chars');
  let r = A('Hello, World!', {unit: 'char'});
  eq(r.total, 12, 'all characters but the space');
  eq([counts(r)[','], counts(r)['!'], counts(r).l], [1, 1, 3], 'punctuation counted; letters in small case');
  r = A('Hello, World!', {unit: 'char', spaces: true});
  eq([r.total, counts(r).space], [13, 1], 'spaces when asked, named "space"');
  r = A('a\tb\nc\r\nd\re', {unit: 'char', spaces: true});
  eq([counts(r).tab, counts(r)['line break']], [1, 3], 'LF, CRLF and CR are one kind of line break');
  eq(A('   ', {unit: 'char'}).total, 0, 'only spaces: nothing counted without the spaces option');
  eq(A('   ', {unit: 'char', spaces: true}).total, 3, 'three spaces when asked');
  r = A('👨‍👩‍👧 🇩🇪 👍🏽 é', {unit: 'char'});
  eq(r.total, 4, 'a family, a flag, a toned thumb and e+accent are one character each');
  eq(counts(A('😀😀', {unit: 'char'}))['😀'], 2, 'emoji counted');
  eq(counts(A('Aa', {unit: 'char'})).a, 2, 'case folded by default');
  eq(counts(A('Aa', {unit: 'char', caseSensitive: true})), {A: 1, a: 1}, 'case kept when asked');
  eq(counts(A('a b​c', {unit: 'char', spaces: true})), {a: 1, b: 1, c: 1, 'no-break space': 1, 'zero-width space': 1}, 'invisible characters get names');
  eq(counts(A('12345 !!! ???', {unit: 'char'})), {'!': 3, '1': 1, '2': 1, '3': 1, '4': 1, '5': 1, '?': 3}, 'digits and punctuation');
  eq(A('x', {unit: 'char'}).ic, null, 'no index of coincidence for characters');
}

if (suites.includes('ic')) {
  section('ic');
  near(A('aabb').ic, 4 / 12, 'aabb: (2+2)/(4·3)');
  near(A('Hello, World!').ic, 8 / 90, 'Hello, World!: 8/90');
  near(A('abcdefghijklmnopqrstuvwxyz').ic, 0, 'every letter once: 0');
  near(A('eeee').ic, 1, 'one letter only: 1');
  eq(A('a').ic, null, 'one letter: undefined, not NaN');
  const pg = A('The quick brown fox jumps over the lazy dog');
  near(pg.ic, (4 * 3 + 3 * 2 + 4 * 2 * 1) / (35 * 34), 'pangram by hand');
  near(A('AAAaaa bbb', {caseSensitive: true}).ic, (6 + 6 + 6) / (9 * 8), 'case-sensitive IC uses the case-sensitive counts');
}

if (suites.includes('percent')) {
  section('percent');
  const r = A('aab');
  near(r.items[0].pct, 200 / 3, 'a is 2/3');
  eq([C.fmtPct(200 / 3, 2, 3), C.fmtPct(100 / 3, 1, 3)], ['66.67', '33.33'], 'two places, rounded');
  eq(C.fmtPct(0, 0, 5), '0.00', 'zero');
  eq(C.fmtPct(100 / 30000, 1, 30000), '<0.01', 'tiny share is "<0.01", not 0.00');
  eq(C.fmtPct(100, 5, 5), '100.00', 'all of it');
  eq(C.fmtPct(99.999, 99999, 100000), '99.99', 'never "100.00" when something else was counted');
  eq(C.fmtPct(0.005, 1, 20000), '0.01', 'exactly 0.005 % shows 0.01');
  for (const t of ['Hello, World!', 'Straße über café naïve', 'Привет мир', 'x'.repeat(7) + 'y'.repeat(3) + 'z'.repeat(13)]) {
    const s = A(t).items.reduce((a, i) => a + i.pct, 0);
    near(s, 100, `shares add up to 100 (${t.slice(0, 12)})`, 1e-9);
  }
  near(A('the cat', {unit: 'bigram'}).items.reduce((a, i) => a + i.pct, 0), 100, 'pair shares add up to 100', 1e-9);
}

if (suites.includes('reference')) {
  section('reference');
  const en = C.REF.en.freq;
  eq([en.e, en.t, en.a, en.z, en.q], [12.702, 9.056, 8.167, 0.074, 0.095], 'English after Lewand as Wikipedia prints it');
  near(Object.values(en).reduce((a, b) => a + b, 0), 100, 'English adds up to 100', 0.01);
  eq(C.refRanking('en').join(''), 'ETAOINSHRDLCUMWFGYPBVKJXQZ', 'English order is Lewand’s etaoinshrdlcumwfgypbvkjxqz');
  eq([C.REF.de.freq.e, C.REF.de.freq['ß'], C.REF.fr.freq['é'], C.REF.es.freq['ñ'], C.REF.tr.freq['ı'], C.REF.pl.freq['ł']],
    [16.396, 0.307, 1.504, 0.311, 5.114, 1.746], 'spot values of the other languages');
  eq(Object.keys(C.REF).sort(), ['de', 'en', 'es', 'fr', 'it', 'nl', 'pl', 'pt', 'sv', 'tr'], 'ten languages');
  let r = A('Hello');
  eq([r.items.find(i => i.key === 'e').ref, r.items.find(i => i.key === 'z').ref], [12.702, 0.074], 'each row carries its English share');
  r = A('Straße', {ref: 'en'});
  eq(r.items.find(i => i.key === 'ß').ref, null, 'a letter English has no figure for carries null, not 0');
  r = A('Straße', {ref: 'de'});
  eq(r.items.find(i => i.key === 'ß').ref, 0.307, 'German has ß');
  r = A('Hello', {ref: ''});
  eq(r.items.every(i => i.ref === undefined), true, 'compare with nothing: no reference at all');
  for (const code of Object.keys(C.REF)) {
    const f = C.refFreq(code, true);
    near(Object.values(f).reduce((a, b) => a + b, 0), 100, `${code} folded re-based to 100`, 1e-9);
    eq(Object.keys(f).every(k => /^[a-z]$/.test(k)), true, `${code} folded has only a–z`);
  }
  const deSum = Object.values(C.REF.de.freq).reduce((a, k) => a + k, 0);
  near(C.refFreq('de', true).s, (7.270 + 2 * 0.307) / (deSum + 0.307) * 100, 'German folded: ß is two s, and two letters in the total', 1e-9);
  eq(A('abc', {unit: 'bigram'}).items.every(i => i.ref === undefined), true, 'no reference for pairs');
}

if (suites.includes('shift')) {
  section('shift');
  const poe = 'Now, in English, the letter which most frequently occurs is e. Afterwards, the succession runs thus: a o i d h n r s t u y c f g l m w b k p q x z. E however predominates so remarkably that an individual sentence of any length is rarely seen, in which it is not the prevailing character.';
  eq(C.caesar('Hello, World! xyz', 3), 'Khoor, Zruog! abc', 'caesar +3 keeps case and punctuation');
  eq(C.caesar(C.caesar(poe, 11), -11), poe, 'caesar round trip');
  eq(C.caesar('Grüße 123', 1), 'Hsüßf 123', 'caesar leaves non a–z letters alone');
  for (const k of [0, 1, 3, 13, 25]) {
    const f = C.shiftFit(A(C.caesar(poe, k)), 'en');
    eq(f && f.shift, k, `English shifted by ${k} is found`);
  }
  eq(C.shiftFit(A(C.caesar('Attack at dawn, hold the bridge until noon.', 7)), 'en').shift, 7, 'a 34-letter Caesar message is found');
  eq(C.shiftFit(A('The quick brown fox jumps over the lazy dog'), 'en'), null, 'a pangram is not English-shaped: no claim');
  eq(C.shiftFit(A('Die Würde des Menschen ist unantastbar. Sie zu achten und zu schützen ist Verpflichtung aller staatlichen Gewalt.'), 'en'), null, 'German is not claimed as English');
  eq(C.shiftFit(A('LXFOPVEFRNHR'.repeat(10)), 'en'), null, 'a Vigenère text: no claim');
  eq(C.shiftFit(A(Array.from({length: 300}, (_, i) => 'abcdefghijklmnopqrstuvwxyz'[(i * 7919 + 13) % 26]).join('')), 'en'), null, 'random letters: no claim');
  eq(C.shiftFit(A('Hello there'), 'en'), null, 'too short: no claim');
  eq(C.shiftFit(A('Привет мир, как дела? Всё хорошо, спасибо большое за помощь.'), 'en'), null, 'Cyrillic: no claim');
  eq(C.shiftFit(A(poe), ''), null, 'no reference, no claim');
  eq(C.shiftFit(A(poe, {caseSensitive: true}), 'en'), null, 'no claim while case-sensitive');
  eq(C.shiftFit(A(poe, {unit: 'bigram'}), 'en'), null, 'no claim for pairs');
  const sh = C.shiftRef(A(C.caesar(poe, 3)), 'en', 3);
  eq([sh.items.find(i => i.key === 'h').ref, sh.items.find(i => i.key === 'c').ref, sh.refShift], [12.702, 0.074, 3], 'shifted reference: cipher H gets plain E, cipher C gets plain Z');
  eq(C.table(sh, ',', 'alpha').split('\r\n')[0], 'Letter,Count,Percent,English shifted by 3 percent', 'export says the reference is shifted');
  eq(C.refRanking('en', false, 3).slice(0, 3), ['H', 'W', 'D'], 'English order shifted by 3: E T A become H W D');
  eq(C.rankGroups(A('Hello, World!').items), [['L'], ['O'], ['D', 'E', 'H', 'R', 'W']], 'ties grouped in frequency order');
}

if (suites.includes('export')) {
  section('export');
  let t = C.table(A('Hello, World!'), ',', 'count');
  let lines = t.split('\r\n');
  eq(lines[0], 'Letter,Count,Percent,English percent', 'CSV header');
  eq(lines[1], 'L,3,30.00,4.03', 'first row: most frequent');
  eq(lines[2], 'O,2,20.00,7.51', 'second row');
  eq(lines.length, 26 + 2, 'every letter, then a final line break');
  eq(t.endsWith('\r\n'), true, 'ends with CRLF');
  t = C.table(A('Hello, World!'), ',', 'alpha');
  eq(t.split('\r\n')[1], 'A,0,0.00,8.17', 'alphabetical order on request');
  t = C.table(A('a"b,c=d', {unit: 'char'}), ',', 'alpha');
  eq(t.includes('"""",1,'), true, 'a quote is escaped in CSV');
  eq(t.includes('",",1,'), true, 'a comma is quoted in CSV');
  eq(t.includes("'=,1,"), true, 'a leading = cannot run as a spreadsheet formula');
  t = C.table(A('Hello', {caseSensitive: true}), '\t', 'count');
  eq(t.split('\r\n')[0], 'Letter\tCount\tPercent', 'no reference column while case-sensitive');
  eq(t.split('\r\n')[1], 'l\t2\t40.00', 'TSV row');
  t = C.table(A('the cat', {unit: 'bigram'}), '\t', 'count');
  eq(t.split('\r\n').length, 1 + 4 + 1, 'pairs: only what occurs (th he ca at)');
  t = C.table(A('a b', {unit: 'char', spaces: true}), '\t', 'alpha');
  eq(t.split('\r\n')[1], 'space\t1\t33.33', 'named characters exported by name');
  t = C.table(A('', {}), ',', 'count');
  eq(t.split('\r\n')[1], 'A,0,0.00,8.17', 'empty text still exports the A–Z sheet');
}

if (suites.includes('huge')) {
  section('huge');
  const pangram = 'The quick brown fox jumps over the lazy dog. ';
  const big = pangram.repeat(120000); // 5.4 MB
  let p = [], t0 = Date.now();
  const r = A(big, {}, x => p.push(x));
  const ms = Date.now() - t0;
  eq([r.total, counts(r).O, counts(r).E], [35 * 120000, 4 * 120000, 3 * 120000], '5.4 MB counted exactly');
  check(ms < 4000, `5.4 MB of letters in ${ms} ms (< 4 s)`);
  check(p.length > 2 && p[p.length - 1] === 1 && p.every((x, i) => !i || x >= p[i - 1]), 'progress rises to 1');
  t0 = Date.now();
  const b = A(big, {unit: 'bigram'});
  eq(counts(b).TH, 2 * 120000, 'pairs over 5.4 MB exact');
  check(Date.now() - t0 < 6000, `5.4 MB of pairs in ${Date.now() - t0} ms`);
  t0 = Date.now();
  const c = A(big + '👍🏽', {unit: 'char'});
  eq(c.total, (pangram.length - 9) * 120000 + 1, 'characters over 5.4 MB, grapheme path');
  check(Date.now() - t0 < 8000, `5.4 MB of characters with graphemes in ${Date.now() - t0} ms`);
  const e = A('e'.repeat(100000));
  eq([e.total, e.distinct, C.fmtPct(e.items.find(i => i.key === 'e').pct, 100000, 100000)], [100000, 1, '100.00'], '100 000 × e');
  const cjk = A(Array.from({length: 3000}, (_, i) => String.fromCodePoint(0x4e00 + i)).join(''));
  eq([cjk.total, cjk.items.length], [3000, 3000], '3000 different Chinese characters, no A–Z padding');
}

console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
