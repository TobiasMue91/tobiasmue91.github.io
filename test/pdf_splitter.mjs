#!/usr/bin/env node
// Test suite for tools/pdf_splitter.html (PDF Splitter).
//
// Runs the page's DOM-free <script id="core"> block in Node. A splitter promises that every file it
// hands back holds exactly the pages the screen showed for it, in that order, untouched, and that
// what a person types ("1-4, 5-", "every 2 pages", "in half", "1–3" with Word's dash) means what
// they mean. The split suite builds a source PDF whose every page has its own size and rotation,
// splits it with pdf-lib (the library the page loads) and reads every output back page by page.
//
//   npm i --no-save pdf-lib@1.17.1   # once, for the inspect and split suites
//   node test/pdf_splitter.mjs              # everything
//   node test/pdf_splitter.mjs parts        # named suites only
//
// Suites: sniff, ranges, parts, cuts, names, inspect, split.

import {readFileSync} from 'fs';
import {fileURLToPath} from 'url';
import {dirname, join} from 'path';
import {createRequire} from 'module';

const HERE = dirname(fileURLToPath(import.meta.url));
const PAGE = process.env.SPLITTER_PAGE || join(HERE, '..', 'tools', 'pdf_splitter.html');
const ALL = ['sniff', 'ranges', 'parts', 'cuts', 'names', 'inspect', 'split'];
const picked = process.argv.slice(2).filter(a => !a.startsWith('--'));
const suites = picked.length ? picked : ALL;

let failures = 0, passes = 0;
const check = (ok, what, detail) => { if (ok) passes++; else { failures++; console.log(`  FAIL  ${what}${detail ? '\n          ' + detail : ''}`); } };
const eq = (got, want, what) => { const g = JSON.stringify(got), w = JSON.stringify(want); check(g === w, what, `got ${g}, want ${w}`); };
const section = name => console.log(`\n=== ${name} ===`);

const html = readFileSync(PAGE, 'utf8');
const src = html.match(/<script id="core">([\s\S]*?)<\/script>/)[1];
const module_ = {exports: {}};
globalThis.PdfPages = createRequire(import.meta.url)('../pdfpages.js');   // the page loads it beside its core
new Function('module', src)(module_);
const C = module_.exports;

let PDFLib = null;
for (const base of [join(HERE, '..'), process.env.PDFLIB_DIR || '/tmp/claude-0/deps']) {
  try { PDFLib = createRequire(join(base, 'x.js'))('pdf-lib'); break; } catch (e) {}
}

const enc = s => new TextEncoder().encode(s);
const pages = (t, n) => { const r = C.parseRange(t, n); return r.ok ? r.pages.map(p => p + 1) : 'ERR'; };
const parts = (t, n) => { const r = C.parseParts(t, n); return r.ok ? r.parts.map(p => p.map(x => x + 1)) : 'ERR'; };
const err = (f, t, n) => { const r = f(t, n); return r.ok ? '(ok)' : r.error; };
const z = a => a.map(x => x - 1), Z = ps => ps.map(z), one = ps => ps.map(p => p.map(x => x + 1));

if (suites.includes('sniff')) {
  section('sniff');
  check(C.isPdf(enc('%PDF-1.7\n...')), 'plain header');
  check(C.isPdf(enc('\xEF\xBB\xBF  junk\r\n%PDF-1.4')), 'leading junk within 1024 bytes');
  check(!C.isPdf(enc(' '.repeat(1100) + '%PDF-1.4')), 'header past 1024 bytes');
  check(!C.isPdf(enc('')), 'empty file');
  check(!C.isPdf(enc('%PDF')), 'truncated header');
  check(!C.isPdf(enc('%pdf-1.4')), 'lower case');
  eq(C.sniff(new Uint8Array([0x89, 0x50, 0x4E, 0x47])), 'a PNG image', 'PNG named');
  eq(C.sniff(new Uint8Array([0xFF, 0xD8, 0xFF])), 'a JPEG image', 'JPEG named');
  eq(C.sniff(enc('PK\x03\x04')), 'a ZIP or Office document', 'DOCX/ZIP named');
  eq(C.sniff(enc('<html>')), 'a web page or XML file', 'HTML named');
  eq(C.sniff(new Uint8Array()), 'an empty file', 'empty named');
}

