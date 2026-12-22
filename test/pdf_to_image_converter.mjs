#!/usr/bin/env node
// Test suite for tools/pdf_to_image_converter.html (PDF to Image Converter).
//
// The converter promises three things: an image of a page has the pixel size the page says it will
// (page size in inches x dpi, rounded, so A4 at 300 dpi is the 2480 x 3508 everyone quotes), it looks
// like the page (checked against poppler's pdftoppm, an independent renderer), and the files it hands
// back are what they claim: PNG/JPEG carrying that dpi, ZIPs that unzip, names that sort.
//
// The core suites run the page's DOM-free <script id="core"> block in plain Node. The browser suites
// drive the real page in headless Chromium, serve it from a tiny local server and answer its jsDelivr
// requests from node_modules (test/cdn_mirror.mjs), so nothing goes over the network.
//
//   npm i --no-save pdfjs-dist@6.5.438 pdf-lib@1.17.1     # once, for the browser suites
//   node test/pdf_to_image_converter.mjs                  # everything
//   node test/pdf_to_image_converter.mjs ranges zip       # named suites only
//
// Suites: sniff, ranges, resolution, size, names, zip, dpi (core, Node only; dpi and zip read the
// result back with Python's PIL and zipfile when python3 is there), page, render, files, errors,
// settings (browser; render also needs pdftoppm from poppler-utils, and skips without it).
// PDFJS_DIR / PDFLIB_DIR point at another node_modules if the packages live elsewhere.

import {readFileSync, existsSync, writeFileSync, mkdtempSync, rmSync} from 'fs';
import {fileURLToPath} from 'url';
import {dirname, join, extname} from 'path';
import {createRequire} from 'module';
import {execFileSync, spawnSync} from 'child_process';
import {createServer} from 'http';
import {tmpdir} from 'os';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
const PAGE = join(ROOT, 'tools', 'pdf_to_image_converter.html');
const CORE_SUITES = ['sniff', 'ranges', 'resolution', 'size', 'names', 'zip', 'dpi'];
const BROWSER_SUITES = ['page', 'render', 'files', 'errors', 'settings'];
const picked = process.argv.slice(2).filter(a => !a.startsWith('--'));
const suites = picked.length ? picked : [...CORE_SUITES, ...BROWSER_SUITES];

let failures = 0, passes = 0, skips = 0;
const check = (ok, what, detail) => { if (ok) passes++; else { failures++; console.log(`  FAIL  ${what}${detail ? '\n          ' + detail : ''}`); } };
const eq = (got, want, what) => { const g = JSON.stringify(got), w = JSON.stringify(want); check(g === w, what, `got ${g}, want ${w}`); };
const section = name => console.log(`\n=== ${name} ===`);
const skip = why => { skips++; console.log(`  skip  ${why}`); };

const html = readFileSync(PAGE, 'utf8');
const src = html.match(/<script id="core">([\s\S]*?)<\/script>/)[1];
const module_ = {exports: {}};
new Function('module', src)(module_);
const C = module_.exports;
const enc = s => new TextEncoder().encode(s);
const latin = s => Uint8Array.from(s, c => c.charCodeAt(0));
const hasPython = spawnSync('python3', ['-c', 'import PIL, zipfile'], {stdio: 'ignore'}).status === 0;
const TMP = mkdtempSync(join(tmpdir(), 'pdf2img-'));
process.on('exit', () => rmSync(TMP, {recursive: true, force: true}));

if (suites.includes('sniff')) {
  section('sniff');
  eq(C.sniff(enc('%PDF-1.7\n')), 'pdf', 'plain header');
  eq(C.sniff(latin('\xEF\xBB\xBF  \r\n%PDF-1.4')), 'pdf', 'junk before the header (readers accept up to 1024 bytes)');
  eq(C.sniff(enc(' '.repeat(1100) + '%PDF-1.4')), 'text', 'header past 1024 bytes is not a PDF');
  eq(C.sniff(new Uint8Array(0)), 'empty', 'empty file');
  eq(C.sniff(latin('\x89PNG\r\n\x1a\n')), 'png', 'PNG');
  eq(C.sniff(latin('\xFF\xD8\xFF\xE0')), 'jpeg', 'JPEG');
  eq(C.sniff(enc('GIF89a')), 'gif', 'GIF');
  eq(C.sniff(enc('RIFF\0\0\0\0WEBPVP8 ')), 'webp', 'WebP');
  eq(C.sniff(enc('\0\0\0\x18ftypheic')), 'heic', 'iPhone photo');
  eq(C.sniff(latin('PK\x03\x04\x14\0')), 'zip', 'ZIP / docx');
  eq(C.sniff(latin('\xD0\xCF\x11\xE0\xA1\xB1\x1A\xE1')), 'office', 'old .doc');
  eq(C.sniff(enc('\n  <!DOCTYPE html><html>')), 'html', 'a saved web page');
  eq(C.sniff(enc('Hello, I am a text file renamed .pdf')), 'text', 'text');
  eq(C.sniff(latin('\x00\x01\x02\x03\xFE')), 'unknown', 'binary junk');
  eq(C.sniff(enc('%pdf-1.4')), 'text', 'lower case is not the header');
  check(/PNG image/.test(C.notPdfMessage('png')), 'a PNG is called a PNG');
  check(/Save it as PDF/.test(C.notPdfMessage('zip')), 'a docx says to save it as PDF');
}

