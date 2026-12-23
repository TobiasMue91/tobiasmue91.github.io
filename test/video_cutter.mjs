#!/usr/bin/env node
// Test suite for tools/video_cutter.html (Video Cutter).
//
// The page promises that "Exact" holds just the frames between the two marks, that "Fast copy" copies them unchanged
// and says truly where it starts and ends, and that the sound stays with the picture. What checks each promise:
//   pure    typed times, printed times, file names, the clean places a copy may end at (B-frames)
//   copy    (ffmpeg) numbered frames with beeps go through the page's core in Node: B-frames, open GOPs, HEVC, MOV with PCM, WebM,
//           MKV, rotation, a large file in pieces; every frame number, the frames' bits and every beep are read back
//   exact   (Chromium + ffmpeg) the same through the page: H.264, WebM, B-frames, rotation, uneven frames, no sound, 29.97, HDR
//   page    (Chromium) marks by typing, buttons, keys, dragging and touch; wrong input; reload; stop; closing without a false alarm;
//           foreign files; a file the browser cannot show; nothing leaves the site; phone upright and sideways
//
//   npx http-server -p 8099 &  npm run test:videocutter
//   node test/video_cutter.mjs pure copy        # named suites only; exact and page need Chromium and a server on :8099
import {readFileSync, writeFileSync, mkdtempSync, rmSync, readdirSync} from 'fs';
import {fileURLToPath} from 'url';
import {dirname, join} from 'path';
import {tmpdir} from 'os';
import {createRequire} from 'module';
import {spawnSync, execFile} from 'child_process';
import {promisify} from 'util';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..'), ALL = ['pure', 'copy', 'exact', 'page'], picked = process.argv.slice(2), suites = picked.length ? picked : ALL;
const html = readFileSync(join(ROOT, 'tools/video_cutter.html'), 'utf8'), URL_ = (process.env.BASE || 'http://localhost:8099') + '/tools/video_cutter.html';
(0, eval)(readFileSync(join(ROOT, 'tools/mediabunny.js'), 'utf8') + ';globalThis.Mediabunny=Mediabunny');
const VC = Function(html.match(/<script id="core">([\s\S]*?)<\/script>/)[1] + ';return VC')();
let passes = 0, failures = 0;
const check = (ok, what, detail) => { if (ok) passes++; else { failures++; console.log(`  FAIL  ${what}${detail !== undefined ? '\n          ' + detail : ''}`); } };
const J = JSON.stringify, eq = (a, b, what) => check(J(a) === J(b), what, `got ${J(a)}, want ${J(b)}`), near = (a, b, tol, what) => check(Math.abs(a - b) <= tol, what, `got ${a}, want ${b} ± ${tol}`);
const TMP = mkdtempSync(join(tmpdir(), 'video-cutter-')), at = n => join(TMP, n);
const run = promisify(execFile), ff = async (...a) => (await run('ffmpeg', ['-v', 'error', '-y', ...a.map(String)], {maxBuffer: 2 ** 30, encoding: 'buffer'})).stdout;
const probe = async (f, ...a) => (await run('ffprobe', ['-v', 'error', ...a, '-of', 'csv=p=0', f], {maxBuffer: 2 ** 28})).stdout.trim();
const hasFF = !spawnSync('ffmpeg', ['-version']).error, need = suites.some(s => s !== 'pure');
if (need && !hasFF) { console.log('ffmpeg is missing: only "pure" runs'); }

