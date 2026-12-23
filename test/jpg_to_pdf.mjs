#!/usr/bin/env node
// Test suite for tools/jpg_to_pdf.html (JPG to PDF).
//
// Promises: a JPEG or plain PNG goes into the PDF byte for byte (nothing decoded, nothing compressed again), minus Exif,
// comments and whatever trails the picture; a photo lies the way it is seen, for all 8 Exif orientations and every turn;
// the file is a sound PDF; a size limit is kept or the page says that it cannot be.
//
// The core (<script id="core">) runs in plain Node. Pictures in jpg_to_pdf.vectors.json were written by Pillow: 48x32,
// red | green over blue | yellow once upright, so a corner tells how it lies. The `render` suite has Poppler's pdftoppm
// draw our PDFs and looks at the corners; without pdftoppm it is skipped and says so. `browser` drives the page in
// Chromium (Playwright) and needs a server:
//
//   node test/jpg_to_pdf.mjs                     # jpeg png layout pdf fit text render
//   npx http-server -p 8099 & node test/jpg_to_pdf.mjs browser
//
import {readFileSync, writeFileSync, mkdtempSync, rmSync} from 'fs';
import {fileURLToPath} from 'url';
import {dirname, join} from 'path';
import {tmpdir} from 'os';
import {spawnSync} from 'child_process';
import {inflateSync} from 'zlib';
import {createRequire} from 'module';
import vm from 'vm';

const HERE = dirname(fileURLToPath(import.meta.url)), PAGE = join(HERE, '..', 'tools', 'jpg_to_pdf.html');
const V = Object.fromEntries(Object.entries(JSON.parse(readFileSync(join(HERE, 'jpg_to_pdf.vectors.json')))).map(([k, v]) => [k, new Uint8Array(Buffer.from(v, 'base64'))]));
const ctx = {module: {exports: {}}, Uint8Array, DataView, TextEncoder, Blob, Response, DecompressionStream, CompressionStream, console};
vm.runInNewContext(readFileSync(PAGE, 'utf8').match(/<script id="core">([\s\S]*?)<\/script>/)[1], ctx);
const C = ctx.module.exports;
let pass = 0, fail = 0;
const ok = (c, what, d = '') => { if (c) pass++; else { fail++; console.log(`  FAIL  ${what} ${d}`); } };
const eq = (a, b, what) => ok(JSON.stringify(a) === JSON.stringify(b), what, `\n        got ${JSON.stringify(a)}\n        want ${JSON.stringify(b)}`);
const near = (a, b, what, t = .01) => ok(Math.abs(a - b) <= t, what, `got ${a}, want ${b}`);
const cut = (b, keep) => Buffer.concat(keep.map(([s, e]) => Buffer.from(b.subarray(s, e))));
const image = (k, over) => { const b = V[k], kind = C.sniff(b), i = kind === 'jpeg' ? C.jpeg(b) : C.png(b); return {kind, orient: 1, ...i, data: i.keep.map(([s, e]) => b.subarray(s, e)), ...over}; };
const page = (img, turns = 0, o = {size: 'a4', margin: 0}) => { const s = C.swaps(img.orient, turns), [w, h] = s ? [img.h, img.w] : [img.w, img.h]; return {img, box: C.layout(w, h, o), m: C.matrix(img.orient, turns)}; };
const join2 = r => Buffer.concat(r.parts.map(p => Buffer.from(p)));

