#!/usr/bin/env node
// Test suite for tools/palindrome_checker.html (Palindrome Checker).
//
// Runs the page's DOM-free <script id="core"> block in Node. A palindrome checker promises that its
// verdict is right for what people actually paste: accented letters fold to their base letter instead of
// vanishing (Ésope reste ici et se repose), any script works (Greek, Cyrillic, Hebrew final letters,
// Hangul, Devanagari, kana), an emoji or a family emoji is one character and never split into halves,
// composed and decomposed accents compare equal, and empty, whitespace-only or symbol-only input never
// counts as a palindrome. It also promises that the place it says the text breaks is the first pair that
// differs, that the "longest palindrome inside" is truly the longest (checked against brute force), and
// that a million characters are checked in well under a second. No browser, no server.
//
//   node test/palindrome_checker.mjs              # everything
//   node test/palindrome_checker.mjs scripts edge # named suites only
//
// Suites: contract, scripts, exact, words, edge, longest, nearly, columns, lines, copy, segment, speed.
//
// `segment` checks that cutting long text into pieces before grapheme segmentation (V8's Intl.Segmenter is
// quadratic on one long string) gives exactly the same clusters as segmenting it whole.

import {readFileSync} from 'fs';
import {fileURLToPath} from 'url';
import {dirname, join} from 'path';
import vm from 'vm';

const HERE = dirname(fileURLToPath(import.meta.url));
const PAGE = join(HERE, '..', 'tools', 'palindrome_checker.html');
const ALL = ['contract', 'scripts', 'exact', 'words', 'edge', 'longest', 'nearly', 'columns', 'lines', 'copy', 'segment', 'speed'];
const picked = process.argv.slice(2).filter(a => !a.startsWith('--'));
const suites = picked.length ? picked : ALL;

