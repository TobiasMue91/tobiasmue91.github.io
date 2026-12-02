#!/usr/bin/env node
// Test suite for tools/text_to_speech.html (Text to Speech).
//
// The page promises: every word of a pasted text is read, in order, once, by a voice for its language that runs on the
// device unless the person opts into online voices; the highlight sits on the word being spoken; pause, jump, speed and
// voice changes carry on from the current word; the text and settings survive a reload, and nothing is uploaded.
// The logic lives in the page's DOM-free <script id="core"> block, which the first suites run in Node's vm:
//   chunks    sentence splitting (abbreviations, initials, links, numbers, CJK, Arabic and Devanagari stops), lines as
//             hard breaks, over-long sentences cut at clauses then spaces, never inside a word, a surrogate pair or a
//             letter and its marks; and on random text: chunks in order, inside the text, trimmed, at most `max` long,
//             and nothing speakable left out. A 1,000,000-character text splits in under 3 s
//   spoken    what the voice is given is exactly as long as the text shown (so word positions map 1:1), links read as
//             "link", markdown marks silent, and `raw` changes nothing
//   detect    the language of 30 texts in 25 languages and scripts; too little text gives '' rather than a guess
//   voices    a local voice for the text's language, the region of the reader preferred, Enhanced/Natural over plain,
//             novelty and eSpeak voices last, online voices only when allowed
//   numbers   listening time (165 words a minute, 6 CJK characters a second, scaled by speed), clocks, "about" phrases,
//             counts of characters (code points) and words (also in Japanese), settings clamped from stored or typed values
//   page      (Chromium, needs `npx http-server -p 8099`) with test/text_to_speech_voices.js standing in for the browser's
//             voices: the example on arrival, every sentence spoken in order, highlight on the spoken word, pause and
//             resume at the word, click to jump, speed and voice changes mid-sentence, the language warning, online
//             voices hidden until chosen, Esc, reload keeping text, settings and place, clear and undo, paste over the
//             example, .txt/.srt/.html files and a refused image, nothing-to-read and no-voices states, a 1 MB text,
//             no console errors and no request leaving the site but fonts
//
//   npm run test:tts                          # or: node test/text_to_speech.mjs
//   node test/text_to_speech.mjs chunks page  # named suites only

import {readFileSync} from 'fs';
import {fileURLToPath} from 'url';
import {dirname, join} from 'path';
import {createRequire} from 'module';
import vm from 'vm';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
const ALL = ['chunks', 'spoken', 'detect', 'voices', 'numbers', 'page'];
const picked = process.argv.slice(2).filter(a => !a.startsWith('--'));
const suites = picked.length ? picked : ALL;
const URL_BASE = 'http://localhost:8099/tools/text_to_speech.html';

