#!/usr/bin/env node
// Test suite for tools/online_text_case_converter.html (Text Case Converter).
//
// Runs the page's DOM-free <script id="core"> block in Node. The page promises that every case it
// offers is right for the text people paste: shouted text becomes readable sentence and title case,
// title case follows the chosen style guide's minor-word rule (Chicago 17th ed. 8.159, AP, APA 7th
// ed. 6.17), words a writer capitalised on purpose (NASA, iPhone) survive when the text is not
// shouted, code cases split camel humps and acronyms and keep non-ASCII letters, each line is
// converted on its own, and nothing breaks on empty, whitespace, huge or non-ASCII input. Expected
// values are written by hand from those rules, not copied from the page. No browser, no server.
//
//   node test/online_text_case_converter.mjs              # everything
//   node test/online_text_case_converter.mjs title edges  # named suites only
//
// Suites: text, title, sentence, code, clean, stats, edges.

import {readFileSync} from 'fs';
import {fileURLToPath} from 'url';
import {dirname, join} from 'path';
import vm from 'vm';

const HERE = dirname(fileURLToPath(import.meta.url));
const PAGE = join(HERE, '..', 'tools', 'online_text_case_converter.html');
const ALL = ['text', 'title', 'sentence', 'code', 'clean', 'stats', 'edges'];
const picked = process.argv.slice(2).filter(a => !a.startsWith('--'));
const suites = picked.length ? picked : ALL;

