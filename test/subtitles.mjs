#!/usr/bin/env node
// Test suite for tools/subtitle_timing_shifter.html (Subtitle Timing Shifter).
//
// The page promises that a subtitle file comes back whole, with nothing changed but its times. The logic is the page's DOM-free
// <script id="core"> block, run here in Node. What checks each promise:
//   letters  files in 23 languages and code pages are read in their own alphabet (the bytes were made by Python's codecs)
//   read     SRT as it is really found: no blank lines, doubled ones, no numbers, odd times; VTT, ASS, SBV
//   move     there and back is where it was, below zero too; one line fits, two lines stretch, hopeless pairs do not
//   write    unmoved files come out as they went in; conversions; lines before the start; times inside a line
//   typed    what people type for a time
//   page     (Chromium, own server) example, open, move, undo, set, alphabet, range, speed, bad files, paste, video, a long file, nothing runs from a file
//
//   npm run test:subtitles                            # or: node test/subtitles.mjs [letters read move write typed page]
import {readFileSync, existsSync} from 'node:fs';
import {createServer} from 'node:http';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import {createRequire} from 'node:module';

const ROOT = fileURLToPath(new URL('..', import.meta.url)), PAGE = 'tools/subtitle_timing_shifter.html';
const picked = process.argv.slice(2), want = n => !picked.length || picked.includes(n);
let passes = 0, failures = 0;
const check = (ok, what, detail) => { if (ok) passes++; else { failures++; console.log(`  FAIL  ${what}${detail === undefined ? '' : '\n          ' + detail}`); } };
const eq = (got, exp, what) => check(JSON.stringify(got) === JSON.stringify(exp), what, `got ${JSON.stringify(got)}\n         want ${JSON.stringify(exp)}`);
const C = new Function(readFileSync(join(ROOT, PAGE), 'utf8').match(/<script id="core">([\s\S]*?)<\/script>/)[1] + ';return Subs')();
const times = d => d.cues.map(c => [c.start, c.end]);
const SRT = '1\n00:00:01,000 --> 00:00:03,000\nOne\n\n2\n00:00:04,000 --> 00:00:06,000\nTwo\nlines\n\n3\n00:01:40,000 --> 00:01:42,500\n<i>Three</i>\n';

if (want('letters')) {
  const L = JSON.parse(readFileSync(join(ROOT, 'test/subtitles.fixtures.json'), 'utf8'));
  for (const [k, [enc, text, hex]] of Object.entries(L)) {
    const got = C.decode(Buffer.concat([Buffer.from('1\n00:00:01,000 --> 00:00:03,000\n'), Buffer.from(hex, 'hex')]));
    eq(got.text.split('\n')[2], text, `${k} (${enc}), read as ${got.enc}`);
  }
  const u16 = Buffer.from(SRT, 'utf16le');
  eq(C.parse(C.decode(Buffer.concat([Buffer.from([255, 254]), u16])).text).cues.length, 3, 'UTF-16 with a mark');
  eq(C.decode(u16).enc, 'utf-16le', 'UTF-16 without one');
  eq(C.decode(Buffer.from(u16).swap16()).enc, 'utf-16be', 'UTF-16 the other way round');
  eq(C.decode(Buffer.from('\ufeff' + SRT)).bom, true, 'a UTF-8 mark is noticed');
}

