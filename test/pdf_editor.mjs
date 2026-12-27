#!/usr/bin/env node
// Test suite for tools/pdf_editor.html (PDF Editor).
//
// The page promises that the file it saves is what was on the screen. Every check drives the real page in headless
// Chromium, saves, and lets other programs judge the file: poppler's pdftoppm draws it and the ink has to sit where
// it sat on the screen, in the same order (a word typed over a white cover stays on top of it); pdftotext finds the
// words; pypdf reads the form, the bookmarks and whether a deleted page is really gone.
//
//   npm i --no-save --ignore-scripts pdf-lib@1.17.1 pdfjs-dist@3.11.174 fabric@5.3.0 @jspawn/qpdf-wasm@0.0.2
//   npm i --no-save --ignore-scripts @fontsource/arimo@5   # for `letters`: without it only the way without a connection is tried
//   node test/pdf_editor.mjs                  # everything, four suites at a time
//   node test/pdf_editor.mjs cover form       # named suites only
//
// Suites: cover (white cover, new words on top), turned (/Rotate 90, 180, 270 and an offset CropBox), zoom (work on
// several pages, zooming, undo, stroke widths), text (other alphabets, turned, stretched, several lines, a group
// moved together), form (filling fields, still a form afterwards), pages (delete, reorder, duplicate, add), steps (undo and redo,
// what may happen while the pages are being organized), locked
// (passwords), reload (work survives), phone (fits, scrolls by finger, signing sideways), printed (words printed in the file, changed in
// place: same font, same end of the line, nothing left of the old ones), letters (what the file's font lacks), untouched
// (lines opened and written back leave the picture as it was), cut (a cover takes the words under it out of the file).
// Needs Chromium, pdftoppm and pdftotext, and Python's pypdf. PDFEDITOR_DEPS points at a folder whose node_modules
// holds the packages; PDF_EDITOR_PAGE at another copy of the page, to compare.

import {createServer} from 'http';
import {readFileSync, writeFileSync, existsSync, mkdtempSync, rmSync} from 'fs';
import {join, dirname} from 'path';
import {fileURLToPath} from 'url';
import {createRequire} from 'module';
import {execFileSync, spawnSync} from 'child_process';
import {tmpdir} from 'os';
import {mirrorCdn} from './cdn_mirror.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PAGE = process.env.PDF_EDITOR_PAGE || join(ROOT, 'tools', 'pdf_editor.html');
const require = createRequire(import.meta.url);
let modules = null;
for (const base of [ROOT, process.env.PDFEDITOR_DEPS, '/tmp/claude-0/deps'].filter(Boolean))
  try { modules = dirname(dirname(createRequire(join(base, 'x.js')).resolve('pdfjs-dist/package.json'))); break; } catch (e) {}
if (!modules || !existsSync(join(modules, 'fabric'))) { console.log('skip: needs the packages named at the top of this file'); process.exit(0); }
const {chromium} = require('playwright');
const {PDFDocument, StandardFonts, rgb, degrees, PDFName, PDFString} = createRequire(join(modules, 'x.js'))('pdf-lib');
const TMP = mkdtempSync(join(tmpdir(), 'pdfeditor-'));
process.on('exit', () => rmSync(TMP, {recursive: true, force: true}));

let fails = 0, passes = 0;
const check = (ok, what, detail) => { if (ok) passes++; else { fails++; console.log(`  FAIL  ${what}${detail !== undefined ? '\n          ' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) : ''}`); } };

// ---------------------------------------------------------------- fixtures
const fx = n => join(TMP, n);
async function makePdf(name, pages, extra) {
  const d = await PDFDocument.create(), f = await d.embedFont(StandardFonts.Helvetica);
  for (const pg of pages) {
    const p = d.addPage([pg.w || 612, pg.h || 792]);
    if (pg.media) p.setMediaBox(...pg.media);
    if (pg.crop) p.setCropBox(...pg.crop);
    p.drawText(pg.words, {x: 100, y: 500, size: 14, font: f});
    if (pg.rotate) p.setRotation(degrees(pg.rotate));
  }
  if (extra) await extra(d, f);
  writeFileSync(fx(name), await d.save());
}
const py = (code, ...args) => {
  const r = spawnSync('python3', ['-c', 'import pypdf,sys,json\n' + code, ...args], {encoding: 'utf8'});
  if (r.status) throw Error(r.stderr.slice(-400));
  return r.stdout.trim() ? JSON.parse(r.stdout) : null;
};
async function fixtures() {
  await makePdf('plain.pdf', [{words: 'Original words'}, {words: 'Second page'}, {words: 'Third page'}]);
  for (const r of [90, 180, 270]) await makePdf(`turned${r}.pdf`, [{words: 'Scanned page', rotate: r}]);
  await makePdf('cropped.pdf', [{words: 'Cropped page', media: [0, 0, 700, 900], crop: [60, 80, 500, 700]}]);
  await makePdf('cropturned.pdf', [{words: 'Cropped page', media: [0, 0, 700, 900], crop: [60, 80, 500, 700], rotate: 90}]);
  await makePdf('outline.pdf', [{words: 'Public words'}, {words: 'SECRET-SALARY'}, {words: 'Last words'}], async d => {
    const pages = d.getPages(), c = d.context, root = c.nextRef(), item = c.nextRef();
    c.assign(item, c.obj({Title: PDFString.of('Chapter one'), Parent: root, Dest: [pages[1].ref, PDFName.of('Fit')]}));
    c.assign(root, c.obj({Type: 'Outlines', First: item, Last: item, Count: 1}));
    d.catalog.set(PDFName.of('Outlines'), root);
    const link = c.register(c.obj({Type: 'Annot', Subtype: 'Link', Rect: [100, 100, 200, 120], Border: [0, 0, 0], Dest: [pages[1].ref, PDFName.of('Fit')]}));
    pages[0].node.set(PDFName.of('Annots'), c.obj([link]));
  });
  await makePdf('form.pdf', [{words: 'Name and choices'}, {words: 'Page with a field'}], async d => {
    const form = d.getForm(), [p, q] = d.getPages();
    form.createTextField('name').addToPage(p, {x: 100, y: 400, width: 200, height: 22});
    form.createCheckBox('agree').addToPage(p, {x: 100, y: 360, width: 16, height: 16});
    const r = form.createRadioGroup('size');
    r.addOptionToPage('small', p, {x: 100, y: 320, width: 16, height: 16});
    r.addOptionToPage('large', p, {x: 140, y: 320, width: 16, height: 16});
    const s = form.createDropdown('country');
    s.addOptions(['France', 'Poland']);
    s.addToPage(p, {x: 100, y: 280, width: 120, height: 22});
    form.createTextField('second').addToPage(q, {x: 100, y: 400, width: 200, height: 22});
  });
  // printed words of all sorts: two fonts on one baseline, a column that ends on the right, a heading two pages share (a form
  // XObject), a turned page, a name in white on a dark bar
  await makePdf('letter.pdf', [{words: 'Dear Ms Tanner, your visit is on 14 March 2025.'}, {words: 'Second page of 1987', rotate: 90}], async (d, f) => {
    const [p, q] = d.getPages(), b = await d.embedFont(StandardFonts.HelveticaBold), t = await d.embedFont(StandardFonts.TimesRoman);
    const end = (s, y) => p.drawText(s, {x: 500 - t.widthOfTextAtSize(s, 12), y, size: 12, font: t});
    end('1,200.00', 400); end('80.00', 384); end('1,280.00', 368); end('16.50', 352);
    p.drawText('Total due', {x: 100, y: 368, size: 12, font: b, color: rgb(0, 0, 1)});
    p.drawRectangle({x: 90, y: 640, width: 430, height: 30, color: rgb(.1, .2, .4)});
    p.drawText('Clinic on the Hill', {x: 100, y: 650, size: 16, font: b, color: rgb(1, 1, 1)});
    const c = d.context, x = c.register(c.stream('BT /F1 11 Tf 1 0 0 1 100 740 Tm (Shared line 2025) Tj ET', {Type: 'XObject', Subtype: 'Form', BBox: [0, 0, 612, 792], Resources: {Font: {F1: f.ref}}}));
    for (const g of [p, q]) { g.node.setXObject(PDFName.of('Head'), x); g.node.addContentStream(c.register(c.stream('/Head Do'))); }
  });
  // a file whose own font holds only the letters it needed, as every printed web page and document has
  const w = await browser.newPage();
  await w.setContent('<p style="font:20px Liberation Sans,Arimo,Arial">Paid on 3 May by Ann Lee</p><p style="font:14px Liberation Sans,Arimo,Arial;text-align:justify;width:300px">These words run over several lines and both of their edges are straight, as they are in a book or a contract that was set with care.</p>');
  await w.pdf({path: fx('subset.pdf')}); await w.close();
  py(`
for name, user in (('locked.pdf','secret'),('restricted.pdf','')):
    w = pypdf.PdfWriter(clone_from=sys.argv[1])
    w.encrypt(user_password=user, owner_password='boss', algorithm='AES-128', permissions_flag=4)
    w.write(sys.argv[2]+'/'+name)`, fx('plain.pdf'), TMP);
}

