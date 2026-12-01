#!/usr/bin/env node
// Test suite for tools/pixel_art_animator.html (Pixel Art Animator).
//
// Runs the page's DOM-free <script id="core"> block in Node. The page promises that the GIF and the
// sprite sheet it downloads are the drawing the preview plays: same pixels, same transparency, same
// timing. So the GIFs are decoded by Pillow and by ImageMagick (two readers that share no code with
// the encoder) and compared cell by cell, frame by frame, delay by delay. It also promises drawing
// tools that behave like every pixel editor (Bresenham lines, 4-connected fill, symmetric ellipses),
// a sheet layout an engine can read (Aseprite JSON), and a saved project that comes back exactly.
// Needs python3 with Pillow for `gif`; ImageMagick (`convert`, `identify`) is used when present.
// The `page` suite drives the real page in Chromium at phone and desktop size and needs
// `npx http-server -p 8099`; without a server it is skipped, not passed.
//
//   node test/pixel_art_animator.mjs              # everything
//   node test/pixel_art_animator.mjs gif project  # named suites only
//
// Suites: color, draw, fill, transform, timing, sheet, gif, project, history, page.

import {readFileSync, writeFileSync, mkdtempSync} from 'fs';
import {fileURLToPath} from 'url';
import {dirname, join} from 'path';
import {tmpdir} from 'os';
import {execFileSync} from 'child_process';
import vm from 'vm';

const HERE = dirname(fileURLToPath(import.meta.url));
const PAGE = process.env.PAGE || join(HERE, '..', 'tools', 'pixel_art_animator.html');
const ALL = ['color', 'draw', 'fill', 'transform', 'timing', 'sheet', 'gif', 'project', 'history', 'page'];
const picked = process.argv.slice(2).filter(a => !a.startsWith('--'));
const suites = picked.length ? picked : ALL;

