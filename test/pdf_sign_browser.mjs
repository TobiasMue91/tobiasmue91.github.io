// Browser suite of test/pdf_sign.mjs: the real tools/pdf_sign.html in headless Chromium, served from a local
// server, its jsDelivr and unpkg requests answered from node_modules (test/cdn_mirror.mjs) and Google Fonts
// answered empty, so nothing goes over the network. Run it through `node test/pdf_sign.mjs browser`.
//
// It signs files the way a person does - draws on the pad with the mouse, drags the signature onto a line,
// types into a text box - downloads the result and checks it with poppler: the ink is where the item was on
// screen (page 1 upright, page 2 turned by /Rotate 90), the original words are still text, the typed words
// are text where Helvetica can hold them. Then the awkward files: not a PDF, a Word file, an empty file, a
// cut-off PDF, a PDF locked with a password (wrong, then right), one locked only against changes; a reload
// that must bring the work back; a saved signature on the next visit; the phone layout; and that no request
// leaves for anywhere but the program's own libraries.

import {createServer} from 'http';
import {readFileSync, writeFileSync, existsSync} from 'fs';
import {join, extname, dirname} from 'path';
import {createRequire} from 'module';
import {execFileSync, spawnSync} from 'child_process';

export async function run({PDFLib, ROOT, TMP, check, eq, skip, inkBox, pdftotext, has}) {
  const require = createRequire(import.meta.url);
  let chromium = null;
  try { ({chromium} = require('playwright')); } catch (e) {}
  let modules = null;
  for (const base of [ROOT, process.env.PDFJS_DIR, '/tmp/claude-0/deps'].filter(Boolean)) {
    try { modules = dirname(dirname(createRequire(join(base, 'x.js')).resolve('pdfjs-dist/package.json'))); break; } catch (e) {}
  }
  if (!chromium || !modules || !PDFLib) { skip(`needs playwright, pdfjs-dist@6.5.438 and pdf-lib`); return; }
  if (!has('pdftoppm')) { skip('needs pdftoppm'); return; }
  const {mirrorCdn} = await import('./cdn_mirror.mjs');

  // ---- fixtures
  const {PDFDocument, StandardFonts, rgb, degrees} = PDFLib;
  async function makePdf(pages) {
    const d = await PDFDocument.create(), f = await d.embedFont(StandardFonts.Helvetica);
    for (const pg of pages) {
      const p = d.addPage([pg.w, pg.h]);
      p.drawText(pg.words, {x: 40, y: pg.h - 60, size: 14, font: f, color: rgb(0.4, 0.4, 0.4)});
      p.drawLine({start: {x: 40, y: 200}, end: {x: 300, y: 200}, thickness: 1, color: rgb(0.4, 0.4, 0.4)});
      if (pg.rotate) p.setRotation(degrees(pg.rotate));
    }
    return Buffer.from(await d.save());
  }
  const fx = {};
  fx['Lease agreement.pdf'] = await makePdf([{w: 612, h: 792, words: 'First page words'}, {w: 612, h: 792, words: 'Second page turned', rotate: 90}]);
  fx['notes.pdf'] = Buffer.from('Shopping list\n- milk\n');
  fx['Contract.docx'] = Buffer.from('PK\x03\x04\x14\x00word/document.xml', 'latin1');
  fx['empty.pdf'] = Buffer.alloc(0);
  fx['cut.pdf'] = fx['Lease agreement.pdf'].subarray(0, 400);
  // a form: page 1 has no place to sign, page 2 has "Name:", "Signature:" and "Date:" with rules that start well after the labels
  {
    const d = await PDFDocument.create(), f = await d.embedFont(StandardFonts.Helvetica);
    d.addPage([612, 792]).drawText('Terms and conditions', {x: 60, y: 700, size: 14, font: f});
    const p = d.addPage([612, 792]);
    for (const [label, y, x0, x1] of [['Name:', 500, 200, 420], ['Signature:', 440, 200, 420], ['Date:', 380, 200, 270]]) {
      p.drawText(label, {x: 60, y, size: 11, font: f});
      p.drawLine({start: {x: x0, y: y - 2}, end: {x: x1, y: y - 2}, thickness: 0.8, color: rgb(0, 0, 0)});
    }
    p.drawRectangle({x: 60, y: 300, width: 12, height: 12, borderWidth: 1, borderColor: rgb(0, 0, 0)});
    fx['form.pdf'] = Buffer.from(await d.save());
  }
  for (const [k, v] of Object.entries(fx)) writeFileSync(join(TMP, k), v);
  const one = await makePdf([{w: 595, h: 842, words: 'Locked words'}]);
  writeFileSync(join(TMP, 'plain-one.pdf'), one);
  const py = spawnSync('python3', ['-c', `
import pypdf, sys
for name, user, owner in (('locked.pdf', 'secret', 'owner1'), ('restricted.pdf', '', 'owner2')):
    r = pypdf.PdfReader(sys.argv[1]); w = pypdf.PdfWriter()
    for p in r.pages: w.add_page(p)
    w.encrypt(user_password=user, owner_password=owner, algorithm='AES-128', permissions_flag=4)
    w.write(sys.argv[2] + '/' + name)
`, join(TMP, 'plain-one.pdf'), TMP]);
  const haveLocked = py.status === 0;

  // ---- server and browser
  const TYPES = {'.html': 'text/html', '.js': 'text/javascript'};
  const server = createServer((q, r) => {
    const p = join(ROOT, decodeURIComponent(q.url.split('?')[0]));
    if (!p.startsWith(ROOT) || !existsSync(p)) { r.writeHead(404); r.end(); return; }
    r.writeHead(200, {'content-type': TYPES[extname(p)] || 'application/octet-stream'}); r.end(readFileSync(p));
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const ORIGIN = `http://127.0.0.1:${server.address().port}`;
  const URL_ = ORIGIN + '/tools/pdf_sign.html';
  const browser = await chromium.launch();
  const fresh = async (viewport, ctxIn) => {
    const ctx = ctxIn || await browser.newContext({viewport: viewport || {width: 1280, height: 860}, acceptDownloads: true});
    const page = await ctx.newPage();
    const errors = [], requests = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('request', r => requests.push(r.url()));
    await page.route(/fonts\.(googleapis|gstatic)\.com/, r => r.fulfill({status: 200, body: '', contentType: 'text/css'}));
    await mirrorCdn(page, modules);
    await page.goto(URL_);
    await page.waitForFunction(() => window.__pdfSign && window.__pdfSign.doc && window.__pdfSign.items.length >= 0 && document.querySelector('.page canvas[aria-hidden]'), null, {timeout: 30000});
    return {ctx, page, errors, requests};
  };
  const open = async (page, file) => {
    await page.setInputFiles('#fileInput', join(TMP, file));
    await page.waitForFunction(f => (window.__pdfSign.doc && window.__pdfSign.doc.name === f && document.querySelector('.page canvas[aria-hidden]'))
      || document.querySelector('.notice'), file, {timeout: 20000});
  };
  const notices = page => page.$$eval('.notice', ns => ns.map(n => n.textContent.replace(/\s+/g, ' ').trim()));
  const items = page => page.evaluate(() => window.__pdfSign.items.map(it => ({page: it.page, kind: it.kind, role: it.role, text: it.text, box: it.box, color: it.color})));
  const download = async page => {
    const [dl] = await Promise.all([page.waitForEvent('download', {timeout: 30000}), page.click('#dlBtn')]);
    const f = join(TMP, 'out-' + Date.now() + '.pdf');
    await dl.saveAs(f);
    return {name: dl.suggestedFilename(), bytes: readFileSync(f)};
  };
  const isBlueInk = (r, g, b) => b > 110 && r < 70 && g < 90;
  const drawSignature = async page => {
    const pad = await page.$('#padCanvas');
    const r = await pad.boundingBox();
    await page.mouse.move(r.x + r.width * 0.15, r.y + r.height * 0.6);
    await page.mouse.down();
    for (let i = 0; i <= 30; i++) await page.mouse.move(r.x + r.width * (0.15 + 0.6 * i / 30), r.y + r.height * (0.6 - 0.25 * Math.sin(i / 3)), {steps: 2});
    await page.mouse.up();
    await page.mouse.move(r.x + r.width * 0.3, r.y + r.height * 0.3);
    await page.mouse.down();
    await page.mouse.move(r.x + r.width * 0.35, r.y + r.height * 0.7, {steps: 8});
    await page.mouse.up();
  };

  // ---- a slow line: the example is ready only after somebody has opened a file, and must not push it out
  {
    const page = await browser.newPage();
    await page.route(/fonts\.(googleapis|gstatic)\.com/, r => r.fulfill({status: 200, body: '', contentType: 'text/css'}));
    await mirrorCdn(page, modules);
    await page.route(/unpkg\.com\/pdf-lib/, async r => { await new Promise(go => setTimeout(go, 2000)); await r.fallback(); });
    await page.goto(URL_);
    await page.setInputFiles('#fileInput', join(TMP, 'Lease agreement.pdf'));
    await page.waitForTimeout(3500);
    eq(await page.evaluate(() => window.__pdfSign.doc && window.__pdfSign.doc.name), 'Lease agreement.pdf', 'slow line: the opened file stays, no example over it');
    await page.close();
  }

  // ---- arrival
  {
    const {ctx, page, errors, requests} = await fresh();
    const its = await items(page);
    eq(its.map(i => i.role), ['sig', 'date'], 'arrival: the example carries a signature and a date');
    check(await page.isHidden('#dlBtn'), 'arrival: Download is hidden while the example shows');
    check(await page.isVisible('#example'), 'arrival: the example is labelled as one');

    // wrong files keep the example and say what would work
    await open(page, 'notes.pdf');
    check((await notices(page)).some(t => /“notes\.pdf” is not a PDF/.test(t)), 'text named .pdf: "is not a PDF"', JSON.stringify(await notices(page)));
    await open(page, 'Contract.docx');
    check((await notices(page)).some(t => /Word file.*Save it as PDF/.test(t)), 'Word file: says to save as PDF');
    await open(page, 'empty.pdf');
    check((await notices(page)).some(t => /is empty/.test(t)), 'empty file');
    await open(page, 'cut.pdf');
    check((await notices(page)).some(t => /could not be read as a PDF/.test(t)), 'cut-off PDF');
    check(await page.evaluate(() => window.__pdfSign.doc.sample), 'after bad files the example is still there');

    // ---- sign a two-page file
    await open(page, 'Lease agreement.pdf');
    eq(await page.evaluate(() => window.__pdfSign.doc.pages.length), 2, 'opened: two pages');
    check(await page.isVisible('#dlBtn'), 'opened: Download shows');
    eq((await items(page)).length, 0, 'opened: the example items are gone');
    // download with nothing added
    await page.click('#dlBtn');
    check(/Nothing added yet/.test(await page.textContent('#status')), 'nothing added: Download says to add a signature first');

    await page.click('#tSign');
    await page.waitForSelector('#sigDlg[open]');
    await page.click('#sigOk');
    check(/Draw your signature/.test(await page.textContent('#dlgErr')), 'empty pad: the error is next to the pad');
    await page.click('#dlgColor button[aria-label="Blue ink"]');
    await drawSignature(page);
    await page.click('#sigOk');
    await page.waitForFunction(() => window.__pdfSign.items.length === 1);
    let its1 = await items(page);
    eq([its1[0].kind, its1[0].role, its1[0].color, its1[0].page], ['ink', 'sig', 'blue', 0], 'drawn signature placed on page 1 in blue');

    // drag it onto the line at (40, 792-200) user = display (40, 592)
    const el = await page.$('.item');
    const eb = await el.boundingBox();
    const pb = await (await page.$('.page[data-i="0"]')).boundingBox();
    const f = await page.evaluate(() => window.__pdfSign.factor);
    const want = {x: 60, y: 592 - its1[0].box.h};
    await page.mouse.move(eb.x + eb.width / 2, eb.y + eb.height / 2);
    await page.mouse.down();
    await page.mouse.move(pb.x + (want.x + its1[0].box.w / 2) * f, pb.y + (want.y + its1[0].box.h / 2) * f, {steps: 12});
    await page.mouse.up();
    its1 = await items(page);
    check(Math.abs(its1[0].box.x - want.x) < 1.5 && Math.abs(its1[0].box.y - want.y) < 1.5, 'dragged onto the line', JSON.stringify(its1[0].box));

    // resize with the corner handle: twice as wide
    const h = await page.$('.item.sel .h');
    const hb = await h.boundingBox();
    const w0 = its1[0].box.w;
    await page.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2);
    await page.mouse.down();
    await page.mouse.move(hb.x + hb.width / 2 + w0 * f, hb.y + hb.height / 2 + its1[0].box.h * f, {steps: 8});
    await page.mouse.up();
    its1 = await items(page);
    check(Math.abs(its1[0].box.w - 2 * w0) < 3, 'corner handle resizes, proportions kept', `${w0} -> ${its1[0].box.w}`);

    // text that Helvetica can hold, and text it cannot
    await page.click('#tText');
    await page.click('#ctxColor button[aria-label="Black ink"]');
    await page.click('#ctxText');
    await page.keyboard.type('Jürgen Müller – 3B');
    await page.keyboard.press('Enter');
    await page.click('#tText');
    await page.keyboard.type('Łukasz');
    await page.keyboard.press('Enter');
    await page.click('#tDate');
    await page.click('#ctxColor button[aria-label="Black ink"]');
    await page.click('#tTick');
    let all = await items(page);
    eq(all.map(i => i.role), ['sig', 'text', 'text', 'date', 'mark'], 'text, text, date, tick added');
    eq(all[1].text, 'Jürgen Müller – 3B', 'typed text reaches the item');
    await page.click('#tUndo');
    eq((await items(page)).length, 4, 'undo removes the tick');
    await page.keyboard.press('Control+Shift+Z');
    eq((await items(page)).length, 5, 'redo brings it back');
    await page.click('.item:last-of-type', {position: {x: 4, y: 4}});
    await page.keyboard.press('Delete');
    eq((await items(page)).length, 4, 'Delete removes the selected tick');
    eq((await items(page)).filter(i => i.color === 'blue').length, 1, 'only the signature is blue (the rest was switched to black)');
    const bx = (await items(page)).map(i => i.box);
    check(bx.every((a, i) => bx.every((b, j) => i === j || !(a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h))), 'new things are not dropped on top of each other');

    // a tick on page 2 (turned by /Rotate 90)
    await page.evaluate(() => document.querySelector('.page[data-i="1"]').scrollIntoView());
    await page.waitForTimeout(200);
    await page.click('#tTick');
    all = await items(page);
    eq(all[all.length - 1].page, 1, 'a tick added while page 2 is in view lands on page 2');
    await page.click('#ctxColor button[aria-label="Blue ink"]');

    const out = await download(page);
    eq(out.name, 'Lease agreement-signed.pdf', 'download name');
    all = await items(page);
    const sig = all[0].box, tick = all[all.length - 1].box;
    const r1 = inkBox(out.bytes, 0, isBlueInk);
    check(r1.box && Math.abs(r1.box.x - sig.x) <= 3 && Math.abs(r1.box.y - sig.y) <= 3 && Math.abs(r1.box.w - sig.w) <= 4,
      'page 1: the ink in the file is where it was on screen', JSON.stringify({file: r1.box, screen: sig}));
    const r2 = inkBox(out.bytes, 1, isBlueInk);
    check(r2.W === 792 && r2.H === 612, 'page 2 still shows landscape (its /Rotate kept)', `${r2.W}x${r2.H}`);
    check(r2.box && Math.abs(r2.box.x - tick.x) <= 3 && Math.abs(r2.box.y - tick.y) <= 3, 'page 2: the tick is where it was on screen', JSON.stringify({file: r2.box, screen: tick}));
    const txt = pdftotext(out.bytes);
    check(/First page words/.test(txt) && /Second page turned/.test(txt), 'the original words are still text');
    check(/Jürgen Müller – 3B/.test(txt), 'typed text is real text in the file', txt.slice(0, 300));
    check(!/Łukasz/.test(txt), 'text Helvetica cannot hold goes in as a picture');
    check(/Saved/.test(await page.textContent('#status')), 'the status says it was saved');

    // ---- reload brings the work back
    const before = await items(page); const nItems = before.length; await page.waitForTimeout(400); // a person does not reload within a fraction of a second
    await page.reload();
    await page.waitForFunction(() => window.__pdfSign && window.__pdfSign.doc && !window.__pdfSign.doc.sample && window.__pdfSign.items.length > 0, null, {timeout: 20000}).catch(() => {});
    eq(await page.evaluate(() => window.__pdfSign.doc && window.__pdfSign.doc.name), 'Lease agreement.pdf', 'reload: the file is back');
    eq((await items(page)).length, nItems, 'reload: everything added is back');

    // ---- the signature is remembered on this device
    const p2 = await ctx.newPage();
    await p2.route(/fonts\.(googleapis|gstatic)\.com/, r => r.fulfill({status: 200, body: '', contentType: 'text/css'}));
    await mirrorCdn(p2, modules);
    await p2.goto(URL_);
    await p2.waitForFunction(() => window.__pdfSign && window.__pdfSign.doc, null, {timeout: 20000});
    check(await p2.evaluate(() => window.__pdfSign.doc.sample), 'a new tab starts with the example, not the last file');
    await p2.click('#tSign');
    check(await p2.isVisible('#savedList .savedsig'), 'next visit: the saved signature is offered');
    const stored = await p2.evaluate(() => JSON.parse(localStorage.getItem('pdfSign.v1')));
    eq([stored.sigs.length, stored.color], [1, 'blue'], 'stored: one signature and the ink colour');
    await p2.click('#savedList .forget');
    eq(await p2.evaluate(() => JSON.parse(localStorage.getItem('pdfSign.v1')).sigs.length), 0, 'Forget removes it from this device');

    const foreign = requests.filter(u => !u.startsWith(ORIGIN) && !u.startsWith('blob:') && !u.startsWith('data:')
      && !/^https:\/\/(cdn\.jsdelivr\.net\/npm\/pdfjs-dist@6\.5\.438\/|unpkg\.com\/pdf-lib@1\.17\.1\/|fonts\.(googleapis|gstatic)\.com\/)/.test(u));
    eq(foreign, [], 'no request leaves for anywhere but the libraries and fonts');
    eq(errors, [], 'no console errors');
    await ctx.close();
  }

  // ---- placing things where a form wants them
  {
    const {ctx, page, errors} = await fresh();
    await open(page, 'form.pdf');
    await page.click('#tSign');
    await page.waitForSelector('#sigDlg[open]');
    await drawSignature(page);
    await page.click('#sigOk');
    await page.waitForFunction(() => window.__pdfSign.items.length === 1);
    let it = (await items(page))[0];
    // display y of a baseline = 792 - y; the rule starts at x = 200
    check(it.page === 1 && Math.abs(it.box.x - 203) < 4 && Math.abs(it.box.y + it.box.h * 0.82 - (792 - 438)) < 4,
      'Signature from page 1 lands on page 2, where its rule starts', JSON.stringify(it));
    await page.click('#tDate');
    await page.waitForFunction(() => window.__pdfSign.items.length === 2);
    it = (await items(page))[1];
    const baseline = it.box.y + it.box.h - 0.25 * 11;
    check(it.page === 1 && Math.abs(it.box.x - 203) < 4 && baseline < 792 - 378 && baseline > 792 - 386,
      'Date goes onto the date rule, its baseline just above it', JSON.stringify(it));
    check(it.box.w <= 70.5 && /^[A-Z][a-z]{2} \d{1,2}, \d{4}$/.test(it.text), 'a 70 pt rule gets the month cut short (never all figures), and it fits', JSON.stringify(it));
    await page.waitForTimeout(900); // the page glides to what was placed
    await page.click('#tText');
    await page.keyboard.type('Ada Lovelace');
    await page.waitForFunction(() => window.__pdfSign.items.length === 3);
    it = (await items(page))[2];
    check(it.page === 1 && Math.abs(it.box.x - 203) < 4 && Math.abs(it.box.y + it.box.h - (792 - 498)) < 8, 'a text box goes to the visible "Name:" blank', JSON.stringify(it));
    eq(it.text, 'Ada Lovelace', 'what was typed while the box appeared is kept');
    await page.keyboard.press('Escape');
    // aim a tick: tap the checkbox, then Tick
    const pb = await (await page.$('.page[data-i="1"]')).boundingBox();
    const f = await page.evaluate(() => window.__pdfSign.factor);
    await page.mouse.click(pb.x + 66 * f, pb.y + (792 - 306) * f);
    await page.click('#tTick');
    it = (await items(page))[3];
    check(it.page === 1 && Math.abs(it.box.x + it.box.w / 2 - 66) < 2 && Math.abs(it.box.y + it.box.h / 2 - 486) < 2, 'Tick lands where the page was tapped', JSON.stringify(it));
    // a selected tick follows a tap
    await page.mouse.click(pb.x + 300 * f, pb.y + 200 * f);
    it = (await items(page))[3];
    check(Math.abs(it.box.x + it.box.w / 2 - 300) < 2 && Math.abs(it.box.y + it.box.h / 2 - 200) < 2, 'a selected tick jumps to the next tap', JSON.stringify(it));

    // a photo of a signature with a hard shadow and a dark table along one edge
    const photo = join(TMP, 'sig-photo.png');
    const py2 = spawnSync('python3', ['-c', `
from PIL import Image, ImageDraw
import sys
W, H = 900, 500
im = Image.new('RGB', (W, H), (205, 200, 190)); d = ImageDraw.Draw(im)
for x in range(600, W): d.line([(x, 0), (x, H)], fill=(max(90, 205 - (x - 600)), max(88, 200 - (x - 600)), max(80, 190 - (x - 600))))
d.rectangle([0, 0, W, 30], fill=(40, 30, 25))
d.line([(120, 300), (300, 180), (420, 320), (560, 190), (780, 300)], fill=(30, 35, 70), width=9)
im.save(sys.argv[1])
`, photo]);
    if (py2.status !== 0) skip('PIL not available: photo test');
    else {
      await page.click('#tSign');
      await page.click('#tabUp');
      const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.click('#upPick')]);
      await fc.setFiles(photo);
      await page.waitForSelector('#upPrev:not(.hide)');
      const dims = await page.$eval('#upImg', im => new Promise(r => { const f = () => r([im.naturalWidth, im.naturalHeight]); im.complete ? f() : (im.onload = f); }));
      check(dims[0] > 600 && dims[0] < 720 && dims[1] > 130 && dims[1] < 190, 'photo: trimmed to the pen, the shadow and the table dropped', JSON.stringify(dims));
      await page.click('#sigCancel');
    }
    // zoom in to check, and back
    const f1 = await page.evaluate(() => window.__pdfSign.factor);
    await page.click('#zoomBtn');
    const f2 = await page.evaluate(() => window.__pdfSign.factor);
    check(f2 > f1 * 1.5, 'Zoom in enlarges the pages', `${f1} -> ${f2}`);
    await page.click('#zoomBtn');
    check(Math.abs(await page.evaluate(() => window.__pdfSign.factor) - f1) < 1e-6, 'and back to the width');
    eq(errors, [], 'placing: no console errors');
    await ctx.close();
  }

  // ---- locked files
  if (!haveLocked) skip('pypdf not installed: locked-file tests');
  else {
    const {ctx, page, errors} = await fresh();
    await open(page, 'locked.pdf');
    check(await page.isVisible('.notice input[type=password]'), 'password PDF: asks for the password');
    await page.fill('.notice input[type=password]', 'wrong');
    await page.keyboard.press('Enter');
    await page.waitForSelector('.notice.err input[type=password]');
    check((await notices(page)).some(t => /did not open/.test(t)), 'wrong password: says so and asks again');
    await page.fill('.notice input[type=password]', 'secret');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => window.__pdfSign.doc && window.__pdfSign.doc.name === 'locked.pdf');
    check((await notices(page)).some(t => /protected against changes/.test(t)), 'locked file: says the copy will be page pictures');
    await page.click('#tTick');
    await page.click('#ctxColor button[aria-label="Blue ink"]');
    const box = (await items(page))[0].box;
    const out = await download(page);
    const r = inkBox(out.bytes, 0, isBlueInk);
    check(r.W === 595 && r.H === 842, 'locked file: the copy keeps the page size', `${r.W}x${r.H}`);
    check(r.box && Math.abs(r.box.x - box.x) <= 3 && Math.abs(r.box.y - box.y) <= 3, 'locked file: the tick is where it was put', JSON.stringify({file: r.box, screen: box}));
    writeFileSync(join(TMP, 'copy.pdf'), out.bytes);
    const dump = execFileSync('pdfinfo', [join(TMP, 'copy.pdf')]).toString();
    check(!/Encrypted:\s+yes/.test(dump), 'the copy opens without the password');

    await open(page, 'restricted.pdf');
    check(await page.evaluate(() => window.__pdfSign.doc.name === 'restricted.pdf'), 'owner-locked file opens without asking');
    await page.click('#tTick');
    const o2 = await download(page);
    check(o2.bytes.length > 1000 && /%PDF/.test(o2.bytes.subarray(0, 10).toString()), 'owner-locked file: a signed copy is written');
    eq(errors, [], 'locked files: no console errors');
    await ctx.close();
  }

  // ---- phone
  {
    const {ctx, page, errors} = await fresh({width: 390, height: 844});
    const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    check(over <= 0, 'phone: no sideways scroll', String(over));
    const tb = await (await page.$('.tools')).boundingBox();
    check(tb.y + tb.height <= 844 && tb.y > 700, 'phone: the tools sit at the bottom', JSON.stringify(tb));
    const sb = await (await page.$('.item')).boundingBox();
    check(sb.y > 0 && sb.y + sb.height < tb.y, 'phone: the example signature is visible without scrolling', JSON.stringify(sb));
    await page.click('#tSign');
    const db = await (await page.$('#sigDlg')).boundingBox();
    check(db.width <= 390 && db.y >= 0, 'phone: the signature sheet fits', JSON.stringify(db));
    eq(await page.$eval('#typeName', e => e.getAttribute('autocomplete')), 'name', 'phone: the name field offers the stored name');
    await page.click('#sigCancel');
    // a fresh tick is a few pixels wide on a phone: dragging from just beside it must move it, not resize it
    await page.click('#tTick');
    const t0 = (await items(page)).at(-1).box;
    const tb2 = await (await page.$('.item.sel')).boundingBox();
    await page.mouse.move(tb2.x + tb2.width + 6, tb2.y + tb2.height + 6);
    await page.mouse.down();
    await page.mouse.move(tb2.x + tb2.width + 6 + 40, tb2.y + tb2.height + 6 - 30, {steps: 6});
    await page.mouse.up();
    const t1 = (await items(page)).at(-1).box;
    check(t1.x > t0.x + 20 && Math.abs(t1.w - t0.w) < 0.01, 'phone: a tiny tick is dragged from its grip, not resized', JSON.stringify([t0, t1]));
    eq(errors, [], 'phone: no console errors');
    await ctx.close();
  }

  await browser.close();
  server.close();
}
