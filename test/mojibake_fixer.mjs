#!/usr/bin/env node
// Test suite for tools/mojibake_fixer.html (Mojibake Fixer: fix garbled text such as Ã© and â€™).
//
// The page promises that garbled text comes back as it was written, that text which was never garbled is left alone,
// and that it says honestly what it guessed and what was already lost. The repair lives in the page's DOM-free
// <script id="core"> block, which this suite runs in Node's vm. What checks each promise:
//   tables   the eleven code pages agree byte for byte with the WHATWG decoders in TextDecoder; where WHATWG leaves a
//            byte undefined, the table keeps it as the code point of the same number ("sloppy", as ftfy does)
//   legit    85 texts that must come back unchanged: plain prose in 20 languages, and the shapes that fool fixers
//            (NESTLÉ®, 5×£35, √π, ┌──┐ box drawing, ¿Qué?, ÀÉÎÕÜ, Мы, Ελλάδα, emoji, NBSP, “quotes”)
//   bridge   583 texts saved as UTF-8 and read with one of 11 code pages, made with CPython's codecs
//   double   159 texts garbled twice (UTF-8 → cp1252 → UTF-8 → cp1252 and its relatives)
//   remap    41 texts written in one 8-bit code page and read in another (Ïðèâåò → Привет), and 6 C1 cases
//   ftfy     161 cases from ftfy's own test file (Apache-2.0), with the outputs where this tool reads differently frozen
//   segs     what the page draws from: every repair keeps its source, so the source pieces join to the input exactly
//   lossy    bytes lost before the text arrived: guessed punctuation, a gap with candidate letters, � and Sloven?ina
//   bytes    files: BOMs, UTF-16, strict UTF-8, single-byte files picked by the cleanest reading, PDF, ZIP and binary
//   edge     empty, whitespace, CRLF, astral, lone surrogates, NUL, a megabyte in under 5 s, force and alternatives
//   page     (Chromium, needs `npx http-server -p 8099`) the real page on a phone: the example repaired on arrival,
//            live typing, a lost letter filled, another reading forced, a file in another code page, a PDF refused
//            without losing the text, the worker with progress and cancel, undo after Clear, the text kept over a
//            reload, no console errors and no request leaving the site
//
// The vectors are made by util/mojibake_fixer/make_vectors.py (needs ftfy's tests/test_cases.json for the ftfy part):
//   python util/mojibake_fixer/make_vectors.py test/mojibake_fixer.vectors.json path/to/test_cases.json
// Known misses are listed below and checked too, so a change that fixes one or breaks another shows up.
//
//   npm run test:mojibake                       # or: node test/mojibake_fixer.mjs
//   node test/mojibake_fixer.mjs bridge double  # named suites only
//   node test/mojibake_fixer.mjs --core=core.js # a core outside the page

import {readFileSync} from 'fs';
import {fileURLToPath} from 'url';
import {dirname, join} from 'path';
import {createRequire} from 'module';
import vm from 'vm';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
const ALL = ['tables', 'legit', 'bridge', 'double', 'remap', 'ftfy', 'segs', 'lossy', 'bytes', 'edge', 'page'];
const picked = process.argv.slice(2).filter(a => !a.startsWith('--'));
const suites = picked.length ? picked : ALL;
const arg = name => (process.argv.find(a => a.startsWith(`--${name}=`)) || '').slice(name.length + 3);
const PAGE = arg('page') || join(ROOT, 'tools', 'mojibake_fixer.html');
const URL_BASE = arg('url') || 'http://localhost:8099/tools/mojibake_fixer.html';

let failures = 0, passes = 0;
const check = (ok, what, detail) => { if (ok) passes++; else { failures++; console.log(`  FAIL  ${what}${detail !== undefined ? '\n          ' + detail : ''}`); } };
const J = v => JSON.stringify(v);
const eq = (got, want, what) => check(J(got) === J(want), what, `got ${J(got)}, want ${J(want)}`);
const section = name => console.log(`\n=== ${name} ===`);

const html = readFileSync(PAGE, 'utf8');
const src = arg('core') ? readFileSync(arg('core'), 'utf8') : html.match(/<script id="core">([\s\S]*?)<\/script>/)[1];
const ctx = {module: {exports: {}}, TextDecoder};
vm.runInNewContext(src, ctx);
const M = ctx.module.exports;
const V = JSON.parse(readFileSync(join(HERE, 'mojibake_fixer.vectors.json'), 'utf8'));
const fixed = s => M.fix(s).text;