let failures = 0, passes = 0;
const check = (ok, what, detail) => { if (ok) passes++; else { failures++; console.log(`  FAIL  ${what}${detail !== undefined ? '\n          ' + detail : ''}`); } };
const eq = (got, want, what) => check(JSON.stringify(got) === JSON.stringify(want), what, `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
const section = name => console.log(`\n=== ${name} ===`);

const html = readFileSync(join(ROOT, 'tools', 'text_to_speech.html'), 'utf8');
const src = html.match(/<script id="core">([\s\S]*?)<\/script>/)[1];
const ctx = {module: {exports: {}}};
vm.runInNewContext(src, ctx);
const T = ctx.module.exports;
const parts = (t, o) => T.chunks(t, o).map(c => t.slice(c.start, c.end));

// a seeded PRNG so a failure can be replayed
function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

// ---------------------------------------------------------------------------------------------------------------------
if (suites.includes('chunks')) {
  section('chunks');
  eq(parts(''), [], 'empty text');
  eq(parts('   \n\t  \n'), [], 'whitespace only');
  eq(parts('— … ★ *** ---'), [], 'symbols only');
  eq(parts('Hello.'), ['Hello.'], 'one sentence');
  eq(parts('  Hello there.  '), ['Hello there.'], 'trimmed');
  eq(parts('One. Two! Three? Four'), ['One.', 'Two!', 'Three?', 'Four'], 'stops . ! ?');
  eq(parts('Dr. Smith arrived. He sat down.'), ['Dr. Smith arrived.', 'He sat down.'], 'Dr. is not a stop');
  eq(parts('Mr. and Mrs. Brown met Prof. Lee at St. Paul\'s, i.e. the cathedral, e.g. on Sunday. Done.'),
    ['Mr. and Mrs. Brown met Prof. Lee at St. Paul\'s, i.e. the cathedral, e.g. on Sunday.', 'Done.'], 'English abbreviations');
  eq(parts('J. R. R. Tolkien wrote it. Then he slept.'), ['J. R. R. Tolkien wrote it.', 'Then he slept.'], 'initials');
  eq(parts('Das ist z.B. ein Test. Weiter.'), ['Das ist z.B. ein Test.', 'Weiter.'], 'German z.B.');
  eq(parts('Pi is 3.14. Version 2.0.1 shipped! It costs 1.204,50 euro.'), ['Pi is 3.14.', 'Version 2.0.1 shipped!', 'It costs 1.204,50 euro.'], 'numbers keep their points');
  eq(parts('Visit https://example.com/page?x=1. Bye.'), ['Visit https://example.com/page?x=1.', 'Bye.'], 'a link with ? stays whole');
  eq(parts('Write to a.b@example.co.uk? Sure.'), ['Write to a.b@example.co.uk?', 'Sure.'], 'an address stays whole');
  eq(parts('He said "Stop!" Then he left.'), ['He said "Stop!"', 'Then he left.'], 'closing quote stays with its sentence');
  eq(parts('Title\nBody text here.'), ['Title', 'Body text here.'], 'a line is a hard break');
  eq(parts('# Heading\n- item one\n- item two'), ['# Heading', '- item one', '- item two'], 'markdown lines');
  eq(parts('One.\r\nTwo.'), ['One.', 'Two.'], 'CRLF');
  eq(parts('これは日本語の文章です。二番目の文。'), ['これは日本語の文章です。', '二番目の文。'], 'Japanese 。');
  eq(parts('你好！你好吗？我很好。'), ['你好！', '你好吗？', '我很好。'], 'Chinese ！？。');
  eq(parts('هل أنت بخير؟ نعم.'), ['هل أنت بخير؟', 'نعم.'], 'Arabic ؟');
  eq(parts('यह एक वाक्य है। यह दूसरा है।'), ['यह एक वाक्य है।', 'यह दूसरा है।'], 'Devanagari danda');
  eq(parts('Привет. Как дела?'), ['Привет.', 'Как дела?'], 'Cyrillic');
  eq(parts('Hi 👋🏽 there. 😀'), ['Hi 👋🏽 there.', '😀'], 'emoji alone is something to say');

  // over-long sentences
  const words = Array.from({length: 120}, (_, i) => 'word' + i).join(' ');
  const lw = parts(words);
  check(lw.length >= 4 && lw.every(p => p.length <= T.MAX), 'a long sentence without stops is cut to <= MAX', lw.map(p => p.length).join(','));
  eq(lw.join(' '), words, 'cut at spaces: no word split');
  const clause = 'In the beginning, when everything was still quiet and nobody had yet thought of anything at all, ' +
    'there was a long sentence that went on and on, gathering clauses like a snowball gathers snow, until finally, at long last, it ended.';
  const cl = parts(clause);
  check(cl.length >= 2 && cl.slice(0, -1).every(p => /,$/.test(p)), 'a long sentence is cut at commas first', JSON.stringify(cl));
  const han = '我'.repeat(450);
  eq(parts(han).map(p => p.length), [200, 200, 50], 'CJK without stops cut at MAX');
  const emo = '😀'.repeat(250);
  check(parts(emo).every(p => !/^[\uDC00-\uDFFF]|[\uD800-\uDBFF]$/.test(p)), 'no chunk splits a surrogate pair');
  const deva = 'किताब'.repeat(100);
  check(parts(deva).every(p => !/^\p{M}/u.test(p)), 'no chunk starts with a combining mark');
  check(parts(words, {max: 80}).every(p => p.length <= 80), 'max option honoured');

  // invariants on random text
  const r = rng(7), alpha = ['a', 'b', 'Hello', 'world', ' ', ' ', ' ', '. ', '! ', '? ', '\n', '\n\n', ', ', '3.5', 'Dr. ', '日本', '。', '😀', 'é', '—', 'https://x.io/a?b=1 ', '\t'];
  let bad = 0, first = '';
  for (let k = 0; k < 400; k++) {
    let t = ''; const n = Math.floor(r() * 120);
    for (let j = 0; j < n; j++) t += alpha[Math.floor(r() * alpha.length)];
    const cs = T.chunks(t, {max: 40 + Math.floor(r() * 160)});
    let prev = 0, ok = true;
    for (const c of cs) {
      const s = t.slice(c.start, c.end);
      if (c.start < prev || c.end <= c.start || c.end > t.length || s !== s.trim() || s.length > 200) ok = false;
      prev = c.end;
    }
    // everything outside the chunks is silent
    let rest = t; for (const c of [...cs].reverse()) rest = rest.slice(0, c.start) + ' '.repeat(c.end - c.start) + rest.slice(c.end);
    if (/[\p{L}\p{N}]/u.test(rest)) ok = false;
    if (!ok) { bad++; if (!first) first = JSON.stringify(t); }
  }
  check(bad === 0, 'random texts: ordered, inside, trimmed, short, nothing left out', bad + ' bad, first ' + first);

  const big = ('This is a sentence of a long book, with a comma. And Dr. Who said so! ' + 'Line\n').repeat(14000);
  const t0 = Date.now(); const bc = T.chunks(big); const ms = Date.now() - t0;
  check(big.length > 1e6 && ms < 3000, `1,000,000+ characters split in ${ms} ms`);
  check(bc.length === 3 * 14000, '... into ' + bc.length + ' chunks');
}

// ---------------------------------------------------------------------------------------------------------------------
if (suites.includes('spoken')) {
  section('spoken');
  const same = ['Plain text stays.', 'Visit https://example.com/a?b=1 now', '**bold** and _x_ and `code`', '# Heading', '- item',
    '1. first', '> quote', 'see [the docs](https://d.io/x) here', '-----', '=== Title ===', 'a—b', '日本語', '😀 ok', ''];
  for (const s of same) check(T.spoken(s).length === s.length, 'same length: ' + JSON.stringify(s));
  const r = rng(11); let bad = 0;
  for (let k = 0; k < 500; k++) {
    let s = ''; for (let j = 0; j < 40; j++) s += '*_#`-=[]()hw. :/x1é😀\n'[Math.floor(r() * 25)] || ' ';
    if (T.spoken(s).length !== s.length) bad++;
  }
  check(bad === 0, 'same length on 500 random strings', bad);
  eq(T.spoken('Visit https://example.com/page?x=1.'), 'Visit link                        .', 'a link is read as "link"');
  eq(T.spoken('www.example.org is up'), 'link            is up', 'www. link');
  eq(T.spoken('# Heading'), '  Heading', 'heading mark silent');
  eq(T.spoken('- item'), '  item', 'bullet silent');
  eq(T.spoken('3. third'), '   third', 'numbered item mark silent');
  eq(T.spoken('a **bold** move'), 'a   bold   move', 'bold marks silent');
  eq(T.spoken('see [the docs](https://d.io/x) here'), 'see  the docs                  here', 'markdown link reads its label');
  eq(T.spoken('-----'), '     ', 'a rule is silent');
  eq(T.spoken('5 * 3 = 15 and 2 - 1'), '5 * 3 = 15 and 2 - 1', 'arithmetic kept');
  eq(T.spoken('snake_case_name'), 'snake_case_name', 'underscores inside a word kept');
  eq(T.spoken('Visit https://x.io now', {raw: true}), 'Visit https://x.io now', 'raw changes nothing');
  eq(T.spoken('Mehr: www.example-bahn.de/streik', {lang: 'de'}), 'Mehr: Link                      ', 'a link is read in the text\'s language');
  eq(T.spoken('voir https://exemple.fr/a', {lang: 'fr-CA'}), 'voir lien                ', '... French');
  eq(T.spoken('[Drucken](javascript:print())'), ' Drucken                     ', 'a markdown link whose address has brackets');
  eq(T.spoken('Teilen  |  Drucken  ⋯⋯⋯'), 'Teilen     Drucken     ', 'separators and ellipsis runs are silent');
  eq(T.spoken('a|b and x — y, wait… what'), 'a|b and x — y, wait… what', 'a single | inside a word, a dash and an ellipsis kept');
}