/* ---------- numbered clips: frame k shows k as ten black and white fields; a beep every second ---------- */
const W = 320, H = 180, BITS = 10, X0 = 32, BW = 25;
function picture(n) { const b = Buffer.alloc(W * H, 110); for (let k = 0; k < BITS; k++) for (let y = 60; y < 120; y++) b.fill(n >> (BITS - 1 - k) & 1 ? 235 : 20, y * W + X0 + k * BW, y * W + X0 + (k + 1) * BW); return b; }
function number(b, off) { let n = 0; for (let k = 0; k < BITS; k++) { let s = 0; for (let y = 80; y < 100; y++) for (let x = 8; x < 17; x++) s += b[off + y * W + X0 + k * BW + x]; n = n * 2 + (s > 110 * 180 ? 1 : 0); } return n; }
async function raw(seconds, fps) {
  writeFileSync(at('v.raw'), Buffer.concat(Array.from({length: Math.round(seconds * fps)}, (_, i) => picture(i))));
  const a = new Float32Array(seconds * 48000); for (let s = 0; s < seconds; s++) for (let i = 0; i < 2400; i++) a[(s + .5) * 48000 + i] = .5 * Math.sin(i * 2 * Math.PI * 1000 / 48000);
  writeFileSync(at('a.raw'), Buffer.from(a.buffer));
}
const V = r => ['-f', 'rawvideo', '-pix_fmt', 'gray', '-s', `${W}x${H}`, '-r', r, '-i', at('v.raw')], S = ['-f', 'f32le', '-ar', 48000, '-ac', 1, '-i', at('a.raw')], X = (g, bf, more = '') => ['-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', 16, '-x264-params', `keyint=${g}:min-keyint=${g}:scenecut=0:bframes=${bf}${more}`];
async function frames(f) { const b = await ff('-noautorotate', '-i', f, '-map', '0:v', '-fps_mode', 'passthrough', '-vf', `scale=${W}:${H}`, '-f', 'rawvideo', '-pix_fmt', 'gray', '-'), o = []; for (let i = 0; i < b.length; i += W * H) o.push(number(b, i)); return o; }
const times = async f => (await probe(f, '-select_streams', 'v', '-show_entries', 'frame=pts_time')).split('\n').map(parseFloat);
async function beeps(f) { const b = await ff('-i', f, '-map', '0:a', '-af', 'aresample=async=1:first_pts=0', '-ac', 1, '-ar', 48000, '-f', 'f32le', '-'), s = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)), o = []; let q = 1e9; for (let i = 0; i < s.length; i++) if (Math.abs(s[i]) > .12) { if (q > 4800) o.push(i / 48000); q = 0; } else q++; return o; }
const seq = (a, b) => Array.from({length: b - a}, (_, i) => a + i);
/* the frames, their spacing, and the beeps of a cut from a to z of a clip with a beep at every half second */
async function holds(f, fps, a, z, what, {sound = true, first = Math.round(a * fps), last = Math.round(z * fps), clip = 8} = {}) {
  eq(await frames(f), seq(first, last), what + ': frames');
  const t = await times(f); check(t.every((x, i) => Math.abs(x - t[0] - i / fps) < .003) && t[0] < .003, what + ': evenly spaced from zero', t.slice(0, 6));
  if (!sound) return;
  const want = seq(0, clip).map(s => s + .5).filter(s => s >= a && s + .05 < z).map(s => s - a), got = await beeps(f);
  check(got.length === want.length && got.every((g, i) => Math.abs(g - want[i]) < .012), what + ': beeps', `got ${got.map(x => x.toFixed(3))}, want ${want.map(x => x.toFixed(3))}`);
}

function pure() {
  for (const [t, s] of [['83.5', 83.5], ['1:23.5', 83.5], [' 1:23,5 ', 83.5], ['01:02:03.25', 3723.25], ['0', 0], ['90', 90], ['1m 5s', 65], ['1 h 2 min', 3720], ['5 sec', 5], ['2 minutes', 120], ['0:00', 0]]) eq(VC.seconds(t), s, `"${t}" is ${s} s`);
  for (const t of ['', ' ', 'abc', '1:90', '-3', '1:2:3:4', '1e3', '::', '1:60:00', 'NaN', '1.2.3']) check(Number.isNaN(VC.seconds(t)), `"${t}" is no time`, VC.seconds(t));
  eq([VC.clock(0), VC.clock(59.999, 2), VC.clock(59.996, 2), VC.clock(3661.5, 1), VC.clock(3599.999), VC.clock(5.04, 2)], ['0:00', '1:00.00', '1:00.00', '1:01:01.5', '1:00:00', '0:05.04'], 'printed times carry');
  for (let i = 0; i < 2000; i++) { const s = Math.round(Math.random() * 1e6) / 100; if (Math.abs(VC.seconds(VC.clock(s, 2)) - s) > 1e-6) { check(false, 'a printed time reads back', s); break; } }
  eq([VC.nameFor('a.b.mov', 'mp4'), VC.nameFor('.mp4', 'mp4'), VC.nameFor('Ferien Köln', 'webm')], ['a.b_cut.mp4', 'video_cut.mp4', 'Ferien Köln_cut.webm'], 'file names');
  eq([VC.bytes(10), VC.bytes(1.5e6), VC.bytes(2.5e8), VC.bytes(3.21e9)], ['1 KB', '1.5 MB', '250 MB', '3.21 GB'], 'sizes');
  const b = [0, 4, 2, 1, 3, 8, 6, 5, 7, 9];      // I P B b b P B b b P
  eq([VC.cleanEnd(b, 6), VC.cleanEnd(b, 5), VC.cleanEnd(b, 9.5), VC.cleanEnd(b, 1), VC.cleanEnd(b, 2, 0), VC.cleanEnd(b, 99)], [5, 5, 9, 1, 1, 9], 'clean ends among B-frames');
  eq(VC.cleanEnd([0, 3, 1, 2], 2, 0), 1, 'the first picture alone is clean'); eq(VC.cleanEnd([5, 3, 4, 6], 5.5, 1), 5 > 0 ? 3 : 0, 'pictures shown before a whole one but stored after it');
  check(VC.bitrate(8e6, 'avc', 1920, 1080, 30) > 8e6 && VC.bitrate(2e5, 'avc', 1920, 1080, 30) > 1e6 && VC.bitrate(0, 'avc', 640, 360, 30) > 0, 'bitrates are above the old and never tiny');
}

