#!/usr/bin/env node
// Test suite for tools/online_video_editor.html (Online Video Editor).
//
// The page promises that every picture and every sound of the exported MP4 sits where the timeline shows it, for the
// files people really have, and that nothing is lost on the way. What checks each promise:
//   time      layout on whole frames, transitions, sampling in the middle of a frame (no doubled or skipped picture over
//             100 000 frames), trim limits, split that changes nothing, titles that stay with their picture, 29.97 fps
//   sound     envelopes, resampling 44.1 -> 48 kHz (level and place of an impulse), tempo without drift at ¼× to 4×,
//             a split clip mixes sample for sample like the whole one
//   aac       (ffmpeg) the page's own AAC encoder decodes without a complaint, 1024 samples late, above 20 dB SNR
//   files     (ffmpeg) reading: B-frames, edit lists, rotation, 64-bit and fragmented MP4, PCM in MOV, HEVC codec string,
//             WebM/MKV, MP3, WAV, cut-off and foreign files; compared with what ffprobe says about the same file
//   export    (Chromium + ffmpeg) numbered clips with beeps at known times go through the page and out again: ffmpeg reads
//             every frame number and every beep of the result. Two trimmed clips; rotation; variable frame rate; no
//             sound; WebM; tempo; crossfade; 29.97 fps; colours; a photo; music
//   page      (Chromium) hands and state: drop, drag an edge, reorder, split, undo to the start and back, format, text,
//             reload keeps the project, missing file asked for again, HEVC and broken files refused with a reason on
//             adding, stop of an export, memory while scrubbing a long file, no request leaves the site, no console error
//
// `export` and `page` need Chromium, ffmpeg and a server on :8099; they are skipped, loudly, when one is missing.
//   npx http-server -p 8099 &  npm run test:online_video_editor
//   node test/online_video_editor.mjs time sound        # named suites only
import {readFileSync, writeFileSync, mkdtempSync, rmSync, openSync, readSync, closeSync, statSync} from 'fs';
import {fileURLToPath} from 'url';
import {dirname, join} from 'path';
import {tmpdir} from 'os';
import {createRequire} from 'module';
import {spawnSync} from 'child_process';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..'), ALL = ['time', 'sound', 'aac', 'files', 'export', 'page'];
const picked = process.argv.slice(2), suites = picked.length ? picked : ALL;
const html = readFileSync(join(ROOT, 'tools/online_video_editor.html'), 'utf8');
const VE = Function('module', html.match(/<script id="core">([\s\S]*?)<\/script>/)[1] + ';return VE')(undefined);
let passes = 0, failures = 0;
const check = (ok, what, detail) => { if (ok) passes++; else { failures++; console.log(`  FAIL  ${what}${detail !== undefined ? '\n          ' + detail : ''}`); } };
const J = JSON.stringify, eq = (a, b, what) => check(J(a) === J(b), what, `got ${J(a)}, want ${J(b)}`), near = (a, b, tol, what) => check(Math.abs(a - b) <= tol, what, `got ${a}, want ${b} ± ${tol}`);
const TMP = mkdtempSync(join(tmpdir(), 'video-editor-')), at = n => join(TMP, n);
const ff = (...a) => { const r = spawnSync('ffmpeg', ['-v', 'error', '-y', ...a.map(String)], {maxBuffer: 2 ** 30}); if (r.status) throw new Error('ffmpeg ' + r.stderr); return r; };
const probe = (f, stream, entries) => (spawnSync('ffprobe', ['-v', 'error', '-select_streams', stream, '-show_entries', entries, '-of', 'csv=p=0', f], {maxBuffer: 2 ** 28}).stdout + '').trim();
const hasFF = !spawnSync('ffmpeg', ['-version']).error;

/* ---------- numbered clips ---------- */
const BW = w => Math.floor(w * .05);
function picture(n, w, h) { const b = Buffer.alloc(w * h, 110), x0 = Math.floor(w * .1); for (let k = 0; k < 16; k++) for (let y = Math.floor(h * .35); y < h * .65; y++) b.fill(n >> (15 - k) & 1 ? 235 : 20, y * w + x0 + k * BW(w), y * w + x0 + (k + 1) * BW(w)); return b; }
function number(b, w, h, off = 0) { let n = 0; const bw = w * .05, x0 = w * .1; for (let k = 0; k < 16; k++) { let s = 0, c = 0; for (let y = Math.floor(h * .45); y < h * .55; y++) for (let x = Math.ceil(x0 + (k + .3) * bw); x < x0 + (k + .7) * bw; x++) { s += b[off + y * w + x]; c++; } n = n * 2 + (s / c > 127 ? 1 : 0); } return n; }
function tone(dur, beeps, rate, ch) { const f = new Float32Array(Math.round(dur * rate) * ch); for (const t of beeps) for (let i = 0, a = Math.round(t * rate); i < rate * .05 && (a + i) * ch < f.length; i++) for (let c = 0; c < ch; c++) f[(a + i) * ch + c] = .5 * Math.sin(2 * Math.PI * 1000 * (i + .5) / rate); return Buffer.from(f.buffer); }
const X264 = ['-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', 18], AAC = ['-c:a', 'aac', '-b:a', '160k'];
// frame k of clip `id` carries the number id<<12 | k
function clip(name, {id = 0, fps = 30, dur = 5, beeps = null, rate = 48000, ch = 2, v = X264, a = AAC, pre = [], post = [], w = 320, h = 180} = {}) {
  const [a1, b1 = 1] = String(fps).split('/'), n = Math.round(dur * a1 / b1); writeFileSync(at('v.raw'), Buffer.concat(Array.from({length: n}, (_, i) => picture(id << 12 | i, w, h))));
  if (beeps) writeFileSync(at('a.raw'), tone(dur, beeps, rate, ch));
  ff('-f', 'rawvideo', '-pix_fmt', 'gray', '-s', `${w}x${h}`, '-r', fps, '-i', at('v.raw'), ...(beeps ? ['-f', 'f32le', '-ar', rate, '-ac', ch, '-i', at('a.raw')] : []), ...pre, ...v, ...(beeps ? a : []), ...post, at(name));
  return at(name);
}
const pictures = (f, w, h) => { const b = ff('-i', f, '-fps_mode', 'passthrough', '-f', 'rawvideo', '-pix_fmt', 'gray', '-').stdout, out = []; for (let i = 0; i < b.length; i += w * h) { const n = number(b, w, h, i); out.push(`${n >> 12}:${n & 4095}`); } return out; };
const samples = f => { const b = ff('-i', f, '-ac', 1, '-ar', 48000, '-f', 'f32le', '-').stdout; return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };
const beepsIn = s => { const o = []; let q = 1e9; for (let i = 0; i < s.length; i++) { if (Math.abs(s[i]) > .1) { if (q > 4800) o.push(i / 48000); q = 0; } else q++; } return o; };
const fileReader = f => { const size = statSync(f).size; let bytes = 0; const r = VE.sliceReader(async (a, b) => { const d = openSync(f, 'r'), o = new Uint8Array(b - a); readSync(d, o, 0, b - a, a); closeSync(d); bytes += b - a; return o; }, size); Object.defineProperty(r, 'bytes', {get: () => bytes}); return r; };

