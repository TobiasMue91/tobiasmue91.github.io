#!/usr/bin/env node
// Test suite for tools/video_compressor.html (Video Compressor).
//
// The page promises that a video comes out under the size asked for, that it says beforehand what that will look like, that sound and picture
// stay together, and that what the browser cannot read goes through FFmpeg instead. What checks each promise:
//   pure    (Node) typed sizes and times, printed sizes, file names, the plan for a size (resolution, frame rate, sound, "not possible"), upright video never
//           made larger, what FFmpeg says about a file, its arguments
//   aac     (Node + ffmpeg) the page's own AAC encoder keeps to its rate and decodes without a complaint
//   files   (Chromium + ffmpeg) H.264, turned, 60 fps, WebM, MKV, PCM and mono sound, no sound, HDR, uneven frames: size, pictures, length, sound, where the sound sits
//   page    (Chromium) options, typed sizes, trimming, reload, stop, comparison, wrong and broken files, nothing leaves the site, phone upright and sideways
//   ffmpeg  (Chromium, and FFmpeg's WebAssembly core: from the CDN, or FFMPEG_CORE=/folder/with/ffmpeg-core.js+wasm) AVI, a limit there, a browser without encoders
//
//   npx http-server -p 8099 &  npm run test:video_compressor
//   node test/video_compressor.mjs pure aac       # named suites only; they do not touch each other, so they may run side by side
import {readFileSync, writeFileSync, mkdtempSync, rmSync} from 'fs';
import {fileURLToPath} from 'url';
import {dirname, join} from 'path';
import {tmpdir} from 'os';
import {createRequire} from 'module';
import {spawnSync} from 'child_process';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..'), ALL = ['pure', 'aac', 'files', 'page', 'ffmpeg'], picked = process.argv.slice(2), suites = picked.length ? picked : ALL;
const html = readFileSync(join(ROOT, 'tools/video_compressor.html'), 'utf8'), HOST = process.env.BASE || 'http://localhost:8099', URL_ = HOST + '/tools/video_compressor.html';
globalThis.Mediabunny = {};
const VZ = Function(html.match(/<script id="core">([\s\S]*?)<\/script>/)[1] + ';return VZ')();
let passes = 0, failures = 0;
const check = (ok, what, detail) => { if (ok) passes++; else { failures++; console.log(`  FAIL  ${what}${detail !== undefined ? '\n          ' + detail : ''}`); } };
const J = JSON.stringify, eq = (a, b, what) => check(J(a) === J(b), what, `got ${J(a)}, want ${J(b)}`), near = (a, b, tol, what) => check(Math.abs(a - b) <= tol, what, `got ${a}, want ${b} ± ${tol}`);
const TMP = mkdtempSync(join(tmpdir(), 'video-compressor-')), at = n => join(TMP, n);
const run = (cmd, args) => { const r = spawnSync(cmd, args, {maxBuffer: 1 << 29}); if (r.status) throw new Error(cmd + ' ' + args.join(' ') + '\n' + r.stderr); return r; };
const ff = (...a) => run('ffmpeg', ['-v', 'error', '-y', ...a.map(String)]);