// ---------------------------------------------------------------------------------------------------------------------
if (suites.includes('detect')) {
  section('detect');
  const D = [
    ['The quick brown fox jumps over the lazy dog, and it was not happy about that.', 'en'],
    ['I think that this is the best thing you have ever done for us.', 'en'],
    ['Der Hund ist nicht hier und die Katze auch nicht.', 'de'],
    ['Ich weiß nicht, ob wir das schaffen, aber wir versuchen es.', 'de'],
    ['Le chat est sur la table et il ne veut pas descendre.', 'fr'],
    ['Nous avons mangé une pomme dans le jardin avec les enfants.', 'fr'],
    ['El perro está en la casa y no quiere salir con los niños.', 'es'],
    ['¿Dónde está la estación? Necesito un tren para la ciudad.', 'es'],
    ['Il gatto è sul tavolo e non vuole scendere per la cena.', 'it'],
    ['O gato está em cima da mesa e não quer descer para o jantar.', 'pt'],
    ['De kat zit op de tafel en het wil niet naar beneden komen.', 'nl'],
    ['Katten sitter på bordet och vill inte komma ner till det.', 'sv'],
    ['Kot jest na stole i nie chce zejść, ale to nic.', 'pl'],
    ['Kedi masanın üstünde ve aşağı inmek için çok bekliyor ama.', 'tr'],
    ['今日はとても良い天気ですね。散歩に行きましょう。', 'ja'],
    ['東京は日本の首都です。', 'ja'],
    ['今天天气很好，我们去公园散步吧。', 'zh'],
    ['오늘은 날씨가 정말 좋네요. 산책하러 갑시다.', 'ko'],
    ['Сегодня очень хорошая погода, пойдём гулять.', 'ru'],
    ['Сьогодні дуже гарна погода, ходімо гуляти в її парк.', 'uk'],
    ['الطقس جميل جدا اليوم، دعنا نذهب للتنزه.', 'ar'],
    ['امروز هوا خیلی خوب است، بیایید پیاده روی کنیم و چای بنوشیم.', 'fa'],
    ['מזג האוויר יפה מאוד היום, בואו נלך לטייל.', 'he'],
    ['Ο καιρός είναι πολύ ωραίος σήμερα.', 'el'],
    ['आज मौसम बहुत अच्छा है, चलो घूमने चलते हैं।', 'hi'],
    ['วันนี้อากาศดีมาก ไปเดินเล่นกันเถอะ', 'th'],
    ['Hôm nay trời rất đẹp, chúng ta đi dạo nhé và của những người.', 'vi'],
    ['Dnes je velmi hezké počasí a já jsem rád, že to je tak.', 'cs'],
    ['Tänään on todella kaunis ilma ja se on hyvä, että hän on täällä.', 'fi'],
    ['Hello 👋 the meeting is at 3pm and it is in room 4.', 'en']
  ];
  for (const [t, want] of D) eq(T.detect(t).lang, want, 'detect ' + t.slice(0, 32));
  eq(T.detect('').lang, '', 'empty: no guess');
  eq(T.detect('12345 !!! ...').lang, '', 'digits and symbols: no guess');
  eq(T.detect('OK').lang, '', 'one short word: no guess');
  check(T.detect('Der Hund ist nicht hier und die Katze auch nicht.').sure, 'a clear German sentence is sure');
  check(!T.detect('Hello Paris').sure, 'two words are not sure');
}