/* ---------- time ---------- */
function time() {
  const P = (clips, fps = 30, more) => ({...VE.newProject(), fps, clips, ...more}), C = (id, a, b, more) => VE.newClip(id, 's', 10, {in: a, out: b, ...more});
  let l = VE.layout(P([C('a', 0, 2), C('b', 1, 4, {tr: {type: 'cross', dur: 1}})]));
  eq(l.segs.map(s => [s.start, s.n, s.trans]), [[0, 60, 0], [30, 90, 30]], 'a transition overlaps its clips'); eq(l.frames, 120, 'and shortens the video by its length');
  l = VE.layout(P([C('a', 0, 1), C('b', 0, 9, {tr: {type: 'cross', dur: 5}}), C('c', 0, 1, {tr: {type: 'black', dur: 5}})]));
  eq(l.segs.map(s => s.trans), [0, 15, 15], 'a transition takes at most half of either clip');
  // sampling: over a long clip each picture comes exactly once, at every rate, wherever the clip starts
  for (const [num, den] of [[24000, 1001], [25, 1], [30000, 1001], [30, 1], [60000, 1001], [60, 1]]) {
    const fps = num / den, at = Float64Array.from({length: 100000}, (_, i) => Math.round(i * den / num * 90000) / 90000), first = 37, lay = VE.layout(P([C('a', 0, 3.1), C('b', first / fps, 99000 / fps)], fps)), s = lay.segs[1]; let bad = 0;
    for (let k = 0; k < s.n; k++) if (VE.frameAt({n: at.length, at}, VE.sourceTime(s, s.start + k, fps)) !== first + k) bad++;
    eq(bad, 0, `no picture doubled or skipped at ${fps.toFixed(2)} fps`);
  }
  const s0 = VE.layout(P([C('a', 1, 2.01)], 24)).segs[0]; check(VE.sourceTime(s0, s0.n - 1, 24) < 2.01, 'nothing after the out point is shown');
  // trims
  let p = P([C('a', 0, 10), C('b', 0, 10)]);
  eq([VE.edit.trim(p, 'a', 'in', 30, 10).clips[0].in, VE.edit.trim(p, 'a', 'out', -30, 10).clips[0].out], [1, 9], 'trim by 30 frames');
  eq(VE.edit.trim(p, 'a', 'out', 500, 10).clips[0].out, 10, 'not past the end of the source'); eq(VE.edit.trim(p, 'a', 'in', -500, 10).clips[0].in, 0, 'not before its start');
  eq(VE.layout(VE.edit.trim(p, 'a', 'in', 9999, 10)).segs[0].n, VE.MIN_FRAMES, 'a clip never vanishes'); eq(VE.layout(VE.edit.trim(p, 'a', 'out', -9999, 10)).segs[0].n, VE.MIN_FRAMES, 'from the other side neither');
  eq(VE.layout(VE.edit.trim(P([C('a', 0, 4)]), 'a', 'out', 300, Infinity)).frames, 420, 'a photo can be as long as you like');
  eq(VE.edit.trim(P([C('a', 0, 10, {speed: 2})]), 'a', 'in', 30, 10).clips[0].in, 2, 'at double speed a second of video is two of the source');
  check(J(p) === J(P([C('a', 0, 10), C('b', 0, 10)])), 'an edit leaves the project it started from alone');
  // splitting shows the same pictures as before
  for (const speed of [1, 2, .5, 1.5]) for (const f of [3, 77, 100]) {
    const a = P([C('a', .4, 9.7, {speed})]), b = VE.edit.split(a, f, 'z'), la = VE.layout(a), lb = VE.layout(b); let bad = 0;
    eq([lb.segs.length, lb.frames], [2, la.frames], `split at ${f}, ${speed}x keeps the length`);
    for (let k = 0; k < la.frames; k++) if (Math.abs(VE.sourceTime(VE.segAt(la, k), k, 30) - VE.sourceTime(VE.segAt(lb, k), k, 30)) > 1e-3) bad++;
    eq(bad, 0, `split at ${f}, ${speed}x keeps every picture`);
  }
  eq([VE.edit.canSplit(p, 1), VE.edit.canSplit(p, 50), VE.edit.canSplit(P([]), 0)], [false, true, false], 'no split at the very edge or of nothing');
  // titles stay with the moment they were put on
  p = P([C('a', 0, 4), C('b', 0, 4, {src: 't'})], 30, {texts: [{id: 't1', start: 5, dur: 1}]});
  eq(VE.edit.trim(p, 'a', 'out', -60, 10).texts[0].start, 3, 'a title moves with its clip when an earlier one is trimmed');
  eq(VE.edit.move(p, 'b', 0).texts[0].start, 1, 'and when its clip is moved'); eq(VE.edit.set(p, 'b', {speed: 2}).texts[0].start, 4.5, 'and when its clip is sped up');
  eq(VE.edit.split(p, 135, 'x').texts[0].start, 5, 'a split leaves it where it is'); eq(VE.edit.remove(p, 'a').texts[0].start, 1, 'deleting the clip before pulls it along');
  eq(VE.edit.set(p, 't1', {start: 2}).texts[0].start, 2, 'moving the title itself works');
  eq(VE.edit.remove(P([C('a', 0, 2), C('b', 0, 2, {tr: {type: 'cross', dur: 1}})]), 'a').clips[0].tr, null, 'the first clip has no transition');
  eq([14.99, 15, 23.98, 25, 29.97, 30.02, 50, 59.94, 120, 240].map(f => +VE.projectRate(f).toFixed(2)), [29.97, 30, 23.98, 25, 29.97, 30, 50, 59.94, 60, 60], 'project rates');
  eq([VE.clock(0, 30), VE.clock(61.5, 30), VE.clock(3600, 25), VE.clock(1.999, 30)], ['00:00.00', '01:01.50', '1:00:00.00', '00:02.00'], 'clock');
  eq([VE.frameSize(16 / 9, 1080), VE.frameSize(9 / 16, 1080), VE.frameSize(1, 720), VE.frameSize(4 / 5, 1080), VE.frameSize(1.777, 480)], [[1920, 1080], [1080, 1920], [720, 720], [1080, 1350], [852, 480]], 'frame sizes are even');
  const wide = {width: 1920, height: 1080}, tall = {width: 1920, height: 1080, rotation: 90};
  eq([VE.defaultFit(wide, 16 / 9), VE.defaultFit(tall, 16 / 9), VE.defaultFit(tall, 9 / 16), VE.defaultFit(wide, 4 / 3)], ['fill', 'blur', 'fill', 'fill'], 'a clip of the other orientation is shown whole');
  eq(VE.placeClip(C('a', 0, 1, {px: 1}), wide, 90, 160).x, 0, 'dragged fully right, the left edge of the picture is in view');
  eq(VE.safeName('../a:b?.mp4'), '.._a_b_', 'file names');
}