// ---------------------------------------------------------------- judging a saved file
const words = f => execFileSync('pdftotext', ['-layout', f, '-'], {encoding: 'utf8'});
const INKS = {
  red: (r, g, b) => r > 170 && g < 110 && b < 110, green: (r, g, b) => g > 110 && r < 110 && b < 110,
  blue: (r, g, b) => b > 170 && r < 110 && g < 140, black: (r, g, b) => r < 90 && g < 90 && b < 90
};
// the box, in points from the top left of the page as it is shown, and the amount of one colour
function inkIn(file, ink, pageNo = 1) {
  const buf = execFileSync('pdftoppm', ['-r', '144', '-cropbox', '-f', pageNo, '-l', pageNo, file], {maxBuffer: 1 << 28});
  const [, w, h] = buf.subarray(0, 40).toString('latin1').match(/^P6\s+(\d+)\s+(\d+)\s+255\s/).map(Number);
  return boxOf(buf.subarray(buf.length - w * h * 3), w, h, 3, 2, INKS[ink]);
}
function boxOf(d, w, h, step, q, is) {
  let x0 = w, y0 = h, x1 = -1, y1 = -1, n = 0;
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i += step)
    if (is(d[i], d[i + 1], d[i + 2])) { n++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  return n ? {x0: x0 / q, y0: y0 / q, x1: (x1 + 1) / q, y1: (y1 + 1) / q, area: n / q / q, w: w / q, h: h / q} : {area: 0, w: w / q, h: h / q};
}
const same = (a, b, tol = 2) => a.area > 0 && b.area > 0 && ['x0', 'y0', 'x1', 'y1'].every(k => Math.abs(a[k] - b[k]) <= tol);
const sameBox = (screen, file, what, tol) => check(same(screen, file, tol), what, `screen ${JSON.stringify(screen)}\n          file   ${JSON.stringify(file)}`);

// ---------------------------------------------------------------- the page
let browser, base;
async function open(file, opt = {}) {
  const ctx = await browser.newContext({viewport: {width: 1280, height: 900}, acceptDownloads: true, ...opt});
  const page = await ctx.newPage();
  page.setDefaultTimeout(10000);
  page.errors = []; page.asked = [];
  page.on('pageerror', e => page.errors.push(e.message));
  page.on('request', q => { if (/^https?:/.test(q.url()) && !q.url().startsWith(base)) page.asked.push(q.method() + ' ' + q.url()); });
  await page.route(/fonts\.(googleapis|gstatic)\.com/, r => r.fulfill({status: 200, contentType: 'text/css', body: ''}));
  await mirrorCdn(page, modules);
  await page.goto(base + '/tools/pdf_editor.html');
  if (file) await load(page, file);
  return page;
}
const shown = page => page.waitForFunction(() => S.curPid && !S.isRendering && S.fabricCanvas && S.fabricCanvas.backgroundImage
  && !document.getElementById('loading-overlay').classList.contains('visible'), null, {timeout: 20000});