async function cutNode(name, o, buf = readFileSync(at(name))) { const src = await VC.open(new Blob([buf])), r = await VC.cut(src, o); const f = at(`out_${passes}_${Math.random().toString(36).slice(2)}.${r.ext}`); writeFileSync(f, Buffer.from(await r.blob.arrayBuffer())); src.close(); return {...r, f, src}; }
async function copy() {
  await raw(8, 25);
  await Promise.all([
    ff(...V(25), ...S, ...X(50, 3), '-c:a', 'aac', at('b.mp4')), ff(...V(25), ...S, ...X(50, 0), '-c:a', 'aac', at('nob.mp4')),
    ff(...V(25), ...S, ...X(50, 3, ':open-gop=1'), '-c:a', 'aac', at('open.mp4')), ff(...V(25), ...S, ...X(50, 2), '-c:a', 'pcm_s16le', at('pcm.mov')),
    ff(...V(25), ...S, '-c:v', 'libx265', '-pix_fmt', 'yuv420p', '-x265-params', 'keyint=50:min-keyint=50:scenecut=0:log-level=error', '-tag:v', 'hvc1', '-c:a', 'aac', at('hevc.mov')),
    ff(...V(25), ...S, '-c:v', 'libvpx-vp9', '-deadline', 'realtime', '-cpu-used', 8, '-g', 50, '-keyint_min', 50, '-b:v', '800k', '-c:a', 'libopus', at('v.webm')), ff(...V(25), ...S, ...X(50, 3), '-c:a', 'libmp3lame', at('m.mkv')),
  ]);
  await ff('-display_rotation', 90, '-i', at('b.mp4'), '-c', 'copy', at('rot.mp4'));
  const keys = {};
  await Promise.all([['b.mp4', 'mp4'], ['nob.mp4', 'mp4'], ['open.mp4', 'mp4'], ['pcm.mov', 'mov'], ['hevc.mov', 'mov'], ['v.webm', 'webm'], ['m.mkv', 'mkv'], ['rot.mp4', 'mp4']].map(async ([f, ext]) => { keys[f] = (await probe(at(f), '-select_streams', 'v', '-show_entries', 'packet=pts_time,flags')).split('\n').filter(l => l.includes('K')).map(parseFloat); for (const [a, z] of [[2.6, 5.4], [4, 8], [0, 3.32]]) {
    const r = await cutNode(f, {start: a, end: z, how: 'copy'}), what = `copy ${f} ${a} to ${z}`;
    eq([r.ext, r.copied, r.silent], [ext, true, false], what + ': container'); near(r.start, keys[f].filter(k => k <= a + .001).pop(), .002, what + ': starts at the whole picture before'); check(r.end <= z + .03 && r.end > z - .25, what + ': ends at most a few frames early', r.end);
    await holds(r.f, 25, r.start, r.end, what);
    if (f === 'nob.mp4') near(r.end, z, .001, what + ': exact end without B-frames');
  } }));
  { const r = await cutNode('b.mp4', {start: 2, end: 4, how: 'copy'}), h = async (f, ...a) => (await ff('-i', f, ...a, '-map', '0:v', '-f', 'framemd5', '-')).toString().split('\n').filter(l => l && l[0] !== '#').map(l => l.split(',').pop().trim());
    eq(await h(r.f), (await h(at('b.mp4'))).slice(50, 100), 'the copied pictures are the old ones, bit for bit'); }
  eq(await probe((await cutNode('rot.mp4', {start: 2, end: 4, how: 'copy'})).f, '-select_streams', 'v', '-show_entries', 'stream_side_data=rotation'), await probe(at('rot.mp4'), '-select_streams', 'v', '-show_entries', 'stream_side_data=rotation'), 'a copy keeps the rotation');
  { const r = await cutNode('nob.mp4', {start: 2, end: 5.4, how: 'exact', format: 'mp4'}); check(r.copied, 'Exact copies where a copy is exact'); await holds(r.f, 25, 2, 5.4, 'exact by copying'); }
  for (const [name, buf, kind] of [['text', Buffer.from('hello, this is no video at all'), 'format'], ['nothing', Buffer.alloc(0), 'format'], ['half a file', readFileSync(at('b.mp4')).subarray(0, 9000), 'format']]) { let k; try { await VC.open(new Blob([buf])); } catch (e) { k = e.kind; } eq(k, kind, name + ' is refused with a reason'); }
  await ff(...S, '-c:a', 'aac', at('s.m4a')); { let k; try { await VC.open(new Blob([readFileSync(at('s.m4a'))])); } catch (e) { k = e.kind; } eq(k, 'sound', 'a file with only sound says so'); }
  // a result over 150 MB is written in pieces with corrections at the front
  await ff('-f', 'lavfi', '-i', 'color=gray:s=1280x720:r=25:d=16,noise=alls=100:allf=t', ...S, '-c:v', 'libx264', '-preset', 'ultrafast', '-g', 25, '-b:v', '160M', '-c:a', 'aac', '-t', 16, at('big.mp4'));
  { const r = await cutNode('big.mp4', {start: 1, end: 15, how: 'copy'}); check(r.blob.size > 1.5e8, 'the large case is large', r.blob.size); eq(await probe(r.f, '-select_streams', 'v', '-count_packets', '-show_entries', 'stream=nb_read_packets'), '350', 'a large copy holds every frame'); near(+await probe(r.f, '-show_entries', 'format=duration'), 14, .05, 'and its length'); rmSync(r.f); }
}

