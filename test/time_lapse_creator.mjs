#!/usr/bin/env node
// Test suite for tools/time_lapse_creator.html (Time Lapse Creator).
//
// The page promises an MP4 that is exactly the clip it previews: the photos in the order they were taken (or by
// name, IMG_2 before IMG_10), every frame shown for 1/fps, a video sampled every speed/fps seconds, flicker evened
// out without flattening a sunset, and a file any phone plays. The logic lives in the page's DOM-free
// <script id="core"> block, which this suite runs in Node's vm. What checks each promise:
//   parse    numbers, speed-ups, fps, intervals and trim times as people type them: units, stray spaces, a decimal
//            comma, a thousands comma, × or x, m:ss, zero, negative, empty, junk, out of range
//   order    natural name order against hand-sorted lists; EXIF DateTimeOriginal (+ sub-seconds) read from
//            hand-built JPEG headers in both byte orders, DateTime as fallback, junk and truncation tolerated;
//            capture time ordering across a counter roll-over (IMG_9999 → IMG_0001)
//   frame    output sizes (shape kept, short side capped, never enlarged, even sides), fit and fill rectangles,
//            the video sampling plan, 90 kHz frame timing with no drift over 100 000 frames
//   codec    H.264 levels against ITU-T H.264 Table A-1 for the sizes people make; bitrates
//   flicker  gains flatten alternating exposure, keep a slow ramp (sunset) and ignore one outlier frame
//   mp4      box layout of the muxer (ftyp, moov before mdat, sample tables, chunk offset pointing at the data,
//            ctts and edit list only when frames were reordered)
//   page     (Chromium + `npx http-server -p 8099` + ffmpeg) the real page: the example plays and encodes to a
//            6.000 s, 144-frame H.264 MP4; 24 shuffled numbered photos come out in order, one frame each, with a
//            non-image skipped; photos named against their EXIF time follow the time; deflicker evens out
//            alternating exposure in the file itself; a 10 s brightness-ramp video at 4× and 10 fps gives 25 frames
//            showing t = 0, 0.4, 0.8 … s; trim; bad input shows its error next to the field; no console errors;
//            no request leaves the site
//
// No browser for anything but `page`, which is skipped when Chromium, the server or ffmpeg is missing.
//
//   npm run test:timelapse                         # or: node test/time_lapse_creator.mjs
//   node test/time_lapse_creator.mjs parse order   # named suites only

import {readFileSync, writeFileSync, mkdtempSync, rmSync} from 'fs';
import {fileURLToPath} from 'url';
import {dirname, join} from 'path';
import {tmpdir} from 'os';
import {createRequire} from 'module';
import {execFileSync} from 'child_process';
import vm from 'vm';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
const ALL = ['parse', 'order', 'frame', 'codec', 'flicker', 'mp4', 'page'];
const picked = process.argv.slice(2).filter(a => !a.startsWith('--'));
const suites = picked.length ? picked : ALL;
const URL_PAGE = 'http://localhost:8099/tools/time_lapse_creator.html';

let failures = 0, passes = 0;
const check = (ok, what, detail) => { if (ok) passes++; else { failures++; console.log(`  FAIL  ${what}${detail !== undefined ? '\n          ' + detail : ''}`); } };
const J = v => JSON.stringify(v);
const eq = (got, want, what) => check(J(got) === J(want), what, `got ${J(got)}, want ${J(want)}`);
const near = (got, want, tol, what) => check(Math.abs(got - want) <= tol, what, `got ${got}, want ${want} ± ${tol}`);

const html = readFileSync(join(ROOT, 'tools', 'time_lapse_creator.html'), 'utf8');
const core = html.match(/<script id="core">([\s\S]*?)<\/script>/)[1];
const sandbox = {module: {exports: {}}, Intl, TextEncoder, Uint8Array, Math, Number, String, Array, JSON, Date};
vm.runInNewContext(core, sandbox);
const TL = sandbox.module.exports;

// ---------- hand-built EXIF ----------
function tiff({le = true, original, sub, datetime, junkTag = false}) {
  // IFD0: [DateTime], ExifIFD pointer; Exif IFD: DateTimeOriginal, SubSecTimeOriginal
  const w16 = v => (le ? [v & 255, v >> 8] : [v >> 8, v & 255]);
  const w32 = v => (le ? [v & 255, (v >> 8) & 255, (v >> 16) & 255, v >>> 24] : [v >>> 24, (v >> 16) & 255, (v >> 8) & 255, v & 255]);
  const ascii = s => [...s].map(c => c.charCodeAt(0)).concat([0]);
  const ifd0 = [], exif = [], data = [];
  const ifd0Count = 1 + (datetime ? 1 : 0) + (junkTag ? 1 : 0);
  const ifd0Off = 8, ifd0Len = 2 + ifd0Count * 12 + 4;
  const exifCount = (original ? 1 : 0) + (sub ? 1 : 0);
  const exifOff = ifd0Off + ifd0Len, exifLen = 2 + exifCount * 12 + 4;
  let dataOff = exifOff + exifLen;
  const put = bytes => { const at = dataOff + data.length; data.push(...bytes); return at; };
  const entry = (list, tag, type, count, valueBytes) => list.push(...w16(tag), ...w16(type), ...w32(count), ...valueBytes);
  if (junkTag) entry(ifd0, 0x010f, 2, 4, ascii('ACM').slice(0, 4));
  if (datetime) { const b = ascii(datetime); entry(ifd0, 0x0132, 2, b.length, w32(put(b))); }
  entry(ifd0, 0x8769, 4, 1, w32(exifOff));
  if (original) { const b = ascii(original); entry(exif, 0x9003, 2, b.length, w32(put(b))); }
  if (sub) { const b = ascii(sub); entry(exif, 0x9291, 2, b.length, b.length <= 4 ? b.concat([0, 0, 0, 0]).slice(0, 4) : w32(put(b))); }
  return [...(le ? [0x49, 0x49] : [0x4d, 0x4d]), ...w16(42), ...w32(ifd0Off),
    ...w16(ifd0Count), ...ifd0, ...w32(0), ...w16(exifCount), ...exif, ...w32(0), ...data];
}
function jpegWithExif(opts, rest = [0xff, 0xd9]) {
  const t = tiff(opts);
  const app1 = [0x45, 0x78, 0x69, 0x66, 0, 0, ...t];
  const len = app1.length + 2;
  // an APP0 first, as cameras write it
  const app0 = [0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0];
  return new Uint8Array([0xff, 0xd8, ...app0, 0xff, 0xe1, len >> 8, len & 255, ...app1, ...rest]);
}
function spliceExif(jpeg, opts) {
  const head = jpegWithExif(opts, []);
  const out = new Uint8Array(head.length + jpeg.length - 2);
  out.set(head, 0); out.set(jpeg.subarray(2), head.length);
  return out;
}