if (suites.includes('ranges')) {
  section('ranges');
  const pages = (t, n) => { const r = C.parseRange(t, n); return r.ok ? r.pages.map(p => p + 1) : 'ERR'; };
  eq(pages('', 4), [1, 2, 3, 4], 'empty is all');
  eq(pages('   ', 4), [1, 2, 3, 4], 'whitespace is all');
  eq(pages('All', 3), [1, 2, 3], '"All"');
  eq(pages('1-3, 5', 6), [1, 2, 3, 5], 'range and single');
  eq(pages('8-', 10), [8, 9, 10], 'open end');
  eq(pages('-3', 10), [1, 2, 3], 'open start');
  eq(pages('5-1', 6), [1, 2, 3, 4, 5], 'a backwards range is the same pages');
  eq(pages('5,1,3', 5), [1, 3, 5], 'sorted');
  eq(pages('5,5,1', 5), [1, 5], 'no duplicates');
  eq(pages('1-5,2-3', 5), [1, 2, 3, 4, 5], 'overlaps merge');
  eq(pages('1 3 5', 5), [1, 3, 5], 'spaces separate');
  eq(pages('1;2', 5), [1, 2], 'semicolons separate');
  eq(pages('1,,2', 5), [1, 2], 'an empty item is ignored');
  eq(pages('2 - 4', 5), [2, 3, 4], 'spaces round the dash');
  eq(pages('1–3', 5), [1, 2, 3], 'en dash (what Word types)');
  eq(pages('１-３', 5), [1, 2, 3], 'fullwidth digits');
  eq(pages('2 to 4', 5), [2, 3, 4], '"to"');
  eq(pages('2-last', 4), [2, 3, 4], '"last"');
  eq(pages('pages 2-3', 4), [2, 3], '"pages" prefix');
  eq(pages('0', 3), 'ERR', 'page 0');
  eq(pages('2-99', 5), 'ERR', 'past the end is an error, not silently clamped');
  eq(pages('abc', 5), 'ERR', 'words');
  eq(pages('1.5', 5), 'ERR', 'a decimal is not a page');
  eq(pages('2a', 5), 'ERR', 'trailing letters');
  eq(pages('1-2-3', 5), 'ERR', 'two dashes');
  const e = C.parseRange('7', 5);
  check(!e.ok && /no page 7/.test(e.error) && /5 pages/.test(e.error), 'the error names the page and the count', e.error);
  eq(C.formatRange([0, 1, 2, 4], 6), '1-3, 5', 'format a run and a single');
  eq(C.formatRange([0, 1, 3, 4], 6), '1, 2, 4, 5', 'pairs stay as pairs');
  eq(C.formatRange([0, 1, 2], 3), '', 'every page formats as empty (= all)');
  eq(C.formatRange([], 3), '', 'nothing');
  eq(C.formatRange([4, 0, 2, 3], 9), '1, 3-5', 'unsorted input');
  for (const t of ['1-3, 5', '2', '1, 3-5, 9-12']) { const r = C.parseRange(t, 12); eq(C.formatRange(r.pages, 12), t, `round trip "${t}"`); }
}

if (suites.includes('resolution')) {
  section('resolution');
  const r = t => { const x = C.parseResolution(t); return x.ok ? (x.width ? x.width + 'px' : +x.dpi.toFixed(4) + 'dpi') : 'ERR'; };
  eq(r('300'), '300dpi', 'a bare number is dpi');
  eq(r('300 dpi'), '300dpi', '"300 dpi"');
  eq(r(' 300DPI '), '300dpi', 'case and spaces');
  eq(r('200 ppi'), '200dpi', 'ppi');
  eq(r('96,5'), '96.5dpi', 'decimal comma');
  eq(r('96.5 dpi'), '96.5dpi', 'decimal point');
  eq(r('1080px'), '1080px', 'pixels wide');
  eq(r('1080 px wide'), '1080px', '"px wide"');
  eq(r('1 080 px'), '1080px', 'thousands space');
  eq(r('1,080 px'), 'ERR', '"1,080" reads as 1.080 px, which is below the minimum, not a silent 1 px');
  eq(r('width: 800'), '800px', '"width: 800"');
  eq(r('2x'), '144dpi', '2x is 144 dpi (PDF points are 1/72 in)');
  eq(r('1,5x'), '108dpi', '1,5x');
  eq(r('×3'), '216dpi', '×3');
  eq(r('200%'), '144dpi', '200%');
  eq(r(''), 'ERR', 'empty');
  eq(r('   '), 'ERR', 'blank');
  eq(r('abc'), 'ERR', 'words');
  eq(r('-150'), 'ERR', 'negative');
  eq(r('0'), 'ERR', 'zero');
  eq(r('5'), 'ERR', 'below 18 dpi');
  eq(r('9600'), 'ERR', 'above 2400 dpi');
  eq(r('8px'), 'ERR', 'below 16 px');
  eq(r('50000 px'), 'ERR', 'above 20000 px');
  check(/18 to 2400/.test(C.parseResolution('5').error), 'out of range says what is accepted', C.parseResolution('5').error);
  check(/300 dpi/.test(C.parseResolution('abc').error), 'nonsense says what is accepted');
}