if (suites.includes('ranges')) {
  section('ranges (extract)');
  eq(pages('1-3', 10), [1, 2, 3], '1-3');
  eq(pages('1,3,5', 10), [1, 3, 5], '1,3,5');
  eq(pages(' 1 - 3 ,  5 ', 10), [1, 2, 3, 5], 'stray spaces');
  eq(pages('8-', 10), [8, 9, 10], 'open end');
  eq(pages('-3', 10), [1, 2, 3], 'open start');
  eq(pages('5-2', 10), [5, 4, 3, 2], 'descending run reverses');
  eq(pages('3,1', 10), [3, 1], 'order as written');
  eq(pages('2,2', 10), [2, 2], 'a page twice stays twice');
  eq(pages('1–3', 5), [1, 2, 3], 'en dash');
  eq(pages('1—3', 5), [1, 2, 3], 'em dash');
  eq(pages('１－３', 5), [1, 2, 3], 'fullwidth');
  eq(pages('2 to 4', 5), [2, 3, 4], '"to"');
  eq(pages('2-last', 4), [2, 3, 4], 'last');
  eq(pages('Pages 2-3', 4), [2, 3], '"Pages" prefix');
  eq(pages('p. 2', 4), [2], '"p." prefix');
  eq(pages('pp. 3–5 and 9', 10), [3, 4, 5, 9], 'what an email says: pp., en dash, "and"');
  eq(pages('2 & 4', 5), [2, 4], '"&"');
  eq(pages('all except 3', 5), [1, 2, 4, 5], 'all except');
  eq(pages('1-10 without 5, 6', 10), [1, 2, 3, 4, 7, 8, 9, 10], 'without a list');
  eq(pages('alle außer 2', 3), 'ERR', 'German words beyond "außer" are not guessed');
  eq(pages('außer 2', 3), [1, 3], 'German "außer"');
  eq(pages('1+3', 4), [1, 3], '"+" from the split grammar');
  eq(pages('all', 3), [1, 2, 3], 'all');
  eq(pages('1;2', 3), [1, 2], 'semicolon');
  eq(pages('1', 1), [1], 'one-page PDF');
  eq(pages('odd', 5), [1, 3, 5], 'odd');
  eq(pages('even', 5), [2, 4], 'even');
  eq(pages('even', 1), 'ERR', 'even of a one-page PDF');
  eq(pages('', 4), 'ERR', 'empty asks for pages');
  check(C.parseRange('   ', 4).empty, 'whitespace is empty, not an error');
  eq(pages('0', 10), 'ERR', '0');
  eq(pages('11', 10), 'ERR', 'past the end');
  eq(pages('abc', 10), 'ERR', 'words');
  eq(pages('-', 10), 'ERR', 'lone dash');
  eq(pages('1.5', 10), 'ERR', 'decimal');
  eq(pages('1,5', 10), [1, 5], 'a decimal comma is a list, as people mean it here');
  eq(err(C.parseRange, '11', 10), 'There’s no page 11. This PDF has 10 pages; try 1-3, 5.', 'error names page, count, example');
  eq(err(C.parseRange, '2, 9-12', 10), 'There’s no page 12 (in “9-12”). This PDF has 10 pages; try 2, 3-10.', 'names the item; keeps what was right');
  eq(err(C.parseRange, '0, x', 10), 'Pages start at 1, not 0; “x” isn’t a page number. This PDF has 10 pages; try 1-3, 5.', 'every bad part named');
  eq(err(C.parseRange, '3', 1), 'There’s no page 3. This PDF has 1 page; try 1.', 'singular');
}