// ---------- suites ----------
function parse() {
  const n = TL.parseNumber;
  eq(n('24'), 24, 'plain'); eq(n(' 24 fps '), 24, 'units and spaces'); eq(n('2,5'), 2.5, 'decimal comma');
  eq(n('1,000'), 1000, 'thousands comma'); eq(n('12,500'), 12500, 'thousands comma 2'); eq(n('0,500'), 0.5, 'leading zero comma is decimal');
  eq(n('1.234,5'), 1234.5, 'German thousands'); eq(n('1,234.5'), 1234.5, 'English thousands'); eq(n('−3'), -3, 'minus sign');
  eq(n('２４'), 24, 'full-width digits'); check(Number.isNaN(n('')), 'empty is NaN'); check(Number.isNaN(n('abc')), 'junk is NaN');
  check(Number.isNaN(n('1.2.3')), '1.2.3 is NaN'); eq(n(24), 24, 'number passes'); check(Number.isNaN(n(Infinity)), 'Infinity');

  const sp = s => TL.parseSpeed(s);
  for (const [s, v] of [['16', 16], ['16x', 16], ['16×', 16], ['x16', 16], [' 8 X ', 8], ['2,5x', 2.5], ['12 times', 12], ['1', 1], ['10000', 10000], ['1,000×', 1000]])
    eq(sp(s).value, v, `speed ${J(s)}`);
  for (const s of ['', '   ', '0', '-4', '0.5', 'fast', '10001', '4 fps'])
    check(!sp(s).ok && sp(s).error.length > 5, `speed ${J(s)} refused with a reason`, J(sp(s)));
  check(/slow/.test(sp('0.5').error), 'below 1× says it would slow down');

  const fp = s => TL.parseFps(s);
  eq(fp('24').value, 24, 'fps 24'); eq(fp('23,976').value, 23.976, 'fps 23,976'); eq(fp('30 fps').value, 30, 'fps unit');
  eq(fp('60').value, 60, 'fps 60 boundary'); eq(fp('1').value, 1, 'fps 1 boundary');
  for (const s of ['', '0', '61', '-24', 'x']) check(!fp(s).ok, `fps ${J(s)} refused`);

  const d = TL.parseDuration;
  for (const [s, v] of [['5', 5], ['5 s', 5], ['5s', 5], ['0,5 s', 0.5], ['500 ms', 0.5], ['2 min', 120], ['2m30s', 150], ['2 min 30 s', 150],
    ['1:30', 90], ['1:02:03', 3723], ['1 h', 3600], ['1,5', 1.5], ['  10  sec ', 10], ['0:00.5', 0.5], ['1:30,5', 90.5]])
    near(d(s), v, 1e-9, `duration ${J(s)}`);
  for (const s of ['', 'soon', '1:75', '5 parsecs', '5 s x', '-5', ':30']) check(Number.isNaN(d(s)), `duration ${J(s)} is NaN`, d(s));

  const iv = TL.parseInterval;
  eq(iv('5 s').value, 5, 'interval 5 s'); eq(iv('0,2').value, 0.2, 'interval minimum'); eq(iv('1 h').value, 3600, 'interval maximum');
  for (const s of ['', '0.1 s', '2 h', '0', 'often']) check(!iv(s).ok && iv(s).error, `interval ${J(s)} refused`);

  eq(TL.lengthToFps(60, '3 s').value, 20, '60 photos in 3 s: 20 fps');
  eq(TL.lengthToFps(144, '0:06').value, 24, '144 frames in 0:06: 24 fps');
  eq(TL.lengthToFps(100, '7').value, 14.286, 'fps rounded to 3 decimals');
  check(!TL.lengthToFps(60, '0,5 s').ok && /1\.0/.test(TL.lengthToFps(60, '0,5 s').error), 'too short names the shortest length', TL.lengthToFps(60, '0,5 s').error);
  check(!TL.lengthToFps(9, '20 s').ok && /0:09/.test(TL.lengthToFps(9, '20 s').error), 'too long names the longest length', TL.lengthToFps(9, '20 s').error);
  for (const s of ['', '0', 'abc', '-3 s']) check(!TL.lengthToFps(60, s).ok, `length ${J(s)} refused`);
  eq(TL.lengthToSpeed(50, '5 s').value, 10, '50 s of video in 5 s: 10×');
  eq(TL.lengthToSpeed(3600, '1 min').value, 60, 'an hour into a minute: 60×');
  check(!TL.lengthToSpeed(50, '1 min').ok && /at most/.test(TL.lengthToSpeed(50, '1 min').error), 'longer than the video is refused with the reason');
  const t = (s, dur = 600) => TL.parseTime(s, dur, -1);
  const B = (str, at = 0, len = 64) => { const a = new Uint8Array(len); for (let i = 0; i < str.length; i++) a[at + i] = str.charCodeAt(i); return a; };
  const mp4 = (codec, inTail) => { const h = B('\0\0\0\x18ftypqt  ', 0, 256); if (!inTail) h.set(B(codec, 0, 4), 100); return [h, inTail ? B(codec, 10) : null]; };
  eq(TL.sniffVideo(...mp4('hvc1')), 'hevc', 'iPhone HEVC .mov'); eq(TL.sniffVideo(...mp4('hev1', true)), 'hevc', 'HEVC named in a moov at the end');
  eq(TL.sniffVideo(...mp4('av01')), 'av1', 'AV1 MP4'); eq(TL.sniffVideo(...mp4('avc1')), 'h264', 'H.264 MP4');
  eq(TL.sniffVideo(new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0, 0])), 'webm', 'WebM');
  eq(TL.sniffVideo(B('not a video at all')), 'unknown', 'text with a video name'); eq(TL.sniffVideo(new Uint8Array(0)), 'unknown', 'empty file');
  eq(t('').value, -1, 'empty trim is the default'); eq(t('1:20').value, 80, 'trim 1:20'); eq(t('80 s').value, 80, 'trim 80 s');
  eq(t('10:00').value, 600, 'trim at the end'); check(!t('10:01').ok && /10:00/.test(t('10:01').error), 'trim past the end names the length', J(t('10:01')));
  check(!t('abc').ok, 'trim junk refused');
}

