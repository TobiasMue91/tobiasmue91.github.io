#!/usr/bin/env node
// Test suite for tools/speed_reading_trainer.html (Speed Reading Trainer).
//
// Runs the page's DOM-free <script id="core"> and its stories in Node, then the page in Chromium. The tool promises that
// N words per minute are N words in a minute with every pause included, that a word is what a reader reads, that the
// focus letter is a whole character, that questions made from any text have one right answer among four that would fit and never set a best, that advice and bests follow the answers, and that results saved by both older versions still count.
//
//   node test/speed_reading_trainer.mjs                 # everything (page needs Playwright's Chromium; starts its own server)
//   node test/speed_reading_trainer.mjs words pace      # named suites only
//
// Suites: words, pace, focus, questions, stories, results, history, files, page.

import {readFileSync, createReadStream, existsSync} from 'fs';
import {fileURLToPath} from 'url';
import {dirname, join, extname} from 'path';
import {createServer} from 'http';
import {createRequire} from 'module';
import {deflateRawSync} from 'zlib';
import vm from 'vm';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const html = readFileSync(join(ROOT, 'tools', 'speed_reading_trainer.html'), 'utf8');
const block = id => { const c = {module: {exports: {}}, Intl, TextDecoder}; vm.runInNewContext(html.match(new RegExp(`<script id="${id}">([\\s\\S]*?)</script>`))[1], c); return c.module.exports; };
const S = block('core'), STORIES = block('passages');
const ALL = ['words', 'pace', 'focus', 'questions', 'stories', 'results', 'history', 'files', 'page'];
const picked = process.argv.slice(2).filter(a => !a.startsWith('--')), on = s => !picked.length || picked.includes(s);
if (picked.some(p => !ALL.includes(p))) { console.error('Suites: ' + ALL.join(', ')); process.exit(2); }