let chromium; if (suites.some(s => s === 'exact' || s === 'page')) { try { chromium = createRequire(import.meta.url)('playwright').chromium; await fetch(URL_); } catch { chromium = null; console.log('SKIPPED exact and page: Playwright or the server on :8099 is missing'); failures++; } }
let browser; const errors = [], foreign = [], dialogs = [];
async function page(options = {}) {
  const c = await browser.newContext({viewport: {width: 1280, height: 900}, acceptDownloads: true, ...options}), p = await c.newPage(); p.setDefaultTimeout(10000);
  p.on('pageerror', e => errors.push(e.message)); p.on('console', m => m.type() === 'error' && errors.push(m.text())); p.on('dialog', d => { dialogs.push(d.message()); d.dismiss(); });
  p.on('request', r => { if (!/^(http:\/\/localhost|blob:|data:)/.test(r.url())) foreign.push(r.url()); }); await p.goto(URL_); return p;
}
const give = async (p, f) => { await p.setInputFiles('#file', f); await p.waitForSelector('#work:not([hidden])'); await p.waitForFunction(() => document.querySelector('#copysay').textContent.length > 30); };
const mark = async (p, id, t) => { await p.fill('#' + id, String(t)); await p.press('#' + id, 'Enter'); await p.waitForTimeout(150); };
const save = async (p, name) => { const d = p.waitForEvent('download', {timeout: 40000}); await p.click('#save'); const got = await d, f = at(name + '_' + got.suggestedFilename()); await got.saveAs(f); await p.waitForSelector('#done:not([hidden])'); return f; };