if (suites.includes('size')) {
  section('size');
  const px = (w, h, res, lim) => { const s = C.pixelSize(w, h, res, lim); return `${s.w}x${s.h}${s.capped ? ' capped' : ''}`; };
  const A4 = [595.28, 841.89], LETTER = [612, 792];
  // The published figures: A4 at 72/150/300/600 dpi and US Letter at 300.
  eq(px(...A4, {dpi: 72}), '595x842', 'A4 at 72 dpi');
  eq(px(...A4, {dpi: 150}), '1240x1754', 'A4 at 150 dpi');
  eq(px(...A4, {dpi: 300}), '2480x3508', 'A4 at 300 dpi (ISO 216: 210 x 297 mm)');
  eq(px(...A4, {dpi: 600}), '4961x7016', 'A4 at 600 dpi');
  eq(px(...LETTER, {dpi: 300}), '2550x3300', 'Letter at 300 dpi (8.5 x 11 in)');
  eq(px(960, 540, {dpi: 150}), '2000x1125', '16:9 slide');
  eq(px(...A4, {width: 1080}), '1080x1527', '1080 px wide keeps the shape');
  eq(px(...LETTER, {width: 1000}), '1000x1294', 'Letter at 1000 px wide (1294.1)');
  eq(px(100.5, 200.3, {dpi: 108}), '151x300', 'rounds rather than truncates (150.75 x 300.45)');
  eq(px(1, 1, {dpi: 18}), '1x1', 'a 1 pt page is still one pixel');
  eq(px(14400, 14400, {dpi: 72}), '14400x14400', 'the largest PDF page at 72 dpi');
  const SAFARI = {maxArea: 16777216, maxSide: 16384};
  eq(px(...A4, {dpi: 300}, SAFARI), '2480x3508', 'A4 at 300 fits Safari');
  const cap = C.pixelSize(...A4, {dpi: 600}, SAFARI);
  check(cap.capped && cap.w * cap.h <= SAFARI.maxArea, 'A4 at 600 dpi is shrunk to fit 16.7 MP', JSON.stringify(cap));
  check(Math.abs(cap.w / cap.h - A4[0] / A4[1]) < 0.002, 'and keeps its shape');
  const side = C.pixelSize(14400, 200, {dpi: 300}, SAFARI);
  check(side.capped && side.w <= 16384, 'a long banner is held to the longest side', JSON.stringify(side));
  check(Math.abs(C.pixelSize(...A4, {dpi: 300}).dpi - 300) < 1e-9, 'dpi reported back');
  eq(C.paperName(...A4), 'A4', 'A4 named');
  eq(C.paperName(841.89, 595.28), 'A4', 'landscape A4 named');
  eq(C.paperName(...LETTER), 'Letter', 'Letter named');
  eq(C.paperName(960, 540), '', 'a slide has no paper name');
}

if (suites.includes('names')) {
  section('names');
  eq(C.imageName('Q3 report.pdf', 2, 12, 'png'), 'Q3 report-03.png', 'two digits for up to 99 pages');
  eq(C.imageName('scan.PDF', 0, 5, 'jpg'), 'scan-01.jpg', 'at least two digits, .jpg');
  eq(C.imageName('book.pdf', 6, 120, 'webp'), 'book-007.webp', 'three digits past 99 pages, so names sort');
  eq(C.imageName('C:\\Users\\me\\a.pdf', 0, 1, 'png'), 'a-01.png', 'a Windows path is cut to the name');
  eq(C.imageName('in/v:o*i?c"e<>|.pdf', 0, 1, 'png'), 'v o i c e-01.png', 'characters no file system takes');
  eq(C.imageName('.pdf', 0, 1, 'png'), 'page-01.png', 'nothing left: "page"');
  eq(C.imageName('Übersicht – März.pdf', 0, 1, 'png'), 'Übersicht – März-01.png', 'non-ASCII kept');
  eq(C.imageName('report.pdf.pdf', 0, 1, 'png'), 'report.pdf-01.png', 'only the last .pdf goes');
  check(C.baseName('x'.repeat(300) + '.pdf').length === 100, 'long names cut to 100');
  eq(C.bytesLabel(0), '0 B', '0 B'); eq(C.bytesLabel(999), '999 B', 'bytes');
  eq(C.bytesLabel(1500), '1.5 KB', 'KB'); eq(C.bytesLabel(2.8e6), '2.8 MB', 'MB'); eq(C.bytesLabel(15e6), '15 MB', 'MB, no decimal past 10');
}