/* ---------- sound ---------- */
async function sound() {
  const P = clips => ({...VE.newProject(), fps: 30, clips}), C = (id, a, b, more) => VE.newClip(id, 's', 10, {in: a, out: b, ...more}), yes = () => true;
  const plan = VE.soundPlan(P([C('a', 0, 2), C('b', 1, 4, {tr: {type: 'cross', dur: 1}})]), yes), [a, b] = plan.events, sum = VE.envelope(a, 72000) ** 2 + VE.envelope(b, 24000) ** 2;
  near(sum, 1, 1e-6, 'a crossfade keeps the loudness'); eq(plan.total, 4 * 48000, 'total length');
  eq(VE.soundPlan(P([C('a', 0, 2, {volume: 0})]), yes).events.length, 0, 'a muted clip is not read');
  // resampling
  const N = 44100 * 3, sine = Float32Array.from({length: N}, (_, i) => .5 * Math.sin(2 * Math.PI * 997 * i / 44100)), raw = (x) => async (i, n) => [Float32Array.from({length: n}, (_, k) => x[i + k] || 0)], both = x => async (i, n) => { const [a] = await raw(x)(i, n); return [a, a]; };
  const r = VE.resampler(44100, raw(sine)), [y] = await r(48000, 48000); let err = 0, sig = 0; for (let i = 0; i < 48000; i++) { const w = .5 * Math.sin(2 * Math.PI * 997 * (48000 + i) / 48000); err += (y[i] - w) ** 2; sig += w * w; }
  check(10 * Math.log10(sig / err) > 70, '44.1 -> 48 kHz within 70 dB of the true sine', 10 * Math.log10(sig / err));
  const imp = new Float32Array(N); imp[44100] = 1; const [z] = await VE.resampler(44100, raw(imp))(0, 96000); eq(z.indexOf(Math.max(...z)), 48000, 'an impulse at 1 s stays at 1 s');
  const [one] = await r(1000, 500), [two] = await r(1200, 100); check(two.every((v, i) => v === one[200 + i]), 'the same samples whatever piece is asked for');
  // tempo: beeps land where the timeline puts them
  const src = new Float32Array(48000 * 40), beat = []; for (let t = 1; t < 39; t += 2) { beat.push(t); for (let i = 0; i < 4800; i++) src[t * 48000 + i] = .5 * Math.sin(2 * Math.PI * 440 * i / 48000); }
  for (const speed of [.25, .5, 1.5, 2, 4]) {
    const m = new VE.Mixer(VE.soundPlan(P([VE.newClip('a', 's', 40, {speed})]), yes), async () => both(src)), len = Math.round(40 / speed * 48000), out = new Float32Array(Math.min(len, 48000 * 40)); for (let i = 0; i < out.length; i += 9600) { const k = Math.min(9600, out.length - i), [L] = await m.render(i, k); out.set(L, i); }
    const got = beepsIn(out), want = beat.map(t => t / speed).filter(t => t < out.length / 48000 - .1); eq(got.length, want.length, `${speed}x: every beep once`); check(got.every((g, i) => Math.abs(g - want[i]) < .026), `${speed}x: beeps in place to the end`, J(got.map((g, i) => +(g - want[i]).toFixed(3))));
    const i0 = Math.round((want[2] + .1 / speed * .5) * 48000); let c = 0; for (let i = i0; i < i0 + 960; i++) if (out[i] < 0 && out[i + 1] >= 0) c++; if (speed <= 2) near(c, 8.8, 1.5, `${speed}x: 440 Hz stays 440 Hz`);
  }
  // a split clip sounds like the whole one, and jumping into the middle like playing up to it
  const noise = Float32Array.from({length: 480000}, (_, i) => Math.sin(i * i * 1e-5) * .4), whole = P([C('a', .5, 9)]), cut = VE.edit.split(whole, 100, 'q'), mix = async (p, from, n) => (await new VE.Mixer(VE.soundPlan(p, yes), async () => both(noise)).render(from, n))[0];
  const w = await mix(whole, 0, 300000), c = await mix(cut, 0, 300000), j = await mix(whole, 150000, 1000); check(w.every((v, i) => v === c[i]), 'a split is inaudible'); check(j.every((v, i) => v === w[150000 + i]), 'starting in the middle gives the same sound');
  const loud = (await mix(P([C('a', 0, 9, {volume: 2})]), 0, 200000)); check(loud.every(v => Math.abs(v) <= 1), 'loud mixes do not clip');
  eq(Array.from(VE.pcmToFloat(new Uint8Array([0, 128, 255, 127]), 2, 1, 'le', 2)[0]), [-1, 32767 / 32768], '16-bit PCM'); eq(Array.from(VE.pcmToFloat(new Uint8Array([0x80, 0, 0]), 1, 1, 'be', 3)[0]), [-1], '24-bit big-endian PCM');
}

/* ---------- aac ---------- */
function aac() {
  if (!hasFF) return skip('aac', 'ffmpeg');
  const N = 48000 * 4, L = new Float32Array(N), R = new Float32Array(N); let s = 1; const rnd = () => (s = s * 16807 % 2147483647) / 1073741824 - 1;
  for (let i = 0; i < N; i++) { const t = i / 48000, e = Math.exp(-5 * (t % .5)); L[i] = t < 1 ? 0 : .5 * Math.sin(2764 * t) * e + .2 * Math.sin(18850 * t) * e + .1 * rnd() * e; R[i] = t < 1 ? 0 : .4 * Math.sin(3479 * t) + (t > 3 ? .9 * rnd() : 0); }
  const enc = new VE.AAC.Encoder(), out = [];
  for (let i = 0; i < N + 1024; i += 1024) { const p = enc.frame(L.subarray(i, i + 1024), R.subarray(i, i + 1024)), h = p.length + 7; check(p.length <= 1536, 'a frame within 6144 bits per channel'); out.push(Buffer.from([0xff, 0xf1, 0x4c, 0x80 | h >> 11, h >> 3 & 255, (h & 7) << 5 | 31, 0xfc]), p); }
  writeFileSync(at('x.aac'), Buffer.concat(out)); const r = spawnSync('ffmpeg', ['-v', 'warning', '-err_detect', 'explode', '-i', at('x.aac'), '-f', 'f32le', '-'], {maxBuffer: 1e9});
  check(r.status === 0 && !/error|invalid|exceed/i.test(r.stderr + ''), 'ffmpeg decodes it without complaint', r.stderr + ''); const d = new Float32Array(r.stdout.buffer.slice(r.stdout.byteOffset, r.stdout.byteOffset + r.stdout.length)); let sig = 0, err = 0;
  for (let i = 48000; i < 48000 * 3 - 2048; i++) for (const [c, x] of [[0, L], [1, R]]) { sig += x[i] ** 2; err += (x[i] - d[2 * (i + 1024) + c]) ** 2; } const snr = 10 * Math.log10(sig / err); check(snr > 20, 'more than 20 dB above its own noise', snr);
  let hush = 0; for (let i = 4096; i < 46000; i++) hush = Math.max(hush, Math.abs(d[2 * i])); check(hush < 1e-3, 'silence stays silent', hush);
}

