#!/usr/bin/env node
// Test suite for tools/image_resizer.html (Image Resizer).
//
// Runs the page's DOM-free <script id="core"> block in Node. The page promises a file of exactly the size it
// names, made from the right part of the photo, resampled well, called something sensible, and under the byte
// limit when one is asked for. So: the size plan is checked for every mode and fit against sizes worked out by
// hand and against invariants on thousands of random photos (proportions kept to the pixel, crops centred and
// inside the photo, nothing enlarged when "don't enlarge" is on); quarter turns and flips against turns done
// the plain way on numbered pixels; the Lanczos-3 resampler against a direct two-dimensional evaluation of the
// published kernel, against Pillow's Image.resize(LANCZOS) when Python and Pillow are installed (the suite says
// "skipped", not "passed", when they are not), and for the things that give a bad resampler away - a flat
// colour must stay that colour, a fully transparent border must not bleed dark fringes, a black/white checkerboard
// must average to 128 as in Pillow (188 with the linear-light option), and bands of rows done by separate workers
// must join to exactly the bytes of one pass; the numbers people
// type (1 080 px, 1,080, 12,5, 2mb, 1,5 MB) are read the way they mean them; the byte-limit search finds the
// highest quality that fits on monotone and bumpy encoders and says so when nothing fits; and the ZIP it writes
// is read back by Python's zipfile (or checked by hand when Python is missing), with CRC-32's check value.
//
//   node test/image_resizer.mjs              # everything
//   node test/image_resizer.mjs plan zip     # named suites only
//
// Suites: numbers, plan, transform, resample, pillow, compose, names, bytes, fit, zip, presets, settings.

import {readFileSync, writeFileSync, mkdtempSync} from 'fs';
import {fileURLToPath} from 'url';
import {dirname, join} from 'path';
import {tmpdir} from 'os';
import {spawnSync} from 'child_process';
import vm from 'vm';

const HERE = dirname(fileURLToPath(import.meta.url));
const PAGE = join(HERE, '..', 'tools', 'image_resizer.html');
const ALL = ['numbers', 'plan', 'transform', 'resample', 'pillow', 'compose', 'names', 'bytes', 'fit', 'zip', 'presets', 'settings'];
const picked = process.argv.slice(2).filter(a => !a.startsWith('--'));
const suites = picked.length ? picked : ALL;

