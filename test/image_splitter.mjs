#!/usr/bin/env node
// Test suite for tools/image_splitter.html (Image Splitter).
//
// Runs the page's DOM-free <script id="core"> block in Node. The page promises that the tiles hold exactly the
// picture, cut on whole pixels: every pixel of the kept area is in exactly one tile, none is resized, tile sizes
// differ by at most 1 px when the size does not divide, the crops give tiles of exactly the ratio they name, the
// file numbers follow the order they say (reading order, or Instagram posting order where 01 is posted first), and
// the ZIP opens anywhere. So: the cut boundaries against a plain remainder count for thousands of sizes; crops against
// their ratio and against a 1 px larger crop; numbering against a brute-force walk; CRC-32 against published
// check values; the ZIP against Python's zipfile (skipped when python3 is missing); the numbers people type (3 cols,
// 1 080 px, 1,080, 2.5, -3) read the way they mean them; saved settings that trust nothing.
//
// The `browser` suite needs Playwright's Chromium (pre-installed here; elsewhere `npm i --no-save playwright`). It
// serves the page from disk, opens a 1001 x 667 picture whose every pixel encodes its own x and y, downloads the ZIP
// for 3 x 3, 2 x 5 and 64 px tiles, and decodes every tile in the browser to check each pixel came from where the
// plan says. It also checks that settings survive a reload, that the picture survives a reload of the tab, and that
// the page logs no errors and makes no request beyond its own files.
//
//   node test/image_splitter.mjs              # everything
//   node test/image_splitter.mjs cuts zip     # named suites only
//
// Suites: numbers, cuts, crop, plan, order, names, settings, zip, browser.

import {readFileSync, writeFileSync, mkdtempSync} from 'fs';
import {fileURLToPath} from 'url';
import {dirname, join} from 'path';
import {tmpdir} from 'os';
import {spawnSync, execSync} from 'child_process';
import {createRequire} from 'module';
import {deflateSync} from 'zlib';
import vm from 'vm';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
const PAGE = join(ROOT, 'tools', 'image_splitter.html');
const ALL = ['numbers', 'cuts', 'crop', 'plan', 'order', 'names', 'settings', 'zip', 'browser'];
const picked = process.argv.slice(2).filter(a => !a.startsWith('--'));
const suites = picked.length ? picked : ALL;

