#!/usr/bin/env node
// Test suite for tools/pdf_sign.html (Sign PDF).
//
// The page promises that a signature lands in the signed file exactly where the person put it on screen -
// on rotated pages, on pages whose visible box does not start at 0,0, on pages whose own content leaves the
// graphics state skewed - and that the file is otherwise the same PDF: its text still selectable, its pages
// still the same size. The core suites run the page's DOM-free <script id="core"> block in plain Node.
// The write suite signs real PDFs with pdf-lib (the library and version the page loads) and checks the
// result with independent tools: poppler's pdftoppm renders the page and the ink must sit inside the box
// the person chose, pdftotext must still find the original words and the typed ones. The geometry suite
// checks the core's page formulas against pdf.js's own viewports. The browser suite drives the real page
// in headless Chromium with the CDN answered from node_modules (test/cdn_mirror.mjs), so nothing goes
// over the network.
//
//   npm i --no-save pdf-lib@1.17.1 pdfjs-dist@6.5.438   # once, for geometry, write and browser
//   node test/pdf_sign.mjs                    # everything
//   node test/pdf_sign.mjs ink write          # named suites only
//
// Suites: sniff, names, dates, text, ink, lift, content, labels (core, plain Node); geometry (pdfjs-dist);
// write (pdf-lib, pdftoppm, pdftotext from poppler-utils; skips without them); browser (Chromium, in
// test/pdf_sign_browser.mjs; its locked-file tests make their fixtures with Python's pypdf and skip without it).
// PDFJS_DIR / PDFLIB_DIR point at another node_modules if the packages live elsewhere.

import {readFileSync, writeFileSync, mkdtempSync, rmSync, existsSync} from 'fs';
import {fileURLToPath, pathToFileURL} from 'url';
import {dirname, join} from 'path';
import {createRequire} from 'module';
import {execFileSync, spawnSync} from 'child_process';
import {tmpdir} from 'os';
import zlib from 'zlib';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
const PAGE = process.env.PDF_SIGN_PAGE || join(ROOT, 'tools', 'pdf_sign.html');
const CORE_SUITES = ['sniff', 'names', 'dates', 'text', 'ink', 'lift', 'content', 'labels'];
const ALL = [...CORE_SUITES, 'geometry', 'write', 'browser'];
const picked = process.argv.slice(2).filter(a => !a.startsWith('--'));
const suites = picked.length ? picked : ALL;

let failures = 0, passes = 0, skips = 0;
const check = (ok, what, detail) => { if (ok) passes++; else { failures++; console.log(`  FAIL  ${what}${detail ? '\n          ' + detail : ''}`); } };
const eq = (got, want, what) => { const g = JSON.stringify(got), w = JSON.stringify(want); check(g === w, what, `got ${g}, want ${w}`); };
const near = (got, want, tol, what) => check(Math.abs(got - want) <= tol, what, `got ${got}, want ${want} ± ${tol}`);
const section = name => console.log(`\n=== ${name} ===`);
const skip = why => { skips++; console.log(`  skip  ${why}`); };

const html = readFileSync(PAGE, 'utf8');
const src = html.match(/<script id="core">([\s\S]*?)<\/script>/)[1];
const module_ = {exports: {}};
new Function('module', 'self', src)(module_, {});
const C = module_.exports;
const enc = s => new TextEncoder().encode(s);
const TMP = mkdtempSync(join(tmpdir(), 'pdfsign-'));
process.on('exit', () => rmSync(TMP, {recursive: true, force: true}));

function findModule(name, envVar) {
  for (const base of [ROOT, process.env[envVar], '/tmp/claude-0/deps'].filter(Boolean)) {
    try { return createRequire(join(base, 'x.js')).resolve(name); } catch (e) {}
  }
  return null;
}
const PDFLIB_PATH = findModule('pdf-lib', 'PDFLIB_DIR');
const PDFJS_PATH = (() => { const p = findModule('pdfjs-dist/package.json', 'PDFJS_DIR'); return p ? join(dirname(p), 'legacy', 'build', 'pdf.mjs') : null; })();
const PDFLib = PDFLIB_PATH ? createRequire(import.meta.url)(PDFLIB_PATH) : null;
const has = cmd => spawnSync('which', [cmd], {stdio: 'ignore'}).status === 0;

