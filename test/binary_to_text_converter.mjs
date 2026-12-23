#!/usr/bin/env node
// Test suite for tools/binary_to_text_converter.html.
//
// The page promises to read whatever 0s and 1s people paste, to name a group it cannot read and never drop it quietly, and
// to turn text into exactly the bytes the chosen character set has. The logic is the page's DOM-free <script id="core">, run
// here in Node's vm. Expected values are typed from the standards or come from Node's Buffer and TextDecoder, not from the page.
//   encode   RFC 3629's and RFC 2781's own examples, every character set against Buffer, groupings and separators, what a set lacks
//   decode   the same bytes back; no spaces, 7 bits, lost leading zeros, nibbles, wrapped lines, 0b, commas, O and l for 0 and 1, words around
//   faults   a wrong digit, a digit too few or too many, an unfinished end, invalid UTF-8 against TextDecoder (also on random bytes)
//   detect   which way round an input goes; hex and decimal codes; bits written backwards or swapped
//   tape     one row a byte, place values that add up, where each byte stands in the input and in the result, the other formats
//   speed    a million characters each way
//   page     (Chromium, needs `npx http-server -p 8099`) on a phone: example, typing, faults, paste, undo, swap, copy, link, reload,
//            the older page's settings and kept list, long input in the worker and Cancel, no console errors, nothing sent anywhere
//
//   npm run test:binary                                      # or: node test/binary_to_text_converter.mjs
//   node test/binary_to_text_converter.mjs decode faults     # named suites only

import {readFileSync} from 'fs';
import {fileURLToPath} from 'url';
import {createRequire} from 'module';
import vm from 'vm';

const PAGE = fileURLToPath(new URL('../tools/binary_to_text_converter.html', import.meta.url)), URL_ = process.env.PAGE_URL || 'http://localhost:8099/tools/binary_to_text_converter.html';
const B = vm.runInNewContext(/<script id="core">([\s\S]*?)<\/script>/.exec(readFileSync(PAGE, 'utf8'))[1] + ';Bits');
const want = process.argv.slice(2), on = s => !want.length || want.includes(s);
let passes = 0, failures = 0;
const check = (ok, what, more = '') => { if (ok) passes++; else { failures++; console.log(`FAIL ${what} ${more}`); } };
const eq = (a, b, what) => { const x = JSON.stringify(a), y = JSON.stringify(b); check(x === y, what, `\n   got  ${x?.slice(0, 300)}\n   want ${y?.slice(0, 300)}`); };
const bits = (bytes, j = ' ', w = 8) => [...bytes].map(b => b.toString(2).padStart(w, '0')).join(j), u8 = (s, j) => bits(Buffer.from(s), j);
const enc = (s, o) => B.encode(s, o).text, dec = (s, o) => B.decode(s, o).text;
const MSG = 'Meet me at the old bridge at 9.', WILD = 'Grüße, naïve café — 日本語 👋🏽 \t\n€';
let seed = 7; const rnd = n => (seed = Math.imul(seed ^ seed >>> 15, 2246822519) + 0x9E3779B9 | 0, (seed >>> 0) % n);