const T = {
  jpeg() {
    for (let o = 1; o <= 8; o++) { const j = C.jpeg(V['orient' + o]); eq([j.orient, j.w, j.h, new Date(j.taken).toISOString()], [o, ...(o > 4 ? [32, 48] : [48, 32]), `2021-06-0${o}T10:11:12.000Z`], `Exif orientation ${o}`); }
    const b = V.orient6, j = C.jpeg(b), c = cut(b, j.keep), s = c.toString('latin1');
    ok(!/Exif|secret/.test(s) && /secret/.test(Buffer.from(b).toString('latin1')), 'Exif (with the place) and comments are left out');
    const scan = x => { x = Buffer.from(x); return x.subarray(x.lastIndexOf(Buffer.from([0xff, 0xda]))).toString('hex'); };
    eq(scan(c), scan(b), 'the compressed picture is the same, byte for byte');
    eq(c.length, j.size, 'size is the sum of what is kept');
    const tail = new Uint8Array([...b, ...V.gray, 1, 2, 3]);           // iPhones append a second picture (MPF)
    eq(C.jpeg(tail).keep, j.keep, 'whatever follows the end of the picture is dropped');
    eq(C.jpeg(b.slice(0, b.length - 40)), null, 'a file cut short is not copied');
    eq(C.jpeg(new Uint8Array([0xff, 0xd8])), null, 'a bare start marker');
    eq(C.jpeg(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0])), null, 'segment length 0 ends, and does not loop');
    for (const [k, m] of [['lossless', 0xC3], ['arithmetic', 0xC9]]) { const x = b.slice(), i = Buffer.from(x).indexOf(Buffer.from([0xff, 0xc0])); x[i + 1] = m; eq(C.jpeg(x), null, k + ' JPEG is not copied'); }
    eq([C.jpeg(V.gray).comps, C.jpeg(V.cmyk).comps, C.jpeg(V.cmyk).adobe, C.jpeg(V.progressive).comps, C.jpeg(V.restart).w], [1, 4, true, 3, 48], 'grey, CMYK, progressive, restart markers');
    const p = C.jpeg(V.icc).icc; ok(p && p.n === 3 && Buffer.from(p.raw).includes('acsp'), 'colour profile is taken along');
  },
  png() {
    eq(['png_rgb', 'png_palette', 'png_gray', 'png_1bit'].map(k => { const p = C.png(V[k]); return [p.type, p.bits, p.w, p.h]; }), [[2, 8, 48, 32], [3, C.png(V.png_palette).bits, 48, 32], [0, 8, 48, 32], [0, 1, 48, 32]], 'opaque PNGs are copied');
    eq(C.png(V.png_rgba), null, 'transparent PNG has to be drawn');
    ok(C.png(V.png_icc).icc, 'iCCP profile found');
    eq(C.png(V.png_rgb.slice(0, 90)), null, 'a PNG cut short');
    const lace = V.png_rgb.slice(); lace[28] = 1; eq(C.png(lace), null, 'interlaced PNG has to be drawn');
    const sn = (...a) => C.sniff(new Uint8Array(Buffer.from(a.join(''), 'latin1')));
    eq([sn('GIF89a'), sn('RIFFxxxxWEBPVP8 '), sn('RIFFxxxxWEBPVP8L'), sn('BM'), sn('II*\0'), sn('%PDF-1.4'), sn('\0\0\0\x1cftypheic'), sn('\0\0\0\x1cftypavif'), sn('<?xml version="1.0"?><svg xmlns'), sn('hello'), sn('')], ['gif', 'webp', 'webp-exact', 'bmp', 'tiff', 'pdf', 'heic', 'avif', 'svg', null, null], 'kinds are told by content, not by name');
  },
  async alpha() {
    const d = await C.dropAlpha(V.png_rgba), raw = inflateSync(d.data);
    eq([d.w, d.h, raw.length], [48, 32, (48 * 3 + 1) * 32], 'fourth channel removed');
    const img = {kind: 'png', orient: 1, ...d, data: [d.data]};
    return img;
  },
  layout() {
    const A = [595.276, 841.89];
    let l = C.layout(3000, 4000, {size: 'a4', margin: 0}); near(l.pw, A[0], 'A4 width'); near(l.ph, A[1], 'A4 height'); near(l.w, A[0], 'fills the width'); near(l.y * 2 + l.h, l.ph, 'centred');
    l = C.layout(4000, 3000, {size: 'a4', margin: 0}); near(l.pw, A[1], 'a wide picture turns the sheet');
    l = C.layout(4000, 3000, {size: 'a4', dir: 'portrait', margin: 20}); near(l.pw, A[0], 'always upright'); near(l.x, 56.69, '20 mm edge'); near(l.w, A[0] - 113.386, 'inside both edges');
    l = C.layout(3000, 4000, {size: 'letter', dir: 'landscape', margin: 0}); eq([l.pw, l.ph], [792, 612], 'Letter sideways');
    l = C.layout(64, 64, {size: 'a4', margin: 0}); eq([l.w, l.h], [64, 64], 'an icon is not blown up');
    l = C.layout(1170, 23400, {size: 'picture', margin: 0}); near(l.ph, l.pw * 20, 'picture-shaped page keeps the shape'); ok(l.ph <= 14400, 'page within the PDF limit');
    l = C.layout(500, 60000, {size: 'picture', margin: 8}); ok(l.ph <= 14400.001 && l.w >= 3, 'extremely tall picture', JSON.stringify(l));
    l = C.layout(1, 1, {size: 'picture', margin: 0}); ok(l.pw >= 3, 'one pixel still makes a page');
  },
  pdf() {
    const a = image('orient1'), r = C.pdf([page(a), page(image('png_icc')), page(a, 1), page(image('icc'))], {title: 'Größe (1) \\ 🎄', date: new Date(Date.UTC(2026, 11, 24))}), b = join2(r), s = b.toString('latin1');
    eq(b.length, r.size, 'the size told is the size made');
    const start = +/startxref\n(\d+)/.exec(s)[1]; ok(s.slice(start, start + 4) === 'xref', 'startxref points at the table');
    s.slice(start).split('\n').filter(x => / n $/.test(x)).forEach((x, i) => ok(s.slice(+x.slice(0, 10)).startsWith(`${i + 1} 0 obj`), `xref entry ${i + 1}`));
    eq((s.match(/Subtype\/Image/g) || []).length, 3, 'a picture used twice is stored once');
    ok(b.includes(Buffer.concat(a.data.map(d => Buffer.from(d)))), 'the JPEG is in the file unchanged');
    ok(s.includes('/Title<FEFF00470072' ) && s.includes('D83CDF84'), 'title in UTF-16');
    ok(/Count 4/.test(s), 'four pages');
    for (const m of s.matchAll(/\/Length (\d+)>>\nstream\n/g)) ok(s.slice(m.index + m[0].length + +m[1]).startsWith('\nendstream'), 'stream length ' + m[1]);
  },
  async fit() {
    const sizes = [90, 70, 50, 40, 30, 20, 10, 5];
    for (const [lim, want] of [[100, 0], [90, 0], [89, 1], [45, 3], [5, 7], [4, -1]]) { let n = 0; eq(await C.fit(lim, async k => (n++, sizes[k])), want, `limit ${lim}`); ok(n <= 4, 'asks at most four times'); }
  },
  text() {
    eq(['IMG_10.jpg', 'img_9.jpg', 'IMG_1.jpg'].sort(C.byName), ['IMG_1.jpg', 'img_9.jpg', 'IMG_10.jpg'], 'names sort by number');
    eq(['a/b:c?', '  ', 'Übung 1.pdf', '..', 'a\u202egpj.exe', 'x'.repeat(300)].map(C.fileName).map(x => x.length > 60 ? x.length : x), ['a-b-c-', 'pictures', 'Übung 1', 'pictures', 'agpj.exe', 120], 'file names');
    eq([0, 999, 480000, 999999, 1234567, 12345678].map(C.bytes), ['1 KB', '1 KB', '480 KB', '1000 KB', '1.2 MB', '12 MB'], 'sizes');
  },
  async render() {
    const dir = mkdtempSync(join(tmpdir(), 'j2p-')), run = (...a) => spawnSync('pdftoppm', a, {encoding: 'utf8'});
    if (run('-v').error) { console.log('  skipped: no pdftoppm here (apt install poppler-utils)'); return; }
    const RGBY = [[220, 30, 30], [30, 180, 30], [30, 30, 220], [230, 210, 30]];                    // tl tr bl br
    const lum = c => { const l = c[0] * .299 + c[1] * .587 + c[2] * .114; return [l, l, l]; };
    const turn = (c, n) => { for (; n; n--) c = [c[2], c[0], c[3], c[1]]; return c; };
    const cases = [];
    for (let o = 1; o <= 8; o++) for (let t = 0; t < 4; t++) cases.push([`orientation ${o}, turned ${t}`, image('orient' + o), t, turn(RGBY, t), 25]);
    for (const k of ['icc', 'progressive', 'restart', 'png_rgb', 'png_palette', 'png_icc']) cases.push([k, image(k), 0, RGBY, 25]);
    cases.push(['cmyk', image('cmyk'), 0, RGBY, 85], ['gray', image('gray'), 0, RGBY.map(lum), 12], ['png_gray', image('png_gray'), 0, RGBY.map(lum), 12], ['alpha dropped', await T.alpha(), 0, RGBY, 5]);
    writeFileSync(join(dir, 'a.pdf'), join2(C.pdf(cases.map(c => page(c[1], c[2], {size: 'picture', margin: 0})), {title: 'x'})));
    const r = run('-r', '72', join(dir, 'a.pdf'), join(dir, 'p')); ok(!r.stderr.trim(), 'Poppler has nothing to complain about', r.stderr);
    cases.forEach(([name, img, t, want, tol], i) => {
      const b = readFileSync(join(dir, `p-${String(i + 1).padStart(2, '0')}.ppm`)), m = /^P6\s(\d+) (\d+)\s255\s/.exec(b.subarray(0, 40).toString('latin1')), w = +m[1], h = +m[2], at = (x, y) => [...b.subarray(m[0].length + (Math.floor(y * h) * w + Math.floor(x * w)) * 3).subarray(0, 3)];
      eq([w, h], t % 2 ? [32, 48] : [48, 32], name + ': page shape');
      [[.2, .2], [.8, .2], [.2, .8], [.8, .8]].forEach(([x, y], k) => { const g = at(x, y); ok(g.every((v, j) => Math.abs(v - want[k][j]) <= tol), `${name}: corner ${k}`, `got ${g}, want ${want[k]}`); });
    });
    rmSync(dir, {recursive: true});
  },
  async browser() {
    let pw; for (const at of [import.meta.url, '/']) try { pw = createRequire(at)('playwright'); break; } catch (e) { /* the next place */ }
    if (!pw) return console.log('  skipped: no Playwright');
    const b = await pw.chromium.launch(), URL_ = (process.env.BASE || 'http://localhost:8099') + '/tools/jpg_to_pdf.html';
    const f = (k, name = k + '.jpg') => ({name, mimeType: '', buffer: Buffer.from(V[k])});
    const c = await b.newContext({viewport: {width: 390, height: 800}, acceptDownloads: true, locale: 'de-DE'}), p = await c.newPage(), errors = [];
    p.setDefaultTimeout(8000); p.on('pageerror', e => errors.push(e.message)); p.on('console', m => m.type() === 'error' && !/ERR_|Failed to load/.test(m.text()) && errors.push(m.text()));
    const names = () => p.$$eval('#pages .strip span', n => n.map(x => x.textContent));
    const save = async () => { await p.waitForSelector('#save:enabled'); const [d] = await Promise.all([p.waitForEvent('download'), p.click('#save')]); return [d.suggestedFilename(), readFileSync(await d.path())]; };
    await p.goto(URL_);
    await p.setInputFiles('#file', [f('orient6', 'IMG_10.jpg'), f('png_rgba', 'IMG_9.png'), f('gray', 'IMG_1.jpg'), {name: 'broken.jpg', mimeType: '', buffer: Buffer.from(V.orient1.slice(0, 300))}, {name: 'a.pdf', mimeType: '', buffer: Buffer.from('%PDF-1.4')}, {name: 'nil.jpg', mimeType: '', buffer: Buffer.alloc(0)}]);
    await p.waitForSelector('#save:enabled');
    eq(await names(), ['IMG_10.jpg', 'IMG_9.png', 'IMG_1.jpg'], 'good pictures come in, in the order chosen');
    eq(await p.$$eval('#problems li b', n => n.map(x => x.textContent.trim())), ['broken.jpg', 'a.pdf', 'nil.jpg'], 'each bad file is named');
    eq(await p.inputValue('#size'), 'picture', 'the page fits the picture');
    await p.selectOption('#order', 'name'); eq(await names(), ['IMG_1.jpg', 'IMG_9.png', 'IMG_10.jpg'], 'by name, counting');
    await p.click('#toast button'); eq(await names(), ['IMG_10.jpg', 'IMG_9.png', 'IMG_1.jpg'], 'undo');
    ok(!await p.isVisible('#hint button'), 'no nagging about an order the person chose');
    await p.click('#pages li:nth-child(1) [data-do=turn]'); eq(await p.isVisible('#toast button'), false, 'a later change takes the old Undo away');
    for (let i = 0; i < 3; i++) await p.click('#pages li:nth-child(1) [data-do=turn]');
    await p.click('#pages li:nth-child(1) [data-do=right]'); await p.click('#pages li:nth-child(3) [data-do=bin]'); eq(await names(), ['IMG_9.png', 'IMG_10.jpg'], 'later, remove');
    await p.click('#pages li:nth-child(1) [data-do=turn]');
    let [n, pdf] = await save(); eq(n, 'pictures.pdf', 'file name'); ok(/Count 2/.test(pdf.toString('latin1')) && pdf.includes(cut(V.orient6, C.jpeg(V.orient6).keep)), 'the saved PDF holds the JPEG unchanged');
    await p.waitForTimeout(400); await p.reload(); await p.waitForSelector('#save:enabled'); eq(await names(), ['IMG_9.png', 'IMG_10.jpg'], 'still there after a reload');
    const [, again] = await save(); eq(again.length, pdf.length, 'and turned as before');
    await p.click('#clear'); eq(await p.isVisible('#choose'), true, 'start over'); await p.waitForTimeout(300); await p.reload(); await p.waitForTimeout(500); eq(await p.isVisible('#choose'), true, 'and nothing comes back');
    // a size limit, on pictures full of noise
    const big = await p.evaluate(async () => { const c = document.createElement('canvas'); c.width = 2600; c.height = 1900; const g = c.getContext('2d'), d = g.createImageData(2600, 1900); let s = 1; for (let i = 0; i < d.data.length; i++) { s = s * 16807 % 2147483647; d.data[i] = i % 4 === 3 ? 255 : s & 255; } g.putImageData(d, 0, 0); return (await new Promise(r => c.toBlob(r, 'image/jpeg', .8))).arrayBuffer().then(a => { let t = ''; const u = new Uint8Array(a); for (let i = 0; i < u.length; i += 8192) t += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(t); }); });
    await p.setInputFiles('#file', [{name: 'noise.jpg', mimeType: '', buffer: Buffer.from(big, 'base64')}]); await p.waitForSelector('#save:enabled');
    await p.selectOption('#limit', '1'); const [, small] = await save(); ok(small.length <= 1e6 && small.length > 2e5, 'under 1 MB', small.length);
    await p.selectOption('#limit', '0'); const [, whole] = await save(); ok(whole.length > 2e6, 'and back to full quality', whole.length);
    eq(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'nothing wider than the phone');
    await p.click('#clear'); const half = Buffer.from(big, 'base64');
    await p.setInputFiles('#file', [f('orient1', 'p 10.jpg'), f('orient1', 'p 9.jpg'), {name: 'half.jpg', mimeType: '', buffer: half.subarray(0, half.length >> 1)}]); await p.waitForSelector('#save:enabled');
    ok(/1 incomplete/.test(await p.textContent('#readout')) && await p.isVisible('.flaw'), 'a photo cut short is marked on its page and beside Save');
    await p.click('#hint button'); eq((await names()).slice(-2), ['p 9.jpg', 'p 10.jpg'], 'numbers out of order: one tap sorts them');
    await p.selectOption('#limit', '0.5'); await p.waitForSelector('#save:enabled');
    eq(errors, [], 'no errors'); await b.close();
  }
};
const picked = process.argv.slice(2), run = picked.length ? picked : ['jpeg', 'png', 'alpha', 'layout', 'pdf', 'fit', 'text', 'render'];
for (const k of run) { if (!T[k]) { console.log(`no suite "${k}"`); process.exit(2); } console.log('=== ' + k); await T[k](); }
console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