function order() {
  const names = ['IMG_10.jpg', 'img_2.JPG', 'IMG_1.jpg', 'IMG_0003.jpg', 'IMG_20.jpg', 'IMG_100.jpg', 'a.jpg', 'IMG_2.jpg'];
  const sorted = names.slice().sort(TL.naturalCompare);
  eq(sorted, ['a.jpg', 'IMG_1.jpg', 'IMG_2.jpg', 'img_2.JPG', 'IMG_0003.jpg', 'IMG_10.jpg', 'IMG_20.jpg', 'IMG_100.jpg'], 'natural order, case-insensitive, total');
  eq(['frame-9.png', 'frame-10.png', 'frame-09.png'].sort(TL.naturalCompare), ['frame-09.png', 'frame-9.png', 'frame-10.png'], 'leading zeros tie-break');
  eq(['G0012345.JPG', 'G0012346.JPG', 'G0012344.JPG'].sort(TL.naturalCompare), ['G0012344.JPG', 'G0012345.JPG', 'G0012346.JPG'], 'GoPro names');
  eq(['20241201_235959.jpg', '20241202_000001.jpg'].sort(TL.naturalCompare), ['20241201_235959.jpg', '20241202_000001.jpg'], 'phone date names');

  const ex = o => TL.exifDate(jpegWithExif(o));
  eq(ex({original: '2024:06:01 19:42:07'}), '2024-06-01T19:42:07.000', 'DateTimeOriginal, little-endian');
  eq(ex({le: false, original: '2024:06:01 19:42:07'}), '2024-06-01T19:42:07.000', 'DateTimeOriginal, big-endian');
  eq(ex({original: '2024:06:01 19:42:07', sub: '45'}), '2024-06-01T19:42:07.450', 'sub-seconds (inline value)');
  eq(ex({le: false, original: '2024:06:01 19:42:07', sub: '123456'}), '2024-06-01T19:42:07.123', 'sub-seconds (offset value)');
  eq(ex({datetime: '2023:01:02 03:04:05'}), '2023-01-02T03:04:05.000', 'DateTime when no DateTimeOriginal');
  eq(ex({datetime: '2023:01:02 03:04:05', original: '2024:06:01 19:42:07', junkTag: true}), '2024-06-01T19:42:07.000', 'DateTimeOriginal wins');
  eq(ex({original: '0000:00:00 00:00:00'}), null, 'zero date is no date');
  eq(ex({original: '    :  :     :  :  '}), null, 'blank date is no date');
  eq(TL.exifDate(new Uint8Array([0xff, 0xd8, 0xff, 0xd9])), null, 'JPEG without EXIF');
  eq(TL.exifDate(new Uint8Array([0x89, 0x50, 0x4e, 0x47])), null, 'PNG');
  eq(TL.exifDate(new Uint8Array(0)), null, 'empty');
  const full = jpegWithExif({original: '2024:06:01 19:42:07'});
  for (const cut of [3, 10, 20, 40, 60, full.length - 30]) {
    let r; try { r = TL.exifDate(full.subarray(0, cut)); } catch (e) { r = 'threw ' + e.message; }
    check(r === null || r === '2024-06-01T19:42:07.000', `truncated at ${cut} bytes does not throw`, r);
  }
  // random garbage never throws
  let threw = 0; for (let i = 0; i < 2000; i++) { const a = new Uint8Array(64 + (i % 200)); for (let j = 0; j < a.length; j++) a[j] = (i * 7919 + j * 104729) % 256; a[0] = 0xff; a[1] = 0xd8; a[2] = 0xff; a[3] = 0xe1; try { TL.exifDate(a); } catch (e) { threw++; } }
  eq(threw, 0, '2000 garbage headers never throw');

  // capture time across a counter roll-over
  const list = [
    {name: 'IMG_0001.JPG', taken: '2024-06-01T20:00:10.000'}, {name: 'IMG_9998.JPG', taken: '2024-06-01T19:59:50.000'},
    {name: 'IMG_0002.JPG', taken: '2024-06-01T20:00:20.000'}, {name: 'IMG_9999.JPG', taken: '2024-06-01T20:00:00.000'}];
  eq(TL.orderFrames(list, 'date').map(i => list[i].name), ['IMG_9998.JPG', 'IMG_9999.JPG', 'IMG_0001.JPG', 'IMG_0002.JPG'], 'time order across IMG_9999 → IMG_0001');
  eq(TL.orderFrames(list, 'name').map(i => list[i].name), ['IMG_0001.JPG', 'IMG_0002.JPG', 'IMG_9998.JPG', 'IMG_9999.JPG'], 'name order');
  const burst = [{name: 'b.jpg', taken: '2024-06-01T20:00:00.500'}, {name: 'a.jpg', taken: '2024-06-01T20:00:00.500'}, {name: 'c.jpg', taken: '2024-06-01T20:00:00.100'}];
  eq(TL.orderFrames(burst, 'date').map(i => burst[i].name), ['c.jpg', 'a.jpg', 'b.jpg'], 'same second: sub-seconds, then name');
  const nodate = [{name: 'x2.jpg', modified: Date.UTC(2024, 0, 2)}, {name: 'x1.jpg', modified: Date.UTC(2024, 0, 3)}];
  eq(TL.orderFrames(nodate, 'date').map(i => nodate[i].name), ['x2.jpg', 'x1.jpg'], 'no EXIF: file date');

  eq(TL.classify({name: 'a.HEIC', type: ''}), 'image', 'HEIC without a type is an image');
  eq(TL.classify({name: 'clip.MOV', type: 'video/quicktime'}), 'video', 'MOV is a video');
  eq(TL.classify({name: 'notes.txt', type: 'text/plain'}), 'other', 'text is other');
  eq(TL.classify({name: '.DS_Store', type: ''}), 'other', '.DS_Store is other');
}