// Vectors this tool does not get, by design or for want of evidence. 'same' = left unchanged (safe); anything else is
// what it gives instead. A short text in cp866 or cp437 has few tell-tale pairs, and Polish read through cp1250 →
// cp1252 has no symbol that betrays it, so leaving those alone is the right call; iso8859_2 Spanish reads ñ as ů and
// the two are equally clean.
const KNOWN_MISSES = {
  'bridge cp866 en #2': 'same', 'bridge cp437 lt #1': 'same', 'bridge cp437 math #1': 'same', 'bridge cp866 math #1': 'same',
  'bridge iso8859_2 es #2': 'other', 'bridge cp866 pl #1': 'other',
  'remap cp1250>cp1252 pl #2': 'same', 'remap cp1250>cp1252 cs #2': 'same',
  // A pangram is made of rare letters on purpose, so read through KOI8-R it is no less likely Russian than it is.
  'remap koi8_r>cp1251 ru #5': 'same',
};
// A vector's name: its kind, code page and language, and its place among those (#1, #2...).
const vkey = (kind, v, seen) => { const k = `${kind} ${v.enc || (v.from ? v.from + '>' + v.to : '')} ${v.lang}`.replace(/\s+/g, ' '); seen[k] = (seen[k] || 0) + 1; return `${k} #${seen[k]}`; };

function runVectors(kind) {
  let ok = 0;
  const seen = {};
  for (const v of V[kind]) {
    const got = fixed(v.in), key = vkey(kind, v, seen), known = KNOWN_MISSES[key];
    if (got === v.want) { ok++; check(!known, `${key}: now repaired; take it off KNOWN_MISSES`); continue; }
    if (known === 'same') check(got === v.in, `${key}: known miss, should be left unchanged`, J(got));
    else if (known === 'other') check(true);
    else check(false, `${key}`, `in   ${J(v.in)}\n          got  ${J(got)}\n          want ${J(v.want)}`);
  }
  console.log(`  ${ok}/${V[kind].length} repaired exactly`);
}

// ---------------------------------------------------------------------------------------------------------------------
if (suites.includes('tables')) {
  section('tables');
  const WHATWG = {cp1252: 'windows-1252', cp1250: 'windows-1250', cp1251: 'windows-1251', cp1253: 'windows-1253',
    cp1254: 'windows-1254', cp1257: 'windows-1257', iso8859_2: 'iso-8859-2', mac_roman: 'macintosh', koi8_r: 'koi8-r', cp866: 'ibm866'};
  for (const [k, w] of Object.entries(WHATWG)) {
    const d = new TextDecoder(w), bad = [];
    for (let b = 0x80; b < 0x100; b++) {
      const x = d.decode(new Uint8Array([b])), y = M.TABLES[k][b - 0x80];
      if (x !== y && !(x === '\ufffd' && y.codePointAt(0) === b)) bad.push(b.toString(16));
    }
    check(bad.length === 0, `${k} matches TextDecoder('${w}')`, bad.join(' '));
  }
  // cp437 is not in WHATWG: spot checks from IBM's published chart.
  const t437 = M.TABLES.cp437;
  eq([0x80, 0x81, 0x9b, 0xa4, 0xb0, 0xc4, 0xc9, 0xdb, 0xe1, 0xe3, 0xf8, 0xfb, 0xff].map(b => t437[b - 0x80]).join(''),
    'Çü¢ñ░─╔█ßπ°√\u00a0', 'cp437 spot checks');
  for (const k of Object.keys(M.TABLES)) check(new Set(M.TABLES[k]).size === 128, `${k} has 128 distinct characters`);
}

if (suites.includes('legit')) {
  section('legit');
  let ok = 0;
  for (const t of V.legit) { const got = fixed(t); if (got === t) ok++; check(got === t, `left alone: ${J(t).slice(0, 80)}`, J(got)); }
  console.log(`  ${ok}/${V.legit.length} unchanged`);
}

if (suites.includes('bridge')) { section('bridge'); runVectors('bridge'); }
if (suites.includes('double')) { section('double'); runVectors('double'); }
if (suites.includes('remap')) { section('remap'); runVectors('remap'); runVectors('c1'); }