let failures = 0, passes = 0;
const check = (ok, what, detail) => { if (ok) passes++; else { failures++; console.log(`  FAIL  ${what}${detail ? '\n          ' + detail : ''}`); } };
const eq = (got, want, what) => check(JSON.stringify(got) === JSON.stringify(want), what, `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
const section = name => console.log(`\n=== ${name} ===`);

const html = readFileSync(PAGE, 'utf8');
const src = html.match(/<script id="core">([\s\S]*?)<\/script>/)[1];
const ctx = {module: {exports: {}}};
vm.runInNewContext(src, ctx);
const C = ctx.module.exports;
const cv = (id, t, o) => C.convert(id, t, o);

if (suites.includes('text')) {
  section('text');
  eq(cv('lower', 'Hello WORLD'), 'hello world', 'lower');
  eq(cv('upper', 'straße'), 'STRASSE', 'upper: ß becomes SS');
  eq(cv('capital', "it's a dog's life"), "It's A Dog's Life", 'capital: not after apostrophe');
  eq(cv('capital', 'well-known (fact)'), 'Well-Known (Fact)', 'capital: after hyphen and bracket');
  eq(cv('capital', 'über straße'), 'Über Straße', 'capital: non-ASCII');
  eq(cv('alternating', 'ab, cd'), 'aB, cD', 'alternating counts letters only');
  eq(cv('inverse', 'Hello World 1'), 'hELLO wORLD 1', 'inverse');
  eq(cv('lower', '  a\n\n b  '), '  a\n\n b  ', 'text cases keep spacing');
}

if (suites.includes('title')) {
  section('title');
  eq(cv('title', 'the lord of the rings'), 'The Lord of the Rings', 'articles and of');
  eq(cv('title', 'HOW TO WIN FRIENDS AND INFLUENCE PEOPLE'), 'How to Win Friends and Influence People', 'shouted');
  eq(cv('title', 'a tale of two cities: the end of an era'), 'A Tale of Two Cities: The End of an Era', 'after a colon');
  eq(cv('title', 'what is it about?'), 'What Is It About?', 'last word and short verbs');
  eq(cv('title', 'my trip to NASA with my iPhone'), 'My Trip to NASA with My iPhone', 'Chicago: with lowercase, NASA and iPhone kept');
  eq(cv('title', 'my trip to NASA with my iPhone', {style: 'ap'}), 'My Trip to NASA With My iPhone', 'AP: four-letter preposition capitalised');
  eq(cv('title', 'walking through the woods', {style: 'chicago'}), 'Walking through the Woods', 'Chicago: long preposition lowercase');
  eq(cv('title', 'walking through the woods', {style: 'apa'}), 'Walking Through the Woods', 'APA: long preposition capitalised');
  eq(cv('title', 'the lord of the rings', {style: 'all'}), 'The Lord Of The Rings', 'every word');
  eq(cv('title', 'state-of-the-art design'), 'State-of-the-Art Design', 'hyphenated compound');
  eq(cv('title', 'über die brücke'), 'Über Die Brücke', 'non-ASCII first letters');
  eq(cv('title', '10 tips for a better life'), '10 Tips for a Better Life', 'leading number');
  eq(cv('title', 'one\ntwo of us'), 'One\nTwo of Us', 'each line is its own title');
  eq(cv('title', '"the end"'), '"The End"', 'quotes');
}

if (suites.includes('sentence')) {
  section('sentence');
  eq(cv('sentence', 'THIS IS URGENT. CALL ME!'), 'This is urgent. Call me!', 'shouted text');
  eq(cv('sentence', "i think i'm done. are you? yes!"), "I think I'm done. Are you? Yes!", 'pronoun I and ? !');
  eq(cv('sentence', 'My Trip To NASA'), 'My trip to NASA', 'acronym kept when not shouted');
  eq(cv('sentence', '  leading space'), '  Leading space', 'leading whitespace');
  eq(cv('sentence', 'first line\nsecond line'), 'First line\nSecond line', 'each line starts a sentence');
  eq(cv('sentence', 'ÉCOLE. ÜBER ALLES'), 'École. Über alles', 'non-ASCII sentence starts');
  eq(cv('sentence', 'he said "hi." then left'), 'He said "hi." Then left', 'after a closing quote');
  eq(cv('sentence', 'PLEASE REVIEW THE Q3 REPORT. 4K VIDEO'), 'Please review the Q3 report. 4K video', 'codes with digits survive shouting');
  eq(cv('sentence', 'CLOSED ON FRIDAY, OPEN IN MAY AND JUNE.'), 'Closed on Friday, open in may and June.', 'weekdays and months (not may/march)');
  eq(cv('sentence', 'THE NASA TEAM AND THE CEO. VIDEO ID'), 'The NASA team and the CEO. Video ID', 'common acronyms restored in shouted text, not inside words');
  eq(cv('sentence', 'set user_id in config.json'), 'Set user_id in config.json', 'identifiers and file names left alone');
  eq(cv('title', 'mail me at bob@example.com'), 'Mail Me at bob@example.com', 'e-mail addresses left alone');
  eq(cv('sentence', 'PLEASE SET THE firstName FIELD RIGHT NOW'), 'Please set the firstName field right now', 'camelCase identifiers survive shouting');
  eq(cv('sentence', 'e.g. this'), 'E.g. This', 'abbreviations are not detected (documented)');
}

if (suites.includes('code')) {
  section('code');
  eq(C.words('XMLHttpRequest parseJSON'), ['XML', 'Http', 'Request', 'parse', 'JSON'], 'words: humps and acronyms');
  eq(cv('camel', 'XMLHttpRequest parseJSON'), 'xmlHttpRequestParseJson', 'camel');
  eq(cv('pascal', 'hello world'), 'HelloWorld', 'pascal');
  eq(cv('snake', 'snake_case_value-with-dash'), 'snake_case_value_with_dash', 'snake from mixed separators');
  eq(cv('camel', 'about NASA’s new rover'), 'aboutNasasNewRover', 'possessive on an acronym stays one word');
  eq(cv('capital', 'THIS IS LOUD Q3'), 'This Is Loud Q3', 'capital: shouted text is lowered first');
  eq(cv('kebab', "it's a dog's life"), 'its-a-dogs-life', 'kebab drops apostrophes');
  eq(cv('constant', 'max retry count'), 'MAX_RETRY_COUNT', 'constant');
  eq(cv('dot', 'Hello World'), 'hello.world', 'dot');
  eq(cv('snake', 'ÄPFEL über straße'), 'äpfel_über_straße', 'non-ASCII letters kept');
  eq(cv('camel', '123abc 4ever'), '123abc4ever', 'digits');
  eq(cv('snake', 'user id\nfirst name'), 'user_id\nfirst_name', 'one identifier per line');
  eq(cv('camel', '  --hello--  '), 'hello', 'stray punctuation and spaces');
  eq(cv('kebab', 'Price: $5 (USD)'), 'price-5-usd', 'symbols dropped');
}

if (suites.includes('clean')) {
  section('clean');
  eq(cv('lower', 'A1 B2', {numbers: true}), 'a b', 'remove numbers');
  eq(cv('lower', 'Hä, ok!', {punctuation: true}), 'hä ok', 'remove punctuation keeps non-ASCII letters');
  eq(cv('lower', 'a b\nc', {spaces: true}), 'abc', 'remove all spaces');
  eq(cv('lower', 'a\r\n\r\nb', {linebreaks: true}), 'a b', 'line breaks, CRLF');
  eq(cv('lower', '  a   b  \n c ', {extraspaces: true}), 'a b\nc', 'trim extra spaces');
  eq(cv('upper', 'a\r\nb'), 'A\nB', 'CRLF normalised');
}

if (suites.includes('stats')) {
  section('stats');
  eq(C.stats(''), {chars: 0, words: 0, lines: 0}, 'empty');
  eq(C.stats('hello world\nbye'), {chars: 15, words: 3, lines: 2}, 'simple');
  eq(C.stats('👍🏽 é'), {chars: 3, words: 2, lines: 1}, 'graphemes, not UTF-16 units');
}

if (suites.includes('edges')) {
  section('edges');
  for (const c of C.CASES) {
    eq(cv(c.id, ''), '', `${c.id}: empty`);
    check(typeof cv(c.id, '   ') === 'string', `${c.id}: whitespace`);
  }
  const big = 'The QUICK brown fox, jumps over the lazy dog. '.repeat(20000);
  const t0 = Date.now();
  for (const c of C.CASES) cv(c.id, big);
  const ms = Date.now() - t0;
  check(ms < 4000, `all cases on ${big.length} chars in ${ms} ms`);
  eq(cv('upper', '日本語 テキスト'), '日本語 テキスト', 'scripts without case untouched');
  eq(cv('snake', '日本語 テキスト'), '日本語_テキスト', 'caseless words still joined');
  let threw = false; try { cv('nope', 'x'); } catch { threw = true; }
  check(threw, 'unknown case throws');
}

console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