function frame() {
  const os = (w, h, c) => { const r = TL.outputSize(w, h, c); return `${r.w}x${r.h}`; };
  eq(os(4032, 3024, 1080), '1440x1080', '12 MP 4:3 photo at 1080');
  eq(os(3024, 4032, 1080), '1080x1440', 'portrait photo at 1080');
  eq(os(1920, 1080, 1080), '1920x1080', '1080p stays');
  eq(os(1920, 1080, 2160), '1920x1080', 'never enlarged');
  eq(os(3840, 2160, 720), '1280x720', '4K to 720');
  eq(os(6000, 4000, 2160), '3240x2160', '3:2 at 4K');
  eq(os(1366, 768, 720), '1280x720', '1366×768 at 720, even sides');
  eq(os(641, 481, 720), '642x482', 'odd sizes become even');
  eq(os(1, 1, 720), '2x2', 'tiny');
  eq(os(12000, 1000, 1080), '3840x320', 'panorama: long side at most twice 16:9');
  eq(os(20000, 5000, 2160), '5760x1440', 'big panorama: no more pixels than 4K');
  eq(os(0, 100, 720), '0x0', 'no source');
  for (let i = 0; i < 2000; i++) {
    const w = 50 + (i * 7919) % 8000, h = 50 + (i * 104729) % 6000, c = [720, 1080, 2160][i % 3];
    const r = TL.outputSize(w, h, c);
    if (r.w % 2 || r.h % 2 || Math.min(r.w, r.h) > Math.max(c, Math.min(w, h) + 1) || Math.abs(r.w / r.h - w / h) / (w / h) > 0.03 && Math.max(w, h) / Math.min(w, h) < 3.2) { check(false, `outputSize(${w}, ${h}, ${c})`, J(r)); break; }
  }
  passes++;

  const fr = (a, b, c, d, m) => { const r = TL.fitRect(a, b, c, d, m); return [r.x, r.y, r.w, r.h].map(v => Math.round(v * 100) / 100); };
  eq(fr(4000, 3000, 1920, 1080, 'fill'), [0, -180, 1920, 1440], '4:3 filling 16:9 crops top and bottom');
  eq(fr(4000, 3000, 1920, 1080, 'fit'), [240, 0, 1440, 1080], '4:3 fitting 16:9 gets side bars');
  eq(fr(1080, 1920, 1920, 1080, 'fit'), [656.25, 0, 607.5, 1080], 'portrait fitted');
  eq(fr(1920, 1080, 1920, 1080, 'fill'), [0, 0, 1920, 1080], 'same shape untouched');

  const p = TL.videoPlan(0, 10, 4, 10);
  eq([p.count, p.step, p.duration], [25, 0.4, 2.5], '10 s at 4× and 10 fps');
  eq([0, 1, 2, 24].map(k => Math.round(p.time(k) * 1000) / 1000), [0, 0.4, 0.8, 9.6], 'sample times');
  eq(TL.videoPlan(0, 600, 16, 24).count, 900, '10 min at 16× and 24 fps: 900 frames, 37.5 s');
  eq(TL.videoPlan(0, 1, 64, 24).count, 1, 'a short clip at a high speed still gives one frame');
  eq(TL.videoPlan(5, 5, 4, 24).count, 0, 'empty trim: no frames');
  eq(TL.videoPlan(60, 120, 8, 30).time(0), 60, 'trim start');
  eq(TL.videoPlan(0, 3, 0.1 * 30, 30).count, 30, 'step of exactly 0.1 s: no lost frame to rounding');
  eq(TL.videoPlan(0, 86400, 1440, 24).count, 1440, 'a day at 1440×: one minute');

  // timing on the 90 kHz clock: exact for whole fps, no drift for 23.976
  for (const fps of [12, 15, 24, 25, 30, 60]) eq(TL.frameDur(0, fps) * fps, 90000, `${fps} fps frame length`);
  let sum = 0; for (let k = 0; k < 100000; k++) sum += TL.frameDur(k, 23.976);
  eq(sum, Math.round(100000 * 90000 / 23.976), '100 000 frames at 23.976 fps: total exact, no drift');
  eq(TL.frameUs(24, 24), 1e6, 'microsecond timestamps');

  eq(TL.formatClock(0), '0:00.0', 'clock 0'); eq(TL.formatClock(17.24), '0:17.2', 'clock 17.24'); eq(TL.formatClock(59.96), '1:00.0', 'clock rounds up a minute');
  eq(TL.formatClock(3723), '1:02:03', 'clock hours'); eq(TL.formatClock(-1), '0:00.0', 'clock negative'); eq(TL.formatClock(NaN), '0:00.0', 'clock NaN');
  eq(TL.formatBytes(4.5e6), '4.5 MB', 'bytes MB'); eq(TL.formatBytes(23.4e6), '23 MB', 'bytes MB large'); eq(TL.formatBytes(1.2e9), '1.20 GB', 'bytes GB');
  eq(TL.formatSpeed(16), '16×', 'speed'); eq(TL.formatSpeed(2.5), '2.5×', 'speed decimal');
  const d = new Date(2026, 11, 6, 9, 5);
  eq(TL.fileName({kind: 'camera', date: d}), 'timelapse-2026-12-06-0905.mp4', 'camera file name, local time');
  eq(TL.fileName({kind: 'video', name: 'sunset.MOV', speed: 16}), 'sunset-16x.mp4', 'video file name');
  eq(TL.fileName({kind: 'photos', name: 'IMG_4001.JPG'}), 'IMG_4001-timelapse.mp4', 'photos file name');
  eq(TL.fileName({kind: 'video', name: 'a:b?.webm', speed: 2.5, ext: 'webm'}), 'a_b_-2.5x.webm', 'unsafe characters and extension');
}

function codec() {
  const L = (w, h, f, b = 5e6) => TL.avcLevel(w, h, f, b);
  eq(L(1280, 720, 30), 31, '720p30 → 3.1'); eq(L(1280, 720, 60), 32, '720p60 → 3.2');
  eq(L(1920, 1080, 30), 40, '1080p30 → 4.0'); eq(L(1920, 1080, 30, 40e6), 41, '1080p30 at 40 Mbit/s → 4.1');
  eq(L(1920, 1080, 60), 42, '1080p60 → 4.2'); eq(L(1080, 1920, 30), 40, 'portrait 1080p30 → 4.0');
  eq(L(1440, 1080, 24), 40, '1440×1080 → 4.0');
  eq(L(3840, 2160, 30), 51, '4K30 → 5.1'); eq(L(3840, 2160, 60), 52, '4K60 → 5.2'); eq(L(2880, 2160, 24), 51, '2880×2160 at 24 → 5.1 (24 300 macroblocks, over 5.0’s 22 080)'); eq(L(2048, 1080, 24), 42, 'DCI 2K → 4.2 (8704 macroblocks, over 4.1’s 8192)');
  eq(L(960, 720, 24), 31, '960×720 → 3.1'); eq(L(640, 480, 30), 30, 'VGA → 3.0');
  eq(L(8192, 4320, 30), 0, '8K is beyond 5.2');
  eq(TL.avcCodecs(1920, 1080, 24, 6e6), ['avc1.640028', 'avc1.4d0028', 'avc1.420028'], 'High, then Main, then Baseline');
  eq(TL.avcCodecs(8192, 4320, 30, 6e6), [], 'none for 8K');
  eq(TL.bitrate(1920, 1080, 24, 'balanced'), Math.round(1920 * 1080 * 24 * 0.12), 'balanced bitrate');
  check(TL.bitrate(1920, 1080, 24, 'small') < TL.bitrate(1920, 1080, 24, 'balanced') && TL.bitrate(1920, 1080, 24, 'balanced') < TL.bitrate(1920, 1080, 24, 'best'), 'quality order');
  eq(TL.bitrate(2, 2, 1, 'small'), 400000, 'bitrate floor');
  // every size the page can make has a level and a bitrate within it
  for (const [w, h] of [[1280, 720], [1920, 1080], [3840, 2160], [1440, 1080], [2880, 2160], [1080, 1920], [2160, 3840], [3240, 2160], [3500, 292]])
    for (const f of [12, 15, 24, 30, 60]) for (const q of ['small', 'balanced', 'best']) {
      const bps = TL.bitrate(w, h, f, q);
      if (!TL.avcLevel(w, h, f, bps)) check(false, `no level for ${w}×${h} at ${f} fps, ${q} (${bps})`);
    }
  passes++;
}