// ---------------------------------------------------------------------------------------------------------------------
if (suites.includes('voices')) {
  section('voices');
  const V = (name, lang, localService = true, def = false) => ({name, lang, localService, default: def, voiceURI: name});
  const vs = [V('Samantha', 'en-US', true, true), V('Daniel', 'en-GB'), V('Samantha (Enhanced)', 'en-US'), V('Albert', 'en-US'), V('Bad News', 'en-US'),
    V('Anna', 'de-DE'), V('Google Deutsch', 'de-DE', false), V('Google español', 'es-ES', false), V('eSpeak Spanish', 'es'),
    V('Kyoko', 'ja-JP'), V('Microsoft Zira - English (United States)', 'en-US'), V('Microsoft Aria Online (Natural) - English (United States)', 'en-US', false),
    V('Thomas', 'fr_FR'), V('Amélie', 'fr-CA')];
  const name = (l, o) => (T.pick(vs, l, o) || {}).name;
  eq(name('en'), 'Samantha (Enhanced)', 'English: an Enhanced voice first');
  eq(name('en', {region: 'GB'}), 'Daniel', 'English for a British reader: en-GB first');
  eq(name('en-GB'), 'Daniel', 'en-GB asked: en-GB');
  eq(name('de'), 'Anna', 'German: the local voice, not Google Deutsch');
  eq(name('de', {localOnly: false}), 'Google Deutsch', 'German with online voices allowed: the better online voice');
  eq(name('es'), 'eSpeak Spanish', 'Spanish: the only local Spanish voice, eSpeak or not');
  eq(name('es', {localOnly: false}), 'Google español', 'Spanish with online allowed: Google over eSpeak');
  eq(name('ja'), 'Kyoko', 'Japanese');
  eq(name('fr'), 'Thomas', 'fr_FR with an underscore is French');
  eq(name('fr-CA'), 'Amélie', 'fr-CA asked: Canadian French');
  check(T.primary(T.pick(vs, 'ko').lang) !== 'ko', 'Korean with no Korean voice: some voice, flagged by the page as a mismatch');
  eq(T.pick(vs, 'ko', {fallback: false}), null, 'Korean, no fallback: null');
  eq(T.pick([], 'en'), null, 'no voices: null');
  const en = T.rank(vs, 'en').filter(v => v.lang.startsWith('en')).map(v => v.name);
  check(en.indexOf('Albert') > en.indexOf('Samantha') && en.indexOf('Bad News') > en.indexOf('Microsoft Zira - English (United States)'), 'novelty voices rank last', en.join(', '));
  check(T.rank(vs, 'en')[0].localService !== false, 'online voices are not first by default');
  eq(T.normLang('en_us'), 'en-US', 'normLang en_us');
  eq(T.primary('zh-Hant-TW'), 'zh', 'primary subtag');
}

// ---------------------------------------------------------------------------------------------------------------------
if (suites.includes('numbers')) {
  section('numbers');
  const near = (a, b, what) => check(Math.abs(a - b) < 0.01, what, `got ${a}, want ${b}`);
  near(T.seconds('word '.repeat(165), 1), 60, '165 words at 1x: one minute');
  near(T.seconds('word '.repeat(165), 2), 30, '... at 2x: 30 s');
  near(T.seconds('word '.repeat(165), 0.5), 120, '... at 0.5x: 2 min');
  near(T.seconds('日'.repeat(60), 1), 10, '60 kanji: 10 s');
  near(T.seconds('', 1), 0, 'empty: 0');
  near(T.seconds('word', 0), T.seconds('word', 1), 'rate 0 treated as 1');
  eq(T.clock(0), '0:00', 'clock 0'); eq(T.clock(65), '1:05', 'clock 65'); eq(T.clock(3661), '1:01:01', 'clock 1 h'); eq(T.clock(-3), '0:00', 'clock negative');
  const A = [[0, 'under a second'], [0.4, 'under a second'], [1, '1 s'], [23, '23 s'], [59.4, '59 s'], [59.6, '1 min'], [62, '1 min'],
    [90, '1 min 30 s'], [3597, '59 min 55 s'], [3599, '1 h'], [3631, '1 h 1 min'], [7230, '2 h 1 min'], [NaN, 'under a second']];
  for (const [x, w] of A) eq(T.about(x), w, 'about ' + x);
  eq(T.count(''), {chars: 0, words: 0}, 'count empty');
  eq(T.count('Hello world 😀'), {chars: 13, words: 2}, 'count: emoji is one character');
  eq(T.count("don't stop-motion"), {chars: 17, words: 2}, "count: don't and stop-motion");
  check(T.count('これは日本語の文章です。').words >= 4, 'count: Japanese is counted in words');
  eq(T.count('  \n ').words, 0, 'count: whitespace has no words');
  eq(T.settings({}), {rate: 1, pitch: 1, volume: 1, voice: '', online: false}, 'settings defaults');
  eq(T.settings({rate: '1,5', pitch: '2.7', volume: -1, voice: 5, online: 'true'}), {rate: 1.5, pitch: 2, volume: 0, voice: '', online: true}, 'settings clamped, decimal comma');
  eq(T.settings({rate: 'fast', pitch: null, volume: '0.333'}), {rate: 1, pitch: 1, volume: 0.33, voice: '', online: false}, 'settings garbage');
  eq(T.settings({rate: 9}).rate, 3, 'rate capped at 3x');
  eq(T.settings({rate: 0.1}).rate, 0.5, 'rate floored at 0.5x');
  eq(T.wordAt('Hello brave world', 7), [6, 11], 'wordAt middle');
  eq(T.wordAt('Hello brave world', 6), [6, 11], 'wordAt start');
  eq(T.wordAt("it's", 0), [0, 4], "wordAt it's");
  eq(T.wordAt('ab', 5), null, 'wordAt past the end');
  const L = [{start: 0, end: 5}, {start: 6, end: 10}];
  eq([T.chunkAt(L, 0), T.chunkAt(L, 5), T.chunkAt(L, 7), T.chunkAt(L, 99), T.chunkAt([], 3)], [0, 1, 1, 1, -1], 'chunkAt');
}