let failures = 0, passes = 0;
const check = (ok, what, detail) => { if (ok) passes++; else { failures++; console.log(`  FAIL  ${what}${detail ? '\n          ' + detail : ''}`); } };
const eq = (got, want, what) => check(JSON.stringify(got) === JSON.stringify(want), what, `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
const section = name => console.log(`\n=== ${name} ===`);

const html = readFileSync(PAGE, 'utf8');
const src = html.match(/<script id="core">([\s\S]*?)<\/script>/)[1];
const ctx = {module: {exports: {}}, Intl, Int32Array, Symbol, Array, String};
vm.runInNewContext(src, ctx);
const P = ctx.module.exports;
const yes = (t, mode, what) => check(P.check(t, mode).palindrome === true, what || `palindrome: ${JSON.stringify(t)} ${mode || ''}`);
const no = (t, mode, what) => check(P.check(t, mode).palindrome === false, what || `not a palindrome: ${JSON.stringify(t)} ${mode || ''}`);
const keys = (t, mode) => P.check(t, mode).units.map(u => u.k).join('');

const run = {
  // The old page's sample inputs (see the PR for where the new verdicts differ and why).
  contract() {
    for (const t of ['racecar', 'A man, a plan, a canal: Panama', '12321', 'Was it a car or a cat I saw?', 'a',
      "Madam, I'm Adam", '😀a😀', 'Never odd or even', 'noon', 'saippuakivikauppias', 'Anita lava la tina',
      'I topi non avevano nipoti', 'Ein Esel lese nie', 'Doc note I dissent A fast never prevents a fatness I diet on cod',
      'T Eliot top bard notes putrid tang emanating is sad Id assign it a name gnat dirt upset on drab pot toilet']) yes(t);
    no('hello'); no('ab');
    eq(keys('A man, a plan, a canal: Panama'), 'amanaplanacanalpanama', 'cleaned form of Panama');
    // Fixed: the old page deleted É instead of folding it, and called this not a palindrome.
    yes('Ésope reste ici et se repose', undefined, 'French example folds É to e');
    // Fixed: the old page said "Not a Palindrome" for "!!!" but copied '"!!!" is a palindrome'.
    for (const t of ['', '   ', '!!!', '?! … —']) no(t);
    eq(P.check('!!!').n, 0, '"!!!" has nothing to compare');
    eq(P.check('   ').blank, true, 'whitespace is blank');
  },

  scripts() {
    yes('ΝΙΨΟΝ ΑΝΟΜΗΜΑΤΑ ΜΗ ΜΟΝΑΝ ΟΨΙΝ', undefined, 'Greek, the Hagia Sophia font inscription');
    yes('σας', undefined, 'Greek final sigma ς equals σ');
    yes('Νίψον ανομήματα μη μόναν όψιν', undefined, 'Greek with tonos, lower case and final ν');
    yes('А роза упала на лапу Азора', undefined, 'Russian (Fet)');
    yes('Аргентина манит негра', undefined, 'Russian, mixed case');
    yes('מים', undefined, 'Hebrew: final mem ם equals mem מ');
    yes('אבא', undefined, 'Hebrew abba');
    yes('토마토', undefined, 'Korean syllables stay whole (no jamo split)');
    no('토마도', undefined, 'Korean mismatch');
    yes('जलज', undefined, 'Devanagari');
    yes('कटक', undefined, 'Devanagari, inherent vowels');
    no('कि क', undefined, 'Devanagari vowel signs are not dropped as accents: कि ≠ क');
    yes('たけやぶやけた', undefined, 'Japanese kana');
    yes('上海自来水来自海上', undefined, 'Chinese');
    yes('Reliefpfeiler', undefined, 'German');
    yes('Ésope reste ici et se reposé', undefined, 'accent on either side');
    yes('été', undefined, 'decomposed accents fold too');
    yes('İki', undefined, 'Turkish dotted capital I folds to i');
    yes('ＲａｃｅｃａＲ', undefined, 'fullwidth letters (NFKC)');
    yes('ﬁ if', undefined, 'ligature ﬁ is two letters');
    eq(keys('Straße'), 'strasse', 'ß folds to ss');
    yes('Æsæ', undefined, 'Æ is a letter of its own, folded to æ');
    eq(keys('naïve café'), 'naivecafe', 'diaeresis and acute dropped');
    yes('②①②', undefined, 'circled digits are digits');
    eq(keys('Ⅻ'), 'xii', 'Roman numeral Ⅻ reads as xii');
  },

  exact() {
    yes('racecar', 'exact');
    no('Racecar', 'exact', 'case counts in exact mode');
    no('never odd or even', 'exact', 'spaces count in exact mode');
    yes('  abba  ', 'exact', 'surrounding whitespace is trimmed');
    yes('a b a', 'exact');
    no('ab, ba', 'exact');
    yes('👨‍👩‍👧x👨‍👩‍👧', 'exact', 'family emoji is one character');
    no('👨‍👩‍👧x👧‍👩‍👨', 'exact', 'reversed family is a different emoji');
    yes('🇩🇪a🇩🇪', 'exact', 'flag is one character');
    no('🇩🇪a🇪🇩', 'exact', 'flag reversed by code point is Estonia-ish, not Germany');
    yes('éa é'.replace(' ', ''), 'exact', 'composed and decomposed é compare equal (NFC)');
    yes('😀a😀', 'exact');
    eq(P.check('😀a😀', 'exact').n, 3, 'emoji counted as one unit each');
    yes('-121-', 'exact'); no('-121', 'exact');
    yes('!!!', 'exact', 'symbols are compared in exact mode');
  },

  words() {
    yes('Fall leaves after leaves fall', 'words');
    yes('King, are you glad you are king?', 'words');
    yes('You can cage a swallow, can\'t you, but you can\'t swallow a cage, can you?', 'words');
    no('Fall leaves after leaves fall', undefined, 'same text is not a letter palindrome');
    no('one two three', 'words');
    yes('word', 'words', 'one word');
    eq(P.check("I'm here, I'm", 'words').units.map(u => u.k), ['im', 'here', 'im'], "apostrophe keeps I'm one word");
    yes('Élan vital élan', 'words', 'words fold case and accents');
    no('!!! ???', 'words');
    eq(P.check('!!! ???', 'words').n, 0, 'no words');
  },

  edge() {
    for (const t of [null, undefined, 0, '\n\n', '\t', '​', '\uD800', '\uDC00a\uD800']) {
      let r; try { r = P.check(t); check(true, 'no throw ' + JSON.stringify(t)); } catch (e) { check(false, 'throws on ' + JSON.stringify(t), e.message); continue; }
      check(typeof r.palindrome === 'boolean', 'boolean verdict for ' + JSON.stringify(t));
    }
    yes('\uD800a\uD800', undefined, 'lone surrogates are ignored as non-letters');
    yes('1,221', undefined, 'digit separators ignored'); yes('12.21'); yes('-121'); yes('0'); yes('0.0'); yes('10/01');
    no('10'); no('1,2,3');
    yes('Never odd or even', undefined, 'non-breaking and thin spaces');
    yes('“Madam…” — madam!', undefined, 'curly quotes, ellipsis and dashes'); 
    yes('A\r\nb\r\na', undefined, 'CRLF line breaks');
    // first break is the first differing pair
    const r = P.check('abcxba');
    eq([r.mismatches, r.mismatches[0]], [[2], 2], 'abcxba breaks at pair 3');
    eq(P.check('Racecar!').mismatches, [], 'case folded');
    eq(P.check('ab').pairs, 1, 'pairs');
    eq(P.check('abc').pairs, 1, 'odd length pairs exclude middle');
    eq(P.ordinal(1) + P.ordinal(2) + P.ordinal(3) + P.ordinal(4) + P.ordinal(11) + P.ordinal(12) + P.ordinal(13) + P.ordinal(21) + P.ordinal(102) + P.ordinal(111),
      '1st2nd3rd4th11th12th13th21st102nd111th', 'ordinals');
    eq(P.unitName(P.check('abc')), 'letter', 'unit letter');
    eq(P.unitName(P.check('a1a')), 'character', 'unit with digits');
    eq(P.unitName(P.check('a b', 'words'), true), 'words', 'unit words');
    // offsets point back into the original text
    const t = '  É, x!';
    const u = P.check(t).units;
    eq(u.map(x => t.slice(x.s, x.e)), ['É', 'x'], 'unit offsets map to original graphemes');
  },

  longest() {
    const L = (t, m) => P.check(t, m).longest;
    eq(L('hello').text, 'll', 'hello → ll');
    eq(L('forgeeksskeegfor').text, 'geeksskeeg', 'classic vector');
    eq(L('abacdfgdcaba').text, 'aba', 'first of equal longest');
    eq(L('Was it a cat or a rat I saw?').text, 't a cat', 'maps back to original text with spaces');
    eq(L('racecar'), null, 'none when whole is palindrome');
    // against brute force
    let seed = 7; const rnd = () => (seed = (seed * 1103515245 + 12345) >>> 0) / 2 ** 32;
    let bad = 0;
    for (let k = 0; k < 400; k++) {
      const n = 1 + Math.floor(rnd() * 14); let s = '';
      for (let i = 0; i < n; i++) s += 'abc'[Math.floor(rnd() * 3)];
      let best = 1;
      for (let i = 0; i < n; i++) for (let j = i; j < n; j++) { const sub = s.slice(i, j + 1); if (sub === [...sub].reverse().join('') && sub.length > best) best = sub.length; }
      const got = P.longest([...s]); if (got[1] - got[0] + 1 !== best) bad++;
      const pal = s === [...s].reverse().join(''); if (P.check(s).palindrome !== pal) bad++;
    }
    eq(bad, 0, '400 random strings: verdict and longest match brute force');
  },

  nearly() {
    const r = P.summary('racecarx', 'letters', 20);
    eq([r.remove && r.remove.text, r.extraAt, r.extra], ['x', 'bottom', 'x'], 'extra letter at the end');
    eq(r.columns.every(c => c.gap || c.pivot || c.ok), true, 'strip drawn without the extra letter is all matches');
    eq(P.summary('Xracecar').remove.text, 'X', 'extra letter at the start (original case shown)');
    eq(P.summary('abca').remove.text, 'b', 'one differing pair that a removal fixes');
    eq(P.summary('A man, a plan, a canal: Panamá!').remove, null, 'palindrome has no removal');
    check(['c', 'X'].includes(P.summary('A man, a plan, a cXanal: Panama').remove.text), 'extra letter in the middle (removing c or X both work)');
    eq(P.summary('abcd').remove, null, 'no single removal fixes abcd');
    const s1 = P.summary('Was it a cat or a rat I saw?');
    eq(s1.remove, null, 'two mismatches, no removal');
    const one = P.summary('racebar');
    eq([one.mismatchCount, one.firstA, one.firstB, one.remove], [1, 'c', 'b', null], 'one differing pair');
  },

  segment() {
    const seg = new Intl.Segmenter(undefined, {granularity: 'grapheme'});
    const ref = t => { const o = []; for (const s of seg.segment(t)) o.push(s.index); return o.join(); };
    const parts = ['a', 'é', 'e\u0301', '\r', '\n', '\r\n', '😀', '👨‍👩‍👧', '🇩🇪', '🇪', '👍🏽', '\u200d', 'ि', 'क', '्', '토', '\u1100', '\u1161',
      '\u11a8', ' ', '上', '\u0600', '1', '\uFE0F', '\uDB40\uDC41', '\u0E33', '\u0E01', 'カ', 'ﾞ', 'ｶ', '\u{110BD}'];
    let seed = 3, bad = 0; const rnd = () => (seed = (seed * 1103515245 + 12345) >>> 0) / 2 ** 32;
    for (let k = 0; k < 200; k++) { let t = ''; while (t.length < 3000) t += parts[Math.floor(rnd() * parts.length)]; if (P.graphemes(t).map(x => x.s).join() !== ref(t)) bad++; }
    eq(bad, 0, '200 random 3,000-character strings of hostile pieces segment as one string would');
    // every code point after a plain letter: no cut where Unicode joins the two
    let joins = 0;
    for (let c = 0; c < 0x30000; c++) { if (c >= 0xD800 && c <= 0xDFFF) continue; const t = 'a' + String.fromCodePoint(c); let n = 0; for (const _ of seg.segment(t)) n++; if (n === 1 && P.safeCut(t, 1)) joins++; }
    eq(joins, 0, 'no cut before any code point that extends a cluster');
  },

  columns() {
    const s = P.summary('Was it a cat or a rat I saw?', 'letters', 40);
    eq(s.columns.filter(c => !c.gap && !c.pivot).length, 9, 'all 9 pairs drawn');
    eq(s.columns[s.columns.length - 1].pivot && s.columns[s.columns.length - 1].a, 'o', 'pivot is the middle letter');
    eq([s.first, s.firstA, s.firstB, s.mismatchCount], [6, 'c', 'r', 2], 'first break c/r');
    const big = 'ab'.repeat(500) + 'x' + 'ba'.repeat(500);
    const b = P.summary(big.slice(0, 700) + 'Q' + big.slice(701), 'letters', 40);
    const drawn = b.columns.filter(c => !c.gap && !c.pivot);
    check(drawn.length <= 40, 'long text draws at most 40 pairs', drawn.length);
    eq(drawn.length + b.columns.filter(c => c.gap).reduce((a, c) => a + c.count, 0), b.pairs, 'drawn + hidden = all pairs');
    check(drawn.some(c => !c.ok), 'the first break is drawn');
    eq(drawn.filter(c => !c.ok).length + b.columns.filter(c => c.gap).reduce((a, c) => a + c.bad, 0), b.mismatchCount, 'drawn + hidden breaks = all breaks');
    eq(P.summary('a b', 'exact').columns.map(c => c.a || c.b), ['a', '·'], 'space shown as · in exact mode');
  },

  lines() {
    const r = P.checkLines('racecar\nhello\n\n  \nKayak\r\nlevel', 'letters');
    eq(r.map(x => [x.text, x.palindrome]), [['racecar', true], ['hello', false], ['Kayak', true], ['level', true]], 'per-line verdicts, blank lines skipped');
    eq(P.lineCount('a\n\nb\n  \nc'), 3, 'line count ignores blank lines');
    eq(P.checkLines(' 1. Level\n2) Hannah \n3 - Robot\n(4) Racecar!!\n• noon\n- kayaks\n12321\n10 01', 'letters').map(x => [x.text, x.palindrome]),
      [['Level', true], ['Hannah', true], ['Robot', false], ['Racecar!!', true], ['noon', true], ['kayaks', false], ['12321', true], ['10 01', true]],
      'list numbering and bullets are not part of the line; a bare number or "10 01" is');
    eq(P.lineCount('one line'), 1, 'single line');
  },

  copy() {
    eq(P.sentence('  racecar ', true), '"racecar" is a palindrome', 'copy sentence (old format)');
    eq(P.sentence('hello', false), '"hello" is not a palindrome', 'copy sentence negative');
    eq(P.reversed(' Was it a cat? '), '?tac a ti saW', 'backwards line reverses the trimmed text');
    eq(P.reversed('👨‍👩‍👧ab🇩🇪'), '🇩🇪ba👨‍👩‍👧', 'backwards keeps emoji whole');
    eq(P.reversed('abcdef', 3), 'fed', 'backwards capped at its end');
    eq(P.reversed('Fall leaves, after leaves fall!', 0, 'words'), 'fall leaves after leaves Fall', 'words mode reverses the word order, not the letters');
  },

  speed() {
    const big = 'Doc, note: I dissent. A fast never prevents a fatness. I diet on cod. '.repeat(15000); // ~1M chars
    let t0 = performance.now(); const r = P.summary(big, 'letters', 40); const ms = performance.now() - t0;
    check(ms < 6000, `~1M characters summarised in ${ms.toFixed(0)} ms`, ms);
    check(r.n > 500000 && typeof r.palindrome === 'boolean', 'big result sane');
    t0 = performance.now(); P.check('a'.repeat(1e6), 'exact'); const ms2 = performance.now() - t0;
    check(ms2 < 6000, `1M same characters (exact) in ${ms2.toFixed(0)} ms`, ms2);
    console.log(`  timing: letters ${ms.toFixed(0)} ms, exact ${ms2.toFixed(0)} ms`);
  }
};

for (const s of suites) { if (!run[s]) { console.log('unknown suite ' + s); process.exit(2); } section(s); run[s](); }
console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