function flicker() {
  const alt = Array.from({length: 40}, (_, i) => (i % 2 ? 140 : 100));
  const g = TL.deflickerGains(alt);
  const out = alt.map((l, i) => l * g[i]);
  // the window shrinks towards the ends, so the first and last 2r frames are only partly evened out
  const spread = a => Math.max(...a.slice(12, -12)) - Math.min(...a.slice(12, -12));
  check(spread(out) < 2, 'alternating 100/140 flattened', `spread ${spread(out).toFixed(2)}`);
  // a sunset with ±12 % random exposure jitter: the curve comes back, the jitter goes
  const truth = Array.from({length: 200}, (_, i) => 180 - i * 0.6);
  const jit = truth.map((v, i) => v * (1 + 0.12 * (2 * ((i * 7919 % 1000) / 1000) - 1)));
  const gj = TL.deflickerGains(jit);
  const errBefore = Math.max(...jit.slice(12, -12).map((v, i) => Math.abs(v - truth[i + 12])));
  const errAfter = Math.max(...jit.slice(12, -12).map((v, i) => Math.abs(v * gj[i + 12] - truth[i + 12])));
  check(errAfter < errBefore / 4, 'random exposure jitter on a sunset: at most a quarter of the error is left', `before ${errBefore.toFixed(1)}, after ${errAfter.toFixed(1)}`);
  const ramp = Array.from({length: 120}, (_, i) => 200 - i * 1.5);  // a sunset
  const gr = TL.deflickerGains(ramp);
  check(gr.slice(1, -1).every(x => Math.abs(x - 1) < 0.002), 'a slow ramp is left alone', J(gr.map(x => +x.toFixed(4)).slice(0, 8)));
  const spike = Array.from({length: 30}, () => 120); spike[15] = 200;
  const gs = TL.deflickerGains(spike);
  near(gs[15] * 200, 120, 0.01, 'one bright frame is pulled back');
  check(gs.every((x, i) => i === 15 || Math.abs(x - 1) < 1e-9), 'its neighbours are not touched (trimmed mean)', J(gs));
  const dark = TL.deflickerGains([0, 1, 2, 100, 120]);
  eq(dark.slice(0, 3), [1, 1, 1], 'near-black frames are not amplified');
  check(TL.deflickerGains([50, 200, 50, 200]).every(x => x >= 0.6 && x <= 1.6), 'gains clamped');
  eq(TL.deflickerGains([]), [], 'empty'); eq(TL.deflickerGains([90]), [1], 'one frame');
  eq(TL.deflickerGains([90, NaN, 90]), [1, 1, 1], 'unknown brightness is left alone');
  near(TL.meanLuma(new Uint8Array([255, 255, 255, 255, 0, 0, 0, 255])), 127.5, 1e-9, 'mean luma');
}