// ---------------------------------------------------------------------------------------------------------------------
if (suites.includes('page')) {
  section('page');
  const require = createRequire(import.meta.url);
  let chromium;
  try { ({chromium} = require('playwright')); } catch (e) { console.log('  skipped: playwright is not installed'); }
  let up = false;
  try { up = (await fetch(URL_BASE)).ok; } catch (e) { /* not running */ }
  if (chromium && !up) console.log('  skipped: start a server first: npx http-server -p 8099');
  if (chromium && up) await pageSuite(chromium);
}

async function pageSuite(chromium) {
  const STUB = readFileSync(join(HERE, 'text_to_speech_voices.js'), 'utf8');
  const browser = await chromium.launch();
  const errors = [], outside = [];
  async function open(pre = '', viewport = {width: 1200, height: 860}) {
    const c = await browser.newContext({viewport});
    await c.addInitScript('window.__ttsMsPerWord = 40;' + pre + STUB);
    const p = await c.newPage();
    p.on('pageerror', e => errors.push(String(e)));
    p.on('console', m => { if (m.type() === 'error' && !/fonts\.g/.test(m.text())) errors.push(m.text()); });
    p.on('request', r => { const u = new URL(r.url()); if (!/^(localhost|fonts\.googleapis\.com|fonts\.gstatic\.com)$/.test(u.hostname) && u.protocol.startsWith('http')) outside.push(r.url()); });
    await p.goto(URL_BASE); await p.waitForFunction(() => speechSynthesis.getVoices().length > 0); await p.waitForTimeout(150);
    return {c, p};
  }
  const spoken = p => p.evaluate(() => window.__tts.map(x => x.text));
  const until = (p, fn, arg, ms = 8000) => p.waitForFunction(fn, arg, {timeout: ms}).then(() => true, () => false);
  const label = p => p.getAttribute('#playBtn', 'aria-label');

  let {c, p} = await open();
  // arrival
  const ex = await p.inputValue('#text');
  check(/Press play/.test(ex), 'the example text is there on arrival');
  check(!(await p.isDisabled('#playBtn')), 'Play is ready on arrival');
  check(/^About .* · .* words · .* characters/.test(await p.textContent('#meta')), 'listening time and counts shown', await p.textContent('#meta'));
  check(/Samantha/.test(await p.textContent('#trust')) && /Nothing leaves/.test(await p.textContent('#trust')), 'the voice and "nothing leaves" are named near the controls');

  // every sentence, in order, once
  const TXT = 'One two three. Four five six.\n\nSeven eight nine! Ten eleven twelve?';
  await p.fill('#text', TXT); await p.waitForTimeout(350);
  await p.click('#playBtn');
  check(await until(p, () => document.querySelector('.hl.on')), 'the word highlight appears');
  const hlText = await p.evaluate(() => { const h = document.querySelector('.hl').getBoundingClientRect(); const r = document.caretRangeFromPoint(h.x + h.width / 2, h.y + h.height / 2); return r && r.startContainer.data ? r.startContainer.data : ''; });
  check(TXT.includes(hlText.trim().split(/\s/)[0] || 'x'), 'the highlight sits on the text being read');
  check(await until(p, () => document.getElementById('playBtn').getAttribute('aria-label') === 'Read again'), 'reading finishes');
  eq(await spoken(p), ['One two three.', 'Four five six.', 'Seven eight nine!', 'Ten eleven twelve?'], 'every sentence once, in order');
  eq(await p.textContent('#where'), 'Finished', 'finished is shown');
  eq((await p.evaluate(() => window.__tts.map(x => x.voice)))[0], 'Samantha', 'English text: the local English voice');

  // pause and resume at the word
  await p.evaluate(() => { window.__tts.length = 0; window.__ttsMsPerWord = 200; });
  await p.click('#playBtn'); await p.waitForTimeout(450);
  await p.click('#playBtn');
  eq(await label(p), 'Resume', 'pause');
  await p.evaluate(() => { window.__tts.length = 0; });
  await p.click('#playBtn'); await p.waitForTimeout(60);
  const res = await spoken(p);
  eq(res, ['One two three.'], 'resume starts again at the beginning of the sentence it stopped in');

  // speed change mid-sentence
  await p.waitForTimeout(450);
  await p.evaluate(() => { window.__tts.length = 0; });
  await p.click('#speeds button[data-r="1.5"]'); await p.waitForTimeout(80);
  const sp = await p.evaluate(() => window.__tts.map(x => [x.text, x.rate]));
  check(sp.length && sp[0][1] === 1.5 && !/^One/.test(sp[0][0]), 'a speed change carries on at 1.5x from the current word', JSON.stringify(sp));
  eq(await p.getAttribute('#speeds button[data-r="1.5"]', 'aria-pressed'), 'true', 'speed shown');

  // click to jump
  await p.click('#playBtn'); // pause
  const pt = await p.evaluate(() => { const tw = document.createTreeWalker(document.getElementById('reader'), NodeFilter.SHOW_TEXT); let t; while ((t = tw.nextNode())) { const i = t.data.indexOf('Ten'); if (i >= 0) { const r = document.createRange(); r.setStart(t, i); r.setEnd(t, i + 3); const q = r.getBoundingClientRect(); return {x: q.x + 4, y: q.y + q.height / 2}; } } });
  await p.evaluate(() => { window.__tts.length = 0; });
  await p.mouse.click(pt.x, pt.y); await p.waitForTimeout(60);
  eq(await p.textContent('#where'), 'Sentence 4 of 4', 'a click on a sentence moves there');
  eq(await spoken(p), ['Ten eleven twelve?'], '... and reads from there');
  await p.keyboard.press('Escape'); await p.waitForTimeout(50);
  check(await p.isVisible('#text') && (await label(p)) === 'Play', 'Esc stops and gives the text back for editing');

  // what is not read aloud is shown as such
  await p.keyboard.press('Escape');
  await p.fill('#text', '## Plan\nSee https://example.com/a?b=1 now. **Done** ⋯⋯⋯\n|'); await p.waitForTimeout(300);
  await p.click('#fwdBtn');
  const marks = await p.$$eval('#reader .skip, #reader .as', es => es.map(e => e.className + ':' + e.textContent + (e.dataset.say ? '>' + e.dataset.say : '')));
  eq(marks, ['skip:## ', 'as:https://example.com/a?b=1>link', 'skip:**', 'skip:**', 'skip:⋯⋯⋯', 'skip:|'], 'the reading view hides what is not said and shows a link as "link"');
  check(await p.$eval('#reader .skip', e => e.getBoundingClientRect().width) < 1, '... hidden, not struck through');
  check(await p.isHidden('#clearBtn') && await p.isVisible('#editBtn'), 'reading view: Edit text, no Clear');
  await p.keyboard.press('Escape');
  await p.fill('#text', TXT); await p.waitForTimeout(300);

  // a selection reads only itself
  await p.evaluate(() => { window.__tts.length = 0; });
  await p.focus('#text');
  await p.evaluate(() => { const t = document.getElementById('text'); const a = t.value.indexOf('Four'), b = t.value.indexOf('nine!') + 5; t.setSelectionRange(a, b); document.dispatchEvent(new Event('selectionchange')); });
  eq(await p.textContent('#where'), 'Play reads the selected text', 'a selection is announced under Play');
  await p.keyboard.press('Control+Enter');
  check(await until(p, () => document.getElementById('where').textContent === 'Finished'), 'reading the selection finishes');
  eq(await spoken(p), ['Four five six.', 'Seven eight nine!'], 'only the selected sentences are read');
  await p.keyboard.press('Escape');
  await p.evaluate(() => { window.__tts.length = 0; const t = document.getElementById('text'); t.focus(); t.setSelectionRange(t.value.indexOf('five'), t.value.indexOf('six') + 3); });
  await p.keyboard.press('Control+Enter'); await until(p, () => document.getElementById('where').textContent === 'Finished');
  eq(await spoken(p), ['five six'], 'a selection inside a sentence reads just those words');
  await p.keyboard.press('Escape');

  // a selection in the reading view, after a full read
  await p.evaluate(() => { window.__tts.length = 0; window.__ttsMsPerWord = 20; });
  await p.click('#playBtn'); await until(p, () => document.getElementById('where').textContent === 'Finished');
  await p.evaluate(() => { window.__tts.length = 0; });
  const drag = await p.evaluate(() => { const tw = document.createTreeWalker(document.getElementById('reader'), NodeFilter.SHOW_TEXT); let t, a, b; const at = (w, end) => { const tw2 = document.createTreeWalker(document.getElementById('reader'), NodeFilter.SHOW_TEXT); let n; while ((n = tw2.nextNode())) { const i = n.data.indexOf(w); if (i >= 0) { const r = document.createRange(); r.setStart(n, end ? i + w.length - 1 : i); r.setEnd(n, end ? i + w.length : i + 1); const q = r.getBoundingClientRect(); return {x: end ? q.right - 1 : q.left + 1, y: q.y + q.height / 2}; } } }; return {a: at('Four'), b: at('six.', true)}; });
  await p.mouse.move(drag.a.x, drag.a.y); await p.mouse.down(); await p.mouse.move(drag.b.x, drag.b.y, {steps: 5}); await p.mouse.up(); await p.waitForTimeout(50);
  eq(await spoken(p), [], 'dragging across the reading view does not jump or play');
  eq(await p.textContent('#where'), 'Play reads the selected text', 'a selection in the reading view is announced');
  await p.click('#playBtn'); await until(p, () => document.getElementById('where').textContent === 'Finished');
  eq(await spoken(p), ['Four five six.'], 'Play reads only the selection made in the reading view');
  await p.keyboard.press('Escape');

  // back and forward
  await p.click('#fwdBtn'); await p.click('#fwdBtn');
  eq(await p.textContent('#where'), 'Paused at sentence 3 of 4', 'next sentence twice from the start');
  await p.click('#backBtn');
  eq(await p.textContent('#where'), 'Paused at sentence 2 of 4', 'previous sentence');
  await p.keyboard.press('Escape');

  // language and voices
  await p.evaluate(() => { window.__ttsMsPerWord = 40; window.__tts.length = 0; });
  await p.fill('#text', 'Der Hund ist nicht hier und die Katze auch nicht. Sie spielen im Garten.'); await p.waitForTimeout(450);
  await p.click('#playBtn'); await p.waitForTimeout(100);
  eq((await p.evaluate(() => window.__tts.map(x => x.voice)))[0], 'Anna', 'German text: Automatic picks the local German voice');
  await p.keyboard.press('Escape');
  const opts = await p.$$eval('#voice option', os => os.map(o => o.textContent));
  check(!opts.some(o => /Google/.test(o)), 'online voices are not offered until asked for', opts.join(' | '));
  check(/German/.test(await p.$eval('#voice optgroup', g => g.label)), 'the matching language is listed first');
  await p.selectOption('#voice', 'Samantha'); await p.waitForTimeout(50);
  check(/looks German/.test(await p.textContent('#alert')), 'an English voice on German text is flagged', await p.textContent('#alert'));
  check(/Switch to Anna \(German\)/.test(await p.textContent('#alert')), 'the fix names the voice it switches to');
  await p.click('#alert [data-act="auto"]');
  eq(await p.inputValue('#voice'), '', '"Use Automatic" goes back to Automatic');
  await p.click('#moreBox summary'); await p.check('#online'); await p.waitForTimeout(50);
  check((await p.$$eval('#voice option', os => os.map(o => o.textContent))).some(o => /Google Deutsch · online/.test(o)), 'online voices listed and labelled once chosen');
  check(/online voice/.test(await p.textContent('#trust')) || /Anna/.test(await p.textContent('#trust')), 'the trust line tells which kind of voice speaks');
  await p.uncheck('#online');
  await p.fill('#text', '오늘은 날씨가 정말 좋네요. 산책하러 갑시다.'); await p.waitForTimeout(450);
  check(/Korean/.test(await p.textContent('#alert')), 'Korean with no Korean voice is flagged', await p.textContent('#alert'));

  // nothing to read
  await p.fill('#text', '   \n — … ★ '); await p.waitForTimeout(200);
  check(await p.isDisabled('#playBtn'), 'nothing speakable: Play disabled');
  check(/only symbols/.test(await p.textContent('#where')), '... and the reason is shown under it', await p.textContent('#where'));
  await p.fill('#text', ''); await p.waitForTimeout(150);
  check(await p.isDisabled('#playBtn') && /Paste or type/.test(await p.textContent('#where')), 'empty: Play disabled, "Paste or type text to start"');

  // files
  await p.setInputFiles('#file', {name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('﻿First line.\r\nSecond line.')});
  await p.waitForTimeout(200);
  eq(await p.inputValue('#text'), 'First line.\nSecond line.', '.txt opened, BOM and CRLF gone');
  await p.setInputFiles('#file', {name: 'film.srt', mimeType: 'application/x-subrip', buffer: Buffer.from('1\n00:00:01,000 --> 00:00:02,000\nHello <i>there</i>.\n\n2\n00:00:03,000 --> 00:00:04,000\nGeneral Kenobi.\n')});
  await p.waitForTimeout(200);
  eq(await p.inputValue('#text'), 'Hello there.\nGeneral Kenobi.', '.srt: only the lines that are said');
  await p.setInputFiles('#file', {name: 'page.html', mimeType: 'text/html', buffer: Buffer.from('<html><head><title>x</title><style>p{}</style></head><body><h1>Title</h1><p>Para one.</p><script>bad()</script><p>Para two.</p></body></html>')});
  await p.waitForTimeout(200);
  eq(await p.inputValue('#text'), 'Title\nPara one.\nPara two.', '.html: the visible text');
  await p.setInputFiles('#file', {name: 'photo.png', mimeType: 'image/png', buffer: Buffer.from([137, 80, 78, 71, 0, 1, 2])});
  await p.waitForTimeout(150);
  check(/not a text file/.test(await p.textContent('#textErr')), 'an image is refused next to the text, saying what is accepted', await p.textContent('#textErr'));
  eq(await p.inputValue('#text'), 'Title\nPara one.\nPara two.', '... and the text is untouched');

  // clear and undo, reload
  await p.click('#clearBtn');
  eq(await p.inputValue('#text'), '', 'clear');
  check(/Text cleared/.test(await p.textContent('#textErr')), 'clear offers Undo');
  await p.click('#textErr .act');
  eq(await p.inputValue('#text'), 'Title\nPara one.\nPara two.', 'Undo button brings it back');
  await p.click('#clearBtn');
  await p.keyboard.press('Control+z');
  eq(await p.inputValue('#text'), 'Title\nPara one.\nPara two.', 'undo brings it back');
  await p.click('#speeds button[data-r="1.25"]');
  await p.click('#fwdBtn'); await p.waitForTimeout(50);
  await p.evaluate(() => dispatchEvent(new Event('pagehide')));
  await p.reload(); await p.waitForTimeout(400);
  eq(await p.inputValue('#text'), 'Title\nPara one.\nPara two.', 'reload keeps the text');
  eq(await p.textContent('#rateOut2'), '1.25×', 'reload keeps the speed');
  eq(await p.textContent('#where'), 'Paused at sentence 2 of 3', 'reload keeps the place');
  await c.close();

  // paste over the example replaces it
  ({c, p} = await open());
  await c.grantPermissions(['clipboard-read', 'clipboard-write']);
  await p.evaluate(() => navigator.clipboard.writeText('Pasted words.'));
  await p.focus('#text'); await p.keyboard.press('Control+End'); await p.keyboard.press('Control+v'); await p.waitForTimeout(100);
  eq(await p.inputValue('#text'), 'Pasted words.', 'paste over the untouched example replaces it');
  await p.keyboard.press('Control+z');
  check(/Press play/.test(await p.inputValue('#text')), '... and undo brings the example back');

  // a 1 MB text: typing stays quick, reading starts
  const big = 'This is a fairly ordinary sentence from a long book. '.repeat(20000);
  await p.evaluate(b => { const t = document.getElementById('text'); t.value = b; t.dispatchEvent(new Event('input')); }, big);
  await p.waitForTimeout(800);
  const lag = await p.evaluate(() => { const t = document.getElementById('text'); const t0 = performance.now(); t.value += ' x'; t.dispatchEvent(new Event('input')); return performance.now() - t0; });
  check(lag < 50, `an input event on a 1 MB text takes ${lag.toFixed(1)} ms`);
  await p.waitForTimeout(500);
  const t0 = Date.now(); await p.click('#playBtn');
  check(await until(p, () => window.__tts.length > 0, null, 5000), `a 1 MB text starts reading (${Date.now() - t0} ms)`);
  eq(await p.textContent('#where'), 'Sentence 1 of 20,000', 'a 1 MB text: sentences counted ("x" after a stop and no capital joins the last one)');
  await c.close();

  // only online voices, no voices, no speech at all
  ({c, p} = await open('window.__ttsVoices = [{name: "Google US English", lang: "en-US", localService: false}];'));
  check(/only online ones/.test(await p.textContent('#alert')), 'only online voices: said plainly', await p.textContent('#alert'));
  await p.click('#playBtn'); await p.waitForTimeout(80);
  eq(await p.evaluate(() => window.__tts.length), 0, '... Play sends nothing before consent');
  check(await p.evaluate(() => document.activeElement && document.activeElement.dataset.act === 'online'), '... and puts the question in front of the person');
  await p.click('#alert [data-act="online"]'); await p.click('#playBtn'); await p.waitForTimeout(80);
  eq(await p.evaluate(() => window.__tts[0] && window.__tts[0].voice), 'Google US English', '... one click gives consent and it reads');
  await c.close();
  const c2 = await browser.newContext(); await c2.addInitScript('window.__ttsVoices = [];' + STUB);
  const p2 = await c2.newPage(); p2.on('pageerror', e => errors.push(String(e)));
  await p2.goto(URL_BASE); await p2.waitForTimeout(6000);
  check(!(await p2.isDisabled('#playBtn')) && /default voice/.test(await p2.textContent('#trust')), 'no voices listed: the browser default speaks', await p2.textContent('#trust'));
  await p2.click('#playBtn'); await p2.waitForTimeout(100);
  check((await p2.evaluate(() => window.__tts[0] && window.__tts[0].lang)) === 'en', '... with the text\'s language set');
  await c2.close();
  const c3 = await browser.newContext(); await c3.addInitScript('Object.defineProperty(window, "speechSynthesis", {value: undefined}); window.SpeechSynthesisUtterance = undefined;');
  const p3 = await c3.newPage(); p3.on('pageerror', e => errors.push(String(e)));
  await p3.goto(URL_BASE); await p3.waitForTimeout(300);
  check(await p3.isDisabled('#playBtn') && /cannot speak/.test(await p3.textContent('#alert')), 'no speech in the browser: said plainly');
  await c3.close();

  // phone: no sideways scroll, play within reach
  ({c, p} = await open('', {width: 360, height: 740}));
  const sw = await p.evaluate(() => document.documentElement.scrollWidth);
  check(sw <= 360, 'phone: no sideways scroll', sw);
  const pb = await p.$eval('#playBtn', b => b.getBoundingClientRect().bottom);
  check(pb < 740, 'phone: Play is on screen without scrolling', pb);
  check(await p.isVisible('#speedChip'), 'phone: speed is one tap away, next to Play');
  await p.click('#speedChip');
  eq(await p.textContent('#speedChip'), '1.25×', 'phone: the speed button steps up');
  check(/Nothing is uploaded/.test(await p.textContent('header')), 'phone: "nothing is uploaded" is on the first screen');
  await c.close();

  eq(errors, [], 'no console errors');
  eq(outside, [], 'no request leaves the site except for fonts');
  await browser.close();
}

console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