// ftfy's cases where this tool's answer differs, with that answer. Most are ftfy's own known failures or CESU-8 (not
// supported here); the rest are deliberate: a lost byte before ” becomes a guessed ”, and curly quotes stay curly.
const FTFY_DIFFERS = {
  "CESU-8 / Windows-1252 emoji":
    "Hi guys н ЅнёЌ",
  "CESU-8 / Latin-1 emoji":
    "hihi RT username: ☺í ½í¸˜",
  "Science! Mid-word Greek letter gets fixed correctly":
    "Humanized HLA-DR4.RagKO.IL2RÎ³cKO.NOD (DRAG) mice sustain the complex vertebrate life cycle of Plasmodium falciparum malaria.",
  "For goodness' sake. We can come close to fixing this, but fail in the last step":
    "ItÃ?¢â?¬â?¢s classic. ItÃ?¢â?¬â?¢s epic. ItÃ?¢â?¬â?¢s ELIZABETH BENNET for goodnessÃ?¢â?¬â?¢ sake!",
  "UTF-8 / sloppy Windows-1250 mixup in English":
    "It was named „scars´ stones“ after the rock-climbers who got hurt while climbing on it.",
  "Lossy decoding can have plain ASCII question marks, as well":
    "The ICR has been upgraded to “bb+”? from “bb”?",
  "CESU-8 / Latin-1 mixup over several emoji":
    "I just figured out how to tweet emojis! ⚽í ½í¸€í ½í¸í ½í¸‚í ½í¸†í ½í¸Ží ½í¸Ží ½í¸Ží ½í¸Ž",
  "An absolutely hopeless garble":
    "㆒� 㢀™ãƒæ’ã‚â¢ãƒâ¢㢀å¡ã‚â¬ヂã‚â",
  "Sort of negative: this inconsistent mojibake could be Latin-1 or MacRoman, and it was meant to be Latin-1, but it's safest to not decode it as either":
    "Bremer/Mccoy – Dråber",
  "A complex, lossy pile-up of mojibake in Portuguese":
    "â € � Regulamento: â € âš � As pessoas que marcarem nos comentários perfis empresariais e/ou de marcas, personalidades ou fake serão desclassificadas. âš � Podem participar pessoas residentes em Petrolina/PE ou Juazeiro/BA, desde que se comprometam a retirar o prêmio em nosso endereço. Funcionários estão vetados. âš � Serão válidos os comentários postados até 16h, do dia 31/03/2018. E o resultado será divulgado até às 19h do mesmo dia em uma nova publicação em nosso instagram. â € Boa sorte!!! 😀�",
  "Misleading mix-up in Spanish":
    "tiene demora y está “próximo a resolverse”",
  "A-with-grave in Vietnamese":
    "Xem clip hà i, phim hà i mới hay nhất",
  "Latin-1 / MacRoman mixup in Spanish":
    "Deja dos heridos hundimiento de barco tur’stico en Acapulco.",
  "subtle UTF-8 / codepage 437 mixup in Spanish":
    "┬┐que diferencia hay?",
  "Latin-1 / MacRoman mixup in Spanish, 2 characters":
    "Habitantes de Coatl‡n conf’an en proyecto de edil electo independiente",
  "Synthetic: lossy decoding in sloppy-windows-1252":
    "“lossy decoding”",
};

if (suites.includes('ftfy')) {
  section('ftfy');
  let agree = 0;
  for (const x of V.ftfy) {
    const got = fixed(x.in);
    if (got === x.want) { agree++; check(!(x.label in FTFY_DIFFERS), `${x.label}: now agrees with ftfy; take it off FTFY_DIFFERS`); continue; }
    if (x.label in FTFY_DIFFERS) eq(got, FTFY_DIFFERS[x.label], `${x.label} (known difference)`);
    else check(false, x.label, `in   ${J(x.in)}\n          got  ${J(got)}\n          want ${J(x.want)}`);
  }
  console.log(`  ${agree}/${V.ftfy.length} agree with ftfy`);
}