// ---------------------------------------------------------------------------------------------------
if (suites.includes('sniff')) {
  section('sniff');
  eq(C.sniff(enc('%PDF-1.7\n')), 'pdf', 'plain header');
  eq(C.sniff(Uint8Array.from('\xEF\xBB\xBF  \r\n%PDF-1.4', c => c.charCodeAt(0))), 'pdf', 'junk before the header (readers accept up to 1024 bytes)');
  eq(C.sniff(enc(' '.repeat(1100) + '%PDF-1.4')), 'other', 'header past 1024 bytes is not a PDF');
  eq(C.sniff(new Uint8Array(0)), 'empty', 'empty file');
  eq(C.sniff(Uint8Array.of(0x89, 0x50, 0x4E, 0x47, 13, 10, 26, 10)), 'image', 'PNG');
  eq(C.sniff(Uint8Array.of(0xFF, 0xD8, 0xFF, 0xE0)), 'image', 'JPEG');
  eq(C.sniff(enc('PK\x03\x04word/document.xml')), 'zip', 'a .docx is a zip');
  eq(C.sniff(enc('%PDF')), 'other', 'truncated header');
  eq(C.sniff(enc('hello')), 'other', 'text');
}

if (suites.includes('names')) {
  section('names');
  eq(C.signedName('Lease agreement.pdf'), 'Lease agreement-signed.pdf', 'plain');
  eq(C.signedName('SCAN0001.PDF'), 'SCAN0001-signed.pdf', 'upper-case extension');
  eq(C.signedName('C:\\Users\\me\\Downloads\\form.pdf'), 'form-signed.pdf', 'Windows path');
  eq(C.signedName('contract-signed.pdf'), 'contract-signed.pdf', 'signing a signed file does not stack the suffix');
  eq(C.signedName('Vertrag Müller.pdf'), 'Vertrag Müller-signed.pdf', 'non-ASCII kept');
  eq(C.signedName('契約書.pdf'), '契約書-signed.pdf', 'CJK kept');
  eq(C.signedName('a:b*c?.pdf'), 'a b c-signed.pdf', 'characters Windows refuses');
  eq(C.signedName('.pdf'), 'document-signed.pdf', 'nothing left');
  eq(C.signedName(''), 'document-signed.pdf', 'empty');
  eq(C.signedName(null), 'document-signed.pdf', 'null');
  eq(C.signedName('notes'), 'notes-signed.pdf', 'no extension');
  eq(C.signedName('report.final.pdf'), 'report.final-signed.pdf', 'dots inside');
}

if (suites.includes('dates')) {
  section('dates');
  eq(C.formatDate(2024, 2, 29, 'YYYY-MM-DD'), '2024-02-29', 'ISO, leap day');
  eq(C.formatDate(2026, 1, 5, 'DD.MM.YYYY'), '05.01.2026', 'German');
  eq(C.formatDate(2026, 1, 5, 'DD/MM/YYYY'), '05/01/2026', 'British');
  eq(C.formatDate(2026, 1, 5, 'MM/DD/YYYY'), '01/05/2026', 'American');
  eq(C.formatDate(2026, 12, 31, 'D MMMM YYYY'), '31 December 2026', 'long, day first');
  eq(C.formatDate(2026, 7, 4, 'MMMM D, YYYY'), 'July 4, 2026', 'long, month first');
  eq(C.formatDate(999, 1, 1, 'YYYY-MM-DD'), '999-01-01', 'odd year passes through');
  eq(C.formatDate(2026, 9, 3, 'D MMM YYYY'), '3 Sep 2026', 'short month, day first');
  eq(C.formatDate(2026, 9, 3, 'MMM D, YYYY'), 'Sep 3, 2026', 'short month, month first');
  check(Object.values(C.SHORTER_DATE).every(f => /MMM/.test(f) && C.DATE_FORMATS.includes(f)), 'a shortened date keeps its month in letters and is an offered format');
  eq(C.defaultDateFormat('en-US'), 'MMMM D, YYYY', 'en-US: month spelled out, 01/05 is ambiguous');
  eq(C.defaultDateFormat('en'), 'MMMM D, YYYY', 'bare en (browsers on US defaults)');
  eq(C.defaultDateFormat('en-GB'), 'D MMMM YYYY', 'en-GB');
  eq(C.defaultDateFormat('en-AU'), 'D MMMM YYYY', 'en-AU');
  eq(C.defaultDateFormat('EN_in'), 'D MMMM YYYY', 'underscore and case');
  eq(C.defaultDateFormat('de-DE'), 'DD.MM.YYYY', 'de-DE');
  eq(C.defaultDateFormat('de-CH'), 'DD.MM.YYYY', 'de-CH');
  eq(C.defaultDateFormat('fr-FR'), 'DD/MM/YYYY', 'fr-FR');
  eq(C.defaultDateFormat('fr-CA'), 'YYYY-MM-DD', 'fr-CA');
  eq(C.defaultDateFormat('sv-SE'), 'YYYY-MM-DD', 'sv-SE');
  eq(C.defaultDateFormat('nl-BE'), 'DD/MM/YYYY', 'nl-BE');
  eq(C.defaultDateFormat('ja-JP'), 'YYYY-MM-DD', 'ja-JP');
  eq(C.defaultDateFormat(''), 'YYYY-MM-DD', 'unknown -> ISO');
  check(C.DATE_FORMATS.includes(C.defaultDateFormat('nl-NL')), 'every default is an offered format');
}

