#!/usr/bin/env node
// Test suite for tools/pdf_page_rotator.html (Rotate PDF Pages).
//
// The page promises that the file it hands back opens with every page turned the way its
// thumbnail showed, and is otherwise the same file: it appends the changed page objects as an
// incremental update (ISO 32000-1, 7.5.6) instead of rewriting the document, so the original
// bytes, metadata, signatures and encryption stay as they were. This suite runs the page's
// DOM-free <script id="core"> block in Node and reads every written file back with two readers
// the page does not use for writing: poppler's pdfinfo (per-page "rot") and pdf.js (the page's
// own previewer, which follows the cross-reference chain exactly). Locked files are made with
// pypdf; a missing pdfinfo or pypdf skips its checks with a note.
//
//   npm i --no-save pdf-lib@1.17.1 pdfjs-dist@6.5.438   # once, for the write suites
//   node test/pdf_page_rotator.mjs                       # everything
//   node test/pdf_page_rotator.mjs ranges upright        # named suites only
//
// Suites: sniff, angles, ranges, names, upright, sample, update, write, locked, damaged, large.

import {readFileSync, writeFileSync, mkdtempSync, rmSync} from 'fs';
import {fileURLToPath} from 'url';
import {dirname, join} from 'path';
import {createRequire} from 'module';
import {tmpdir} from 'os';
import {execFileSync} from 'child_process';

const HERE = dirname(fileURLToPath(import.meta.url));
const PAGE = process.env.ROTATOR_PAGE || join(HERE, '..', 'tools', 'pdf_page_rotator.html');
const ALL = ['sniff', 'angles', 'ranges', 'names', 'upright', 'sample', 'update', 'write', 'locked', 'damaged', 'large'];
const picked = process.argv.slice(2).filter(a => !a.startsWith('--'));
const suites = picked.length ? picked : ALL;

let failures = 0, passes = 0;
const check = (ok, what, detail) => { if (ok) passes++; else { failures++; console.log(`  FAIL  ${what}${detail ? '\n          ' + detail : ''}`); } };
const eq = (got, want, what) => { const g = JSON.stringify(got), w = JSON.stringify(want); check(g === w, what, `got ${g}, want ${w}`); };
const section = name => console.log(`\n=== ${name} ===`);
const note = s => console.log(`  note  ${s}`);

const html = readFileSync(PAGE, 'utf8');
const src = html.match(/<script id="core">([\s\S]*?)<\/script>/)[1];
const module_ = {exports: {}};
new Function('module', 'self', src)(module_, {});
const C = module_.exports;

const req = createRequire(join(HERE, '..', 'x.js'));
let PDFLib = null, pdfjs = null;
try { PDFLib = req('pdf-lib'); } catch (e) {}
try { pdfjs = await import(join(HERE, '..', 'node_modules', 'pdfjs-dist', 'legacy', 'build', 'pdf.mjs')); } catch (e) {}
const has = cmd => { try { execFileSync('sh', ['-c', `command -v ${cmd}`]); return true; } catch (e) { return false; } };
const POPPLER = has('pdfinfo');
let PYPDF = false;
try { execFileSync('python3', ['-c', 'import pypdf']); PYPDF = true; } catch (e) {}

const TMP = mkdtempSync(join(tmpdir(), 'rotator-'));
process.on('exit', () => rmSync(TMP, {recursive: true, force: true}));
const enc = s => new TextEncoder().encode(s);
const latin = u8 => Buffer.from(u8).toString('latin1');