const PHONE = {w: 1920, h: 1080, fps: 30, duration: 72, rate: 16e6, codec: 'avc', audio: {codec: 'aac', rate: 128e3}};
if (suites.includes('pure')) {
  for (const [t, v] of [['25', 25e6], [' 25 MB ', 25e6], ['1,5gb', 1.5e9], ['800 kb', 8e5], ['.5', 5e5], ['10MiB', 10e6], ['8m', 8e6]]) eq(VZ.sizeOf(t), v, `size "${t}"`);
  for (const t of ['', ' ', '0', '-5', 'abc', '25 MB MB', '1e3', '5 TB', '９']) check(Number.isNaN(VZ.sizeOf(t)), `no size: "${t}"`, VZ.sizeOf(t));
  for (const [t, v] of [['90', 90], ['1:30', 90], ['01:02:03.5', 3723.5], ['1,5', 1.5], ['1.5 sec', 1.5], ['.5', .5], ['2m', 120], ['1 h 2 min 3 s', 3723]]) eq(VZ.seconds(t), v, `time "${t}"`);
  for (const t of ['', ' ', '1:90', '1:60:09', 'oops', '-3', '1e2', '::', 's', '1.5:01', '9'.repeat(100000)]) check(Number.isNaN(VZ.seconds(t)), `no time: "${t.slice(0, 20)}"`);
  eq([0, 999, 1000, 999499, 999600, 1e6, 9.96e6, 99.96e6, 146e6, 999.6e6, 2.5e9].map(VZ.bytes), ['0 B', '999 B', '1 KB', '999 KB', '1 MB', '1 MB', '10 MB', '100 MB', '146 MB', '1.00 GB', '2.50 GB'], 'sizes as printed');
  eq([0, 59.6, 61, 3661.9].map(VZ.clock), ['0:00', '1:00', '1:01', '1:01:02'], 'times as printed');
  eq([VZ.nameFor('a.b.mov', 'mp4'), VZ.nameFor('旅.MKV', 'webm'), VZ.nameFor('.mp4', 'mp4')], ['a.b_compressed.mp4', '旅_compressed.webm', 'video_compressed.mp4'], 'file names');
  eq([750, 1004, 1250, 1].map(n => VZ.smaller(1000, n)), ['25% smaller', 'same size', '25% larger', 'over 99% smaller'], 'differences');
  // the plan: the promise is the size, the rest follows
  for (const limit of [5e6, 10e6, 18e6, 25e6, 100e6]) for (const duration of [3, 20, 72, 400]) for (const [w, h] of [[1920, 1080], [1080, 1920], [3840, 2160], [640, 480], [321, 243]]) for (const fps of [24, 60, 240]) {
    const p = VZ.plan({...PHONE, w, h, fps, duration}, {limit}), name = `${limit / 1e6} MB, ${duration} s, ${w}x${h}, ${fps} fps`;
    if (p.impossible) { check(p.least > limit * .98, name + ': not possible, but the least named is smaller than what was asked', J(p)); check(!VZ.plan({...PHONE, w, h, fps, duration}, {limit: p.least * 1.03}).impossible, name + ': the least that is named is possible', J(p)); continue; }
    check(p.size <= limit, name + ': the estimate is under the limit', J(p));
    check(p.w <= w + 1 && p.h <= h + 1 && !(p.w % 2) && !(p.h % 2), name + ': never larger than the original, even sides', J(p));
    check(p.fps <= 60 && p.fps <= fps, name + ': no invented frames', J(p));
    check(Math.abs(p.w / p.h - w / h) < .02, name + ': same shape', J(p));
  }
  // a limit only takes away: never larger, sharper or smoother than the same quality without one
  for (const goal of ['small', 'good', 'best']) for (const rate of [1e6, 5e6, 5e7]) for (const h of [480, 1080, 2160]) {
    const i = {...PHONE, w: Math.round(h * 16 / 9 / 2) * 2, h, rate}, free = VZ.plan(i, {goal}); let last = 0, looks = 9;
    for (const limit of [4e6, 8e6, 16e6, 32e6, 64e6, 1e9]) { const p = VZ.plan(i, {goal, limit}); if (p.impossible) continue;
      check(p.size <= free.size * 1.001 && p.short <= free.short && p.looks >= free.looks, `${goal}, ${rate / 1e6} Mbit/s, ${h}p under ${limit / 1e6} MB: not above the quality itself`, J([p, free])); check(p.short >= last && p.looks <= looks, `${goal}, ${rate / 1e6} Mbit/s, ${h}p: more room never looks worse`, J([p, last, looks])); last = p.short; looks = p.looks; }
    eq(VZ.plan(i, {goal, limit: 1e9}).video, free.video, `${goal}, ${rate / 1e6} Mbit/s, ${h}p: a limit that is no limit changes nothing`);
  }
  const upright = VZ.plan({...PHONE, w: 1080, h: 1920}, {goal: 'good', short: 720}); eq([upright.w, upright.h], [720, 1280], '720p of an upright phone video is 720 wide');
  eq(['small', 'good', 'best'].map(goal => VZ.plan({...PHONE, w: 3840, h: 2160, rate: 5e7}, {goal}).short), [720, 1080, 2160], 'automatic resolution without a limit');
  check(VZ.plan({...PHONE, rate: 1e6}, {goal: 'good'}).video <= .85e6 && VZ.plan({...PHONE, rate: 1e6}, {goal: 'good'}).loud, 'a compact video does not grow, and is called compact');
  check(!VZ.plan(PHONE, {goal: 'good'}).loud, 'an ordinary phone video is not called compact');
  eq(VZ.plan(PHONE, {goal: 'good'}).audio, {how: 'copy', rate: 128e3}, 'AAC is copied');
  eq(VZ.plan(PHONE, {goal: 'good', sound: 'none'}).audio.how, 'none', 'no sound');
  eq(VZ.plan(PHONE, {goal: 'good', sound: 'less'}).audio, {how: 'encode', rate: 64e3}, 'less sound');
  eq(VZ.plan(PHONE, {goal: 'good', format: 'webm'}).audio.how, 'encode', 'AAC does not go into WebM');
  eq(VZ.plan({...PHONE, audio: {codec: 'pcm-s16', rate: 1.5e6}}, {limit: 5e6}).audio.how, 'encode', 'PCM is made AAC');
  eq(VZ.plan({...PHONE, audio: {codec: 'mp3', rate: 64e3}}, {goal: 'good'}).audio.how, 'encode', 'MP3 is made AAC'); eq(VZ.plan({...PHONE, audio: {codec: 'mp3', rate: 64e3}}, {goal: 'good'}, {aac: false}).audio.how, 'copy', 'MP3 is kept where there is no AAC');
  eq(VZ.plan({...PHONE, audio: null}, {limit: 5e6}).audio.how, 'none', 'a video without sound');
  check(VZ.plan(PHONE, {limit: 25e6}).short > VZ.plan(PHONE, {limit: 5e6}).short, 'a smaller limit gets a lower resolution');
  eq(VZ.plan(PHONE, {limit: 5e6, short: 1080}).impossible, true, 'a resolution chosen by hand is kept to');
  const P = VZ.plan(PHONE, {limit: 30e6}), near_ = VZ.again(P, 30.2e6), far = VZ.again(P, 34e6), hand = VZ.again(VZ.plan(PHONE, {limit: 30e6, short: 1080}), 34e6);
  check(near_.short === P.short && near_.video < P.video, 'a little over: the same picture with a lower rate', J(near_)); check(far.short === 720 && far.w === 1280, 'well over: a smaller picture', J(far)); check(hand.short === 1080 && hand.fps === 15, 'well over at a resolution chosen by hand: fewer pictures', J(hand));
  // under(): tries again until it fits, and gives up
  const tries = []; const r = await VZ.under({...P, limit: 100, video: 1e6}, async p => { tries.push(p.short); return {blob: {size: Math.max(p.short / 10, 60)}}; }); check(r.blob.size <= 100 && tries.length === 2, 'an encoder at its coarsest is asked again for a smaller picture', J(tries));
  eq(await VZ.under({...P, limit: 100, video: 1e6}, async () => ({blob: {size: 500}})).catch(e => e.kind), 'limit', 'an encoder that never gets there');
  // FFmpeg's words
  const LOG = `Input #0, avi, from '/in/clip':\n  Duration: 00:01:02.50, start: 0.000000, bitrate: 1205 kb/s\n  Stream #0:0: Video: mpeg4 (Advanced Simple Profile) (XVID / 0x44495658), yuv420p, 720x576 [SAR 16:15 DAR 4:3], 1062 kb/s, 25 fps, 25 tbr, 25 tbn\n  Stream #0:1: Audio: mp3 (U[0][0][0] / 0x0055), 48000 Hz, stereo, fltp, 128 kb/s\n`;
  eq(VZ.probe(LOG), {w: 720, h: 576, fps: 25, duration: 62.5, rate: 1062e3, codec: 'mpeg4', audio: {codec: 'mp3', rate: 128e3}}, 'an AVI as FFmpeg describes it');
  eq(VZ.probe(LOG.replace(', 25 fps', '').replace('1062 kb/s, ', '') + '      displaymatrix: rotation of -90.00 degrees'), {w: 576, h: 720, fps: 25, duration: 62.5, rate: 1077e3, codec: 'mpeg4', audio: {codec: 'mp3', rate: 128e3}}, 'turned, with no rate and no fps given');
  eq(VZ.probe('Invalid data found when processing input'), null, 'not a video');
  const a = VZ.words(VZ.plan(VZ.probe(LOG), {limit: 3e6}), {from: 1.5, to: 11.5, full: false, format: 'mp4'}).join(' ');
  check(a.startsWith('-ss 1.5 -i /in/clip -t 10 ') && a.includes('-c:v libx264') && a.includes('-b:v') && a.endsWith('-movflags +faststart -y out.mp4'), 'arguments with a trim and a limit', a);
  const b = VZ.words(VZ.plan(VZ.probe(LOG), {goal: 'good', sound: 'none', format: 'webm'}), {from: 0, to: 62.5, full: true, format: 'webm'}).join(' ');
  check(b.startsWith('-i /in/clip -map') && b.includes('-an') && b.includes('libvpx-vp9') && !b.includes('-t '), 'arguments for a WebM without sound', b);
}