if (suites.includes('zip')) {
  section('zip');
  eq(C.crc32(enc('123456789')).toString(16), 'cbf43926', 'CRC-32 check value (ISO-HDLC)');
  eq(C.crc32(new Uint8Array(0)), 0, 'CRC of nothing');
  eq(C.crc32(enc('56789'), C.crc32(enc('1234'))).toString(16), 'cbf43926', 'CRC continues across chunks');
  const z = new C.ZipWriter(new Date(2026, 10, 29, 13, 45, 30));
  const files = [['spring fair-01.png', enc('first file')], ['Übersicht-02.png', new Uint8Array(70000).map((_, i) => i * 7)], ['empty-03.png', new Uint8Array(0)]];
  const parts = [];
  for (const [n, d] of files) parts.push(...z.add(n, d));
  parts.push(z.finish());
  const total = parts.reduce((s, p) => s + p.length, 0), buf = new Uint8Array(total);
  let o = 0; for (const p of parts) { buf.set(p, o); o += p.length; }
  eq(z.size(), total, 'size() is the byte count written');
  const path = join(TMP, 't.zip'); writeFileSync(path, buf);
  if (hasPython) {
    const out = execFileSync('python3', ['-c', `
import zipfile,sys,json
z=zipfile.ZipFile(sys.argv[1]); assert z.testzip() is None
print(json.dumps([[i.filename,i.file_size,i.compress_type,list(i.date_time),len(z.read(i))] for i in z.infolist()]))`, path]).toString();
    eq(JSON.parse(out), [['spring fair-01.png', 10, 0, [2026, 11, 29, 13, 45, 30], 10], ['Übersicht-02.png', 70000, 0, [2026, 11, 29, 13, 45, 30], 70000], ['empty-03.png', 0, 0, [2026, 11, 29, 13, 45, 30], 0]],
      'Python zipfile reads it back: names (UTF-8), sizes, stored, date, CRCs good');
  } else skip('python3 not found: ZIP not read back');
  if (spawnSync('unzip', ['-v'], {stdio: 'ignore'}).status === 0) check(spawnSync('unzip', ['-tq', path]).status === 0, 'unzip -t is happy');
}

if (suites.includes('dpi')) {
  section('dpi');
  // A 1x1 PNG and a JPEG with and without JFIF, from PIL when present, else hand-made.
  if (hasPython) {
    const make = execFileSync('python3', ['-c', `
from PIL import Image; import io, base64, json
def b(fmt, **k):
    o = io.BytesIO(); Image.new('RGB', (3, 2), (200, 10, 10)).save(o, fmt, **k); return base64.b64encode(o.getvalue()).decode()
print(json.dumps({'png': b('PNG'), 'pngdpi': b('PNG', dpi=(72, 72)), 'jpg': b('JPEG', quality=90)}))`]).toString();
    const m = JSON.parse(make), d = s => Uint8Array.from(Buffer.from(s, 'base64'));
    const read = (bytes, what) => {
      const path = join(TMP, 'x.' + what); writeFileSync(path, bytes);
      return JSON.parse(execFileSync('python3', ['-c', `
from PIL import Image; import sys, json
im = Image.open(sys.argv[1]); im.load(); print(json.dumps([im.size, [round(x, 1) for x in im.info.get('dpi', (0, 0))]]))`, path]).toString());
    };
    eq(read(C.pngWithDpi(d(m.png), 300), 'png'), [[3, 2], [300, 300]], 'PNG gets 300 dpi (stored as 11811 px/m, as PNG requires)');
    eq(read(C.pngWithDpi(d(m.pngdpi), 150), 'png'), [[3, 2], [150, 150]], 'an existing pHYs is replaced, not doubled');
    eq(read(C.jpegWithDpi(d(m.jpg), 300), 'jpg'), [[3, 2], [300, 300]], 'JPEG JFIF density set to 300 dpi');
    const noJfif = d(m.jpg); const len = (noJfif[4] << 8) | noJfif[5];
    const stripped = new Uint8Array([0xFF, 0xD8, ...noJfif.subarray(4 + len)]);
    eq(read(C.jpegWithDpi(stripped, 96), 'jpg'), [[3, 2], [96, 96]], 'a JPEG without JFIF gets one');
  } else skip('python3 with PIL not found: dpi not read back');
  const junk = enc('not an image');
  check(C.pngWithDpi(junk, 300) === junk && C.jpegWithDpi(junk, 300) === junk, 'anything else passes through untouched');
}