if (want('read')) {
  const texts = (t, n) => C.parse(t, n).cues.map(c => c.text);
  eq(texts(SRT), ['One', 'Two\nlines', '<i>Three</i>'], 'a plain file');
  eq(texts(SRT.replace(/\n/g, '\r\n')), ['One', 'Two\nlines', '<i>Three</i>'], 'Windows line ends');
  eq(texts(SRT.replace(/\n\n/g, '\n')), ['One', 'Two\nlines', '<i>Three</i>'], 'no blank lines at all');
  eq(texts(SRT.replace(/\n/g, '\n\n')), ['One', 'Two\n\nlines', '<i>Three</i>'], 'every line doubled');
  eq(texts(SRT.replace(/^\d\n/gm, '')), ['One', 'Two\nlines', '<i>Three</i>'], 'no numbers');
  eq(texts('1\n00:00:01,000 --> 00:00:02,000\nIn\n1999\n\n2\n00:00:03,000 --> 00:00:04,000\n1984\n\n3\n00:00:05,000 --> 00:00:06,000\n\n4\n00:00:07,000 --> 00:00:08,000\nend'), ['In\n1999', '1984', '', 'end'], 'numbers that are words, and an empty line');
  eq(times(C.parse('1\n0:0:1.5 -> 00:00:02\na\n\n2\n00:00:03:250-->00:00:04,1 X1:10\nb')), [[1500, 2000], [3250, 4100]], 'odd ways to write a time');
  const bad = C.parse('1\n00:00:01,000 --> 00:00:02,000\na\n\n2\n00:0x:03,000 --> 00:00:04,000\nb\n\n3\n00:00:05,000 --> 00:00:06,000\nc');
  eq([bad.bad, bad.cues.map(c => c.text)], [[6], ['a', 'c']], 'an unreadable time is reported by its row, and its words do not slip into the line before');
  eq(texts('0:00:01.000,0:00:02.500\nfrom YouTube\n\n0:00:03.000,0:00:04.000\ntwo'), ['from YouTube', 'two'], 'SBV');
  eq([C.parse('hello').cues.length, C.parse('').cues.length], [0, 0], 'no subtitles');
}

const VTT = 'WEBVTT - film\nKind: captions\n\nSTYLE\n::cue { color: red }\n\nNOTE by me\n\nintro\n00:01.000 --> 00:03.000 line:0 align:start\n<v Ann>A &amp; B</v>\n\n00:00:05.000 --> 00:00:07.000\nso<00:00:06.000><c> long</c>\n\nNOTE end\n';
const ASS = '[Script Info]\r\nTitle: x\r\n\r\n[V4+ Styles]\r\nFormat: Name, Fontname\r\nStyle: Default,Arial\r\n\r\n[Events]\r\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\r\nDialogue: 0,0:00:05.00,0:00:07.00,Default,,0,0,0,,{\\an8}Up, there\\Nyes\r\nComment: 0,0:00:01.00,0:00:02.00,Default,,0,0,0,,note\r\nDialogue: 0,0:00:01.00,0:00:02.50,Default,,0,0,0,,First\r\n';
if (want('move')) {
  const t = times(C.parse(SRT));
  eq(C.move(C.move(t, -5000), 5000), t, 'five seconds back and forth: the first line is as it was');
  eq(C.move(t, 500, 1, 1, 1), [[1000, 3000], [4500, 6500], [100000, 102500]], 'only one line');
  const f = C.fit(t, 2, 104000, 0);
  eq([f.stretched, C.move(t, f.add, f.scale).map(x => Math.round(x[0]))], [true, [1000, 4121, 104000]], 'two lines given: both fit');
  eq(C.fit(t, 1, 9000, 0), {scale: 1, add: 5000, stretched: false, near: true}, 'two neighbours do not tell the speed');
  eq(C.fit(t, 1, 9000), {scale: 1, add: 5000, stretched: false}, 'one line given');
}