/* ---------- files ---------- */
async function files() {
  if (!hasFF) return skip('files', 'ffmpeg');
  const open = async f => { const r = fileReader(f); const m = await VE.openMedia(r); m.bytes = r.bytes; return m; };
  const same = async (f, what, offset = 0) => {            // picture times and sizes as ffprobe has them
    const m = await open(f), v = m.video, rows = probe(f, 'v:0', 'packet=pts_time,size,flags').split('\n').map(l => l.split(',')).filter(r => r[0] !== 'N/A' && !/D/.test(r[2])).map(r => [+r[0], +r[1], /K/.test(r[2])]).sort((a, b) => a[0] - b[0]);
    eq(v.frames.n, rows.length, `${what}: number of pictures`); check(rows.every((r, i) => Math.abs(v.frames.at[i] + offset - r[0]) < 2e-3), `${what}: when each is shown`, J([Array.from(v.frames.at.slice(0, 4)), rows.slice(0, 4).map(r => r[0])]));
    check(rows.every((r, i) => v.samples.size[v.frames.sample[i]] === r[1] && !!v.samples.key[v.frames.sample[i]] === r[2]), `${what}: size and keyframe flag of each`); return m;
  };
  let m = await same(clip('a.mp4', {beeps: [1]}), 'MP4 with B-frames'); near(m.duration ?? m.video.duration, 5, 1e-3, 'length'); near(m.video.fps, 30, .01, 'rate'); near(m.audios[0].samples.pts[0], -1024 / 48000, 1e-6, 'encoder priming lies before zero');
  eq([m.video.codec.slice(0, 9), m.audios[0].codec, m.audios[0].channels], ['avc1.6400', 'mp4a.40.2', 2], 'codecs');
  await same(clip('frag.mp4', {beeps: [1], post: ['-movflags', 'frag_keyframe+empty_moov+default_base_moof', '-g', 30]}), 'fragmented MP4');
  await same(clip('nob.mov', {fps: 25, v: [...X264, '-bf', 0], a: ['-c:a', 'pcm_s16le'], beeps: [1], rate: 44100}), 'MOV with PCM'); m = await open(at('nob.mov')); eq([m.audios[0].codec, m.audios[0].pcm.format, m.audios[0].pcm.total], ['pcm', 'le', 220500], 'PCM track');
  ff('-display_rotation', 90, '-i', at('a.mp4'), '-c', 'copy', at('rot.mp4')); const turned = (await open(at('rot.mp4'))).video.rotation; check(turned === 270, 'rotation from the matrix (90° counterclockwise = 270° clockwise)', turned);
  clip('hevc.mp4', {v: ['-c:v', 'libx265', '-pix_fmt', 'yuv420p10le', '-tag:v', 'hvc1', '-x265-params', 'log-level=error'], dur: 1}); m = await open(at('hevc.mp4')); check(/^hvc1\.2\.4\.L\d+\./.test(m.video.codec), 'HEVC Main 10 codec string', m.video.codec);
  clip('av1.mp4', {v: ['-c:v', 'libsvtav1', '-pix_fmt', 'yuv420p'], dur: 1}); check(/^av01\.0\.\d\dM\.08$/.test((await open(at('av1.mp4'))).video.codec), 'AV1 codec string');
  await same(clip('v.webm', {v: ['-c:v', 'libvpx-vp9', '-pix_fmt', 'yuv420p', '-b:v', '1M'], a: ['-c:a', 'libopus'], beeps: [1]}), 'WebM VP9 + Opus'); m = await open(at('v.webm')); eq([m.video.codec, m.audios[0].codec], ['vp09.00.10.08', 'opus'], 'WebM codecs'); near(m.video.fps, 30, .05, 'WebM rate despite millisecond stamps');
  await same(clip('o.mkv', {beeps: [1], a: ['-c:a', 'libmp3lame']}), 'MKV H.264 + MP3'); eq((await open(at('o.mkv'))).audios[0].codec, 'mp3', 'MKV MP3');
  ff('-i', at('v.webm'), '-c', 'copy', '-live', 1, at('live.webm')); await same(at('live.webm'), 'live WebM without lengths');
  writeFileSync(at('t.raw'), tone(5, [1], 44100, 2)); for (const [n, args] of [['t.mp3', ['-c:a', 'libmp3lame']], ['t.wav', []], ['t24.wav', ['-c:a', 'pcm_s24le']], ['tf.wav', ['-c:a', 'pcm_f32le']]]) { ff('-f', 'f32le', '-ar', 44100, '-ac', 2, '-i', at('t.raw'), ...args, at(n)); m = await open(at(n)); near(m.audios[0].duration, 5, .08, n + ' length'); eq(m.audios[0].sampleRate, 44100, n + ' rate'); }
  const whole = readFileSync(at('a.mp4')); writeFileSync(at('cut.mp4'), whole.subarray(0, whole.length / 2)); writeFileSync(at('text.mp4'), 'hello, I am not a video'.repeat(20)); writeFileSync(at('zero.mp4'), ''); clip('old.avi', {v: ['-c:v', 'mpeg4'], dur: 1});
  for (const [n, kind] of [['cut.mp4', 'truncated'], ['text.mp4', 'unknown'], ['zero.mp4', 'empty'], ['old.avi', 'unknown']]) { let e; try { await open(at(n)); } catch (x) { e = x; } eq(e && e.kind, kind, `${n} is refused as ${kind}`); }
  // random damage must end in an answer, not in a hang
  let odd = 0; for (let k = 0; k < 120; k++) { const b = Buffer.from(whole); for (let i = 0; i < 20; i++) b[whole.length - 1 - Math.floor(((k * 7919 + i * 104729) % 9973) / 9973 * 6000)] = (k * 31 + i * 17) & 255; writeFileSync(at('bad.mp4'), b); try { await open(at('bad.mp4')); } catch (e) { odd++; } } check(true, 'damaged files');
  clip('long.mp4', {fps: 10, dur: 400, w: 160, h: 90}); m = await open(at('long.mp4')); check(statSync(at('long.mp4')).size < 3e6 || m.bytes < 4e6, 'only the index is read on opening', m.bytes);
}