async function exact() {
  await raw(8, 25);
  const jobs = [];
  const one = (name, make, a, z, o = {}) => jobs.push(async () => {
    await make(); const fps = o.fps || 25, p = await page(); await give(p, at(name)); if (o.format) await p.selectOption('#format', o.format);
    await mark(p, 'a', a); await mark(p, 'z', z); const f = await save(p, 'x' + jobs.length + name.replace(/\W/g, ''));
    check(f.endsWith(o.format || 'mp4'), name + ': file name', f); await holds(f, fps, a, z, `exact ${name} ${a} to ${z}`, o); if (o.more) await o.more(f, p); await p.context().close();
  });
  one('e1.mp4', () => ff(...V(25), ...S, ...X(100, 3), '-c:a', 'aac', at('e1.mp4')), 1.32, 5.08, {more: async f => { eq(await probe(f, '-select_streams', 'v', '-show_entries', 'stream=codec_name'), 'h264', 'H.264 in MP4'); check(readFileSync(f).indexOf('moov') < readFileSync(f).indexOf('mdat'), 'the index is at the front'); }});
  one('e2.webm', () => ff(...V(25), ...S, '-c:v', 'libvpx-vp9', '-deadline', 'realtime', '-cpu-used', 8, '-g', 100, '-b:v', '800k', '-c:a', 'libopus', at('e2.webm')), 1.32, 5.08);
  one('e3.mp4', () => ff(...V(25), ...S, ...X(100, 2), '-c:a', 'aac', at('e3.mp4')), 2.2, 6, {format: 'webm', more: async f => eq(await probe(f, '-show_entries', 'stream=codec_name'), 'vp9\nopus', 'VP9 and Opus in WebM')});
  one('e4.mp4', () => ff(...V('30000/1001'), ...X(90, 3), at('e4.mp4')), 1.5, 4.5, {fps: 30000 / 1001, sound: false, first: 45, last: 135});
  one('e5.mp4', async () => { await ff(...V(25), ...S, ...X(100, 3), '-c:a', 'aac', at('e5a.mp4')); await ff('-display_rotation', 90, '-i', at('e5a.mp4'), '-c', 'copy', at('e5.mp4')); }, 1.32, 5.08, {more: async (f, p) => { eq(await probe(f, '-select_streams', 'v', '-show_entries', 'stream_side_data=rotation'), await probe(at('e5.mp4'), '-select_streams', 'v', '-show_entries', 'stream_side_data=rotation'), 'rotation kept'); check((await p.textContent('#facts')).includes('180×320'), 'an upright video is shown as upright'); }});
  jobs.push(async () => {     // uneven frames: every third one missing
    await ff(...V(25), ...S, '-vf', "select='mod(n,3)'", '-fps_mode', 'vfr', ...X(60, 2), '-c:a', 'aac', at('vfr.mp4')); const p = await page(); await give(p, at('vfr.mp4')); const all = await times(at('vfr.mp4')), nums = await frames(at('vfr.mp4'));
    await mark(p, 'a', 1.28); await mark(p, 'z', 4.2); const f = await save(p, 'vfr'), got = await frames(f), t = await times(f), i = nums.indexOf(got[0]);
    eq(got, nums.slice(i, i + got.length), 'uneven frames: none lost or doubled'); check(t.every((x, k) => Math.abs(x - (all[i + k] - all[i])) < .003), 'uneven frames keep their times'); near(got[0], 31, 1, 'uneven frames: the right first one'); await p.context().close();
  });
  jobs.push(async () => {     // what browsers and screen recorders write: a WebM that holds neither its length nor an index
    writeFileSync(at('live.webm'), await ff(...V(25), ...S, '-c:v', 'libvpx', '-deadline', 'realtime', '-cpu-used', 8, '-g', 100, '-b:v', '800k', '-c:a', 'libopus', '-live', 1, '-f', 'webm', '-'));
    const p = await page(); await give(p, at('live.webm')); check((await p.textContent('#facts')).startsWith('0:08 '), 'a recording without a length has one here', await p.textContent('#facts')); await mark(p, 'a', 3); await mark(p, 'z', 5); near(await p.evaluate(() => document.querySelector('#video').currentTime), 4.96, .03, 'and can be looked through'); await holds(await save(p, 'live'), 25, 3, 5, 'a recording without a length'); await p.context().close();
  });
  jobs.push(async () => {     // a picture stored as RGB must not come out labelled as RGB
    await ff('-f', 'lavfi', '-i', 'testsrc2=s=320x180:r=25:d=4,format=gbrp', '-c:v', 'libvpx-vp9', '-deadline', 'realtime', '-cpu-used', 8, '-g', 100, at('rgb.webm')); const p = await page(); await give(p, at('rgb.webm')); await mark(p, 'a', 1); const f = await save(p, 'rgb');
    check(!/gbr/.test(await probe(f, '-select_streams', 'v', '-show_entries', 'stream=color_space')), 'RGB: the label fits the picture'); const px = async (f, s) => [...await ff('-ss', s, '-i', f, '-frames:v', 1, '-vf', 'crop=8:8:150:40,scale=1:1:flags=area', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-')], a = await px(at('rgb.webm'), 2), b = await px(f, 1); check(a.every((x, i) => Math.abs(x - b[i]) < 14), 'RGB: the colours stay', J([a, b])); await p.context().close();
  });
  jobs.push(async () => {     // detail and movement: the second encoding must not be seen
    await ff('-f', 'lavfi', '-i', 'testsrc2=s=1280x720:r=30:d=5', '-vf', 'noise=alls=10:allf=t', '-pix_fmt', 'yuv420p', '-c:v', 'libx264', '-preset', 'veryfast', '-b:v', '5M', '-g', 300, at('q.mp4')); const p = await page(); await give(p, at('q.mp4')); await mark(p, 'a', 1); const f = await save(p, 'q');
    const r = spawnSync('ffmpeg', ['-i', f, '-ss', '1', '-i', at('q.mp4'), '-lavfi', '[0:v]setpts=N/30/TB[a];[1:v]setpts=N/30/TB[b];[a][b]ssim', '-f', 'null', '-']).stderr.toString(), v = +(r.match(/All:([\d.]+)/) || [])[1]; check(v > .97, 'the picture stays as it was (SSIM)', v); await p.context().close();
  });
  jobs.push(async () => {     // HDR (HLG, 10 bit): comes out as an ordinary video, not washed out to nothing
    await ff('-f', 'lavfi', '-i', 'testsrc2=s=320x180:r=25:d=4', '-vf', 'format=yuv420p10le', '-c:v', 'libvpx-vp9', '-profile:v', 2, '-deadline', 'realtime', '-cpu-used', 8, '-g', 100, '-color_primaries', 'bt2020', '-color_trc', 'arib-std-b67', '-colorspace', 'bt2020nc', at('hdr.mp4'));
    const p = await page(); await give(p, at('hdr.mp4')); check((await p.textContent('#exactsay')).includes('HDR'), 'HDR is said'); await mark(p, 'a', 1); const f = await save(p, 'hdr');
    check(!/bt2020|arib/.test(await probe(f, '-select_streams', 'v', '-show_entries', 'stream=color_transfer,color_primaries')), 'HDR becomes ordinary colour'); eq((await times(f)).length, 75, 'HDR: every frame'); await p.context().close();
  });
  await Promise.all([0, 1, 2].map(async () => { while (jobs.length) { const j = jobs.shift(); try { await j(); } catch (e) { check(false, 'exact: ' + e.message.slice(0, 300)); } } }));
}

/* No WebCodecs, as in Firefox on Android: a copy at once, and Exact through FFmpeg, which comes from the CDN; FFMPEG_CORE may name a
   folder with ffmpeg-core.js and .wasm (npm pack @ffmpeg/core@0.12.10, dist/umd), so that no network is needed. */
async function without() {
  const c = await browser.newContext({acceptDownloads: true}), core = process.env.FFMPEG_CORE; if (core) await c.route('https://cdn.jsdelivr.net/**', r => { const n = r.request().url().split('/').pop(); r.fulfill({path: join(core, n), contentType: n.endsWith('wasm') ? 'application/wasm' : 'text/javascript', headers: {'access-control-allow-origin': '*'}}); });
  await c.addInitScript(() => { for (const k of ['VideoEncoder', 'VideoDecoder', 'AudioEncoder', 'AudioDecoder']) delete globalThis[k]; }); const p = await c.newPage(); p.setDefaultTimeout(10000); p.on('pageerror', e => errors.push(e.message)); await p.goto(URL_); await give(p, at('p.mp4'));
  check(await p.isChecked('#copy'), 'without WebCodecs a copy is offered first'); await p.waitForFunction(() => { const c = document.querySelector('#thumbs canvas:last-child'); return c.getContext('2d').getImageData(74, 64, 1, 1).data[3] > 0; }, {}, {timeout: 8000}).then(() => check(true), () => check(false, 'thumbnails without WebCodecs'));
  await mark(p, 'a', 2.6); await mark(p, 'z', 5.4); await p.check('#exact'); check((await p.textContent('#exactsay')).includes('Slow'), 'Exact says that it is slow');
  if (core) await holds(await save(p, 'wasm'), 25, 2.6, 5.4, 'exact through FFmpeg'); else console.log('  not run: exact through FFmpeg (set FFMPEG_CORE)'); await c.close();
}
async function pages() {
  await raw(8, 25); await Promise.all([ff(...V(25), ...S, ...X(50, 0), '-c:a', 'aac', at('p.mp4')), ff('-f', 'lavfi', '-i', 'testsrc2=s=1920x1080:r=30:d=20', '-c:v', 'libx264', '-preset', 'ultrafast', '-g', 300, at('long.mp4'))]);
  writeFileSync(at('old.avi'), Buffer.from('RIFF....AVI LIST')); await ff(...V(25), ...S, ...X(50, 0), '-c:a', 'aac', '-t', 2, at('second.mp4')); await ff(...V(25), '-c:v', 'libx265', '-x265-params', 'log-level=error:keyint=50', '-tag:v', 'hvc1', at('hevc.mp4'));
  const val = (p, id) => p.inputValue('#' + id), pic = p => p.evaluate(() => document.querySelector('#video').currentTime);
  await Promise.all([without, async () => {
    const p = await page(); await give(p, at('p.mp4')); eq([await val(p, 'a'), await val(p, 'z')], ['0:00.00', '0:08.00'], 'the whole video is kept at first'); check((await p.textContent('#facts')).includes('25 fps'), 'the real frame rate', await p.textContent('#facts'));
    await mark(p, 'a', '0:03.31'); eq(await val(p, 'a'), '0:03.28', 'a time inside a frame goes to that frame'); check((await p.textContent('#copysay')).includes('1.3 s earlier, at 0:02.00'), 'the copy says where it starts', await p.textContent('#copysay'));
    await p.fill('#z', 'nonsense'); await p.press('#z', 'Enter'); check(await p.isVisible('#zbad') && await p.isDisabled('#save') && await p.inputValue('#z') === 'nonsense', 'a wrong time is explained, kept, and cannot be saved'); await p.fill('#z', '2'); await p.press('#z', 'Enter'); check((await p.textContent('#zbad')).includes('after the start'), 'an end before the start is explained'); await mark(p, 'z', '6,4 s'); eq(await val(p, 'z'), '0:06.40', 'decimal comma'); check(!await p.isVisible('#zbad'), 'the complaint goes');
    await p.click('h1'); await p.keyboard.press('Home'); await p.waitForTimeout(200); await p.keyboard.press('ArrowRight'); await p.waitForTimeout(200); await p.keyboard.press('ArrowRight'); await p.waitForTimeout(200); await p.keyboard.press('i'); await p.waitForTimeout(200); eq(await val(p, 'a'), '0:03.36', 'two frames on, then I');
    await p.keyboard.press('ArrowLeft'); await p.waitForTimeout(200); await p.keyboard.press('o'); await p.waitForTimeout(200); eq([await val(p, 'a'), await val(p, 'z')], ['0:00.00', '0:03.36'], 'an end before the start moves the start away');
    await p.focus('#ge'); await p.keyboard.press('ArrowRight'); await p.waitForTimeout(150); eq(await val(p, 'z'), '0:03.40', 'the handle by keyboard'); const l = await p.locator('#line').boundingBox(); await p.mouse.move(l.x + 4 + l.width * 3.4 / 8, l.y + 30); await p.mouse.down(); await p.mouse.move(l.x + 4 + l.width * .75, l.y + 30, {steps: 6}); await p.waitForTimeout(200); await p.mouse.up(); near(VC.seconds(await val(p, 'z')), 6, .1, 'dragging the end');
    await p.mouse.click(l.x + l.width * .25, l.y + 30); await p.waitForFunction(() => Math.abs(document.querySelector('#video').currentTime - 2) < .05, {}, {timeout: 3000}).catch(() => {}); near(await pic(p), 2, .05, 'a click on the strip moves the picture');
    await mark(p, 'a', 2); await p.click('#go'); await p.waitForTimeout(700); check(await pic(p) > 2.2, 'it plays from the start mark', await pic(p)); await p.waitForTimeout(3900); near(await pic(p), 6, .15, 'and stops at the end mark');
    const prevented = await p.evaluate(() => !document.body.dispatchEvent(new KeyboardEvent('keydown', {key: 'ArrowLeft', altKey: true, bubbles: true, cancelable: true}))); check(!prevented, 'Alt+Left still goes back');
    await mark(p, 'a', 2.6); await p.check('#copy'); check(await p.isVisible('#extra') && (await p.textContent('#size')).includes('0.60 s earlier'), 'what a copy takes along is shown'); check((await p.textContent('#exactsay')).includes('encoded again'), 'and Exact does not promise a copy it cannot make', await p.textContent('#exactsay')); await mark(p, 'a', 2); check((await p.textContent('#exactsay')).includes('nothing is lost'), 'which it does where it can'); check(!await p.isVisible('#format'), 'a copy keeps its container'); const f = await save(p, 'pg'); await holds(f, 25, 2, 6, 'copy through the page', {}); check((await p.textContent('#dsay')).includes('original quality'), 'the result says it is the original quality');
    await mark(p, 'a', 1); check(!await p.isVisible('#done'), 'the old result goes when a mark moves');
    await p.reload(); await give(p, at('p.mp4')); eq((await val(p, 'a')), '0:01.00', 'the same file has its marks again after a reload'); await give(p, at('second.mp4')); await p.waitForTimeout(300); eq([await val(p, 'a'), await val(p, 'z'), await p.textContent('#name')], ['0:00.00', '0:02.00', 'second.mp4'], 'another video starts afresh');
    await p.setInputFiles('#file', at('old.avi')); await p.waitForSelector('#problem:not([hidden])'); check((await p.innerHTML('#problem')).includes('video_compressor.html'), 'an AVI is sent on its way'); check(await p.isVisible('#work'), 'and the open video stays');
    await p.context().close();
  }, async () => {
    const p = await page(); await give(p, at('long.mp4')); await mark(p, 'a', 1); await p.click('#save'); await p.waitForFunction(() => document.querySelector('#bar').value > .02, {}, {timeout: 20000}); await p.click('#stop'); await p.waitForSelector('#save:not([hidden])'); check(!await p.isVisible('#done') && !await p.isVisible('#problem') && await p.isEnabled('#save') && await p.isEnabled('#a'), 'Stop stops, without a complaint'); await mark(p, 'z', 1.5); await save(p, 'after'); check(await p.isVisible('#done'), 'and it can cut again');
    await give(p, at('hevc.mp4')); await p.waitForTimeout(500); if (await p.isVisible('#blind')) { await mark(p, 'a', 1); check(await p.isChecked('#copy') && (await p.textContent('#exactsay')).includes('Slow'), 'a video the browser cannot show is copied unless one asks for more'); await mark(p, 'a', 4); const f = await save(p, 'blind'); eq((await frames(f)).slice(0, 2), [100, 101], 'and rightly'); }
    await p.context().close();
  }, async () => {
    for (const [w, h, name] of [[390, 760, 'upright'], [320, 568, 'small'], [780, 360, 'sideways']]) {
      const p = await page({viewport: {width: w, height: h}, isMobile: true, hasTouch: true}); await give(p, at('p.mp4')); eq(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `${name}: no wider than the phone`);
      check(await p.evaluate(() => [...document.querySelectorAll('#work button,#work select,#work input:not([type=radio])')].filter(e => e.offsetParent).every(e => e.getBoundingClientRect().height >= 44)), `${name}: every control is big enough for a finger`);
      if (name === 'sideways') { const s = await p.locator('#save').boundingBox(); check(s.y + s.height <= h, 'sideways: Save is on the first screen', s.y); }
      if (name === 'upright') {
        const s = await p.locator('#save').boundingBox(); check(s.y + s.height <= h, 'Save is on the first screen', s.y); await mark(p, 'a', 2.6); await mark(p, 'z', 5); await p.evaluate(() => scrollTo(0, 0)); const hw = await p.locator('.how small').last().boundingBox(); check(hw.y + hw.height <= s.y + 4, 'and so is what the two ways to cut mean', [hw.y + hw.height, s.y]); await p.click('#moreb'); await p.click('#reset'); await p.click('#moreb'); await p.waitForTimeout(200); eq([await val(p, 'a'), await val(p, 'z')], ['0:00.00', '0:08.00'], 'Reset keeps the whole video again'); const cdp = await p.context().newCDPSession(p), l = await p.locator('#line').boundingBox(), y = l.y + 30, touch = (type, x) => cdp.send('Input.dispatchTouchEvent', {type, touchPoints: type === 'touchEnd' ? [] : [{x, y}]});
        await touch('touchStart', l.x + l.width + 10); await touch('touchEnd'); await p.waitForTimeout(300); near(await pic(p), 7.99, .02, 'a tap on a handle goes there'); await touch('touchStart', l.x - 10); for (let i = 1; i <= 8; i++) await touch('touchMove', l.x - 10 + l.width / 2 * i / 8); await touch('touchEnd'); await p.waitForTimeout(300); near(VC.seconds(await val(p, 'a')), 4, .12, 'dragging the start with a finger');
      }
      await p.context().close();
    }
  }].map(f => f().catch(e => check(false, 'page: ' + e.message.slice(0, 400)))));
  eq(dialogs, [], 'no alerts'); eq([...new Set(foreign)], [], 'nothing leaves the site'); eq(errors, [], 'no errors on the console');
}

for (const s of suites) {
  if (s !== 'pure' && !hasFF || (s === 'exact' || s === 'page') && !chromium) continue;
  if ((s === 'exact' || s === 'page') && !browser) browser = await chromium.launch();
  const t = Date.now(), n = failures; await {pure, copy, exact, page: pages}[s](); console.log(`${s}: ${failures === n ? 'ok' : failures - n + ' failed'} (${((Date.now() - t) / 1000).toFixed(1)} s)`);
}
if (browser) await browser.close();
rmSync(TMP, {recursive: true}); console.log(`${passes} checks passed, ${failures} failed`); process.exit(failures ? 1 : 0);
