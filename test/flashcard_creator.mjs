#!/usr/bin/env node
// Test suite for tools/flashcard_creator.html (Flashcard Maker).
//
// The page promises that a pasted list becomes exactly the cards a person meant: each line splits at
// its first separator (tab, " - " and its dash/arrow cousins, "=", ":", ";", "|", ","), the separator
// is guessed from the whole text and a line that lacks it may use another one, "# " lines name a
// category, spreadsheet quoting ("a, b", multi-line cells, "" for a quote) is honoured, and a line that
// cannot be split is reported by number, never dropped silently. Exports (Anki with file headers,
// Quizlet, CSV per RFC 4180, the old page's JSON) read back to the same cards. Scheduling is Anki's
// SM-2 variant on local calendar days (start ease 2.5, floor 1.3, Hard x1.2, Easy x1.3 bonus, half the
// lateness credited on Good), practice of cards not yet due changes no dates, and the old page's
// localStorage (Leitner boxes, garbage dates and all) migrates without loss.
//
//   node test/flashcard_creator.mjs                 # everything (page suite needs Chromium and a server on :8099)
//   node test/flashcard_creator.mjs parse sched     # named suites only
//   npx http-server -p 8099                          # for the page suite
//
// Suites: parse, quoting, files, export, roundtrip, dates, sched, stats, share, huge, page.

import {readFileSync} from 'fs';
import {fileURLToPath} from 'url';
import {dirname, join} from 'path';
import vm from 'vm';
import {createRequire} from 'module';

const HERE = dirname(fileURLToPath(import.meta.url));
const PAGE = join(HERE, '..', 'tools', 'flashcard_creator.html');
const ALL = ['parse', 'quoting', 'files', 'export', 'roundtrip', 'dates', 'sched', 'stats', 'share', 'huge', 'page'];
const picked = process.argv.slice(2).filter(a => !a.startsWith('--'));
const suites = picked.length ? picked : ALL;

