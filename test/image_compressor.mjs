#!/usr/bin/env node
// Test suite for tools/image_compressor.html (Image Compressor).
//
// Runs the page's DOM-free <script id="core"> block in Node. The page promises a smaller file that is still the
// same picture, under a size when asked, with an honest number next to it. So: the sizes people type (200 KB, 1,5 MB,
// 500k, 2 MiB) are read the way they mean them and shown back in SI units (1 KB = 1000 bytes, as the page says); the
// PNG writer's files are decoded by a separate decoder written here (inflate, unfilter, palette, bit packing) and
// must give back exactly the pixels the colour reduction chose, and with few colours exactly the original pixels;
// colour reduction keeps transparency and stays close to the photo; ZIPs are read back entry by entry (by Python's
// zipfile as well, when Python is there) with UTF-8 names; "fit under" finds the best quality that fits against a
// model encoder and shrinks the picture only when even the lowest quality is too big; resizing never enlarges and
// keeps the ratio; output types, names and the "keep the original" rule follow the contract of the old page.
//
//   node test/image_compressor.mjs            # everything
//   node test/image_compressor.mjs png zip    # named suites only
//
// The first bytes of a file name its type when the name and MIME do not; an SVG stays a drawing unless asked otherwise.
//
// Suites: sizes, types, names, resize, keep, settings, crc, quantize, png, zip, fit.

import {readFileSync} from 'fs';
import {fileURLToPath} from 'url';
import {dirname, join} from 'path';
import {execFileSync} from 'child_process';
import zlib from 'zlib';
import vm from 'vm';

const HERE = dirname(fileURLToPath(import.meta.url));
const PAGE = join(HERE, '..', 'tools', 'image_compressor.html');
const ALL = ['sizes', 'types', 'names', 'resize', 'keep', 'settings', 'crc', 'quantize', 'png', 'zip', 'fit'];
const picked = process.argv.slice(2).filter(a => !a.startsWith('--'));
const suites = picked.length ? picked : ALL;