function mp4() {
  const avcC = new Uint8Array([1, 0x64, 0, 0x28, 0xff, 0xe1, 0, 4, 0x67, 0x64, 0, 0x28, 1, 0, 4, 0x68, 0xee, 0x3c, 0x80]);
  const samples = Array.from({length: 50}, (_, i) => ({size: 100 + i, key: i % 24 === 0, dur: TL.frameDur(i, 24)}));
  const {head, dataSize, duration} = TL.muxMp4({width: 1440, height: 1080, avcC, samples});
  const top = TL.readBoxes(head);
  eq(top.map(b => b.type), ['ftyp', 'moov', 'mdat'], 'ftyp, moov, mdat in that order');
  const mdat = top[2];
  eq(mdat.start + 8, head.length, 'data follows the head directly');
  eq(mdat.size, dataSize + 8, 'mdat size');
  eq(dataSize, samples.reduce((a, s) => a + s.size, 0), 'data size');
  near(duration, 50 / 24, 1e-9, 'duration');
  const find = (b, path, start = 0, end = b.length) => {
    let boxes = TL.readBoxes(b, start, end);
    let hit = null;
    for (const [i, name] of path.entries()) {
      hit = boxes.find(x => x.type === name); if (!hit) return null;
      const skip = {stsd: 8, avc1: 78}[name] || 0;
      if (i < path.length - 1) boxes = TL.readBoxes(b, hit.start + 8 + skip, hit.start + hit.size);
    }
    return hit;
  };
  const u32 = (b, o) => b[o] * 16777216 + ((b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]);
  const stbl = ['moov', 'trak', 'mdia', 'minf', 'stbl'];
  const stco = find(head, [...stbl, 'stco']);
  eq(u32(head, stco.start + 16), head.length, 'chunk offset points at the first sample');
  const stsz = find(head, [...stbl, 'stsz']);
  eq(u32(head, stsz.start + 16), 50, 'stsz count'); eq(u32(head, stsz.start + 20), 100, 'first sample size'); eq(u32(head, stsz.start + 20 + 49 * 4), 149, 'last sample size');
  const stts = find(head, [...stbl, 'stts']);
  eq([u32(head, stts.start + 12), u32(head, stts.start + 16), u32(head, stts.start + 20)], [1, 50, 3750], 'stts: one run of 50 × 3750');
  const stss = find(head, [...stbl, 'stss']);
  eq([u32(head, stss.start + 12), u32(head, stss.start + 16), u32(head, stss.start + 20), u32(head, stss.start + 24)], [3, 1, 25, 49], 'key frames 1, 25, 49');
  const mdhd = find(head, ['moov', 'trak', 'mdia', 'mdhd']);
  eq([u32(head, mdhd.start + 20), u32(head, mdhd.start + 24)], [90000, 50 * 3750], 'mdhd timescale and duration');
  const tkhd = find(head, ['moov', 'trak', 'tkhd']);
  eq([u32(head, tkhd.start + 84) / 65536, u32(head, tkhd.start + 88) / 65536], [1440, 1080], 'track size');
  const avc1 = find(head, [...stbl, 'stsd', 'avc1']);
  eq([(head[avc1.start + 32] << 8) | head[avc1.start + 33], (head[avc1.start + 34] << 8) | head[avc1.start + 35]], [1440, 1080], 'sample entry size');
  const avcBox = find(head, [...stbl, 'stsd', 'avc1', 'avcC']);
  eq(Array.from(head.subarray(avcBox.start + 8, avcBox.start + avcBox.size)), Array.from(avcC), 'avcC copied as given');
  check(!find(head, [...stbl, 'ctts']) && !find(head, ['moov', 'trak', 'edts']), 'no ctts or edit list without reordering');
  // 23.976: two durations alternate
  const s2 = Array.from({length: 10}, (_, i) => ({size: 10, key: !i, dur: TL.frameDur(i, 23.976)}));
  const h2 = TL.muxMp4({width: 2, height: 2, avcC, samples: s2}).head;
  const st2 = find(h2, [...stbl, 'stts']);
  let total = 0; for (let i = 0; i < u32(h2, st2.start + 12); i++) total += u32(h2, st2.start + 16 + i * 8) * u32(h2, st2.start + 20 + i * 8);
  eq(total, TL.frameTick(10, 23.976), 'stts adds up for 23.976');
  // reordered frames (I P B B): ctts + edit list
  const order = [0, 3, 1, 2];
  const s3 = order.map((pts, i) => ({size: 10, key: i === 0, dur: 3750, cto: (pts - i) * 3750}));
  const h3 = TL.muxMp4({width: 2, height: 2, avcC, samples: s3}).head;
  const ctts = find(h3, [...stbl, 'ctts']);
  check(!!ctts, 'ctts written for reordered frames');
  if (ctts) {
    const n = u32(h3, ctts.start + 12), offs = [];
    for (let i = 0; i < n; i++) for (let j = 0; j < u32(h3, ctts.start + 16 + i * 8); j++) offs.push(u32(h3, ctts.start + 20 + i * 8));
    eq(offs, [3750, 3 * 3750, 0, 0], 'composition offsets, shifted to be positive');
  }
  const elst = find(h3, ['moov', 'trak', 'edts', 'elst']);
  check(!!elst && u32(h3, elst.start + 20) === 3750, 'edit list starts at the first frame');
}