if (want('write')) {
  for (const [what, s, name] of [['SRT', SRT + '\n', 'a.srt'], ['ASS', ASS, 'a.ass'], ['SBV', '0:00:01.000,0:00:02.500\na\nb\n\n0:00:03.000,0:00:04.000\ntwo\n\n', 'a.sbv']]) {
    const d = C.parse(s, name);
    eq(C.write(d, times(d)).text.trim(), s.trim(), `${what} not moved comes out as it was`);
  }
  const v = C.parse(VTT, 'a.vtt'), out = C.write(v, C.move(times(v), 1000)).text;
  check(out.startsWith('WEBVTT - film\nKind: captions\n\nSTYLE\n::cue { color: red }\n\nNOTE by me\n\nintro\n00:00:02.000 --> 00:00:04.000 line:0 align:start\n<v Ann>A &amp; B</v>'), 'VTT keeps header, styles, notes, names and places', out);
  check(out.includes('so<00:00:07.000><c> long</c>') && out.includes('NOTE end'), 'times inside a line move along', out);
  eq(C.write(v, times(v), 'srt').text, '1\n00:00:01,000 --> 00:00:03,000\nA & B\n\n2\n00:00:05,000 --> 00:00:07,000\nso long\n', 'VTT to SRT');
  const a = C.parse(ASS, 'a.ass'), moved = C.write(a, C.move(times(a), 1230)).text;
  eq(moved, ASS.replace('0:00:05.00,0:00:07.00', '0:00:06.23,0:00:08.23').replace('0:00:01.00,0:00:02.00', '0:00:02.23,0:00:03.23').replace('0:00:01.00,0:00:02.50', '0:00:02.23,0:00:03.73'), 'ASS: nothing but the times changes');
  eq(C.write(a, times(a), 'srt').text, '1\r\n00:00:01,000 --> 00:00:02,500\r\nFirst\r\n\r\n2\r\n00:00:05,000 --> 00:00:07,000\r\nUp, there\r\nyes\r\n', 'ASS to SRT: in order, without its codes');
  const s = C.parse('1\n00:00:01,000 --> 00:00:03,000\n{\\an8}<font color="red">a</font> < b & <i>c</i>', 'x.srt');
  eq(C.write(s, times(s), 'vtt').text, 'WEBVTT\n\n00:00:01.000 --> 00:00:03.000\na &lt; b &amp; <i>c</i>\n', 'SRT to VTT');
  const d = C.parse(SRT), early = C.write(d, C.move(times(d), -5000));
  eq([early.gone, early.text.trim()], [1, '1\n00:00:00,000 --> 00:00:01,000\nTwo\nlines\n\n2\n00:01:35,000 --> 00:01:37,500\n<i>Three</i>'], 'a line before the start is left out, one that reaches over it begins at zero');
}

if (want('typed')) for (const [t, ms] of [['12.4', 12400], ['12,4', 12400], ['1:02', 62000], ['1:48:06,900', 6486900], ['00:00:12,400', 12400], ['500 ms', 500], ['-2', -2000], ['−2.5 s', -2500], ['1m30s', 90000], ['90', 90000], ['.5', 500], ['', null], ['abc', null], ['1:75', null], ['1:2:3:4', null]]) eq(C.typed(t), ms, `typed ${JSON.stringify(t)}`);