if (suites.includes('text')) {
  section('text');
  eq(C.winAnsi('Jane Doe'), [...'Jane Doe'].map(c => c.charCodeAt(0)), 'ASCII');
  eq(C.winAnsi('Müller'), [0x4D, 0xFC, 0x6C, 0x6C, 0x65, 0x72], 'Latin-1 umlaut');
  eq(C.winAnsi('Mu\u0308ller'), [0x4D, 0xFC, 0x6C, 0x6C, 0x65, 0x72], 'decomposed umlaut is composed first');
  eq(C.winAnsi('€5 – “ok”'), [0x80, 0x35, 0x20, 0x96, 0x20, 0x93, 0x6F, 0x6B, 0x94], 'WinAnsi 0x80-0x9F block');
  eq(C.winAnsi('Łukasz'), null, 'Ł is not in WinAnsi');
  eq(C.winAnsi('张伟'), null, 'CJK is not in WinAnsi');
  eq(C.winAnsi('ok 👍'), null, 'emoji');
  eq(C.winAnsi('a\tb'), [0x61, 0x20, 0x62], 'tab becomes a space');
  eq(C.winAnsi(''), [], 'empty');
  eq(C.hex([0x28, 0x29, 0x5C]), '<28295C>', 'hex string escapes nothing');
}

if (suites.includes('ink')) {
  section('ink');
  const line = (x0, y0, x1, y1, n, dt) => Array.from({length: n + 1}, (_, i) => [x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n, i * (dt || 8), 0.5]);
  eq(C.inkFromStrokes([], 2.5, false), null, 'no strokes');
  eq(C.inkFromStrokes([[[10, 10, 0, 0.5]]], 2.5, false), null, 'a tap is not a signature');
  eq(C.inkFromStrokes([line(10, 10, 12, 11, 3)], 2.5, false), null, 'a speck is not a signature');
  const ink = C.inkFromStrokes([line(20, 40, 220, 60, 60), line(40, 90, 60, 10, 30)], 2.5, false);
  check(ink && ink.shapes.length > 3, 'two strokes give ink');
  // the outline's box is the strokes' box plus half a pen width all round
  near(ink.w, 200 + 2.5, 1.2, 'ink width = stroke span + pen width (approx.)');
  near(ink.h, 80 + 2.5, 1.2, 'ink height = stroke span + pen width (approx.)');
  const b = C.shapesBounds(ink.shapes);
  near(b.x, 0, 0.01, 'ink moved to x = 0'); near(b.y, 0, 0.01, 'ink moved to y = 0');
  // every polygon clockwise on screen (positive shoelace with y down), so nonzero fill unions them
  const area = p => { let a = 0; for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length]; a += p[i][0] * q[1] - q[0] * p[i][1]; } return a; };
  check(ink.shapes.filter(s => s.p).every(s => area(s.p) >= 0), 'all polygons wound the same way');
  // a hairpin turn splits the stroke so the inner edge cannot fold
  const hair = [...line(10, 10, 100, 10, 30), ...line(100, 10, 10, 12, 30).slice(1)];
  const hs = C.strokeShapes(hair, 4, false);
  check(hs.filter(s => s.c).length >= 3, 'a hairpin gets a round join');
  // speed thins the line, pressure thickens it
  const slow = C.inkWidths(line(0, 0, 100, 0, 100, 20), 3, false), fast = C.inkWidths(line(0, 0, 400, 0, 20, 2), 3, false);
  check(slow[slow.length - 1] > fast[fast.length - 1] * 1.5, 'fast strokes are thinner', `slow ${slow.at(-1)} fast ${fast.at(-1)}`);
  const press = C.inkWidths([[0, 0, 0, 1], [5, 0, 10, 1], [10, 0, 20, 1]], 3, true);
  const light = C.inkWidths([[0, 0, 0, 0.1], [5, 0, 10, 0.1], [10, 0, 20, 0.1]], 3, true);
  check(press[2] > light[2] * 2, 'a stylus pressing harder draws wider');
  const mouse = C.inkWidths([[0, 0, 0, 0.5], [5, 0, 10, 0.5]], 3, true);
  check(mouse[1] > 2, 'mice report 0.5 for "no pressure": speed is used instead');
  // svg and pdf paths come from the same numbers
  const svg = C.shapesSvg([{c: [10, 10, 5]}], 2);
  check(svg.startsWith('M30 20C') && svg.endsWith('Z'), 'circle as Béziers, scaled', svg);
  const pdf = C.shapesPdf([{p: [[0, 0], [10, 0], [10, 5]]}], 1, 20);
  eq(pdf, '0 20 m\n10 20 l\n10 15 l\nh', 'polygon flipped to y up');
  check(C.MARKS.check.shapes.length > 3 && C.MARKS.cross.shapes.length > 3, 'tick and cross exist as ink');
}