/* ---------- clips ---------- */
const X264 = ['-c:v', 'libx264', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', '-g', 60];
function clip(name, {size = '1280x720', fps = 30, dur = 4, rate = '8M', v = [...X264, '-b:v', rate], a = ['-c:a', 'aac', '-b:a', '128k'], sound = 'stereo', grain = 12, pre = [], post = []} = {}) {
  // a beep once a second, so that a shift of the sound can be heard, over moving noise that no encoder gets for nothing
  const beep = `aevalsrc='0.6*sin(2*PI*880*t)*lt(mod(t,1),0.1)':s=${sound === 'mono44' ? 44100 : 48000}:d=${dur}`;
  ff(...pre, '-f', 'lavfi', '-i', `testsrc2=s=${size}:r=${fps}:d=${dur},noise=alls=${grain}:allf=t`, ...(sound ? ['-f', 'lavfi', '-i', beep, '-ac', sound === 'mono44' ? 1 : 2, ...a] : []), ...v, '-shortest', ...post, at(name));
  return at(name);
}
function look(file) {
  const j = JSON.parse(run('ffprobe', ['-v', 'error', '-count_packets', '-show_streams', '-show_format', '-of', 'json', file]).stdout), v = j.streams.find(s => s.codec_type === 'video'), a = j.streams.find(s => s.codec_type === 'audio');
  const complaints = String(spawnSync('ffmpeg', ['-v', 'error', '-i', file, '-f', 'null', '-']).stderr).trim();
  return {size: +j.format.size, dur: +j.format.duration, v: v && {codec: v.codec_name, w: v.width, h: v.height, n: +v.nb_read_packets, transfer: v.color_transfer, turned: !!v.side_data_list?.some(s => s.rotation)}, a: a && a.codec_name, complaints};
}
/* when the beeps begin */
function beeps(file) {
  const d = run('ffmpeg', ['-v', 'error', '-i', file, '-map', '0:a:0', '-af', 'aresample=async=1:first_pts=0', '-ac', '1', '-ar', '8000', '-f', 's16le', '-']).stdout, s = new Int16Array(d.buffer.slice(d.byteOffset, d.byteOffset + (d.length & ~1))), out = [];
  for (let i = 0, quiet = 800; i < s.length; i++) if (Math.abs(s[i]) > 3000) { if (quiet >= 800) out.push(+(i / 8000).toFixed(3)); quiet = 0; } else quiet++;
  return out;
}

if (suites.includes('aac')) {
  const n = 48000 * 6, L = new Float32Array(n), R = new Float32Array(n); let seed = 1; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647 - .5;
  for (let i = 0; i < n; i++) { const t = i / 48000, e = .3 + .7 * Math.exp(-6 * (t % .5)); L[i] = e * (.25 * Math.sin(2 * Math.PI * 220 * t) + .15 * Math.sin(2 * Math.PI * 1760 * t) + .1 * rnd()); R[i] = e * (.25 * Math.sin(2 * Math.PI * 330 * t) + .12 * rnd()); }
  for (const [rate, snr] of [[64e3, 8], [96e3, 11], [128e3, 13]]) {
    const enc = new VZ.AAC.Encoder(rate), out = []; let total = 0;
    for (let i = 0; i < n + 1024; i += 1024) { const d = enc.frame(L.subarray(i, i + 1024), R.subarray(i, i + 1024)), len = d.length + 7; total += d.length; out.push(Buffer.from([0xff, 0xf1, 0x4c, 0x80 | len >> 11, len >> 3 & 255, (len & 7) << 5 | 31, 0xfc]), Buffer.from(d)); }
    near(total * 8 / 6 / rate, .97, .06, `AAC keeps to ${rate / 1e3} kbit/s`);
    writeFileSync(at('t.aac'), Buffer.concat(out));
    const r = run('ffmpeg', ['-v', 'warning', '-i', at('t.aac'), '-f', 'f32le', '-']); eq(String(r.stderr).split('\n').filter(l => /error|invalid|corrupt/i.test(l)), [], `AAC ${rate / 1e3} decodes cleanly`);
    const d = new Float32Array(r.stdout.buffer.slice(r.stdout.byteOffset, r.stdout.byteOffset + (r.stdout.length & ~7))); let s = 0, e = 0;
    for (let i = 4096; i < n - 4096; i++) { const x = L[i], y = d[2 * (i + 1024)]; s += x * x; e += (x - y) ** 2; }
    check(10 * Math.log10(s / e) > snr, `AAC ${rate / 1e3} sounds like the original, 1024 samples late`, (10 * Math.log10(s / e)).toFixed(1) + ' dB, want ' + snr);
  }
}

let browser;
async function open({phone = false, touch = phone, viewport = phone ? {width: 390, height: 664} : {width: 1280, height: 800}, init, saved} = {}) {
  if (!browser) browser = await createRequire(import.meta.url)('playwright').chromium.launch();
  const c = await browser.newContext({viewport, hasTouch: touch, isMobile: phone, serviceWorkers: 'block', acceptDownloads: true}), away = [], core = process.env.FFMPEG_CORE;
  c.on('request', r => { if (!r.url().startsWith(HOST) && !/^(blob|data):/.test(r.url())) away.push(r.method() + ' ' + r.url()); });
  if (core) await c.route('https://cdn.jsdelivr.net/**', r => { const n = r.request().url().split('/').pop(); r.fulfill({path: join(core, n), contentType: n.endsWith('.js') ? 'text/javascript' : 'application/wasm', headers: {'access-control-allow-origin': '*'}}); });
  if (init) await c.addInitScript(init);
  if (saved) await c.addInitScript(s => { for (const k in s) localStorage.setItem(k, s[k]); }, saved);
  const p = await c.newPage(), errors = []; p.on('pageerror', e => errors.push(e.message)); p.on('console', m => m.type() === 'error' && errors.push(m.text()));
  await p.goto(URL_, {waitUntil: 'load'});
  return Object.assign(p, {away, errors, c});
}
const load = async (p, f) => { await p.setInputFiles('#picker', f); await p.waitForFunction(() => !/Reading/.test(document.querySelector('#meta').textContent)); };
const pick = async (p, goal) => { if (typeof goal === 'number') { await p.fill('#own', String(goal / 1e6)); await p.dispatchEvent('#own', 'change'); } else await p.check(`[name=goal][value="${goal}"]`, {force: true}); };
async function make(p, wait = 100000) {
  await p.click('#compress'); await p.waitForFunction(() => document.querySelector('#busy').hidden, null, {timeout: wait});
  if (await p.isHidden('#done')) return {failed: await p.innerText('#failure')};
  const b = await p.evaluate(async () => { const b = new Uint8Array(await (await fetch(document.querySelector('#download').href)).arrayBuffer()); let s = ''; for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768)); return btoa(s); });
  const name = await p.getAttribute('#download', 'download'), f = at(`out${Math.random().toString(36).slice(2)}.${name.split('.').pop()}`); writeFileSync(f, Buffer.from(b, 'base64'));
  return {f, name, ...look(f), facts: await p.innerText('#facts'), said: await p.innerText('#bytes')};
}