if (suites.includes('parts')) {
  section('parts (split)');
  eq(parts('1-4, 5-8, 9-', 12), [[1, 2, 3, 4], [5, 6, 7, 8], [9, 10, 11, 12]], 'three files');
  eq(parts('1,3,5', 10), [[1], [3], [5]], 'single pages are single files');
  eq(parts('1 3 5', 10), [[1], [3], [5]], 'spaces separate files');
  eq(parts('1 - 4 , 5 - 8', 8), [[1, 2, 3, 4], [5, 6, 7, 8]], 'spaces round dashes');
  eq(parts('1-3+7, 4-6', 8), [[1, 2, 3, 7], [4, 5, 6]], '"+" joins');
  eq(parts('1-3 + 7', 8), [[1, 2, 3, 7]], '"+" with spaces');
  eq(parts('1-2 and 3-6', 8), [[1, 2], [3, 4, 5, 6]], '"and" separates files');
  eq(parts('1–4, 5–', 6), [[1, 2, 3, 4], [5, 6]], 'en dashes');
  eq(parts('every 3 pages', 10), [[1, 2, 3], [4, 5, 6], [7, 8, 9], [10]], 'every 3, short tail');
  eq(parts('Every 2', 4), [[1, 2], [3, 4]], 'every 2, caps, no unit');
  eq(parts('every 20', 7), [[1, 2, 3, 4, 5, 6, 7]], 'every N larger than the file');
  eq(parts('every page', 3), [[1], [2], [3]], 'every page');
  eq(parts('each page', 2), [[1], [2]], 'each page');
  eq(parts('every 1', 2), [[1], [2]], 'every 1');
  eq(parts('every 0', 5), 'ERR', 'every 0');
  eq(parts('in half', 5), [[1, 2, 3], [4, 5]], 'half of odd: bigger first');
  eq(parts('half', 4), [[1, 2], [3, 4]], 'half');
  eq(parts('3 parts', 10), [[1, 2, 3, 4], [5, 6, 7], [8, 9, 10]], '3 parts of 10');
  eq(parts('into 2 files', 3), [[1, 2], [3]], 'into 2 files');
  eq(parts('in 3', 3), [[1], [2], [3]], 'in 3');
  eq(parts('4 parts', 3), 'ERR', 'more parts than pages');
  eq(parts('0 parts', 3), 'ERR', '0 parts');
  eq(parts('every 2 pages', 1), [[1]], 'one-page file');
  eq(parts('', 5), 'ERR', 'empty');
  check(C.parseParts('', 5).empty, 'empty is flagged empty');
  eq(parts('1-4, 12', 10), 'ERR', 'past the end');
  eq(err(C.parseParts, '1-4, 12', 10), 'There’s no page 12. This PDF has 10 pages; try 1-4, 5-10.', 'split suggestion keeps the valid file');
  eq(err(C.parseParts, '1-4, 15, x', 12), 'There’s no page 15; “x” isn’t a page number. This PDF has 12 pages; try 1-4, 5-12.', 'two faults, one fix');
  eq(err(C.parseParts, 'x', 10), '“x” isn’t a page number. This PDF has 10 pages; try 1-5, 6-10.', 'nothing valid: stock example');
  eq(err(C.parseParts, '1-9, 11', 10), 'There’s no page 11. This PDF has 10 pages; try 1-9, 10.', 'tail of one page');
  check(C.parseParts('1, 0, x', 5).bad === 2, 'counts the faults');
  { const r = C.parseParts('1-4, 15, x', 12);
    eq(one(r.good), [[1, 2, 3, 4]], 'what was right is kept for showing live');
    eq(r.items.map(i => [i.text, i.at]), [['15', 1], ['x', 1]], 'each wrong entry, and where it sits'); }
  eq(C.parseRange('2, 99', 5).good.flat().map(x => x + 1), [2], 'extract keeps the right pages too');
  eq(parts('1-3, 3-5', 5), [[1, 2, 3], [3, 4, 5]], 'overlap allowed (a page in two files)');
  eq(parts('5-1', 5), [[5, 4, 3, 2, 1]], 'reversed file');
  eq(parts('odd, even', 5), [[1, 3, 5], [2, 4]], 'odd and even pages apart (duplex scans)');
  eq(parts('every page except 1', 4), [[2], [3], [4]], 'every page except the title slide');
  eq(parts('every 2 pages but 3', 6), [[1, 2], [4], [5, 6]], 'a dropped page shrinks its file');
  eq(parts('in half without 1-2', 4), [[3, 4]], 'a file that loses every page disappears');
  eq(parts('except 1', 3), [[2], [3]], 'bare "except": every page');
  eq(parts('every page except 9', 4), 'ERR', 'except a page that is not there');
  eq(parts('every page except', 4), 'ERR', 'except nothing');
  eq(parts('every page except 1-4', 4), 'ERR', 'except everything');
  const big = C.parseParts('every page', 5000);
  check(big.ok && big.parts.length === 5000, '5000-page every page');
  const t0 = Date.now(); C.parseParts(Array.from({length: 3000}, (_, i) => i + 1).join(', '), 3000);
  check(Date.now() - t0 < 200, '3000-item list parses fast');
}