if (suites.includes('lift')) {
  section('lift');
  // A 100 x 40 "photo": warm grey paper with noise, a dark blue-ish stroke across the middle, a shadow at one side.
  const w = 100, h = 40, px = new Uint8ClampedArray(w * h * 4);
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4, shade = x < 10 ? 150 : 205;
    let r = shade + rnd() * 12, g = shade - 4 + rnd() * 12, bb = shade - 14 + rnd() * 12;
    if (y >= 18 && y <= 21 && x >= 20 && x <= 80) { r = 40; g = 45; bb = 70; }
    px[i] = r; px[i + 1] = g; px[i + 2] = bb; px[i + 3] = 255;
  }
  const cover = C.lift(px, w, h, [0, 0, 0.5]);
  const a = (x, y) => px[(y * w + x) * 4 + 3];
  eq(a(50, 19), 255, 'pen stays opaque');
  eq(a(50, 5), 0, 'paper becomes transparent');
  check(a(5, 5) < 140, 'a soft shadow fades rather than turning to ink', 'alpha ' + a(5, 5));
  eq([px[(19 * w + 50) * 4], px[(19 * w + 50) * 4 + 1], px[(19 * w + 50) * 4 + 2]], [0, 0, 128], 'ink takes the chosen colour');
  check(cover > 0.04 && cover < 0.25, 'coverage reported', String(cover));
  const bounds = C.alphaBounds(px, w, h, 128);
  eq(bounds, {x: 20, y: 18, w: 61, h: 4}, 'the trimmed box is the stroke');
  // a hard shadow: the right half of the sheet in shade (paper 200 -> 95), a stroke running through both halves,
  // and a dark table showing along the top edge
  {
    const W = 160, H = 60, q = new Uint8ClampedArray(W * H * 4);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      let v = y < 4 ? 35 : 200 - (x > 80 ? 105 * Math.min(1, (x - 80) / 20) : 0) + (rnd() * 10 - 5);
      if (y >= 28 && y <= 31 && x >= 20 && x <= 140) v = (y < 4 ? v : (x > 80 ? 30 : 55));
      q[i] = q[i + 1] = q[i + 2] = v; q[i + 3] = 255;
    }
    C.lift(q, W, H, [0, 0, 0]);
    const A = (x, y) => q[(y * W + x) * 4 + 3];
    check(A(130, 15) < 30, 'shaded paper stays paper', 'alpha ' + A(130, 15));
    check(A(130, 29) > 200, 'pen in the shade is still ink', 'alpha ' + A(130, 29));
    check(A(40, 29) > 200, 'pen in the light is ink', 'alpha ' + A(40, 29));
    check(A(60, 2) < 60, 'a dark strip along the edge (the table) is not ink', 'alpha ' + A(60, 2));
    const bb = C.alphaBounds(q, W, H, 128);
    check(bb && bb.y >= 26 && bb.y + bb.h <= 34 && bb.x >= 18 && bb.x + bb.w <= 143, 'trimmed to the pen alone', JSON.stringify(bb));
  }
  const blank = new Uint8ClampedArray(20 * 20 * 4).fill(230);
  C.lift(blank, 20, 20);
  eq(C.alphaBounds(blank, 20, 20), null, 'a blank sheet has no ink');
}