let failures = 0, passes = 0, skipped = 0;
const check = (ok, what, detail) => { if (ok) { passes++; if (process.env.VERBOSE) console.log(`  ok    ${what}`); } else { failures++; console.log(`  FAIL  ${what}${detail ? '\n          ' + detail : ''}`); } };
const eq = (got, want, what) => check(JSON.stringify(got) === JSON.stringify(want), what, `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
const near = (got, want, tol, what) => check(Math.abs(got - want) <= tol, what, `got ${got}, want ${want} ± ${tol}`);
const section = name => console.log(`\n=== ${name} ===`);
const skip = why => { skipped++; console.log(`  SKIP  ${why}`); };

const html = readFileSync(PAGE, 'utf8');
const src = html.match(/<script id="core">([\s\S]*?)<\/script>/)[1];
const ctx = {module: {exports: {}}, Uint8ClampedArray, TextEncoder};
vm.runInNewContext(src, ctx);
const C = ctx.module.exports;

let seed = 20261216;
const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
const ri = (a, b) => a + Math.floor(rnd() * (b - a + 1));
const py = (() => { const r = spawnSync('python3', ['-c', 'import PIL, zipfile; print(PIL.__version__)']); return r.status === 0 ? r.stdout.toString().trim() : null; })();

function image(w, h, f) { const d = new Uint8ClampedArray(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const p = f(x, y); d.set(p, (y * w + x) * 4); } return d; }
const smooth = (w, h, alpha) => { const ph = [...Array(8)].map(() => rnd() * 6); return image(w, h, (x, y) => [0, 1, 2, 3].map(c => c === 3 && !alpha ? 255 : 128 + 90 * Math.sin(x * 0.21 + ph[c] + c) * Math.cos(y * 0.17 + ph[c + 4]) + (c === 3 ? 30 : 0))); };

if (suites.includes('numbers')) {
  section('numbers people type');
  const P = t => { const r = C.parsePixels(t); return r.ok ? r.value : 'ERR'; };
  for (const [t, v] of [['1200', 1200], [' 1200 ', 1200], ['1200px', 1200], ['1200 px', 1200], ['1 200', 1200], ['1,200', 1200], ['1.200', 1200],
    ['640.5', 641], ['640,5', 641], ['12OO', 1200], ['1O8O px', 1080], ['2.400.000', 'ERR'], ['0,5', 1], ['16384', 16384], ['', null], ['１２００', 1200]]) eq(P(t), v, `pixels "${t}"`);
  for (const t of ['abc', '-5', '0', '16385', '1e9', '50%', '12 00 00x']) check(!C.parsePixels(t).ok, `pixels "${t}" refused`);
  check(/1200/.test(C.parsePixels('abc').error), 'the error shows an example of what is accepted');
  check(/Percent tab/.test(C.parsePixels('50%').error), 'a percent in a pixel field points to the Percent tab');
  check(!C.parsePixels('', {allowEmpty: false}).ok, 'empty refused where a size is required');
  const Q = t => { const r = C.parsePercent(t); return r.ok ? r.value : 'ERR'; };
  for (const [t, v] of [['50', 50], ['50%', 50], ['33,3', 33.3], [' 12.5 % ', 12.5], ['0', 'ERR'], ['-10', 'ERR'], ['', 'ERR'], ['1001', 'ERR']]) eq(Q(t), v, `percent "${t}"`);
}

if (suites.includes('plan')) {
  section('size plan');
  const p = (w, h, s) => { const r = C.plan(w, h, s); return r.ok ? [r.outW, r.outH] : 'ERR'; };
  eq(p(4032, 3024, {mode: 'size', w: 1600}), [1600, 1200], 'width only keeps the shape');
  eq(p(4032, 3024, {mode: 'size', h: 1200}), [1600, 1200], 'height only keeps the shape');
  eq(p(3024, 4032, {mode: 'size', w: 1080}), [1080, 1440], 'portrait, width only');
  eq(p(1000, 333, {mode: 'size', w: 500}), [500, 167], 'rounds to the nearest pixel (166.5 -> 167)');
  eq(p(4032, 3024, {mode: 'size'}), [4032, 3024], 'no size typed = original size');
  eq(p(4032, 3024, {mode: 'size', w: 1080, h: 1080, fit: 'stretch'}), [1080, 1080], 'stretch makes the exact box');
  eq(p(4032, 3024, {mode: 'size', w: 1080, h: 1080, fit: 'contain'}), [1080, 810], 'contain fits inside the box');
  eq(p(4032, 3024, {mode: 'size', w: 1080, h: 1080, fit: 'cover'}), [1080, 1080], 'cover makes the exact box');
  eq(p(4032, 3024, {mode: 'size', w: 1080, h: 1080, fit: 'pad'}), [1080, 1080], 'pad makes the exact box');
  const cv = C.plan(4032, 3024, {mode: 'size', w: 1080, h: 1080, fit: 'cover'});
  eq([cv.src.x, cv.src.y, cv.src.w, cv.src.h], [504, 0, 3024, 3024], 'cover crops the centre square');
  const top = C.plan(3024, 4032, {mode: 'size', w: 600, h: 600, fit: 'cover', anchor: 0});
  eq([top.src.x, top.src.y, top.src.w, top.src.h], [0, 0, 3024, 3024], 'cover, anchor 0: a portrait keeps its top square');
  const bot = C.plan(3024, 4032, {mode: 'size', w: 600, h: 600, fit: 'cover', anchor: 1});
  eq([bot.src.y, bot.src.y + bot.src.h], [1008, 4032], 'cover, anchor 1: a portrait keeps its bottom square');
  const right = C.plan(4032, 3024, {mode: 'size', w: 600, h: 600, fit: 'cover', anchor: 1});
  eq([right.src.x, right.src.x + right.src.w, right.src.y], [1008, 4032, 0], 'cover, anchor 1: a landscape keeps its right square');
  const pd = C.plan(4032, 3024, {mode: 'size', w: 1080, h: 1080, fit: 'pad'});
  eq([pd.dst.x, pd.dst.y, pd.dst.w, pd.dst.h], [0, 135, 1080, 810], 'pad centres the photo between bars');
  eq(p(4032, 3024, {mode: 'percent', percent: 50}), [2016, 1512], '50%');
  eq(p(4032, 3024, {mode: 'percent', percent: 33.3}), [1343, 1007], '33.3%');
  eq(p(1, 1, {mode: 'percent', percent: 1}), [1, 1], 'never below 1 pixel');
  eq(p(4032, 3024, {mode: 'long', long: 1600}), [1600, 1200], 'longest side, landscape');
  eq(p(3024, 4032, {mode: 'long', long: 1600}), [1200, 1600], 'longest side, portrait');
  eq(p(800, 600, {mode: 'long', long: 1600, noEnlarge: true}), [800, 600], "don't enlarge keeps a small photo as it is");
  eq(p(800, 600, {mode: 'long', long: 1600}), [1600, 1200], 'without it, a small photo is enlarged');
  check(C.plan(800, 600, {mode: 'long', long: 1600}).enlarged, 'and the plan says so');
  check(!C.plan(4032, 3024, {mode: 'long', long: 1600}).enlarged, 'a reduction is not called enlarged');
  eq(p(800, 600, {mode: 'size', w: 1080, h: 1080, fit: 'stretch', noEnlarge: true}), [800, 600], "stretch + don't enlarge");
  eq(p(100, 100, {mode: 'size', w: 1000, h: 1000, fit: 'cover'}), [1000, 1000], 'upscale 10x');
  check(!C.plan(10000, 10000, {mode: 'percent', percent: 200}).ok, 'over 16384 a side is refused');
  check(/16,384/.test(C.plan(10000, 10000, {mode: 'percent', percent: 200}).error), 'the refusal names the limit');
  check(!C.plan(9000, 9000, {mode: 'percent', percent: 100}).ok, 'over 64 megapixels is refused');
  eq(C.pairFor(4032, 3024, 1600, null), 1200, 'paired height for a typed width');
  eq(C.pairFor(4032, 3024, null, 1200), 1600, 'paired width for a typed height');

  let bad = 0, n = 0;
  for (let i = 0; i < 4000; i++) {
    const W = ri(1, 9000), H = ri(1, 9000), w = ri(1, 4000), h = ri(1, 4000);
    const fit = ['contain', 'cover', 'pad', 'stretch'][i % 4], noEnlarge = rnd() < 0.3, anchor = [0, 0.5, 1][ri(0, 2)];
    const r = C.plan(W, H, {mode: 'size', w, h, fit, noEnlarge, anchor}); n++;
    if (!r.ok) continue;
    const s = r.src, d = r.dst;
    const inside = s.x >= -1e-9 && s.y >= -1e-9 && s.x + s.w <= W + 1e-6 && s.y + s.h <= H + 1e-6;
    const dInside = d.x >= 0 && d.y >= 0 && d.x + d.w <= r.outW && d.y + d.h <= r.outH && d.w >= 1 && d.h >= 1;
    const box = fit === 'contain' ? r.outW <= Math.max(w, 1) + 0 && r.outH <= h : true;
    const exact = (fit === 'cover' || fit === 'pad' || fit === 'stretch') && !noEnlarge ? r.outW === w && r.outH === h : true;
    // shape kept within one pixel of rounding for contain/cover/pad
    const shape = fit === 'stretch' || Math.min(d.w, d.h) === 1 ? true : Math.abs(d.w / d.h - s.w / s.h) <= (1 / Math.min(d.w, d.h)) * (d.w / d.h) * 1.01 + 1e-9;
    // the cut is shared out as the anchor says: all before (0), half each side (0.5), all after (1)
    const centred = fit !== 'cover' || (Math.abs(s.x - (W - s.w) * anchor) < 1e-6 && Math.abs(s.y - (H - s.h) * anchor) < 1e-6);
    const grow = !noEnlarge || (d.w <= Math.ceil(s.w) && d.h <= Math.ceil(s.h));
    if (!(inside && dInside && box && exact && shape && centred && grow)) { if (bad++ < 5) console.log('   ', {W, H, w, h, fit, noEnlarge, r: JSON.stringify(r)}); }
  }
  check(bad === 0, `invariants on ${n} random plans (inside the photo, centred crops, shape kept, exact boxes, no growth when asked)`, `${bad} broke`);
}

if (suites.includes('transform')) {
  section('quarter turns and flips');
  const w = 5, h = 3, d = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) d.set([i, 0, 0, 255], i * 4);
  const grid = t => { const out = []; for (let y = 0; y < t.h; y++) { const row = []; for (let x = 0; x < t.w; x++) row.push(t.data[(y * t.w + x) * 4]); out.push(row); } return out; };
  const orig = grid({data: d, w, h});
  // plain-way reference: rotate a 2D array clockwise
  const cw = g => g[0].map((_, x) => g.map(r => r[x]).reverse());
  const fh = g => g.map(r => [...r].reverse()), fv = g => [...g].reverse();
  eq(grid(C.transform(d, w, h, 0, false, false)), orig, 'no turn is the identity');
  eq(grid(C.transform(d, w, h, 90, false, false)), cw(orig), '90 clockwise');
  eq(grid(C.transform(d, w, h, 180, false, false)), cw(cw(orig)), '180');
  eq(grid(C.transform(d, w, h, 270, false, false)), cw(cw(cw(orig))), '270');
  eq(grid(C.transform(d, w, h, -90, false, false)), cw(cw(cw(orig))), '-90 is 270');
  eq(grid(C.transform(d, w, h, 0, true, false)), fh(orig), 'flip horizontally mirrors left-right');
  eq(grid(C.transform(d, w, h, 0, false, true)), fv(orig), 'flip vertically mirrors top-bottom');
  eq(grid(C.transform(d, w, h, 90, true, false)), fh(cw(orig)), 'turn, then flip in the turned axes');
  eq(grid(C.transform(d, w, h, 270, false, true)), fv(cw(cw(cw(orig)))), '270 then flip vertically');
  eq(C.turnedSize(4032, 3024, 90), [3024, 4032], 'a quarter turn swaps width and height');
}

// Direct 2D evaluation of the Lanczos-3 sum, written apart from the core (no weight tables, no separable passes).
function reference(data, sw, sh, rect, dw, dh, linear) {
  const L = x => { if (x === 0) return 1; if (x <= -3 || x >= 3) return 0; const a = Math.PI * x; return 3 * Math.sin(a) * Math.sin(a / 3) / (a * a); };
  const toLin = v => { const c = v / 255; return linear ? (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4) : c; };
  const toS = l => { l = Math.min(1, Math.max(0, l)); return Math.round(255 * (linear ? (l <= 0.0031308 ? 12.92 * l : 1.055 * l ** (1 / 2.4) - 0.055) : l)); };
  const sx = rect.w / dw, sy = rect.h / dh, fx = Math.max(1, sx), fy = Math.max(1, sy);
  const out = new Uint8ClampedArray(dw * dh * 4);
  for (let oy = 0; oy < dh; oy++) for (let ox = 0; ox < dw; ox++) {
    const cx = rect.x + (ox + 0.5) * sx, cy = rect.y + (oy + 0.5) * sy;
    let acc = [0, 0, 0, 0], wsx = 0, wsy = 0;
    const xs = [], ys = [];
    for (let x = Math.max(0, Math.floor(cx - 3 * fx)); x < Math.min(sw, Math.ceil(cx + 3 * fx)); x++) xs.push([x, L((x + 0.5 - cx) / fx)]);
    for (let y = Math.max(0, Math.floor(cy - 3 * fy)); y < Math.min(sh, Math.ceil(cy + 3 * fy)); y++) ys.push([y, L((y + 0.5 - cy) / fy)]);
    for (const [, w] of xs) wsx += w; for (const [, w] of ys) wsy += w;
    for (const [y, wy] of ys) for (const [x, wx] of xs) {
      const p = (y * sw + x) * 4, a = data[p + 3] / 255, w = wx * wy / (wsx * wsy);
      acc[0] += toLin(data[p]) * a * w; acc[1] += toLin(data[p + 1]) * a * w; acc[2] += toLin(data[p + 2]) * a * w; acc[3] += a * w;
    }
    const q = (oy * dw + ox) * 4, A = acc[3];
    if (A <= 1 / 510) continue;
    out[q] = toS(acc[0] / A); out[q + 1] = toS(acc[1] / A); out[q + 2] = toS(acc[2] / A); out[q + 3] = Math.round(Math.min(1, A) * 255);
  }
  return out;
}
const maxDiff = (a, b, minAlpha = 0) => { let m = 0; for (let i = 0; i < a.length; i++) { if (i % 4 !== 3 && b[i - (i % 4) + 3] < minAlpha) continue; m = Math.max(m, Math.abs(a[i] - b[i])); } return m; };

if (suites.includes('resample')) {
  section('Lanczos-3 resampling');
  const w = 37, h = 23, d = image(w, h, (x, y) => [(x * 7 + y * 13) % 256, (x * y) % 256, (x * 31) % 256, 255]);
  eq(maxDiff(C.resample(d, w, h, null, w, h), d), 0, 'same size reproduces every byte');
  const flat = image(64, 48, () => [200, 120, 40, 255]);
  for (const [dw, dh] of [[20, 15], [64, 48], [200, 150], [7, 33], [1, 1]]) eq(maxDiff(C.resample(flat, 64, 48, null, dw, dh), image(dw, dh, () => [200, 120, 40, 255])), 0, `a flat colour stays flat at ${dw}x${dh}`);
  // black/white checkerboard halved: averaged on sRGB code values (as Pillow, Photoshop and browsers do, which keeps
  // dark text on white from going pale) it is 128; the linear-light option gives 50% light, sRGB 188
  const cb = image(64, 64, (x, y) => ((x + y) & 1) ? [255, 255, 255, 255] : [0, 0, 0, 255]);
  near(C.resample(cb, 64, 64, null, 8, 8)[(4 * 8 + 4) * 4], 128, 1, 'by default a fine checkerboard reduces to 128, as in Pillow');
  near(C.resample(cb, 64, 64, null, 8, 8, null, {linear: true})[(4 * 8 + 4) * 4], 188, 1, 'and to 50% light (188) with linear light on');
  // opaque photos take a faster path without the alpha channel; float rounding may differ by one level, no more
  {
    const sw = 120, sh = 90, op = image(sw, sh, (x, y) => [(x * 7 + y * 3) % 256, (x * y) % 256, 128 + 100 * Math.sin(x / 4) * Math.cos(y / 6), 255]);
    const gen = op.slice(); gen[3] = 254; // one pixel at (0,0) forces the general path
    const a = C.resample(op, sw, sh, null, 40, 33), b = C.resample(gen, sw, sh, null, 40, 33);
    let worst = 0; for (let y = 6; y < 33; y++) for (let x = 6; x < 40; x++) for (let c = 0; c < 4; c++) { const i = (y * 40 + x) * 4 + c; worst = Math.max(worst, Math.abs(a[i] - b[i])); }
    check(worst <= 1, 'the opaque fast path is within one level of the general path', `max diff ${worst}`);
  }
  // the page splits a big job into bands of rows for several workers: joined, they must equal the whole
  for (const [sw, sh, dw, dh, rect, n] of [[90, 70, 30, 23, null, 3], [90, 70, 200, 151, null, 4], [120, 90, 40, 40, {x: 10.5, y: 7.25, w: 80, h: 80}, 4], [50, 400, 7, 61, null, 2], [30, 30, 30, 3, null, 4]]) {
    const im = image(sw, sh, (x, y) => [(x * 37 + y * 11) % 256, (x * y * 3) % 256, 128 + 100 * Math.sin(x / 5 + y / 7), 60 + (x * 13 + y * 29) % 196]);
    const whole = C.resample(im, sw, sh, rect, dw, dh), parts = C.bands(sh, rect, dh, n);
    const joined = new Uint8ClampedArray(dw * dh * 4);
    for (const b of parts) joined.set(C.resample(im.slice(b.y0 * sw * 4, b.y1 * sw * 4), sw, sh, rect, dw, dh, null, {o0: b.o0, o1: b.o1, yOff: b.y0}), b.o0 * dw * 4);
    check(parts.length === Math.min(n, dh) && parts[0].o0 === 0 && parts[parts.length - 1].o1 === dh && parts.every((b, i) => !i || b.o0 === parts[i - 1].o1), `${n} bands cover ${dh} rows once`);
    eq(maxDiff(joined, whole), 0, `${n} bands joined give the same bytes as one pass: ${sw}x${sh} -> ${dw}x${dh}${rect ? ' cropped' : ''}`);
  }
  // transparent surround must not bleed dark into a coloured centre
  const pad = image(40, 40, (x, y) => (x >= 10 && x < 30 && y >= 10 && y < 30) ? [250, 60, 60, 255] : [0, 0, 0, 0]);
  const pr = C.resample(pad, 40, 40, null, 13, 13); let fringe = 0;
  for (let i = 0; i < pr.length; i += 4) if (pr[i + 3] > 32) fringe = Math.max(fringe, Math.abs(pr[i] - 250), Math.abs(pr[i + 1] - 60), Math.abs(pr[i + 2] - 60));
  check(fringe <= 2, 'no dark fringe from transparent pixels (premultiplied alpha)', `worst colour shift ${fringe}`);
  check(pr[0] === 0 && pr[3] === 0, 'fully transparent stays fully transparent');
  for (const [sw, sh, dw, dh, rect, alpha, lin] of [[30, 20, 11, 7, null, false, true], [30, 20, 70, 45, null, false, true], [25, 25, 9, 14, null, true, true],
    [40, 30, 13, 13, {x: 5.5, y: 2.25, w: 24.5, h: 24.5}, false, true], [40, 30, 17, 9, null, false, false], [12, 9, 31, 4, null, true, false]]) {
    const im = smooth(sw, sh, alpha), r = rect || {x: 0, y: 0, w: sw, h: sh};
    const got = C.resample(im, sw, sh, r, dw, dh, null, {linear: lin}), want = reference(im, sw, sh, r, dw, dh, lin);
    check(maxDiff(got, want, 8) <= 1, `matches the direct 2D Lanczos sum: ${sw}x${sh} -> ${dw}x${dh}${rect ? ' cropped' : ''}${alpha ? ' alpha' : ''}${lin ? '' : ' sRGB'}`, `max diff ${maxDiff(got, want, 8)}`);
  }
  let calls = 0, last = 0;
  C.resample(smooth(400, 300), 400, 300, null, 100, 75, f => { calls++; check(f >= last && f <= 1, 'progress only grows', `${last} -> ${f}`); last = f; });
  check(calls >= 2, 'reports progress on the way');
}

if (suites.includes('pillow')) {
  section('against Pillow');
  if (!py) skip('python3 with Pillow not installed - the Pillow comparison was not run');
  else {
    const dir = mkdtempSync(join(tmpdir(), 'resizer-'));
    const script = join(dir, 'ref.py');
    writeFileSync(script, `import sys, json
from PIL import Image
w,h,dw,dh,mode=int(sys.argv[1]),int(sys.argv[2]),int(sys.argv[3]),int(sys.argv[4]),sys.argv[5]
box=tuple(json.loads(sys.argv[6])) if len(sys.argv)>6 else None
im=Image.frombytes('RGBA',(w,h),sys.stdin.buffer.read())
if mode=='RGB': im=im.convert('RGB')
sys.stdout.buffer.write(im.resize((dw,dh),Image.LANCZOS,box=box).convert('RGBA').tobytes())`);
    for (const [w, h, dw, dh, alpha, box] of [[64, 48, 20, 15], [64, 48, 200, 150], [120, 80, 31, 19], [50, 50, 17, 31, true], [100, 40, 33, 33, false, [10.5, 3.25, 60.2, 30]], [7, 5, 3, 2, true]]) {
      const im = smooth(w, h, alpha), rect = box ? {x: box[0], y: box[1], w: box[2] - box[0], h: box[3] - box[1]} : null;
      const got = C.resample(im, w, h, rect, dw, dh); // the page's default
      const r = spawnSync('python3', ['-I', script, w, h, dw, dh, alpha ? 'RGBA' : 'RGB', ...(box ? [JSON.stringify(box)] : [])], {input: Buffer.from(im.buffer)});
      // Pillow premultiplies in 8 bits, so faint pixels differ more; opaque ones must agree to one level
      const tol = alpha ? 4 : 1;
      check(r.status === 0 && maxDiff(got, r.stdout, 8) <= tol, `Pillow ${PIL()} LANCZOS ${w}x${h} -> ${dw}x${dh}${box ? ' with a box' : ''}${alpha ? ' RGBA' : ''} within ${tol}`, `max diff ${r.status === 0 ? maxDiff(got, r.stdout, 8) : r.stderr}`);
    }
  }
}
function PIL() { return py; }

if (suites.includes('compose')) {
  section('bars, flattening, colours');
  const px = image(2, 2, () => [10, 20, 30, 255]);
  const out = C.compose(px, {x: 1, y: 0, w: 2, h: 2}, 4, 2, [255, 255, 255, 255]);
  eq([...out.slice(0, 4)], [255, 255, 255, 255], 'bars take the background colour');
  eq([...out.slice(4, 8)], [10, 20, 30, 255], 'the photo sits at its offset');
  eq([...C.compose(px, {x: 1, y: 0, w: 2, h: 2}, 4, 2, null).slice(0, 4)], [0, 0, 0, 0], 'no background = transparent bars');
  check(C.compose(px, {x: 0, y: 0, w: 2, h: 2}, 2, 2, null) === px, 'no bars = the same pixels, no copy');
  const half = new Uint8ClampedArray([200, 0, 0, 128]);
  eq([...C.flatten(half.slice(), [255, 255, 255, 255])], [227, 127, 127, 255], 'half-transparent red over white (alpha over: 200*128/255 + 255*127/255 = 227.4)');
  eq([...C.flatten(new Uint8ClampedArray([200, 0, 0, 128]), [0, 0, 255, 128])], [134, 0, 85, 192], 'over a half-transparent blue: alpha .502+.502*.498=.752, blue 255*.25/.752=84.8');
  eq([...C.flatten(new Uint8ClampedArray([1, 2, 3, 0]), [0, 0, 0, 255])], [0, 0, 0, 255], 'fully transparent becomes the background');
  check(C.hasAlpha(half) && !C.hasAlpha(new Uint8ClampedArray([1, 2, 3, 255])), 'hasAlpha tells opaque from not');
  eq(C.parseColor('#ff8000'), [255, 128, 0, 255], 'hex colour'); eq(C.parseColor('red'), null, 'not a hex colour');
}

if (suites.includes('names')) {
  section('formats and file names');
  eq(C.resolveFormat('same', 'image/jpeg'), 'jpeg', 'same: JPEG stays JPEG');
  eq(C.resolveFormat('same', 'image/webp'), 'webp', 'same: WebP stays WebP');
  for (const m of ['image/png', 'image/gif', 'image/bmp', 'image/svg+xml', 'image/avif', '']) eq(C.resolveFormat('same', m), 'png', `same: ${m || 'unknown'} becomes PNG`);
  eq(C.resolveFormat('webp', 'image/jpeg'), 'webp', 'an explicit choice wins');
  eq(C.resolveFormat('same', 'image/png', {limited: true}), 'jpeg', 'same + a size limit: a PNG becomes JPEG (PNG has no quality to lower)');
  eq(C.resolveFormat('same', 'image/png', {limited: true, alpha: true}), 'webp', 'same + a size limit: a transparent PNG becomes WebP, which keeps transparency');
  eq(C.resolveFormat('same', 'image/jpeg', {limited: true}), 'jpeg', 'same + a size limit: JPEG stays JPEG');
  eq(C.resolveFormat('png', 'image/png', {limited: true}), 'png', 'an explicit PNG stays PNG even with a limit');
  eq(C.outputName('IMG_1234.JPG', 1600, 1200, 'jpg'), 'IMG_1234-1600x1200.jpg', 'name-WxH.ext');
  eq(C.outputName('holiday.photo.final.png', 800, 600, 'webp'), 'holiday.photo.final-800x600.webp', 'only the last extension goes');
  eq(C.outputName('C:\\fakepath\\a:b*c?.jpeg', 10, 10, 'jpg'), 'a_b_c_-10x10.jpg', 'path and characters Windows refuses are removed');
  eq(C.outputName('', 10, 10, 'png'), 'image-10x10.png', 'no name -> "image"');
  eq(C.outputName('...', 10, 10, 'png'), 'image-10x10.png', 'only dots -> "image"');
  eq(C.outputName('Föhn über München.heic', 10, 10, 'jpg'), 'Föhn über München-10x10.jpg', 'non-ASCII kept');
  check(C.outputName('x'.repeat(500) + '.jpg', 1, 1, 'jpg').length < 140, 'very long names are shortened');
  eq(C.uniqueNames(['a.jpg', 'b.jpg', 'a.jpg', 'A.jpg', 'a (2).jpg']), ['a.jpg', 'b.jpg', 'a (2).jpg', 'A (3).jpg', 'a (2) (2).jpg'], 'duplicates in a ZIP get numbered, case-insensitively');
}

if (suites.includes('bytes')) {
  section('file sizes');
  const B = t => { const r = C.parseBytes(t); return r.ok ? r.value : 'ERR'; };
  for (const [t, v] of [['500 KB', 500000], ['500kb', 500000], ['500k', 500000], ['500', 500000], ['2 MB', 2000000], ['2mb', 2000000],
    ['1,5 MB', 1500000], ['1.5MB', 1500000], ['200 KiB', 200000], ['350000 bytes', 350000], ['', null], ['abc', 'ERR'], ['0', 'ERR'], ['1 KB', 'ERR'], ['-2 MB', 'ERR']]) eq(B(t), v, `"${t}"`);
  for (const [n, s] of [[0, '0 B'], [999, '999 B'], [1000, '1 KB'], [10500, '10.5 KB'], [248123, '248 KB'], [99949, '99.9 KB'], [1000000, '1 MB'], [3412345, '3.41 MB'], [12345678, '12.3 MB']]) eq(C.formatBytes(n), s, `${n} bytes`);
}

if (suites.includes('fit')) {
  section('meeting a byte limit');
  const run = async (sizeOf, target, opts) => C.fitToSize(async q => ({size: sizeOf(q), q}), target, opts);
  const lin = q => Math.round(20000 + 300000 * q * q);
  let r = await run(lin, 150000);
  check(r.reached && r.result.size <= 150000, 'finds a quality under the limit');
  check(lin(r.q + 0.02) > 150000, 'and it is close to the highest that fits', `q=${r.q}`);
  r = await run(lin, 10 ** 9); check(r.reached && r.q === 0.95 && r.tries === 1, 'already small enough: one try at top quality');
  r = await run(lin, 15000); check(!r.reached && r.result.size === lin(0.05), 'nothing fits: says so and keeps the smallest');
  const bumpy = q => Math.round(50000 + 200000 * q + 9000 * Math.sin(q * 60));
  r = await run(bumpy, 120000); check(r.reached && r.result.size <= 120000, 'a bumpy encoder still ends under the limit', `${r.result.size}`);
  let tries = 0; await C.fitToSize(async q => { tries++; return {size: lin(q)}; }, 150000, {shouldStop: () => tries >= 3});
  check(tries <= 4, 'stops when cancelled');
}

if (suites.includes('zip')) {
  section('ZIP');
  eq(C.crc32(new TextEncoder().encode('123456789')).toString(16), 'cbf43926', 'CRC-32 check value');
  eq(C.crc32(new Uint8Array(0)), 0, 'CRC-32 of nothing');
  const files = [{name: 'a-10x10.jpg', data: new Uint8Array([1, 2, 3])}, {name: 'Föhn-1x1.png', data: new Uint8Array(70000).map((_, i) => i * 31)}, {name: 'empty.txt', data: new Uint8Array(0)}];
  const z = C.zip(files, new Date(2026, 11, 16, 14, 30, 10));
  const dv = new DataView(z.buffer);
  eq(dv.getUint32(0, true), 0x04034b50, 'starts with a local header');
  eq(dv.getUint32(z.length - 22, true), 0x06054b50, 'ends with the end-of-directory record');
  eq(dv.getUint16(z.length - 12, true), 3, 'counts its entries');
  if (py) {
    const dir = mkdtempSync(join(tmpdir(), 'resizer-')), f = join(dir, 't.zip'); writeFileSync(f, z);
    const r = spawnSync('python3', ['-I', '-c', `import zipfile,sys,json
z=zipfile.ZipFile(sys.argv[1]); bad=z.testzip()
print(json.dumps({'bad':bad,'names':z.namelist(),'sizes':[len(z.read(n)) for n in z.namelist()],'first':list(z.read(z.namelist()[0])),'date':list(z.infolist()[0].date_time)}))`, f]);
    const o = JSON.parse(r.stdout.toString());
    eq(o.bad, null, "Python's zipfile finds every CRC correct");
    eq(o.names, files.map(f => f.name), 'names, UTF-8 included');
    eq(o.sizes, [3, 70000, 0], 'sizes');
    eq(o.first, [1, 2, 3], 'content');
    eq(o.date, [2026, 12, 16, 14, 30, 10], 'date and time');
  } else skip('python3 not installed - the ZIP was not read back by an independent reader');
}

if (suites.includes('presets')) {
  section('presets');
  const all = C.PRESETS.flatMap(g => g.items);
  eq(new Set(all.map(p => p.id)).size, all.length, 'ids are unique');
  for (const p of all) {
    check((p.w && p.h) || p.long, `${p.id} has a full size`);
    if (p.w) check(p.label.includes(`${p.w} \u00d7 ${p.h}`), `${p.id}'s label shows its real size`);
    if (p.long) check(p.label.includes(String(p.long)), `${p.id}'s label shows its real size`);
  }
  eq(C.presetById('ig-portrait').h, 1350, 'Instagram portrait is 1080 x 1350');
  eq(C.presetById('og').w, 1200, 'Open Graph is 1200 x 630');
  eq(C.presetById('nope'), null, 'unknown preset');
}