if (suites.includes('files')) {
  const cases = [
    ['an ordinary MP4', {}, {}, r => { eq([r.v.codec, r.v.w, r.v.h, r.a], ['h264', 1280, 720, 'aac'], 'MP4: H.264 and AAC, 720p'); near(r.v.n, 120, 1, 'MP4: every frame'); }],
    ['a limit of 1.2 MB', {}, {goal: 1.2e6}, r => check(r.size <= 1.2e6 && r.size > .7e6, '1.2 MB: under it, and not far under it', r.size)],
    ['a limit of 0.4 MB', {}, {goal: 4e5}, r => check(r.size <= 4e5 && r.v.h < 720, '0.4 MB: under it, at a lower resolution', J(r))],
    ['a grainy picture', {grain: 60, size: '1920x1080', rate: '40M'}, {goal: 11e5}, r => check(r.size <= 11e5, 'grain: under the limit although the encoder runs at its coarsest', J([r.size, r.v]))],
    ['turned upright', {post: []}, {turn: true, goal: 1e6}, r => check(r.size <= 1e6 && (r.turned || r.v.turned ? r.v.w > r.v.h : r.v.h > r.v.w), 'turned: still upright', J(r.v))],
    ['60 pictures a second', {fps: 60}, {goal: 5e5}, r => { check(r.size <= 5e5, '60 fps: under the limit', r.size); near(r.v.n, 120, 2, '60 fps: every other frame when the room is short'); }],
    ['WebM with Opus', {name: 'a.webm', v: ['-c:v', 'libvpx', '-b:v', '4M', '-deadline', 'realtime', '-cpu-used', 8], a: ['-c:a', 'libopus', '-b:a', '96k']}, {}, r => eq([r.v.codec, r.a], ['h264', 'aac'], 'WebM: into MP4 with AAC')],
    ['to WebM', {}, {format: 'webm'}, r => { eq([r.v.codec, r.a], ['vp9', 'opus'], 'to WebM: VP9 and Opus'); check(r.name.endsWith('_compressed.webm'), 'to WebM: its name', r.name); }],
    ['MKV with mono sound at 44.1 kHz', {name: 'a.mkv', a: ['-c:a', 'flac'], sound: 'mono44'}, {}, r => eq(r.a, 'aac', 'MKV: FLAC becomes AAC')],
    ['MOV with PCM', {name: 'a.mov', a: ['-c:a', 'pcm_s16le']}, {sound: 'less'}, r => eq(r.a, 'aac', 'MOV: PCM becomes AAC')],
    ['no sound at all', {sound: ''}, {}, r => { eq(r.a, undefined, 'silent: stays silent'); check(/no sound in the original/.test(r.facts), 'silent: says so', r.facts); }],
    ['sound removed', {}, {sound: 'none'}, r => { eq(r.a, undefined, 'sound removed'); check(/sound removed/.test(r.facts), 'removed: says so', r.facts); }],
    ['HDR', {name: 'hdr.mp4', v: ['-c:v', 'libvpx-vp9', '-pix_fmt', 'yuv420p10le', '-profile:v', 2, '-b:v', '3M', '-deadline', 'realtime', '-cpu-used', 8, '-color_primaries', 'bt2020', '-color_trc', 'arib-std-b67', '-colorspace', 'bt2020nc']}, {}, r => check(r.v.codec === 'h264' && r.v.transfer !== 'arib-std-b67', 'HDR: an ordinary H.264 video', J(r.v))],
    ['uneven frames', {post: ['-vf', "select='not(mod(n,3))+lt(n,30)'", '-fps_mode', 'vfr']}, {}, r => near(r.dur, 4, .15, 'uneven frames: the same length')],
    ['trimmed', {}, {start: '0:01', end: '3'}, r => { near(r.dur, 2, .12, 'trimmed: two seconds'); check(/0:01 to 0:03 of 0:04/.test(r.facts), 'trimmed: says so', r.facts); }],
  ];
  await open().then(p => p.c.close());
  await Promise.all([0, 1, 2].map(async () => {
    for (let c; c = cases.shift();) {
      const [name, make_, o, want] = c, id = `${cases.length}_`, p = await open({saved: {'video-compressor-v2': J({format: o.format || 'mp4', sound: o.sound || 'keep'})}});
      try {
        let f = clip(id + (make_.name || 'a.mp4'), make_);
        if (o.turn) { ff('-display_rotation', 90, '-i', f, '-c', 'copy', at(id + 'turned.mp4')); f = at(id + 'turned.mp4'); }
        await load(p, f); check(await p.isHidden('#note'), `${name}: goes through the browser itself`, await p.innerText('#note').catch(() => ''));
        if (o.goal) await pick(p, o.goal);
        if (o.start) { await p.click('#more summary'); await p.fill('#start', o.start); await p.fill('#end', o.end); }
        const r = await make(p); if (r.failed !== undefined) { check(false, `${name}: failed`, r.failed); continue; }
        eq(r.complaints, '', `${name}: ffmpeg reads it without a complaint`); want(r);
        eq(r.said, VZ.bytes(r.size), `${name}: the size it says`); check(!p.errors.length, `${name}: no errors`, p.errors.join(' | '));
        if (!o.start) near(r.dur, 4, .15, `${name}: its length`);
        if (r.a) { const b = beeps(r.f), first = o.start ? [0, 1] : [0, 1, 2, 3]; check(b.length >= first.length && first.every((t, i) => Math.abs(b[i] - t) < .035), `${name}: the sound sits where it sat`, J(b)); }
        eq(p.away, [], `${name}: nothing asked of another host`);
      } catch (e) { check(false, name, e.message.split('\n').slice(0, 3).join(' ')); }
      await p.c.close();
    }
  }));
}