async function page() {
  let chromium;
  try { chromium = createRequire(import.meta.url)('playwright').chromium; } catch (e) {
    try { chromium = createRequire('/opt/node22/lib/node_modules/')('playwright').chromium; } catch (e2) { console.log('  skip  page: no Playwright'); return; }
  }
  try { execFileSync('ffmpeg', ['-version'], {stdio: 'ignore'}); } catch (e) { console.log('  skip  page: no ffmpeg'); return; }
  try { const r = await fetch(URL_PAGE); if (!r.ok) throw 0; } catch (e) { console.log('  skip  page: start `npx http-server -p 8099` first'); return; }
  const dir = mkdtempSync(join(tmpdir(), 'tl-'));
  const ff = (...a) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...a]);
  const probe = f => JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-count_frames', '-show_entries', 'stream=codec_name,profile,width,height,avg_frame_rate,nb_read_frames,duration', '-of', 'json', f]).toString()).streams[0];
  // mean luma (0-255) of each frame, decoded by ffmpeg
  const lumas = f => { const raw = execFileSync('ffmpeg', ['-v', 'error', '-i', f, '-vf', 'scale=16:16', '-pix_fmt', 'gray', '-f', 'rawvideo', '-']); const out = []; for (let i = 0; i + 256 <= raw.length; i += 256) { let s = 0; for (let j = 0; j < 256; j++) s += raw[i + j]; out.push(s / 256); } return out; };
  const browser = await chromium.launch();
  const ctx = await browser.newContext({viewport: {width: 390, height: 844}, deviceScaleFactor: 1, acceptDownloads: true});
  const p = await ctx.newPage();
  const errors = [], offsite = [];
  p.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  p.on('pageerror', e => errors.push(String(e)));
  p.on('request', r => { const u = r.url(); if (!/^(http:\/\/localhost:8099|blob:|data:)/.test(u)) offsite.push(u); });
  const state = () => p.evaluate(() => window.__tl.state);
  const make = async () => {
    await p.click('#make');
    await p.waitForFunction(() => { const s = window.__tl.state; return !s.busy && s.result; }, null, {timeout: 180000});
    const st = await state();
    if (st.result.error) return {error: st.result.error};
    const b64 = await p.evaluate(async () => { const a = new Uint8Array(await window.__tl.blob().arrayBuffer()); let s = ''; for (let i = 0; i < a.length; i += 32768) s += String.fromCharCode(...a.subarray(i, i + 32768)); return btoa(s); });
    const f = join(dir, `out-${Date.now()}.mp4`); writeFileSync(f, Buffer.from(b64, 'base64'));
    return {file: f, st};
  };
  try {
    await p.goto(URL_PAGE);
    await p.waitForTimeout(600);
    let st = await state();
    eq([st.source, st.N, st.fps], ['example', 144, 24], 'arrives with the example: 144 frames at 24 fps');
    const t1 = await p.textContent('#tc'); await p.waitForTimeout(400); const t2 = await p.textContent('#tc');
    check(t1 !== t2, 'the example plays on arrival', `${t1} / ${t2}`);
    eq(await p.textContent('#make'), 'Choose photos…', 'on arrival the main button chooses photos, it does not encode the example');
    const box = await p.locator('#make').boundingBox();
    check(box && box.y + box.height <= 844, 'the main button is within the first screen on a phone', J(box));
    let r;

    // 24 numbered photos, shuffled, each a distinct grey; plus a text file
    const n = 24, files = [];
    for (let i = 1; i <= n; i++) { const f = join(dir, `IMG_${i}.jpg`); ff('-f', 'lavfi', '-i', `color=c=0x${(i * 10).toString(16).padStart(2, '0').repeat(3)}:s=400x300:d=1`, '-frames:v', '1', '-q:v', '2', f); files.push(f); }
    const shuffled = files.slice().sort((a, b) => ((files.indexOf(a) * 7) % n) - ((files.indexOf(b) * 7) % n));
    writeFileSync(join(dir, 'notes.txt'), 'not a photo');
    await p.click('#tab-photos');
    await p.setInputFiles('#filePhotos', [...shuffled, join(dir, 'notes.txt')]);
    await p.waitForFunction(n => window.__tl.state.playable === n, n, {timeout: 30000});
    st = await state();
    eq(st.order, files.map((f, i) => `IMG_${i + 1}.jpg`), 'photos in natural name order (IMG_2 before IMG_10)');
    check(/1 file skipped \(not photos\): notes\.txt/.test(await p.textContent('#srcnote')), 'the text file is named as skipped', await p.textContent('#srcnote'));
    eq(st.size, {w: 400, h: 300}, 'output keeps the photos’ size and shape, never enlarged');
    eq(st.fps, 8, 'until an fps is picked, 24 photos play for 3 s (8 fps), not 1 s');
    eq([await p.textContent('#fpsAuto'), await p.getAttribute('#fpsAuto', 'aria-pressed')], ['auto · 8', 'true'], 'shown as a selected “auto · 8” choice, not as a typed value');
    eq(await p.textContent('#make'), 'Make MP4', 'with photos the main button makes the MP4');
    await p.fill('#len', '3 s');
    eq((await state()).fps, 8, 'a length of 3 s for 24 photos sets 8 fps');
    await p.click('#fpsChips button[data-v="12"]');
    eq(await p.inputValue('#len'), '', 'picking an fps clears the length');
    // deflicker off: the colours must come through untouched
    if (await p.isChecked('#deflicker')) await p.click('label.sw:has(#deflicker)');
    r = await make();
    if (r.error) check(false, 'photos encode', r.error); else {
      const s = probe(r.file);
      eq([s.width, s.height, s.avg_frame_rate, +s.nb_read_frames], [400, 300, '12/1', n], 'photos MP4: 400×300, 12 fps, one frame per photo');
      near(+s.duration, n / 12, 0.001, 'photos MP4 lasts n/fps');
      const L = lumas(r.file);
      const worst = Math.max(...L.map((l, i) => Math.abs(l - (i + 1) * 10)));
      check(worst < 4, 'each frame is the right photo, in order', L.map(x => x.toFixed(0)).join(' '));
      eq(r.st.result.name, 'IMG_1-timelapse.mp4', 'photos file name');
      const sz = readFileSync(r.file).length;
      check((await p.textContent('#facts')).includes(TL.formatBytes(sz)) && !(await p.textContent('#facts')).includes('≈'), 'when done, the facts give the file’s real size', await p.textContent('#facts'));
    }

    // remove a frame, undo (changing a setting goes back to the preview)
    await p.click('#fpsChips button[data-v="15"]');
    check(await p.isVisible('#make') && await p.textContent('#make') === 'Make MP4', 'changing a setting after making turns Save back into Make MP4');
    await p.click('#fpsChips button[data-v="12"]');
    await p.locator('#scrub').fill('3');
    await p.click('#removeFrame');
    st = await state();
    check(st.playable === n - 1 && !st.order.includes('IMG_4.jpg'), 'Remove this frame drops the frame shown', J(st.order.slice(0, 5)));
    await p.click('#toastUndo');
    st = await state();
    eq([st.playable, st.order[3]], [n, 'IMG_4.jpg'], 'Undo brings it back in place');

    // EXIF time against names: names say 1,2,3 but the clock says 3,1,2
    const base = readFileSync(files[0]);
    const exifFiles = [['A_1.jpg', '2024:06:01 20:00:20'], ['A_2.jpg', '2024:06:01 20:00:00'], ['A_3.jpg', '2024:06:01 20:00:10']].map(([name, t]) => { const f = join(dir, name); writeFileSync(f, spliceExif(new Uint8Array(base), {original: t})); return f; });
    await p.click('#tab-video'); await p.click('#tab-photos');
    await p.setInputFiles('#filePhotos', exifFiles);
    await p.waitForFunction(() => window.__tl.state.playable === 3, null, {timeout: 20000});
    eq((await state()).order, ['A_2.jpg', 'A_3.jpg', 'A_1.jpg'], 'photos with capture times follow the time, not the name');
    check(/order they were taken/.test(await p.textContent('#method')), 'the method line says so', await p.textContent('#method'));

    // flicker: alternating exposure, evened out in the file
    const flick = [];
    for (let i = 0; i < 30; i++) { const v = i % 2 ? 150 : 110; const f = join(dir, `F_${String(i).padStart(2, '0')}.jpg`); ff('-f', 'lavfi', '-i', `color=c=0x${v.toString(16).repeat(3)}:s=320x240:d=1`, '-frames:v', '1', '-q:v', '2', f); flick.push(f); }
    await p.click('#tab-video'); await p.click('#tab-photos');
    await p.setInputFiles('#filePhotos', flick);
    await p.waitForFunction(() => window.__tl.state.playable === 30, null, {timeout: 20000});
    if (!(await p.isChecked('#deflicker'))) await p.click('label.sw:has(#deflicker)');
    r = await make();
    if (r.error) check(false, 'flicker photos encode', r.error); else {
      const L = lumas(r.file).slice(7, -7);
      const sp = Math.max(...L) - Math.min(...L);
      check(sp < 8, 'alternating 110/150 exposure evened out in the MP4', `spread ${sp.toFixed(1)}: ${L.map(x => x.toFixed(0)).join(' ')}`);
    }

    // video: brightness ramp 0..250 over 10 s; 4× at 10 fps → 25 frames showing t = 0, 0.4, ...
    const ramp = join(dir, 'ramp.mp4');
    ff('-f', 'lavfi', '-i', "color=c=black:s=320x240:d=10:r=30,format=yuv420p,geq=lum='16+T*20':cb=128:cr=128", '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-g', '15', ramp);
    await p.click('#tab-video');
    await p.setInputFiles('#fileVideo', ramp);
    await p.waitForFunction(() => window.__tl.state.vid && window.__tl.state.vid.ready, null, {timeout: 20000});
    check(/ramp\.mp4 · 10 s · 320×240/.test(await p.textContent('#srcline')), 'video line: name, length, size', await p.textContent('#srcline'));
    // frames per second for a video sits under More
    if (!(await p.isVisible('#fpsChipsV'))) await p.click('#more summary');
    await p.click('#fpsChipsV button[data-v="24"]');
    await p.fill('#speed', '16x');
    st = await state();
    eq(st.N, 15, '10 s at 16× and 24 fps: 15 frames');
    await p.fill('#len', '2 s');
    eq([(await state()).N, await p.inputValue('#speed')], [48, '5×'], 'a length of 2 s sets 5×: 48 frames at 24 fps');
    await p.fill('#len', '20 s');
    check(/at most/.test(await p.textContent('#lenErr')) && await p.isDisabled('#make'), 'a length longer than the video is explained', await p.textContent('#lenErr'));
    check(/value marked in red/.test(await p.textContent('#fine')), 'the disabled button says why', await p.textContent('#fine'));
    await p.fill('#len', '');
    await p.fill('#speed', '16x');
    r = await make();
    if (r.error) check(false, 'video encodes', r.error); else {
      const s = probe(r.file);
      eq([+s.nb_read_frames, s.avg_frame_rate], [15, '24/1'], 'video MP4: 15 frames at 24 fps');
      // the source's limited-range Y is 16 + 20 t; ffmpeg's gray output is full range, (Y - 16) * 255 / 219
      const L = lumas(r.file).map(g => g / (20 * 255 / 219));
      const worst = Math.max(...L.map((t, k) => Math.abs(t - k * 16 / 24)));
      check(worst < 0.2, 'frame k shows source time k·16/24 s', L.map(x => x.toFixed(2)).join(' '));
      eq(r.st.result.name, 'ramp-16x.mp4', 'video file name');
    }
    // trim 2 s .. 6 s → 6 frames starting at t = 2
    await p.fill('#from', '0:02'); await p.fill('#to', '6 s');
    eq((await state()).N, 6, 'trim 0:02 to 6 s: 6 frames');
    r = await make();
    if (!r.error) { const L = lumas(r.file).map(g => g / (20 * 255 / 219)); near(L[0], 2, 0.15, 'trimmed MP4 starts at 2 s'); near(L[5], 2 + 5 * 16 / 24, 0.15, 'and ends at 5.33 s'); }
    // bad input: errors next to their field, button disabled, input kept
    await p.fill('#to', '1');
    check(/after/.test(await p.textContent('#trimErr')), '“To” before “From” is explained', await p.textContent('#trimErr'));
    check(await p.isDisabled('#make'), 'and Make is disabled');
    await p.fill('#to', '');  await p.fill('#from', '');
    await p.fill('#speed', '0.5');
    check(/slow/.test(await p.textContent('#speedErr')), 'speed below 1× explained next to the field', await p.textContent('#speedErr'));
    eq(await p.inputValue('#speed'), '0.5', 'the typed value is kept');
    await p.fill('#speed', '8');
    eq(await p.textContent('#speedErr'), '', 'error clears when fixed');
    // a file that is not a video
    const junk = join(dir, 'broken.mp4'); writeFileSync(junk, 'not a video at all');
    await p.setInputFiles('#fileVideo', junk);
    await p.waitForFunction(() => window.__tl.state.srcError, null, {timeout: 15000});
    check(/can't play broken\.mp4/.test(await p.textContent('#srcnote')) && /does not look like a video/.test(await p.textContent('#srcnote')), 'a file that is no video is called that, not a codec problem', await p.textContent('#srcnote'));
    check(await p.isDisabled('#make'), 'Make is disabled with no playable source');
    // settings survive a reload
    await p.reload(); await p.waitForTimeout(500);
    eq((await state()).fps, 24, 'fps kept over a reload');
    // webcam, with Chromium's fake camera: capture, stop, encode, and the frames come back after a reload
    const cb = await chromium.launch({args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream']});
    try {
      const cp = await (await cb.newContext({viewport: {width: 390, height: 844}, permissions: ['camera']})).newPage();
      cp.on('pageerror', e => errors.push(String(e)));
      await cp.goto(URL_PAGE); await cp.waitForTimeout(300);
      await cp.click('#tab-camera');
      await cp.click('#camStart');
      await cp.waitForSelector('#capStart:not([hidden])', {timeout: 10000});
      await cp.click('#more summary');
      await cp.click('#countChips button[data-v="0"]');
      await cp.fill('#interval', '0,3 s');
      eq(await cp.textContent('#intervalErr'), '', 'interval 0,3 s accepted');
      await cp.click('#capStart');
      await cp.waitForFunction(() => window.__tl.state.frames >= 6, null, {timeout: 15000});
      check(await cp.isVisible('#rec'), 'capture shows a live count');
      eq(await cp.textContent('#make'), 'Stop capturing', 'while capturing, the big button stops');
      await cp.click('#make');
      await cp.waitForFunction(() => window.__tl.state.playable === window.__tl.state.frames, null, {timeout: 10000});
      const got = (await cp.evaluate(() => window.__tl.state)).frames;
      check(got >= 6 && got <= 12, `about 6 frames in the time of 6 intervals`, got);
      await cp.click('#make');
      await cp.waitForFunction(() => { const s = window.__tl.state; return !s.busy && s.result; }, null, {timeout: 60000});
      const cr = (await cp.evaluate(() => window.__tl.state)).result;
      check(!cr.error && /^timelapse-.*\.mp4$/.test(cr.name), 'webcam frames encode', J(cr));
      await cp.reload(); await cp.waitForTimeout(800);
      const after = await cp.evaluate(() => window.__tl.state);
      eq([after.source, after.frames], ['camera', got], 'captured frames come back after a reload');
      if (!(await cp.isVisible('#clearAll'))) await cp.click('#more summary');
      await cp.click('#clearAll');
      await cp.reload(); await cp.waitForTimeout(800);
      const cl = await cp.evaluate(() => window.__tl.state);
      eq([cl.source, cl.frames], ['camera', 0], 'cleared frames stay cleared (the tab is kept for the session)');
    } finally { await cb.close(); }

    eq(errors, [], 'no console errors');
    eq(offsite, [], 'no request leaves the site');
  } finally {
    await browser.close();
    rmSync(dir, {recursive: true, force: true});
  }
}

const SUITES = {parse, order, frame, codec, flicker, mp4, page};
for (const s of suites) {
  if (!SUITES[s]) { console.log(`unknown suite ${s}`); process.exit(2); }
  const before = failures;
  await SUITES[s]();
  console.log(`${failures === before ? 'ok  ' : 'FAIL'}  ${s}`);
}
console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