if (suites.includes('content')) {
  section('content');
  const m = (r, box) => C.itemMatrix([0, 0, 600, 800], r, box).map(v => Math.round(v * 1000) / 1000);
  eq(m(0, {x: 100, y: 200, w: 50, h: 20}), [1, 0, 0, 1, 100, 580], 'no rotation: bottom-left of the box, y up');
  eq(m(90, {x: 100, y: 200, w: 50, h: 20}), [0, 1, -1, 0, 220, 100], '/Rotate 90');
  eq(m(180, {x: 100, y: 200, w: 50, h: 20}), [-1, 0, 0, -1, 500, 220], '/Rotate 180');
  eq(m(270, {x: 100, y: 200, w: 50, h: 20}), [0, -1, 1, 0, 380, 700], '/Rotate 270');
  eq(C.normRotate(-90), 270, 'negative rotation'); eq(C.normRotate(450), 90, 'over 360'); eq(C.normRotate('180'), 180, 'string');
  eq(C.displaySize([0, 0, 612, 792], 90), {w: 792, h: 612}, 'rotated page is shown landscape');
  eq(C.fitBox({x: -10, y: 700, w: 100, h: 200}, 612, 792), {x: 0, y: 592, w: 100, h: 200}, 'slid back onto the page');
  eq(C.fitBox({x: 0, y: 0, w: 1224, h: 100}, 612, 792), {x: 0, y: 0, w: 612, h: 50}, 'shrunk to fit, proportions kept');
  const ink = {kind: 'ink', box: {x: 10, y: 10, w: 100, h: 50}, color: [0, 0, 0.5], ink: {w: 10, h: 5, shapes: [{p: [[0, 0], [10, 0], [10, 5]]}]}};
  const s = C.itemContent(ink, [0, 0, 600, 800], 0, {});
  check(s.startsWith('q\n1 0 0 1 10 740 cm\n0 0 0.5 rg\n') && s.endsWith('\nf\nQ'), 'ink: q, cm, colour, path, fill, Q', s);
  const t = C.itemContent({kind: 'text', box: {x: 0, y: 0, w: 80, h: 12}, size: 10, bytes: [72, 105], color: [0, 0, 0]}, [0, 0, 600, 800], 0, {font: '/SigF-1'});
  check(t.includes('/SigF-1 10 Tf') && t.includes('<4869> Tj') && t.includes('0.8 2.5 Td'), 'text: font, size, baseline', t);
  const im = C.itemContent({kind: 'image', box: {x: 0, y: 0, w: 80, h: 30}}, [0, 0, 600, 800], 0, {image: '/Sig-2'});
  check(im.includes('80 0 0 30 0 0 cm\n/Sig-2 Do'), 'image: unit square scaled to the box', im);
  eq(C.parseHex('#123'), [0x11 / 255, 0x22 / 255, 0x33 / 255], 'short hex');
  eq(C.parseHex('nope'), null, 'not a colour');
}

if (suites.includes('labels')) {
  section('labels');
  const T = (s, x, base, size, w) => ({s, x, base, size: size || 11, w: w || s.length * (size || 11) * 0.5});
  const at = (texts, kind) => C.labelSpots(texts, kind).map(p => [Math.round(p.x), Math.round(p.base), p.after]);
  eq(at([T('Parent / guardian signature:', 72, 372, 11.5, 140)], 'sig'), [[218, 372, true]], 'a label with a colon is filled to its right, on its baseline');
  eq(at([T('Tenant signature', 68, 434, 10, 80)], 'sig'), [[68, 423, false]], 'a label under a rule is filled above it');
  eq(at([T('Date:', 450, 372, 11.5, 26)], 'date'), [[482, 372, true]], 'Date:');
  eq(at([T('Datum:', 300, 500, 10, 30)], 'date'), [[335, 500, true]], 'German');
  eq(at([T('Unterschrift', 60, 600, 10, 50)], 'sig'), [[60, 589, false]], 'German signature label');
  eq(at([T('SIGNED by the Tenant:', 60, 540, 11, 120)], 'sig'), [[186, 540, true]], '"Signed by"');
  eq(at([T('Signature ______________', 60, 500, 10, 140)], 'sig'), [[118, 500, true]], 'a label carrying its own blank is filled on the blank');
  eq(at([T('By signing this agreement the tenant confirms that he has read every clause.', 60, 300)], 'sig'), [], 'a sentence that mentions signing is not a label');
  eq(at([T('Date:', 400, 300)], 'sig'), [], 'a date label is not a signature spot');
  eq(at([T('Date of birth', 60, 300)], 'date'), [], '"Date of birth" is not where the signing date goes');
  eq(at([T('Updated', 60, 300)], 'date'), [], 'words ending in "date" do not count');
  eq(at([T('Signature:', 60, 600), T('Signature:', 60, 300)], 'sig').map(p => p[1]), [300, 600], 'spots in reading order');
  eq(at([], 'sig'), [], 'no text');
  eq(at([T('Name of child:', 72, 420, 11.5, 70), T('Parent / guardian signature:', 72, 470, 11.5, 140), T('Date:', 450, 470, 11.5, 26)], 'text'), [[148, 420, true]],
    'a text box goes to a free label with a colon, never to the signature or date label');
  eq(at([T('Westbrook Primary School visit to the museum', 72, 200)], 'text'), [], 'an ordinary line is not a label');
  // rules: a 60 x 6 strip with text-like specks, then a rule from x = 25 on row 3
  const g = new Uint8Array(60 * 6).fill(255);
  for (const x of [2, 3, 6, 9, 10]) g[1 * 60 + x] = 40;
  for (let x = 25; x < 60; x++) g[3 * 60 + x] = 60;
  eq(C.ruleStart(g, 60, 6, 20), {x: 25, y: 3, len: 35}, 'a rule is found where it starts, past the glyph specks, with its length');
  eq(C.ruleStart(g, 60, 6, 40), null, 'shorter than the minimum is no rule');
  const u = new Uint8Array(30 * 2).fill(255);
  for (let x = 0; x < 30; x += 3) { u[30 + x] = 0; u[30 + x + 1] = 0; }
  eq(C.ruleStart(u, 30, 2, 10), null, 'a dotted line with gaps is not taken for a solid rule');
  // blank spots: a 10 x 6 grid with text in rows 0-2 and a placed item at (6..9, 4..5)
  const grid = new Array(60).fill(false);
  for (let y = 0; y < 3; y++) for (let x = 0; x < 10; x++) grid[y * 10 + x] = true;
  for (let y = 4; y < 6; y++) for (let x = 6; x < 10; x++) grid[y * 10 + x] = true;
  eq(C.blankSpot(grid, 10, 6, 3, 2, 8, 2), {x: 3, y: 3}, 'the blank place nearest the wanted centre, clear of text and of what is placed');
  eq(C.blankSpot(grid, 10, 6, 3, 4, 5, 3), null, 'no room: null');
}