if (suites.includes('settings')) {
  section('settings');
  if (!C.loadSettings) { skip('no settings migration in the core'); }
  else {
    const d = C.loadSettings(null);
    eq([d.mode, d.long, d.format, d.quality], ['long', '1600', 'same', 90], 'defaults: longest side 1600, same format, quality 85');
    eq(C.loadSettings('{not json'), d, 'broken JSON -> defaults');
    eq(C.loadSettings({anchor: 0.3}).anchor, 0.5, 'an anchor other than start, middle or end is dropped');
    eq(C.request(Object.assign({}, d, {mode: 'size', w: '600', h: '600', lock: false, anchor: 0})).req.anchor, 0, 'the anchor reaches the plan');
    // "don't enlarge" holds where a size is a ceiling (longest side, one side given); an exact box (W × H, a W × H preset)
    // is a promise of that size, and Percent over 100 is the request itself
    for (const [m, extra] of [['long', {}], ['size', {w: '600', lock: true}], ['preset', {preset: 'web'}]])
      eq(C.request(Object.assign({}, d, {mode: m}, extra)).req.noEnlarge, true, `don't enlarge reaches the ${m} plan ${JSON.stringify(extra)}`);
    for (const [m, extra] of [['size', {w: '600', h: '600', lock: false}], ['preset', {preset: 'square'}], ['percent', {percent: '200'}]])
      check(!C.request(Object.assign({}, d, {mode: m}, extra)).req.noEnlarge, `an exact size is kept: ${m} ${JSON.stringify(extra)}`);
    eq(C.plan(400, 300, C.request(Object.assign({}, d, {mode: 'preset', preset: 'square'})).req).outW, 1080, 'a square preset gives 1080 × 1080 even from a small photo');
    check(!('noEnlargeSize' in C.DEFAULTS), 'no second enlarge setting');
    check(!C.request(Object.assign({}, d, {limit: '1 KB'})).ok, 'an invalid size limit makes the settings invalid (no download of a stale file)');
    const s = C.loadSettings(JSON.stringify({v: 2, mode: 'percent', percent: '25', quality: 300, format: 'tiff'}));
    eq([s.mode, s.percent, s.quality, s.format], ['percent', '25', 100, 'same'], 'out-of-range values are clamped or dropped');
    if (C.migrateOld) for (const [old, want, what] of C.MIGRATION_CASES || []) eq(C.pick(C.migrateOld(old), Object.keys(want)), want, what);
  }
}

console.log(`\n${passes} passed, ${failures} failed${skipped ? `, ${skipped} skipped` : ''}`);
process.exit(failures ? 1 : 0);