if (suites.includes('cuts')) {
  section('cuts and taps');
  const P = Z([[1, 2, 3, 4, 5, 6]]);
  eq(one(C.toggleCut(P, 2)), [[1, 2, 3], [4, 5, 6]], 'cut after page 3');
  eq(one(C.toggleCut(C.toggleCut(P, 2), 2)), [[1, 2, 3, 4, 5, 6]], 'cutting twice joins again');
  check(C.toggleCut(Z([[1, 2], [5, 6]]), 3) === null, 'gap outside any file is nothing');
  check(C.toggleCut(Z([[1, 2], [5, 6]]), 2) === null, 'gap after 3 with 3,4 missing is nothing');
  check(C.toggleCut(Z([[5, 4, 3]]), 3) === null, 'reversed file: forward gap not inside');
  check(C.cutAt(Z([[1, 2], [3, 4]]), 1), 'cutAt sees the cut');
  check(!C.cutAt(Z([[1, 2, 3, 4]]), 1), 'no cut inside a file');
  eq(C.partsToText(Z([[1, 2, 3, 4], [5], [6, 7, 8, 10]])), '1-4, 5, 6-8+10', 'partsToText');
  eq(C.partsToText(Z([[5, 4, 3]])), '5-3', 'reversed run');
  eq(C.pagesToText(z([1, 2, 3, 5, 7, 8])), '1-3, 5, 7-8', 'pagesToText');
  eq(C.label(z([1, 2, 3])), 'pages 1-3', 'label');
  eq(C.label(z([7])), 'page 7', 'label singular');
  // round trip: text -> parts -> text -> same parts
  for (const t of ['1-4, 5-8, 9-12', 'every 5', '3 parts', '1-3+7, 4-6', '2, 4, 6']) {
    const a = C.parseParts(t, 12).parts, b = C.parseParts(C.partsToText(a), 12).parts;
    eq(b, a, `round trip "${t}"`);
  }
  eq(C.togglePage(z([1, 3]), 1).map(x => x + 1), [1, 2, 3], 'tap adds in order');
  eq(C.togglePage(z([1, 2, 3]), 1).map(x => x + 1), [1, 3], 'tap removes');
  eq(C.togglePage(z([3, 1]), 4).map(x => x + 1), [3, 1, 5], 'unordered list: tap appends');
  eq(C.togglePage(z([2, 2]), 1).map(x => x + 1), [], 'removes every copy');
}