// ---------------------------------------------------------------------------------------------------
async function pdfjs() {
  if (!PDFJS_PATH || !existsSync(PDFJS_PATH)) return null;
  return import(pathToFileURL(PDFJS_PATH).href);
}

if (suites.includes('geometry')) {
  section('geometry');
  const P = await pdfjs();
  if (!P || !PDFLib) skip('pdfjs-dist and pdf-lib not installed');
  else {
    const {PDFDocument, degrees} = PDFLib;
    const doc = await PDFDocument.create();
    const specs = [];
    for (const [media, crop] of [[[0, 0, 612, 792], null], [[100, 100, 712, 892], [150, 150, 500, 600]], [[-200, -300, 400, 500], null]]) {
      for (const r of [0, 90, 180, 270]) {
        const p = doc.addPage([10, 10]);
        p.setMediaBox(media[0], media[1], media[2] - media[0], media[3] - media[1]);
        if (crop) p.setCropBox(crop[0], crop[1], crop[2] - crop[0], crop[3] - crop[1]);
        p.setRotation(degrees(r));
        specs.push({media, crop, r});
      }
    }
    const bytes = await doc.save();
    const pdf = await P.getDocument({data: bytes, verbosity: 0}).promise;
    for (let i = 0; i < specs.length; i++) {
      const page = await pdf.getPage(i + 1);
      const vp = page.getViewport({scale: 1});
      const ds = C.displaySize(page.view, page.rotate);
      const what = `media ${specs[i].media} crop ${specs[i].crop} rot ${specs[i].r}`;
      check(Math.abs(ds.w - vp.width) < 1e-6 && Math.abs(ds.h - vp.height) < 1e-6, 'size matches pdf.js: ' + what, JSON.stringify([ds, vp.width, vp.height]));
      let worst = 0;
      for (const [dx, dy] of [[0, 0], [17, 29], [ds.w, ds.h], [ds.w / 3, ds.h - 1]]) {
        const a = C.displayToUser(page.view, page.rotate, dx, dy), b = vp.convertToPdfPoint(dx, dy);
        worst = Math.max(worst, Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]));
      }
      check(worst < 1e-6, 'display -> user matches pdf.js: ' + what, 'off by ' + worst);
    }
  }
}

// Render page `pi` of a PDF with poppler at 72 dpi (1 px = 1 pt) and return the bounding box of
// pixels darker than the threshold in display space - pdftoppm applies /Rotate and the CropBox itself.
function inkBox(bytes, pi, pred) {
  const f = join(TMP, 'r.pdf'); writeFileSync(f, bytes);
  execFileSync('pdftoppm', ['-r', '72', '-f', String(pi + 1), '-l', String(pi + 1), '-singlefile', '-cropbox', f, join(TMP, 'r')]);
  const buf = readFileSync(join(TMP, 'r.ppm'));
  // P6\n<w> <h>\n255\n
  let off = 0, fields = [];
  while (fields.length < 4) { let s = ''; while (buf[off] !== 0x0A && buf[off] !== 0x20) s += String.fromCharCode(buf[off++]); off++; if (s) fields.push(s); }
  const W = +fields[1], H = +fields[2];
  let x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = off + (y * W + x) * 3;
    if (pred(buf[i], buf[i + 1], buf[i + 2])) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  }
  return {W, H, box: x1 < 0 ? null : {x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1}};
}
const isBlue = (r, g, b) => b > 150 && r < 90 && g < 90;
const pdftotext = bytes => { const f = join(TMP, 't.pdf'); writeFileSync(f, bytes); return execFileSync('pdftotext', ['-layout', f, '-']).toString(); };