async function load(page, file) { await page.setInputFiles('#file-input', fx(file)); await shown(page); }
const tool = (page, name) => page.click(`[data-tool=${name}]`);
// click the sheet at a place given in points
async function clickAt(page, x, y) {
  const b = await page.locator('.upper-canvas').boundingBox(), s = await page.evaluate(() => S.scale);
  await page.mouse.click(b.x + x * s, b.y + y * s);
  await page.waitForTimeout(60);
}
const put = async (page, name, x, y, props) => {
  const n = await page.evaluate(() => S.fabricCanvas.getObjects().length);
  await tool(page, name); await clickAt(page, x, y);
  if (await page.evaluate(() => S.fabricCanvas.getObjects().length) === n) {   // the click did nothing: put it on a free spot, drag it there
    check(false, `the ${name} tool works on top of something`);
    await clickAt(page, 60, 60);
    props = {...props, left: x * await page.evaluate(() => S.scale), top: y * await page.evaluate(() => S.scale)};
  }
  await page.evaluate(p => {
    const fc = S.fabricCanvas, o = fc.getObjects().at(-1);
    if (o.isEditing) o.exitEditing();
    o.set(p || {}); o.setCoords(); fc.fire('object:modified', {target: o}); fc.discardActiveObject(); fc.renderAll();
  }, props);
};
const screenInk = async (page, ink) => {
  const r = await page.evaluate(() => {
    const fc = S.fabricCanvas; fc.discardActiveObject(); fc.renderAll();
    const c = fc.lowerCanvasEl, d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    let s = ''; for (let i = 0; i < d.length; i += 32768) s += String.fromCharCode(...d.subarray(i, i + 32768));
    return {b: btoa(s), w: c.width, h: c.height, q: c.width / fc.getWidth() * S.scale};
  });
  return boxOf(Buffer.from(r.b, 'base64'), r.w, r.h, 4, r.q, INKS[ink]);
};
// a click into a printed line, at a word of it; the word is picked out as a double click would
async function change(page, line, old, words) {
  const at = await page.waitForFunction(([line, old]) => {
    const o = S.fabricCanvas.getObjects().find(o => o.line && !o.gone && o.text.includes(line));   // changed before
    if (o) { const i = o.text.indexOf(old), p = o.calcTransformMatrix(), x = -o.width / 2 + o.set2[i].x + .5; return {i, x: (p[0] * x + p[4]) / S.scale, y: (p[1] * x + p[5]) / S.scale}; }
    const l = (pageLines() || []).find(l => l.line.text.includes(line)); if (!l) return null;
    const i = l.line.text.indexOf(old), x = l.line.chars.slice(0, i).reduce((t, c) => t + c.w, 0) + .5, [a, b, , d] = l.box, f = x / l.line.len;
    return {i, x: a[0] + (b[0] - a[0]) * f + (d[0] - a[0]) * .6, y: a[1] + (b[1] - a[1]) * f + (d[1] - a[1]) * .6};
  }, [line, old], {timeout: 5000}).then(h => h.jsonValue(), () => null);
  if (!at) { check(false, `the page finds the words “${line}”`, await page.evaluate(() => (pageLines() || []).map(l => l.line.text))); return false; }
  await clickAt(page, at.x, at.y);
  const typing = await page.evaluate(() => !!S.fabricCanvas.getActiveObject()?.isEditing);
  if (!typing) { check(false, `a click on “${line}” lets you type there`, await page.locator('.toast').allTextContents()); return false; }
  if (words === undefined) return true;
  await page.evaluate(([i, n]) => { const o = S.fabricCanvas.getActiveObject(); o.setSelectionStart(i); o.setSelectionEnd(i + n); o.hiddenTextarea.setSelectionRange(i, i + n); }, [at.i, old.length]);
  if (words) await page.keyboard.type(words); else await page.keyboard.press('Delete');
  return true;
}
// Escape: the typing is over, and nothing stays picked out
const leave = async page => { await page.keyboard.press('Escape'); await page.waitForTimeout(80); };
const flat = f => words(f).replace(/\s+/g, ' ');
const wordBox = (f, word, n = 1) => {
  const m = [...execFileSync('pdftotext', ['-bbox', '-f', n, '-l', n, f, '-'], {encoding: 'utf8'}).matchAll(/xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">([^<]*)</g)].find(m => m[5] === word);
  return m && m.slice(1, 5).map(Number);
};
const fontsOf = f => py('r=pypdf.PdfReader(sys.argv[1])\nprint(json.dumps(sorted({str(v.get_object()["/BaseFont"]) for v in (r.pages[0]["/Resources"]["/Font"] or {}).values()})))', f);
// what is left of some words anywhere in a file, in any stream
const remains = (f, w) => py(`
r=pypdf.PdfReader(sys.argv[1]); n=0
for i in range(1, r.trailer["/Size"]):
    try: o=r.get_object(i)
    except Exception: continue
    if o is None: continue
    t=repr(o)
    if hasattr(o,"get_data"):
        try: t+=o.get_data().decode("latin1")
        except Exception: pass
    n+=sys.argv[2] in t or sys.argv[2].encode().hex() in t.lower()
print(n)`, f, w);
const pixels = (f, n = 1) => { const b = execFileSync('pdftoppm', ['-r', '100', '-f', n, '-l', n, f], {maxBuffer: 1 << 28}); return b.subarray(15); };
const differ = (a, b) => { let n = 0; for (let i = 0; i < a.length; i += 3) if (Math.abs(a[i] - b[i]) > 90) n++; return n; };

let saved = 0;
async function save(page, how) {
  const got = page.waitForEvent('download', {timeout: 20000}).catch(() => null);
  await (how ? how() : page.click('#btn-download'));
  const dl = await got;
  if (!dl) { const t = await page.locator('.toast.error').allTextContents(); check(false, 'the file is saved', t.join(' ')); return null; }
  const f = fx(`out${++saved}.pdf`);
  await dl.saveAs(f);
  page.savedName = dl.suggestedFilename();
  return f;
}
const goTo = async (page, n) => { await page.evaluate(n => switchPage(S.pageOrder[n - 1]), n); await shown(page); };
const zoomTo = async (page, z) => { await page.evaluate(z => setZoom(z), z); await shown(page); };

// ---------------------------------------------------------------- the suites
const suites = {
  async cover() {
    const page = await open('plain.pdf');
    await put(page, 'whiteout', 95, 278);
    await put(page, 'text', 100, 280, {text: 'Changed words', fill: '#ff0000'});
    const a = await screenInk(page, 'red'), f = await save(page);
    if (!f) return;
    sameBox(a, inkIn(f, 'red'), 'words typed over a white cover are still there, and in place');
    check(inkIn(f, 'black').area === 0, 'the covered words stay covered');
    check(/Changed words/.test(execFileSync('pdftotext', ['-raw', f, '-'], {encoding: 'utf8'})), 'and the new ones can be selected');
    check(page.savedName === 'plain-edited.pdf', 'the file keeps its name', page.savedName);
    // and by hand: click, type, done
    const p2 = await open('plain.pdf');
    await tool(p2, 'text'); await clickAt(p2, 200, 200);
    await p2.waitForTimeout(150); await p2.keyboard.type('Typed at once');
    const g = await save(p2);
    check(g && /Typed at once/.test(words(g)) && !/Type here/.test(words(g)), 'a click with the text tool can be typed into straight away');
    check(!page.errors.length && !p2.errors.length, 'no errors', [...page.errors, ...p2.errors]);
    check([...page.asked, ...p2.asked].every(u => /^GET https:\/\/(cdnjs\.cloudflare\.com|cdn\.jsdelivr\.net|fonts\.(googleapis|gstatic)\.com)\//.test(u)), 'nothing is sent anywhere', page.asked);
  },
  async turned() {
    for (const n of ['turned90', 'turned180', 'turned270', 'cropped', 'cropturned']) {
      const page = await open(n + '.pdf');
      await zoomTo(page, 1);
      const before = inkIn(fx(n + '.pdf'), 'black');
      sameBox(await screenInk(page, 'black'), before, `${n}: shown the way other programs show it`);
      await put(page, 'rect', 60, 50, {stroke: '#ff0000'});
      await put(page, 'text', 250, 60, {text: 'Hello', fill: '#0000ff'});
      const r = await screenInk(page, 'red'), b = await screenInk(page, 'blue'), f = await save(page);
      if (!f) continue;
      sameBox(before, inkIn(f, 'black'), `${n}: the page itself has not moved`, 1);
      sameBox(r, inkIn(f, 'red'), `${n}: the box is where it was drawn`);
      sameBox(b, inkIn(f, 'blue'), `${n}: the words are where they were typed`);
      await page.context().close();
    }
  },
  async zoom() {
    const page = await open('plain.pdf');
    await put(page, 'rect', 150, 350, {stroke: '#ff0000'});
    await put(page, 'line', 150, 500, {stroke: '#0000ff'});
    await tool(page, 'draw');
    const b = await page.locator('.upper-canvas').boundingBox(), s = await page.evaluate(() => S.scale);
    await page.evaluate(() => { S.fabricCanvas.freeDrawingBrush.color = '#00c000'; });
    await page.mouse.move(b.x + 200 * s, b.y + 120 * s); await page.mouse.down();
    await page.mouse.move(b.x + 300 * s, b.y + 120 * s, {steps: 8}); await page.mouse.up();
    await tool(page, 'select');
    const at = {}; for (const k of ['red', 'blue', 'green']) at[k] = await screenInk(page, k);
    await goTo(page, 2);
    await zoomTo(page, 2); await zoomTo(page, .75);
    const g = await save(page);
    if (g) for (const k in at) sameBox(at[k], inkIn(g, k), `${k}: page 1 is saved right after zooming on page 2`);
    await goTo(page, 1);
    for (const k in at) sameBox(at[k], await screenInk(page, k), `${k}: page 1 looks the same after zooming on page 2`);
    await zoomTo(page, 2); await zoomTo(page, 1);
    for (const k in at) sameBox(at[k], await screenInk(page, k), `${k}: and after zooming on page 1`);
    await zoomTo(page, 1.5);
    await page.evaluate(() => undo()); await page.waitForTimeout(100);
    check((await screenInk(page, 'green')).area === 0, 'undo takes the last thing back after a zoom');
    sameBox(at.red, await screenInk(page, 'red'), 'undo after a zoom leaves the rest in place');
  },
  async text() {
    for (const [what, props] of [['Cyrillic', {text: 'Привет, мир'}], ['Polish', {text: 'Zażółć gęślą jaźń'}], ['an emoji', {text: 'Done ✅ yes'}],
      ['turned words', {text: 'Turned by 30', angle: 30}], ['stretched words', {text: 'Wide', scaleX: 2.5, scaleY: 1.5}],
      ['three lines', {text: 'One line\nAnother line\nThe third'}], ['words on a backdrop', {text: 'On green', backgroundColor: '#00c000'}]]) {
      const page = await open('plain.pdf');
      await put(page, 'text', 200, 120, {fill: '#ff0000', ...props});
      const a = await screenInk(page, 'red'), g = await screenInk(page, 'green'), f = await save(page);
      if (f) sameBox(a, inkIn(f, 'red'), `${what}: saved as shown`, 3);   // Chromium on Linux rounds letter widths on the screen
      if (f && props.backgroundColor) sameBox(g, inkIn(f, 'green'), `${what}: the backdrop too`);
      if (f && /three|turned|stretched/.test(what)) check(words(f).replace(/\s/g, '').includes(props.text.split('\n').at(-1).replace(/\s/g, '')) || props.angle, `${what}: can be selected`);
      await page.context().close();
    }
    // two things moved together
    const page = await open('plain.pdf');
    await put(page, 'rect', 100, 100, {stroke: '#ff0000'}); await put(page, 'rect', 300, 200, {stroke: '#ff0000'});
    await page.evaluate(() => {
      const fc = S.fabricCanvas, g = new fabric.ActiveSelection(fc.getObjects(), {canvas: fc});
      fc.setActiveObject(g); g.set({left: g.left + 60, top: g.top + 90}); g.setCoords(); fc.fire('object:modified', {target: g}); fc.renderAll();
    });
    const f = await save(page);
    if (f) sameBox(await screenInk(page, 'red'), inkIn(f, 'red'), 'two things moved together are saved where they are');
    await page.evaluate(() => { const fc = S.fabricCanvas; fc.setActiveObject(new fabric.ActiveSelection(fc.getObjects(), {canvas: fc})); });
    await page.keyboard.press('Delete');
    check((await page.evaluate(() => S.fabricCanvas.getObjects().length)) === 0, 'Delete removes everything selected');
  },
  async form() {
    const page = await open('form.pdf');
    const fields = f => py('print(json.dumps({k:str(v.get("/V","")) for k,v in (pypdf.PdfReader(sys.argv[1]).get_fields() or {}).items()}))', f);
    if (!await page.locator('.ff').count()) { check(false, 'form fields can be filled in'); return; }
    await page.fill('.ff[aria-label="name"]', 'Zoë Müller');
    await page.check('.ff[aria-label="agree"]');
    await page.locator('.ff[aria-label^="size"]').nth(1).check();
    await page.selectOption('.ff[aria-label="country"]', 'Poland');
    await zoomTo(page, 1);
    check(await page.inputValue('.ff[aria-label="name"]') === 'Zoë Müller', 'a zoom keeps what was filled in');
    await goTo(page, 2); await page.fill('.ff[aria-label="second"]', 'on page two'); await goTo(page, 1);
    check(await page.isChecked('.ff[aria-label="agree"]'), 'turning the page keeps it too');
    await put(page, 'rect', 350, 100, {stroke: '#ff0000'});
    let f = await save(page);
    if (f) {
      const v = fields(f);
      check(v.name === 'Zoë Müller' && v.agree !== '/Off' && v.agree && v.size && v.size !== '/Off' && v.country === 'Poland' && v.second === 'on page two', 'the saved file is still a form and holds the answers', v);
      const t = words(f);
      check(/Zoë Müller/.test(t) && /Poland/.test(t) && /on page two/.test(t), 'and shows them', t);
      check(inkIn(f, 'red').area > 0, 'what was drawn is there as well');
    }
    await page.evaluate(() => { openOrganizer(); window.confirm = () => true; deletePage(S.pageOrder[0]); closeOrganizer(); });
    await shown(page);
    f = await save(page);
    if (f) { const v = fields(f); check(v.second === 'on page two' && !('name' in v), 'with a page deleted, its fields go and the others stay', v); }
  },
  async pages() {
    const info = f => py(`
r=pypdf.PdfReader(sys.argv[1]); raw=''
for i in range(1, r.trailer.get('/Size')):
    try: o=r.get_object(i)
    except Exception: continue
    raw+=str(o)
    if hasattr(o,'get_data'):
        try: raw+=o.get_data().decode('latin1')
        except Exception: pass
hexed='SECRET-SALARY'.encode().hex().upper()
print(json.dumps({'n':len(r.pages),'outline':[o.title for o in r.outline if not isinstance(o,list)],'secret':'SECRET-SALARY' in raw or hexed in raw.upper()}))`, f);
    const page = await open('outline.pdf');
    let f = await save(page);
    if (f) { const i = info(f); check(i.n === 3 && i.outline[0] === 'Chapter one' && i.secret, 'bookmarks survive an edit', i); }
    await page.click('#btn-organize');
    page.on('dialog', d => d.accept());
    await page.locator('.org-tile').nth(1).locator('[data-act=del]').click();
    await page.getByRole('button', {name: 'Done'}).click(); await shown(page);
    f = await save(page);
    if (f) { const i = info(f); check(i.n === 2 && !/SECRET/.test(words(f)) && !i.secret, 'a deleted page is not left hidden in the file', i); }
    // one page out of three
    const p3 = await open('outline.pdf');
    await p3.click('#btn-organize'); await p3.locator('.org-checkbox').first().click();
    f = await save(p3, () => p3.click('#org-export-sel'));
    if (f) { const i = info(f); check(i.n === 1 && /Public/.test(words(f)) && !i.secret, 'an extracted page brings nothing of the others along', i); }
    // reorder, duplicate, turn, merge
    const p2 = await open('plain.pdf');
    await put(p2, 'text', 200, 120, {text: 'Mark', fill: '#ff0000'});
    await p2.click('#btn-organize');
    await p2.locator('.org-tile').first().locator('[data-act=dup]').click();
    const later = p2.locator('.org-tile').nth(2).locator('[data-act=next]');
    if (await later.count()) await later.click(); else check(false, 'a page can be moved without dragging');
    await p2.setInputFiles('#merge-input', fx('form.pdf'));
    await p2.waitForFunction(() => S.pageOrder.length === 6);
    await p2.locator('.org-tile').nth(3).locator('[data-act=rotR]').click();
    await p2.getByRole('button', {name: 'Done'}).click(); await shown(p2);
    f = await save(p2);
    if (f) {
      const t = words(f).split('\f').map(x => x.replace(/\s+/g, ' ').trim());
      check(t.length === 7 && /Original/.test(t[0]) && /Mark/.test(t[0]) && /Original/.test(t[1]) && /Mark/.test(t[1]) && /Third/.test(t[2]) && /Name and/.test(t[4]), 'pages come out in the chosen order, copies with their marks', t);
      check(py('print(json.dumps([p.rotation for p in pypdf.PdfReader(sys.argv[1]).pages]))', f).join() === '0,0,0,90,0,0', 'and turned as chosen');
    }
  },
  async steps() {
    const page = await open('plain.pdf'), count = () => page.evaluate(() => S.fabricCanvas.getObjects().length);
    const texts = () => page.evaluate(() => S.fabricCanvas.getObjects().filter(o => o.text).map(o => o.text).join());
    page.on('dialog', d => d.accept());
    await tool(page, 'text'); await clickAt(page, 200, 200); await page.waitForTimeout(100); await page.keyboard.type('Hello');
    await page.click('#btn-undo'); await page.waitForTimeout(100);
    check(await count() === 0, 'undo takes placed and typed words back in one step', await texts());
    await page.click('#btn-redo'); await page.waitForTimeout(100);
    check(await texts() === 'Hello', 'redo brings back what was typed', await texts());
    await tool(page, 'text'); await clickAt(page, 200, 300); await page.waitForTimeout(100); await page.keyboard.type('Zoomed');
    await page.evaluate(() => zoomOut()); await shown(page);
    await page.evaluate(() => S.fabricCanvas.discardActiveObject()); await clickAt(page, 210, 308);
    check(await page.evaluate(() => S.fabricCanvas.getActiveObject()?.text) === 'Zoomed', 'words typed just before a zoom can still be picked up');
    await page.keyboard.press('Delete'); await zoomTo(page, 1.5);
    await goTo(page, 2); await goTo(page, 1);
    await put(page, 'rect', 100, 100); await put(page, 'rect', 300, 100);
    await page.evaluate(() => { zoomIn(); undo(); }); await shown(page); await page.waitForTimeout(100);
    check(await count() === 3, 'undo in the middle of a zoom doubles nothing', await count());
    await page.evaluate(() => { const fc = S.fabricCanvas; fc.setActiveObject(new fabric.ActiveSelection(fc.getObjects(), {canvas: fc})); return undo(); });
    check(await count() === 2 && await texts() === 'Hello' && !await page.evaluate(() => S.suppressHistory), 'undo with several things selected', await texts());
    await page.click('#btn-organize');
    await page.keyboard.press('Control+z'); await page.keyboard.press('s');
    check(!await page.isVisible('#sign-modal'), 'no tool works while the pages are being organized');
    await page.getByRole('button', {name: 'Done'}).click(); await shown(page);
    check(await count() === 2, 'and nothing is undone behind them');
    // a turned page takes along what was put on it
    const p2 = await open('plain.pdf');
    await put(p2, 'rect', 90, 260, {stroke: '#ff0000'}); await put(p2, 'text', 100, 330, {text: 'Turn me', fill: '#0000ff'});
    await p2.click('#btn-organize'); await p2.locator('[data-act=rotR]').first().click();
    await p2.getByRole('button', {name: 'Done'}).click(); await shown(p2);
    const r = await screenInk(p2, 'red'), w = await screenInk(p2, 'black'), f = await save(p2);
    check(r.x0 < w.x0 && r.x1 > w.x1 && r.y0 < w.y0, 'a box round words is still round them on the turned page', {r, w});
    if (f) { sameBox(r, inkIn(f, 'red'), 'and in the file'); sameBox(await screenInk(p2, 'blue'), inkIn(f, 'blue'), 'turned words too'); }
    // another file, or none, while the pages are being organized
    await page.click('#btn-organize'); await load(page, 'form.pdf');
    check(!await page.isVisible('#organizer'), 'opening another file ends the organizing');
    await page.click('#btn-organize'); await page.click('#btn-close');
    check(await page.isVisible('#placeholder') && !await page.isVisible('#organizer'), 'closing it too');
    // a form merged with something longer is still a form
    await load(page, 'form.pdf'); await page.fill('.ff[aria-label="name"]', 'Ada'); await page.click('#btn-organize');
    for (const n of [5, 8]) { await page.setInputFiles('#merge-input', fx('plain.pdf')); await page.waitForFunction(n => S.pageOrder.length === n, n); }
    const g = await save(page);
    check(g && py('print(json.dumps(str(pypdf.PdfReader(sys.argv[1]).get_fields().get("name",{}).get("/V"))))', g) === 'Ada', 'a form merged with longer files stays a form');
    check(!page.errors.length && !p2.errors.length, 'no errors', [...page.errors, ...p2.errors]);
  },
  async locked() {
    const page = await open('restricted.pdf');
    await put(page, 'text', 200, 120, {text: 'Added', fill: '#ff0000'});
    let f = await save(page);
    const ok = f && (() => { try { const t = words(f); return /Original words/.test(t) && /Added/.test(t); } catch (e) { return false; } })();
    check(ok, 'a file locked against changes is saved with its pages, not as empty ones');
    const p2 = await open();
    await p2.setInputFiles('#file-input', fx('locked.pdf'));
    const pw = p2.locator('#pw-input');
    if (!await pw.waitFor({timeout: 4000}).then(() => 1, () => 0)) { check(false, 'a file with a password asks for it', await p2.locator('.toast').allTextContents()); return; }
    await pw.fill('wrong'); await pw.press('Enter');
    await p2.waitForFunction(() => document.getElementById('pw-error').textContent, null, {timeout: 5000}).catch(() => {});
    check(/did not/.test(await p2.textContent('#pw-error')), 'a wrong password is said to be wrong');
    await pw.fill('secret'); await pw.press('Enter'); await shown(p2);
    f = await save(p2);
    check(f && /Original words/.test(words(f)), 'the right one opens it, and it can be saved');
  },
  async reload() {
    const page = await open('form.pdf');
    await put(page, 'text', 200, 120, {text: 'Half done', fill: '#ff0000'});
    if (await page.locator('.ff').count()) await page.fill('.ff[aria-label="name"]', 'Ada');
    const a = await screenInk(page, 'red');
    await page.waitForTimeout(1200);
    await page.reload();
    const back = await shown(page).then(() => 1, () => 0);
    check(back, 'a reload brings the file back');
    if (!back) return;
    sameBox(a, await screenInk(page, 'red'), 'with what was added');
    check(await page.inputValue('.ff[aria-label="name"]') === 'Ada', 'and what was filled in');
    const f = await save(page);
    check(f && /Ada/.test(words(f)) && /Half done/.test(words(f)), 'and it can be saved');
    page.on('dialog', d => d.accept());
    await page.click('#btn-close'); await page.waitForTimeout(400); await page.reload(); await page.waitForTimeout(600);
    check(await page.isVisible('#placeholder'), 'closed files stay closed');
    const other = await page.context().newPage(); await other.close();
  },
  async phone() {
    const page = await open('plain.pdf', {viewport: {width: 390, height: 844}, hasTouch: true, isMobile: true, deviceScaleFactor: 3});
    const r = await page.evaluate(() => { const b = document.querySelector('.upper-canvas').getBoundingClientRect(); return {l: b.left, r: b.right, q: S.fabricCanvas.backgroundImage.width / b.width}; });
    check(r.l >= 0 && r.r <= 390, 'the page fits the width of a phone', r);
    check(r.q > 1.9, 'and is drawn sharp', r);
    // signing with the phone held sideways: the pad, the way out and "Place signature" are in sight (the tools themselves: test/reach.mjs)
    await page.setViewportSize({width: 667, height: 331});
    await page.locator('[title=Sign], [aria-label=Sign]').first().tap(); await page.waitForTimeout(300);
    const dlg = await page.evaluate(() => [...document.querySelectorAll('#sign-modal .modal-close, #sign-modal .modal-foot button, #sig-draw-pad')].map(e => { const b = e.getBoundingClientRect(), o = document.elementFromPoint((b.left + b.right) / 2, (b.top + b.bottom) / 2); return b.top >= 0 && b.bottom <= innerHeight && (e === o || e.contains(o)); }));
    check(dlg.length === 4 && dlg.every(Boolean), 'the signature dialog fits a phone held sideways', dlg);
    await page.locator('#sign-modal .modal-close').tap();
    await page.setViewportSize({width: 390, height: 844}); await page.waitForTimeout(200);
    await put(page, 'rect', 100, 100, {stroke: '#ff0000'});
    await zoomTo(page, 1.2);
    const cdp = await page.context().newCDPSession(page);
    const swipe = async (x, y, dy) => {
      await cdp.send('Input.dispatchTouchEvent', {type: 'touchStart', touchPoints: [{x, y}]});
      for (let i = 1; i <= 8; i++) { await cdp.send('Input.dispatchTouchEvent', {type: 'touchMove', touchPoints: [{x, y: y + dy * i / 8}]}); await page.waitForTimeout(16); }
      await cdp.send('Input.dispatchTouchEvent', {type: 'touchEnd', touchPoints: []}); await page.waitForTimeout(150);
    };
    const top = () => page.evaluate(() => document.getElementById('canvas-container').scrollTop);
    await swipe(200, 600, -200);
    const t = await top();
    check(t > 80, 'a finger on the page scrolls it', t);
    await page.evaluate(() => { const c = document.getElementById('canvas-container'); c.scrollTop = 0; c.scrollLeft = 0; });
    const p = await page.evaluate(() => { const b = document.querySelector('.upper-canvas').getBoundingClientRect(), o = S.fabricCanvas.getObjects()[0]; S.fabricCanvas.setActiveObject(o); S.fabricCanvas.renderAll(); return {x: b.left + o.left + 60, y: b.top + o.top + 40, top: o.top}; });
    await swipe(p.x, p.y, 120);
    const moved = await page.evaluate(() => S.fabricCanvas.getObjects()[0].top) - p.top;
    check(Math.abs(moved - 120) < 25 && await top() < 5, 'a finger on a box moves the box, not the page', {moved, top: await top()});
    // a tap on printed words opens them
    await goTo(page, 2); await zoomTo(page, .6);
    const at = await page.waitForFunction(() => { const l = (pageLines() || [])[0]; if (!l) return null; const b = document.querySelector('.upper-canvas').getBoundingClientRect(), [a, , c] = l.box; return [b.left + (a[0] + c[0]) / 2 * S.scale, b.top + (a[1] + c[1]) / 2 * S.scale]; }).then(h => h.jsonValue());
    await page.touchscreen.tap(...at); await page.waitForTimeout(200);
    await page.waitForTimeout(600);
    const size = await page.evaluate(() => { const o = S.fabricCanvas.getActiveObject(), r = o?.getBoundingRect(), b = document.querySelector('.upper-canvas').getBoundingClientRect(); return o && {high: o.line.z * o.scaleY, l: b.left + r.left, t: b.top + r.top}; });
    check(size && size.high > 13 && size.l > -60 && size.t > 60 && size.t < 500, 'the page comes close enough to read them, and they are in sight', size);
    check(await page.evaluate(() => S.fabricCanvas.getActiveObject()?.isEditing && document.activeElement === S.fabricCanvas.getActiveObject().hiddenTextarea), 'a tap on printed words opens them, with the keyboard');
    check(await page.evaluate(() => { const o = S.fabricCanvas.getActiveObject(), t = ' ' + o.text + ' ', i = o.selectionStart; return t[i] === ' ' || t[i + 1] === ' '; }), 'the cursor stands at the end of a word, not in it');
    await page.keyboard.press('End'); await page.keyboard.type('!'); await leave(page);
    await page.click('text="Page"'); await shown(page); await page.waitForTimeout(150);
    const all = await page.evaluate(() => { const b = document.querySelector('.upper-canvas').getBoundingClientRect(), z = document.querySelector('.zoom-controls').getBoundingClientRect(); return {top: b.top - z.bottom, bottom: innerHeight - b.bottom}; });
    check(all.top >= 0 && all.bottom >= 84, '“Page” shows all of it, clear of the bars', all);
    const f = await save(page);
    check(f && /Second page!/.test(words(f)), 'and what is typed there is in the file', f && words(f));
  },
  async printed() {
    const src = fx('letter.pdf'), page = await open('letter.pdf');
    await zoomTo(page, 1);
    // a click that changes nothing is no change
    if (!await change(page, 'Dear Ms', 'visit')) return;
    await leave(page);
    check(await page.evaluate(() => !S.fabricCanvas.getObjects().length && !Object.values(S.annots).some(a => a?.length)), 'words that were only clicked leave nothing behind');
    await change(page, 'Dear Ms', '14 March', '21 April'); await leave(page);
    await change(page, '1,280.00', '1,280.00', '980.00'); await leave(page);
    await change(page, 'Clinic', 'Hill', 'Shore'); await leave(page);
    await change(page, 'Shared line', '2025', '2026'); await leave(page);
    await change(page, '16.50', '16.50', ''); await leave(page);
    const blue = await screenInk(page, 'blue'), black = await screenInk(page, 'black');
    let f = await save(page); if (!f) return;
    const t = flat(f);
    check(/Dear Ms Tanner, your visit is on 21 April 2025\./.test(t) && !/14 March/.test(t), 'the new words stand in the middle of the old line', t);
    check(/980\.00/.test(t) && !/1,280|16\.50/.test(t), 'an amount is changed, another taken away', t);
    check(!remains(f, '14 March') && !remains(f, '1,280.00') && !remains(f, '16.50'), 'nothing is left of the old words anywhere in the file');
    check(/Shared line 2026.*Shared line 2025/.test(t), 'a heading two pages share changes on the page it was changed on', t);
    const a = wordBox(src, '1,280.00'), b = wordBox(f, '980.00'), c = wordBox(src, 'Dear'), d = wordBox(f, 'Dear'), y = wordBox(f, '21');
    check(b && Math.abs(a[2] - b[2]) < .1 && Math.abs(a[3] - b[3]) < .1, 'a figure in a column keeps its right edge', [a, b]);
    check(d && c.every((v, i) => Math.abs(v - d[i]) < .1) && Math.abs(y[3] - d[3]) < .1, 'the start of the line and its height stay', [c, d, y]);
    check(JSON.stringify(fontsOf(f)) === JSON.stringify(fontsOf(src)), 'no font but the file\'s own', fontsOf(f));
    sameBox(blue, inkIn(f, 'blue'), 'what stood beside it has not moved', .6);
    sameBox(black, inkIn(f, 'black'), 'the page looks as it did on the screen', 1);
    // a line taken away, undone, done again, and still so after a reload
    check(await page.evaluate(() => !S.fabricCanvas.getActiveObject() && !document.querySelector('#props-panel.visible')), 'Escape ends the typing and leaves no handles behind');
    const gone = () => page.evaluate(() => { const c = S.fabricCanvas.lowerCanvasEl, q = c.width / S.fabricCanvas.getWidth(), d = c.getContext('2d').getImageData(100 * q, 280 * q, 300 * q, 14 * q).data; let n = 0; for (let i = 0; i < d.length; i += 4) n += d[i] < 90; return !n; });
    await page.evaluate(() => { const o = S.fabricCanvas.getObjects().find(o => /Dear/.test(o.text)); S.fabricCanvas.setActiveObject(o); S.fabricCanvas.renderAll(); });
    await page.keyboard.press('Delete'); await page.waitForTimeout(250);
    check(await gone(), 'Delete takes the whole line away');
    await page.keyboard.press('Control+z'); await page.waitForTimeout(500);
    check(!await gone(), 'undo brings it back');
    await page.keyboard.press('Control+y'); await page.waitForTimeout(500);
    check(await gone(), 'redo takes it away again');
    await page.waitForTimeout(1200); await page.reload(); await shown(page); await page.waitForFunction(() => pageLines()); await page.waitForTimeout(300);
    check(await gone(), 'and a reload does not bring it back');
    f = await save(page);
    check(f && !/Dear/.test(words(f)) && /980\.00/.test(words(f)) && !remains(f, 'Tanner'), 'the file has it so', f && words(f));
    // pulled up or down a line comes along and stays under its neighbours; pulled along it marks words
    const at = t => page.evaluate(t => { const l = pageLines().find(l => l.line.text.includes(t)), b = S.fabricCanvas.upperCanvasEl.getBoundingClientRect(), [a, , c] = l.box; return [b.left + a[0] * S.scale, b.top + (a[1] + c[1]) / 2 * S.scale]; }, t);
    const pull = async (t, dx, dy) => { const [x, y] = await at(t); await page.mouse.move(x + 3, y); await page.mouse.down(); await page.mouse.move(x + 3 + dx, y + dy, {steps: 8}); await page.mouse.up(); await page.waitForTimeout(150); };
    const was = wordBox(f, '1,200.00'); await pull('1,200.00', 3, -30); await leave(page);
    await pull('80.00', 60, 0); await page.keyboard.type('75.00'); await leave(page);
    f = await save(page);
    const is = f && wordBox(f, '1,200.00');
    const up = 30 / await page.evaluate(() => S.scale);
    check(is && Math.abs(is[2] - was[2]) < .1 && Math.abs(was[1] - is[1] - up) < 1.5, 'a printed line can be pulled to another place', [was, is]);
    check(f && /75\.00/.test(words(f)) && !/\b80\.00/.test(words(f).replace('980.00', '')), 'words marked by pulling along them are typed over', f && words(f));
    // a page on its side
    await goTo(page, 2);
    await change(page, 'Second page', '1987', '2031'); await leave(page);
    const g = await save(page);
    const e = wordBox(src, '1987', 2), h = g && wordBox(g, '2031', 2);
    check(h && e.every((v, i) => Math.abs(v - h[i]) < 1), 'a turned page is changed in place', [e, h]);
    check(!page.errors.length, 'no errors', page.errors);
    check(page.asked.every(u => /^GET https:\/\/(cdnjs\.cloudflare\.com|cdn\.jsdelivr\.net|fonts\.(googleapis|gstatic)\.com)\//.test(u)), 'nothing is sent anywhere', page.asked);
  },
  async letters() {
    const page = await open('subset.pdf');
    await change(page, 'Paid on', 'Ann Lee', 'Zoë Quick'); await leave(page);
    await page.waitForTimeout(600);
    const black = await screenInk(page, 'black'), f = await save(page); if (!f) return;
    check(/Paid on 3 May by Zoë Quick/.test(flat(f)), 'letters the file\'s font lacks can be typed, and selected in the file', flat(f));
    sameBox(black, inkIn(f, 'black'), 'and look as on the screen', 1.5);
    if (existsSync(join(modules, '@fontsource/arimo'))) check(fontsOf(f).some(n => /arimo/i.test(n)), 'they come from the same family', fontsOf(f));
    else console.log('        (no @fontsource/arimo: only the way without a connection was tried)');
    // the same without a connection
    const p2 = await open(); await p2.route(/@fontsource/, r => r.abort()); await load(p2, 'subset.pdf');
    await change(p2, 'Paid on', 'Ann Lee', 'Zoë Quick'); await leave(p2); await p2.waitForTimeout(400);
    const g = await save(p2);
    check(g && /Paid on 3 May by Zoë Quick/.test(flat(g)), 'without a connection the reader\'s own Helvetica stands in', g && flat(g));
    // a letter no font at hand has: the line goes in as a picture, in its place
    await change(p2, 'Paid on', 'Paid', 'Оплата'); await leave(p2); await p2.waitForTimeout(300);
    const k = await save(p2), was = inkIn(g, 'black'), now = k && inkIn(k, 'black');
    check(k && /These words run/.test(flat(k)) && !/Paid/.test(flat(k)) && now.area > was.area - 20 && Math.abs(now.x0 - was.x0) < 2, 'letters nobody has are there to be seen', [k && flat(k), was, now]);
    // with the connection other alphabets come from the collection, and stay words
    if (existsSync(join(modules, '@fontsource/arimo'))) {
      await change(page, 'Paid on', 'Zoë Quick', 'Ивана Dvořák Ελένη'); await leave(page); await page.waitForTimeout(300);
      const m = await save(page);
      check(m && /Paid on 3 May by Ивана Dvořák Ελένη/.test(flat(m)), 'Czech, Cyrillic and Greek are words in the file too', m && flat(m));
    }
    // both edges of a justified line stay where they were
    const line = await page.evaluate(() => pageLines().map(l => l.line.text).find(t => /over several/.test(t)) || pageLines()[1].line.text);
    const word = line.trim().split(' ').at(-1), a = wordBox(f, word);
    await change(page, line, 'words', 'word'); await leave(page);
    const h = await save(page), b = h && wordBox(h, word);
    check(a && b && Math.abs(a[2] - b[2]) < .3, 'a line with two straight edges keeps both', [line, a, b]);
    check(!page.errors.length && !p2.errors.length, 'no errors', [...page.errors, ...p2.errors]);
  },
  async untouched() {
    for (const n of ['letter', 'subset', 'cropturned']) {
      const page = await open(n + '.pdf');
      await page.waitForFunction(() => pageLines());
      // every line of the page is opened and written back with its own words
      const count = await page.evaluate(async () => {
        const lines = pageLines().slice(); let n = 0;
        for (const l of lines) { openLine(l.line, {clientX: 0, clientY: 0}); const o = S.fabricCanvas.getActiveObject(); if (!o) continue; o.touched = true; n++; o.insertChars('x', null, 0); o.removeChars(0, 1); o.fire('changed'); S.fabricCanvas.fire('text:changed', {target: o}); o.exitEditing(); S.fabricCanvas.discardActiveObject(); }
        return n;
      });
      const f = await save(page); if (!f) continue;
      const d = differ(pixels(fx(n + '.pdf')), pixels(f));
      check(count > 0 && d < 40, `${n}: ${count} lines opened and written back look as they did`, d);
      check(flat(f) === flat(fx(n + '.pdf')), `${n}: and read as they did`, [flat(fx(n + '.pdf')), flat(f)]);
      await page.context().close();
    }
  },
  async cut() {
    const page = await open('letter.pdf');
    await put(page, 'whiteout', 95, 278, {});
    // over the name only
    const box = wordBox(fx('letter.pdf'), 'Tanner,');
    await page.evaluate(([x0, y0, x1, y1]) => { const o = S.fabricCanvas.getObjects().at(-1), s = S.scale; o.set({left: x0 * s, top: y0 * s, width: (x1 - x0) * s / o.scaleX, height: (y1 - y0) * s / o.scaleY}); o.setCoords(); S.fabricCanvas.fire('object:modified', {target: o}); }, box);
    const f = await save(page); if (!f) return;
    check(!/Tanner/.test(words(f)) && !remains(f, 'Tanner'), 'words under a white cover are not in the file any more', flat(f));
    check(/Dear Ms/.test(flat(f)) && /your visit is on 14 March 2025\./.test(flat(f)), 'the words beside it are', flat(f));
    const a = wordBox(fx('letter.pdf'), 'visit'), b = wordBox(f, 'visit');
    check(b && a.every((v, i) => Math.abs(v - b[i]) < .1), 'and have not moved', [a, b]);
    check(!page.errors.length, 'no errors', page.errors);
  }
};

// ---------------------------------------------------------------- run
for (const cmd of ['pdftoppm', 'pdftotext']) if (spawnSync(cmd, ['-v']).error) { console.log('skip: needs ' + cmd); process.exit(0); }
const TYPES = {html: 'text/html', js: 'text/javascript', json: 'application/json'};
const server = createServer((q, r) => {
  const path = decodeURIComponent(q.url.split('?')[0]), f = path === '/tools/pdf_editor.html' ? PAGE : join(ROOT, path);
  if (!existsSync(f) || path.endsWith('/')) { r.writeHead(404); return r.end(); }
  r.writeHead(200, {'content-type': TYPES[f.split('.').pop()] || 'application/octet-stream'}); r.end(readFileSync(f));
});
await new Promise(r => server.listen(0, r));
base = 'http://localhost:' + server.address().port;
browser = await chromium.launch();
await fixtures();
const picked = process.argv.slice(2).filter(a => suites[a]);
const queue = picked.length ? picked : Object.keys(suites);
await Promise.all([0, 1, 2, 3].map(async () => {
  while (queue.length) {
    const n = queue.shift(), was = fails;
    try { await suites[n](); } catch (e) { check(false, `${n} ran to its end`, e.message.split('\n').slice(0, 9).join(' ') + (e.stack.match(/pdf_editor\.mjs:\d+/g) || []).join(' ')); }
    console.log(`${fails === was ? 'ok  ' : '    '}  ${n}`);
  }
}));
await browser.close(); server.close();
console.log(`\n${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