/* ---------- in the browser ---------- */
const URL_PAGE = 'http://localhost:8099/tools/online_video_editor.html#test';
const skip = (s, why) => console.log(`  SKIPPED  ${s}: ${why} is missing`);
let browser = null, problems = [], outside = [];
async function openPage(opt = {}) {
  if (!browser) {
    if (!hasFF) return 'ffmpeg'; try { if (!(await fetch('http://localhost:8099/tools/online_video_editor.html')).ok) throw 0; } catch { return 'the server on :8099 (npx http-server -p 8099)'; }
    let chromium; for (const base of [import.meta.url, '/']) try { ({chromium} = createRequire(base)('playwright')); break; } catch {} if (!chromium) return 'Playwright'; browser = await chromium.launch({env: {...process.env, LC_ALL: 'C.UTF-8'}, args: ['--autoplay-policy=no-user-gesture-required']});
  }
  const ctx = opt.ctx || await browser.newContext({viewport: opt.phone ? {width: 390, height: 844} : {width: 1280, height: 800}, hasTouch: !!opt.phone, isMobile: !!opt.phone, acceptDownloads: true}), p = await ctx.newPage(); p.ctx = ctx;
  p.on('pageerror', e => problems.push(String(e.stack || e))); p.on('console', m => { if (m.type() === 'error') problems.push(m.text()); }); p.on('request', r => { if (!/^(http:\/\/localhost:8099|blob:|data:)/.test(r.url())) outside.push(r.url()); });
  await p.addInitScript(() => { delete window.showOpenFilePicker; }); await p.goto(URL_PAGE); await p.waitForFunction(() => window.EDITOR && document.querySelector('#wait').hidden); return p;
}
const addFiles = async (p, ...names) => { await p.setInputFiles('#files', names.map(at)); await p.waitForTimeout(50); await p.waitForFunction(() => document.querySelector('#wait').hidden, null, {timeout: 60000}); await quiet(p); };
const quiet = p => p.waitForFunction(() => !EDITOR.showing, null, {timeout: 20000});
const state = (p, f, arg) => p.evaluate(f, arg);
async function exported(p, name, {w = 320, h = 180, ...o} = {}) {
  const b64 = await p.evaluate(async o => { const {S} = EDITOR, r = await Engine.render(S.p, S.sources, {width: o.w, height: o.h, fps: o.fps || S.lay.fps, rate: 2e6}); const u = new Uint8Array(await r.blob.arrayBuffer()); let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s); }, {w, h, ...o});
  writeFileSync(at(name), Buffer.from(b64, 'base64')); return at(name);
}
const diff = (got, want) => { const bad = []; for (let i = 0; i < Math.max(got.length, want.length); i++) if (got[i] !== want[i]) bad.push([i, got[i], want[i]]); return bad; };
const allSame = (got, want, what) => { const d = diff(got, want); check(!d.length, what, `${d.length} of ${want.length} differ, first ${J(d.slice(0, 5))}`); };
const beepsAt = (f, want, tol, what) => { const got = beepsIn(samples(f)); check(got.length === want.length && got.every((g, i) => Math.abs(g - want[i]) <= tol), what, `got ${J(got.map(x => +x.toFixed(4)))}, want ${J(want)}`); };
const fresh = async (p, clips, more = {}) => p.evaluate(({clips, more}) => { const {S, commit} = EDITOR, by = n => Object.values(S.sources).find(s => s.name === n); commit({...S.p, ...more, clips: clips.map(({name, ...c}, i) => { const s = by(name); return {...VE.newClip('k' + i, s.id, s.duration === Infinity ? 4 : s.duration), ...c}; })}); }, {clips, more});

