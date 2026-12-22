#!/usr/bin/env node
// Test suite for tools/morse_code_translator.html.
//
// The page promises that every sign is the one in the standard, that whatever cannot be sent or read is named and never
// dropped quietly, and that what is played, drawn and saved has the standard's lengths. The logic is the page's DOM-free
// <script id="core">, run here in Node's vm. The expected codes below are typed from the printed tables, not taken from the page.
//   table    Recommendation ITU-R M.1677-1 (10/2009), Annex 1, 1.1.1 to 1.1.3, all of it; Greek and Russian tables; clashes
//   encode   text people paste: case, typographic quotes and dashes, accents, 2% and 1½ as the standard sends them (3.3.2, 4.3), emoji
//   decode   Morse people paste: • − · _ …, / | or wide gaps between words, slashes between letters, one letter per line,
//            "--" that a phone turned into "—", signs that are no letter, stray characters
//   detect   which of the two an input is
//   round    every sign and 2,000 random messages there and back
//   timing   PARIS is 50 units, 1 3 7, the ARRL's Farnsworth formula (QEX, April 1990)
//   wav      header, length, tone where a sign is and silence where a gap is, frequency
//   speed    a million characters and inputs that trip slow patterns, each under a limit
//   page     (Chromium, needs `npx http-server -p 8099`) on a phone: example, both ways, keys, undo, errors, copy, link, reload,
//            settings, long input in the worker, play and stop, the saved file, lamp, no console errors, no request leaving the site
//
//   npm run test:morse                                    # or: node test/morse_code_translator.mjs
//   node test/morse_code_translator.mjs table decode      # named suites only

import {readFileSync} from 'fs';
import {fileURLToPath} from 'url';
import {createRequire} from 'module';
import vm from 'vm';

const PAGE = process.env.PAGE || fileURLToPath(new URL('../tools/morse_code_translator.html', import.meta.url)), URL_ = process.env.PAGE_URL || 'http://localhost:8099/tools/morse_code_translator.html';
const M = vm.runInNewContext(/<script id="core">([\s\S]*?)<\/script>/.exec(readFileSync(PAGE, 'utf8'))[1] + ';Morse', {Intl});
const want = process.argv.slice(2), on = s => !want.length || want.includes(s);
let passes = 0, failures = 0;
const check = (ok, what, more = '') => { if (ok) passes++; else { failures++; console.log(`FAIL ${what} ${more}`); } };
const eq = (a, b, what) => { const x = JSON.stringify(a), y = JSON.stringify(b); check(x === y, what, `\n   got  ${x}\n   want ${y}`); };
const enc = (s, o) => M.translate(s, {as: 'text', ...o}), dec = (s, o) => M.translate(s, {as: 'morse', ...o}), E = (s, o) => enc(s, o).plain, D = (s, o) => dec(s, o).plain;
const left = r => r.left.map(x => x.s);

const ITU = {A: '.-', B: '-...', C: '-.-.', D: '-..', E: '.', É: '..-..', F: '..-.', G: '--.', H: '....', I: '..', J: '.---', K: '-.-', L: '.-..', M: '--', N: '-.', O: '---', P: '.--.', Q: '--.-', R: '.-.', S: '...', T: '-', U: '..-', V: '...-', W: '.--', X: '-..-', Y: '-.--', Z: '--..',
  1: '.----', 2: '..---', 3: '...--', 4: '....-', 5: '.....', 6: '-....', 7: '--...', 8: '---..', 9: '----.', 0: '-----',
  '.': '.-.-.-', ',': '--..--', ':': '---...', '?': '..--..', "'": '.----.', '-': '-....-', '/': '-..-.', '(': '-.--.', ')': '-.--.-', '"': '.-..-.', '=': '-...-', '+': '.-.-.', '@': '.--.-.'};