let failures = 0, passes = 0;
const check = (ok, what, detail) => { if (ok) passes++; else { failures++; console.log(`  FAIL  ${what}${detail ? '\n          ' + detail : ''}`); } };
const eq = (got, want, what) => check(JSON.stringify(got) === JSON.stringify(want), what, `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
const throws = (fn, what) => { try { fn(); check(false, what, 'did not throw'); } catch { check(true, what); } };
const section = name => console.log(`\n=== ${name} ===`);

const html = readFileSync(PAGE, 'utf8');
const src = html.match(/<script id="core">([\s\S]*?)<\/script>/)[1];
const ctx = {module: {exports: {}}, Uint8Array, Uint32Array, Uint8ClampedArray, Map, JSON, Math, Number, String, Array, Error};
vm.runInNewContext(src, ctx);
const C = ctx.module.exports;
const TMP = mkdtempSync(join(tmpdir(), 'pixanim-'));
const py = code => execFileSync('python3', ['-c', code], {encoding: 'utf8', maxBuffer: 64 << 20}).trim();
let hasMagick = true; try { execFileSync('identify', ['-version']); } catch { hasMagick = false; }

const R = C.rgba(255, 0, 0), G = C.rgba(0, 255, 0), B = C.rgba(0, 0, 255), K = C.rgba(0, 0, 0), W = C.rgba(255, 255, 255);
const frameOf = (w, h, f) => { const p = new Uint32Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) p[y * w + x] = f(x, y) >>> 0; return p; };
const grid = (px, w) => { const rows = []; for (let i = 0; i < px.length; i += w) rows.push([...px.slice(i, i + w)].map(c => c === 0 ? '.' : c === K ? '#' : c === R ? 'r' : '?').join('')); return rows; };

// Decode a GIF with Pillow: per frame, size, duration, and every pixel as RGBA after compositing
// with the frame's disposal, which is what a viewer shows.
function pillowFrames(file) {
  const out = JSON.parse(py(`
import json
from PIL import Image, ImageSequence
im = Image.open(${JSON.stringify(file)})
out = {'size': im.size, 'loop': im.info.get('loop'), 'frames': []}
for fr in ImageSequence.Iterator(im):
    b = fr.convert('RGBA').tobytes()
    out['frames'].append({'duration': fr.info.get('duration'), 'px': [list(b[i:i + 4]) for i in range(0, len(b), 4)]})
print(json.dumps(out))`));
  out.file = file; return out;
}
// ImageMagick is the strict reader (Pillow forgives LZW code-size slips that browsers may not): the
// same comparison runs through it whenever it is installed.
function magickFrames(file, n, W, H) {
  const raw = execFileSync('convert', [file, 'rgba:-'], {maxBuffer: 256 << 20, stdio: ['ignore', 'pipe', 'pipe']});
  const frames = [];
  for (let f = 0; f < n; f++) { const px = []; for (let i = 0; i < W * H; i++) { const k = (f * W * H + i) * 4; px.push([raw[k], raw[k + 1], raw[k + 2], raw[k + 3]]); } frames.push({px}); }
  return {frames};
}
const expectRGBA = c => C.isClear(c) ? null : [c >>> 24, (c >>> 16) & 255, (c >>> 8) & 255, 255];
function sameAsDrawing(dec, frames, w, h, scale, what) {
  let bad = 0, first = '';
  frames.forEach((f, fi) => {
    const got = dec.frames[fi].px;
    for (let y = 0; y < h * scale; y++) for (let x = 0; x < w * scale; x++) {
      const want = expectRGBA(f[Math.floor(y / scale) * w + Math.floor(x / scale)]), p = got[y * w * scale + x];
      const ok = want ? p[0] === want[0] && p[1] === want[1] && p[2] === want[2] && p[3] === 255 : p[3] === 0;
      if (!ok) { bad++; if (!first) first = `frame ${fi} (${x},${y}): got ${p}, want ${want || 'transparent'}`; }
    }
  });
  check(bad === 0, what, `${bad} pixels differ; first ${first}`);
  if (hasMagick && dec.file && !dec.strict) {
    let m; try { m = magickFrames(dec.file, frames.length, w * scale, h * scale); } catch (e) { check(false, what + ' (ImageMagick)', String(e.stderr || e).slice(0, 200)); return; }
    sameAsDrawing({...m, strict: true}, frames, w, h, scale, what + ' (ImageMagick)');
  }
}

if (suites.includes('color')) {
  section('color');
  eq(C.parseColor('#ff0000'), R, '#rrggbb');
  eq(C.parseColor('  #F00 '), R, '#rgb with spaces and capitals');
  eq(C.parseColor('00ff00'), G, 'no hash');
  eq(C.parseColor('#0000ffcc'), B, '#rrggbbaa keeps the colour, drops alpha');
  eq(C.parseColor('rgb(0, 0, 255)'), B, 'rgb()');
  eq(C.parseColor('rgba(255,0,0,0.5)'), R, 'rgba()');
  eq(C.parseColor('rgb(300,0,0)'), null, 'rgb out of range');
  eq(C.parseColor('#12345'), null, 'five hex digits');
  eq(C.parseColor('red'), null, 'names are not guessed');
  eq(C.parseColor(''), null, 'empty');
  eq(C.parseColor('#ggg'), null, 'not hex');
  eq(C.hex(C.rgba(1, 2, 3)), '#010203', 'hex pads');
  eq(C.isClear(0), true, '0 is transparent');
}

if (suites.includes('draw')) {
  section('draw');
  eq(C.line(0, 0, 3, 0), [[0, 0], [1, 0], [2, 0], [3, 0]], 'horizontal line');
  eq(C.line(0, 0, 3, 3), [[0, 0], [1, 1], [2, 2], [3, 3]], 'diagonal');
  eq(C.line(2, 2, 2, 2), [[2, 2]], 'single point');
  eq(C.line(0, 0, 5, 2), [[0, 0], [1, 0], [2, 1], [3, 1], [4, 2], [5, 2]], 'shallow line, Bresenham');
  const l = C.line(7, 1, -3, 9);
  eq(l[0], [7, 1], 'starts at start'); eq(l[l.length - 1], [-3, 9], 'ends at end');
  check(l.every((p, i) => !i || Math.max(Math.abs(p[0] - l[i - 1][0]), Math.abs(p[1] - l[i - 1][1])) === 1), 'no gaps, no repeats');
  eq(C.line(5, 2, 0, 0).length, C.line(0, 0, 5, 2).length, 'same length both ways');
  eq(C.rect(0, 0, 2, 2, false).length, 8, 'rect outline 3x3');
  eq(C.rect(2, 2, 0, 0, true).length, 9, 'rect filled, corners swapped');
  eq(C.rect(1, 1, 1, 1, false), [[1, 1]], 'rect of one cell');
  const e = C.ellipse(0, 0, 7, 7, true), px = new Uint32Array(64); C.plot(px, 8, 8, e, K);
  const g = grid(px, 8);
  eq(g, g.map(r => [...r].reverse().join('')), 'filled 8x8 ellipse mirrors left-right');
  eq(g, [...g].reverse(), 'filled 8x8 ellipse mirrors top-bottom');
  eq(g[0], '..####..', 'top row of 8x8 circle');
  eq(g[3], '########', 'middle row reaches the box');
  const o = new Uint32Array(64); C.plot(o, 8, 8, C.ellipse(0, 0, 7, 7, false), K);
  eq(grid(o, 8)[3], '#......#', 'outline ellipse is hollow');
  eq(C.ellipse(0, 0, 0, 0, false), [[0, 0]], 'ellipse of one cell');
  const c = new Uint32Array(16);
  eq(C.plot(c, 4, 4, [[-1, 0], [0, 0], [4, 4], [3, 3]], R), 2, 'plot clips to the canvas');
  eq(C.plot(c, 4, 4, [[0, 0]], R), 0, 'plot counts only changes');
  const m = new Uint32Array(16); C.plot(m, 4, 4, [[0, 1]], R, true);
  eq(m[1 * 4 + 3], R, 'mirror paints the opposite column');
}

if (suites.includes('fill')) {
  section('fill');
  const e = new Uint32Array(32 * 32);
  eq(C.fill(e, 32, 32, 5, 5, R), 1024, 'fill on empty canvas paints everything');
  eq(C.fill(e, 32, 32, 5, 5, R), 0, 'fill with the same colour does nothing');
  const d = new Uint32Array(9); d[1] = K; d[3] = K;
  eq(C.fill(d, 3, 3, 0, 0, R), 1, 'diagonal gap is a wall (4-connected)');
  const ring = frameOf(5, 5, (x, y) => (x === 0 || y === 0 || x === 4 || y === 4) ? K : 0);
  eq(C.fill(ring, 5, 5, 2, 2, R), 9, 'fills inside a closed ring only');
  eq(ring[0], K, 'ring untouched');
  eq(C.fill(ring, 5, 5, 9, 9, R), 0, 'outside the canvas does nothing');
  const big = new Uint32Array(256 * 256);
  eq(C.fill(big, 256, 256, 0, 0, B), 65536, '256x256 fill does not overflow the stack');
  const two = frameOf(4, 1, x => x < 2 ? R : G);
  eq(C.replaceAll(two, R, B), 2, 'replace every cell of one colour');
}

if (suites.includes('transform')) {
  section('transform');
  const f = frameOf(3, 2, (x, y) => C.rgba(x, y, 9));
  eq([...C.flipH(f, 3, 2)].map(c => c >>> 24), [2, 1, 0, 2, 1, 0], 'flip horizontally');
  eq([...C.flipV(f, 3, 2)].map(c => (c >>> 16) & 255), [1, 1, 1, 0, 0, 0], 'flip vertically');
  eq([...C.shift(f, 3, 2, 1, 0)].map(c => c >>> 24), [2, 0, 1, 2, 0, 1], 'shift right wraps');
  eq([...C.shift(f, 3, 2, -4, 1)].map(c => c >>> 24), [1, 2, 0, 1, 2, 0], 'shift by more than the width');
  const s = frameOf(4, 4, (x, y) => x === 0 && y === 0 ? R : x === 3 && y === 3 ? B : 0);
  const tl = C.resize(s, 4, 4, 2, 2, 'tl');
  eq([...tl], [R, 0, 0, 0], 'shrink anchored top-left keeps the top-left');
  eq([...C.resize(s, 4, 4, 2, 2, 'br')], [0, 0, 0, B], 'shrink anchored bottom-right');
  const grow = C.resize(s, 4, 4, 6, 6, 'c');
  eq(grow.length, 36, 'grow length'); eq(grow[1 * 6 + 1], R, 'grow centred moves content by 1'); eq(grow[4 * 6 + 4], B, 'and the far corner');
  eq(C.resize(s, 4, 4, 5, 5, 'c')[0], R, 'odd growth rounds the offset down');
  const rgba = new Uint8ClampedArray([255, 0, 0, 255, 0, 255, 0, 127, 0, 0, 255, 128, 9, 9, 9, 0]);
  eq([...C.fromRGBA(rgba, 2, 2)], [R, 0, B, 0], 'alpha below 128 is transparent, else opaque');
  const back = C.toRGBA(new Uint32Array([R, 0]), 2, 1, 2);
  eq([...back.slice(0, 8)], [255, 0, 0, 255, 255, 0, 0, 255], 'upscale copies a cell into a block');
  eq(back[11], 0, 'transparent stays transparent');
  eq(C.colorsUsed([new Uint32Array([0, R, G, R]), new Uint32Array([B, 0])]).map(C.hex), ['#ff0000', '#00ff00', '#0000ff'], 'colours in order of first use');
}

if (suites.includes('timing')) {
  section('timing');
  eq(C.gifDelay(125), 13, '8 fps: 125 ms rounds to 13 cs');
  eq(C.gifDelay(1000 / 12), 8, '12 fps: 83.3 ms -> 8 cs');
  eq(C.gifDelay(1000 / 50), 2, '50 fps is 2 cs, the fastest browsers honour');
  eq(C.gifDelay(5), 2, 'never below 2 cs (browsers show 0 and 1 as 10)');
  eq(C.gifDelay(1000), 100, '1 fps');
  eq(C.frameDelays(8, [1, 2, 1], 3), [130, 260, 130], 'holds multiply the rounded frame length');
  eq(C.frameDelays(12, undefined, 2), [80, 80], 'no holds: every frame one length');
  eq(C.clampHold(0), 1, 'hold at least 1'); eq(C.clampHold(99), 8, 'hold at most 8'); eq(C.clampHold('x'), 1, 'bad hold is 1');
  eq(C.clampFps('12'), 12, 'fps from text'); eq(C.clampFps('7,6'), 8, 'decimal comma'); eq(C.clampFps(0), 1, 'clamped low');
  eq(C.clampFps(500), 50, 'clamped high'); eq(C.clampFps('fast'), null, 'not a number');
}

if (suites.includes('sheet')) {
  section('sheet');
  let L = C.sheetLayout(3, 32, 32, 1, 0, 0);
  eq([L.width, L.height, L.cols, L.rows], [96, 32, 3, 1], '3 frames in one row');
  L = C.sheetLayout(5, 16, 8, 2, 2, 1);
  eq([L.width, L.height, L.cols, L.rows], [2 * 32 + 3, 3 * 16 + 4, 2, 3], '5 frames, 2 columns, scale 2, padding 1');
  eq(L.frames[3], {x: 1 + 32 + 1, y: 1 + 16 + 1, w: 32, h: 16}, 'fourth frame position');
  eq(C.sheetLayout(2, 8, 8, 1, 10, 0).cols, 2, 'columns never exceed the frame count');
  const fr = [frameOf(2, 2, () => R), frameOf(2, 2, (x, y) => x ? 0 : B)];
  const S = C.sheetRGBA(fr, 2, 2, 1, 0, 0);
  eq([...S.data.slice(0, 4)], [255, 0, 0, 255], 'sheet first cell'); eq(S.data[(0 * 4 + 3) * 4 + 3], 0, 'transparent cell stays transparent');
  const J = C.sheetJSON(S.layout, 2, 2, [100, 250], 'a.png');
  eq(J.frames[1].frame, {x: 2, y: 0, w: 2, h: 2}, 'json frame rect'); eq(J.frames[1].duration, 250, 'json duration'); eq(J.meta.size, {w: 4, h: 2}, 'json size');
  eq(J.meta.frameTags, [{name: 'animation', from: 0, to: 1, direction: 'forward'}], 'one tag spans the animation');
  const sheet = new Uint32Array(6 * 2); sheet.fill(R, 0, 2); sheet.fill(R, 6, 8); sheet[2] = G;
  const parts = C.sliceSheet(sheet, 6, 2, 2, 2);
  eq(parts.length, 2, 'empty trailing cells dropped'); eq(parts[1][0], G, 'second cell');
  eq(C.sliceSheet(new Uint32Array(4), 2, 2, 2, 2).length, 1, 'an empty sheet still gives one frame');
}

if (suites.includes('gif')) {
  section('gif');
  // 1. One frame, one pixel, transparent elsewhere, 1x: the old page's scenario, now transparent.
  let w = 32, h = 32, f = new Uint32Array(w * h); f[0] = K;
  let g = C.encodeGIF({w, h, frames: [f], delays: [125]});
  writeFileSync(join(TMP, 'one.gif'), g.bytes);
  let d = pillowFrames(join(TMP, 'one.gif'));
  eq(d.size, [32, 32], 'one pixel: size'); eq(d.frames.length, 1, 'one frame');
  sameAsDrawing(d, [f], w, h, 1, 'one pixel: every cell matches, rest transparent');
  // 2. Three frames, scale 8, transparency, many colours, timing, loop.
  w = 8; h = 6;
  const frames = [0, 1, 2].map(k => frameOf(w, h, (x, y) => (x + y + k) % 4 === 0 ? 0 : C.rgba(x * 30, y * 40, k * 100)));
  g = C.encodeGIF({w, h, frames, delays: [125, 125, 125], scale: 8});
  writeFileSync(join(TMP, 'three.gif'), g.bytes);
  d = pillowFrames(join(TMP, 'three.gif'));
  eq(d.size, [64, 48], 'scale 8: size'); eq(d.loop, 0, 'loops forever');
  eq(d.frames.map(x => x.duration), [130, 130, 130], '8 fps is stored as 13 cs');
  sameAsDrawing(d, frames, w, h, 8, 'three frames at 8x: every pixel, transparency honoured per frame');
  if (hasMagick) {
    const id = execFileSync('identify', ['-format', '%W %H %T %D|', join(TMP, 'three.gif')], {encoding: 'utf8'});
    eq(id, '64 48 13 Background|64 48 13 Background|64 48 13 Background|', 'ImageMagick agrees: size, delay, disposal');
  }
  // 3. Disposal: a pixel opaque in frame 1 and transparent in frame 2 must not show through.
  const a = new Uint32Array(4).fill(R), b = new Uint32Array(4); b[0] = G;
  writeFileSync(join(TMP, 'dispose.gif'), C.encodeGIF({w: 2, h: 2, frames: [a, b], delays: [100, 100]}).bytes);
  d = pillowFrames(join(TMP, 'dispose.gif'));
  eq(d.frames[1].px[3][3], 0, 'transparent cell of frame 2 is transparent, not frame 1 showing through');
  // 4. Flatten onto a background colour.
  writeFileSync(join(TMP, 'flat.gif'), C.encodeGIF({w: 2, h: 2, frames: [b], delays: [100], background: W}).bytes);
  d = pillowFrames(join(TMP, 'flat.gif'));
  eq(d.frames[0].px[1], [255, 255, 255, 255], 'background fills transparent cells'); eq(d.frames[0].px[0], [0, 255, 0, 255], 'drawn cell kept');
  // 5. LZW past 4096 codes (dictionary reset) and code-size growth: noisy 128x128.
  let seed = 7; const rnd = () => (seed = (seed * 1103515245 + 12345) >>> 0) >>> 16;
  const noisy = frameOf(128, 128, () => { const v = rnd() % 200; return v < 20 ? 0 : C.rgba(v, (v * 7) & 255, (v * 13) & 255); });
  g = C.encodeGIF({w: 128, h: 128, frames: [noisy], delays: [100]});
  writeFileSync(join(TMP, 'noisy.gif'), g.bytes);
  sameAsDrawing(pillowFrames(join(TMP, 'noisy.gif')), [noisy], 128, 128, 1, 'noisy 128x128, 181 colours + transparent: lossless');
  // 6. More than 255 colours: reduced, flagged, and every pixel close to the original.
  const many = frameOf(32, 32, (x, y) => C.rgba(x * 8, y * 8, (x * y) & 255));
  g = C.encodeGIF({w: 32, h: 32, frames: [many], delays: [100]});
  check(g.reduced && g.colors === 1024, 'over 256 colours is flagged as reduced', JSON.stringify([g.reduced, g.colors]));
  writeFileSync(join(TMP, 'many.gif'), g.bytes);
  d = pillowFrames(join(TMP, 'many.gif'));
  let worst = 0; d.frames[0].px.forEach((p, i) => { const c = many[i]; worst = Math.max(worst, Math.abs(p[0] - (c >>> 24)), Math.abs(p[1] - ((c >>> 16) & 255)), Math.abs(p[2] - ((c >>> 8) & 255))); });
  check(worst <= 24, 'reduced colours stay within 24 levels', `worst ${worst}`);
  // 7. Exactly 256 opaque colours, no transparency: no reduction.
  const c256 = frameOf(16, 16, (x, y) => C.rgba(x * 16, y * 16, 50));
  g = C.encodeGIF({w: 16, h: 16, frames: [c256], delays: [100]});
  check(!g.reduced, '256 opaque colours fit');
  writeFileSync(join(TMP, 'c256.gif'), g.bytes);
  sameAsDrawing(pillowFrames(join(TMP, 'c256.gif')), [c256], 16, 16, 1, '256 colours: lossless');
  // 8. A wholly transparent frame and a single-colour 1x1 GIF.
  writeFileSync(join(TMP, 'blank.gif'), C.encodeGIF({w: 3, h: 3, frames: [new Uint32Array(9)], delays: [100]}).bytes);
  sameAsDrawing(pillowFrames(join(TMP, 'blank.gif')), [new Uint32Array(9)], 3, 3, 1, 'all-transparent frame');
  writeFileSync(join(TMP, 'dot.gif'), C.encodeGIF({w: 1, h: 1, frames: [new Uint32Array([R])], delays: [100]}).bytes);
  sameAsDrawing(pillowFrames(join(TMP, 'dot.gif')), [new Uint32Array([R])], 1, 1, 1, '1x1 single colour');
  // 9. Per-frame delays.
  writeFileSync(join(TMP, 'delays.gif'), C.encodeGIF({w: 1, h: 1, frames: [new Uint32Array([R]), new Uint32Array([G])], delays: [500, 40]}).bytes);
  eq(pillowFrames(join(TMP, 'delays.gif')).frames.map(x => x.duration), [500, 40], 'per-frame delays');
  let prog = []; C.encodeGIF({w: 1, h: 1, frames: [a.subarray(0, 1), a.subarray(0, 1)], delays: [100], onProgress: (i, n) => prog.push(`${i}/${n}`)});
  eq(prog, ['1/2', '2/2'], 'progress reported per frame');
}

if (suites.includes('project')) {
  section('project');
  const w = 5, h = 4;
  const frames = [frameOf(w, h, (x, y) => x === y ? R : 0), frameOf(w, h, () => G), new Uint32Array(w * h)];
  const p = {w, h, fps: 12, frames, palette: [R, G, B], holds: [1, 3, 1]};
  const s = JSON.stringify(C.serialize(p));
  const q = C.deserialize(s);
  eq([q.w, q.h, q.fps], [5, 4, 12], 'size and fps survive');
  eq(q.frames.map(f => [...f]), frames.map(f => [...f]), 'every pixel of every frame survives');
  eq(q.palette, [R, G, B], 'palette survives'); eq(q.holds, [1, 3, 1], 'holds survive');
  eq(C.serialize(p).frames[0].hold, undefined, 'a hold of 1 is not written');
  eq(C.serialize(p).frames[1].px, '2*20', 'run-length encoding is compact');
  throws(() => C.deserialize('{"format":"x"}'), 'other JSON refused');
  throws(() => C.deserialize('not json'), 'not JSON refused');
  throws(() => C.deserialize({format: 'gptgames-pixel-animation', w: 999, h: 4, frames: [{px: ''}]}), 'oversized refused');
  throws(() => C.deserialize({format: 'gptgames-pixel-animation', w: 2, h: 2, colors: ['#f00'], frames: [{px: '5'}]}), 'index past the colours refused');
  throws(() => C.deserialize({format: 'gptgames-pixel-animation', w: 2, h: 2, frames: []}), 'no frames refused');
  const short = C.deserialize({format: 'gptgames-pixel-animation', w: 2, h: 2, colors: ['#ff0000'], frames: [{px: '1'}]});
  eq([...short.frames[0]], [R, 0, 0, 0], 'short frame data is padded with transparency');
  eq(C.deserialize({format: 'gptgames-pixel-animation', w: 1, h: 1, fps: 'x', frames: [{px: '0'}]}).fps, 8, 'bad fps falls back to 8');
  // 64x64 x 50 frames of noise stays under localStorage's 5 MB.
  let seed = 3; const rnd = () => (seed = (seed * 1103515245 + 12345) >>> 0) >>> 16;
  const heavy = {w: 64, h: 64, fps: 8, frames: Array.from({length: 50}, () => frameOf(64, 64, () => C.rgba(rnd() % 16 * 16, 0, 0)))};
  const len = JSON.stringify(C.serialize(heavy)).length;
  check(len < 2.5e6, '64x64x50 noisy frames serialise under 2.5 MB of text', `${len}`);
}

if (suites.includes('history')) {
  section('history');
  const H = new C.History(3);
  eq(H.canUndo, false, 'starts empty');
  H.push('a'); H.push('b');
  eq(H.undo('c'), 'b', 'undo returns the last state'); eq(H.redo('b'), 'c', 'redo returns what undo replaced');
  H.push('d'); H.push('e'); H.push('f');
  eq(H.past.length, 3, 'capped at its limit');
  H.undo('g'); H.push('h'); eq(H.canRedo, false, 'a new action drops the redo branch');
  eq(new C.History().undo('x'), null, 'undo with nothing to undo');
}

if (suites.includes('page')) {
  section('page');
  const URL = 'http://localhost:8099/tools/pixel_art_animator.html';
  let up = false; try { up = (await fetch(URL)).ok; } catch {}
  let pw = null; try { pw = (await import('module')).createRequire(import.meta.url)('playwright'); } catch {}
  if (!up || !pw) console.log(`  SKIPPED  ${!up ? 'no server on :8099' : 'playwright not installed'}`);
  else await pageSuite(pw, URL);
}
async function pageSuite({chromium, devices}, URL) {
  const b = await chromium.launch();
  const ctx = await b.newContext({viewport: {width: 1280, height: 800}, acceptDownloads: true});
  const p = await ctx.newPage(), errs = [], outside = [];
  p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && errs.push(m.text()));
  p.on('request', r => { const u = r.url(); if (!u.startsWith('http://localhost') && !u.startsWith('blob:') && !u.startsWith('data:')) outside.push(u); });
  await p.goto(URL); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(300);
  const st = () => p.evaluate(() => { const d = window.__pixel.doc; return [d.w, d.h, d.frames.length, window.__pixel.cur]; });
  eq(await st(), [32, 32, 6, 0], 'arrives with the 6-frame example');
  await p.click('#fileBtn'); await p.click('[data-act=new]'); await p.click('#presets button:nth-child(2)'); await p.click('#sizeNew');
  eq(await st(), [16, 16, 1, 0], 'New animation 16x16');
  const m = await p.evaluate(() => { const r = document.getElementById('view').getBoundingClientRect(); return {l: r.left, t: r.top, w: r.width, h: r.height}; });
  const c = Math.floor(Math.min((m.w - 24) / 16, (m.h - 24) / 16)), ox = Math.round((m.w - 16 * c) / 2), oy = Math.round((m.h - 16 * c) / 2);
  const at = (x, y) => [m.l + ox + x * c + c / 2, m.t + oy + y * c + c / 2];
  const px = (f = 0) => p.evaluate(f => [...window.__pixel.doc.frames[f]], f);
  await p.click('.sw[title="#000000"]');
  await p.mouse.move(...at(1, 1)); await p.mouse.down(); await p.mouse.move(...at(10, 1), {steps: 1}); await p.mouse.up();
  eq((await px()).slice(16, 32).map(v => v ? 1 : 0).join(''), '0111111111100000', 'a fast stroke leaves no gaps');
  await p.keyboard.press('Control+z'); eq((await px()).some(v => v), false, 'undo');
  await p.keyboard.press('Control+Shift+z'); eq((await px()).filter(v => v).length, 10, 'redo');
  await p.click('.sw[title="#ff6b6b"]'); await p.keyboard.press('u');
  await p.mouse.move(...at(2, 4)); await p.mouse.down(); await p.mouse.move(...at(6, 8), {steps: 4}); await p.mouse.up();
  const RED = C.parseColor('#ff6b6b');
  eq((await px()).filter(v => v === RED).length, 16, 'rectangle outline 5x5');
  await p.keyboard.press('d'); await p.keyboard.press('b'); await p.mouse.click(...at(15, 15));
  eq(await st(), [16, 16, 2, 1], 'duplicate, then draw on the copy');
  // The GIF is the drawing: decode it and compare with the frames the page holds.
  const frames = await p.evaluate(() => window.__pixel.doc.frames.map(f => [...f]));
  const [dl] = await Promise.all([p.waitForEvent('download'), p.click('#dlGif')]);
  const gp = join(TMP, 'page.gif'); await dl.saveAs(gp);
  eq(dl.suggestedFilename(), 'pixel-animation-16x16.gif', 'GIF file name');
  const dec = pillowFrames(gp);
  eq(dec.size, [256, 256], 'GIF is upscaled to 256 px by default'); eq(dec.frames.map(f => f.duration), [130, 130], 'GIF timing is what the page says');
  sameAsDrawing(dec, frames.map(f => Uint32Array.from(f)), 16, 16, 16, 'downloaded GIF equals the frames, pixel for pixel');
  // Sprite sheet + JSON from the More dialog.
  await p.click('#expBtn'); await p.click('#fmt [data-f=sheet]'); await p.click('#scaleSeg button:nth-child(2)'); await p.check('#jsonIn');
  const dls = []; p.on('download', d => dls.push(d)); await p.click('#expGo'); await p.waitForTimeout(800);
  eq(dls.map(d => d.suggestedFilename()), ['pixel-animation-16x16-sheet.png', 'pixel-animation-16x16-sheet.json'], 'sheet and its JSON');
  // Reload restores the work; undo across a resize is exact.
  await p.waitForTimeout(700); await p.reload(); await p.waitForTimeout(400);
  eq(await st(), [16, 16, 2, 1], 'reload restores the work where it was');
  const before = (await px(1)).join();
  await p.click('#sizeBtn'); await p.fill('#wIn', '8'); await p.fill('#hIn', '8'); await p.click('#sizeOk');
  eq((await st())[0], 8, 'resize'); await p.click('#undo');
  check((await px(1)).join() === before && (await st())[0] === 16, 'undo across a resize gives back every pixel');
  // Select and move by three cells moves exactly three (the old page accelerated).
  await p.keyboard.press('ArrowLeft'); await p.keyboard.press('s');
  await p.mouse.move(...at(2, 4)); await p.mouse.down(); await p.mouse.move(...at(6, 8), {steps: 3}); await p.mouse.up();
  await p.mouse.move(...at(4, 6)); await p.mouse.down(); for (const x of [5, 6, 7]) await p.mouse.move(...at(x, 6), {steps: 1}); await p.mouse.up();
  await p.keyboard.press('Escape');
  const xs = (await px()).map((v, i) => v === RED ? i % 16 : -1).filter(x => x >= 0);
  eq([Math.min(...xs), Math.max(...xs), xs.length], [5, 9, 16], 'moving a selection by 3 cells moves it 3');
  // A strip of square frames from an asset pack is cut into frames.
  const strip = join(TMP, 'strip.png');
  py(`from PIL import Image\nim=Image.new('RGBA',(72,24),(0,0,0,0))\nfor i in range(3):\n  [im.putpixel((i*24+4+i,10),(9,99,199,255))]\nim.save(${JSON.stringify(strip)})`);
  await p.setInputFiles('#fileIn', strip); await p.waitForTimeout(300);
  eq(await st(), [24, 24, 3, 0], 'a 72x24 strip opens as three 24x24 frames');
  await p.setInputFiles('#fileIn', join(HERE, 'pixel_art_animator.mjs')); await p.waitForTimeout(200);
  check((await p.textContent('#statusT')).startsWith('Can’t open that file'), 'a non-image is refused in plain words');
  eq(errs, [], 'no console errors'); eq(outside, [], 'no request leaves the page');
  // Phone: everything on one screen, touch draws.
  const ph = await b.newContext({...devices['iPhone 13']}), q = await ph.newPage(); await q.goto(URL); await q.waitForTimeout(300);
  const fold = await q.evaluate(() => ['view', 'dlGif', 'tools', 'strip', 'pal'].map(id => { const r = document.getElementById(id).getBoundingClientRect(); return r.bottom <= innerHeight && r.height > 0; }));
  eq(fold, [true, true, true, true, true], 'phone: canvas, tools, palette, frames and Download fit without scrolling');
  await ph.close(); await b.close();
}

console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