if (suites.includes('segs')) {
  section('segs');
  let bad = 0, n = 0;
  const all = [...V.legit, ...['bridge', 'double', 'remap', 'c1', 'ftfy'].flatMap(k => V[k].map(v => v.in))];
  for (const t of all) {
    const r = M.fix(t); n++;
    const s = r.segs.map(x => x.src).join(''), o = r.segs.map(x => x.t).join('');
    if (s !== t || o !== r.text) { bad++; if (bad < 4) console.log('   ', J(t).slice(0, 90)); }
    if (r.segs.some(x => !['keep', 'fix', 'guess', 'lost'].includes(x.k))) bad++;
  }
  check(bad === 0, `pieces join to the input and the output on ${n} texts`, `${bad} do not`);
  const r = M.fix('Hi ZoÃ«, rÃ©sumÃ©');
  eq(r.segs.filter(s => s.k === 'fix').map(s => [s.src, s.t]), [['Ã«', 'ë'], ['Ã©', 'é'], ['Ã©', 'é']], 'each fix knows its source');
  eq(r.counts, {fix: 3, guess: 0, lost: 0, lostBefore: 0}, 'counts');
  eq(r.labels, ['UTF-8 read as Windows-1252 (Latin-1)'], 'the method is named');
}

if (suites.includes('lossy')) {
  section('lossy');
  const g = t => M.fix(t);
  // The UTF-8 for ” is E2 80 9D; cp1252 has no 9D, so it often arrives as "â€" and the third byte is gone.
  let r = g('He said â€œhelloâ€ and left.');
  eq(r.text, 'He said “hello” and left.', 'â€ before a space becomes a guessed ”');
  eq(r.counts.guess, 1, '…and is counted as a guess');
  r = g('â€œquoteâ€');
  eq(r.text, '“quote”', 'â€ at the end');
  // A lead byte whose follower was lost: a gap with the letters it could have been.
  r = g('SlovenÄ\ufffdina a ÄŒeÅ¡tina');
  eq(r.text, 'Sloven\ufffdina a Čeština', 'the gap stays visible');
  const lost = r.segs.find(s => s.k === 'lost');
  check(lost && lost.note.includes('č'), 'the gap offers č', lost && lost.note);
  eq(r.counts.lost, 1, 'one lost');
  // NBSP (C2 A0) often turns into a plain space on the way, leaving the lead byte stranded.
  eq(fixed('Ã  bientÃ´t'), 'à bientôt', 'Ã + space is à when the rest is Latin-1 mojibake');
  eq(fixed('caf\u00c3\u00a9 \u00c2 au lait'), 'café  au lait', 'a stranded Â before a space goes');
  // Lost before the text arrived: counted, never invented.
  r = g('Sloven?ina and na\ufffdve');
  eq(r.text, 'Sloven?ina and na\ufffdve', 'nothing to repair in Sloven?ina');
  eq(r.counts.lostBefore, 2, 'but two letters are counted as lost');
  eq('don?t a?b ??? x? ?y'.match(M.LOST_RE), ['?', '?'], 'LOST_RE: ? between letters only');
}

if (suites.includes('bytes')) {
  section('bytes');
  const enc = s => new TextEncoder().encode(s);
  const cat = (...a) => Uint8Array.from(a.flatMap(x => [...x]));
  eq(M.decodeBytes(enc('café')), {text: 'café', encoding: 'UTF-8', bom: false}, 'strict UTF-8');
  eq(M.decodeBytes(cat([0xef, 0xbb, 0xbf], enc('café'))).text, 'café', 'UTF-8 BOM dropped');
  eq(M.decodeBytes(Uint8Array.from([0xff, 0xfe, 0x63, 0, 0xe9, 0])), {text: 'cé', encoding: 'UTF-16 LE', bom: true}, 'UTF-16 LE');
  eq(M.decodeBytes(Uint8Array.from([0xfe, 0xff, 0, 0x63, 0, 0xe9])).text, 'cé', 'UTF-16 BE');
  const by = (s, enc) => Uint8Array.from([...s].map(ch => { const i = M.TABLES[enc].indexOf(ch); return i < 0 ? ch.charCodeAt(0) : 0x80 + i; }));
  let d = M.decodeBytes(by('Grüße aus München, schöne Grüße.', 'cp1252'));
  eq([d.text, d.converted], ['Grüße aus München, schöne Grüße.', true], 'a cp1252 file');
  d = M.decodeBytes(by('Привет, как дела? Всё хорошо, спасибо.', 'cp1251'));
  eq(d.text, 'Привет, как дела? Всё хорошо, спасибо.', 'a cp1251 file');
  d = M.decodeBytes(by('Привет, как дела? Всё хорошо, спасибо.', 'koi8_r'));
  eq(d.text, 'Привет, как дела? Всё хорошо, спасибо.', 'a KOI8-R file');
  eq(M.decodeBytes(enc('%PDF-1.7\n...')).error, 'pdf', 'PDF refused');
  eq(M.decodeBytes(Uint8Array.from([0x50, 0x4b, 3, 4, 0, 0])).error, 'zip', 'ZIP (and docx, xlsx) refused');
  eq(M.decodeBytes(Uint8Array.from({length: 400}, (_, i) => i % 7)).error, 'binary', 'binary refused');
  eq(M.decodeBytes(new Uint8Array(0)).text, '', 'an empty file');
  // A UTF-8 file that already holds mojibake decodes as UTF-8; the repair is the next step.
  d = M.decodeBytes(enc('rÃ©sumÃ©'));
  eq([d.text, fixed(d.text)], ['rÃ©sumÃ©', 'résumé'], 'a UTF-8 file of mojibake');
}