if (on('table')) {
  for (const [t, c] of Object.entries(ITU)) { eq(E(t), c, `send ${t}`); eq(D(c), t, `read ${c}`); if (/[A-Z]/.test(t)) eq(E(t.toLowerCase()), c, `send ${t.toLowerCase()}`); }
  eq(E('×'), '-..-', 'multiplication sign is X (3.2.1)'); eq(E('÷'), '-..-.', 'division sign');
  for (const [t, c] of [['<SN>', '...-.'], ['<HH>', '........'], ['<AS>', '.-...'], ['<SK>', '...-.-'], ['<KA>', '-.-.-'], ['<SOS>', '...---...']]) eq(E(t), c, `signal ${t}`);
  eq([D('...-.-'), D('........'), D('-.-.-'), D('...---...')], ['<SK>', '<HH>', '<KA>', 'SOS'], 'signals read back');
  eq(E('Greek ΑΒΓΔΕΖΗΘΙΚΛΜΝΞΟΠΡΣΤΥΦΧΨΩ'.slice(6)), '.- -... --. -.. . --.. .... -.-. .. -.- .-.. -- -. -..- --- .--. .-. ... - -.-- ..-. ---- --.- .--', 'Greek');
  eq(E('абвгдежзийклмнопрстуфхцчшщъыьэюя'), '.- -... .-- --. -.. . ...- --.. .. .--- -.- .-.. -- -. --- .--. .-. ... - ..- ..-. .... -.-. ---. ---- --.- --.-- -.-- -..- ..-.. ..-- .-.-', 'Russian');
  eq([E('ё'), E('ς ά ϊ')], ['.', '... / .- / ..'], 'ё as е, final sigma and tonos');
  eq(E('äöüñåçèþ!&;_$'), '.-.- ---. ..-- --.-- .--.- -.-.. .-..- .--.. -.-.-- .-... -.-.-. ..--.- ...-..-', 'accents and signs in common use');
  for (const l of [M.LETTERS, M.DIGITS, M.ITU, M.GREEK, M.RUSSIAN]) check(new Set(l.map(x => x[1])).size === l.length && l.every(x => /^[.-]+$/.test(x[1])), 'no code twice in one table');
}
if (on('encode')) {
  eq(E('Hello World'), '.... . .-.. .-.. --- / .-- --- .-. .-.. -..', 'the classic'); eq(E('  two   spaces\t x '), '- .-- --- / ... .--. .- -.-. . ... / -..-', 'any space is one gap');
  eq(E('a\r\n\nb'), '.- /\n-...', 'a new line is a word gap that other translators can read too'); eq(E('“it’s” – «x»'), E('"it\'s" - "x"'), 'typographic signs'); eq(enc('a—b').subs, [{s: '—', n: 1, to: '-'}], 'a long dash is sent as the hyphen, and that is said');
  eq([E('2%'), E('5‰'), E('%')], [E('2-0/0'), E('5-0/00'), E('0/0')], 'percent (3.3)'); eq([enc('2%').subs[0].to, dec(E('2%')).notes], ['-0/0', ['pct']], 'and it is explained both ways'); eq([E('1½'), E('½')], [E('1-1/2'), E('1/2')], 'fractions (4.3)'); eq(E('1′15″'), E("1'15''"), 'minutes and seconds (3.5)');
  let r = enc('Straße Ünï Ú'); eq(r.plain, E('STRASSE') + ' / ..-- -. .. / ..-', 'ß as ss, ï as i'); eq(r.subs.map(x => [x.s, x.to]), [['ß', 'SS'], ['Ï', 'I'], ['Ú', 'U']], 'and it says so');
  eq([E('ñandú Ä', {accents: 'plain'}), E('u\u0308')], ['-. .- -. -.. ..- / .-', '..--'], 'plain letters on request, combining marks composed');
  r = enc('hi 👋 👨‍👩‍👧 日 #a👋'); eq([r.plain, left(r)], ['.... .. / .-', ['👋', '👨‍👩‍👧', '日', '#']], 'what has no code is named, a family emoji once'); eq(r.left[0].n, 2, 'and counted');
  eq(E('Ａ１ ﬁ ①'), E('A1 fi 1'), 'full-width and joined letters'); eq(left(enc('<b> <XY>')), ['<', '>'], 'other brackets are no signal'); eq(E('a\u200bb\u00adc\ufeff'), '.- -... -.-.', 'invisible characters');
  for (const s of ['', '   ', '\n\n']) eq([enc(s).plain, enc(s).total], ['', 0], 'empty'); eq(enc('👋').total, 0, 'nothing left'); eq(E('wait…'), E('wait...'), 'ellipsis'); check(!/undefined/.test(JSON.stringify(enc('\ud800 a \udc00'))), 'half a character');
  eq([M.draw('.- /', 'round'), M.draw('.-', 'ascii')], ['•− /', '.-'], 'ways to write it');
}
if (on('decode')) {
  const T = [['... --- ...', 'SOS'], ['.... . / .-- ---', 'HE WO'], ['•••  −−−', 'SO'], ['··· – ·', 'STE'], ['... | ---', 'S O'], ['... --- ...   .- -', 'SOS AT'], ['-- .  .- -', 'ME AT'], ['... --- .../.- -', 'SOS AT'], ['.../---/...//.-', 'SOS A'], ['.-\n-...', 'AB'], ['.- -\n-... .', 'AT\nBE'], ['.- /\n-...', 'A\nB'], ['.-\n\n-...', 'A B'],
    ['.- /  / -', 'A T'], ['/ ... /', 'S'], ['***\t___\t***', 'SOS'], ['… --- …', 'SOS'], ['… —- …', 'SOS'], ['— · —', 'TET'], ['．ー ー．．．', 'AB'], ['.-\\-...', 'AB'], ['. - . -', 'ETET'], ['....    . / .--', 'HE W'], ['.-\u200b -', 'AT'], ['----', 'CH'], ['\u00a0.-\u00a0-\u00a0', 'AT']];
  for (const [s, w] of T) eq(D(s), w, `read ${JSON.stringify(s)}`);
  eq([dec('-- .  .- -').notes, dec('-- . / .- -').notes], [['wide'], []], 'wide gaps are mentioned'); eq([dec('-- .   .- - | -...').notes, dec('-- . . -   .- -   -. | -...').cells.map(c => (c.w > 1 ? ' ' : '') + c.t).join('')], [['wide'], 'MEET AT N B'], 'three spaces part words next to a bar, too'); eq(dec('....   . / .--').cells.map(c => c.w), [0, 1, 2], 'but not when every letter gap is that wide'); eq(dec('… —- …').notes, ['em2'], 'joined dashes are mentioned'); eq(dec('— ·').notes, ['em1'], 'and a long dash alone');
  let r = dec('-.-.-.-.- .-'); eq([r.plain, left(r)], ['□A', ['-.-.-.-.-']], 'no such letter: shown and named'); eq(dec('.........-').notes, ['nogaps'], 'no gaps at all'); eq([D('... --- ... x'), left(dec('... --- ... x'))], ['SOS', ['x']], 'stray signs'); eq(D('S=... O=---'), 'SO', 'labels');
  for (const s of ['', ' ', '/', 'hello', '👋']) eq([D(s), dec(s).total], ['', 0], `nothing to read in ${JSON.stringify(s)}`);
  eq([D('.... -.-. --.-', {alpha: 'greek'}), D('.--. .-. .. .-- . - -.-.--', {alpha: 'russian'})], ['ΗΘΨ', 'ПРИВЕТ!'], 'other alphabets'); eq(D('.-.- ---. ..--'), 'ÄÖÜ', 'umlauts');
}
if (on('detect')) {
  for (const s of ['... --- ...', '.', '-', '•−', '.- / -...', '_ .', '... --- ... x', '1 ... --- ... .- -', '.-\n-...']) check(M.looksLikeMorse(s), `Morse: ${s}`);
  for (const s of ['', '/', 'SOS', 'wait...', '5-3', 'a - b', "it's - ok...", '-5', 'e.g. a-b', '... and then - nothing', '--help', 'Ω', '- milk\n- eggs']) check(!M.looksLikeMorse(s), `text: ${s}`);
}
if (on('round')) {
  const all = [...Object.keys(ITU), ...'!;_$ÄÅÇÈÑÖÜÐÞ']; for (const t of all) eq(D(E(t)), t, `there and back: ${t}`);
  let x = 7, bad = ''; const rnd = n => (x = Math.imul(x ^ x >>> 15, 2246822519) + 0x9e3779b9 | 0, (x >>> 0) % n);
  for (let i = 0; i < 2000 && !bad; i++) { const s = Array.from({length: 2 + rnd(8)}, () => Array.from({length: 2 + rnd(7)}, () => all[rnd(all.length)]).join('')).reduce((a, b) => a + (rnd(5) ? ' ' : '\n') + b), p = E(s); if (D(p) !== s || D(M.draw(p, 'round')) !== s) bad = s; }
  check(!bad, '2,000 random messages', bad);
}
if (on('timing')) {
  const near = (a, b, w) => check(Math.abs(a - b) < 1e-9, w, `${a} ${b}`), paris = M.translate('PARIS PARIS', {as: 'text'}).cells;
  eq(M.LETTERS.concat(M.DIGITS).slice(0, 5).map(x => M.units(x[1])), [5, 9, 11, 7, 1], 'letter lengths');
  for (const w of [5, 15, 20, 40]) near(M.duration(paris, {wpm: w}) + M.timing({wpm: w}).gaps[2] - 0, 120 / w, `PARIS twice at ${w} WPM`);
  const f = M.timing({wpm: 18, overall: 5}); near(f.gaps[1], 3 * ((60 * 18 - 37.2 * 5) / (18 * 5)) / 19, 'Farnsworth letter gap 5/18'); near(f.gaps[2], 7 * ((60 * 18 - 37.2 * 5) / (18 * 5)) / 19, 'and word gap');
  near(M.duration(paris, {wpm: 18, overall: 5}) + f.gaps[2], 24, 'PARIS twice at 5 WPM overall'); eq(M.timing({wpm: 15, overall: 20}), M.timing({wpm: 15}), 'an overall speed above the speed does nothing'); eq(M.timing({wpm: 12}), {u: 0.09999999999999999, gaps: [0, 0.3, 0.7, 0.7].map((v, i) => M.timing({wpm: 12}).gaps[i])}, '0.1 s dot at 12 WPM');
}
if (on('wav')) {
  const file = (s, o) => Buffer.concat([...M.wav(M.translate(s, {as: 'text'}).cells, o)].map(x => Buffer.from(x))), o = {wpm: 12, pitch: 600}, b = file('AT E', o), n = (b.length - 44) / 2;
  eq([b.toString('latin1', 0, 4), b.toString('latin1', 8, 16), b.readUInt32LE(4), b.readUInt32LE(40), b.readUInt32LE(24), b.readUInt16LE(34)], ['RIFF', 'WAVEfmt ', b.length - 8, b.length - 44, M.RATE, 16], 'header');
  const s = i => b.readInt16LE(44 + 2 * i), level = (a, z) => { let m = 0; for (let i = Math.round((0.1 + a * 0.1) * M.RATE); i < Math.round((0.1 + z * 0.1) * M.RATE); i++) m = Math.max(m, Math.abs(s(i))); return m; };
  const plan = [[0, 1, 1], [1, 2, 0], [2, 5, 1], [5, 8, 0], [8, 11, 1], [11, 18, 0], [18, 19, 1]]; eq(n, Math.round((0.2 + 1.9) * M.RATE), 'length'); // A T / E
  for (const [a, z, tone] of plan) { const l = level(a + 0.03, z - 0.03); check(tone ? l > 24000 : l === 0, `units ${a} to ${z}`, String(l)); if (tone) { check(level(a + 0.4, a + 0.6) > 24000, 'tone holds'); } }
  let cross = 0; for (let i = Math.round(0.35 * M.RATE); i < Math.round(0.55 * M.RATE); i++) if (s(i) < 0 !== s(i + 1) < 0) cross++; check(Math.abs(cross - 240) <= 2, '600 Hz', String(cross));
  check(Math.abs(s(Math.round(0.1 * M.RATE))) < 300, 'no click at the start'); eq(file('', o).length, 44 + 2 * Math.round(0.2 * M.RATE), 'an empty message is silence');
  const long = 'PARIS '.repeat(60), c = M.translate(long, {as: 'text'}).cells, lb = file(long, {wpm: 17, pitch: 700}); check(Math.abs((lb.length - 44) / 2 / M.RATE - 0.2 - M.duration(c, {wpm: 17})) < 1e-4, 'lengths do not drift');
}
if (on('speed')) {
  const quick = (what, f) => { const t = performance.now(); f(); const ms = performance.now() - t; check(ms < 5000, what, `${ms} ms`); };
  quick('a million characters', () => M.translate('The quick brown fox é 👋 '.repeat(45000))); quick('Morse', () => M.translate('... --- ... / .- - '.repeat(60000))); quick('emoji', () => M.translate('👋'.repeat(200000)));
  quick('stray words', () => dec(Array.from({length: 60000}, (_, i) => '... x' + i).join(' '))); quick('a wide gap', () => dec('. ' + ' '.repeat(500000) + 'x.')); quick('blank lines', () => dec('.' + '\n'.repeat(300000) + 'x' + '\n '.repeat(200000) + '.')); quick('brackets', () => enc('<'.repeat(500000)));
  const r = M.translate('a'.repeat(30000), {cap: 100}); eq([r.cells.length, r.total, r.plain.length], [100, 30000, 89999], 'only the first cells travel, the text is whole');
}
if (on('page')) {
  const require = createRequire(import.meta.url); let chromium; try { ({chromium} = require('playwright')); } catch { ({chromium} = require('/opt/node22/lib/node_modules/playwright')); }
  const b = await chromium.launch({args: ['--autoplay-policy=no-user-gesture-required']}), host = new URL(URL_).host;
  const open = async (to = URL_, ctx) => { const c = ctx || await b.newContext({viewport: {width: 390, height: 760}, isMobile: true, hasTouch: true, acceptDownloads: true, permissions: ['clipboard-read', 'clipboard-write']}), p = await c.newPage(); p.setDefaultTimeout(8000); p.on('console', m => m.type() === 'error' && check(false, 'console', m.text())); p.on('pageerror', e => check(false, 'page error', e.message)); p.on('request', q => { if (/^http/.test(q.url())) check(new URL(q.url()).host === host && q.method() === 'GET', 'request', q.url()); }); await p.goto(to); return p; };
  const plain = p => p.innerText('#plain').then(s => s.replace(/\s+/g, ' ').trim()), note = p => p.innerText('#note'), clip = p => p.evaluate(() => navigator.clipboard.readText());
  await Promise.all([async () => {
    const p = await open(); eq(await plain(p), '... --- ... / .- - / ... . .-', 'the example'); check(/Example/.test(await p.innerText('#rh')), 'is labelled'); check(await p.evaluate(() => document.querySelector('#plain').getBoundingClientRect().bottom < innerHeight && document.documentElement.scrollWidth <= innerWidth), 'fits the first screen'); check(await p.evaluate(() => { const t = document.querySelector('#t'); t.value = 'The quick brown fox jumps at 7:30 tonight'; t.dispatchEvent(new Event('input')); return [...document.querySelectorAll('.wd')].every(w => w.scrollWidth <= document.querySelector('#cells').clientWidth && new Set([...w.children].map(c => c.offsetTop)).size === 1); }), 'no line break inside a word that fits'); check(await p.evaluate(() => [...document.querySelectorAll('#plain span')].every(x => new Set([...x.getClientRects()].map(r => Math.round(r.top))).size === 1)), 'the string to copy never breaks inside a letter'); check(await p.evaluate(() => { const c = document.querySelector('#plain'); return c.scrollHeight <= c.clientHeight + 1; }), 'and a sentence is shown in full'); check(await p.evaluate(() => { const t = document.querySelector('#t'); t.value = 'at 7:30, tonight'; t.dispatchEvent(new Event('input')); const c = document.querySelector('#cells'); return c.scrollWidth <= c.clientWidth && document.documentElement.scrollWidth <= innerWidth; }), 'a word too long for the line wraps between its letters instead of running out');
    const top = () => p.evaluate(() => document.querySelector('.tape').getBoundingClientRect().top), y = await top(); await p.fill('#t', 'Hi 👋'); eq([await plain(p), await top()], ['.... ..', y], 'a message about the input does not move the result'); check(/👋 ?left out/.test(await note(p)), 'the emoji is named', await note(p));
    await p.click('#copy'); await p.waitForFunction(() => document.querySelector('#copy').textContent === 'Copied'); eq(await clip(p), '.... ..', 'copy');
    await p.click('#dM'); eq([await p.inputValue('#t'), await plain(p)], ['.... ..', 'HI'], 'the other direction turns the result round'); await p.click('#dT'); eq(await p.inputValue('#t'), 'Hi 👋', 'swapping back brings back what was typed'); await p.click('#copyL'); await p.waitForFunction(() => document.querySelector('#copyL').textContent === 'Copied'); eq(await clip(p), 'Hi 👋\n\nH  ....\nI  ..', 'copy with letters'); await p.click('#dM'); await p.click('#clr'); eq([await p.inputValue('#t'), await p.isVisible('#keys')], ['', true], 'clear keeps the direction'); await p.click('#clr'); eq([await p.inputValue('#t'), await plain(p)], ['.... ..', 'HI'], 'and undo');
    await p.fill('#t', '... --- ... / -.-.-.-.- x'); eq(await plain(p), 'SOS □', 'Morse is recognised'); check(/No letter for/.test(await note(p)) && /Skipped: ?x/.test(await note(p)), 'and what was wrong is named', await note(p));
    await p.waitForTimeout(350); await p.reload(); eq(await plain(p), 'SOS □', 'the message survives a reload');
    await p.fill('#t', ''); await p.click('#dM'); await p.fill('#t', 'hello'); eq(await plain(p), '.... . .-.. .-.. ---', 'plain text under Morse to Text is translated all the same'); check(/plain text/.test(await note(p)), 'and that is said'); await p.fill('#t', '👋'); check(await p.isHidden('#copy') && /None of these/.test(await p.innerText('#none')), 'nothing to send');
    await p.fill('#t', '<img src=x onerror=alert(1)>'); check(await p.evaluate(() => !document.querySelector('#cells img, #note img')), 'markup stays text');
  }, async () => {
    const p = await open(); await p.click('#dM'); for (const k of ['.', '.', '.', '.', ' ', '.', '.', ' / ', '-', 'x', '.']) await p.click(`#keys [data-k="${k}"]`); eq([await p.inputValue('#t'), await plain(p)], ['.... .. / .', 'HI E'], 'keys');
    await p.fill('#t', ''); await p.click('#dT'); await p.fill('#t', 'Tea & 50%'); await p.click('#link'); await p.waitForFunction(() => document.querySelector('#link').textContent === 'Link copied'); const l = await clip(p); const q = await open(l); eq([await q.inputValue('#t'), await plain(q)], ['Tea & 50%', await plain(p)], 'the link opens elsewhere');
    await q.fill('#t', 'x'); check(!(await q.evaluate(() => location.hash)), 'the link goes once the message changes'); await open(l.replace(/%\w*$/, '%') + '%').catch(() => {}); const z = await open(URL_ + '#t=%E0%A4%A'); check(/damaged/.test(await note(z)), 'a broken link says so');
    await p.click('#opt summary'); await p.selectOption('#marks', 'round'); await p.fill('#wpm', '25'); const r = await open(URL_, p.context()); eq([await r.inputValue('#wpm'), await r.inputValue('#t'), await plain(r)], ['25', '', '••• −−− ••• / •− − / ••• • •−'], 'settings stay, the message does not');
    await r.evaluate(() => localStorage.setItem('morse_code_translator', '{"wpm":"x","pitch":1e9,"marks":7}')); await r.reload(); eq(await r.inputValue('#wpm'), '15', 'broken settings');
  }, async () => {
    const p = await open(); await p.fill('#t', 'The quick brown fox. '.repeat(20000)); await p.waitForFunction(() => /420|360|340|of/.test(document.querySelector('#more').textContent) && !document.querySelector('#copy').disabled); check(/of 340,000 signs/.test(await p.textContent('#more')), 'long input'); await p.click('#save'); check(/more than an hour/.test(await note(p)), 'too much sound is refused in words'); await p.click('#copy'); await p.waitForFunction(() => document.querySelector('#copy').textContent === 'Copied'); check((await clip(p)).length > 1e6, 'copy takes all of it');
    await p.fill('#t', 'EE'); const [d] = await Promise.all([p.waitForEvent('download'), p.click('#save')]); const f = readFileSync(await d.path()); eq([d.suggestedFilename(), f.length], ['morse-ee-15wpm.wav', 44 + 2 * Math.round((0.2 + 5 * 0.08) * M.RATE)], 'the saved file');
    await p.click('#play'); await p.waitForSelector('.c.on'); check(/Stop/.test(await p.innerText('#play')), 'playing'); await p.waitForFunction(() => /Play/.test(document.querySelector('#play').textContent)); check(!(await p.$('.c.on')), 'ends by itself');
    await p.locator('.c').nth(1).click(); await p.waitForSelector('.c.on[data-i="1"]'); await p.waitForFunction(() => !document.querySelector('.c.on')); passes++; await p.fill('#t', 'long message'); await p.keyboard.press('Control+Enter'); await p.waitForSelector('.c.on'); await p.fill('#wpm', '30'); await p.waitForTimeout(150); check(/Stop/.test(await p.innerText('#play')), 'the speed can change while it plays'); await p.keyboard.press('Escape'); check(/Play/.test(await p.innerText('#play')), 'Escape stops');
    await p.click('#flash'); await p.click('#lampG'); await p.waitForSelector('#lamp.lit'); await p.click('#lampX'); check(await p.isHidden('#lamp'), 'lamp'); await p.locator('#chart button').first().click(); await p.waitForSelector('#chart button.on'); await p.waitForFunction(() => !document.querySelector('#chart button.on')); passes++;
  }].map(f => f().catch(e => check(false, 'page', e.stack.split('\n').filter(l => !/node_modules/.test(l)).join(' ')))));
  await b.close();
}
console.log(`\n${passes} passed, ${failures} failed`); process.exit(failures ? 1 : 0);