let failures = 0, passes = 0;
const check = (ok, what, detail) => { if (ok) passes++; else { failures++; console.log(`  FAIL  ${what}${detail ? '\n          ' + detail : ''}`); } };
const eq = (got, want, what) => check(JSON.stringify(got) === JSON.stringify(want), what, `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
const section = name => console.log(`\n=== ${name} ===`);

const html = readFileSync(PAGE, 'utf8');
const src = html.match(/<script id="core">([\s\S]*?)<\/script>/)[1];
const ctx = {module: {exports: {}}, TextEncoder, Uint8Array, Promise, Map};
vm.runInNewContext(src, ctx);
const C = ctx.module.exports;

let seed = 20261208;
const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
const ri = (a, b) => a + Math.floor(rnd() * (b - a + 1));
const deflate = b => Promise.resolve(new Uint8Array(zlib.deflateSync(Buffer.from(b))));
let python = null;
try { execFileSync('python3', ['-c', 'import zipfile'], {stdio: 'ignore'}); python = 'python3'; } catch (e) {}

// ---------- an independent PNG decoder: signature, chunks with CRC, IHDR, PLTE/tRNS, inflate, unfilter, unpack ----------
function decodePNG(bytes) {
  const b = Buffer.from(bytes);
  if (!b.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) throw new Error('signature');
  let p = 8, ihdr, plte = null, trns = null, idat = [], ended = false;
  while (p < b.length) {
    const len = b.readUInt32BE(p), type = b.toString('latin1', p + 4, p + 8), data = b.subarray(p + 8, p + 8 + len);
    if (b.readUInt32BE(p + 8 + len) !== zlib.crc32(b.subarray(p + 4, p + 8 + len))) throw new Error('crc ' + type);
    if (type === 'IHDR') ihdr = {w: data.readUInt32BE(0), h: data.readUInt32BE(4), depth: data[8], type: data[9], interlace: data[12]};
    else if (type === 'PLTE') plte = data; else if (type === 'tRNS') trns = data; else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') { ended = true; break; }
    p += 12 + len;
  }
  if (!ended) throw new Error('no IEND');
  const {w, h, depth, type} = ihdr, raw = zlib.inflateSync(Buffer.concat(idat));
  const ch = {0: 1, 2: 3, 3: 1, 4: 2, 6: 4}[type], bitsPx = ch * depth, stride = Math.ceil(w * bitsPx / 8), bpp = Math.max(1, bitsPx >> 3);
  if (raw.length !== (stride + 1) * h) throw new Error('length');
  const rows = [], prev = Buffer.alloc(stride);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)], line = Buffer.from(raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)));
    const up = y ? rows[y - 1] : prev;
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? line[x - bpp] : 0, c = x >= bpp ? up[x - bpp] : 0, u = up[x];
      let pr = 0;
      if (f === 1) pr = a; else if (f === 2) pr = u; else if (f === 3) pr = (a + u) >> 1;
      else if (f === 4) { const q = a + u - c, pa = Math.abs(q - a), pb = Math.abs(q - u), pc = Math.abs(q - c); pr = pa <= pb && pa <= pc ? a : pb <= pc ? u : c; }
      else if (f !== 0) throw new Error('filter ' + f);
      line[x] = (line[x] + pr) & 255;
    }
    rows.push(line);
  }
  const out = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const o = (y * w + x) * 4, line = rows[y];
    if (type === 3) {
      const per = 8 / depth, v = depth === 8 ? line[x] : (line[(x / per) | 0] >> (8 - depth * (1 + x % per))) & ((1 << depth) - 1);
      if (v * 3 + 2 >= plte.length) throw new Error('index outside palette');
      out[o] = plte[v * 3]; out[o + 1] = plte[v * 3 + 1]; out[o + 2] = plte[v * 3 + 2]; out[o + 3] = trns && v < trns.length ? trns[v] : 255;
    } else if (type === 2) { out[o] = line[x * 3]; out[o + 1] = line[x * 3 + 1]; out[o + 2] = line[x * 3 + 2]; out[o + 3] = 255; }
    else if (type === 6) { out.set(line.subarray(x * 4, x * 4 + 4), o); }
    else throw new Error('type ' + type);
  }
  return {w, h, depth, type, pixels: out, paletteSize: plte ? plte.length / 3 : 0};
}
function expand(q, n) {
  const out = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) out.set(q.palette.subarray(q.index[i] * 4, q.index[i] * 4 + 4), i * 4);
  return out;
}
const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
// a photo-like test card: gradients, a few hard edges, noise, a soft transparent corner when asked
function photo(w, h, alpha) {
  const px = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const o = (y * w + x) * 4, n = (rnd() - 0.5) * 18;
    px[o] = Math.max(0, Math.min(255, 255 * x / w + n)); px[o + 1] = Math.max(0, Math.min(255, 255 * y / h + n));
    px[o + 2] = (x - w / 2) ** 2 + (y - h / 2) ** 2 < (w / 4) ** 2 ? 220 : 40;
    px[o + 3] = alpha ? (x + y < w / 3 ? 0 : x + y < w / 2 ? Math.round(255 * (x + y - w / 3) / (w / 2 - w / 3)) : 255) : 255;
  }
  return px;
}
function flat(w, h, colours) {
  const px = new Uint8Array(w * h * 4);
  const pal = Array.from({length: colours}, () => [ri(0, 255), ri(0, 255), ri(0, 255), rnd() < 0.2 ? ri(0, 254) : 255]);
  for (let i = 0; i < w * h; i++) px.set(pal[(i * 7 + (i / w | 0)) % colours], i * 4);
  return px;
}

if (suites.includes('sizes')) {
  section('sizes people type, sizes shown');
  const S = t => { const r = C.parseSize(t); return r.ok ? r.bytes : 'ERR'; };
  const cases = [['200 KB', 200000], ['200kb', 200000], ['200', 200000], [' 200 kb ', 200000], ['200 k', 200000], ['1,5 MB', 1500000],
    ['1.5mb', 1500000], ['0,2 MB', 200000], ['.5 MB', 500000], ['1 000 KB', 1000000], ['1,000 KB', 1000000], ['1.000,5 KB', 1000500],
    ['2 MiB', 2097152], ['100 KiB', 102400], ['2MB', 2000000], ['3000000 B', 3000000], ['3000000 bytes', 3000000], ['1 GB', 1e9],
    ['abc', 'ERR'], ['', 'ERR'], ['   ', 'ERR'], ['-5 KB', 'ERR'], ['0', 'ERR'], ['1 KB', 'ERR'], ['5 GB', 'ERR'], ['200 KBs', 'ERR'],
    ['200 xb', 'ERR'], ['1.2.3 MB', 'ERR'], ['200 KB.', 'ERR'], ['２００ KB', 'ERR'], [null, 'ERR']];
  for (const [t, want] of cases) eq(S(t), want, `parseSize(${JSON.stringify(t)})`);
  check(/KB or MB/.test(C.parseSize('200 xb').error), 'unknown unit says which units work', C.parseSize('200 xb').error);
  check(/like 200 KB/.test(C.parseSize('').error), 'empty says what to type');
  check(/too small/.test(C.parseSize('1 KB').error), 'too small says so');
  const F = [[0, '0 B'], [999, '999 B'], [1000, '1.0 KB'], [1500, '1.5 KB'], [9949, '9.9 KB'], [9950, '10 KB'], [209210, '209 KB'],
    [999499, '999 KB'], [999500, '1.00 MB'], [1e6, '1.00 MB'], [1234567, '1.23 MB'], [12345678, '12.3 MB'], [123456789, '123 MB'],
    [1e9, '1.00 GB'], [NaN, '–']];
  for (const [n, want] of F) eq(C.formatBytes(n), want, `formatBytes(${n})`);
  // a target typed back after formatting reads the same (blur rewrites the field)
  for (const t of ['200 KB', '1.5 MB', '20 KB', '999 KB', '2 MB']) eq(C.parseSize(C.formatBytes(S(t))).bytes, S(t), `round trip ${t}`);
  eq([C.savedPercent(1000, 100), C.savedPercent(1000, 996), C.savedPercent(1000, 1000), C.savedPercent(0, 5), C.savedPercent(931000, 514000)],
    [90, '<1', 0, 0, 45], 'savedPercent');
}

if (suites.includes('types')) {
  section('what a file is, what comes out');
  const T = [[['photo.JPG', ''], 'image/jpeg'], [['x', 'image/jpg'], 'image/jpeg'], [['x.jpg', 'image/pjpeg'], 'image/jpeg'], [['a.webp', ''], 'image/webp'],
    [['a.webp', 'application/octet-stream'], 'image/webp'], [['noext', ''], ''], [['IMG_1.HEIC', ''], 'image/heic'], [['a.txt', 'text/plain'], 'text/plain'],
    [['a.png', 'image/png'], 'image/png'], [['scan.tiff', ''], 'image/tiff'], [['a.jfif', ''], 'image/jpeg'], [['v.svg', 'image/svg+xml'], 'image/svg+xml']];
  for (const [[n, m], want] of T) eq(C.typeOf(n, m), want, `typeOf(${n}, ${m})`);
  const all = {'image/jpeg': true, 'image/png': true, 'image/webp': true, 'image/avif': true}, basic = {'image/jpeg': true, 'image/png': true};
  const O = [
    ['image/jpeg', 'same', all, 'image/jpeg'], ['image/png', 'same', all, 'image/png'], ['image/webp', 'same', all, 'image/webp'],
    ['image/webp', 'same', basic, 'image/jpeg'], ['image/avif', 'same', all, 'image/avif'], ['image/avif', 'same', {...basic, 'image/webp': true}, 'image/webp'],
    ['image/gif', 'same', all, 'image/png'], ['image/svg+xml', 'same', all, 'image/png'], ['image/bmp', 'same', all, 'image/png'],
    ['image/heic', 'same', all, 'image/jpeg'], ['image/png', 'image/jpeg', all, 'image/jpeg'], ['image/jpeg', 'image/webp', all, 'image/webp'],
    ['image/jpeg', 'image/webp', basic, 'image/jpeg'], ['image/jpeg', 'image/png', basic, 'image/png'], ['image/png', 'image/avif', basic, 'image/jpeg']];
  for (const [i, c, cn, want] of O) eq(C.outputType(i, c, cn), want, `outputType(${i}, ${c})`);
  const B = s => new Uint8Array([...s].map(ch => ch.charCodeAt(0)));
  const SN = [[[0xFF, 0xD8, 0xFF, 0xE0, 0, 16], 'image/jpeg'], [B('\x89PNG\r\n\x1a\n\0\0'), 'image/png'], [B('GIF89a..'), 'image/gif'],
    [B('RIFF\0\0\0\0WEBPVP8 '), 'image/webp'], [B('BM6\0\0\0'), 'image/bmp'], [B('\0\0\0\x1cftypavif'), 'image/avif'],
    [B('\0\0\0\x18ftypheic'), 'image/heic'], [B('\0\0\0\x18ftypmif1'), 'image/heic'], [B('II*\0\x08\0'), 'image/tiff'],
    [B('%PDF-1.7'), 'application/pdf'], [B('<?xml version="1.0"?>\n<svg xmlns='), 'image/svg+xml'], [B('  <svg width="2">'), 'image/svg+xml'],
    [B('<!-- x --><svg>'), 'image/svg+xml'], [B('hello world'), ''], [new Uint8Array(2), ''], [new Uint8Array(0), ''], [null, '']];
  for (const [b, want] of SN) eq(C.sniffType(b), want, `sniffType → ${want || 'nothing'}`);
  eq([C.typeName('image/jpeg'), C.typeName('image/heif'), C.typeName('image/x-foo'), C.typeName('')], ['JPEG', 'HEIC', 'X-FOO', 'unknown'], 'typeName');
}

if (suites.includes('names')) {
  section('download names');
  const N = [[['photo.JPG', 'image/jpeg'], 'photo_compressed.jpg'], [['archive.tar.jpg', 'image/jpeg'], 'archive.tar_compressed.jpg'],
    [['noext', 'image/jpeg'], 'noext_compressed.jpg'], [['.hidden', 'image/jpeg'], '.hidden_compressed.jpg'],
    [['Foto ü.jpeg', 'image/jpeg'], 'Foto ü_compressed.jpg'], [['trans.png', 'image/webp'], 'trans_compressed.webp'],
    [['anim.gif', 'image/png'], 'anim_compressed.png'], [['图片.png', 'image/avif'], '图片_compressed.avif'], [['', 'image/png'], '_compressed.png']];
  for (const [[n, t], want] of N) eq(C.outputName(n || '_', t, false).replace(/^__/, '_'), want, `outputName(${n}, ${t})`);
  eq(C.outputName('lowq.jpg', 'image/jpeg', true), 'lowq.jpg', 'kept original keeps its own name');
  eq(C.uniqueNames(['a.jpg', 'b.jpg', 'a.jpg', 'A.jpg', 'a (2).jpg', 'x']), ['a.jpg', 'b.jpg', 'a (2).jpg', 'A (3).jpg', 'a (2) (2).jpg', 'x'], 'uniqueNames');
  const many = C.uniqueNames(Array(50).fill('IMG.jpg'));
  eq(new Set(many.map(s => s.toLowerCase())).size, 50, '50 equal names become 50 different names');
}

if (suites.includes('resize')) {
  section('max width');
  const W = t => { const r = C.parseWidth(t); return r.ok ? r.value : 'ERR'; };
  for (const [t, want] of [['', 0], ['1920', 1920], [' 1 920 px', 1920], ['1920px', 1920], ['1920.6', 1921], ['1,920', 1920], ['0', 'ERR'],
    ['-5', 'ERR'], ['abc', 'ERR'], ['40000', 'ERR'], [null, 0], [800, 800]]) eq(W(t), want, `parseWidth(${JSON.stringify(t)})`);
  const P = (w, h, mw, area) => { const r = C.planSize(w, h, mw, area); return [r.w, r.h, r.resized, r.why]; };
  eq(P(4000, 3000, 1920), [1920, 1440, true, 'width'], '4000×3000 at 1920');
  eq(P(1000, 333, 500), [500, 167, true, 'width'], '1000×333 at 500 rounds to nearest (old page floored to 166)');
  eq(P(4000, 3000, 8000), [4000, 3000, false, ''], 'never enlarges');
  eq(P(4000, 3000, 0), [4000, 3000, false, ''], 'empty keeps the size');
  eq(P(3000, 1, 1), [1, 1, true, 'width'], 'at least one pixel');
  eq(P(20000, 20000, 0, 1e8), [10000, 10000, true, 'limit'], 'fits the canvas limit');
  eq(P(8660, 5774, 0, 100e6), [8660, 5774, false, ''], '50 MP stays');
  for (let i = 0; i < 2000; i++) {
    const w = ri(1, 12000), h = ri(1, 12000), mw = ri(1, 13000), r = C.planSize(w, h, mw, 16777216);
    if (!(r.w <= Math.max(w, 1) && r.h <= h && r.w * r.h <= 16777216 + 2 * (r.w + r.h) && (mw >= w || r.w <= mw) && Math.abs(r.w / r.h - w / h) <= (w / h) * (1 / r.h + 1 / r.w) + 1e-9)) {
      check(false, `planSize(${w}, ${h}, ${mw})`, JSON.stringify(r)); break;
    }
  }
  check(true, 'random sizes: never larger, ratio kept, under the area');
  eq([100, 99, 80, 79, 70, 60, 50, 40, 30, 20, 10, 1].map(C.pngColours), [0, 256, 256, 239, 128, 64, 32, 16, 8, 4, 2, 2], 'PNG quality → colours');
  eq([C.qualityLabel('image/png', 100), C.qualityLabel('image/png', 80), C.qualityLabel('image/jpeg', 80)], ['lossless', '256 colours', 'quality 80'], 'quality labels');
  const L = C.fitLevels('image/jpeg');
  check(L[0] === 92 && L[L.length - 1] === 40 && L.every((v, i) => !i || v < L[i - 1]), 'lossy fit levels run 92 → 40, best first');
  eq(C.fitLevels('image/png'), [100, 80, 70, 60, 50, 40, 30], 'PNG fit levels: lossless, then 256 colours and down');
}

if (suites.includes('keep')) {
  section('when the original is the answer');
  const K = o => C.keepOriginal(Object.assign({inType: 'image/jpeg', outType: 'image/jpeg', resized: false, target: 0}, o));
  eq(K({inSize: 100, outSize: 120}), true, 'larger re-encode → keep');
  eq(K({inSize: 100, outSize: 100}), true, 'equal → keep');
  eq(K({inSize: 100, outSize: 99}), false, 'smaller → new file');
  eq(K({inSize: 100, outSize: 120, resized: true}), false, 'asked for a new size → new file even if larger');
  eq(K({inSize: 100, outSize: 120, outType: 'image/webp'}), true, 'other format, larger → keep (old page did too)');
  eq(K({inSize: 100, outSize: 80, outType: 'image/webp'}), false, 'other format, smaller → new file');
  eq(K({inSize: 100, outSize: 90, target: 200}), true, 'already under the target, same type → keep');
  eq(K({inSize: 300, outSize: 190, target: 200}), false, 'over the target → new file');
  eq(K({inSize: 100, outSize: 90, target: 200, outType: 'image/webp'}), false, 'under target but other format asked and smaller → new file');
  eq(K({inSize: 115, outSize: 97, inType: 'image/svg+xml', outType: 'image/png', vector: true}), true, 'an SVG stays a drawing, even when the PNG is smaller');
  eq(K({inSize: 115, outSize: 97, inType: 'image/svg+xml', outType: 'image/png', vector: true, resized: true}), false, 'an SVG with a width asked becomes pixels');
}

if (suites.includes('settings')) {
  section('saved settings');
  const D = {mode: 'quality', q: 80, target: '200 KB', format: 'same', shrink: true, width: ''};
  eq(C.sanitizeSettings(null), D, 'nothing saved');
  eq(C.sanitizeSettings('junk'), D, 'junk');
  eq(C.sanitizeSettings({mode: 'target', q: 55, target: '1 MB', format: 'image/webp', width: '1920', shrink: false}), {mode: 'target', q: 55, target: '1 MB', format: 'image/webp', shrink: false, width: '1920'}, 'valid kept');
  eq(C.sanitizeSettings({mode: 'x', q: 500, target: 5, format: 'image/gif', width: {}}), D, 'every field out of range');
  eq(C.sanitizeSettings({q: '60', width: 800}).q, 60, 'numeric strings');
  eq(C.sanitizeSettings({width: 800}).width, '800', 'width number becomes text');
  eq(C.SETTINGS_KEY, 'image_compressor.v2', 'key');
}

if (suites.includes('crc')) {
  section('CRC-32');
  eq(C.crc32(new TextEncoder().encode('123456789')), 0xCBF43926, 'check value');
  eq(C.crc32(new Uint8Array(0)), 0, 'empty');
  for (let i = 0; i < 50; i++) {
    const b = new Uint8Array(ri(0, 5000)); for (let j = 0; j < b.length; j++) b[j] = ri(0, 255);
    if (C.crc32(b) !== zlib.crc32(b)) { check(false, 'random buffer ' + i); break; }
  }
  check(true, 'matches zlib on random buffers');
}

const pending = [];
if (suites.includes('quantize')) {
  section('colour reduction');
  for (const n of [1, 2, 3, 4, 5, 16, 17, 200, 256]) {
    const w = ri(3, 70), h = ri(3, 50), px = flat(w, h, Math.min(n, w * h)), q = C.quantize(px, w, h, 256, true);
    check(q.exact && same(expand(q, w * h), px), `${n} colours at 256: exact, every pixel kept`);
  }
  const w = 160, h = 120, ph = photo(w, h, false);
  for (const n of [256, 64, 16, 2]) {
    const q = C.quantize(ph, w, h, n, true), back = expand(q, w * h);
    check(q.palette.length / 4 <= n, `photo at ${n}: at most ${n} colours (${q.palette.length / 4})`);
    check(q.index.every(v => v < q.palette.length / 4), `photo at ${n}: every index inside the palette`);
    let err = 0; for (let i = 0; i < back.length; i += 4) err += Math.abs(back[i] - ph[i]) + Math.abs(back[i + 1] - ph[i + 1]) + Math.abs(back[i + 2] - ph[i + 2]);
    const mean = err / (w * h * 3), limit = {256: 8, 64: 12, 16: 22, 2: 80}[n];
    check(mean < limit, `photo at ${n}: mean error ${mean.toFixed(2)} < ${limit}`);
  }
  const pa = photo(w, h, true), qa = C.quantize(pa, w, h, 64, true), ba = expand(qa, w * h);
  let clear = true, solid = true;
  for (let i = 0; i < w * h; i++) { if (pa[i * 4 + 3] === 0 && ba[i * 4 + 3] !== 0) clear = false; if (pa[i * 4 + 3] === 255 && ba[i * 4 + 3] < 200) solid = false; }
  check(clear, 'clear pixels stay fully clear'); check(solid, 'solid pixels stay solid');
  const one = C.quantize(new Uint8Array([10, 20, 30, 255]), 1, 1, 2, true);
  check(one.exact && one.palette.length === 4, '1×1 image');
  const a1 = C.quantize(ph, w, h, 32, true), a2 = C.quantize(ph, w, h, 32, true);
  check(same(a1.index, a2.index) && same(a1.palette, a2.palette), 'same input, same output');
}

if (suites.includes('png')) {
  section('PNG writer, read back by an independent decoder');
  pending.push((async () => {
    for (const [n, depth] of [[2, 1], [3, 2], [4, 2], [9, 4], [16, 4], [17, 8], [256, 8]]) {
      for (const w of [1, 7, 8, 9, 33]) {
        const h = ri(1, 9), px = flat(w, h, Math.min(n, w * h)), q = C.quantize(px, w, h, 256, false);
        const d = decodePNG(await C.encodeIndexedPNG(q, w, h, deflate));
        const np = q.palette.length / 4, want = np <= 2 ? 1 : np <= 4 ? 2 : np <= 16 ? 4 : 8;
        if (!(d.w === w && d.h === h && d.type === 3 && d.depth === want && same(d.pixels, px))) {
          check(false, `indexed ${n} colours, width ${w}`, `depth ${d.depth} want ${want}, pixels same: ${same(d.pixels, px)}`); return;
        }
      }
    }
    check(true, 'indexed PNG: 1/2/4/8-bit, odd widths, transparency — pixels exact');
    const w = 97, h = 61, ph = photo(w, h, true), q = C.quantize(ph, w, h, 200, true);
    const d = decodePNG(await C.encodeIndexedPNG(q, w, h, deflate));
    check(same(d.pixels, expand(q, w * h)), 'reduced photo: file holds exactly the chosen colours');
    for (const alpha of [false, true]) {
      const p2 = photo(w, h, alpha), t = decodePNG(await C.encodeTruecolorPNG(p2, w, h, deflate));
      check(t.type === (alpha ? 6 : 2) && same(t.pixels, p2), `truecolour ${alpha ? 'RGBA' : 'RGB'}: lossless, all five filters`);
    }
    const big = photo(300, 200, false), qb = C.quantize(big, 300, 200, 256, true);
    const sz = (await C.encodeIndexedPNG(qb, 300, 200, deflate)).length, tc = (await C.encodeTruecolorPNG(big, 300, 200, deflate)).length;
    check(sz < tc, `256 colours is smaller than lossless (${sz} < ${tc})`);
    if (python) {
      const f = join(process.env.TMPDIR || '/tmp', 'ic_test.png');
      (await import('fs')).writeFileSync(f, await C.encodeIndexedPNG(q, w, h, deflate));
      try { const out = execFileSync('python3', ['-c', `from PIL import Image\nim=Image.open(${JSON.stringify(f)});im.load();print(im.size[0],im.size[1],im.mode)`]).toString().trim();
        eq(out, `${w} ${h} P`, 'Pillow opens it'); } catch (e) { console.log('  (Pillow not installed: skipped)'); }
    }
  })());
}

if (suites.includes('zip')) {
  section('ZIP');
  const enc = new TextEncoder();
  const entries = [{name: 'photo_compressed.jpg', data: new Uint8Array([1, 2, 3])}, {name: 'Foto ü_compressed.jpg', data: new Uint8Array(70000).map((_, i) => i * 31)},
    {name: '图片.png', data: new Uint8Array(0)}];
  const z = Buffer.from(C.makeZip(entries, new Date(2026, 11, 8, 13, 45, 30)));
  // read it back from the central directory, the way unzip does
  const eocd = z.lastIndexOf(Buffer.from([0x50, 0x4b, 5, 6]));
  const count = z.readUInt16LE(eocd + 10), cdOff = z.readUInt32LE(eocd + 16);
  eq(count, 3, 'entry count');
  let p = cdOff, ok = true;
  for (const e of entries) {
    const nl = z.readUInt16LE(p + 28), name = z.toString('utf8', p + 46, p + 46 + nl), lo = z.readUInt32LE(p + 42), flags = z.readUInt16LE(p + 8);
    const crc = z.readUInt32LE(p + 16), size = z.readUInt32LE(p + 24), lnl = z.readUInt16LE(lo + 26), data = z.subarray(lo + 30 + lnl, lo + 30 + lnl + size);
    if (name !== e.name || !(flags & 0x800) || crc !== zlib.crc32(e.data) || !same(data, e.data) || z.readUInt32LE(lo) !== 0x04034b50) ok = false;
    const date = z.readUInt16LE(p + 14), time = z.readUInt16LE(p + 12);
    if ((date >> 9) + 1980 !== 2026 || ((date >> 5) & 15) !== 12 || (date & 31) !== 8 || (time >> 11) !== 13 || ((time >> 5) & 63) !== 45) ok = false;
    p += 46 + nl;
  }
  check(ok, 'names (UTF-8 flag), CRCs, contents and dates read back');
  if (python) {
    const f = join(process.env.TMPDIR || '/tmp', 'ic_test.zip');
    (await import('fs')).writeFileSync(f, z);
    const out = execFileSync('python3', ['-c', `import zipfile\nz=zipfile.ZipFile(${JSON.stringify(f)})\nprint(z.testzip());print('|'.join(z.namelist()))`]).toString().trim();
    eq(out, 'None\n' + entries.map(e => e.name).join('|'), "Python's zipfile: no bad entry, same names");
  }
  eq(Buffer.from(C.makeZip([])).length, 22, 'empty zip is just the end record');
  check(enc.encode('ü').length === 2, 'UTF-8 sanity');
}

if (suites.includes('fit')) {
  section('fit under a size');
  pending.push((async () => {
    // a model encoder: size grows with quality and with area
    const model = (base) => (level, scale) => Promise.resolve({size: Math.round(base * scale * scale * (0.15 + Math.pow(level / 100, 3))), level, scale});
    const L = C.fitLevels('image/jpeg');
    for (let i = 0; i < 400; i++) {
      const base = ri(20000, 9000000), target = ri(10000, 3000000), enc = model(base);
      const r = await C.fitUnder(L, target, enc);
      const sizeAt = (lv, s) => Math.round(base * s * s * (0.15 + Math.pow(lv / 100, 3)));
      if (r.scale === 1) {
        const idx = L.indexOf(r.level);
        const best = r.met && r.result.size <= target && (idx === 0 || sizeAt(L[idx - 1], 1) > target);
        if (!best) { check(false, `fit #${i}: best quality at full size`, JSON.stringify({base, target, r: {level: r.level, size: r.result.size, met: r.met}})); return; }
      } else {
        if (!(sizeAt(40, 1) > target && r.met && r.result.size <= target)) { check(false, `fit #${i}: shrinks only when 40 is too big`, JSON.stringify({base, target, level: r.level, scale: r.scale, met: r.met})); return; }
      }
      if (r.tries > 8 * 6) { check(false, `fit #${i}: ${r.tries} tries`); return; }
    }
    check(true, '400 random cases: highest quality that fits; smaller picture only when needed; bounded tries');
    const full = await C.fitUnder(L, 10e6, model(100000));
    eq([full.level, full.scale, full.met, full.tries], [92, 1, true, 2], 'roomy target: top quality in two tries');
    const never = await C.fitUnder(L, 100, (lv, s) => Promise.resolve({size: 5000 + lv}), {rounds: 3});
    eq([never.met, never.result.size], [false, 5040], 'unreachable: says so and gives the smallest seen');
    const png = await C.fitUnder(C.fitLevels('image/png'), 50000, lv => Promise.resolve({size: {100: 90000, 80: 60000, 70: 45000, 60: 30000}[lv] || 20000}));
    eq([png.level, png.scale], [70, 1], 'PNG: lossless and 256 too big, 128 colours fits');
    let calls = 0;
    const stop = await C.fitUnder(L, 1000, () => { calls++; return Promise.resolve({size: 99999}); }, {cancelled: () => calls >= 2}).catch(e => e.message);
    eq(stop, 'cancelled', 'cancel stops the search');
  })());
}

await Promise.all(pending);
console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