if (suites.includes('edge')) {
  section('edge');
  for (const t of ['', ' ', '\n\n\t ', 'abc', '\r\n', 'a\u0000b', '😀👍🏽', '\ud800x\udfff', '\ufffd', '?', 'Ã', 'â€', '€', '\u00a0'])
    check(typeof fixed(t) === 'string', `does not throw on ${J(t)}`);
  for (const t of ['', ' ', 'plain ASCII text.', '😀👍🏽🇩🇪', '\ud800x\udfff', 'a\u0000b', 'Ã', '€100'])
    eq(fixed(t), t, `${J(t)} unchanged`);
  eq(fixed('Ã©t\u00c3\u00a9\r\nnext line Ã¼ber'), 'été\r\nnext line über', 'CRLF kept');
  eq(fixed('ï»¿rÃ©sumÃ©'), 'résumé', 'a garbled byte-order mark (ï»¿) is dropped');
  eq(fixed('ðŸ˜€ ðŸ‘ðŸ‡©ðŸ‡ª'.slice(0, 4)), '😀', 'astral: an emoji');
  // A megabyte: the steps are found on a sample and applied to everything.
  const big = 'Ich habe die Datei geÃ¶ffnet, aber die Umlaute sind kaputt: Ã¤ Ã¶ Ã¼ ÃŸ. Das ist Ã¤rgerlich.\n'.repeat(11000);
  const t0 = Date.now(), r = M.fix(big), ms = Date.now() - t0;
  eq(r.text, 'Ich habe die Datei geöffnet, aber die Umlaute sind kaputt: ä ö ü ß. Das ist ärgerlich.\n'.repeat(11000), 'a megabyte is repaired');
  check(ms < 5000, `a megabyte in under 5 s (${ms} ms)`);
  check(r.sampled, 'the megabyte was worked out on a sample');
  let prog = 0; M.fix(big.slice(0, 200000), {onProgress: p => { prog = Math.max(prog, p); }});
  check(prog > 0.5, 'progress is reported', prog);
  // Another reading on request: the alternatives are complete readings, and force picks one.
  const ru = 'Ïðèâåò, êàê äåëà? Âñ¸ õîðîøî, ñïàñèáî.';
  const auto = M.fix(ru);
  eq(auto.text, 'Привет, как дела? Всё хорошо, спасибо.', 'cp1251 read as cp1252');
  // Cyrillic read as cp1252 holds byte runs Mac Roman can read as UTF-8 (Âñò → 喘); the code-page swap must still win.
  eq(fixed('Ïðèâåò! Âñòðå÷à ïåðåíåñåíà íà ïÿòíèöó, â 15:00. Ïîæàëóéñòà, ïîäòâåðäèòå.'),
    'Привет! Встреча перенесена на пятницу, в 15:00. Пожалуйста, подтвердите.', 'a Russian message read as cp1252, not via Mac Roman');
  // KOI8-R and Windows-1251 each turn the other's text into clean-looking Cyrillic; letter frequencies decide.
  eq(fixed('оПХБЕР! бЯРПЕВЮ ОЕПЕМЕЯЕМЮ МЮ ОЪРМХЖС, Б 15:00.'), 'Привет! Встреча перенесена на пятницу, в 15:00.', 'cp1251 read as KOI8-R, not the reverse');
  const amb = M.fix('ÐŸÑ€Ð¸Ð²ÐµÑ‚');
  eq(amb.text, 'Привет', 'Cyrillic UTF-8 read as cp1252');
  const tryKey = amb.alternatives.length ? amb.alternatives[0].key : null;
  if (tryKey) {
    const f = M.fix('ÐŸÑ€Ð¸Ð²ÐµÑ‚', {force: tryKey});
    check(f.forced && M.stepKey(f.steps[0]) === tryKey, 'a forced reading is the first step', J(f.steps));
  }
  const none = M.fix('Just ASCII.');
  eq([none.steps.length, none.before, none.after], [0, 0, 0], 'clean text: no steps, no badness');
}