if (on('encode')) {
  eq(enc('Hello, World!'), '01001000 01100101 01101100 01101100 01101111 00101100 00100000 01010111 01101111 01110010 01101100 01100100 00100001', 'the classic');
  for (const [s, hex] of [['A≢Α.', '41E289A2CE912E'], ['한국어', 'ED959CEAB5ADEC96B4'], ['日本語', 'E697A5E69CACE8AA9E'], ['\u{233B4}', 'F0A38EB4']]) { eq(enc(s), bits(Buffer.from(hex, 'hex')), 'RFC 3629 ' + s); eq(dec(bits(Buffer.from(hex, 'hex'))), s, 'and back'); }
  eq([enc('\u{12345}=Ra', {encoding: 'utf-16be'}), enc('\u{12345}=Ra', {encoding: 'utf-16le'})], [bits(Buffer.from('D808DF45003D00520061', 'hex')), bits(Buffer.from('08D845DF3D0052006100', 'hex'))], 'RFC 2781');
  eq([enc(WILD), enc(WILD, {encoding: 'utf-16le'}), enc('Grüße', {encoding: 'latin-1'})], [u8(WILD), bits(Buffer.from(WILD, 'utf16le')), bits(Buffer.from('Grüße', 'latin1'))], 'against Buffer');
  eq(enc('€ “x” Ÿ', {encoding: 'windows-1252'}), bits([0x80, 32, 0x93, 0x78, 0x94, 32, 0x9F]), 'windows-1252');
  for (const c of ['\u007f', '\u0080', '\u07ff', '\u0800', '\uffff', '\u{10000}', '\u{10ffff}']) eq(enc(c), u8(c), 'boundary U+' + c.codePointAt(0).toString(16));
  const g = (grouping, separator = 'space') => enc('Hello', {grouping, separator});
  eq([g('4'), g('16'), g('32'), g('7')], ['0100 1000 0110 0101 0110 1100 0110 1100 0110 1111', '0100100001100101 0110110001101100 01101111', '01001000011001010110110001101100 01101111', '1001000 1100101 1101100 1101100 1101111'], 'groupings');
  eq([g('8', 'none'), g('8', 'comma'), g('8', 'newline'), g('8', 'pretty')], [u8('Hello', ''), u8('Hello', ', '), u8('Hello', '\n'), '01001000 01100101 01101100 01101100  01101111'], 'separators');
  let r = B.encode('é😀é', {encoding: 'ascii'}); eq([r.text, r.lost, r.lostCount], [bits([63, 63, 63]), [['é', 2], ['😀', 1]], 3], 'what ASCII lacks is named'); r = B.encode('né', {encoding: 'ascii', asciiMode: 'strict'}); eq([r.text, r.stopped], ['', {c: 'é', at: 2}], 'strict');
  eq([enc('日', {encoding: 'latin-1'}), enc('é', {grouping: '7'})], ['00111111', '0111111'], 'Latin-1 and 7 bits too'); eq([enc(''), enc(' '), enc('\ud800')], ['', '00100000', bits([0xEF, 0xBF, 0xBD])], 'empty, a space, half a character');
}
if (on('decode')) {
  const same = (s, t, what, o) => eq(dec(s, o), t, what), strip = s => s.split(' ').map(x => x.replace(/^0+/, '')).join(' ');
  for (const s of [MSG, WILD, 'Hi', 'é', '😀', 'Привет мир', 'שלום']) { same(u8(s), s, 'spaced ' + s); same(u8(s, ''), s, 'no spaces ' + s); same(u8(s, '\n'), s, 'one a line'); }
  const m = u8(MSG); same('1001000 1101001', 'Hi', '7 bits'); same(strip(m), MSG, 'leading zeros lost'); same(u8(MSG, '').slice(1), MSG, 'first zero of all lost'); eq(B.decode(u8('Hi é').split(' ').map((x, i) => i ? x : x.slice(1)).join(' ')).padded, 1, 'and it says so');
  for (const grouping of ['4', '7', '16', '32']) for (const separator of ['space', 'comma', 'newline', 'none', 'pretty']) same(enc(MSG, {grouping, separator}), MSG, `its own output ${grouping} ${separator}`);
  same(u8(MSG, '').replace(/(.{37})/g, '$1\n'), MSG, 'lines wrapped inside a byte'); same('0b01001000 0B01101001', 'Hi', '0b'); same('01001000b,01101001b', 'Hi', 'b behind');
  for (const j of [',', ', ', ';', '|', ' / ', '-', '_', '\t', '\r\n', '\u00a0', '\u200b', '" "', '][']) same(u8('Hello', j), 'Hello', 'between bytes ' + JSON.stringify(j));
  let r = B.decode(m.replace(/0/g, 'O').replace(/1/g, 'l')); eq([r.text, r.look], [MSG, 248], 'O and l'); same(m.replace('0', 'O'), MSG, 'one O'); r = B.decode(`Decode this: ${m} thanks!`); eq([r.text, r.words], [MSG, ['Decode', 'this', 'thanks!']], 'words around it'); same('０１００１０００', 'H', 'full-width digits');
  same('01000 00101 01100 01100 01111', 'HELLO', '5 bits, A = 1'); same(u8('Hello  \n x'), 'Hello  \n x', 'spaces and line breaks in the message');
  same(bits(Buffer.from('Grüße', 'latin1')), 'Grüße', 'not UTF-8: windows-1252'); eq(B.decode('11111111').fallback, true, 'and it says so'); same(bits([0x80, 0x93]), '€“', 'its own signs'); same('11000011 10101001', 'Ã©', 'Latin-1 when asked', {encoding: 'latin-1'});
  for (const [e, n] of [['utf-16le', 'utf16le'], ['utf-16be', '']]) { const b = Buffer.from('Hi yo', 'utf16le'); if (!n) b.swap16(); same(bits(b), 'Hi yo', e + ' found'); const w = Buffer.from(WILD, 'utf16le'); if (!n) w.swap16(); same(bits(w), WILD, e + ' asked', {encoding: e}); }
  same(bits([0xEF, 0xBB, 0xBF, 72, 105]), 'Hi', 'byte order mark'); same(bits([0xFE, 0xFF, 0x65, 0xE5]), '日', 'UTF-16 mark');
  for (const s of ['', '  \n ']) eq([dec(s), B.decode(s).digits], ['', 0], 'nothing');
}
if (on('faults')) {
  const p = s => { const r = B.decode(s); return [r.text, r.count, r.problems[0] && [r.problems[0].type, r.problems[0].s, s.slice(r.problems[0].from, r.problems[0].to)], r.cutOff]; };
  eq(p('01001000 01102001 01101001'), ['H\uFFFDi', 1, [B.DIGIT, '01102001', '01102001'], 0], 'a 2'); eq(p(u8('Hello').replace('01100101', '0110101')), ['H\uFFFDllo', 1, [B.SHORT, '0110101', '0110101'], 0], 'a digit lost'); eq(p(u8('Hello').replace('01100101', '011001010')), ['H\uFFFDllo', 1, [B.LONG, '011001010', '011001010'], 0], 'a digit too many');
  eq([p('01001000 0110')[0], p('01001000 0110')[3], p('01001000 0110100')[3], p('0100100001101')[3]], ['H', 4, 7, 5], 'an unfinished end is left out and said');
  const all = u8('Hey', ''); for (let i = 1; i <= all.length; i++) { const r = B.decode(all.slice(0, i)); check(r.cutOff === i % 8 || r.padded || r.score < 1 || r.text.length * 8 === i, `typing ${i} digits`, JSON.stringify(r.text)); check(r.count === 0, 'no error while typing', all.slice(0, i)); }
  eq(p('01001000 11000011 01101001 11000011 10101001')[0], 'H\uFFFDié', 'a cut character among good ones');
  const td = new TextDecoder('utf-8', {ignoreBOM: true}); for (let k = 0; k < 4000; k++) { const v = Uint8Array.from({length: 1 + rnd(9)}, () => [rnd(256), 0xE0 + rnd(24), 0x80 + rnd(64), 0xED, 0xF4, 0xC1][rnd(6)]), t = dec(bits(v), {encoding: 'utf-8', bits: '8'}); if (!td.decode(v).startsWith('\ufeff')) check(t === td.decode(v), 'as TextDecoder', bits(v)); }
  eq(['11000000 10000000', '11101101 10100000 10000000', '11110100 10010000 10000000 10000000', '10000000'].map(s => B.decode(s, {encoding: 'utf-8'}).problems[0].why), ['an overlong form', 'half of a UTF-16 pair', 'beyond the last Unicode character', 'a continuation byte with no start'], 'reasons');
  eq([dec('11000011', {encoding: 'ascii'}), B.decode('00111101 11011000 01001000 00000000', {encoding: 'utf-16le'}).text], ['\uFFFD', '\uFFFDH'], 'ASCII and half a pair');
}
if (on('detect')) {
  for (const s of ['0', '01', '0100 1000', '0b0100', 'O1OO1OOO', 'code: 01001000 01101001', 'OIOOIOOO OIIOIOOI']) eq(B.detect(s), 'decode', s); for (const s of ['Hello', 'Room 101', '101 Dalmatians', '48 65 6c', '72 101', 'é', '!', 'Ill', '1000 dollars', '2024-10-10']) eq(B.detect(s), 'encode', s); eq(B.detect(''), '', 'empty');
  for (const s of ['48 65 6c 6c 6f', '48656C6C6F', '0x48,0x65,0x6c,0x6c,0x6f', '\\x48\\x65\\x6c\\x6c\\x6f', '72 101 108 108 111']) eq(B.codes(s)?.binary, u8('Hello'), 'codes ' + s); for (const s of ['12 34', 'hello', '999 101', '', '2024']) eq(B.codes(s), null, 'no codes ' + s);
  const flip = u8(MSG).replace(/[01]/g, x => 1 - x), lsb = u8(MSG).split(' ').map(x => [...x].reverse().join('')).join(' '); eq([flip, lsb].map(s => { const r = B.decode(s); return [r.read, r.guessed, r.text]; }), [['flip', true, MSG], ['lsb', true, MSG]], 'swapped and backwards are found, and said'); check(dec(lsb, {bits: '8'}) !== MSG, 'as typed when asked');
  let fooled = 0; for (let k = 0; k < 3000; k++) if (B.decode(bits(Uint8Array.from({length: 4 + rnd(12)}, () => rnd(256)))).guessed) fooled++; check(fooled < 4, 'random bits are hardly ever taken for words', fooled);
  for (const s of [MSG, 'Hi', WILD, 'Привет']) eq(B.decode(u8(s)).others.length, 0, 'no other reading offered for good text');
}
if (on('tape')) {
  for (const s of [u8(WILD), '1001000 1101001', u8(MSG, '')]) { const r = B.decode(s, {rows: 999}); check(r.rows.every((x, i) => x.i === i && x.add.reduce((a, b) => a + b, 0) === x.v && s.slice(x.from, x.to) === x.s), 'values add up and point at the input'); eq(r.rows.map(x => x.ch).join(''), r.text, 'letters are the text'); }
  for (const grouping of ['4', '7', '8', '16', '32']) for (const separator of ['space', 'pretty', 'none', 'comma', 'newline']) { const r = B.encode(MSG, {grouping, separator, rows: 99}); check(r.rows.every(x => r.text.slice(x.from, x.to).replace(/[^01]/g, '') === x.s), `place ${grouping} ${separator}`); }
  eq(B.decode(u8('ab👋'), {rows: 3}).rows.length, 6, 'never cut inside a character'); eq(B.decode(u8('a\u200b\n ')).hidden, 1, 'invisible characters counted'); eq(B.decode(u8('\u200b\n \0'), {rows: 9}).rows.map(x => x.name).filter(Boolean), ['zero-width space', 'new line', 'space', 'NUL'], 'and named');
  const F = {hex: 'C3 A9 22 48', decimal: '195, 169, 34, 72', escaped: '\\xC3\\xA9\\x22\\x48', c: '{ 0xC3, 0xA9, 0x22, 0x48 }', python: 'b"\\xc3\\xa9\\x22\\x48"'}; eq(B.forms(B.encode('é"H'), 'é"H', {}), F, 'formats of text'); eq(B.forms(B.decode(u8('é"H')), u8('é"H'), {}), F, 'formats of binary');
}
if (on('speed')) {
  const big = 'Hello wörld 👋 '.repeat(70000), b = u8(big); for (const [n, f, w] of [['encode', () => enc(big), b], ['decode', () => dec(b), big], ['decode without spaces', () => dec(b.replace(/ /g, '')), big], ['spaces', () => dec(' '.repeat(1e6)), ''], ['letters', () => dec('a'.repeat(1e6)), '']]) { const t = Date.now(), r = f(); check(r === w, n + ' right'); check(Date.now() - t < 6000, n + ' fast', Date.now() - t + ' ms'); }
}
if (on('page')) {
  const {chromium} = createRequire(import.meta.url)('playwright'), b = await chromium.launch(), errors = [], sent = [];
  const open = async (init, hash = '') => { const c = await b.newContext({viewport: {width: 390, height: 844}, hasTouch: true, isMobile: true, permissions: ['clipboard-read', 'clipboard-write']}), p = await c.newPage(); p.on('pageerror', e => errors.push(e.message)); p.on('console', m => m.type() === 'error' && errors.push(m.text())); p.on('request', r => { if (!/^(blob|data):/.test(r.url())) sent.push(r.method() + r.url()); }); if (init) await p.addInitScript(init); await p.goto(URL_ + hash); return p; };
  const T = (p, s) => p.textContent(s), type = (p, s) => p.fill('#src', s), clip = p => p.evaluate(() => navigator.clipboard.readText());
  const p = await open(); eq([await T(p, '#res'), await p.isVisible('#eg'), await p.inputValue('#src')], ['Hello!', true, ''], 'an example, and an empty box');
  check(await p.evaluate(() => document.querySelector('#copy').getBoundingClientRect().bottom < innerHeight && document.documentElement.scrollWidth <= innerWidth), 'result in sight, no sideways scroll');
  await p.focus('#src'); await p.keyboard.type('010010000110100'); eq([(await T(p, '#res')), /7 of 8/.test(await T(p, '#msg'))], ['H', true], 'typed'); await p.keyboard.type('1'); eq(await T(p, '#res'), 'Hi', 'live');
  await type(p, 'My name'); eq([await p.getAttribute('#encode', 'aria-pressed'), await T(p, '#res')], ['true', u8('My name')], 'text turns it round'); await p.click('#copy'); eq(await clip(p), u8('My name'), 'copied');
  await p.click('#decode'); eq([await p.inputValue('#src'), await T(p, '#res')], [u8('My name'), 'My name'], 'the other way: the result moves in'); await p.click('#msg button'); eq(await p.inputValue('#src'), 'My name', 'undo');
  await p.click('#clear'); eq(await p.inputValue('#src'), '', 'clear'); await p.keyboard.press('Control+z'); eq(await p.inputValue('#src'), 'My name', 'Ctrl+Z after clear');
  await p.evaluate(s => navigator.clipboard.writeText(s), '01001000 01102001 01101001'); await p.click('#paste'); await p.waitForFunction(() => document.getElementById('src').value[0] === '0'); eq([await T(p, '#res'), await T(p, '#msg'), await T(p, '#under mark.e')], ['H\uFFFDi', '“01102001” has a “2” in it. Go to it', '01102001'], 'a fault is named and marked');
  await p.click('#msg button'); eq(await p.evaluate(() => { const t = document.getElementById('src'); return t.value.slice(t.selectionStart, t.selectionEnd); }), '01102001', 'go to it'); eq(await T(p, '#copy'), 'Copy with gaps', 'the button says so');
  await p.click('#rows li:nth-child(3) button'); check(/64 \+ 32 \+ 8 \+ 1 = 105 is i/.test(await T(p, '.sum')), 'the sum', await T(p, '.sum'));
  await p.reload(); eq(await p.inputValue('#src'), '01001000 01102001 01101001', 'a reload keeps it'); eq(await p.evaluate(() => JSON.stringify(localStorage).includes('0110')), false, 'nothing of it stays on the device');
  await type(p, '1010'); await p.click('#encode'); eq([await T(p, '#res'), await p.inputValue('#src')], [u8('1010'), '1010'], '1010 as text when asked'); await type(p, '48 65 6c 6c 6f');
  await p.click('#clear'); await p.click('#decode'); await type(p, '48 65 6c 6c 6f'); eq([await T(p, '#res'), await T(p, '#msg')], ['Hello', 'Read as hex codes. Treat as text'], 'hex codes are read'); await p.click('#msg button'); eq(await T(p, '#res'), u8('48 65 6c 6c 6f'), 'or taken as text'); await p.click('#clear'); await type(p, '48 69'); await p.click('#msg button'); eq(await T(p, '#res'), 'Hi', 'two codes only on request');
  await type(p, u8('Hé!')); await p.click('#link'); const url = await clip(p), q = await open(null, url.slice(url.indexOf('#'))); eq([await T(q, '#res'), new URL(q.url()).hash], ['Hé!', ''], 'a link brings it along');
  await p.click('#change'); await p.selectOption('#encoding', 'latin-1'); eq(await T(p, '#res'), 'HÃ©!', 'character set'); await p.reload(); eq(await T(p, '#res'), 'HÃ©!', 'and it is remembered');
  const o = await open(() => { if (!localStorage.length) { localStorage.setItem('byteview.settings', '{"encoding":"utf-16le","asciiMode":"lossy","grouping":"4","separator":"comma"}'); localStorage.setItem('byteview.theme', 'dark'); localStorage.setItem('byteview.history', '[{"input":"Hi","output":"01001000 01101001","op":"text → binary","ts":1797988935266,"pinned":false}]'); } });
  await type(o, 'H'); eq([await T(o, '#res'), await o.getAttribute('html', 'data-theme')], ['0100, 1000, 0000, 0000', 'dark'], 'the older page\'s settings'); await o.click('#keptbox summary'); await o.click('#keptlist .open'); eq(await o.inputValue('#src'), 'Hi', 'and its history'); await o.click('#forget'); eq(await o.locator('#keptlist li').count(), 0, 'gone'); await o.click('#unforget'); eq(await o.locator('#keptlist li').count(), 1, 'and back');
  const long = 'Hello wörld '.repeat(80000), l = await open(); await l.evaluate(s => { const t = document.getElementById('src'); t.value = s; t.dispatchEvent(new Event('input')); }, long); await l.waitForFunction(() => /first 5,000 of/.test(document.getElementById('howtext').textContent), null, {timeout: 30000}); await l.click('#copy'); await l.waitForTimeout(300); eq((await clip(l)).length, u8(long).length, 'a million characters: Copy takes all');
  await l.evaluate(s => { const t = document.getElementById('src'); t.value = s; t.dispatchEvent(new Event('input')); }, long.repeat(6)); await l.click('#msg button:text("Cancel")', {timeout: 20000}); check(/Stopped/.test(await T(l, '#msg')), 'cancelled');
  for (const [w, h] of [[320, 568], [844, 390], [768, 1024]]) { await q.setViewportSize({width: w, height: h}); check(await q.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'fits ' + w); }
  await b.close(); eq(errors, [], 'no console errors'); eq(sent.filter(u => !u.startsWith('GET' + new URL(URL_).origin) || /[01]{8}/.test(u)), [], 'nothing leaves');
}
console.log(`${passes} passed, ${failures} failed`); process.exit(failures ? 1 : 0);