let failures = 0, passes = 0;
const check = (ok, what, detail) => { if (ok) passes++; else { failures++; console.log(`  FAIL  ${what}${detail ? '\n          ' + detail : ''}`); } };
const eq = (got, want, what) => check(JSON.stringify(got) === JSON.stringify(want), what, `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
const section = name => console.log(`\n=== ${name} ===`);

const html = readFileSync(PAGE, 'utf8');
const src = html.match(/<script id="core">([\s\S]*?)<\/script>/)[1];
const ctx = {module: {exports: {}}, TextEncoder, Uint8Array, Uint32Array, DataView};
vm.runInNewContext(src, ctx);
const C = ctx.module.exports;

let seed = 20261219;
const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
const ri = (a, b) => a + Math.floor(rnd() * (b - a + 1));
const S = o => Object.assign({}, C.DEFAULTS, o);

if (suites.includes('numbers')) {
  section('numbers people type');
  const N = (t, lo = 1, hi = 100) => { const r = C.parseWhole(t, 'columns', lo, hi); return r.ok ? r.value : 'ERR'; };
  for (const [t, v] of [['3', 3], [' 3 ', 3], ['3 cols', 3], ['3 columns', 3], ['4 rows', 4], ['+5', 5], ['3.0', 3], ['3,0', 3],
    ['０３', 3], ['12 tiles', 12], ['100', 100], ['1', 1]]) eq(N(t), v, `"${t}"`);
  const P = t => { const r = C.parseWhole(t, 'tile width', 1, 65535); return r.ok ? r.value : 'ERR'; };
  for (const [t, v] of [['1080', 1080], ['1080px', 1080], ['1080 px', 1080], ['1 080', 1080], ['1\u202f080', 1080], ['1,080', 1080],
    ['1.080', 1080], ["1'080", 1080], ['32 pixels', 32], ['65535', 65535]]) eq(P(t), v, `px "${t}"`);
  for (const t of ['', '   ', '0', '-3', '2.5', '2,5', '.5', 'abc', '3x', '101', '1e1', 'NaN', '3 4', null, undefined]) eq(N(t), 'ERR', `rejects ${JSON.stringify(t)}`);
  eq(P('65536'), 'ERR', 'px above the limit');
  const PP = t => JSON.stringify(C.parsePair(t));
  for (const [t, v] of [['2x2', [2, 2]], ['2 x 2', [2, 2]], ['3×1', [3, 1]], ['4*5', [4, 5]], ['2 by 3', [2, 3]], ['32 x 32 px', [32, 32]], ['32px x 16px', [32, 16]], ['ＸＸ', null], ['2', null], ['2x', null], ['x2', null], ['2.5x2', null]])
    eq(PP(t), JSON.stringify(v), `pair "${t}"`);
  const msg = t => C.parseWhole(t, 'columns', 1, 100).error;
  check(/no fractions/.test(msg('2.5')), 'a fraction says so', msg('2.5'));
  check(/negative/.test(msg('-3')), 'a negative says so', msg('-3'));
  check(/at most 100/.test(msg('500')), 'too many says the limit', msg('500'));
  check(/at least 1/.test(msg('0')), 'zero says the minimum', msg('0'));
  check(/not a number/.test(msg('abc')), 'words say it is not a number', msg('abc'));
  check(/^Enter columns/.test(msg('')), 'empty asks for a number', msg(''));
}

if (suites.includes('cuts')) {
  section('cuts: whole pixels, nothing lost, sizes within 1 px');
  // An independent statement of "split evenly": total % n tiles get one pixel more, the others floor(total/n).
  for (let i = 0; i < 20000; i++) {
    const total = ri(1, i < 15000 ? 3000 : 70000), n = ri(1, Math.min(100, total));
    const b = C.cuts(total, n), sizes = b.slice(1).map((v, j) => v - b[j]);
    const base = Math.floor(total / n), extra = total % n;
    const ok = b.length === n + 1 && b[0] === 0 && b[n] === total && sizes.every(s => s === base || s === base + 1) &&
      sizes.filter(s => s === base + 1).length === (base ? extra : sizes.filter(s => s === 1).length) && sizes.every(s => s >= 1);
    if (!ok) { check(false, `cuts(${total}, ${n})`, JSON.stringify(b.slice(0, 12))); break; }
    if (i === 19999) check(true);
  }
  eq(C.cuts(1000, 3), [0, 333, 666, 1000], '1000 px in 3: the old page lost column 666');
  eq(C.cuts(1001, 3), [0, 333, 667, 1001], '1001 px in 3');
  eq(C.cuts(7, 2), [0, 3, 7], '7 px in 2: no overshoot');
  eq(C.cuts(1, 1), [0, 1], '1 px in 1');
  eq(C.cuts(1280, 3), [0, 426, 853, 1280], 'the example height');
  section('size cuts');
  eq(C.sizeCuts(100, 32, true), [0, 32, 64, 96, 100], '100 px in 32 px tiles, keeping the edge');
  eq(C.sizeCuts(100, 32, false), [0, 32, 64, 96], '100 px in 32 px tiles, dropping the edge');
  eq(C.sizeCuts(96, 32, true), [0, 32, 64, 96], 'exact fit adds no sliver');
  eq(C.sizeCuts(20, 32, true), [0, 20], 'tile bigger than the image, kept: one tile');
  eq(C.sizeCuts(20, 32, false), [0], 'tile bigger than the image, dropped: none');
  for (let i = 0; i < 5000; i++) {
    const total = ri(1, 5000), size = ri(1, 600), keep = rnd() < .5, b = C.sizeCuts(total, size, keep);
    const full = Math.floor(total / size), rest = total - full * size;
    const ok = b.length - 1 === full + (keep && rest ? 1 : 0) && b.every((v, j) => !j || v - b[j - 1] === (j <= full ? size : rest));
    if (!ok) { check(false, `sizeCuts(${total}, ${size}, ${keep})`, JSON.stringify(b.slice(-4))); break; }
    if (i === 4999) check(true);
  }
}

if (suites.includes('crop')) {
  section('crops give exactly the ratio they name');
  for (let i = 0; i < 6000; i++) {
    const W = ri(1, 8000), H = ri(1, 8000), cols = ri(1, 10), rows = ri(1, 10);
    for (const [crop, [a, b]] of [['tiles-1:1', [1, 1]], ['tiles-4:5', [4, 5]], ['tiles-3:4', [3, 4]]]) {
      const r = C.cropRect(W, H, crop, cols, rows, rnd(), rnd());
      const u = Math.min(Math.floor(W / (cols * a)), Math.floor(H / (rows * b)));
      if (u < 1) { if (r !== null) { check(false, `${crop} ${W}x${H} ${cols}x${rows} should not fit`); i = 1e9; } continue; }
      const tw = r.w / cols, th = r.h / rows;
      const ok = Number.isInteger(tw) && Number.isInteger(th) && tw * b === th * a && r.x >= 0 && r.y >= 0 && r.x + r.w <= W && r.y + r.h <= H &&
        Number.isInteger(r.x) && Number.isInteger(r.y) && ((tw / a + 1) * cols * a > W || (th / b + 1) * rows * b > H);
      if (!ok) { check(false, `${crop} ${W}x${H} ${cols}x${rows}`, JSON.stringify(r)); i = 1e9; break; }
    }
    if (i === 5999) check(true, 'random crops exact, inside, and as large as an exact crop can be');
  }
  eq(C.cropRect(1080, 1350, 'tiles-4:5', 1, 1), {x: 0, y: 0, w: 1080, h: 1350}, 'an Instagram 4:5 post stays whole');
  eq(C.cropRect(3240, 1350, 'tiles-4:5', 3, 1), {x: 0, y: 0, w: 3240, h: 1350}, 'a 3-slide carousel stays whole');
  eq(C.cropRect(2001, 1333, 'tiles-4:5', 3, 1), {x: 5, y: 252, w: 1992, h: 830}, '2001x1333 cut 3x1 at 4:5, centred');
  eq(C.cropRect(1001, 667, 'square', 3, 3), {x: 167, y: 0, w: 667, h: 667}, 'square image: whole-pixel origin (old page: 167.0 only by luck)');
  eq(C.cropRect(1000, 667, 'square', 3, 3), {x: 167, y: 0, w: 667, h: 667}, 'odd difference: rounded origin, no half pixel');
  eq(C.cropRect(1000, 600, 'square', 3, 3, 0, 0), {x: 0, y: 0, w: 600, h: 600}, 'moved to the left edge');
  eq(C.cropRect(1000, 600, 'square', 3, 3, 1, 1), {x: 400, y: 0, w: 600, h: 600}, 'moved to the right edge');
  eq(C.cropRect(1000, 600, 'square', 3, 3, NaN, 7), {x: 200, y: 0, w: 600, h: 600}, 'nonsense positions fall back to centre / edge');
  eq(C.cropRect(5, 5, 'tiles-4:5', 3, 1), null, 'too small for the crop');
}

if (suites.includes('plan')) {
  section('plan');
  const p = C.plan(1920, 1280, S({}));
  eq([p.ok, p.cols, p.rows, p.count, C.sizeText(p)], [true, 3, 3, 9, '640 × 426–427 px'], 'the example');
  eq(C.sizeText(C.plan(3000, 3000, S({}))), '1000 × 1000 px', 'an even split has one size');
  const ins = C.plan(2001, 1333, S({crop: 'tiles-4:5', cols: 3, rows: 1}));
  eq(C.sizeText(ins), '664 × 830 px', '4:5 tiles');
  const big = C.plan(1, 1, S({cols: 3, rows: 3}));
  eq([big.ok, big.field], [false, 'cols'], '1x1 image in 3 columns (the old page crashed)');
  check(/1 px wide, so it can be cut into at most 1 column\./.test(big.error), 'and says the most, in good English', big.error);
  eq(C.plan(1, 1, S({cols: 1, rows: 1})).count, 1, '1x1 image, one tile');
  eq(C.plan(4000, 3000, S({cols: 100, rows: 100})).ok, false, '10 000 tiles is over the limit');
  eq(C.plan(4000, 3000, S({cols: 64, rows: 64})).count, 4096, '64 x 64 = 4096 is allowed');
  const sp = C.plan(256, 100, S({mode: 'size', tw: 32, th: 32, partial: true}));
  eq([sp.cols, sp.rows, C.sizeText(sp)], [8, 4, '32 × 4–32 px'], 'sprite sheet with a short last row');
  const sd = C.plan(256, 100, S({mode: 'size', tw: 32, th: 32, partial: false}));
  eq([sd.cols, sd.rows, sd.ys[sd.rows]], [8, 3, 96], 'dropping the short row');
  eq(C.plan(100, 100, S({mode: 'size', tw: 200, th: 10, partial: false})).field, 'tw', 'a tile wider than the image, dropped');
  eq(C.plan(100, 100, S({mode: 'size', tw: 1, th: 1})).field, 'tw', '1 px tiles of a 100x100 image: too many');
  eq(C.plan(0, 10, S({})).ok, false, 'an image with no size');
  // Brute force: every pixel of the kept area in exactly one tile.
  for (let i = 0; i < 300; i++) {
    const W = ri(1, 300), H = ri(1, 300), mode = rnd() < .3 ? 'size' : 'count';
    const set = S({mode, cols: ri(1, 12), rows: ri(1, 12), tw: ri(1, 120), th: ri(1, 120), partial: rnd() < .5,
      crop: ['none', 'square', 'tiles-1:1', 'tiles-4:5', 'tiles-3:4'][ri(0, 4)], fx: rnd(), fy: rnd()});
    const q = C.plan(W, H, set);
    if (!q.ok) continue;
    const hit = new Uint8Array(W * H);
    for (let k = 0; k < q.count; k++) { const t = C.tile(q, k, 'reading'); for (let y = t.y; y < t.y + t.h; y++) for (let x = t.x; x < t.x + t.w; x++) hit[y * W + x]++; }
    let bad = 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const inside = x >= q.xs[0] && x < q.xs[q.cols] && y >= q.ys[0] && y < q.ys[q.rows];
      if (hit[y * W + x] !== (inside ? 1 : 0)) bad++;
    }
    if (bad) { check(false, `coverage ${W}x${H} ${JSON.stringify(set)}`, `${bad} pixels wrong`); break; }
    if (i === 299) check(true);
  }
}

if (suites.includes('order')) {
  section('numbering');
  const p = C.plan(900, 600, S({cols: 3, rows: 2}));
  const grid = o => [0, 1].map(r => [0, 1, 2].map(c => C.numberAt(p, r, c, o)));
  eq(grid('reading'), [[1, 2, 3], [4, 5, 6]], 'reading order');
  eq(grid('post'), [[6, 5, 4], [3, 2, 1]], 'posting order: the bottom-right tile is posted first');
  for (const o of ['reading', 'post']) for (let k = 0; k < p.count; k++) {
    const t = C.tile(p, k, o);
    if (C.numberAt(p, t.r, t.c, o) !== k + 1) check(false, `tile ${k} ${o} round trip`);
  }
  check(true);
  eq(C.tile(p, 0, 'post'), {n: 1, r: 1, c: 2, x: 600, y: 300, w: 300, h: 300}, 'first file when posting');
}

if (suites.includes('names')) {
  section('names and formats');
  eq(C.baseName('Lake house – summer.JPG'), 'Lake_house_summer', 'spaces and dashes');
  eq(C.baseName('C:\\fakepath\\a/b.c.png'), 'b.c', 'paths and inner dots');
  eq(C.baseName('Ölmühle 🌻.webp'), 'Ölmühle', 'letters kept, emoji dropped');
  eq(C.baseName('.png'), 'image', 'nothing left');
  eq(C.baseName(''), 'image', 'empty');
  eq(C.baseName('x'.repeat(200) + '.png').length, 60, 'capped');
  eq(C.tileName('a', 1, 9, 'png'), 'a_tile_01.png', 'two digits at least');
  eq(C.tileName('a', 7, 400, 'jpg'), 'a_tile_007.jpg', 'as many digits as the count, so names sort');
  eq(C.zipName('a', C.plan(10, 10, S({cols: 3, rows: 2})), S({cols: 3, rows: 2})), 'a_tiles_3x2.zip', 'zip name, grid');
  eq(C.zipName('a', null, S({mode: 'size', tw: 32, th: 16})), 'a_tiles_32x16px.zip', 'zip name, size');
  eq(['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif', ''].map(m => C.outFormat('same', m)),
    ['jpeg', 'png', 'webp', 'png', 'png', 'png'], 'same as the original');
  eq(C.outFormat('webp', 'image/jpeg'), 'webp', 'a chosen format wins');
  eq([C.bytesText(512), C.bytesText(2048), C.bytesText(50000), C.bytesText(3e6), C.bytesText(3e7)], ['512 B', '2.0 KB', '49 KB', '2.9 MB', '29 MB'], 'byte counts');
}

if (suites.includes('settings')) {
  section('saved settings trust nothing');
  eq(C.sanitize(null), C.DEFAULTS, 'nothing stored');
  eq(C.sanitize('junk'), C.DEFAULTS, 'not an object');
  const s = C.sanitize({mode: 'size', cols: 2.5, rows: 0, tw: 32, th: 1e9, partial: 'yes', crop: '__proto__', format: 'gif', quality: 5, order: 'post', numbers: false});
  eq([s.mode, s.cols, s.rows, s.tw, s.th, s.partial, s.crop, s.format, s.quality, s.order, s.numbers],
    ['size', 3, 3, 32, 32, false, 'none', 'same', 92, 'post', false], 'each bad value falls back on its own');
  eq(C.sanitize({crop: 'tiles-4:5', quality: 70, format: 'jpeg'}).crop, 'tiles-4:5', 'good values kept');
}

if (suites.includes('zip')) {
  section('CRC-32 and ZIP');
  const enc = new TextEncoder();
  eq(C.crc32(enc.encode('123456789')).toString(16), 'cbf43926', 'CRC-32 check value');
  eq(C.crc32(new Uint8Array(0)), 0, 'CRC of nothing');
  eq(C.crc32(enc.encode('The quick brown fox jumps over the lazy dog')).toString(16), '414fa339', 'CRC of the fox');
  const z = new C.ZipWriter(new Date(2026, 11, 19, 13, 37, 42));
  const files = {'tiles/a_tile_01.png': enc.encode('first'), 'tiles/Ölmühle_tile_02.png': new Uint8Array(70000).map((_, i) => i * 7), 'tiles/empty.png': new Uint8Array(0)};
  for (const [n, d] of Object.entries(files)) z.add(n, d);
  const parts = z.finish(), total = parts.reduce((s, b) => s + b.length, 0), buf = Buffer.alloc(total);
  let o = 0; for (const b of parts) { buf.set(b, o); o += b.length; }
  const dir = mkdtempSync(join(tmpdir(), 'split-')), path = join(dir, 't.zip');
  writeFileSync(path, buf);
  const py = spawnSync('python3', ['-I', '-c', `
import zipfile,sys,json,hashlib
z=zipfile.ZipFile(sys.argv[1]); bad=z.testzip()
print(json.dumps({"bad":bad,"names":z.namelist(),"sizes":[i.file_size for i in z.infolist()],"utf8":[bool(i.flag_bits&0x800) for i in z.infolist()],"time":list(z.infolist()[0].date_time),"md5":hashlib.md5(z.read(z.namelist()[1])).hexdigest()}))`, path], {encoding: 'utf8'});
  if (py.error || py.status !== 0) console.log('  skip  python3 zipfile not available', py.stderr || '');
  else {
    const r = JSON.parse(py.stdout);
    eq(r.bad, null, 'every CRC checks out in Python');
    eq(r.names, Object.keys(files), 'names in order, UTF-8 kept');
    eq(r.sizes, [5, 70000, 0], 'sizes');
    eq(r.utf8, [true, true, true], 'UTF-8 flag set');
    eq(r.time, [2026, 12, 19, 13, 37, 42], 'DOS time');
    const {createHash} = await import('crypto');
    eq(r.md5, createHash('md5').update(files['tiles/Ölmühle_tile_02.png']).digest('hex'), 'content byte for byte');
  }
}

// ---------- the real page in Chromium ----------
function png(W, H, px) {   // a minimal RGB PNG encoder: px(x, y) -> [r, g, b]
  const raw = Buffer.alloc((W * 3 + 1) * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const c = px(x, y), i = y * (W * 3 + 1) + 1 + x * 3; raw[i] = c[0]; raw[i + 1] = c[1]; raw[i + 2] = c[2]; }
  const crcT = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; crcT[n] = c >>> 0; }
  const crc = b => { let c = ~0; for (const v of b) c = crcT[(c ^ v) & 255] ^ (c >>> 8); return (~c) >>> 0; };
  const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
  const ih = Buffer.alloc(13); ih.writeUInt32BE(W, 0); ih.writeUInt32BE(H, 4); ih[8] = 8; ih[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
const code = (x, y) => [x & 255, y & 255, (x >> 8) | ((y >> 8) << 4)];

if (suites.includes('browser')) {
  section('browser: real tiles from the real page');
  let chromium;
  try { chromium = createRequire(import.meta.url)('playwright').chromium; }
  catch (e) { try { chromium = createRequire(execSync('npm root -g', {encoding: 'utf8'}).trim() + '/')('playwright').chromium; } catch (e2) {} }
  if (!chromium) console.log('  skip  Playwright is not installed');
  else {
    const W = 1001, H = 667, dir = mkdtempSync(join(tmpdir(), 'split-')), file = join(dir, 'coded photo.png');
    writeFileSync(file, png(W, H, code));
    const b = await chromium.launch();
    const context = await b.newContext({viewport: {width: 1280, height: 900}, acceptDownloads: true});
    const errors = [], foreign = [];
    await context.route('**/*', route => {
      const u = new URL(route.request().url());
      if (u.host !== 'splitter.test') { foreign.push(u.href); return route.abort(); }
      try { route.fulfill({body: readFileSync(join(ROOT, decodeURIComponent(u.pathname))), contentType: u.pathname.endsWith('.html') ? 'text/html' : u.pathname.endsWith('.js') ? 'text/javascript' : u.pathname.endsWith('.svg') ? 'image/svg+xml' : 'application/octet-stream'}); }
      catch (e) { route.fulfill({status: 404, body: ''}); }
    });
    const page = await context.newPage();
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('pageerror', e => errors.push(e.message));
    await page.goto('http://splitter.test/tools/image_splitter.html');
    await page.waitForFunction(() => /9 tiles/.test(document.getElementById('sum').textContent));
    eq(await page.textContent('#sum'), '9 tiles · 600 × 400 px', 'the example is cut on arrival');
    eq(await page.textContent('#zipLbl'), 'Choose your image', 'on the example, the main button picks your own picture');
    await page.setInputFiles('#file', file);
    await page.waitForFunction(() => /coded photo/.test(document.getElementById('meta').textContent));

    // Decode a ZIP's tiles in the page and compare every pixel with its code.
    const verify = async (what, expectNames, plan) => {
      const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#zip')]);
      const bytes = readFileSync(await dl.path());
      const res = await page.evaluate(async ({bytes, plan}) => {
        const u8 = new Uint8Array(bytes), v = new DataView(u8.buffer), out = [];
        let p = 0;
        while (v.getUint32(p, true) === 0x04034b50) {
          const n = v.getUint16(p + 26, true), size = v.getUint32(p + 18, true);
          const name = new TextDecoder().decode(u8.subarray(p + 30, p + 30 + n)), data = u8.slice(p + 30 + n, p + 30 + n + size);
          out.push({name, data}); p += 30 + n + size;
        }
        const results = [];
        for (let k = 0; k < out.length; k++) {
          const bm = await createImageBitmap(new Blob([out[k].data], {type: 'image/png'}));
          const c = new OffscreenCanvas(bm.width, bm.height), x = c.getContext('2d'); x.drawImage(bm, 0, 0);
          const d = x.getImageData(0, 0, bm.width, bm.height).data, t = plan[k];
          let bad = 0;
          if (bm.width !== t.w || bm.height !== t.h) bad = -1;
          else for (let yy = 0; yy < t.h; yy++) for (let xx = 0; xx < t.w; xx++) {
            const X = t.x + xx, Y = t.y + yy, i = (yy * t.w + xx) * 4;
            if (d[i] !== (X & 255) || d[i + 1] !== (Y & 255) || d[i + 2] !== ((X >> 8) | ((Y >> 8) << 4)) || d[i + 3] !== 255) bad++;
          }
          results.push({name: out[k].name, w: bm.width, h: bm.height, bad});
        }
        return results;
      }, {bytes: [...bytes], plan});
      eq(res.map(r => r.name), expectNames, `${what}: file names and order`);
      eq(res.filter(r => r.bad).map(r => `${r.name} ${r.bad}`), [], `${what}: every pixel from its own place`);
      return dl.suggestedFilename();
    };
    const tiles = (s, order = 'reading') => { const q = C.plan(W, H, S(s)); return Array.from({length: q.count}, (_, k) => C.tile(q, k, order)); };
    const names = (n, folder, ext = 'png') => Array.from({length: n}, (_, k) => `${folder}/coded_photo_tile_${String(k + 1).padStart(2, '0')}.${ext}`);

    eq(await verify('3 x 3', names(9, 'coded_photo_tiles_3x3'), tiles({})), 'coded_photo_tiles_3x3.zip', 'zip name');
    check(/Downloaded/.test(await page.textContent('#zipLbl')), 'after saving, the button says so', await page.textContent('#zipLbl'));
    await page.fill('#cols', '2'); await page.fill('#rows', '5 rows');
    await page.click('#more summary');
    await page.selectOption('#order', 'post');
    await verify('2 x 5, posting order', names(10, 'coded_photo_tiles_2x5'), tiles({cols: 2, rows: 5}, 'post'));
    await page.selectOption('#order', 'reading');
    await page.click('.seg button[data-mode="size"]');
    await page.check('#partial');
    await page.fill('#tw', '256'); await page.fill('#th', '200px');
    eq(await page.textContent('#sum'), '16 tiles · 233–256 × 67–200 px', 'size mode readout');
    await verify('256 x 200 px tiles', names(16, 'coded_photo_tiles_256x200px'), tiles({mode: 'size', tw: 256, th: 200, partial: true}));
    await page.uncheck('#partial');
    eq(await page.textContent('#sum'), '9 tiles · 256 × 200 px', 'leftover strips left out');
    eq(await page.locator('#sizes button').count(), 6, 'six size chips, however often the page updates');
    await page.click('#sizes button[data-v="64"]');
    eq(await page.textContent('#sum'), '150 tiles · 64 × 64 px', 'a size chip sets both sides');
    await page.click('.seg button[data-mode="count"]');
    await page.fill('#cols', '2.5');
    check(/no fractions/.test(await page.textContent('#colsErr')), 'a fraction is explained next to the field', await page.textContent('#colsErr'));
    eq(await page.textContent('#sum'), '10 tiles · 500–501 × 133–134 px', 'and the last good grid stays');
    await page.click('#zip', {force: true});   // aria-disabled: Playwright would wait, a person can tap it
    eq(await page.evaluate(() => document.activeElement.id), 'cols', 'the blocked Download button leads to the field');
    await page.fill('#cols', '2 x 2');
    eq([await page.inputValue('#cols'), await page.inputValue('#rows'), await page.textContent('#colsErr')], ['2', '2', ''], '"2 x 2" in one box sets both');
    eq(await page.getAttribute('#presets button[data-c="2"][data-r="2"]', 'aria-pressed'), 'true', 'and lights the 2x2 preset');
    await page.fill('#cols', '4 ');
    eq(await page.textContent('#colsErr'), '', 'the error goes when fixed');
    await page.fill('#rows', '1');
    await page.selectOption('#crop', 'tiles-4:5');
    await page.fill('#rows', '1');
    eq(await page.textContent('#sum'), '4 tiles · 248 × 310 px', '4:5 tiles');

    // a single tile, by clicking it
    const [one] = await Promise.all([page.waitForEvent('download'), page.click('#hits button >> nth=2')]);
    eq(one.suggestedFilename(), 'coded_photo_tile_03.png', 'one tile by click');

    // reload: settings and picture come back
    await page.reload();
    await page.waitForFunction(() => /coded photo/.test(document.getElementById('meta').textContent));
    eq([await page.inputValue('#cols'), await page.inputValue('#rows'), await page.inputValue('#crop')], ['4', '1', 'tiles-4:5'], 'settings survive a reload');
    eq(await page.textContent('#sum'), '4 tiles · 248 × 310 px', 'and the picture too');
    // undo
    await page.click('#presets button[data-c="2"][data-r="2"]');
    await page.locator('body').press('Control+z');
    eq(await page.inputValue('#cols'), '4', 'Ctrl+Z undoes a preset');

    // a file that is not an image
    await page.setInputFiles('#file', {name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('hello')});
    check(/not an image/.test(await page.textContent('#fileErr')), 'a text file is refused in words');
    check(/coded photo/.test(await page.textContent('#meta')), 'and the picture stays');
    await page.setInputFiles('#file', {name: 'broken.png', mimeType: 'image/png', buffer: Buffer.from('not really')});
    await page.waitForFunction(() => /Can't open “broken.png”/.test(document.getElementById('fileErr').textContent));
    check(true, 'a broken image is explained');

    await page.click('#clear');
    await page.waitForFunction(() => /Example/.test(document.getElementById('meta').textContent), null, {timeout: 3000}).catch(() => {});
    check(/Example/.test(await page.textContent('#meta')), 'Remove brings the example back');
    await page.reload(); await page.waitForTimeout(500);
    check(/Example/.test(await page.textContent('#meta')), 'and a reload does not bring the picture back');
    // A new tab in the same browser starts from the example (the picture is kept for reloads only).
    const p2 = await context.newPage();
    await p2.goto('http://splitter.test/tools/image_splitter.html');
    await p2.waitForTimeout(500);
    check(/Example/.test(await p2.textContent('#meta')), 'a new tab does not bring the picture back');
    eq(errors, [], 'no console errors');
    eq(foreign, [], 'no request leaves the site');
    await b.close();
  }
}

console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