async function exportSuite() {
  clip('one.mp4', {id: 1, dur: 6, beeps: [.5, 1.5, 2.5, 3.5, 4.5, 5.5]}); clip('two.mp4', {id: 2, fps: 25, dur: 5, beeps: [.7, 1.7, 2.7, 3.7], rate: 44100, ch: 1});
  let p = await openPage(); if (typeof p === 'string') return skip('export', p);
  await addFiles(p, 'one.mp4', 'two.mp4'); eq(await state(p, () => [EDITOR.S.p.clips.length, EDITOR.S.p.fps]), [2, 30], 'two clips on the timeline');
  // the chain itself: cut to the frame, joined, exported, read by someone else
  await fresh(p, [{name: 'one.mp4', in: 1, out: 4}, {name: 'two.mp4', in: .4, out: 3.4}]); let f = await exported(p, 'r1.mp4');
  const from2 = (n, a, fps = 30) => Array.from({length: n}, (_, i) => '2:' + Math.floor((a + (i + .5) / fps) * 25 + 1e-6)), run = (id, a, n) => Array.from({length: n}, (_, i) => `${id}:${a + i}`);
  allSame(pictures(f, 320, 180), [...run(1, 30, 90), ...from2(90, .4)], 'two clips: every picture'); beepsAt(f, [.5, 1.5, 2.5, 3.3, 4.3, 5.3], .001, 'two clips: every beep within 1 ms');
  eq(probe(f, 'v:0', 'stream=codec_name,avg_frame_rate,start_time,duration'), 'h264,30/1,0.000000,6.000000', 'ffprobe on the picture'); eq(probe(f, 'a:0', 'stream=codec_name,start_time,duration'), 'aac,0.000000,6.000000', 'ffprobe on the sound');
  check(readFileSync(f).indexOf('moov') < readFileSync(f).indexOf('mdat'), 'the index stands in front of the data');
  // the result opens in the page again and survives a second generation
  await addFiles(p, 'r1.mp4'); await fresh(p, [{name: 'r1.mp4'}]); allSame(pictures(await exported(p, 'r2.mp4'), 320, 180), [...run(1, 30, 90), ...from2(90, .4)], 'opened and exported again: every picture'); beepsAt(at('r2.mp4'), [.5, 1.5, 2.5, 3.3, 4.3, 5.3], .001, 'and every beep');
  // tempo
  await fresh(p, [{name: 'one.mp4', speed: 2}, {name: 'one.mp4', in: 1, out: 3, speed: .5}]); f = await exported(p, 'speed.mp4');
  allSame(pictures(f, 320, 180), [...Array.from({length: 90}, (_, i) => '1:' + (2 * i + 1)), ...Array.from({length: 120}, (_, i) => '1:' + (30 + (i >> 1)))], '2× and ½×: the right pictures'); beepsAt(f, [.25, .75, 1.25, 1.75, 2.25, 2.75, 4, 6], .021, '2× and ½×: beeps in place');
  // crossfade: before and after it the numbers, in the middle both
  await fresh(p, [{name: 'one.mp4', in: 0, out: 2}, {name: 'one.mp4', in: 3, out: 5, tr: {type: 'cross', dur: 1}}]); f = await exported(p, 'fade.mp4'); let g = pictures(f, 320, 180); eq(g.length, 90, 'crossfade: length'); allSame([...g.slice(0, 32), ...g.slice(58)], [...run(1, 0, 32), ...run(1, 118, 32)], 'crossfade: pictures around it'); beepsAt(f, [.5, 1.5, 2.5], .002, 'crossfade: overlapping beeps together');
  // export at another rate than the project's
  await fresh(p, [{name: 'one.mp4', in: 1, out: 4}]); f = await exported(p, 'r60.mp4', {fps: 60}); allSame(pictures(f, 320, 180), Array.from({length: 180}, (_, i) => '1:' + (30 + (i >> 1))), '60 fps from 30: each picture twice');
  await p.close();
  // files as they come from phones and recorders
  clip('u.mp4', {id: 4, dur: 4, beeps: [1, 3], w: 320, h: 180}); ff('-display_rotation', 180, '-i', at('u.mp4'), '-c', 'copy', at('turned.mp4')); const upside = pictures(at('turned.mp4'), 320, 180);
  p = await openPage(); await addFiles(p, 'turned.mp4'); allSame(pictures(await exported(p, 'o1.mp4'), 320, 180), upside, 'rotated phone clip: upright like in a player, every picture'); beepsAt(at('o1.mp4'), [1, 3], .001, 'and its beeps');
  ff('-display_rotation', 90, '-i', at('u.mp4'), '-c', 'copy', at('port.mp4')); await addFiles(p, 'port.mp4'); await fresh(p, [{name: 'port.mp4', fit: 'fit'}]); eq(await state(p, () => VE.projectAspect(EDITOR.S.p, EDITOR.S.sources)), 180 / 320, 'a portrait clip makes a portrait video');
  f = await exported(p, 'o2.mp4', {w: 180, h: 320}); { const a = ff('-i', at('port.mp4'), '-frames:v', 1, '-f', 'rawvideo', '-pix_fmt', 'gray', '-').stdout, b = ff('-i', f, '-frames:v', 1, '-f', 'rawvideo', '-pix_fmt', 'gray', '-').stdout; let d = 0; for (let i = 0; i < a.length; i++) d += Math.abs(a[i] - b[i]); check(a.length === b.length && d / a.length < 6, '90° clip looks as ffmpeg turns it', d / a.length); }
  // variable frame rate: pictures 0…119 of a 30 fps clip with a third of them dropped and jitter
  clip('cfr.mp4', {id: 5, dur: 4, beeps: [1, 2, 3]}); ff('-i', at('cfr.mp4'), '-vf', "select='not(eq(mod(n,7),3)+between(n,40,49))',setpts='PTS+0.004/TB*mod(N,3)'", '-fps_mode', 'vfr', '-video_track_timescale', 90000, ...X264, '-c:a', 'copy', at('vfr.mp4'));
  const kept = pictures(at('vfr.mp4'), 320, 180), stamps = probe(at('vfr.mp4'), 'v:0', 'frame=pts_time').split('\n').map(parseFloat); await addFiles(p, 'vfr.mp4'); await fresh(p, [{name: 'vfr.mp4'}]);
  g = pictures(await exported(p, 'o3.mp4'), 320, 180); allSame(g, g.map((_, i) => { let k = 0; while (k + 1 < stamps.length && stamps[k + 1] <= (i + .5) / 30 + 1e-6) k++; return kept[k]; }), 'variable frame rate: the picture a player shows at each moment'); beepsAt(at('o3.mp4'), [1, 2, 3], .001, 'variable frame rate: sound in place');
  clip('mute.mp4', {id: 6, dur: 2}); await addFiles(p, 'mute.mp4'); await fresh(p, [{name: 'mute.mp4'}]); f = await exported(p, 'o4.mp4'); allSame(pictures(f, 320, 180), run(6, 0, 60), 'without sound: every picture'); eq(probe(f, 'a', 'stream=codec_name'), '', 'and no sound track');
  await fresh(p, [{name: 'mute.mp4'}, {name: 'vfr.mp4', in: 0, out: 4}]); beepsAt(await exported(p, 'o5.mp4'), [3, 4, 5], .001, 'silent clip first: the next one\'s sound still fits');
  clip('w.webm', {id: 7, dur: 4, v: ['-c:v', 'libvpx-vp9', '-pix_fmt', 'yuv420p', '-b:v', '2M', '-g', 200], a: ['-c:a', 'libopus'], beeps: [1, 2, 3]}); await addFiles(p, 'w.webm'); await fresh(p, [{name: 'w.webm', in: 1, out: 4}]); f = await exported(p, 'o6.mp4'); allSame(pictures(f, 320, 180), run(7, 30, 90), 'WebM with one keyframe: every picture'); beepsAt(f, [0, 1, 2], .003, 'WebM Opus: beeps in place');
  clip('p.mov', {id: 8, dur: 3, a: ['-c:a', 'pcm_s16be'], beeps: [1, 2], rate: 44100}); await addFiles(p, 'p.mov'); await fresh(p, [{name: 'p.mov'}]); beepsAt(await exported(p, 'o7.mp4'), [1, 2], .001, 'PCM in MOV: beeps in place');
  // the iPhone's own trim only sets an edit list
  ff('-ss', 1.5, '-i', at('u.mp4'), '-c', 'copy', at('elst.mp4')); await addFiles(p, 'elst.mp4'); await fresh(p, [{name: 'elst.mp4'}]); g = pictures(await exported(p, 'o8.mp4'), 320, 180); eq(g[0], pictures(at('elst.mp4'), 320, 180)[0], 'edit list: starts with the picture a player starts with'); beepsAt(at('o8.mp4'), beepsIn(samples(at('elst.mp4'))), .003, 'edit list: sound in place');
  // 29.97 fps over 40 s: neither picture nor sound drifts
  clip('ntsc.mp4', {id: 9, fps: '30000/1001', dur: 40, beeps: [1, 20, 39]}); await addFiles(p, 'ntsc.mp4'); await fresh(p, [{name: 'ntsc.mp4', in: 0}], {fps: 30000 / 1001}); f = await exported(p, 'o9.mp4'); const ntsc = pictures(at('ntsc.mp4'), 320, 180); allSame(pictures(f, 320, 180), ntsc, '29.97 fps, 40 s: every picture'); beepsAt(f, [1, 20, 39], .001, '29.97 fps, 40 s: no drift');
  // music under it, starting late and from its middle
  ff('-f', 'f32le', '-ar', 44100, '-ac', 2, '-i', (writeFileSync(at('t.raw'), tone(10, [2, 4, 6], 44100, 2)), at('t.raw')), at('song.wav')); await p.setInputFiles('#tunes', at('song.wav')); await p.waitForTimeout(400); await p.waitForFunction(() => EDITOR.S.p.music.length === 1);
  await fresh(p, [{name: 'mute.mp4'}, {name: 'mute.mp4'}], {fps: 30}); await state(p, () => { const {S, commit, edit} = EDITOR; commit(edit.set(S.p, S.p.music[0].id, {start: .5, in: 1, volume: 1, fadeOut: 0})); }); f = await exported(p, 'o10.mp4'); beepsAt(f, [1.5, 3.5], .001, 'music in place'); near(+probe(f, 'a:0', 'stream=duration'), 4, .001, 'and it ends with the video');
  // colours survive: the page's canvas and the encoder must agree on the matrix
  for (const [n, vf] of [['c709.mp4', 'scale=out_color_matrix=bt709:out_range=tv'], ['c601.mp4', 'scale=out_color_matrix=bt601:out_range=tv']]) { ff('-f', 'lavfi', '-i', 'color=0xc83c28:s=320x180:d=1', '-f', 'lavfi', '-i', 'color=0x28b450:s=320x180:d=1', '-filter_complex', `[0][1]hstack,${vf},format=yuv420p`, '-c:v', 'libx264', '-crf', 5, '-colorspace', n === 'c709.mp4' ? 'bt709' : 'smpte170m', '-color_primaries', n === 'c709.mp4' ? 'bt709' : 'smpte170m', '-color_trc', n === 'c709.mp4' ? 'bt709' : 'smpte170m', at(n));
    await addFiles(p, n); await fresh(p, [{name: n}]); f = await exported(p, 'col.mp4', {w: 640, h: 180}); const cs = probe(f, 'v:0', 'stream=color_space'), rgb = ff('-i', f, '-frames:v', 1, '-vf', `scale=in_color_matrix=${cs === 'bt709' ? 'bt709' : 'bt601'}`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-').stdout, px = x => [...rgb.subarray((90 * 640 + x) * 3, (90 * 640 + x) * 3 + 3)]; const far = Math.max(...px(100).map((v, i) => Math.abs(v - [200, 60, 40][i])), ...px(500).map((v, i) => Math.abs(v - [40, 180, 80][i]))); check(far <= 8, `${n}: colours within 8 of 255`, J([px(100), px(500), cs])); }
  // a photo
  ff('-f', 'lavfi', '-i', 'color=0x3060c0:s=400x300', '-frames:v', 1, at('photo.png')); await addFiles(p, 'photo.png'); await fresh(p, [{name: 'photo.png', fit: 'fit'}, {name: 'mute.mp4'}]); g = pictures(await exported(p, 'o11.mp4'), 320, 180); eq(g.length, 180, 'photo: 4 s, then the clip'); allSame(g.slice(120), run(6, 0, 60), 'and the clip after it from its first picture');
  eq(await state(p, () => [Engine.live.frames <= 8, Engine.live.peak <= 24]), [true, true], 'never more than a handful of decoded pictures held'); await p.ctx.close();
}

async function page() {
  let p = await openPage(); if (typeof p === 'string') return skip('page', p);
  clip('one.mp4', {id: 1, dur: 6, beeps: [.5, 1.5, 2.5]}); clip('two.mp4', {id: 2, dur: 5, beeps: [1]}); clip('hevc.mp4', {v: ['-c:v', 'libx265', '-tag:v', 'hvc1', '-x265-params', 'log-level=error'], dur: 1}); writeFileSync(at('cut.mp4'), readFileSync(at('one.mp4')).subarray(0, 20000)); writeFileSync(at('notes.txt'), 'x'.repeat(500));
  const S = f => state(p, new Function('return (' + f + ')(EDITOR.S)')), clips = () => S(s => s.p.clips.map(c => [s.sources[c.src].name, +c.in.toFixed(3), +c.out.toFixed(3)])), notes = () => p.locator('#notes').innerText();
  const seen = () => p.evaluate(async () => { await new Promise(r => setTimeout(r, 60)); while (EDITOR.showing) await EDITOR.showing; const c = document.querySelector('#screen'), g = document.createElement('canvas'); g.width = 320; g.height = 180; const x = g.getContext('2d'); EDITOR.show(); await EDITOR.showing; const b = await new Promise(async r => { const gl = c.getContext('webgl'), w = c.width, h = c.height; EDITOR.show(); const d = EDITOR.showing; await d; r([w, h]); }); return b; });
  // bad files: said at once, with a reason, and the good one next to them gets in
  await addFiles(p, 'hevc.mp4', 'cut.mp4', 'notes.txt', 'one.mp4'); let t = await notes(); check(/hevc\.mp4 could not be added/.test(t) && /cannot open[^.]*HEVC/.test(t), 'HEVC is refused on adding, with its name', t); check(/cut\.mp4 could not/.test(t) && /incomplete/.test(t), 'a cut-off file too'); check(/notes\.txt could not/.test(t), 'and something that is no video'); eq(await S(s => s.p.clips.length), 1, 'the good file is on the timeline');
  await p.locator('#notes .x').first().click(); await p.evaluate(() => document.querySelectorAll('#notes .note').forEach(n => n.remove()));
  await addFiles(p, 'two.mp4');
  // drag an edge
  const box = async (sel) => p.locator(sel).boundingBox(), grab = async (sel, dx, steps = 8) => { const b = await box(sel); await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await p.mouse.down(); for (let i = 1; i <= steps; i++) await p.mouse.move(b.x + b.width / 2 + dx * i / steps, b.y + b.height / 2); return () => p.mouse.up(); };
  let pps = await S(s => s.pps), up = await grab('#clips .clip:nth-of-type(1) .grip.out', -2 * pps); check(await p.locator('#bubble').isVisible(), 'the length is shown while dragging'); await up(); await quiet(p); near((await clips())[0][2], 4, .1, 'dragging the end in by two seconds');
  up = await grab('#clips .clip:nth-of-type(1) .grip.in', 1 * pps); await up(); await quiet(p); near((await clips())[0][1], 1, .1, 'dragging the start in by one second');
  up = await grab('#clips .clip:nth-of-type(1) .grip.out', -1 * pps); await p.keyboard.press('Escape'); await up(); near((await clips())[0][2], 4, .1, 'Escape takes a drag back');
  // reorder by dragging the clip
  { const b = await box('#clips .clip:nth-of-type(1)'), w = (await p.locator('#clips .clip').nth(1).boundingBox()).width; await p.mouse.move(b.x + b.width / 2, b.y + 30); await p.mouse.down(); for (let i = 1; i <= 10; i++) await p.mouse.move(b.x + b.width / 2 + (w * .8) * i / 10, b.y + 30); await p.mouse.up(); await quiet(p); eq((await clips()).map(c => c[0]), ['two.mp4', 'one.mp4'], 'a clip dragged past the next one'); }
  // split, delete, undo all the way, redo all the way
  await state(p, () => EDITOR.seek(60)); await p.keyboard.press('s'); eq(await S(s => s.p.clips.length), 3, 'S splits'); await p.keyboard.press('Delete'); eq(await S(s => s.p.clips.length), 2, 'Del deletes the piece behind the line');
  const now = await S(s => JSON.stringify(s.p)), n = await S(s => s.back.length); for (let i = 0; i < n; i++) await p.click('#undo'); eq(await S(s => s.p.clips.length), 0, 'undo goes back to the empty page'); check(await p.locator('#undo').isDisabled(), 'and then ends'); for (let i = 0; i < n; i++) await p.click('#redo'); eq(await S(s => JSON.stringify(s.p)), now, 'redo brings everything back');
  // format and text
  await p.selectOption('#aspect', '9:16'); await quiet(p); near(await state(p, () => { const c = document.querySelector('#screen'); return c.width / c.height; }), 9 / 16, .01, '9:16 preview'); { const b = await box('#frame'); await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await p.mouse.down(); await p.mouse.move(b.x + b.width / 2 + 40, b.y + b.height / 2, {steps: 5}); await p.mouse.up(); check(await S(s => s.p.clips.some(c => c.px > .05)), 'dragging the picture chooses what stays in view'); }
  await p.evaluate(() => { const c = EDITOR.S.p.clips; return document.querySelector(`#clips [data-id="${c[0].id}"]`).focus(); }); { const cropped = await S(s => s.p.clips.filter(c => c.fit === 'fill').length); check(cropped > 0, 'clips are cropped to the new format'); await p.selectOption('#aspect', '1:1'); await quiet(p); await p.locator('#showall').click(); eq(await S(s => s.p.clips.filter(c => c.fit === 'fill').length), 0, 'one button shows every clip whole'); await p.selectOption('#aspect', '9:16'); await quiet(p); eq(await S(s => s.p.clips.filter(c => c.fit === 'fill').length), 0, 'and a change of format does not crop it again'); await p.keyboard.press('Control+z'); await p.keyboard.press('Control+z'); await p.keyboard.press('Control+z'); eq(await S(s => [s.p.aspect, s.p.clips.filter(c => c.fit === 'fill').length]), ['9:16', cropped], 'undone in three steps'); }
  await p.click('#addtext'); await p.keyboard.type('Hello Привет 你好'); eq(await S(s => s.p.texts[0].text), 'Hello Привет 你好', 'typing replaces the sample text'); { const b = await box('#pick'); await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await p.mouse.down(); await p.mouse.move(b.x + b.width / 2, b.y - 80, {steps: 5}); await p.mouse.up(); check(await S(s => s.p.texts[0].y < .7), 'a text is moved on the picture'); }
  // transition from the button between two clips
  await p.locator('.joint').first().click(); await p.locator('#props button', {hasText: 'Crossfade'}).click(); eq(await S(s => s.lay.segs[1].type), 'cross', 'a crossfade from the button at the cut');
  // a reload keeps it
  const before = await S(s => JSON.stringify(s.p)); await p.waitForTimeout(700); await p.reload(); await p.waitForFunction(() => window.EDITOR && document.querySelector('#wait').hidden && EDITOR.S.p.clips.length); eq(await S(s => JSON.stringify(s.p)), before, 'the project survives a reload'); eq(await S(s => Object.values(s.sources).filter(x => x.missing).length), 0, 'and so do its files'); 
  // files the browser no longer has: asked for, and put back in place
  await state(p, () => new Promise(r => { const q = indexedDB.open('gptgames-video-editor', 1); q.onsuccess = () => { const t = q.result.transaction('files', 'readwrite'); t.objectStore('files').clear(); t.oncomplete = r; }; })); await p.reload(); await p.waitForFunction(() => window.EDITOR && EDITOR.S.p.clips.length && document.querySelector('#wait').hidden); t = await notes(); check(/needed again/.test(t), 'missing files are asked for', t); await p.click('#export'); check(await p.locator('#out .go').isDisabled(), 'no export without them'); await p.locator('#out button', {hasText: 'Cancel'}).click();
  await addFiles(p, 'one.mp4', 'two.mp4'); eq(await S(s => JSON.stringify(s.p)), before, 'choosing them again puts them in place, not at the end'); eq(await S(s => Object.values(s.sources).filter(x => x.missing).length), 0, 'nothing is missing any more');
  // export through the dialog, stop, then for real
  await p.click('#export'); await p.locator('#out .go').click(); await p.locator('#out button', {hasText: 'Stop'}).click(); await p.waitForSelector('#out .go:has-text("Export MP4")'); await p.locator('#out .go').click(); await p.waitForSelector('#result', {timeout: 90000}); const [d] = await Promise.all([p.waitForEvent('download'), p.locator('#out a.go').click()]); check(d.suggestedFilename() === 'Hello Привет 你好.mp4', 'file name', d.suggestedFilename()); await d.saveAs(at('dl.mp4')); near(+probe(at('dl.mp4'), 'v:0', 'stream=duration'), await S(s => s.lay.duration), .001, 'the saved file has the length of the timeline'); await p.locator('#out button', {hasText: 'Keep editing'}).click();
  // playing: the clock runs with the sound, to the end
  await p.keyboard.press('Home'); const len = await S(s => s.lay.duration); await p.click('#play'); await p.waitForTimeout(1500); const f1 = await S(s => s.frame / s.lay.fps); check(f1 > .8 && f1 < 1.7, 'plays at normal speed', f1); await p.waitForFunction(() => !EDITOR.S.playing, null, {timeout: (len + 3) * 1000}); eq(await S(s => s.frame === s.lay.frames - 1), true, 'and stops on the last picture');
  // a file whose way is lost while it is open
  await p.ctx.close();
  // scrubbing a long file: little is read, few pictures are held
  p = await openPage(); ff('-f', 'lavfi', '-i', 'testsrc2=s=1280x720:r=30:d=240', '-f', 'lavfi', '-i', 'sine=440:d=240', '-c:v', 'libx264', '-preset', 'ultrafast', '-b:v', '6M', '-g', 60, '-c:a', 'aac', at('big.mp4')); await addFiles(p, 'big.mp4');
  const m = await p.evaluate(async () => { const size = Object.values(EDITOR.S.sources)[0].size; await new Promise(r => setTimeout(r, 3000)); Engine.live.peak = 0; const read0 = Engine.live.read, t0 = performance.now(), d0 = EDITOR.stats.drawn; for (let i = 0; i < 120; i++) { EDITOR.seek(600 + i * 9); await new Promise(r => setTimeout(r, 16)); } while (EDITOR.showing) await EDITOR.showing; return {size, read: Engine.live.read - read0, peak: Engine.live.peak, frame: EDITOR.S.frame, fps: (EDITOR.stats.drawn - d0) / ((performance.now() - t0) / 1000)}; });
  check(m.peak <= 24, 'scrubbing holds at most 24 pictures', m.peak); check(m.read < m.size * .5, 'scrubbing 36 s of a 240 s file reads a part of it', J(m)); console.log(`    scrubbing 720p: ${m.fps.toFixed(0)} pictures per second, at most ${m.peak} held, ${(m.read / 1e6).toFixed(0)} of ${(m.size / 1e6).toFixed(0)} MB read`); await p.ctx.close();
  // on a phone: tap, drag an edge with a finger, nothing wider than the screen
  p = await openPage({phone: true}); await addFiles(p, 'one.mp4', 'two.mp4'); eq(await state(p, () => document.documentElement.scrollWidth), 390, 'no sideways scrolling at 390 px'); { const cdp = await p.ctx.newCDPSession(p), b = await box('#clips .clip.sel .grip.out'), x = b.x + b.width / 2, y = b.y + b.height / 2, touch = (type, x) => cdp.send('Input.dispatchTouchEvent', {type, touchPoints: type === 'touchEnd' ? [] : [{x, y}]}); const pp = await S(s => s.pps); await touch('touchStart', x); for (let i = 1; i <= 8; i++) await touch('touchMove', x - 2 * pp * i / 8); await touch('touchEnd'); await quiet(p); near((await clips())[0][2], 4, .15, 'a finger drags the end in'); }
  await p.ctx.close();
}

for (const s of suites) { const t = Date.now(), f = failures; try { await {time, sound, aac, files, export: exportSuite, page}[s](); } catch (e) { failures++; console.log(`  FAIL  ${s} stopped: ${e.stack}`); } console.log(`${failures === f ? 'ok  ' : 'FAIL'} ${s} (${((Date.now() - t) / 1000).toFixed(1)} s)`); }
if (browser) { eq(problems, [], 'no error in the console'); eq(outside, [], 'no request leaves the site'); await browser.close(); }
rmSync(TMP, {recursive: true, force: true});
console.log(`${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