// ---------------------------------------------------------------- independent readers
function popplerRot(bytes, password) {
  const f = join(TMP, `p${Math.random().toString(36).slice(2)}.pdf`);
  writeFileSync(f, bytes);
  const out = execFileSync('pdfinfo', [...(password ? ['-upw', password] : []), '-f', '1', '-l', '100000', f], {encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe']});
  return [...out.matchAll(/^Page\s+\d+ rot:\s+(\d+)/gm)].map(m => +m[1]);
}
function popplerInfo(bytes, password) {
  const f = join(TMP, `i${Math.random().toString(36).slice(2)}.pdf`);
  writeFileSync(f, bytes);
  return execFileSync('pdfinfo', [...(password ? ['-upw', password] : []), f], {encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe']});
}
async function pdfjsRot(bytes, password) {
  const task = pdfjs.getDocument({data: new Uint8Array(bytes), password, verbosity: 0, isEvalSupported: false}), doc = await task.promise;
  const r = [];
  for (let i = 1; i <= doc.numPages; i++) r.push((await doc.getPage(i)).rotate);
  const text = (await (await doc.getPage(1)).getTextContent()).items.map(i => i.str).join(' ');
  await task.destroy();
  return {rot: r, text};
}
async function rotate(bytes, turns) {
  const info = await C.inspect(PDFLib, bytes);
  return {info, ...(await C.write(PDFLib, bytes, info, turns))};
}
// Every reader must see the expected /Rotate on every page, and an incremental update must keep
// every original byte in front.
async function readBack(what, original, out, want, password) {
  if (out.method === 'incremental') {
    check(Buffer.compare(Buffer.from(out.bytes.subarray(0, original.length)), Buffer.from(original)) === 0, `${what}: original bytes untouched`);
    check(out.bytes.length - original.length < 2000 + 400 * want.length, `${what}: grows by a small tail`, `${out.bytes.length - original.length} bytes`);
  }
  if (POPPLER) eq(popplerRot(out.bytes, password), want, `${what}: pdfinfo rotations`);
  if (pdfjs) eq((await pdfjsRot(out.bytes, password)).rot, want, `${what}: pdf.js rotations`);
  const again = await C.inspect(PDFLib, out.bytes);
  eq(again.rotations, want, `${what}: pdf-lib rotations`);
}

// ---------------------------------------------------------------- suites
if (suites.includes('sniff')) {
  section('sniff');
  check(C.isPdf(enc('%PDF-1.7\n')), 'plain header');
  check(C.isPdf(enc('\xEF\xBB\xBF junk\r\n%PDF-1.4')), 'leading junk within 1024 bytes');
  check(!C.isPdf(enc(' '.repeat(1100) + '%PDF-1.4')), 'header past 1024 bytes');
  check(!C.isPdf(enc('')), 'empty');
  check(!C.isPdf(enc('%PDF')), 'cut-off header');
  check(!C.isPdf(enc('%pdf-1.4')), 'lower case is not a header');
  eq(C.sniff(new Uint8Array(0)), 'an empty file', 'empty named');
  eq(C.sniff(new Uint8Array([0x89, 0x50, 0x4E, 0x47, 13, 10])), 'a PNG image', 'PNG named');
  eq(C.sniff(new Uint8Array([0xFF, 0xD8, 0xFF, 0xE0])), 'a JPEG image', 'JPEG named');
  eq(C.sniff(enc('PK\x03\x04')), 'a ZIP or Office document', 'DOCX named');
  eq(C.sniff(enc('  <!doctype html>')), 'a web page or XML file', 'HTML named');
  eq(C.sniff(enc('hello')), 'not a PDF', 'text');
  check(C.accepts({name: 'Scan.PDF', type: ''}), 'upper-case extension, no type (the old page refused it)');
  check(C.accepts({name: 'download', type: 'application/pdf'}), 'no extension, PDF type');
  check(C.accepts({name: 'x', type: ''}), 'unknown type is sniffed, not refused');
  check(!C.accepts({name: 'photo.jpg', type: 'image/jpeg'}), 'photo refused before reading');
}

if (suites.includes('angles')) {
  section('angles');
  for (const [i, o] of [[0, 0], [90, 90], [180, 180], [270, 270], [360, 0], [450, 90], [-90, 270], [-270, 90], [-360, 0],
    [45, 0], [91, 0], ['90', 90], [NaN, 0], [undefined, 0], [null, 0], [Infinity, 0], [720 + 180, 180]]) eq(C.norm(i), o, `norm(${i})`);
  eq(C.plan([0, 90, 180, 270], [90, 90, 270, 0]), [{index: 0, from: 0, to: 90}, {index: 1, from: 90, to: 180}, {index: 2, from: 180, to: 90}], 'turns add to the file\'s own /Rotate');
  eq(C.plan([90], [360]), [], 'four quarter turns is no change');
  eq(C.plan([0, 0], [-90, 540]), [{index: 0, from: 0, to: 270}, {index: 1, from: 0, to: 180}], 'negative and over-turned');
  eq(C.summary([], 3), 'No page turned yet', 'summary none');
  eq(C.summary([{}], 1), '1 of 1 page turned', 'summary one');
  eq(C.summary([{}, {}], 12), '2 of 12 pages turned', 'summary many');
  eq([0, 90, 180, 270, -90].map(C.turnLabel), ['', '90° right', '180°', '90° left', '90° left'], 'turn labels');
}

if (suites.includes('ranges')) {
  section('ranges');
  const p = (t, n) => { const r = C.parseRange(t, n); return r.ok ? r.pages.map(x => x + 1) : 'ERR'; };
  const e = (t, n) => C.parseRange(t, n).error;
  eq(p('2', 5), [2], 'single');
  eq(p('1-3, 5', 5), [1, 2, 3, 5], 'list');
  eq(p(' 1 - 3 ;5 ', 5), [1, 2, 3, 5], 'spaces and semicolon');
  eq(p('2 4 5', 5), [2, 4, 5], 'spaces only');
  eq(p('1–3', 5), [1, 2, 3], 'en dash (Word)');
  eq(p('3-', 5), [3, 4, 5], 'open end');
  eq(p('-2', 5), [1, 2], 'open start');
  eq(p('4-2', 5), [2, 3, 4], 'backwards');
  eq(p('last', 5), [5], 'last');
  eq(p('2-last', 5), [2, 3, 4, 5], '2-last');
  eq(p('odd', 5), [1, 3, 5], 'odd');
  eq(p('EVEN', 5), [2, 4], 'even, any case');
  eq(p('all', 3), [1, 2, 3], 'all');
  eq(p('１,３', 3), [1, 3], 'fullwidth digits');
  eq(p('2,2,2', 3), [2], 'duplicates');
  eq(p('', 3), 'ERR', 'empty');
  eq(p('   ', 3), 'ERR', 'whitespace');
  eq(p('0', 3), 'ERR', 'zero');
  eq(p('7', 3), 'ERR', 'past the end');
  eq(p('1.5', 3), 'ERR', 'decimal');
  eq(p('a', 3), 'ERR', 'letters');
  eq(p('9'.repeat(400), 3), 'ERR', 'huge number');
  eq(e('7', 3), 'There is no page 7 (this file has 3 pages). Use numbers like 2, 4-6, odd or even.', 'past-the-end message');
  eq(e('2, x', 3), '“x” is not a page number. Use numbers like 2, 4-6, odd or even.', 'bad part named');
  eq(e('2', 1), 'There is no page 2 (this file has 1 page). Use numbers like 2, 4-6, odd or even.', 'one page, singular');
  eq(C.formatRange([0, 1, 2, 4, 6, 7]), '1-3, 5, 7-8', 'formatRange');
  eq(C.formatRange([]), '', 'formatRange empty');
  eq(p(C.formatRange([0, 2, 3, 9]), 10), [1, 3, 4, 10], 'formatRange reads back');
}

if (suites.includes('names')) {
  section('names');
  for (const [i, o] of [['scan.pdf', 'scan_rotated.pdf'], ['Scan.PDF', 'Scan_rotated.pdf'], ['Übersicht März.pdf', 'Übersicht März_rotated.pdf'],
    ['a.pdf.pdf', 'a.pdf_rotated.pdf'], ['download', 'download_rotated.pdf'], ['.pdf', 'document_rotated.pdf'], ['', 'document_rotated.pdf'],
    ['契約書.pdf', '契約書_rotated.pdf']]) eq(C.outName(i), o, `outName(${i})`);
  eq([0, 1023, 1024, 1536, 1048576, 5.5 * 1048576].map(C.size), ['0 B', '1023 B', '1.0 KB', '1.5 KB', '1.0 MB', '5.5 MB'], 'sizes');
}

if (suites.includes('upright')) {
  section('upright');
  const run = (a, b, s = 'Some words on a line') => ({str: s, transform: [a, b, -b, a, 100, 100]});
  eq(C.uprightRotate([run(12, 0), run(12, 0)]), 0, 'upright text needs /Rotate 0');
  eq(C.uprightRotate([run(0, 12), run(0, 12)]), 90, 'text running up the page needs 90');
  eq(C.uprightRotate([run(-12, 0), run(-12, 0)]), 180, 'upside-down text needs 180');
  eq(C.uprightRotate([run(0, -12), run(0, -12)]), 270, 'text running down needs 270');
  eq(C.uprightRotate([run(11.9, 0.2), run(12, -0.3)]), 0, 'slightly skewed scan text still reads');
  eq(C.uprightRotate([]), null, 'no text: no opinion');
  eq(C.uprightRotate([run(0, 12, 'ab')]), null, 'too little text');
  eq(C.uprightRotate([run(12, 0), run(0, 12)]), null, 'no clear majority');
  eq(C.uprightRotate([run(12, 0), run(12, 0), run(12, 0), run(0, 12, 'Margin')]), 0, 'a sideways margin note does not flip the page');
  eq(C.uprightRotate([run(8.5, 8.5), run(8.5, 8.5)]), null, 'diagonal watermark says nothing');
  eq(C.uprightRotate([{str: '   ', transform: [0, 12, -12, 0, 0, 0]}, run(12, 0)]), 0, 'blank runs ignored');
  eq(C.uprightRotate([{str: 'Hello world here', transform: [0, 0, 0, 0, 0, 0]}]), null, 'degenerate matrix ignored');
}

if (suites.includes('sample') && pdfjs) {
  section('sample');
  const s = C.sample();
  check(C.isPdf(s), 'example is a PDF');
  if (POPPLER) { eq(popplerRot(s), [0, 0, 180], 'example rotations (pdfinfo)'); check(!/Syntax Error/.test(popplerInfo(s)), 'example parses cleanly'); }
  const task = pdfjs.getDocument({data: s, verbosity: 0}), doc = await task.promise;
  const want = [0, 90, 0];
  for (let i = 1; i <= 3; i++) {
    const page = await doc.getPage(i);
    const items = (await page.getTextContent()).items;
    eq(C.uprightRotate(items), want[i - 1], `example page ${i}: text says /Rotate ${want[i - 1]}`);
  }
  await task.destroy();
}

async function fixtures() {
  const {PDFDocument, degrees, PDFName, PDFNumber, StandardFonts} = PDFLib;
  const make = async (rots, opts = {}) => {
    const d = await PDFDocument.create();
    const font = await d.embedFont(StandardFonts.Helvetica);
    rots.forEach((r, i) => {
      const p = d.addPage(i % 2 ? [842, 595] : [595, 842]);
      p.drawText(`Page ${i + 1} with some text`, {x: 50, y: 300, size: 14, font});
      if (r) p.setRotation(degrees(r));
    });
    d.setTitle('Fixture title'); d.setProducer('Fixture producer');
    return d.save({useObjectStreams: !!opts.objectStreams});
  };
  return {make, PDFDocument, degrees, PDFName, PDFNumber};
}

if (suites.includes('update') && PDFLib) {
  section('update');
  const {make} = await fixtures();
  const classic = await make([0, 90, 180, 270]);
  eq(C.sectionKind(classic, C.findStartxref(classic)), 'table', 'pdf-lib classic file has an xref table');
  let out = await rotate(classic, [90, 90, 90, 90]);
  eq(out.method, 'incremental', 'classic: incremental');
  await readBack('classic, every page +90', classic, out, [90, 180, 270, 0]);
  check(/\/Prev \d+/.test(latin(out.bytes.subarray(classic.length))), 'classic: new trailer points back');
  if (POPPLER) check(/Producer:\s+Fixture producer/.test(popplerInfo(out.bytes)), 'metadata untouched (the old page stamped pdf-lib)');

  const xs = await make([0, 0, 90], {objectStreams: true});
  eq(C.sectionKind(xs, C.findStartxref(xs)), 'stream', 'object-stream file has an xref stream');
  out = await rotate(xs, [270, 0, 180]);
  eq(out.method, 'incremental', 'xref stream: incremental');
  check(/\/Type \/XRef/.test(latin(out.bytes.subarray(xs.length))), 'xref stream continued as a stream');
  await readBack('xref stream, pages in object streams', xs, out, [270, 0, 270]);

  // twice in a row: an update on top of an update
  const twice = await rotate(out.bytes, [90, 90, 90]);
  await readBack('second update on the first', out.bytes, twice, [0, 90, 0]);

  // nothing to do hands back the same bytes
  out = await rotate(classic, [0, 360, 0, -720]);
  eq(out.method, 'unchanged', 'no net turn: unchanged');
  check(out.bytes === classic, 'no net turn: the very same bytes');

  // /Rotate inherited from the page tree
  {
    const {PDFDocument, PDFName, PDFNumber} = await fixtures();
    const d = await PDFDocument.load(await make([0, 0, 0]));
    d.catalog.Pages().set(PDFName.of('Rotate'), PDFNumber.of(90));
    const inh = await d.save({useObjectStreams: false});
    if (POPPLER) eq(popplerRot(inh), [90, 90, 90], 'inherited fixture reads 90');
    out = await rotate(inh, [90, 0, 0]);
    eq(out.info.rotations, [90, 90, 90], 'inherited /Rotate seen');
    await readBack('inherited /Rotate', inh, out, [180, 90, 90]);
  }
  // no newline after %%EOF
  {
    const s = C.sample(), cut = s.subarray(0, s.length - 1);
    out = await rotate(cut, [0, 90, 180]);
    await readBack('no newline after %%EOF', cut, out, [0, 90, 0]);
  }
  // trailing junk after %%EOF (mail gateways append it)
  {
    const s = C.sample(), junk = new Uint8Array([...s, ...enc('\n\n-- \nsent from my scanner\n')]);
    out = await rotate(junk, [90, 0, 0]);
    await readBack('junk after %%EOF', junk, out, [90, 0, 180]);
  }
  // the example: every page upright, text still found
  {
    const s = C.sample();
    out = await rotate(s, [0, 90, 180]);
    await readBack('example made upright', s, out, [0, 90, 0]);
    if (pdfjs) check(/Field Survey 2026/.test((await pdfjsRot(out.bytes)).text), 'text still extractable');
  }
}

if (suites.includes('write') && PDFLib) {
  section('write');
  const {make} = await fixtures();
  // every start angle x every turn
  for (const start of [0, 90, 180, 270]) {
    const f = await make([start, start, start, start]);
    const out = await rotate(f, [0, 90, 180, 270]);
    await readBack(`start ${start}`, f, out, [0, 90, 180, 270].map(t => (start + t) % 360));
  }
  // a non-ASCII title and a literal string with escapes inside the page dictionary survive
  {
    const {PDFDocument, PDFName, PDFString, PDFHexString} = PDFLib;
    const d = await PDFDocument.load(await make([0, 0]));
    const p = d.getPages()[0];
    p.node.set(PDFName.of('PieceInfo'), d.context.obj({Note: PDFString.of('a\\(b\\) \\\\ c'), Hex: PDFHexString.of('FEFF00DC')}));
    d.setTitle('Übersicht März');
    const f = await d.save({useObjectStreams: false});
    const out = await rotate(f, [90, 0]);
    await readBack('escaped strings in the page dictionary', f, out, [90, 0]);
    const body = latin(out.bytes.subarray(f.length));
    check(body.includes('(a\\(b\\) \\\\ c)'), 'literal string copied byte for byte');
    check(body.includes('<FEFF00DC>'), 'hex string copied byte for byte');
    if (POPPLER) check(/Title:\s+Übersicht März/.test(popplerInfo(out.bytes)), 'non-ASCII title untouched');
  }
}

if (suites.includes('locked') && PDFLib) {
  section('locked');
  if (!PYPDF) note('pypdf missing: locked suite skipped (pip install pypdf)');
  else {
    const {make} = await fixtures();
    const plain = await make([0, 90, 0]);
    const f = join(TMP, 'plain.pdf'); writeFileSync(f, plain);
    const lock = (outName, user, owner, alg, perms) => {
      execFileSync('python3', ['-c', `
import sys, pypdf
r = pypdf.PdfReader(sys.argv[1]); w = pypdf.PdfWriter(clone_from=r)
w.encrypt(user_password=sys.argv[3], owner_password=sys.argv[4], algorithm=sys.argv[5]${perms ? ', permissions_flag=' + perms : ''})
w.write(sys.argv[2])`, f, join(TMP, outName), user, owner, alg]);
      return new Uint8Array(readFileSync(join(TMP, outName)));
    };
    for (const [name, user, alg] of [['aes256-user', 'secret', 'AES-256'], ['aes128-owner-only', '', 'AES-128'], ['rc4-user', 'secret', 'RC4-128']]) {
      const locked = lock(name + '.pdf', user, 'owner-pw', alg);
      const out = await rotate(locked, [90, 90, 0]);
      check(out.info.encrypted, `${name}: seen as locked`);
      eq(out.method, 'incremental', `${name}: written without unlocking`);
      await readBack(name, locked, out, [90, 180, 0], user || undefined);
      if (pdfjs) check(/Page 1 with some text/.test((await pdfjsRot(out.bytes, user || undefined)).text), `${name}: still decrypts, text intact`);
      if (POPPLER) check(/Encrypted:\s+yes/.test(popplerInfo(out.bytes, user || undefined)), `${name}: still locked`);
    }
    // the site's own locked fixture (AES, password "secret")
    const fx = new Uint8Array(readFileSync(join(HERE, 'fixtures', 'pdf_to_image', 'locked-secret.pdf')));
    const out = await rotate(fx, [90, 0, 0, 0, 270]);
    await readBack('locked-secret.pdf', fx, out, [90, 0, 0, 0, 270], 'secret');
  }
}

if (suites.includes('damaged') && PDFLib) {
  section('damaged');
  const {make} = await fixtures();
  const good = await make([0, 0]);
  // startxref pointing nowhere: readers rebuild such files, so the page writes them out whole
  const s = latin(good).replace(/startxref\n\d+/, 'startxref\n7');
  const bad = new Uint8Array(Buffer.from(s, 'latin1'));
  eq(C.sectionKind(bad, C.findStartxref(bad)), null, 'broken startxref detected');
  const out = await rotate(bad, [180, 0]);
  eq(out.method, 'rewrite', 'broken xref: whole file rewritten');
  await readBack('broken xref', bad, out, [180, 0]);
  if (POPPLER) check(/Producer:\s+Fixture producer/.test(popplerInfo(out.bytes)), 'rewrite keeps metadata');
  // no startxref at all (cut off)
  const cut = good.subarray(0, good.length - 40);
  eq(C.findStartxref(cut), null, 'cut-off file has no startxref');
  try { const o = await rotate(cut, [90, 0]); await readBack('cut-off file', cut, o, [90, 0]); }
  catch (e) { check(true, 'cut-off file refused'); }
  try { await C.inspect(PDFLib, enc('%PDF-1.4\nnothing here')); check(false, 'garbage refused'); }
  catch (e) { check(true, 'garbage refused'); }
}

if (suites.includes('large') && PDFLib) {
  section('large');
  const {PDFDocument} = PDFLib;
  const d = await PDFDocument.create();
  for (let i = 0; i < 1000; i++) d.addPage([595, 842]);
  const big = await d.save({useObjectStreams: true});
  const turns = Array.from({length: 1000}, (_, i) => (i % 3) * 90);
  const t0 = Date.now();
  const out = await rotate(big, turns);
  const ms = Date.now() - t0;
  check(ms < 5000, '1000 pages written in under 5 s', `${ms} ms`);
  await readBack('1000 pages', big, out, turns);
}

console.log(`\n${passes} passed, ${failures} failed${!PDFLib ? ' (pdf-lib missing: write suites skipped)' : ''}${!pdfjs ? ' (pdfjs-dist missing)' : ''}${!POPPLER ? ' (pdfinfo missing)' : ''}`);
process.exit(failures ? 1 : 0);