let bad = 0, good = 0;
const check = (ok, what, detail) => { if (ok) good++; else { bad++; console.log(`  FAIL  ${what}${detail === undefined ? '' : '\n        ' + detail}`); } };
const eq = (got, want, what) => check(JSON.stringify(got) === JSON.stringify(want), what, `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
const LONG = STORIES.map(p => p.text).join('\n\n');

if (on('words')) {
  for (const [t, want] of [
    ['', []], [' \n\t  ', []], ['—', []], ['👍🏽', []], ['Hello', ['Hello']],
    ['well-known trade-off', ['well-known', 'trade-off']], ['fast—slow', ['fast—', 'slow']], ['a — b', ['a —', 'b']], ['wait…what', ['wait…', 'what']],
    ['1990–2000 cost 1,000.50', ['1990–2000', 'cost', '1,000.50']], ['3,5 %', ['3,5 %']], ["don't", ["don't"]],
    ['“ Hello ”', ['“ Hello ”']], ['Größe über Привет', ['Größe', 'über', 'Привет']], ['<b>x</b> & y', ['<b>x</b> &', 'y']],
    ['com\u00ADpre\u200Bhend', ['comprehend']], ['مرحبا بالعالم', ['مرحبا', 'بالعالم']], ['one\r\ntwo\rthree', ['one', 'two', 'three']],
  ]) eq(S.parse(t).tok, want, 'words of ' + JSON.stringify(t));
  eq(S.parse(null).n, 0, 'nothing at all');
  const ja = S.parse('読むことは大切です。「毎日」練習しましょう。');
  check(ja.n >= 7 && ja.n <= 11, 'Japanese is divided into words', ja.tok.join('|'));
  eq(S.join(ja, 0, ja.n), '読むことは大切です。「毎日」練習しましょう。', 'and joined again without spaces');
  const ends = t => { const d = S.parse(t); return d.tok.filter((_, i) => d.flags[i] & S.SENT); };
  eq(ends('Dr. No said "stop." Then e.g. nothing. J. Smith left (early). Why?! OK'), ['"stop."', 'nothing.', '(early).', 'Why?!', 'OK'], 'sentence ends, abbreviations and closing quotes');
  const wrapped = 'The lines of a text copied from a printed page are bro-\nken where the page was, and the reader should not have to\nsee any of that when the words come one after the other.\n\nNew paragraph.';
  eq(S.paragraphs(wrapped), ['The lines of a text copied from a printed page are broken where the page was, and the reader should not have to see any of that when the words come one after the other.', 'New paragraph.'], 'line breaks of a PDF are undone');
  eq(S.paragraphs('Fwd: read this\n\n> The council met on the evening of a cold and rainy Tues-\n> day to talk about the swimming pool.\n>\n> > It has been shut since January.'), ['Fwd: read this', 'The council met on the evening of a cold and rainy Tuesday to talk about the swimming pool.', 'It has been shut since January.'], 'the > signs of a forwarded mail go');
  eq(S.paragraphs('milk\neggs\nbread'), ['milk', 'eggs', 'bread'], 'a list keeps its lines');
  const t0 = Date.now(), big = S.parse((LONG + '\n\n').repeat(150));
  check(big.n > 300000 && Date.now() - t0 < 2500, 'a library in one go', `${big.n} words, ${Date.now() - t0} ms`);
}

if (on('pace')) {
  const d = S.parse(LONG);
  check(Math.abs(d.cum[d.n] - d.n) < 1e-6, 'a text of n words takes n words of time');
  let worst = 0; for (let i = 0; i + 300 <= d.n; i += 7) worst = Math.max(worst, Math.abs(d.cum[i + 300] - d.cum[i] - 300));
  check(worst < 12, 'any minute at 300 holds 300 words within 4 %', worst.toFixed(1));
  let up = true, max = 0; for (let i = 0; i < d.n; i++) { const t = d.cum[i + 1] - d.cum[i]; up = up && t > 0.4; max = Math.max(max, t); }
  check(up && max < 3, 'no word flits by, none stalls', max);
  for (const t of ['one', 'one two. three', 'x '.repeat(149), 'x '.repeat(151)]) { const p = S.parse(t); check(Math.abs(p.cum[p.n] - p.n) < 1e-6, `${p.n} words take ${p.n}`); }
  const p = S.parse('It is a small cat. The other animal is incomprehensibly small'), t = i => p.cum[i + 1] - p.cum[i];
  check(t(4) > t(3) && t(9) > t(7), 'sentence ends and long words last longer');
  const seen = []; for (let i = 0; i < p.n;) { const e = S.groupEnd(p, i, 3); seen.push(S.join(p, i, e)); i = e; }
  eq(seen, ['It is a', 'small cat.', 'The other animal', 'is incomprehensibly small'], 'groups of three stop at a sentence');
  eq([S.back(p, 7), S.back(p, 9), S.back(p, 2)], [0, 5, 0], 'back goes to the sentence, or the one before it');
}

if (on('focus')) {
  for (const [w, want] of [['a', '|a|'], ['to', 't|o|'], ['word', 'w|o|rd'], ['"Hello,', '"H|e|llo,'], ['reading', 're|a|ding'], ['subvocalization.', 'subv|o|calization.'], ["don't", "d|o|n't"], ['Straße', 'St|r|aße'],
    ['👍🏽', '|👍🏽|'], ['e\u0301te\u0301', 'e\u0301|t|e\u0301'], ['مرحبا', 'مرحبا||'], ['', '||']]) eq(S.focus(w).join('|'), want, 'focus letter of ' + JSON.stringify(w));
  check(S.parse(LONG).tok.every(w => S.focus(w).join('') === w), 'no letter is lost');
}

if (on('questions')) {
  const texts = {story: STORIES[4].text, all: LONG,
    german: 'Die alte Mühle am Fluss gehörte seit hundert Jahren derselben Familie. Im Frühling reparierte der jüngste Bruder das hölzerne Wasserrad ohne fremde Hilfe. Seine Schwester verkaufte das frische Mehl jeden Samstag auf dem Marktplatz der Stadt. Einmal brachte ein Reisender einen Sack voller unbekannter Körner mit nach Hause. Daraus backten sie ein dunkles Brot, das niemand vergessen konnte. Noch heute fragen Besucher in der Bäckerei nach diesem geheimnisvollen Rezept.',
    russian: 'Старая мельница у реки принадлежала одной семье почти сто лет. Весной младший брат починил деревянное колесо без чужой помощи. Его сестра продавала свежую муку каждую субботу на городской площади. Однажды путешественник принёс мешок неизвестных зёрен из далёкой страны. Они испекли тёмный хлеб, который никто не смог забыть. До сих пор посетители спрашивают хозяйку об этом таинственном рецепте. Она только улыбается и показывает рукой на старое колесо.'};
  for (const [name, t] of Object.entries(texts)) {
    const d = S.parse(t);
    for (let seed = 1; seed <= 60; seed++) {
      const q = S.questions(d, 0, d.n, 5, seed), prompts = q.map(x => x.q.toLowerCase());
      const ok = q.length >= 3 && q.every((x, i) => x.options.length === 4 && new Set(x.options.map(o => o.toLowerCase())).size === 4 && x.options.filter(o => o === x.answer).length === 1 && (x.next || x.q.split('_____').length === 2) && x.options.every(o => x.next ? S.join(d, 0, d.n).includes(o.replace(/ …$/, '')) : !x.easy || /\d/.test(o) || t.includes(o)) && !prompts.some(p => p.split(/[^\p{L}]+/u).includes(x.answer.toLowerCase())) && !(x.next && prompts.some(p => p.includes(x.answer.toLowerCase().replace(/ …$/, '')))));
      if (!ok) { check(false, `${name}, seed ${seed}`, JSON.stringify(q)); break; } else good++;
    }
    const where = [0, 0, 0, 0]; for (let s = 1; s <= 200; s++) S.questions(d, 0, d.n, 5, s).forEach(x => where[x.options.indexOf(x.answer)]++);
    check(Math.min(...where) > Math.max(...where) * 0.7, name + ': the right answer sits anywhere', where.join(' '));
  }
  const facts = S.parse('The council met on the 14th to discuss the old pool by the river. It was opened in 1934 by a mayor who could not swim at all. Repairs would cost 2,4 million according to the engineers who looked at it. A petition with 3 812 signatures was handed over by a retired teacher on Monday. The volunteers have until 30 September to collect a quarter of the money. After that the site will be sold to somebody who plans apartments. Nobody asked the swimmers what they thought about the whole matter. Coffee was served although the biscuits had exceeded the budget again.');
  check(facts.tok.includes('3\u00A0812'), '3 812 is one number');
  const asked = new Set(); for (let s = 1; s <= 80; s++) for (const q of S.questions(facts, 0, facts.n, 5, s)) if (/\d/.test(q.answer) && q.gap) {
    asked.add(q.answer); const len = q.answer.length; if (!(q.options.length === 4 && new Set(q.options).size === 4 && q.options.every(o => o.length === len && (q.answer !== '30' || +o <= 31)))) check(false, 'a figure and three like it', q.options.join(' / '));
  }
  eq([...asked].sort(), ['1934', '2,4', '30', '3\u00A0812'], 'figures are asked for');
  const plain = 'Thinking about an argument means asking what would follow if it were false. Most readers accept a claim because the sentence sounds finished and the author sounds certain. A better habit is to look for the weakest premise and imagine a clever opponent attacking it. Nothing is lost by doing so, since a sound argument survives the exercise and becomes clearer. What remains afterwards is usually shorter than the original and considerably more useful to everybody involved in the discussion.';
  const abstract = S.parse(plain), weak = S.questions(abstract, 0, abstract.n, 5, 1); check(weak.length >= 3 && weak.every(q => q.easy), 'without words to swap the questions are marked as easy');
  eq(S.counts({...S.result({words: 300, ms: 60000, right: 5, total: 5, mode: 'follow', title: 'x'}), easy: true}), false, 'and their result does not count');
  const kinds = new Map([[S.parse(facts.tok.join(' ') + ' The river rose in April and the fair came in August.'), /Januar$|Juni$|Juli$|Oktober|Dezember|März|Mai$/], [S.parse('Im April kam die Post und der Bote ging. ' + texts.german + ' Das Fest war im August und die Ernte im September.'), /January|March|May$|June|July|October|December/]]);
  for (const [doc, other] of kinds) for (let s = 1; s <= 60; s++) for (const q of S.questions(doc, 0, doc.n, 5, s)) if (q.options.some(o => other.test(o)) || q.options.filter(o => /\d/.test(o)).length % 4) check(false, 'no month of the other language', q.options.join('/')); good++;
  const an = S.parse('She carried an orange bag. '.repeat(1) + 'He saw an eleven year old. '.repeat(0) + LONG); for (let s = 1; s <= 60; s++) for (const q of S.questions(an, 0, an.n, 5, s)) if (/\ban _____/i.test(q.q)) check(q.options.every(o => /^[aeiou]/.test(o)), 'an is no hint', q.options.join('/'));
  const d = S.parse(texts.story);
  eq(S.questions(d, 0, 59, 5, 1), [], 'under sixty words there are none');
  eq(S.questions(S.parse('word '.repeat(500)), 0, 500, 5, 1), [], 'one word five hundred times gives none');
  const part = S.join(d, 100, 200); check(S.questions(d, 100, 200, 5, 2).every(q => part.includes(q.answer)), 'only what was read is asked');
  const zh = S.parse('老磨坊在河边已经属于同一个家庭一百年了。春天的时候弟弟独自修理了木头水车。姐姐每个星期六在城市广场出售新鲜面粉。有一天旅行者带来了一袋陌生的种子。他们烤出了难忘的黑色面包。今天客人仍然询问这个神秘的食谱。'.repeat(1));
  check(S.questions(zh, 0, zh.n, 5, 3).length >= 3 || zh.n < 60, 'Chinese works too', zh.n);
}

if (on('stories')) {
  eq(STORIES.length, 9, 'nine stories'); eq(new Set(STORIES.map(s => s.id)).size, 9, 'with their own ids');
  for (const p of STORIES) { const n = S.parse(p.text).n; check(n >= 200 && n <= 260 && p.q.length === 5 && p.q.every(([q, o]) => /\?$/.test(q) && o.length === 4 && new Set(o).size === 4), `${p.title}: ${n} words, 5 questions of 4`); }
  const where = [0, 0, 0, 0]; for (let s = 1; s <= 200; s++) S.authored(STORIES[0].q, s).forEach(q => where[q.options.indexOf(q.answer)]++);
  check(Math.min(...where) > 200, 'answers are shuffled', where.join(' '));
  const longest = STORIES.flatMap(p => p.q).filter(([, o]) => o[0].length > Math.max(...o.slice(1).map(x => x.length))).length;
  check(longest <= 22, 'picking the longest answer does not pass', longest + ' of 45');
}

if (on('results')) {
  eq([S.speed(300, 60000), S.speed(142, 29201), S.speed(5, 0)], [300, 292, 0], 'words per minute');
  eq([[300, 5, 5], [300, 4, 5], [300, 3, 5], [300, 2, 5], [300, 0, 5], [1000, 5, 5], [100, 0, 5], [100, 4, 5], [312, 3, 4]].map(a => S.advice(...a)), [330, 320, 300, 260, 260, 1000, 100, 110, 330], 'what to try next');
  const r = S.result({words: 246, ms: 47400, right: 4, total: 5, mode: 'flash', title: 'x', date: '2026-12-22T10:00:00.000Z'});
  eq(r, {date: '2026-12-22T10:00:00.000Z', wpm: 311, eWPM: 249, comprehension: 0.8, words: 246, timeMs: 47400, mode: 'flash', title: 'x', right: 4, total: 5}, 'a saved result keeps the old fields');
  eq(S.best([{wpm: 300, comprehension: .8, words: 200}, {wpm: 500, comprehension: .6, words: 200}, {wpm: 400, comprehension: null, words: 200}, {wpm: 450, comprehension: 1, words: 200, repeat: true}, {wpm: 4000, comprehension: 1, words: 200}, {wpm: 480, comprehension: 1, words: 20}]), 300, 'a best is understood, new, long enough and possible');
  const free = (wpm, x) => ({mode: 'free', wpm, comprehension: 1, words: 200, ...x});
  eq([S.doubtful(free(300), []), S.doubtful(free(600), []), S.doubtful(free(440), [free(280)]), S.doubtful(free(600), [free(560, {unsure: true})]), S.doubtful(free(600, {mode: 'flash'}), []), S.doubtful(free(600, {comprehension: .4}), [])], [false, true, true, false, false, false], 'a surprising test waits for a second one');
  eq(S.best([free(280), free(600, {unsure: true})]), 280, 'and is no best before');
  const mixed = [free(250), free(700, {unsure: true}), {mode: 'flash', wpm: 400, comprehension: .8, words: 200}, {wpm: 330, comprehension: 1, words: 142}, free(500, {comprehension: .2})].map(x => ({...x, timeMs: x.words / x.wpm * 60000}));
  eq([S.measured(mixed), S.kept(mixed), S.measured([]), S.kept([])], [250, 400, 0, 0], 'a measured speed and a pace set are never one figure');
  eq(S.measured([free(200, {timeMs: 60000}), free(400, {timeMs: 30000})]), 267, 'several tests are one long one');
  const op = t => { const d = S.parse(t); return S.opening(d, 0); }, tail = ' Then more words follow here.'.repeat(30);
  eq([op('Short text. ' + 'a '.repeat(100)), op('The rain had stopped.' + tail), op('one two three four five six seven eight, ' + 'word '.repeat(200)), op('word '.repeat(200))], [0, 4, 8, 12], 'the opening of a test');
  const u = new Uint8Array(1000); u.fill(1, 304, 310); u.fill(1, 55, 65); eq(S.covered(u), {words: 16, from: 55, to: 65}, 'going far back counts no word that was not shown'); eq(S.covered(new Uint8Array(5)), {words: 0, from: 0, to: 0}, 'nothing shown');
  eq([0.2, 1, 44.4, 89.6, 150, 599.7, 3599, 5400].map(S.duration), ['under a second', '1 second', '44 seconds', '1 min 30 s', '2 min 30 s', '10 min', '1 h', '1 h 30 min'], 'durations');
}

if (on('history')) {
  const v2 = '[{"date":"2026-12-22T15:40:55.801Z","wpm":292,"eWPM":219,"comprehension":0.75,"words":142,"timeMs":29201},{"date":"2026-12-22T15:38:57.622Z","wpm":299,"eWPM":224,"comprehension":null,"words":1,"timeMs":201}]';
  eq(S.readHistory(v2, null), JSON.parse(v2), 'results of the last version'); eq(S.best(S.readHistory(v2, null)), 292, 'and their best');
  eq(S.readHistory(null, '[{"date":"2025-05-10T10:00:00.000Z","wpm":300,"textLength":150,"timeSeconds":30}]'), [{date: '2025-05-10T10:00:00.000Z', wpm: 300, eWPM: null, comprehension: null, words: 150, timeMs: 30000}], 'results of the first version');
  for (const s of ['null', '{}', 'x', '[null,1,{"wpm":"a"}]', '']) eq(S.readHistory(s, null), [], 'damaged: ' + s);
  eq(S.readHistory('[]', '[{"date":"2025-05-10","wpm":300}]'), [], 'cleared stays cleared');
}

function zip(files) { // name -> text; every second file deflated
  const parts = [], dir = []; let at = 0, k = 0;
  for (const [name, text] of Object.entries(files)) {
    const raw = Buffer.from(text), m = k++ % 2 ? 8 : 0, data = m ? deflateRawSync(raw) : raw, n = Buffer.from(name), h = Buffer.alloc(30), c = Buffer.alloc(46);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(m, 8); h.writeUInt32LE(data.length, 18); h.writeUInt32LE(raw.length, 22); h.writeUInt16LE(n.length, 26);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(m, 10); c.writeUInt32LE(data.length, 20); c.writeUInt32LE(raw.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(at, 42);
    parts.push(h, n, data); dir.push(c, n); at += 30 + n.length + data.length;
  }
  const d = Buffer.concat(dir), e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(k, 8); e.writeUInt16LE(k, 10); e.writeUInt32LE(d.length, 12); e.writeUInt32LE(at, 16);
  return Buffer.concat([...parts, d, e]);
}
const EPUB = zip({mimetype: 'application/epub+zip', 'META-INF/container.xml': '<container xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/book.opf"/></rootfiles></container>',
  'OEBPS/book.opf': '<package xmlns="http://www.idpf.org/2007/opf"><manifest><item id="b" href="two.xhtml"/><item id="a" href="ch%201.xhtml"/><item id="n" href="nav.xhtml"/></manifest><spine><itemref idref="n" linear="no"/><itemref idref="a"/><itemref idref="b"/></spine></package>',
  'OEBPS/ch 1.xhtml': '<html xmlns="http://www.w3.org/1999/xhtml"><head><title>No</title></head><body><h1>Chapter One</h1><p>First &amp; <i>only</i> line.</p><script>bad()</script></body></html>', 'OEBPS/two.xhtml': '<html><body><p>Second<br/>chapter.</p></body></html>', 'OEBPS/nav.xhtml': '<html><body>contents</body></html>'});
const DOCX = zip({'[Content_Types].xml': '<x/>', 'word/document.xml': '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Grüße aus </w:t></w:r><w:r><w:t>Word.</w:t></w:r></w:p><w:p><w:r><w:t>Zweiter Absatz.</w:t></w:r></w:p></w:body></w:document>'});
if (on('files')) {
  const b = EPUB.buffer.slice(EPUB.byteOffset, EPUB.byteOffset + EPUB.length); eq([...S.unzip(b).keys()].length, 6, 'the files of an EPUB');
  let threw = false; try { S.unzip(new ArrayBuffer(100)); } catch (e) { threw = true; } check(threw, 'something else is refused');
  eq(S.parse(S.plainMarkdown('---\na: b\n---\n# Title\n\nSome **bold** and *thin* [link](http://x.y/(z)) ![img](a.png)\n\n- one\n- two\n\n```js\ncode()\n```\nsnake_case_name `x`')).tok, ['Title', 'Some', 'bold', 'and', 'thin', 'link', 'one', 'two', 'snake_case_name', 'x'], 'Markdown without its signs');
}

if (on('page')) {
  const {chromium} = createRequire(import.meta.url)('playwright');
  const TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.webp': 'image/webp', '.svg': 'image/svg+xml'};
  const server = createServer((q, r) => { const f = join(ROOT, decodeURIComponent(new URL(q.url, 'http://x').pathname)); if (!f.startsWith(ROOT) || !existsSync(f) || !extname(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, {'content-type': TYPES[extname(f)] || 'text/plain'}); createReadStream(f).pipe(r); }).listen(0);
  await new Promise(r => server.on('listening', r));
  const url = `http://localhost:${server.address().port}/tools/speed_reading_trainer.html`;
  const browser = await chromium.launch(process.env.CHROMIUM ? {executablePath: process.env.CHROMIUM} : {});
  const SECRET = 'Zanzibarian';
  const open = async (store = {'speed-reading-settings': '{"mode":"flash"}'}, view = {width: 390, height: 664}) => {
    const c = await browser.newContext({viewport: view, permissions: ['clipboard-read', 'clipboard-write'], acceptDownloads: true}), p = await c.newPage();
    p.errs = []; p.sent = []; p.on('pageerror', e => p.errs.push(e.message)); p.on('console', m => m.type() === 'error' && !/fonts\.g|ERR_/.test(m.text() + m.location().url) && p.errs.push(m.text()));
    p.on('request', r => p.sent.push(r.url() + (r.postData() || '')));
    await p.route(/fonts\.(googleapis|gstatic)/, r => r.abort());
    await p.addInitScript(s => { if (!sessionStorage.up) { sessionStorage.up = 1; for (const k in s) localStorage.setItem(k, s[k]); } }, store);
    await p.goto(url); return p;
  };
  const text = (p, id) => p.locator(id).innerText(), ls = (p, k) => p.evaluate(k => localStorage.getItem(k), k);
  const own = async (p, t) => { await p.click('#own'); await p.fill('#txt', t); await p.click('#txtGo'); };
  const pace = (p, v) => p.evaluate(v => { const i = document.getElementById('wpm'); i.value = v; i.dispatchEvent(new Event('input')); }, v);
  const until = (p, s) => p.waitForSelector(s, {timeout: 40000});
  const answer = async (p, right) => { for (let k = 0; await p.locator('#ask').count(); k++) await p.evaluate(ok => { const q = document.querySelector('#ask .q').textContent, all = PASSAGES.flatMap(s => s.q).find(x => x[0] === q); const b = [...document.querySelectorAll('#ask .o button')]; b.find(x => (x.textContent === all[1][0]) === ok).click(); }, k < right); };
  const cases = {
    async 'a story at 600, understood'() {
      const p = await open(); await pace(p, 600); const n = +(await text(p, '#meta')).match(/^\d+/)[0]; await p.click('#go'); await until(p, '#ask'); await answer(p, 4);
      const run = JSON.parse(await ls(p, 'reader-history-v2'))[0];
      check(Math.abs(run.wpm - 600) <= 6 && run.words === n && run.comprehension === 0.8, '600 set is 600 measured', JSON.stringify(run));
      check(/4 of 5\s*right at 600 words per minute\s*You kept up/.test(await text(p, '#result')) && /Next story at 630/.test(await text(p, '#go')), 'the verdict and what is next', await text(p, '#go'));
      await p.locator('#result .links button').last().click(); check(/^\d+ words per minute, 4 of 5/.test(await p.evaluate(() => navigator.clipboard.readText())), 'copied');
      await p.click('#b3'); check(!/Last Ferry/.test(await text(p, '#title')) && await p.inputValue('#wpmOut') === '630', 'another story waits at the new pace');
      check(await p.locator('#prog .dot').count() === 1, 'the chart has the run'); return p;
    },
    async 'own text, kept'() {
      const p = await open(); await own(p, SECRET + ' ' + LONG); await pace(p, 1000); await p.click('#go'); await p.waitForTimeout(3500); await p.click('#go');
      const where = await text(p, '#title'); check(/^Paused at word [2-9]\d of/.test(where) || /^Paused at word 1\d\d of/.test(where), 'pause says where', where);
      await p.reload(); check(/^from word /.test(await text(p, '#meta')) && await text(p, '#go') === 'Continue', 'the place is kept over a reload', await text(p, '#meta'));
      await p.click('#go'); await p.waitForTimeout(6500); await p.click('#b3'); await until(p, '#ask'); check(/_____/.test(await text(p, '#ask .q')), 'questions from the text');
      await p.locator('#ask .foot button').first().click(); check(/not tested/.test(await text(p, '#result h2')), 'questions can be skipped'); const r = JSON.parse(await ls(p, 'reader-history-v2'))[0]; check(r.comprehension === null && r.eWPM === null && r.title === 'Own text', 'nothing is invented for them', JSON.stringify(r));
      check(!p.sent.some(u => u.includes(SECRET)), 'the text went nowhere'); return p;
    },
    async 'awkward texts'() {
      const p = await open();
      await p.click('#own'); await p.fill('#txt', '  \n '); await p.click('#txtGo'); check(/no words to read/.test(await text(p, '#slotT')), 'nothing to read is said');
      await p.keyboard.press('Escape');
      for (const t of ['Hello', '<img src=x onerror=alert(1)> & "q"', '読むことは大切です。毎日練習しましょう。', 'x'.repeat(5000), 'https://example.com/' + 'a/'.repeat(80), 'مرحبا بالعالم اليوم']) {
        await own(p, t); await pace(p, 1000); await p.click('#go'); await until(p, '#result'); check(/Too short/.test(await text(p, '#result')), 'short: ' + t.slice(0, 12)); await p.keyboard.press('Escape'); check(await text(p, '#go') === 'Start' && !await p.locator('dialog[open]').count(), 'Esc on a result starts nothing: ' + t.slice(0, 12));
        check(await p.evaluate(() => { const f = document.getElementById('frame').getBoundingClientRect(), r = document.createRange(); r.selectNodeContents(document.getElementById('word')); const w = r.getBoundingClientRect(); return document.documentElement.scrollWidth <= innerWidth && (w.width === 0 || w.left >= f.left - 1); }), 'no overflow: ' + t.slice(0, 12));
      }
      await own(p, 'Hello'); await p.click('#go'); await until(p, '#result'); await p.click('#b3'); await until(p, '#result'); await p.click('#go'); check(await p.locator('dialog[open]').count() === 1, 'a short text can be read again or changed');
      eq(await ls(p, 'reader-history-v2'), null, 'short texts are not saved as results'); return p;
    },
    async 'back before the start, then finish'() {
      const p = await open({'speed-reading-text': JSON.stringify({text: LONG, pos: 303}), 'speed-reading-settings': '{"cur":"own","wpm":600,"mode":"follow"}'});
      check(/^from word 304 of/.test(await text(p, '#meta')), 'resumes'); await p.click('#go'); await p.waitForTimeout(1500);
      for (let k = 0; k < 12; k++) await p.click('#b2'); await p.waitForTimeout(8000); await p.click('#b3'); if (await p.locator('#ask').count()) await p.keyboard.press('Escape'); await until(p, '#result');
      const r = JSON.parse(await ls(p, 'reader-history-v2') || '[]')[0]; check(!r || !r.total || r.easy === true, 'a quick check is marked and sets no best'); check(r && r.wpm <= 606 && r.wpm > 400, 'the pace is never above the one set', JSON.stringify(r)); check(/at 600 with going back, which makes \d+ over all/.test(await text(p, '#result')) && /at 600$/.test((await text(p, '#go')).trim()), 'going back is explained and the pace set is kept', await text(p, '#go')); return p;
    },
    async 'a newcomer'() {
      const p = await open({}); check(/How fast do you read/.test(await text(p, '#stage')) && await p.locator('[data-m=free][aria-checked=true]').count() === 1 && !await p.locator('#pace').isVisible(), 'starts with the test'); await own(p, LONG); check(await p.locator('#pace').isVisible(), 'own text opens with a pace to set'); return p;
    },
    async 'text size, wide screen'() {
      const p = await open({}, {width: 1280, height: 800}); const box = q => p.locator(q).boundingBox();
      const s = await box('#stage'), m = await box('#modes'), a = await box('#acts'); check(m.x + m.width < s.x && a.y >= s.y + s.height && a.y + a.height <= 800, 'settings stand beside the text, Start is in view', JSON.stringify([s, m, a]));
      await p.click('#go'); await p.click('#go'); const cut = () => p.evaluate(() => { const f = document.getElementById('free'), t = f.getBoundingClientRect().top, r = document.createRange(); r.selectNodeContents(f); return Math.min(...[...r.getClientRects()].filter(q => q.height < 60 && q.bottom > t + 4).map(q => q.top - t)); });
      for (let k = 0; k < 6; k++) await p.click('#larger'); check(await cut() > -3, 'no half line at the top after a change of size', await cut()); eq(await p.evaluate(() => getComputedStyle(document.getElementById('free')).fontSize), '32px', 'larger while reading');
      eq(JSON.parse(await ls(p, 'speed-reading-settings')).size, 32, 'and kept'); return p;
    },
    async 'files, undo'() {
      const p = await open(); await p.click('#own'); await p.fill('#txt', 'mine'); const put = (name, buffer) => p.setInputFiles('#file', {name, mimeType: 'application/octet-stream', buffer}), val = () => p.inputValue('#txt');
      await put('b.epub', EPUB); await p.waitForFunction(() => /Chapter/.test(document.getElementById('txt').value)); eq(await val(), 'Chapter One\n\nFirst & only line.\n\nSecond\nchapter.', 'EPUB in reading order');
      await p.click('#undo'); eq(await val(), 'mine', 'undo brings the old text back');
      await put('d.docx', DOCX); await p.waitForFunction(() => /Word/.test(document.getElementById('txt').value)); eq(await val(), 'Grüße aus Word.\n\nZweiter Absatz.', 'DOCX');
      await put('l.txt', Buffer.from('Gr\xfc\xdfe', 'latin1')); await p.waitForFunction(() => document.getElementById('txt').value === 'Grüße'); good++;
      for (const [n, b, re] of [['s.pdf', Buffer.from('%PDF'), /is a PDF/], ['x.png', Buffer.from([137, 80, 78, 71, 0, 0, 1]), /not a text file/], ['z.epub', Buffer.from('PK\x03\x04 broken'), /could not be read/], ['e.txt', Buffer.from(''), /no words/]]) { await put(n, b); await p.waitForFunction(r => new RegExp(r).test(document.getElementById('slotT').textContent), re.source); eq(await val(), 'Grüße', n + ' leaves the text alone'); }
      await p.click('#wipe'); eq(await val(), '', 'cleared'); await p.click('#undo'); eq(await val(), 'Grüße', 'and back'); return p;
    },
    async 'older saves, keyboard, modes'() {
      const p = await open({'speedReadingHistory': '[{"date":"2025-05-10T10:00:00.000Z","wpm":300,"textLength":150,"timeSeconds":30}]', 'reader-theme': 'dark', 'speed-reading-settings': '{"mode":"flash"}'}, {width: 1200, height: 800});
      check(await p.evaluate(() => document.documentElement.dataset.theme) === 'dark' && await p.locator('#prog .dot').count() === 1, 'old theme and results');
      await p.keyboard.press('ArrowUp'); await p.keyboard.press('Shift+ArrowUp'); await p.keyboard.press('ArrowDown'); eq(await p.inputValue('#wpmOut'), '300', 'arrows'); await p.fill('#wpmOut', '412'); await p.press('#wpmOut', 'Enter'); eq(await p.inputValue('#wpmOut'), '410', 'a pace can be typed'); await p.fill('#wpmOut', '350'); await p.press('#wpmOut', 'Enter');
      await p.keyboard.press('3'); check(await p.locator('#follow .on').count() === 3, 'three words marked'); await p.keyboard.press('Space'); await p.waitForTimeout(2500); await p.keyboard.press('Space');
      const w = +(await text(p, '#title')).match(/word (\d+)/)[1]; check(w > 3 && w < 14, 'Space starts and pauses', w);
      await p.locator('#page [data-i="40"]').click(); check(/word 41 /.test(await text(p, '#title')), 'a tapped word is the new place'); await p.keyboard.press('ArrowLeft'); check(+(await text(p, '#title')).match(/word (\d+)/)[1] < 41, 'and back a sentence');
      await p.keyboard.press('Escape'); await p.keyboard.press('1'); check(/Marta had/.test(await text(p, '#stage')) && !/warm loaf/.test(await text(p, '#stage')), 'only the opening sentence stands there before the clock runs'); await p.click('#go'); await p.waitForTimeout(1000); check(/warm loaf/.test(await text(p, '#free')), 'and then the rest is there'); check(await p.evaluate(() => { const g = s => s.replace(/\s+/g, ' ').trim(); return g([...document.querySelectorAll('#free p')].map(x => x.textContent).join(' ')) === g(PASSAGES.find(x => x.id === 'ferry').text); }), 'every sentence of it, once');
      eq(await text(p, '#go'), 'Next page', 'the clock cannot be stopped before the end was seen'); await p.click('#go'); await p.waitForTimeout(600); const top = () => p.evaluate(() => document.getElementById('free').scrollTop), was = await top(); await p.click('#b2'); await p.click('#go'); eq(await top(), was, 'a pause keeps the page');
      await p.waitForTimeout(13500); for (let k = 0; k < 9 && await text(p, '#go') === 'Next page'; k++) { await p.click('#go'); await p.waitForTimeout(600); } await p.click('#go');
      await until(p, '#ask'); await answer(p, 4); check(/Unusually fast/.test(await text(p, '#result h2')) && await text(p, '#go') === 'Test again' && !/Your reading speed/.test(await text(p, '#prog')), 'a surprising speed asks for a second text'); check(/timed from Start/.test(await text(p, '#result')), 'timed, not set'); eq(JSON.parse(await ls(p, 'reader-history-v2')).pop().words, await p.evaluate(() => { const d = SRT.parse(PASSAGES.find(x => x.id === 'ferry').text); return d.n - SRT.opening(d, 0); }), 'the opening is not counted'); await p.keyboard.press('Escape'); eq(await text(p, '#go'), 'Start', 'the next one waits for Start');
      check(await p.locator('[data-m=free][aria-checked=true]').count() === 1, 'still the test');
      const [d] = await Promise.all([p.waitForEvent('download'), p.evaluate(() => document.getElementById('exp').click())]); eq(d.suggestedFilename(), 'reader-history.json', 'export');
      await p.evaluate(() => document.getElementById('clr').click()); eq(await ls(p, 'reader-history-v2'), '[]', 'cleared'); await p.click('#undoClr'); check(JSON.parse(await ls(p, 'reader-history-v2')).length === 2, 'and undone'); return p;
    },
    async 'check every minute'() { // the page's clock runs six times as fast
      const c = await browser.newContext({viewport: {width: 390, height: 664}}), p = await c.newPage(); p.errs = []; p.on('pageerror', e => p.errs.push(e.message)); await p.route(/fonts\.g/, r => r.abort());
      await p.addInitScript(() => { const raf = requestAnimationFrame, now = performance.now.bind(performance); performance.now = () => now() * 6; window.requestAnimationFrame = f => raf(t => f(t * 6)); });
      await p.addInitScript(([t]) => { localStorage.setItem('speed-reading-text', JSON.stringify({text: t, pos: 0})); localStorage.setItem('speed-reading-settings', '{"cur":"own","mode":"flash","drill":true,"wpm":300}'); }, [LONG]);
      await p.goto(url); await p.click('#go'); await until(p, '#ask'); check(/clock is stopped/.test(await text(p, '#ask')), 'stops after a minute');
      const w = await p.evaluate(() => document.querySelectorAll('#ask .o button').length); eq(w, 4, 'four answers'); await p.waitForTimeout(1500);
      while (await p.locator('#ask').count()) await p.locator('#ask .o button').first().click();
      check(/of 2 right/.test(await text(p, '#title')), 'says how it went', await text(p, '#title')); await p.click('#go'); await p.waitForTimeout(3000); await p.click('#b3'); await until(p, '#ask'); while (await p.locator('#ask').count()) await p.locator('#ask .o button').first().click();
      const r = JSON.parse(await ls(p, 'reader-history-v2'))[0]; check(Math.abs(r.wpm - 300) < 12 && r.total >= 6 && r.easy, 'the time spent on questions is not reading time', JSON.stringify(r)); return p;
    },
  };
  await Promise.all(Object.entries(cases).map(async ([name, f]) => { try { const p = await f(); eq(p.errs, [], name + ': no errors'); await p.context().close(); } catch (e) { check(false, name, e.stack.split('\n').slice(0, 6).join('\n        ')); } }));
  await browser.close(); server.close();
}

console.log(`${bad ? 'FAILED' : 'ok'}: ${good} passed, ${bad} failed`);
process.exit(bad ? 1 : 0);