let failures = 0, passes = 0;
const check = (ok, what, detail) => { if (ok) passes++; else { failures++; console.log(`  FAIL  ${what}${detail ? '\n          ' + detail : ''}`); } };
const eq = (got, want, what) => check(JSON.stringify(got) === JSON.stringify(want), what, `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
const section = name => console.log(`\n=== ${name} ===`);

const html = readFileSync(PAGE, 'utf8');
const src = html.match(/<script id="core">([\s\S]*?)<\/script>/)[1];
const ctx = {module: {exports: {}}, TextEncoder, TextDecoder, Blob, Response, CompressionStream, DecompressionStream, btoa, atob, Uint8Array};
vm.runInNewContext(src, ctx);
const C = ctx.module.exports;
const P = (t, s) => C.parse(t, s);
const pairs = r => r.cards.map(c => [c.front, c.back]);
const plain = o => JSON.parse(JSON.stringify(o));

if (suites.includes('parse')) {
  section('parse');
  const cases = [
    ['', 'dash', []],
    ['   \n\t\n  ', 'dash', []],
    ['hola - hello', 'dash', [['hola', 'hello']]],
    ['hola – hello\nadiós — goodbye\nsí -> yes\nno → no\ngracias => thanks', 'dash', [['hola', 'hello'], ['adiós', 'goodbye'], ['sí', 'yes'], ['no', 'no'], ['gracias', 'thanks']]],
    ['well-known - bekannt\nstate-of-the-art - modern', 'dash', [['well-known', 'bekannt'], ['state-of-the-art', 'modern']]],
    ['a - b - c', 'dash', [['a', 'b - c']]],
    ['Hund = dog\nKatze=cat', 'equals', [['Hund', 'dog'], ['Katze', 'cat']]],
    ['ATP: energy\nDNA: genes, code', 'colon', [['ATP', 'energy'], ['DNA', 'genes, code']]],
    ['photosynthesis: plants use light, water, and CO2\nmitosis: cell division', 'colon', [['photosynthesis', 'plants use light, water, and CO2'], ['mitosis', 'cell division']]],
    ['犬：dog\n猫：cat', 'colon', [['犬', 'dog'], ['猫', 'cat']]],
    ['a;b\nc;d', 'semicolon', [['a', 'b'], ['c', 'd']]],
    ['a | b\nc|d', 'pipe', [['a', 'b'], ['c', 'd']]],
    ['a,b\nc, d e', 'comma', [['a', 'b'], ['c', 'd e']]],
    ['q, w, e', 'comma', [['q', 'w, e']]],
    ['Paris\tFrance\nBerlin\tGermany', 'tab', [['Paris', 'France'], ['Berlin', 'Germany']]],
    ['  spaced   -   out  \n\u00a0nbsp\u00a0-\u00a0x\u00a0', 'dash', [['spaced', 'out'], ['nbsp', 'x']]],
    ['zero\u200b - width\u200b', 'dash', [['zero', 'width']]],
    ['\ufeffbom - x\r\nwin - y\rmac - z\u2028ls - w', 'dash', [['bom', 'x'], ['win', 'y'], ['mac', 'z'], ['ls', 'w']]],
    ['😀 - smile\n👨‍👩‍👧 - family', 'dash', [['😀', 'smile'], ['👨‍👩‍👧', 'family']]],
    ['مرحبا - hello\nПривет - hi', 'dash', [['مرحبا', 'hello'], ['Привет', 'hi']]],
    ['<b>x</b> - <img src=x onerror=alert(1)>', 'dash', [['<b>x</b>', '<img src=x onerror=alert(1)>']]],
    ['0 - zero\n-1 - minus one\n3,5 - drei komma fünf', 'dash', [['0', 'zero'], ['-1', 'minus one'], ['3,5', 'drei komma fünf']]],
  ];
  for (const [t, sep, want] of cases) {
    const r = P(t);
    eq(r.sep, sep, `detect ${JSON.stringify(t).slice(0, 40)}`);
    eq(pairs(r), want, `cards ${JSON.stringify(t).slice(0, 40)}`);
  }
  // mixed separators in auto mode: each line falls back to one it does have
  const mixed = P('mitochondria - powerhouse\nribosome – proteins\n"cell membrane"\t"bilayer"\nosmosis: water\nGolgi apparatus\nATP - energy, currency');
  eq(pairs(mixed), [['mitochondria', 'powerhouse'], ['ribosome', 'proteins'], ['cell membrane', 'bilayer'], ['osmosis', 'water'], ['ATP', 'energy, currency']], 'mixed separators');
  eq(mixed.problems.map(p => [p.line, p.text]), [[5, 'Golgi apparatus']], 'mixed: the unsplittable line is reported with its number');
  check(mixed.mixed === true, 'mixed flag set');
  // an explicit separator does not fall back
  eq(pairs(P('a - b\nc: d', 'dash')), [['a', 'b']], 'explicit dash: no fallback');
  eq(P('a - b\nc: d', 'dash').problems.map(p => p.line), [2], 'explicit dash: other line reported');
  eq(pairs(P('a: b - c', 'colon')), [['a', 'b - c']], 'explicit colon splits at the colon');
  // problems
  const pr = P('front only\n - back only\nok - fine');
  eq(pairs(pr), [['ok', 'fine']], 'problem lines left out');
  eq(pr.problems.map(p => [p.line, p.msg]), [[1, 'has no separator between front and back'], [2, 'needs a front before the separator']], 'problem messages');
  eq(P('front only', 'colon').problems.map(p => p.msg), ['needs a colon ( : ) between front and back'], 'explicit separator named in the message');
  // headings
  const h = P('# Spanish\nhola - hi\n## Food\npan - bread\n#hashtag - not a heading\n#\nx - y');
  eq(h.cards.map(c => [c.front, c.cat]), [['hola', 'Spanish'], ['pan', 'Food'], ['#hashtag', 'Food'], ['x', '']], 'headings set categories; "#word" is a card; a bare # clears');
  eq(P('# Chapter 1: Cells\nnucleus: control').cards.map(c => [c.front, c.back, c.cat]), [['nucleus', 'control', 'Chapter 1: Cells']], 'heading with a colon is still a heading');
  // blocks
  const bl = P('What is 2+2?\n4\n\nCapital of France?\nParis\nCity of light\n\n# Geo\nLongest river?\nNile');
  eq(bl.sep, 'blank', 'paragraphs detected as blank-line cards');
  eq(bl.cards.map(c => [c.front, c.back, c.cat]), [['What is 2+2?', '4', ''], ['Capital of France?', 'Paris\nCity of light', ''], ['Longest river?', 'Nile', 'Geo']], 'blank-line cards');
  eq(P('lonely question\n\nq\na', 'blank').problems.map(p => p.line), [1], 'block without an answer reported');
  // line numbers and cardAtLine
  const ln = P('# A\n\na - 1\n\nb - 2\nc - 3');
  eq(ln.cards.map(c => c.line), [3, 5, 6], 'card line numbers are 1-based text lines');
  eq([1, 3, 4, 5, 6, 9].map(l => C.cardAtLine(ln.cards, l)), [-1, 0, 0, 1, 2, 2], 'cardAtLine');
  // detection ties and majorities
  eq(P('a: b\nc - d\ne - f').sep, 'dash', 'majority wins');
  eq(P('a: b\nc - d').sep, 'dash', 'tie goes to the earlier separator');
  eq(P('time: 10:30 - morning').cards[0].front, 'time: 10:30', 'dash before colon');
}

if (suites.includes('quoting')) {
  section('quoting');
  const t = P('a\tb\n"multi\nline"\t"x ""q"""\n"tab\there"\tz\nc\td\te');
  eq(pairs(t), [['a', 'b'], ['multi\nline', 'x "q"'], ['tab\there', 'z'], ['c', 'd']], 'tab: quoted cells with newline, quote, tab');
  eq(t.cards.map(c => c.line), [1, 2, 4, 5], 'line numbers count the newline inside quotes');
  eq(t.notes, ['1 line has more than two columns; only the first two were used'], 'extra tab columns noted');
  eq(pairs(P('"x, y",z\n"a ""b""",c', 'comma')), [['x, y', 'z'], ['a "b"', 'c']], 'comma: quoted commas and quotes');
  eq(pairs(P('He said "hi"\tbonjour\n"Hello" means\thallo')), [['He said "hi"', 'bonjour'], ['"Hello" means', 'hallo']], 'quotes not at a cell edge are text');
  eq(pairs(P('"unclosed\tfront\nx\ty')), [['"unclosed', 'front'], ['x', 'y']], 'an unclosed quote is text, not a runaway cell');
  eq(pairs(P('"to be" - sein\n"a ""q""" - b')), [['to be', 'sein'], ['a "q"', 'b']], 'fully quoted fields are unquoted in plain modes');
  eq(pairs(P('a;"b;c"\nd;e', 'semicolon')), [['a', 'b;c'], ['d', 'e']], 'semicolon quoting');
}

if (suites.includes('files')) {
  section('files');
  const T = '2026-12-01';
  // old page JSON export
  const old = [
    {front: 'Q é 😀', back: 'A', category: 'Spanish', difficulty: 1, created: '2026-11-01T10:00:00.000Z', lastStudied: '2026-11-20T10:00:00.000Z', box: 3, due: '2026-11-27T10:00:00.000Z'},
    {front: 'new', back: 'card', category: '', difficulty: 2, created: '2026-11-01T10:00:00.000Z', lastStudied: null},
    {front: 'hard one', back: 'x', category: 'Spanish', difficulty: 3, lastStudied: '2026-11-30T10:00:00.000Z', box: 1, due: 'garbage'},
    {front: 123, back: 'number front'},
    {front: 'no back'},
    {front: '  ', back: 'blank'},
    null, 'str',
    {front: 'cat with "quotes", commas', back: 'b', category: 'c,"q"'},
  ];
  const r = C.fromFile('flashcards-2026-11-30.json', JSON.stringify(old), T);
  eq(r.count, 5, 'old JSON: 5 usable cards');
  eq(r.skipped, 4, 'old JSON: 4 skipped');
  const back = P(r.text);
  eq(back.cards.map(c => [c.front, c.back, c.cat]), [['new', 'card', ''], ['123', 'number front', ''], ['Q é 😀', 'A', 'Spanish'], ['hard one', 'x', 'Spanish'], ['cat with "quotes", commas', 'b', 'c,"q"']], 'old JSON: text reads back to the same cards, grouped by category');
  eq(back.problems, [], 'old JSON text has no problems');
  const pg = r.progress;
  eq(pg['Q é 😀\u241eA'].ivl, 7, 'box 3 -> 7-day interval');
  check(/^\d{4}-\d{2}-\d{2}$/.test(pg['Q é 😀\u241eA'].due), 'due becomes a local date', pg['Q é 😀\u241eA'].due);
  eq(pg['Q é 😀\u241eA'].last, 4, 'difficulty 1 studied -> last Easy');
  eq(pg['hard one\u241ex'].miss, '2026-11-30', 'difficulty 3 -> missed, dated by when it was last studied');
  check(C.isDue(pg['hard one\u241ex'], T), 'garbage due date -> due now (old page: never due)');
  check(!pg['new\u241ecard'] || C.isNew(pg['new\u241ecard']), 'never-studied card stays new');
  // errors
  eq(C.fromFile('x.json', '{not json', T).error, 'This .json file is not valid JSON.', 'bad JSON');
  eq(C.fromFile('x.json', '{"front":"a","back":"b"}', T).error.slice(0, 26), 'This JSON has no list of c', 'object, not array');
  eq(C.fromFile('x.json', '[]', T).error, 'No card in this file has both a front and a back.', 'empty array does not wipe the deck');
  eq(C.fromFile('x.json', '[{"front":"a"}]', T).error, 'No card in this file has both a front and a back.', 'no back');
  eq(C.fromFile('x.txt', '  \n ', T).error, 'The file is empty.', 'empty file');
  eq(C.fromFile('x.json', JSON.stringify({cards: [{front: 'a', back: 'b'}]}), T).count, 1, '{cards:[…]} accepted');
  // CSV with header
  const csv = C.fromFile('vocab.csv', 'Term,Definition,Topic\r\nhola,hello,es\r\n"a, b","multi\r\nline",x\r\n', T);
  eq(P(csv.text).cards.map(c => [c.front, c.back, c.cat]), [['hola', 'hello', 'es'], ['a, b', 'multi\nline', 'x']], 'CSV with header row mapped by column names');
  const csvSemi = C.fromFile('excel-de.csv', 'Frage;Antwort\nHund;dog\nKatze;cat', T);
  eq(csvSemi.text, 'Frage;Antwort\nHund;dog\nKatze;cat', 'German Excel CSV without known header goes to the editor as is');
  eq(csvSemi.sep, 'semicolon', '… with the semicolon chosen');
  const tsv = C.fromFile('a.tsv', 'front\tback\nx\ty', T);
  eq(P(tsv.text).cards.map(c => [c.front, c.back]), [['x', 'y']], 'TSV with header');
  // Anki export (with and without html)
  const anki = C.fromFile('deck.txt', '#separator:tab\n#html:true\n#tags column:3\nhola<br>amigo\thello &amp; friend\tSpanish_1 extra\n', T);
  eq(P(anki.text).cards.map(c => [c.front, c.back, c.cat]), [['hola\namigo', 'hello & friend', 'Spanish 1']], 'Anki html export: tags column, <br>, entities');
  // plain text
  eq(C.fromFile('notes.txt', 'a - b\n\n', T).text, 'a - b', 'plain text passes through');
}

if (suites.includes('export')) {
  section('export');
  const cards = [{front: 'hola', back: 'hello', cat: 'Spanish 1'}, {front: 'a, "b"', back: 'multi\nline', cat: ''}, {front: ' lead', back: 'tab\there', cat: ''}];
  eq(C.toCSV(cards), '\ufeffFront,Back,Category\r\nhola,hello,Spanish 1\r\n"a, ""b""","multi\nline",\r\n" lead",tab\there,\r\n', 'CSV: RFC 4180 quoting, BOM for Excel, CRLF');
  eq(C.toAnki(cards), '#separator:tab\n#html:false\n#columns:Front\tBack\tTags\nhola\thello\tSpanish_1\n"a, ""b"""\t"multi\nline"\t\n lead\t"tab\there"\t\n', 'Anki: headers, quoted tabs/newlines, category as tag');
  eq(C.toQuizlet(cards), 'hola\thello\na, "b"\tmulti / line\n lead\ttab here', 'Quizlet: tab between, newlines flattened');
  const js = JSON.parse(C.toJSON(cards.slice(0, 1), {'hola\u241ehello': {ivl: 7, ease: 2.6, reps: 3, lapses: 1, due: '2026-12-08', last: 3, created: '2026-11-01T00:00:00.000Z', lastIso: '2026-12-01T09:00:00.000Z'}}, '2026-12-01T10:00:00.000Z'));
  eq(js, [{front: 'hola', back: 'hello', category: 'Spanish 1', difficulty: 2, created: '2026-11-01T00:00:00.000Z', lastStudied: '2026-12-01T09:00:00.000Z', due: '2026-12-08', interval: 7, ease: 2.6, reps: 3, lapses: 1, box: 3}], 'JSON keeps the old shape plus SM-2 fields');
  eq(JSON.parse(C.toJSON(cards.slice(0, 1), {}, 'NOW')), [{front: 'hola', back: 'hello', category: 'Spanish 1', difficulty: 2, created: 'NOW', lastStudied: null}], 'JSON for an unstudied card');
}

if (suites.includes('roundtrip')) {
  section('roundtrip');
  const T = '2026-12-01';
  // random awkward cards: export and read back must give the same cards, in every format
  let seed = 7;
  const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  const ALPH = ['a', 'b', 'Z', ' ', '-', ' - ', ',', ';', ':', '"', "'", '\t', '\n', '#', '# ', '=', '|', 'é', '😀', '中', '\u00a0x', '->', '""'];
  const word = () => { let s = ''; const n = 1 + Math.floor(rnd() * 6); for (let i = 0; i < n; i++) s += ALPH[Math.floor(rnd() * ALPH.length)]; return s.replace(/^[\s\u00a0]+|[\s\u00a0]+$/g, '') || 'w'; };
  let bad = {text: 0, anki: 0, csv: 0, json: 0};
  for (let k = 0; k < 400; k++) {
    const n = 1 + Math.floor(rnd() * 6);
    const cards = Array.from({length: n}, () => ({front: word(), back: word(), cat: rnd() < .3 ? word().replace(/\n/g, ' ').trim() : ''}));
    const want = JSON.stringify(plain(cards).map(c => [c.front, c.back]).sort());
    const grouped = c => JSON.stringify(c.map(x => [x.front, x.back]).sort());
    if (grouped(P(C.toText(cards)).cards) !== want) { if (bad.text++ < 3) console.log('   text', JSON.stringify(cards), JSON.stringify(C.toText(cards))); }
    const a = C.fromFile('x.txt', C.toAnki(cards), T);
    if (!a.text || grouped(P(a.text).cards) !== want) { if (bad.anki++ < 3) console.log('   anki', JSON.stringify(cards)); }
    const c = C.fromFile('x.csv', C.toCSV(cards), T);
    if (!c.text || grouped(P(c.text).cards) !== want) { if (bad.csv++ < 3) console.log('   csv', JSON.stringify(cards)); }
    const j = C.fromFile('x.json', C.toJSON(cards, {}, 'n'), T);
    if (!j.text || grouped(P(j.text).cards) !== want) { if (bad.json++ < 3) console.log('   json', JSON.stringify(cards)); }
  }
  eq(bad, {text: 0, anki: 0, csv: 0, json: 0}, '400 random awkward decks survive text, Anki, CSV and JSON round trips');
  const cats = [{front: 'a', back: 'b', cat: 'X'}, {front: 'c', back: 'd', cat: ''}, {front: 'e', back: 'f', cat: 'Y'}];
  eq(P(C.toText(cats)).cards.map(c => [c.front, c.cat]), [['c', ''], ['a', 'X'], ['e', 'Y']], 'categories survive toText');
  // progress survives a JSON round trip
  const pg = {'a\u241eb': {ivl: 9, ease: 2.2, reps: 4, lapses: 1, due: '2026-12-10', last: 3, miss: '2026-11-29'}};
  const back = C.fromFile('x.json', C.toJSON([{front: 'a', back: 'b', cat: ''}], pg, 'n'), T).progress['a\u241eb'];
  eq([back.ivl, back.ease, back.reps, back.lapses, back.due, back.miss], [9, 2.2, 4, 1, '2026-12-10', '2026-11-29'], 'schedule and missed mark survive JSON export and import');
  // relink: an edited back keeps the front's progress, and the reverse
  const rl = C.relink([{front: 'a', back: 'B!'}, {front: 'x2', back: 'y'}, {front: 'n', back: 'm'}], {'a\u241eb': {ivl: 3}, 'x\u241ey': {ivl: 5}, 'gone\u241egone': {ivl: 1}});
  eq(plain(rl.progress), {'a\u241eB!': {ivl: 3}, 'x2\u241ey': {ivl: 5}}, 'relink by front or by back');
  eq(rl.moved, 2, 'relink count');
}

if (suites.includes('dates')) {
  section('dates');
  eq(C.addDays('2024-02-28', 1), '2024-02-29', 'leap day');
  eq(C.addDays('2023-02-28', 1), '2023-03-01', 'no leap day');
  eq(C.addDays('2026-12-31', 1), '2027-01-01', 'year end');
  eq(C.addDays('2026-03-28', 2), '2026-03-30', 'across a DST change (calendar days, not 24 h)');
  eq(C.addDays('2026-01-31', 30), '2026-03-02', 'month lengths');
  eq(C.daysBetween('2026-12-01', '2027-03-01'), 90, 'daysBetween');
  eq(C.daysBetween('2024-02-28', '2024-03-01'), 2, 'daysBetween over Feb 29');
  eq(['2026-12-01', '2026-12-02', '2026-12-05', '2027-01-31', '2027-12-01', '2028-06-01'].map(d => C.relDay(d, '2026-12-01')), ['today', 'tomorrow', 'in 4 days', 'in 2 months', 'in 1 year', 'in 1.5 years'], 'relDay');
  eq([1, 30, 31, 45, 400].map(C.shortIvl), ['1 d', '30 d', '1 mo', '1 mo', '1.1 y'], 'shortIvl');
  eq(C.dateOf('2026-12-01'), '2026-12-01', 'dateOf keeps a date');
  eq(C.dateOf('garbage'), null, 'dateOf garbage');
  eq(C.dateOf('Tue Dec 01 2026'), '2026-12-01', 'dateOf toDateString (old studiedToday)');
  eq(C.ymd(new Date(2026, 0, 5, 23, 59)), '2026-01-05', 'ymd uses local date');
  check(C.isDue({due: 'garbage', reps: 2}, '2026-12-01'), 'garbage due is due');
  check(!C.isDue({due: '2026-12-02', reps: 2}, '2026-12-01'), 'future not due');
  check(C.isDue({due: '2026-12-01', reps: 2}, '2026-12-01'), 'today is due');
}

if (suites.includes('sched')) {
  section('sched');
  const T = '2026-12-01';
  const A = (p, g, o) => plain(C.answer(p, g, T, o));
  // new cards
  eq(A(null, 3), {p: {last: 3, ease: 2.5, ivl: 1, reps: 1, due: '2026-12-02'}, again: 0}, 'new Good -> 1 day');
  eq(A(null, 4), {p: {last: 4, ease: 2.65, ivl: 4, reps: 1, due: '2026-12-05'}, again: 0}, 'new Easy -> 4 days, ease +0.15');
  eq(A(null, 1).again, 3, 'new Again -> back after 3 cards');
  eq(A(null, 2).again, 6, 'new Hard -> back after 6 cards');
  eq(A(null, 1).p.reps, undefined, 'new Again does not count as learned');
  // reviews (Anki SM-2: Good = ivl*ease, Hard = ivl*1.2, Easy = ivl*ease*1.3, each at least ivl+1)
  const rv = (ivl, ease, due) => ({ivl, ease, reps: 3, due: due || T});
  eq(A(rv(1, 2.5), 3).p.ivl, 3, 'ivl 1 Good -> 3 (round 2.5)');
  eq(A(rv(3, 2.5), 3).p.ivl, 8, 'ivl 3 Good -> 8 (7.5 rounds up)');
  eq(A(rv(10, 2.5), 3).p.ivl, 25, 'ivl 10 Good -> 25');
  eq(A(rv(10, 2.5), 2).p, {ivl: 12, ease: 2.35, reps: 4, due: '2026-12-13', last: 2}, 'ivl 10 Hard -> 12, ease -0.15');
  eq(A(rv(10, 2.5), 4).p, {ivl: 33, ease: 2.65, reps: 4, due: '2027-01-03', last: 4}, 'ivl 10 Easy -> 33, ease +0.15');
  eq(A(rv(1, 1.3), 2).p.ivl, 2, 'Hard is at least ivl+1');
  eq(A(rv(2, 1.3), 3).p.ivl, 3, 'Good is at least ivl+1');
  eq(A(rv(10, 2.5, '2026-11-27'), 3).p.ivl, 30, 'Good on a card 4 days late credits half the lateness');
  eq(A(rv(10, 2.5, '2026-11-27'), 4).p.ivl, Math.round(14 * 2.5 * 1.3), 'Easy credits all the lateness');
  eq(A(rv(30000, 2.5), 3).p.ivl, 36500, 'interval capped at 100 years');
  // lapses
  const lapse = A(rv(20, 2.5), 1);
  eq(lapse, {p: {ivl: 1, ease: 2.3, reps: 3, due: T, last: 1, miss: T, lapses: 1}, again: 3}, 'review Again: lapse, ease -0.2, relearn this session');
  eq(A(rv(20, 1.4), 1).p.ease, 1.3, 'ease floor 1.3');
  eq(A(lapse.p, 3, {learning: true}).p.due, '2026-12-02', 'relearned card Good -> tomorrow');
  eq(A(lapse.p, 1, {learning: true}).p.lapses, 1, 'a second Again in the same session is not a second lapse');
  eq(A(lapse.p, 2, {learning: true}).again, 6, 'Hard while relearning repeats');
  eq(A(null, 3, {learning: true}).p.ivl, 1, 'new card failed then Good -> 1 day');
  // practising cards that are not due changes no dates
  const fut = {ivl: 9, ease: 2.5, reps: 4, due: '2026-12-08', last: 3};
  for (const g of [1, 2, 3, 4]) {
    const r = A(fut, g, {early: true});
    eq([r.p.ivl, r.p.due, r.p.ease, r.p.reps], [9, '2026-12-08', 2.5, 4], `early practice grade ${g} keeps the schedule`);
  }
  eq(A(fut, 1, {early: true}).again, 3, 'early Again requeues');
  eq(A(fut, 1, {early: true}).p.miss, T, 'early Again marks missed');
  // a miss sticks through the same day's repeat and clears on a later day's pass
  const m1 = A(null, 1).p;
  eq(m1.miss, T, 'Again marks the card missed today');
  const m2 = A(m1, 3, {learning: true}).p;
  eq(m2.miss, T, 'getting it right on the repeat the same day keeps it missed (tester: "Only ones I missed" was empty)');
  eq(plain(C.answer(m2, 3, '2026-12-02')).p.miss, undefined, 'right on a later day clears it');
  eq(plain(C.answer(m2, 3, '2026-12-02', {early: true})).p.miss, undefined, 'right in practice on a later day clears it too');
  eq(plain(C.answer(m2, 2, '2026-12-01', {early: true})).p.miss, T, 'Hard the same day keeps it');
  // button previews
  eq(plain(C.preview(null, T)), ['in 3 cards', 'later on', 'tomorrow', 'in 4 days'], 'preview new');
  eq(plain(C.preview(rv(10, 2.5), T)), ['in 3 cards', 'in 12 days', 'in 25 days', 'in 1 month'], 'preview review');
  eq(plain(C.preview(fut, T, {early: true})), ['in 3 cards', 'later on', 'no change', 'no change'], 'preview practice');
  // shuffle is a permutation and roughly uniform
  let s = 1;
  const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const counts = {};
  for (let i = 0; i < 60000; i++) { const k = C.shuffle([0, 1, 2], r).join(''); counts[k] = (counts[k] || 0) + 1; }
  const chi = Object.values(counts).reduce((a, c) => a + (c - 10000) ** 2 / 10000, 0);
  check(Object.keys(counts).length === 6 && chi < 20.5, 'Fisher-Yates uniform over 6 orders (chi² < 20.5, p≈0.001)', `chi²=${chi.toFixed(2)} ${JSON.stringify(counts)}`);
  eq(C.shuffle([1, 2, 3, 4, 5], r).sort(), [1, 2, 3, 4, 5], 'shuffle keeps every card');
}

if (suites.includes('stats')) {
  section('stats');
  let s = C.recordReview(null, '2026-12-01');
  eq(plain(s), {day: '2026-12-01', count: 1, streak: 1, streakDay: '2026-12-01'}, 'first review');
  s = C.recordReview(s, '2026-12-01');
  eq([s.count, s.streak], [2, 1], 'same day');
  s = C.recordReview(s, '2026-12-02');
  eq([s.count, s.streak], [1, 2], 'next day: count resets, streak grows');
  eq(C.streakNow(s, '2026-12-03'), 2, 'streak still alive the following day');
  eq(C.streakNow(s, '2026-12-04'), 0, 'a missed day shows 0');
  s = C.recordReview(s, '2026-12-05');
  eq(s.streak, 1, 'and restarts at 1');
  const m = C.recordReview({day: '2026-02-28', count: 4, streak: 9, streakDay: '2026-02-28'}, '2026-03-01');
  eq(m.streak, 10, 'streak across a month end');
  const cards = [{front: 'a', back: '1'}, {front: 'b', back: '2'}, {front: 'c', back: '3'}, {front: 'd', back: '4'}, {front: 'e', back: '5'}];
  const pg = {'b\u241e2': {reps: 2, ivl: 3, due: '2026-11-30', last: 2, miss: '2026-11-28'}, 'c\u241e3': {reps: 1, ivl: 1, due: '2026-12-03', last: 3}, 'd\u241e4': {reps: 1, ivl: 1, due: '2026-12-03', last: 3}, 'e\u241e5': {reps: 2, ivl: 9, due: '2026-12-09', last: 3, miss: '2026-12-01'}};
  eq(plain(C.counts(cards, pg, '2026-12-01')), {due: 1, fresh: 1, missed: 2, total: 5, next: '2026-12-03', nextN: 2}, 'counts');
}

if (suites.includes('share')) {
  section('share');
  for (const t of ['hola - hello', '# Ü\nü 😀 - x\n"q"\t"multi\nline"', '', 'x'.repeat(20000)]) {
    const code = await C.encodeShare(t);
    check(/^[zu][A-Za-z0-9_-]*$/.test(code), 'link code is URL-safe', code.slice(0, 40));
    eq(await C.decodeShare(code), t, `share round trip (${t.length} chars)`);
  }
  check((await C.encodeShare('word - meaning\n'.repeat(500))).length < 300, '500 repetitive lines compress into a short link');
  let threw = false; try { await C.decodeShare('z!!!!'); } catch (e) { threw = true; }
  check(threw, 'a damaged link throws (the page says so instead of opening junk)');
}

if (suites.includes('huge')) {
  section('huge');
  let big = '';
  for (let i = 0; i < 100000; i++) big += `word${i} - meaning ${i}\n`;
  let t0 = Date.now();
  const r = P(big);
  const ms = Date.now() - t0;
  eq(r.cards.length, 100000, '100,000 lines -> 100,000 cards');
  check(ms < 1500, `parsed in ${ms} ms`);
  const tabs = big.replace(/ - /g, '\t');
  t0 = Date.now(); eq(P(tabs).cards.length, 100000, '100,000 tab lines'); check(Date.now() - t0 < 2500, `tab parse in ${Date.now() - t0} ms`);
  const quotes = '"'.repeat(1) + 'a\t'.repeat(1) + ('"x\t'.repeat(30000)) + '\n';
  t0 = Date.now(); P(quotes, 'tab'); check(Date.now() - t0 < 2000, `30,000 unclosed quotes do not go quadratic (${Date.now() - t0} ms)`);
  const long = 'x'.repeat(200000) + ' - ' + 'y'.repeat(200000);
  eq(P(long).cards[0].back.length, 200000, 'one 400 kB line');
}

if (suites.includes('page')) {
  section('page');
  const require = createRequire(import.meta.url);
  let chromium;
  try { ({chromium} = require('playwright')); } catch (e) { console.log('  skipped: playwright not available'); }
  if (chromium) {
    const URL = process.env.URL || 'http://localhost:8099/tools/flashcard_creator.html';
    const browser = await chromium.launch();
    const fresh = async (init, vp) => {
      const c = await browser.newContext({viewport: vp || {width: 390, height: 844}});
      const p = await c.newPage();
      const errors = [], outside = [];
      p.on('pageerror', e => errors.push(e.message));
      p.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
      p.on('request', q => { const u = q.url(); if (!u.startsWith('http://localhost') && !u.startsWith('blob:') && !u.startsWith('data:')) outside.push(u); });
      if (init) await p.addInitScript(init);
      return {c, p, errors, outside};
    };
    let ok = true;
    try {
      const r0 = await fetch(URL); ok = r0.ok;
    } catch (e) { ok = false; }
    if (!ok) console.log(`  skipped: no server at ${URL} (npx http-server -p 8099)`);
    else {
      // example on arrival, above the fold on a phone
      let {c, p, errors, outside} = await fresh();
      await p.goto(URL);
      eq(await p.textContent('#parsedCount'), '7 cards', 'example deck parsed');
      eq(await p.textContent('#studyBtn'), 'Study 7 cards', 'study button counts new cards');
      const box = await p.locator('#studyBtn').boundingBox();
      check(box.y + box.height <= 844, 'Study button visible without scrolling on a phone');
      const wide = await p.evaluate(() => document.documentElement.scrollWidth);
      check(wide <= 390, 'no sideways scroll at 390 px', `scrollWidth ${wide}`);
      // first tap selects the example, typing replaces it
      await p.click('#src'); await p.waitForTimeout(50);
      await p.keyboard.type('perro - dog\ngato: cat\nnothing here');
      await p.waitForTimeout(80);
      eq(await p.textContent('#parsedCount'), '2 cards · 1 skipped', 'typing over the example');
      check((await p.textContent('#problems')).includes('Line 3'), 'problem names the line');
      // undo brings the example back
      await p.keyboard.press('Control+z'); await p.waitForTimeout(80);
      check((await p.inputValue('#src')) !== 'perro - dog\ngato: cat\nnothing here', 'Ctrl+Z undoes typing');
      await p.fill('#src', 'perro - dog\ngato: cat'); await p.waitForTimeout(80);
      // study: flip, grade, undo, finish
      await p.click('#studyBtn');
      check(await p.isVisible('#sCard'), 'study opens');
      await p.keyboard.press('Space');
      await p.keyboard.press('1');                    // Again: comes back
      await p.keyboard.press('Space'); await p.keyboard.press('3');
      eq(await p.textContent('#sWhere'), 'Card 3 of 3 · missed today, stays marked', 'missed card is back in the queue, and says it stays missed');
      await p.keyboard.press('z');
      eq((await p.textContent('#sWhere')).startsWith('Card 2 of 3'), true, 'undo goes back one card and keeps the requeued one');
      await p.keyboard.press('3');
      await p.keyboard.press('Space'); await p.keyboard.press('3');
      check(await p.isVisible('#sDone'), 'session finishes');
      await p.keyboard.press('1'); await p.waitForTimeout(400);
      eq(await p.evaluate(() => JSON.parse(localStorage.flashcardCreator).stats.count), 3, 'keys on the finish screen do nothing (old page re-rated the last card)');
      await p.click('#sDone .btn.primary'); await p.waitForTimeout(150);
      const stored = await p.evaluate(() => JSON.parse(localStorage.flashcardCreator));
      eq(Object.values(stored.progress).map(x => x.due).sort(), [C.addDays(C.ymd(new Date()), 1), C.addDays(C.ymd(new Date()), 1)], 'both cards due tomorrow');
      eq(await p.textContent('#studyBtn'), 'Practise all 2', 'nothing due -> practice');
      check((await p.textContent('#studyline')).includes('Practise the missed card'), 'the card missed and then repeated right stays missed');
      await p.click('#opts summary'); await p.selectOption('#optPool', 'missed');
      eq(await p.textContent('#studyBtn'), 'Study 1 card', '"Only ones I missed" finds it');
      await p.selectOption('#optPool', 'due');
      // reload keeps everything
      await p.reload(); await p.waitForTimeout(100);
      eq(await p.inputValue('#src'), 'perro - dog\ngato: cat', 'text survives reload');
      eq(await p.textContent('#studyBtn'), 'Practise all 2', 'progress survives reload');
      // share link
      const code = await p.evaluate(() => FC.encodeShare('# Shared\nuno - one\ndos - two\ntres - three'));
      await p.goto('about:blank'); await p.goto(URL + '#d=' + code); await p.waitForTimeout(150);
      eq(await p.textContent('#parsedCount'), '3 cards', 'shared link opens its cards');
      check(!(await p.evaluate(() => location.hash)), 'hash removed so a reload does not re-import');
      check((await p.textContent('#toastMsg')).includes('one Undo away'), 'own cards one Undo away');
      await p.click('#toastBtn'); await p.waitForTimeout(80);
      eq(await p.inputValue('#src'), 'perro - dog\ngato: cat', 'Undo restores own cards');
      await p.goto('about:blank'); await p.goto(URL + '#d=zAAAA'); await p.waitForTimeout(150);
      check((await p.textContent('#toastMsg')).includes('damaged'), 'damaged link explained');
      // delete a card from the list, then undo
      await p.fill('#src', 'a - 1\n"multi\nline"\t"x"\nb - 2'); await p.waitForTimeout(80);
      await p.click('#rows li[data-i="0"] .del'); await p.waitForTimeout(80);
      eq(await p.inputValue('#src'), '"multi\nline"\t"x"\nb - 2', 'row × deletes its line');
      await p.click('#rows li[data-i="0"] .del'); await p.waitForTimeout(80);
      eq(await p.inputValue('#src'), 'b - 2', 'row × deletes a card spanning two lines');
      await p.click('#toastBtn'); await p.waitForTimeout(80);
      eq(await p.inputValue('#src'), '"multi\nline"\t"x"\nb - 2', 'Undo brings it back');
      eq(errors, [], 'no console errors');
      eq(outside, [], 'no request leaves localhost');
      await c.close();

      // the old page's storage migrates
      ({c, p, errors} = await fresh(() => {
        if (localStorage.getItem('flashcardCreator')) return;
        localStorage.setItem('flashcards', JSON.stringify([{front: '<img src=x onerror="window.pwn=1">', back: 'b', category: 'c,"q"', difficulty: 3, created: '2026-01-01T00:00:00.000Z', lastStudied: '2026-11-30T10:00:00.000Z', box: 2, due: '2099-01-01T00:00:00.000Z'}, {front: 'x', back: 'y', category: '', difficulty: 2, created: '2026-01-01T00:00:00.000Z', lastStudied: null}]));
        localStorage.setItem('studiedToday', JSON.stringify({date: new Date().toDateString(), count: 4}));
        localStorage.setItem('studyStreak', JSON.stringify({count: 3, lastDate: new Date().toDateString()}));
      }));
      await p.goto(URL); await p.waitForTimeout(100);
      eq(await p.textContent('#parsedCount'), '2 cards', 'old cards migrated');
      check(!(await p.evaluate(() => window.pwn)), 'old HTML in a card is shown as text, not run');
      check((await p.textContent('#studyline')).includes('4 answered today'), 'studied-today migrated');
      check((await p.textContent('#studyline')).includes('3-day streak'), 'streak migrated');
      check((await p.textContent('#studyline')).includes('Practise the missed card'), 'old difficulty 3 counted as missed');
      eq(await p.textContent('#studyBtn'), 'Study 1 card', 'future-due card not due; new card is');
      eq(errors, [], 'no console errors after migration');
      await c.close();

      // corrupt storage does not kill the page
      ({c, p, errors} = await fresh(() => { localStorage.setItem('flashcardCreator', '{broken'); localStorage.setItem('flashcards', '{also broken'); }));
      await p.goto(URL); await p.waitForTimeout(100);
      eq(await p.textContent('#parsedCount'), '7 cards', 'corrupt storage -> example');
      eq(errors, [], 'no console errors on corrupt storage');
      await c.close();
    }
    await browser.close();
  }
}

console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