if (want('page')) {
  const {chromium} = createRequire(import.meta.url)('playwright');
  const mime = {html: 'text/html', js: 'text/javascript', json: 'application/json', webp: 'image/webp'};
  const server = createServer((q, r) => { const f = join(ROOT, decodeURIComponent(new URL(q.url, 'http://x').pathname)); if (!existsSync(f)) return r.writeHead(404).end(); r.writeHead(200, {'content-type': mime[f.split('.').pop()] || 'application/octet-stream'}).end(readFileSync(f)); });
  await new Promise(go => server.listen(0, '127.0.0.1', go));
  const browser = await chromium.launch(), url = `http://127.0.0.1:${server.address().port}/${PAGE}`, L = JSON.parse(readFileSync(join(ROOT, 'test/subtitles.fixtures.json'), 'utf8'));
  const open = async (w = 390, h = 664) => {
    const c = await browser.newContext({viewport: {width: w, height: h}, acceptDownloads: true}), p = await c.newPage();
    p.errors = []; p.on('pageerror', e => p.errors.push(e.message)); p.on('dialog', d => { p.errors.push('dialog'); d.dismiss(); });
    await p.goto(url);
    p.give = async (name, data) => { await p.setInputFiles('#file', {name, mimeType: '', buffer: Buffer.from(data)}); await p.waitForTimeout(150); };
    p.first = () => p.locator('.ln .t').first().textContent();
    p.saved = async () => { const [d] = await Promise.all([p.waitForEvent('download'), p.click('#save')]); return [d.suggestedFilename(), readFileSync(await d.path(), 'utf8')]; };
    return p;
  };
  await Promise.all([
    (async () => {
      const p = await open();
      check(await p.locator('.tag').isVisible() && await p.locator('.ln').count() === 8, 'an example is there');
      for (const id of ['open', 'early', 'late', 'set', 'save']) { const b = await p.locator('#' + id).boundingBox(); check(b && b.y + b.height <= 664, `${id} is on a phone's first screen`); }
      await p.give('film.srt', SRT);
      eq(await p.locator('#fmeta').textContent(), '3 lines, SRT', 'a file opens');
      await p.give('film.srt', SRT.replace('One', 'A rather long line that a phone has no room for in one row'));
      check(await p.evaluate(() => document.documentElement.scrollWidth <= 390), 'a long line does not widen the page');
      await p.give('film.srt', SRT);
      await p.click('[data-s="5"]'); await p.click('#early');
      eq([await p.locator('#sum').textContent(), (await p.locator('#gone').textContent()).slice(0, 17)], ['All lines 5 s earlier', 'One line now ends'], 'what happened is said');
      await p.click('#late');
      eq([await p.first(), await p.locator('#sum').textContent()], ['00:00:01,000', 'Nothing moved yet'], 'and back again');
      for (let i = 0; i < 4; i++) await p.click('#undo'); check(await p.locator('#undo').isDisabled(), 'undo to the start');
      await p.click('#redo'); await p.click('#redo'); await p.click('#redo'); await p.click('#redo'); await p.fill('#amount', '1:02,5'); await p.click('#late');
      eq(await p.first(), '00:01:03,500', 'an amount in minutes');
      await p.click('#reset');
      await p.fill('#amount', 'x'); await p.click('#late'); check(await p.locator('#amerr').isVisible(), 'nonsense is refused in words');
      await p.fill('#at', '3.5'); await p.press('#at', 'Enter');
      eq(await p.first(), '00:00:03,500', 'one line set, the others follow');
      await p.locator('.ln').nth(2).click(); await p.fill('#at', '1:46.4'); await p.click('#set');
      eq(await p.locator('.ln .t').allTextContents(), ['00:00:03,500', '00:00:06,618', '00:01:46,400'], 'a second line: stretched');
      eq(await p.locator('#sum').textContent(), 'Line 1 +2.5 s, line 3 +6.4 s', 'the lines that were set are named');
      const [name, text] = await p.saved();
      check(name === 'film_shifted.srt' && text.includes('00:01:46,400 --> '), 'saved', name);
      await p.selectOption('#fmt', 'vtt'); const w = await p.saved(); check(w[0] === 'film_shifted.vtt' && w[1].startsWith('WEBVTT\n'), 'saved as VTT', w[0]);
      await p.give('notes.txt', 'nothing here');
      eq(await p.locator('.ln.pin').count(), 2, 'the lines that were set are ticked');
      check(/notes\.txt: no subtitle lines/.test(await p.locator('#oops').textContent()) && await p.locator('.ln').count() === 3, 'a wrong file leaves the open one alone');
      await p.give('b.srt', SRT.replace('One', 'Uno'));
      check(await p.locator('.ln.pin').count() === 0 && /Undo brings it back/.test(await p.locator('#hint').textContent()), 'a new file starts without ticks and says how to get the old one back');
      await p.click('#undo');
      eq(await p.locator('#sum').textContent() !== 'Nothing moved yet' && await p.locator('.ln .x').first().textContent(), 'One', 'undo brings back the work a second file replaced');
      eq(p.errors, [], 'no errors');
    })(),
    (async () => {
      const p = await open(1280, 800);
      await p.give('ru.srt', Buffer.concat([Buffer.from('1\n00:00:01,000 --> 00:00:03,000\n'), Buffer.from(L.Russian[2], 'hex')]));
      check((await p.locator('#say').textContent()).startsWith('Привет') && await p.locator('#enc').isVisible(), 'Russian is read, and said');
      await p.click('#late'); await p.selectOption('#encsel', 'windows-1252');
      check((await p.locator('#say').textContent()).startsWith('Ïðè') && await p.first() === '00:00:01,500', 'another alphabet keeps the times');
      await p.click('#undo'); check((await p.saved())[1].startsWith('\ufeff1') , 'saved as Unicode with a mark');
      await p.give('x.srt', SRT);
      check(await p.locator('#enc').isHidden(), 'nothing about letters where there is no doubt');
      await p.click('summary'); await p.fill('#from', '2'); await p.fill('#to', '2'); await p.click('#late');
      eq(await p.locator('.ln .t').allTextContents(), ['00:00:01,000', '00:00:04,500', '00:01:40,000'], 'only some lines');
      await p.fill('#to', '1'); check(await p.locator('#rerr').isVisible(), 'a range the wrong way round'); await p.click('#all');
      await p.click('#reset'); await p.click('#speed');
      eq((await p.locator('.ln .t').allTextContents())[2], '00:01:44,271', '25 to 23.976 fps');
      await p.evaluate(() => { const d = new DataTransfer(); d.setData('text/plain', '1\n00:00:09,000 --> 00:00:10,000\npasted'); document.dispatchEvent(new ClipboardEvent('paste', {clipboardData: d, bubbles: true})); });
      eq(await p.locator('.ln .x').allTextContents(), ['pasted'], 'pasted');
      await p.give('<img src=x onerror=alert(1)>.srt', '1\n00:00:01,000 --> 00:00:03,000\n<img src=x onerror=alert(1)>');
      await p.waitForTimeout(200); eq(await p.locator('#list img, .film img, .file img, .notes img').count() , 0, 'nothing from a file becomes markup');
      const long = Array.from({length: 4000}, (_, i) => `${i + 1}\n${C.clock(i * 2000)} --> ${C.clock(i * 2000 + 1500)}\nLine ${i}\n`).join('\n');
      await p.give('long.srt', long); await p.waitForTimeout(500);
      const ms = await p.evaluate(() => { const t = performance.now(); document.getElementById('late').click(); document.body.offsetHeight; return performance.now() - t; });
      check(ms < 400, '4000 lines move at once', ms + ' ms');
      await p.fill('#find', 'line 3999'); eq(await p.locator('.ln:visible').count(), 1, 'find a line');
      await p.fill('#find', '4000'); eq(await p.locator('.ln:visible .n').allTextContents(), ['4000'], 'a line is found by its number as well'); await p.click('#lastl'); eq(await p.locator('.ln[aria-selected=true] .n').textContent(), '4000', 'the last line is one tap away');
      eq(p.errors, [], 'no errors');
    })(),
    (async () => {
      const p = await open(1280, 800);
      await p.give('film.srt', SRT);
      // two seconds of film, made here
      const film = Buffer.from(await p.evaluate(async () => {
        const c = document.createElement('canvas'); c.width = 160; c.height = 90; const g = c.getContext('2d'), rec = new MediaRecorder(c.captureStream(25), {mimeType: 'video/webm'}), parts = [];
        rec.ondataavailable = e => parts.push(e.data); rec.start(); for (let i = 0; i < 50; i++) { g.fillStyle = `hsl(${i * 7} 60% 40%)`; g.fillRect(0, 0, 160, 90); await new Promise(r => setTimeout(r, 40)); }
        rec.stop(); await new Promise(r => rec.onstop = r); return [...new Uint8Array(await new Blob(parts).arrayBuffer())];
      }));
      await p.setInputFiles('#vfile', {name: 'a.webm', mimeType: 'video/webm', buffer: film}); await p.waitForFunction(() => document.getElementById('video').readyState > 1);
      check(await p.locator('#nowbtn').isVisible() && await p.locator('#say').textContent() === '', 'the video shows no line before the first');
      await p.evaluate(() => { document.getElementById('video').currentTime = 1.5; }); await p.waitForFunction(() => document.getElementById('say').textContent === 'One'); check(true, 'and then the line');
      await p.click('#nowbtn'); eq(await p.first(), '00:00:01,500', 'spoken now');
      await p.setInputFiles('#vfile', {name: 'b.mkv', mimeType: 'video/x-matroska', buffer: Buffer.from('no film')}); await p.waitForTimeout(400);
      check(/cannot play that video/.test(await p.locator('#oops').textContent()) && await p.locator('#nowbtn').isHidden() && await p.locator('#say').textContent() === 'One', 'a video the browser cannot play');
      eq(p.errors, [], 'no errors');
    })(),
  ]);
  await browser.close(); server.close();
}

console.log(failures ? `${failures} failed, ${passes} passed` : `subtitles: ${passes} checks passed`);
process.exit(failures ? 1 : 0);