if (suites.includes('write')) {
  section('write');
  const P = await pdfjs();
  if (!PDFLib || !P) skip('pdf-lib / pdfjs-dist not installed');
  else if (!has('pdftoppm') || !has('pdftotext')) skip('poppler-utils (pdftoppm, pdftotext) not installed');
  else {
    const {PDFDocument, degrees, StandardFonts, rgb, pushGraphicsState, concatTransformationMatrix, setFillingRgbColor} = PDFLib;
    // A page per awkward case. Each has grey words on it and a content stream that ends with the
    // graphics state skewed and filled red (no closing Q), which a careless signer would inherit.
    const doc = await PDFDocument.create();
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const cases = [
      {name: 'plain Letter', media: [0, 0, 612, 792], crop: null, r: 0},
      {name: '/Rotate 90', media: [0, 0, 612, 792], crop: null, r: 90},
      {name: '/Rotate 180', media: [0, 0, 595, 842], crop: null, r: 180},
      {name: '/Rotate 270', media: [0, 0, 595, 842], crop: null, r: 270},
      {name: 'offset MediaBox + CropBox', media: [100, 100, 712, 892], crop: [150, 150, 500, 600], r: 0},
      {name: 'negative origin, rotated', media: [-300, -400, 312, 392], crop: null, r: 90}
    ];
    for (const c of cases) {
      const p = doc.addPage([10, 10]);
      p.setMediaBox(c.media[0], c.media[1], c.media[2] - c.media[0], c.media[3] - c.media[1]);
      if (c.crop) p.setCropBox(c.crop[0], c.crop[1], c.crop[2] - c.crop[0], c.crop[3] - c.crop[1]);
      p.setRotation(degrees(c.r));
      const vx = (c.crop || c.media)[0], vy = (c.crop || c.media)[1];
      p.drawText('Original words ' + c.name.replace(/[^A-Za-z0-9 ]+/g, '').replace(/ +/g, ' '), {x: vx + 20, y: vy + 60, size: 11, font, color: rgb(0.6, 0.6, 0.6)});
      p.pushOperators(pushGraphicsState(), concatTransformationMatrix(0.5, 0.2, 0, 0.5, 40, 40), setFillingRgbColor(1, 0, 0));
    }
    const bytes = await doc.save();
    const pdf = await P.getDocument({data: bytes.slice(), verbosity: 0}).promise;
    const blue = [0, 0, 1];
    const ink = C.inkFromStrokes([Array.from({length: 41}, (_, i) => [i * 5, 20 + 15 * Math.sin(i / 4), i * 10, 0.5])], 3, false);
    const items = [];
    const views = [];
    for (let i = 0; i < cases.length; i++) {
      const pg = await pdf.getPage(i + 1);
      views.push({view: pg.view, rotate: pg.rotate, size: C.displaySize(pg.view, pg.rotate)});
      items.push({page: i, view: pg.view, rotate: pg.rotate, kind: 'ink', color: blue, ink, box: {x: 60, y: 80, w: 150, h: 150 * ink.h / ink.w}});
    }
    const out = await C.signPdf(PDFLib, bytes, items);
    for (let i = 0; i < cases.length; i++) {
      const r = inkBox(out, i, isBlue);
      const want = items[i].box;
      check(Math.abs(r.W - views[i].size.w) <= 1 && Math.abs(r.H - views[i].size.h) <= 1, `${cases[i].name}: page keeps its size`, `${r.W}x${r.H} vs ${views[i].size.w}x${views[i].size.h}`);
      check(r.box && Math.abs(r.box.x - want.x) <= 2 && Math.abs(r.box.y - want.y) <= 2 && Math.abs(r.box.w - want.w) <= 3 && Math.abs(r.box.h - want.h) <= 3,
        `${cases[i].name}: ink lands in the box the person chose`, JSON.stringify({got: r.box, want}));
    }
    const text = pdftotext(out);
    const missing = cases.filter(c => !text.includes('Original words ' + c.name.replace(/[^A-Za-z0-9 ]+/g, '').replace(/ +/g, ' '))).map(c => c.name);
    eq(missing, [], 'original text still extractable on every page');
    const before = await PDFDocument.load(bytes), after = await PDFDocument.load(out);
    eq(after.getPageCount(), before.getPageCount(), 'same page count');
    check(after.getPages().every((p, i) => JSON.stringify(p.getMediaBox()) === JSON.stringify(before.getPages()[i].getMediaBox()) && p.getRotation().angle === before.getPages()[i].getRotation().angle), 'MediaBox and /Rotate untouched');

    // text, image and marks in one go, on a rotated page
    const d2 = await PDFDocument.create();
    const p2 = d2.addPage([612, 792]); p2.setRotation(degrees(90));
    const b2 = await d2.save();
    const view = [0, 0, 612, 792];
    const pngBytes = greenPng(16, 16);
    const mixed = [
      {page: 0, view, rotate: 90, kind: 'text', text: 'Jürgen Müller – 05.01.2026', size: 14, color: [0, 0, 0], box: {x: 50, y: 50, w: 250, h: 14 * C.TEXT_LINE}},
      {page: 0, view, rotate: 90, kind: 'image', png: pngBytes, box: {x: 400, y: 300, w: 64, h: 64}},
      {page: 0, view, rotate: 90, kind: 'image', png: pngBytes, box: {x: 500, y: 300, w: 32, h: 32}},
      {page: 0, view, rotate: 90, kind: 'ink', ink: C.MARKS.check, color: [0, 0, 1], box: {x: 300, y: 400, w: 40, h: 40}}
    ];
    const o2 = await C.signPdf(PDFLib, b2, mixed);
    check(pdftotext(o2).includes('Jürgen Müller – 05.01.2026'), 'typed text is real, extractable text (WinAnsi, with umlauts and an en dash)');
    const r2 = inkBox(o2, 0, isBlue);
    check(r2.box && Math.abs(r2.box.x - 300) <= 6 && Math.abs(r2.box.y - 400) <= 6, 'tick lands in its box on a rotated page', JSON.stringify(r2.box));
    const doc2 = await PDFDocument.load(o2);
    const xo = doc2.getPage(0).node.Resources().lookup(PDFLib.PDFName.of('XObject'));
    const refs = new Set(xo.entries().map(([, v]) => v.toString()));
    eq(refs.size, 1, 'the same picture placed twice is stored once');
    let threw = false; try { await C.signPdf(PDFLib, b2, [{...mixed[0], text: 'Łódź'}]); } catch (e) { threw = true; }
    check(threw, 'text outside WinAnsi is refused by the writer (the page draws it as an image)');

    // a page picture for files that cannot be edited in place
    const o3 = await C.imagePdf(PDFLib, [{jpg: tinyJpeg(), w: 300, h: 400}], [{page: 0, kind: 'ink', ink, color: blue, box: {x: 20, y: 30, w: 100, h: 100 * ink.h / ink.w}}]);
    const r3 = inkBox(o3, 0, isBlue);
    check(r3.W === 300 && r3.H === 400, 'image copy keeps the page size in points', `${r3.W}x${r3.H}`);
    check(r3.box && Math.abs(r3.box.x - 20) <= 2 && Math.abs(r3.box.y - 30) <= 2, 'and the ink lands where it was put', JSON.stringify(r3.box));
  }
}