// ---------------- browser ----------------
const wantBrowser = suites.some(s => BROWSER_SUITES.includes(s));
if (wantBrowser) {
  const require = createRequire(import.meta.url);
  let chromium, PDFLib, modules = null;
  for (const base of [ROOT, process.env.PDFJS_DIR && dirname(process.env.PDFJS_DIR), '/tmp/claude-0/deps6'].filter(Boolean)) {
    if (existsSync(join(base, 'node_modules', 'pdfjs-dist', 'package.json')) && JSON.parse(readFileSync(join(base, 'node_modules', 'pdfjs-dist', 'package.json'))).version === '6.5.438') { modules = join(base, 'node_modules'); break; }
  }
  for (const base of [ROOT, process.env.PDFLIB_DIR || '/tmp/claude-0/deps']) {
    try { PDFLib = createRequire(join(base, 'x.js'))('pdf-lib'); break; } catch (e) {}
  }
  try { ({chromium} = require('playwright')); } catch (e) {}
  if (!chromium || !modules || !PDFLib) {
    section('browser');
    skip(`needs playwright, pdfjs-dist@6.5.438 and pdf-lib (have: ${[chromium && 'playwright', modules && 'pdfjs-dist', PDFLib && 'pdf-lib'].filter(Boolean).join(', ') || 'none'})`);
  } else {
    const {mirrorCdn} = await import('./cdn_mirror.mjs');
    const pinned = html.match(/pdfjs-dist@([\d.]+)\//);
    const TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.json': 'application/json'};
    const server = createServer((q, r) => {
      const p = join(ROOT, decodeURIComponent(q.url.split('?')[0]));
      if (!p.startsWith(ROOT) || !existsSync(p)) { r.writeHead(404); r.end(); return; }
      r.writeHead(200, {'content-type': TYPES[extname(p)] || 'application/octet-stream'}); r.end(readFileSync(p));
    });
    await new Promise(r => server.listen(0, '127.0.0.1', r));
    const URL_ = `http://127.0.0.1:${server.address().port}/tools/pdf_to_image_converter.html`;

    // Fixtures: pages of known sizes, a rotated page, a page with a UserUnit, a 300-page book.
    const {PDFDocument, StandardFonts, rgb, degrees, PDFName, PDFNumber} = PDFLib;
    async function makePdf(sizes, opts = {}) {
      const d = await PDFDocument.create(), f = await d.embedFont(StandardFonts.HelveticaBold);
      sizes.forEach(([w, h], i) => {
        const p = d.addPage([w, h]);
        p.drawRectangle({x: w * .1, y: h * .1, width: w * .8, height: h * .8, color: rgb(.2, .4, .8)});
        p.drawText(String(i + 1), {x: w * .2, y: h * .4, size: Math.min(w, h) * .3, font: f, color: rgb(1, 1, 1)});
        if (opts.rotate && opts.rotate[i]) p.setRotation(degrees(opts.rotate[i]));
        if (opts.userUnit && opts.userUnit[i]) p.node.set(PDFName.of('UserUnit'), PDFNumber.of(opts.userUnit[i]));
      });
      return Buffer.from(await d.save());
    }
    const fx = {};
    fx.mixed = await makePdf([[595.28, 841.89], [612, 792], [841.89, 595.28], [960, 540]]);
    fx.rotated = await makePdf([[595.28, 841.89]], {rotate: [90]});
    fx.userunit = await makePdf([[300, 200]], {userUnit: [2]});
    fx.book = await makePdf(Array.from({length: 300}, () => [419.53, 595.28]));
    for (const [k, v] of Object.entries(fx)) writeFileSync(join(TMP, k + '.pdf'), v);
    writeFileSync(join(TMP, 'photo.png'), Buffer.from('89504e470d0a1a0a0000000d4948445200000001000000010806000000', 'hex'));
    writeFileSync(join(TMP, 'empty.pdf'), Buffer.alloc(0));
    writeFileSync(join(TMP, 'broken.pdf'), fx.mixed.subarray(0, 300));
    writeFileSync(join(TMP, 'notes.pdf'), 'Shopping list\n- milk\n');

    const browser = await chromium.launch();
    const fresh = async (viewport = {width: 1280, height: 800}, storage) => {
      const ctx = await browser.newContext({viewport, acceptDownloads: true, ...(storage ? {storageState: storage} : {})});
      const page = await ctx.newPage();
      const errors = [], requests = [];
      page.on('pageerror', e => errors.push(e.message));
      page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
      page.on('request', r => requests.push(r.url()));
      const seen = await mirrorCdn(page, modules);
      await page.goto(URL_);
      await page.waitForFunction(() => window.__pdf2img && window.__pdf2img.pages.length === 3 && window.__pdf2img.pages.every(p => p.known), null, {timeout: 20000});
      return {ctx, page, errors, requests, seen};
    };
    const open = async (page, file) => {
      await page.setInputFiles('#fileInput', file);
      await page.waitForFunction(f => !/Opening/.test(document.getElementById('fileInfo').textContent)
        && (document.getElementById('fileErr').textContent.startsWith(f + ':') || document.getElementById('pwRow').classList.contains('on')
          || (document.getElementById('fileName').textContent === f && window.__pdf2img.pages.every(p => p.known))),
        file.split('/').pop(), {timeout: 30000});
    };
    const info = page => page.evaluate(() => ({
      err: document.getElementById('fileErr').textContent, pages: window.__pdf2img.pages.length,
      labels: [...document.querySelectorAll('.card .px')].map(e => e.textContent), dl: document.getElementById('dlText').textContent}));
    // Make page i at the current settings and report what the file really is.
    const made = (page, i) => page.evaluate(async i => {
      const o = await window.__pdf2img.output(i, 0), bm = await createImageBitmap(o.blob);
      const head = [...new Uint8Array(await o.blob.slice(0, 64).arrayBuffer())];
      return {w: bm.width, h: bm.height, type: o.blob.type, size: o.blob.size, head};
    }, i);
    const click = async (page, sel) => { await page.click(sel); };
    const radio = (page, name, value) => page.click(`input[name=${name}][value="${value}"]`);

    try {
      if (suites.includes('page')) {
        section('page');
        check(pinned && pinned[1] === '6.5.438', 'pdf.js pinned to 6.5.438', pinned && pinned[1]);
        const hosts = [...new Set([...html.matchAll(/https:\/\/([a-z0-9.-]+)\//g)].map(m => m[1]))];
        // the site's own address stands in the canonical and og: tags; nothing is loaded from it
        eq(hosts.filter(h => h !== 'cdn.jsdelivr.net' && h !== 'www.gptgames.dev'), [], 'no third-party host but jsDelivr');
        check(/<title>PDF to Image Converter/.test(html), 'the title says what it does');
        const {ctx, page, errors, requests, seen} = await fresh();
        const s = await info(page);
        eq(s.labels, ['1240 × 1754 px', '2000 × 1125 px', '1200 × 600 px'], 'the example shows three pages and their sizes at 150 dpi');
        check(/example/i.test(s.dl), 'the example download says it is the example', s.dl);
        eq([...seen.misses], [], 'every CDN file it asked for exists in the pinned package');
        check(requests.every(u => u.startsWith('http://127.0.0.1') || u.startsWith('https://cdn.jsdelivr.net/npm/pdfjs-dist@6.5.438/') || u.startsWith('blob:') || u.startsWith('data:')),
          'no request but the page, pdf.js and its fonts', requests.filter(u => !u.includes('127.0.0.1')).join(' '));
        await open(page, join(TMP, 'mixed.pdf'));
        await page.evaluate(() => window.__pdf2img.output(0, 0));
        check(requests.every(u => !/mixed/.test(u)), 'the PDF never appears in a request');
        const labelled = await page.evaluate(() => [...document.querySelectorAll('input, button, select')].filter(e => e.offsetParent !== null || e.type === 'radio')
          .filter(e => !(e.labels && e.labels.length) && !e.getAttribute('aria-label') && !e.textContent.trim() && !e.closest('label')).map(e => e.id || e.outerHTML.slice(0, 60)));
        eq(labelled, [], 'every visible control has a label');
        eq(errors, [], 'no console errors');
        await ctx.close();
      }

      if (suites.includes('render')) {
        section('render');
        const {ctx, page, errors} = await fresh();
        await open(page, join(TMP, 'mixed.pdf'));
        eq((await info(page)).labels, ['1240 × 1754 px', '1275 × 1650 px', '1754 × 1240 px', '2000 × 1125 px'], 'labels: A4, Letter, landscape A4, slide at 150 dpi');
        const got = [];
        for (let i = 0; i < 4; i++) { const m = await made(page, i); got.push(`${m.w}x${m.h} ${m.type}`); }
        eq(got, ['1240x1754 image/png', '1275x1650 image/png', '1754x1240 image/png', '2000x1125 image/png'], 'the files are the size the labels say');
        await radio(page, 'res', '300'); await page.waitForTimeout(100);
        { const m = await made(page, 0); eq([m.w, m.h], [2480, 3508], 'A4 at 300 dpi is 2480 x 3508'); }
        await open(page, join(TMP, 'rotated.pdf'));
        const rot = await made(page, 0);
        eq([rot.w, rot.h], [3508, 2480], '/Rotate 90 turns A4 to landscape');
        await open(page, join(TMP, 'userunit.pdf'));
        const uu = await made(page, 0);
        eq([uu.w, uu.h], [2500, 1667], 'UserUnit 2 doubles the page (300 x 200 pt -> 600 x 400 pt at 300 dpi)');
        // Against poppler: same page, same pixel size, the pixels must agree closely.
        if (spawnSync('pdftoppm', ['-v'], {stdio: 'ignore'}).status !== null && spawnSync('pdftoppm', ['-v']).status === 0) {
          await radio(page, 'res', '150');
          for (const [file, i, w, h] of [['mixed', 0, 1240, 1754], ['mixed', 3, 2000, 1125]]) {
            await open(page, join(TMP, file + '.pdf'));
            execFileSync('pdftoppm', ['-png', '-f', String(i + 1), '-l', String(i + 1), '-scale-to-x', String(w), '-scale-to-y', String(h), '-singlefile', join(TMP, file + '.pdf'), join(TMP, 'ref')]);
            const ref = readFileSync(join(TMP, 'ref.png')).toString('base64');
            const diff = await page.evaluate(async ([i, ref]) => {
              const o = await window.__pdf2img.output(i, 0);
              const a = await createImageBitmap(o.blob), b = await createImageBitmap(await (await fetch('data:image/png;base64,' + ref)).blob());
              const px = bm => { const c = new OffscreenCanvas(bm.width, bm.height), x = c.getContext('2d'); x.drawImage(bm, 0, 0); return x.getImageData(0, 0, bm.width, bm.height).data; };
              const A = px(a), B = px(b); let sum = 0, big = 0;
              for (let k = 0; k < A.length; k += 4) { const d = (Math.abs(A[k] - B[k]) + Math.abs(A[k + 1] - B[k + 1]) + Math.abs(A[k + 2] - B[k + 2])) / 3; sum += d; if (d > 64) big++; }
              return {mean: sum / (A.length / 4), big: big / (A.length / 4), same: a.width === b.width && a.height === b.height};
            }, [i, ref]);
            check(diff.same && diff.mean < 3 && diff.big < 0.01, `${file} page ${i + 1} matches pdftoppm (mean diff ${diff.mean.toFixed(2)}, ${(diff.big * 100).toFixed(2)}% pixels far off)`);
          }
        } else skip('pdftoppm not found: no comparison with poppler');
        eq(errors, [], 'no console errors');
        await ctx.close();
      }

      if (suites.includes('files')) {
        section('files');
        const {ctx, page, errors} = await fresh();
        await open(page, join(TMP, 'mixed.pdf'));
        // One page -> a PNG with the PDF's name and 150 dpi stamped in.
        await page.fill('#pagesInput', '2');
        let dl = await Promise.all([page.waitForEvent('download'), click(page, '#dlBtn')]).then(([d]) => d);
        eq(dl.suggestedFilename(), 'mixed-02.png', 'one page downloads as one image named after the PDF');
        let path = join(TMP, 'one.png'); await dl.saveAs(path);
        if (hasPython) eq(JSON.parse(execFileSync('python3', ['-c', 'from PIL import Image;import sys,json;i=Image.open(sys.argv[1]);print(json.dumps([i.size,i.mode,[round(x) for x in i.info["dpi"]]]))', path]).toString()), [[1275, 1650], 'RGBA', [150, 150]], 'Letter page 2: 1275 x 1650, 150 dpi in the file');
        // Pages 1, 3-4 as JPG at 90% -> a ZIP of three.
        await radio(page, 'fmt', 'jpg');
        await page.fill('#pagesInput', '1, 3-4');
        dl = await Promise.all([page.waitForEvent('download', {timeout: 60000}), click(page, '#dlBtn')]).then(([d]) => d);
        eq(dl.suggestedFilename(), 'mixed.zip', 'several pages download as <name>.zip');
        path = join(TMP, 'out.zip'); await dl.saveAs(path);
        if (hasPython) {
          const z = JSON.parse(execFileSync('python3', ['-c', `
import zipfile,sys,json,io
from PIL import Image
z=zipfile.ZipFile(sys.argv[1]); assert z.testzip() is None
r=[]
for n in z.namelist():
    im=Image.open(io.BytesIO(z.read(n))); r.append([n, im.format, list(im.size), [round(x) for x in im.info.get('dpi',(0,0))]])
print(json.dumps(r))`, path]).toString());
          eq(z, [['mixed-01.jpg', 'JPEG', [1240, 1754], [150, 150]], ['mixed-03.jpg', 'JPEG', [1754, 1240], [150, 150]], ['mixed-04.jpg', 'JPEG', [2000, 1125], [150, 150]]], 'the ZIP holds exactly pages 1, 3, 4 as 150 dpi JPEGs');
        }
        // Quality changes the file; custom width changes the size.
        const q90 = (await made(page, 0)).size;
        await page.fill('#qInput', '50'); await page.dispatchEvent('#qInput', 'change');
        const q50 = await made(page, 0);
        check(q50.size < q90 * 0.8, `quality 50% makes a smaller JPEG (${q50.size} < ${q90})`);
        eq(q50.head.slice(0, 3), [0xFF, 0xD8, 0xFF], 'it is a JPEG');
        await radio(page, 'res', 'custom'); await page.fill('#customInput', '1080 px wide');
        const wide = await made(page, 1);
        eq([wide.w, wide.h], [1080, 1398], 'custom "1080 px wide" on Letter -> 1080 x 1398');
        eq((await info(page)).labels.slice(0, 2), ['1080 × 1527 px', '1080 × 1398 px'], 'labels follow the custom width');
        // Transparent PNG keeps alpha; JPG forces white.
        await radio(page, 'fmt', 'png'); await page.click('#moreBox summary'); await radio(page, 'bg', 'transparent');
        const alpha = await page.evaluate(async () => { const o = await window.__pdf2img.output(0, 0), bm = await createImageBitmap(o.blob), c = new OffscreenCanvas(bm.width, bm.height), x = c.getContext('2d'); x.drawImage(bm, 0, 0); return [x.getImageData(2, 2, 1, 1).data[3], x.getImageData(bm.width / 2 | 0, bm.height / 2 | 0, 1, 1).data[3]]; });
        eq(alpha, [0, 255], 'transparent background: the margin is see-through, the drawing is not');
        // Copy puts a PNG on the clipboard.
        await ctx.grantPermissions(['clipboard-read', 'clipboard-write']);
        await page.click('.card[data-i="0"] [data-act="copy"]');
        await page.waitForFunction(() => /Copied/.test(document.getElementById('toast').textContent), null, {timeout: 15000});
        const clip = await page.evaluate(async () => { const it = (await navigator.clipboard.read())[0]; return it.types; });
        check(clip.includes('image/png'), 'copy puts a PNG on the clipboard', clip.join());
        eq(errors, [], 'no console errors');
        await ctx.close();
      }

      if (suites.includes('errors')) {
        section('errors');
        const {ctx, page, errors} = await fresh();
        for (const [file, re, what] of [['photo.png', /PNG image, not a PDF/, 'a PNG'], ['empty.pdf', /empty \(0 bytes\)/, 'an empty file'],
          ['notes.pdf', /text file, not a PDF/, 'a text file named .pdf'], ['broken.pdf', /damaged or incomplete/, 'a cut-off PDF']]) {
          await open(page, join(TMP, file));
          const s = await info(page);
          check(re.test(s.err), `${what}: "${s.err}"`);
          check(/Still showing the example/.test(s.err) && s.pages === 3, `${what}: the example stays on screen and says so`);
          eq(await page.textContent('#fileName'), 'spring-fair.pdf', `${what}: the card still names the file on screen`);
        }
        // A locked PDF asks for its password, says when it is wrong, opens with the right one.
        await open(page, join(HERE, 'fixtures', 'pdf_to_image', 'locked-secret.pdf'));
        check(await page.isVisible('#pwInput'), 'a locked PDF asks for the password');
        await page.fill('#pwInput', 'Secret'); await page.press('#pwInput', 'Enter');
        await page.waitForFunction(() => /not right/.test(document.getElementById('fileErr').textContent));
        check(true, 'a wrong password says so');
        await page.fill('#pwInput', 'secret'); await page.click('#pwOk');
        await page.waitForFunction(() => document.getElementById('fileName').textContent === 'locked-secret.pdf' && window.__pdf2img.pages.length === 5 && !document.getElementById('fileErr').textContent);
        const m = await made(page, 0);
        eq([m.w, m.h], [1240, 1754], 'the right password opens it and it converts');
        // Bad input in the fields is shown next to them and the last good value stays in force.
        await page.fill('#pagesInput', '9');
        check(/no page 9/.test(await page.textContent('#pagesErr')), 'a page past the end is named next to the field');
        check((await page.getAttribute('#pagesInput', 'aria-invalid')) === 'true', 'and the field is marked invalid');
        check(/Fix the page list/.test((await info(page)).dl), 'download waits for the page list');
        eq(await page.inputValue('#pagesInput'), '9', 'what was typed is kept');
        await radio(page, 'res', 'custom'); await page.fill('#customInput', '5 dpi');
        check(/18 to 2400/.test(await page.textContent('#customErr')), 'an out-of-range resolution says what is accepted');
        eq((await info(page)).labels[0], '1240 × 1754 px', 'the last size that worked stays on the cards');
        check(await page.evaluate(() => document.querySelector('.card .px').classList.contains('stale')), 'greyed, so it is not taken for the new size');
        check(await page.isDisabled('#dlBtn') && /Fix 2 settings/.test((await info(page)).dl), 'and download waits for both fixes, saying so', (await info(page)).dl);
        await page.fill('#customInput', '300'); await page.locator('#customInput').blur();
        eq(await page.evaluate(() => document.querySelector('input[name=res]:checked').value), '300', 'a custom value equal to a preset becomes the preset');
        // A 300-page book opens, shows cards for the first 200 and sizes for all, without errors.
        const t0 = Date.now();
        await open(page, join(TMP, 'book.pdf'));
        const b = await info(page);
        check(b.pages === 300 && b.labels.length === 200, `300 pages open with 200 cards and a "show more" (${b.labels.length} cards, ${Date.now() - t0} ms)`);
        check(/Show 100 more/.test(await page.textContent('#morePages')), 'show more offers the rest');
        eq(errors.filter(e => !/password/i.test(e)), [], 'no console errors');
        await ctx.close();
      }

      if (suites.includes('settings')) {
        section('settings');
        const a = await fresh();
        await radio(a.page, 'fmt', 'jpg'); await radio(a.page, 'res', '300');
        const state = await a.ctx.storageState();
        await a.ctx.close();
        const b = await fresh({width: 1280, height: 800}, state);
        eq(await b.page.evaluate(() => [document.querySelector('input[name=fmt]:checked').value, document.querySelector('input[name=res]:checked').value]), ['jpg', '300'], 'format and resolution survive a reload');
        eq((await info(b.page)).labels[0], '2480 × 3508 px', 'and the labels use them at once');
        const stored = await b.page.evaluate(() => localStorage.getItem('pdf-to-image:settings'));
        check(!/spring|pdf/i.test(stored.replace('pdf-to-image', '')), 'storage holds settings only, nothing of the file', stored);
        await b.ctx.close();
        const c = await fresh({width: 390, height: 844});
        const fold = await c.page.evaluate(() => {
          const r = el => document.getElementById(el).getBoundingClientRect();
          return {grid: r('grid').top, dl: r('dlBtn').bottom, h: innerHeight, scroll: document.documentElement.scrollWidth};
        });
        check(fold.grid < 330 && fold.dl <= fold.h, `phone: the pages start at ${Math.round(fold.grid)} px and Download is on screen`);
        check(fold.scroll <= 390, 'phone: no sideways scroll');
        eq(c.errors, [], 'no console errors on phone');
        await c.ctx.close();
      }
    } finally {
      await browser.close();
      server.close();
    }
  }
}

console.log(`\n${passes} passed, ${failures} failed${skips ? `, ${skips} skipped` : ''}`);
process.exit(failures ? 1 : 0);