if (suites.includes('names')) {
  section('names');
  eq(C.baseName('Q3 report.final.PDF'), 'Q3 report.final', 'strip .pdf only');
  eq(C.baseName('C:\\fakepath\\scan.pdf'), 'scan', 'path');
  eq(C.baseName('  .pdf'), 'document', 'nothing left');
  eq(C.baseName('a:b*c?.pdf'), 'a b c', 'unsafe characters');
  eq(C.baseName('Übersicht 2024.pdf'), 'Übersicht 2024', 'non-ASCII kept');
  eq(C.fileNames('scan', Z([[1, 2, 3, 4], [5], [6, 7, 9]])), ['scan_p1-4.pdf', 'scan_p5.pdf', 'scan_p6-7_9.pdf'], 'names');
  eq(C.fileNames('x', Z([[1], [1]])), ['x_p1.pdf', 'x_p1_2.pdf'], 'duplicates numbered');
  const many = C.fileNames('x', [Array.from({length: 40}, (_, i) => i * 2)]);
  eq(many, ['x_part1.pdf'], 'long page list -> part number');
  eq(C.fileNames('x', Array.from({length: 12}, (_, i) => [i * 2, i * 2 + 1, i * 2 + 30]).map((p, i) => i === 11 ? Array.from({length: 30}, (_, k) => k * 3) : p))[11], 'x_part12.pdf', 'part numbers pad to the count');
  eq(C.bytesLabel(500), '500 B', 'bytes');
  eq(C.bytesLabel(1536), '1.5 KB', 'KB');
  eq(C.bytesLabel(25 * 1048576), '25 MB', 'MB');
}

async function makePdf(n, opts = {}) {
  const d = await PDFLib.PDFDocument.create();
  if (opts.title) d.setTitle(opts.title);
  for (let i = 0; i < n; i++) {
    const p = d.addPage([200 + i, 300 + i]);     // every page its own size: page i is (200+i) wide
    if (i % 3 === 1) p.setRotation(PDFLib.degrees(90));
  }
  return d.save();
}
const widths = doc => doc.getPages().map(p => p.getWidth() - 200 + 1);  // back to 1-based source page

if (suites.includes('inspect')) {
  section('inspect');
  if (!PDFLib) console.log('  (skipped: npm i --no-save pdf-lib@1.17.1)');
  else {
    eq(await C.inspect(PDFLib, await makePdf(10)), {ok: true, pages: 10}, '10 pages');
    eq((await C.inspect(PDFLib, enc('hello'))).why, 'notpdf', 'text');
    eq((await C.inspect(PDFLib, enc('%PDF-1.4\ngarbage'))).why, 'corrupt', 'header then garbage');
    const fake = enc('%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[]/Count 0>>endobj 3 0 obj<</Filter/Standard/V 1/R 2/O(x)/U(y)/P -4>>endobj\ntrailer<</Root 1 0 R/Encrypt 3 0 R>>\n%%EOF');
    eq((await C.inspect(PDFLib, fake)).why, 'locked', 'encrypted');
  }
}

if (suites.includes('split')) {
  section('split');
  if (!PDFLib) console.log('  (skipped: npm i --no-save pdf-lib@1.17.1)');
  else {
    const src = await makePdf(12, {title: 'Annual report'});
    for (const t of ['1-4, 5-8, 9-', 'every 5', '3 parts', '1-3+7, 4-6', '12-10, 1', 'every page', '2, 2']) {
      const ps = C.parseParts(t, 12).parts;
      const outs = await C.split(PDFLib, src, ps);
      const got = [];
      for (const b of outs) got.push(widths(await PDFLib.PDFDocument.load(b)));
      eq(got, one(ps), `split "${t}" holds exactly those pages`);
    }
    const [o] = await C.split(PDFLib, src, [z([2, 5])]);
    const d = await PDFLib.PDFDocument.load(o);
    eq(d.getPages().map(p => p.getRotation().angle), [90, 90], 'rotation kept');
    eq(d.getTitle(), 'Annual report', 'title carried over');
    let seen = [];
    await C.split(PDFLib, src, C.parseParts('every 4', 12).parts, {onProgress: (a, b) => seen.push(`${a}/${b}`)});
    eq(seen, ['4/12', '8/12', '12/12'], 'progress per file');
    let calls = 0;
    const stopped = await C.split(PDFLib, src, C.parseParts('every page', 12).parts, {shouldStop: () => ++calls > 2});
    eq(stopped, null, 'cancel stops between files');
    const ex = C.parseRange('5, 1-2', 12).pages;
    const [e] = await C.split(PDFLib, src, [ex]);
    eq(widths(await PDFLib.PDFDocument.load(e)), [5, 1, 2], 'extract keeps written order');
  }
}

console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