if (suites.includes('page')) {
  const f = clip('My film.mp4'), big = clip('long.mp4', {size: '1920x1080', fps: 60, dur: 12, rate: '20M'});
  const p = await open(); await load(p, f);
  check(/1280 × 720/.test(await p.innerText('#meta')), 'the page tells what the file is', await p.innerText('#meta'));
  await p.fill('#own', 'x'); check(await p.isDisabled('#compress') && /Type a number/.test(await p.innerText('#goalText')), 'a size that is none is told so');
  await p.fill('#own', '0.02'); check(await p.isDisabled('#compress') && /least is about/.test(await p.innerText('#goalError')), 'a size that cannot be is told so', await p.innerText('#goalError'));
  await p.click('#least'); check(await p.isEnabled('#compress') && await p.isHidden('#goalError') && +await p.inputValue('#own') > .02, 'its button takes the least that can be', await p.inputValue('#own'));
  await pick(p, 9e7); check(/under 90 MB already/.test(await p.innerText('#note')), 'a video that fits already', await p.innerText('#note'));
  await pick(p, 1e6); eq(await p.innerText('#compress'), 'Compress to under 1 MB', 'the button names the limit');
  await p.click('#more summary'); for (const [s, e, id] of [['5:00', '', 'start'], ['3', '2', 'end'], ['', 'soon', 'end']]) { await p.fill('#start', s); await p.fill('#end', e); check(await p.isDisabled('#compress') && await p.getAttribute('#' + id, 'aria-invalid') === 'true', `trim "${s}" to "${e}" is refused`); }
  await p.fill('#start', ''); await p.locator('#start').pressSequentially('1'); await p.fill('#end', ''); check(/0:01 to 0:04, 3 seconds/.test(await p.innerText('#cut')) && /0:03 of 0:04/.test(await p.innerText('#meta')), 'the cut is said in words', await p.innerText('#cut'));
  check((await p.locator('#compress').boundingBox()).y > (await p.locator('#end').boundingBox()).y, 'the button stands under the open settings');
  const r = await make(p); check(r.size <= 1e6, 'a trimmed video under 1 MB', J(r));
  await p.waitForTimeout(700); const sync = await p.evaluate(() => [document.querySelector('#preview').currentTime, document.querySelector('#before').currentTime]); near(sync[1] - sync[0], 1, .05, 'the comparison shows the same moment, trim included');
  await p.focus('#wipe'); await p.keyboard.press('ArrowRight'); check(await p.evaluate(() => document.querySelector('#stage').style.getPropertyValue('--x')) === '51%', 'the comparison moves by keyboard');
  await p.click('#toggle'); await p.waitForTimeout(600); check(await p.evaluate(() => !document.querySelector('#preview').paused && !document.querySelector('#before').paused), 'both play'); await p.click('#toggle');
  await p.click('#adjust'); check(await p.isVisible('#edit') && await p.inputValue('#start') === '0:01', 'back to the settings, which are still there');
  await p.reload(); eq([await p.inputValue('#own'), await p.isChecked('[name=goal][value=own]')], ['1', true], 'the size is remembered after a reload');
  await load(p, f); eq(await p.inputValue('#start'), '0:01', 'and the trim of the same file');
  await load(p, big); eq(await p.inputValue('#start'), '', 'another file starts untrimmed');
  await p.click('#compress'); await p.waitForTimeout(400); await p.click('#cancel'); await p.waitForSelector('#edit:not([hidden])'); check(await p.isHidden('#failure') && await p.isEnabled('#compress'), 'stopped: back at once, without an error');
  // wrong and broken files
  writeFileSync(at('notes.txt'), 'x'); writeFileSync(at('none.mp4'), ''); writeFileSync(at('half.mp4'), readFileSync(f).subarray(0, 40000)); ff('-f', 'lavfi', '-i', 'sine=d=1', at('song.m4a')); writeFileSync(at('song.mp4'), readFileSync(at('song.m4a')));
  await p.setInputFiles('#picker', at('notes.txt')); check(/not a video/.test(await p.innerText('#pickError')) && /long/.test(await p.innerText('#caption')), 'a text file is refused, the video stays');
  await p.setInputFiles('#picker', at('none.mp4')); check(/empty/.test(await p.innerText('#pickError')), 'an empty file');
  await p.setInputFiles('#picker', at('song.mp4')); await p.waitForFunction(() => /no picture/.test(document.querySelector('#pickError').textContent)).catch(() => check(false, 'sound without a picture'));
  await load(p, at('half.mp4')); check(/FFmpeg/.test(await p.innerText('#note')), 'half a file: the page says that it goes to FFmpeg', await p.innerText('#note'));
  check(!p.errors.length, 'no errors', p.errors.join(' | ')); eq(p.away, [], 'nothing leaves the site'); await p.c.close();
  // phones
  for (const viewport of [{width: 390, height: 664}, {width: 360, height: 640}, {width: 844, height: 390}]) {
    const q = await open({phone: true, viewport}), name = `${viewport.width}x${viewport.height}`, wide = () => q.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    check(await wide() <= 0, name + ': not too wide'); if (viewport.height > 600) check((await q.locator('#choose').boundingBox()).y + 54 <= viewport.height, name + ': the button is on the first screen', J(await q.locator('#choose').boundingBox()));
    await load(q, f); await pick(q, 'look'); check(await wide() <= 0, name + ': not too wide with a file'); const r = await make(q); check(!r.failed && await wide() <= 0, name + ': not too wide with a result', J(r.failed)); await q.c.close();
  }
}