// ---------------------------------------------------------------------------------------------------------------------
if (suites.includes('page')) {
  section('page');
  let chromium = null;
  try { chromium = createRequire(import.meta.url)('playwright').chromium; } catch (e) { /* not installed */ }
  let up = false;
  try { up = (await fetch(URL_BASE)).ok; } catch (e) { up = false; }
  if (!chromium || !up) console.log(`  skipped: ${!chromium ? 'Playwright not found' : 'no server at ' + URL_BASE + ' (npx http-server -p 8099)'}`);
  else await pageSuite(chromium);
}

async function pageSuite(chromium) {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({viewport: {width: 390, height: 844}, hasTouch: true, permissions: ['clipboard-read', 'clipboard-write']});
  const page = await ctx.newPage();
  const problems = [], offsite = [];
  page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') problems.push(m.text()); });
  page.on('pageerror', e => problems.push(e.message));
  page.on('request', r => { const u = new URL(r.url()); if (!['localhost', '127.0.0.1'].includes(u.hostname) && !u.protocol.startsWith('blob') && !u.protocol.startsWith('data')) offsite.push(r.url()); });
  const outText = () => page.$eval('#out', e => e.textContent);
  const verdict = () => page.$eval('#verdict', e => e.textContent.replace(/\s+/g, ' ').trim());
  const type = async t => { await page.fill('#in', t); await page.waitForTimeout(150); };

  await page.goto(URL_BASE);
  await page.waitForSelector('#out .fx, #out [data-s]');
  const o = await outText();
  check(o.includes('Hi Zoë') && o.includes('résumé') && o.includes('Пётр Иванов') && o.includes('😀'), 'the example is repaired on arrival', o.slice(0, 120));
  check(/Repaired \d+ characters/.test(await verdict()), 'the verdict counts the repairs', await verdict());
  const box = await page.$eval('#out', e => e.getBoundingClientRect().top);
  check(box < 844, 'the result starts above the fold on a phone', box);
  eq(await page.evaluate(() => document.documentElement.scrollWidth), 390, 'nothing wider than the phone on arrival');

  // The first tap on the example selects it, so a paste replaces it without Clear.
  await page.tap('#in');
  await page.waitForTimeout(50);
  eq(await page.evaluate(() => { const e = document.getElementById('in'); return e.selectionEnd - e.selectionStart === e.value.length; }), true, 'a tap on the example selects all of it');
  await page.keyboard.insertText('naÃ¯ve');
  await page.waitForTimeout(100);
  eq(await outText(), 'naïve', 'so a paste replaces the example');
  await type('naÃ¯ve cafÃ© faÃ§ade');
  eq(await outText(), 'naïve café façade', 'live typing');
  await type('Just plain text.');
  check(/Nothing to repair/.test(await verdict()), 'clean text says so', await verdict());

  await type('SlovenÄ\ufffdina a ÄŒeÅ¡tina');
  const first = await page.$eval('[data-pick]', e => e.textContent);
  eq(first, 'č', 'the likeliest letter is offered first');
  await page.click('[data-pick]');
  eq(await outText(), 'Slovenčina a Čeština', 'a picked letter fills the gap');
  await page.click('#copy');
  await page.waitForTimeout(100);
  eq(await page.evaluate(() => navigator.clipboard.readText()), 'Slovenčina a Čeština', 'Copy takes the filled text');

  // The result can be corrected by hand, and Copy takes the correction.
  await page.click('#out');
  await page.keyboard.press('Control+End');
  await page.keyboard.type('!');
  await page.click('#copy');
  await page.waitForTimeout(100);
  eq(await page.evaluate(() => navigator.clipboard.readText()), 'Slovenčina a Čeština!', 'an edit in the result is what Copy takes');

  await type('Special thanks to ZÃ¡hradnÃ­ctvo Ä\ufffdervenÃ½ for the â€œbest coffeeâ€ in town.');
  eq(await page.$eval('[data-pick]', e => e.textContent), 'č', 'č before ā and ď when the text gives no hint');
  check(/coffee” — guessed: the byte after it went missing/.test(await verdict()), 'the guess is shown where it is', await verdict());
  eq(await page.$$eval('[data-pick]', b => b.map(e => e.textContent).join('')), 'čďāĐĝ', 'every letter the lost byte allows is offered');
  check(/A capital Č would have arrived as ÄŒ, so it is not Č/.test(await verdict()), 'it says why Č is not offered', await verdict());
  eq(await page.evaluate(() => document.documentElement.scrollWidth), 390, 'nothing wider than the phone with the gap picker open');

  await type('ÐŸÑ€Ð¸Ð²ÐµÑ‚, Ð¼Ð¸Ñ€');
  eq(await outText(), 'Привет, мир', 'Cyrillic repaired');
  const alt = await page.$('#altd summary');
  if (alt) {
    await alt.click();
    const want = await page.$eval('[data-force] span', e => e.textContent);
    await page.click('[data-force]');
    await page.waitForTimeout(100);
    check((await outText()).replace(/\s+/g, ' ').startsWith(want.replace(/…$/, '').trim().slice(0, 6)), 'another reading can be forced', await outText());
    await page.click('#auto');
    eq(await outText(), 'Привет, мир', 'and undone');
  }

  // Reload keeps the text (in this tab only).
  await page.reload();
  await page.waitForTimeout(200);
  eq(await page.inputValue('#in'), 'ÐŸÑ€Ð¸Ð²ÐµÑ‚, Ð¼Ð¸Ñ€', 'the text is kept over a reload');

  // Clear, then undo brings it back.
  await page.click('#clear');
  eq(await page.inputValue('#in'), '', 'Clear empties the box');
  await page.keyboard.press('Control+z');
  await page.waitForTimeout(150);
  eq(await page.inputValue('#in'), 'ÐŸÑ€Ð¸Ð²ÐµÑ‚, Ð¼Ð¸Ñ€', 'Ctrl+Z brings it back');

  // Files.
  const cp1252 = Buffer.from([...'Grüße aus München'].map(c => c.charCodeAt(0)));
  await page.setInputFiles('#file', {name: 'old.csv', mimeType: 'text/csv', buffer: cp1252});
  await page.waitForTimeout(250);
  eq(await page.inputValue('#in'), 'Grüße aus München', 'a cp1252 file is read as cp1252');
  check(await page.isVisible('#bomwrap'), 'a CSV offers the BOM for Excel');
  await page.setInputFiles('#file', {name: 'mails.txt', mimeType: 'text/plain', buffer: Buffer.from('Ich habe die Datei geÃ¶ffnet')});
  await page.waitForTimeout(250);
  eq(await outText(), 'Ich habe die Datei geöffnet', 'a UTF-8 file of mojibake is repaired');
  await page.setInputFiles('#file', {name: 'report.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 ....')});
  await page.waitForTimeout(150);
  check(/PDF/.test(await verdict()), 'a PDF is refused next to the result', await verdict());
  eq(await page.inputValue('#in'), 'Ich habe die Datei geÃ¶ffnet', 'the text survives the refused file');
  check(await page.$eval('#copy', e => e.disabled), 'Copy is off while the file error stands');
  await page.click('#fileerrx');
  check(!(await page.$eval('#copy', e => e.disabled)), 'dismissing the error brings the result back');

  // Big input goes to a worker, with progress and cancel.
  const big = 'Ich habe die Datei geÃ¶ffnet, aber die Umlaute sind kaputt: Ã¤ Ã¶ Ã¼ ÃŸ.\n'.repeat(20000);
  await page.evaluate(t => { const e = document.getElementById('in'); e.value = t; e.dispatchEvent(new Event('input')); }, big);
  await page.waitForSelector('#cancel', {timeout: 3000});
  check(true, 'a big text shows Repairing… with Cancel');
  await page.click('#cancel');
  check(/Stopped/.test(await verdict()), 'Cancel stops it', await verdict());
  await page.evaluate(() => document.getElementById('in').dispatchEvent(new Event('input')));
  await page.waitForFunction(() => /Repaired/.test(document.getElementById('verdict').textContent), null, {timeout: 20000});
  const head = (await outText()).slice(0, 90);
  check(head.startsWith('Ich habe die Datei geöffnet, aber die Umlaute sind kaputt: ä ö ü ß.'), 'the worker repairs it', head);

  eq(problems, [], 'no console errors or warnings');
  eq(offsite, [], 'no request leaves the site');
  await browser.close();
}

console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