// A solid green w x h RGBA PNG, built by hand (zlib for the pixels, CRC per chunk).
function greenPng(w, h) {
  const crcT = Array.from({length: 256}, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = b => { let c = 0xFFFFFFFF; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
  const chunk = (type, data) => { const t = Buffer.from(type), len = Buffer.alloc(4), c = Buffer.alloc(4); len.writeUInt32BE(data.length); c.writeUInt32BE(crc(Buffer.concat([t, data]))); return Buffer.concat([len, t, data, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) raw.set([0, 160, 0, 255], y * (w * 4 + 1) + 1 + x * 4);
  return new Uint8Array(Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
}

// An 8 x 8 grey baseline JPEG, so the image-copy path needs no fixture file.
function tinyJpeg() {
  return Uint8Array.from(Buffer.from(
    '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAYEBQYFBAYGBQYHBwYIChAKCgkJChQODwwQFxQYGBcUFhYaHSUfGhsjHBYWICwgIyYnKSopGR8tMC0oMCUoKSj/2wBDAQcHBwoIChMKChMoGhYaKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCj/wAARCAAIAAgDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwD2CiiigD//2Q==', 'base64'));
}

// ---------------------------------------------------------------------------------------------------
if (suites.includes('browser')) {
  section('browser');
  const browserTests = join(HERE, 'pdf_sign_browser.mjs');
  if (!existsSync(browserTests)) skip('test/pdf_sign_browser.mjs missing');
  else {
    const {run} = await import(pathToFileURL(browserTests).href);
    await run({C, PDFLib, ROOT, TMP, check, eq, skip, inkBox, pdftotext, has});
  }
}

console.log(`\n${passes} passed, ${failures} failed${skips ? `, ${skips} skipped` : ''}`);
process.exit(failures ? 1 : 0);