if (suites.includes('ffmpeg')) {
  const avi = clip('old.avi', {size: '640x480', fps: 25, v: ['-c:v', 'mpeg4', '-b:v', '3M'], a: ['-c:a', 'libmp3lame', '-b:a', '128k']}), mp4 = clip('b.mp4', {size: '640x360', rate: '3M'});
  await open().then(p => p.c.close());
  await Promise.all([async () => {
    const p = await open(); await load(p, avi); check(/cannot read AVI/.test(await p.innerText('#note')), 'AVI: told beforehand', await p.innerText('#note'));
    await pick(p, 5e5); const r = await make(p); check(!r.failed && r.size <= 5e5 && r.v.codec === 'h264' && r.a === 'aac', 'AVI: into MP4 with AAC, under 0.5 MB', J(r)); near(r.dur || 0, 4, .15, 'AVI: its length');
    check(p.away.every(u => u.startsWith('GET https://cdn.jsdelivr.net/npm/@ffmpeg/core@')), 'only FFmpeg is fetched', J(p.away)); await p.c.close();
  }, async () => {
    const p = await open({init: () => { delete window.VideoEncoder; delete window.AudioEncoder; }}); await load(p, mp4); check(/FFmpeg/.test(await p.innerText('#note')), 'a browser without encoders: told beforehand', await p.innerText('#note'));
    const r = await make(p); check(!r.failed && r.v.codec === 'h264' && r.a === 'aac', 'a browser without encoders gets its video', J(r)); await p.c.close();
  }].map(f => f()));
}

await browser?.close(); rmSync(TMP, {recursive: true});
console.log(failures ? `${failures} failed, ${passes} passed` : `video compressor (${suites.join(', ')}): all ${passes} passed`);
process.exit(failures ? 1 : 0);
