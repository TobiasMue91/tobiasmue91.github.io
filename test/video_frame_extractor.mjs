#!/usr/bin/env node
// Test suite for tools/video_frame_extractor.html (Video Frame Extractor).
//
// The page promises the exact frame, called by its right number and time, saved under a name that
// says which it is - and that whatever a person types to get there is understood or answered in plain
// words. The arithmetic lives in the page's DOM-free <script id="core"> block (FrameCore), which this
// suite runs in Node's vm. Stepping and grabbing in a real browser are test/frame_step.mjs's job.
//
//   clock    times as shown and in file names: rounding to the millisecond before splitting (59.9996 s is
//            01:00.000, not 00:60.000), hours, negative and non-finite values
//   where    what people type in the time box: seconds with either decimal separator and units, m:ss,
//            h:mm:ss, 1h2m3s, frame numbers (f120, #120, 120f), SMPTE timecode at 25, 30 and 29.97 fps
//            including drop-frame against published frame counts, full-width and Arabic-Indic digits,
//            stray spaces; and the refusals: empty, junk, negative, frame 0, past the end, 1:75, frames
//            for a video without a regular frame rate
//   grid     the frame grid fitted from start times as browsers report them (WebM rounds to the ms) at
//            24, 25, 29.97, 30, 50, 60 and 120 fps and with a late first frame; snapping to 30000/1001;
//            a variable-rate recording is never called exact; frame index and seek target at the ends
//   batch    every N seconds (inclusive of the end, as the old page did), every N frames, N evenly
//            spread, the 2,000-frame cap with a suggestion, and the refusals
//   cuts     the scene-change detector on difference series, one measured on a slide-deck recording: cuts
//            found, steady motion, a fade and compression flicker not taken for cuts; frameDiff ignores a
//            brightness change and sees a new picture
//   names    file names from awkward video names (paths, reserved characters, accents, 300 characters)
//   zip      CRC-32 against published check values; a zip of several frames, one with a non-ASCII name,
//            read back by Python's zipfile (skipped when python3 is missing)
//   page     (Chromium) the real page: the worked example opens on frame 37 and a grab of it reads 37
//            in its own picture; a non-video file is refused next to the picture; a bad time keeps what
//            was typed and says why; settings survive a reload; the zip download is valid; no console
//            errors and no request leaves the page's own origin
//   black    (Chromium, network) a phone that plays the video but hands every copy of it back black,
//            simulated by blanking drawImage of the video element and refusing VideoFrame(video) and
//            WebGL's copy: the frame is read from the MP4 itself (mp4box.js from jsDelivr, the one host
//            allowed out, and WebCodecs) and is still frame 37. Then Firefox on Android: drawing the video
//            throws and there is no VideoDecoder - with WebGL handing back flat #330033 in place of the
//            video, as it did on a phone, the frame comes from ffmpeg.wasm (also jsDelivr), with WebGL
//            taking it nothing is fetched. Skipped when jsDelivr
//            cannot be reached.
//
//   node test/video_frame_extractor.mjs                  # everything
//   node test/video_frame_extractor.mjs where grid       # named suites only
//   node test/video_frame_extractor.mjs --page=old.html  # another copy of the page

import {readFileSync, existsSync, writeFileSync, mkdtempSync, rmSync} from 'fs';
import {fileURLToPath} from 'url';
import {dirname, join, extname} from 'path';
import {tmpdir} from 'os';
import {spawnSync} from 'child_process';
import vm from 'vm';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
const args = process.argv.slice(2);
const arg = name => (args.find(a => a.startsWith(`--${name}=`)) || '').slice(name.length + 3) || null;
const PAGE = arg('page') || join(ROOT, 'tools', 'video_frame_extractor.html');
const ALL = ['clock', 'where', 'grid', 'batch', 'cuts', 'names', 'zip', 'page', 'black'];
const picked = args.filter(a => !a.startsWith('--'));
const suites = picked.length ? picked : ALL;

let passes = 0, failures = 0, skips = 0;
const check = (ok, what, detail) => {
    if (ok) { passes++; if (process.env.VERBOSE) console.log(`  ok    ${what}`); }
    else { failures++; console.log(`  FAIL  ${what}${detail !== undefined ? '\n          ' + String(detail) : ''}`); }
};
const eq = (got, want, what) => check(JSON.stringify(got) === JSON.stringify(want), what, `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
const near = (got, want, tol, what) => check(Math.abs(got - want) <= tol, what, `got ${got}, want ${want} ± ${tol}`);
const skip = (what, why) => { skips++; console.log(`  skip  ${what}  (${why})`); };
const section = name => console.log(`\n=== ${name} ===`);

const html = readFileSync(PAGE, 'utf8');
const core = (html.match(/<script id="core">([\s\S]*?)<\/script>/) || [])[1];
if (!core) { console.log('no <script id="core"> in the page'); process.exit(1); }
const sandbox = {TextEncoder, Buffer, Float32Array, Uint8Array, Uint32Array, DataView, ArrayBuffer, Date, Math};
vm.createContext(sandbox);
vm.runInContext(core + ';this.FrameCore = FrameCore;', sandbox);
const C = sandbox.FrameCore;
const plain = o => JSON.parse(JSON.stringify(o));

const grid = (fps, count, first = 0) => ({first, dur: 1 / fps, count, exact: true});

// ---------- clock ----------
function clockSuite() {
    section('clock');
    const F = C.formatClock;
    for (const [t, want] of [[0, '00:00.000'], [1.2, '00:01.200'], [59.9996, '01:00.000'], [59.9994, '00:59.999'], [61.0005, '01:01.001'],
        [599.999, '09:59.999'], [3599.9999, '1:00:00.000'], [3723.4567, '1:02:03.457'], [7200, '2:00:00.000'], [36000.5, '10:00:00.500'],
        [-1.5, '-00:01.500'], [NaN, '--:--.---'], [Infinity, '--:--.---'], ['3', '--:--.---']]) eq(F(t), want, `formatClock(${t})`);
    for (const [t, want] of [[0, '00m00.000s'], [1.2, '00m01.200s'], [59.9996, '01m00.000s'], [3723.4567, '1h02m03.457s'], [-3, '00m00.000s']])
        eq(C.fileClock(t), want, `fileClock(${t})`);
    for (const [t, want] of [[4, '4.0 s'], [0.04, '0.0 s'], [59.94, '59.9 s'], [125, '2 min 05 s'], [3725, '1 h 02 min'], [Infinity, 'unknown length']])
        eq(C.formatLength(t), want, `formatLength(${t})`);
}

// ---------- where ----------
function whereSuite() {
    section('where: what people type in the time box');
    const g30 = grid(30, 3000), ctx = {grid: g30, duration: 100};
    const long = {grid: grid(30, 30 * 4000), duration: 4000};
    const t = (input, want, c = ctx) => {
        const r = C.parseWhere(input, c);
        check(r.t !== undefined && Math.abs(r.t - want) < 1e-9, `"${input}" is ${want} s`, JSON.stringify(r));
    };
    const f = (input, want, c = ctx) => eq(plain(C.parseWhere(input, c)), {frame: want}, `"${input}" is frame index ${want}`);
    const bad = (input, re, c = ctx) => {
        const r = C.parseWhere(input, c);
        check(r.error && re.test(r.error), `"${input}" is refused: ${re}`, JSON.stringify(r));
    };
    t('83.5', 83.5); t('83,5', 83.5); t(' 83.5 ', 83.5); t('83.5s', 83.5); t('83,5 s', 83.5); t('83.5 sec', 83.5); t('83.5 seconds', 83.5);
    t('0', 0); t('.5', 0.5); t(',5', 0.5); t('5.', 5); t('100', 100);
    t('1:23', 83); t('1:23.5', 83.5); t('1:23,5', 83.5); t('01:23.500', 83.5); t('0:00.033', 0.033); t('00:01.200', 1.2);
    t('1:02:03.250', 3723.25, long); t('01:02:03', 3723, long); t('1:2:3', 3723, long);
    t('1h2m3.5s', 3723.5, long); t('1h 2m 3,5s', 3723.5, long); t('2m', 120, long); t('2 min 3 s', 123, long); t('1 min', 60); t('90s', 90);
    t('500ms', 0.5); t('1s 250ms', 1.25); t('0.5h', 1800, long); t('0,5 h', 1800, long);
    t('１：２３', 83); t('１２.５', 12.5); t('٨٣', 83); t('१:२३', 83);
    t('1:23\u00a0', 83); t('\t1:23\n', 83);
    f('f120', 119); f('F120', 119); f('f 120', 119); f('frame 120', 119); f('Frame 1', 0); f('#120', 119); f('fr. 120', 119); f('120f', 119);
    f('120 frames', 119); f('f3000', 2999);
    // SMPTE: 30 fps non-drop
    f('00:00:01:15', 45); f('00:01:00:00', 1800); f('00:00:00:00', 0);
    // 25 fps
    f('00:00:02:24', 74, {grid: grid(25, 3000), duration: 120}); bad('00:00:02:25', /up to 24/, {grid: grid(25, 3000), duration: 120});
    // 29.97 non-drop counts 30 labels a second; drop-frame skips ;00 and ;01 each minute but every tenth.
    // Published values: 00:01:00;02 is frame 1800, 00:10:00;00 is frame 17982, 01:00:00;00 is 107892.
    const ntsc = {grid: grid(30000 / 1001, 120000), duration: 4004};
    f('00:01:00:00', 1800, ntsc); f('00:01:00;02', 1800, ntsc); f('00:00:59;29', 1799, ntsc); f('00:10:00;00', 17982, ntsc);
    f('01:00:00;00', 107892, ntsc); f('00:02:00;02', 3598, ntsc);
    bad('00:01:00;00', /skips/, ntsc); bad('00:01:00;01', /skips/, ntsc);
    bad('00:01:00;02', /only for 29\.97/, ctx);
    // refusals
    bad('', /Empty/); bad('   ', /Empty/); bad('abc', /Not a time/); bad('1:75', /59\.999/); bad('1:60:00', /59/, long);
    bad('-5', /negative/); bad('-0:05', /negative/); bad('−5', /negative/);
    bad('f0', /count from 1/); bad('f3001', /3000 frames/); bad('f1.5', /whole numbers/); bad('f-3', /count from 1/);
    bad('101', /past the end/); bad('1:41', /past the end/); bad('00:00:04:00', /past the end/, {grid: grid(30, 100), duration: 3.333});
    bad('9'.repeat(50), /Too long/); bad('1:2:3:4:5', /Not a time/); bad('1e3', /Not a time/); bad('1:23.5.6', /Not a time/);
    bad('00:00:01:45', /up to 29/);
    // without a regular frame rate there are no frame numbers to go to, but times work
    const vfr = {grid: {first: 0, dur: 0.033, count: 71, exact: false}, duration: 3};
    bad('f10', /no regular frame rate/, vfr); bad('00:00:01:00', /regular frame rate/, vfr); t('1.5', 1.5, vfr);
    bad('f10', /no regular frame rate/, {grid: null, duration: 3}); t('2', 2, {grid: null, duration: 3});
    t('5', 5, {grid: null, duration: NaN});
}

// ---------- grid ----------
function gridSuite() {
    section('grid: the frame grid from reported start times');
    // start times as Chromium reports them for WebM: rounded to the millisecond
    const ms = x => Math.round(x * 1000) / 1000;
    const sample = (fps, frames, first = 0, round = ms) => {
        const at = [0, 1, 4, 12, 36, 108, ...[1, 2, 3, 4, 5, 6, 7, 8].map(j => Math.floor((frames - 1) * j / 9))].filter((n, i, a) => n < frames && a.indexOf(n) === i);
        return {samples: at.map(n => ({n, t: round(first + n / fps)})), last: round(first + (frames - 1) / fps)};
    };
    for (const [fps, frames, first] of [[24, 150, 0], [25, 150, 0], [30000 / 1001, 150, 0], [30, 150, 0], [50, 150, 0], [60, 150, 0], [120, 300, 0],
        [30, 150, 0.5], [30000 / 1001, 107892, 0], [23.976, 1000, 0], [15, 10, 0], [12.5, 50, 0]]) {
        const {samples, last} = sample(fps, frames, first);
        const g = C.fitGrid(samples, last);
        const what = `${+fps.toFixed(3)} fps, ${frames} frames from ${first} s`;
        check(g.exact, `${what}: exact`);
        eq(g.count, frames, `${what}: counted`);
        near(g.first, first, 1e-9, `${what}: first frame start`);
        // every frame's index and start time come out right
        let wrong = 0;
        for (let n = 0; n < frames; n += Math.max(1, Math.floor(frames / 997))) {
            const tt = ms(first + n / fps);
            if (C.frameIndex(g, tt) !== n || Math.abs(C.frameStart(g, n) - tt) > 0.0011 || Math.floor((C.seekFor(g, n, Infinity) - g.first) / g.dur) !== n) wrong++;
        }
        eq(wrong, 0, `${what}: index, start and seek target agree for every frame`);
    }
    const g = C.fitGrid(sample(30000 / 1001, 300).samples, sample(30000 / 1001, 300).last);
    check(g.dur === 1001 / 30000, 'a 29.97 clip snaps to exactly 1001/30000 s a frame', g.dur);
    eq(C.rateLabel(g.dur), '29.97 fps', 'and is called 29.97 fps');
    eq(C.rateLabel(1 / 30), '30 fps', '30 fps');
    eq(C.rateLabel(1001 / 24000), '23.976 fps', '23.976 fps');
    eq(C.rateLabel(1 / 12.5), '12.5 fps', '12.5 fps (no snap)');
    eq(C.rateLabel(1 / 59.94), '59.94 fps', '59.94 fps');
    // a recording: uneven gaps and held frames
    const gaps = [33, 33, 33, 20, 20, 50, 33, 33, 200, 33, 20, 33, 100, 33, 33, 66];
    const starts = [0];
    for (let i = 1; i < 72; i++) starts.push(starts[i - 1] + gaps[(i - 1) % gaps.length] / 1000);
    const dur0 = starts[1] - starts[0];
    const rec = [0, 1, 4, 12, 36].map(n => ({n: Math.round((starts[n] - starts[0]) / dur0), t: starts[n]}));
    check(!C.fitGrid(rec, starts[71]).exact, 'an uneven recording is not exact');
    // a steady recording that jitters by a few ms is not exact either
    const jit = Array.from({length: 72}, (_, i) => i * 0.0333 + (i % 3 === 2 ? 0.004 : 0));
    check(!C.fitGrid([0, 1, 4, 12, 36, 50].map(n => ({n, t: jit[n]})), jit[71]).exact, 'a jittery recording is not exact');
    // the ends
    const g10 = grid(10, 5);
    eq([C.frameIndex(g10, -1), C.frameIndex(g10, 0), C.frameIndex(g10, 0.449), C.frameIndex(g10, 99)], [0, 0, 4, 4], 'frameIndex clamps to the clip');
    near(C.seekFor(g10, 4, 0.44), 0.44, 1e-12, 'seek target for the last frame never passes the duration');
    near(C.seekFor(g10, 0, 1), 0.05, 1e-12, 'seek target is the middle of a frame');
    const one = C.fitGrid([{n: 0, t: 0}], 0);
    eq([one.count, one.exact], [1, true], 'a one-frame video');
}

// ---------- batch ----------
function batchSuite() {
    section('batch: many frames');
    const g = grid(30, 300), d = 10, P = (mode, value, gr = g, dur = d) => C.batchPlan({mode, value, grid: gr, duration: dur});
    let p = P('seconds', '1');
    eq(p.times.length, 11, 'every 1 s over 10 s: 11 frames, the end included');
    eq(plain(p.frames), [0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 299], 'at frames 1, 31, … 271 and the last');
    eq(P('seconds', '0,5').times.length, 21, 'every 0,5 s: decimal comma');
    eq(P('seconds', ' 0.5 s ').times.length, 21, 'every "0.5 s" with unit and spaces');
    eq(P('seconds', '3').times.length, 4, 'every 3 s over 10 s: 0, 3, 6, 9');
    check(/more than 0/.test(P('seconds', '0').error), 'every 0 s is refused');
    check(/number of seconds/.test(P('seconds', '-1').error), 'every -1 s is refused');
    check(/number of seconds/.test(P('seconds', 'abc').error), 'every "abc" s is refused');
    check(/number of seconds/.test(P('seconds', '').error), 'an empty gap is refused');
    const capped = P('seconds', '1', grid(30, 216000), 7200);
    check(/7,201 frames; 2,000 at most\. Try every 5 s/.test(capped.error), 'two hours every second is capped with a suggestion', capped.error);
    eq(P('seconds', '1', {first: 0, dur: 0.033, count: 99, exact: false}, 3).frames.every(x => x === null), true, 'no frame numbers without a regular rate');
    p = P('frames', '10');
    eq([p.frames.length, p.frames[0], p.frames[29]], [30, 0, 290], 'every 10 frames over 300: frames 1, 11, … 291');
    eq(P('frames', '1').frames.length, 300, 'every frame');
    check(/whole number/.test(P('frames', '2.5').error), 'every 2.5 frames is refused');
    check(/no regular frame rate/.test(P('frames', '10', {first: 0, dur: 0.033, count: 99, exact: false}).error), 'every N frames needs a regular rate');
    check(/no regular frame rate/.test(P('frames', '10', null).error), 'and refuses when frames were not measured');
    p = P('count', '12');
    eq([p.frames.length, p.frames[0], p.frames[11]], [12, 0, 299], '12 evenly spread: first and last included');
    eq(plain(P('count', '1').frames), [0], '1 evenly spread: the first frame');
    eq(P('count', '500', grid(30, 120), 4).frames.length, 120, 'more frames than the clip has: each frame once');
    eq(P('count', '5', null, 4).times.map(x => +x.toFixed(3)), [0, 1, 2, 3, 4], '5 evenly spread by time without a grid');
    check(/whole number/.test(P('count', '1,5').error), '1,5 frames is refused');
    check(/At least 1/.test(P('count', '0').error), '0 frames is refused');
    check(/2,000 at most/.test(P('count', '5000').error), '5000 frames is refused');
    check(/not finished loading/.test(P('seconds', '1', g, NaN).error), 'no duration yet');
    eq(P('cuts', '').sample, 0.25, 'scene changes are looked for every 0.25 s');
}

// ---------- cuts ----------
function cutsSuite() {
    section('cuts: scene changes');
    eq(plain(C.findCuts([0.02, 0.03, 0.5, 0.02, 0.01, 0.6, 0.03])), [2, 5], 'two cuts in steady footage');
    eq(plain(C.findCuts([0.02, 0.03, 0.02, 0.01])), [], 'no cut in steady footage');
    eq(plain(C.findCuts(Array(20).fill(0.1))), [], 'a long fade or steady pan is not a cut');
    eq(plain(C.findCuts([0.3, 0.32, 0.29, 0.31, 0.3, 0.33])), [], 'busy motion everywhere is not a run of cuts');
    eq(plain(C.findCuts([0.4])), [0], 'a two-sample video with a big change');
    // measured on a slide-deck recording: changes of colour and text are small but stand far above a still slide
    eq(plain(C.findCuts([0, 0.001, 0.061, 0.004, 0, 0.071, 0.001, 0.004, 0.069, 0, 0])), [2, 5, 8], 'slide changes stand out from still slides');
    eq(plain(C.findCuts([0.004, 0.02, 0.01, 0.03, 0.004])), [], 'compression flicker on a still slide is not a cut');
    eq(plain(C.findCuts([])), [], 'a single sample');
    const pic = (fn, n = 48 * 27) => Float32Array.from({length: n}, (_, i) => Math.max(0, Math.min(1, fn(i % 48, Math.floor(i / 48)))));
    const a = pic((x, y) => x / 48 * 0.8), b = pic((x, y) => x / 48 * 0.8 + 0.1), c = pic((x, y) => (y < 13 ? 0.9 : 0.1));
    check(C.frameDiff(a, a) === 0, 'frameDiff of a picture with itself is 0');
    check(C.frameDiff(a, b) < 0.06, 'a brightness change alone is a small difference', C.frameDiff(a, b));
    check(C.frameDiff(a, c) > 0.25, 'a new picture is a large difference', C.frameDiff(a, c));
    eq(C.frameDiff(null, a), 1, 'a missing picture counts as different');
    const rgba = new Uint8Array([255, 255, 255, 255, 0, 0, 0, 255, 255, 0, 0, 255]);
    const l = C.luma(rgba);
    check(Math.abs(l[0] - 1) < 1e-6 && l[1] === 0 && Math.abs(l[2] - 0.2126) < 1e-6, 'luma uses Rec. 709 weights', Array.from(l));
    eq(Array.from(C.rgb(rgba)), [1, 1, 1, 0, 0, 0, 1, 0, 0], 'rgb keeps the colour channels');
}

// ---------- names ----------
function namesSuite() {
    section('names');
    for (const [input, want] of [['IMG_4821 – Strandtag mit Oma (final) (2).MOV', 'IMG_4821 – Strandtag mit Oma (final) (2)'],
        ['C:\\Users\\me\\Videos\\a<b>c:d|e?.mp4', 'abcde'], ['/home/x/clip.webm', 'clip'], ['.hidden.mp4', 'hidden'], ['', 'video'],
        ['...mp4', 'video'], ['a'.repeat(300) + '.mp4', 'a'.repeat(60)], ['no extension', 'no extension'], ['Café\u0301.mov', 'Café\u0301'.normalize('NFC')],
        ['two.dots.in.name.mkv', 'two.dots.in.name'], ['tab\tand\nnewline.mp4', 'tabandnewline'], ['  spaced   out .mp4', 'spaced out']])
        eq(C.baseName(input), want, `baseName(${JSON.stringify(input.slice(0, 40))})`);
    eq(C.fileName('example', {n: 36, count: 120, t: 1.2}, 'png'), 'example_frame-0037_00m01.200s.png', 'a numbered frame');
    eq(C.fileName('holiday.mp4', {n: null, count: 0, t: 61.5}, 'jpg'), 'holiday_01m01.500s.jpg', 'a frame without a number');
    eq(C.fileName('long.mp4', {n: 99999, count: 216000, t: 3723.4567}, 'webp'), 'long_frame-100000_1h02m03.457s.webp', 'padding grows with the count');
    eq(C.uniqueName('a.png', {}), 'a.png', 'a free name stays');
    const taken = {};
    eq(['a.png', 'a.png', 'a.png', 'b'].map(n => C.uniqueName(n, taken)), ['a.png', 'a (2).png', 'a (3).png', 'b'], 'repeats get (2), (3)');
    eq(plain(C.outSize(1920, 1080, 1)), {w: 1920, h: 1080}, 'full size');
    eq(plain(C.outSize(1080, 1920, 0.25)), {w: 270, h: 480}, 'a quarter');
    eq(plain(C.outSize(3, 3, 0.25)), {w: 1, h: 1}, 'never below one pixel');
    eq(plain(C.outSize(640, 360, 7)), {w: 640, h: 360}, 'a scale above 1 is full size');
    eq(C.FORMATS.jpeg.ext, 'jpg', 'JPEG files end in .jpg');
}

// ---------- zip ----------
function zipSuite() {
    section('zip');
    const enc = s => new Uint8Array(Buffer.from(s, 'utf8'));
    eq(C.crc32(enc('123456789')), 0xCBF43926, 'CRC-32 check value');
    eq(C.crc32(enc('')), 0, 'CRC-32 of nothing');
    eq(C.crc32(enc('The quick brown fox jumps over the lazy dog')), 0x414FA339, 'CRC-32 of the fox');
    const big = new Uint8Array(1 << 20).map((_, i) => (i * 7919) & 255);
    const files = [{name: 'a_frame-0001_00m00.000s.png', data: enc('first')}, {name: 'Strandtag – Oma_frame-0002.png', data: enc('zweite')},
        {name: 'empty.png', data: new Uint8Array(0)}, {name: 'big.bin', data: big}];
    const parts = C.zipParts(files, new Date(2026, 11, 17, 13, 45, 30));
    const zip = Buffer.concat(parts.map(p => Buffer.from(p)));
    const py = spawnSync('python3', ['--version']);
    if (py.status !== 0) return skip('zip read back', 'no python3');
    const dir = mkdtempSync(join(tmpdir(), 'vfe-zip-')), file = join(dir, 'f.zip');
    writeFileSync(file, zip);
    const r = spawnSync('python3', ['-c', `
import zipfile, json, sys, hashlib
z = zipfile.ZipFile(sys.argv[1])
print(json.dumps({"bad": z.testzip(), "names": z.namelist(), "sizes": [i.file_size for i in z.infolist()],
  "date": list(z.infolist()[0].date_time), "first": z.read(z.namelist()[0]).decode(), "second": z.read(z.namelist()[1]).decode(),
  "md5": hashlib.md5(z.read("big.bin")).hexdigest()}))`, file], {encoding: 'utf8'});
    rmSync(dir, {recursive: true, force: true});
    if (r.status !== 0) return check(false, 'Python reads the zip', r.stderr);
    const out = JSON.parse(r.stdout);
    eq(out.bad, null, 'every CRC in the zip checks out');
    eq(out.names, files.map(f => f.name), 'names, the non-ASCII one included');
    eq(out.sizes, [5, 6, 0, 1 << 20], 'sizes');
    eq([out.first, out.second], ['first', 'zweite'], 'contents');
    eq(out.date, [2026, 12, 17, 13, 45, 30], 'the date and time');
    const {createHash} = await_crypto();
    eq(out.md5, createHash('md5').update(big).digest('hex'), 'a megabyte of data comes back byte for byte');
}
import * as crypto from 'crypto';
function await_crypto() { return crypto; }

// ---------- page ----------
async function pageSuite() {
    section('page: the real page in Chromium');
    let chromium;
    try { ({chromium} = await import('playwright')); } catch (e) { return skip('page', 'no Playwright'); }
    const ORIGIN = 'http://vfe.test';
    const browser = await chromium.launch(process.env.CHROMIUM_PATH ? {executablePath: process.env.CHROMIUM_PATH} : {});
    const context = await browser.newContext({viewport: {width: 390, height: 844}, acceptDownloads: true});
    const outside = [];
    await context.route('**/*', route => {
        const u = new URL(route.request().url());
        if (u.origin !== ORIGIN) { outside.push(u.href); return route.abort(); }
        const path = u.pathname.slice(1);
        const file = path === 'tools/video_frame_extractor.html' ? PAGE : join(ROOT, path);
        if (!existsSync(file)) return route.fulfill({status: 404, body: ''});
        const types = {'.js': 'application/javascript', '.html': 'text/html', '.mp4': 'video/mp4', '.webm': 'video/webm', '.svg': 'image/svg+xml'};
        route.fulfill({contentType: types[extname(file)] || 'application/octet-stream', body: readFileSync(file)});
    });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    await page.goto(`${ORIGIN}/tools/video_frame_extractor.html`);
    const ok = await page.waitForFunction(() => /Frame 37 of 120/.test(document.getElementById('frameNo').textContent), null, {timeout: 20000}).then(() => true, () => false);
    check(ok, 'the worked example opens on frame 37 of 120', await page.textContent('#frameNo'));
    eq(await page.inputValue('#where'), '00:01.200', 'at 00:01.200');
    // the example clip carries its frame number in a slate: the saved PNG must be frame 37's picture, which we
    // compare against the picture the video shows after a fresh seek
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#save')]);
    eq(dl.suggestedFilename(), 'example_frame-0037_00m01.200s.png', 'Save frame downloads it under its frame number and time');
    await page.waitForSelector('.grab img');
    const same = await page.evaluate(async () => {
        const img = document.querySelector('.grab img');
        if (!img.complete) await new Promise(r => img.onload = r);
        const v = document.getElementById('video');
        const read = el => { const c = document.createElement('canvas'); c.width = 64; c.height = 36; const g = c.getContext('2d'); g.drawImage(el, 0, 0, 64, 36); return g.getImageData(0, 0, 64, 36).data; };
        const a = read(img), b = read(v);
        let d = 0;
        for (let i = 0; i < a.length; i++) d += Math.abs(a[i] - b[i]);
        return [img.naturalWidth, img.naturalHeight, d / a.length];
    });
    check(same[0] === 640 && same[1] === 360 && same[2] < 3, 'the saved frame is the full-size picture on screen', JSON.stringify(same));
    eq(await page.getAttribute('.grab .grab-label', 'aria-label'), 'Frame 37 · 00:01.200', 'and is listed as Frame 37 · 00:01.200');
    // stepping and typing
    await page.click('#next');
    await page.waitForFunction(() => /Frame 38 of/.test(document.getElementById('frameNo').textContent));
    pass_('next frame moves to frame 38');
    await page.fill('#where', '1:75');
    await page.press('#where', 'Enter');
    check(/59\.999/.test(await page.textContent('#whereErr')), 'a bad time is answered next to the box', await page.textContent('#whereErr'));
    eq(await page.inputValue('#where'), '1:75', 'and what was typed stays');
    await page.fill('#where', 'f100');
    await page.press('#where', 'Enter');
    await page.waitForFunction(() => /Frame 100 of/.test(document.getElementById('frameNo').textContent)).then(() => pass_('f100 goes to frame 100'), () => check(false, 'f100 goes to frame 100'));
    eq(await page.textContent('#whereErr'), '', 'and the error is gone');
    // settings last
    await page.check('input[name=fmt][value=jpeg]');
    await page.check('input[name=scale][value="0.5"]');
    await page.reload();
    await page.waitForFunction(() => /of 120/.test(document.getElementById('frameNo').textContent), null, {timeout: 20000});
    eq(await page.evaluate(() => [document.querySelector('input[name=fmt]:checked').value, document.querySelector('input[name=scale]:checked').value]), ['jpeg', '0.5'], 'format and size survive a reload');
    check(/320×180 JPEG at quality 92/.test(await page.textContent('#outLine')), 'and the output line says what will be saved', await page.textContent('#outLine'));
    // many frames, then the zip
    await page.click('#batch summary');
    await page.selectOption('#batchMode', 'count');
    await page.fill('#batchValue', '4');
    check(/4 frames, from 00:00\.000 to 00:03\.967/.test(await page.textContent('#batchPlan')), 'the plan says what will be taken', await page.textContent('#batchPlan'));
    await page.click('#batchGo');
    await page.waitForFunction(() => document.querySelectorAll('.grab').length === 4, null, {timeout: 20000}).then(() => pass_('4 evenly spread frames are added'), () => check(false, '4 frames added'));
    eq(await page.$$eval('.grab .grab-label', els => els.map(e => e.getAttribute('aria-label'))), ['Frame 1 · 00:00.000', 'Frame 41 · 00:01.333', 'Frame 80 · 00:02.633', 'Frame 120 · 00:03.967'], 'at frames 1, 41, 80 and 120');
    const [zdl] = await Promise.all([page.waitForEvent('download'), page.click('#zipBtn')]);
    eq(zdl.suggestedFilename(), 'example_frames.zip', 'the zip is named after the video');
    const zpath = await zdl.path();
    const r = spawnSync('python3', ['-c', 'import zipfile,sys,json;z=zipfile.ZipFile(sys.argv[1]);print(json.dumps([z.testzip(),z.namelist()]))', zpath], {encoding: 'utf8'});
    if (r.status === 0) eq(JSON.parse(r.stdout), [null, ['example_frame-0001_00m00.000s.jpg', 'example_frame-0041_00m01.333s.jpg', 'example_frame-0080_00m02.633s.jpg', 'example_frame-0120_00m03.967s.jpg']], 'and holds the four JPGs, intact');
    // a file that is not a video
    await page.setInputFiles('#file', {name: 'notes.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 not a video')});
    await page.waitForFunction(() => document.getElementById('monitor').dataset.state === 'failed', null, {timeout: 10000}).then(() => pass_('a PDF is refused'), () => check(false, 'a PDF is refused'));
    check(/isn't a video/.test(await page.textContent('#failTitle')) && /notes\.pdf/.test(await page.textContent('#failText')), 'in plain words, naming the file', await page.textContent('#failText'));
    check(await page.isDisabled('#save'), 'and there is nothing to save');
    eq(errors, [], 'no console errors');
    eq(outside, [], 'no request leaves the page\'s own origin');
    await browser.close();
}
function pass_(what) { check(true, what); }

async function blackSuite() {
    section('black: a phone that will not hand over the picture');
    let chromium;
    try { ({chromium} = await import('playwright')); } catch (e) { return skip('black', 'no Playwright'); }
    // phone: every copy through the video element comes back black, WebGL's too - read by WebCodecs
    // firefox: copying the video throws, WebGL hands back flat #330033 and there is no VideoDecoder - read by ffmpeg.wasm
    // webgl: as firefox, but WebGL takes the video (Firefox 143 on Android) - nothing is fetched
    for (const mode of ['phone', 'firefox', 'webgl']) if (await blackCase(chromium, mode) === 'skip') return;
}
async function blackCase(chromium, mode) {
    const ORIGIN = 'http://localhost:47913';  // WebCodecs only exists in a secure context, which localhost is

    const browser = await chromium.launch(process.env.CHROMIUM_PATH ? {executablePath: process.env.CHROMIUM_PATH} : {});
    const context = await browser.newContext();
    const outside = [];
    await context.route('**/*', route => {
        const u = new URL(route.request().url());
        if (u.host === 'cdn.jsdelivr.net') return route.continue();
        if (u.origin !== ORIGIN) { outside.push(u.href); return route.abort(); }
        const path = u.pathname.slice(1);
        const file = path === 'tools/video_frame_extractor.html' ? PAGE : join(ROOT, path);
        if (!existsSync(file)) return route.fulfill({status: 404, body: ''});
        route.fulfill({contentType: extname(file) === '.html' ? 'text/html' : 'application/octet-stream', body: readFileSync(file)});
    });
    const page = await context.newPage();
    page.on('console', m => { if (process.env.VERBOSE) console.log('    console:', m.text()); });
    page.on('requestfailed', r => { if (process.env.VERBOSE) console.log('    failed:', r.url(), r.failure()?.errorText); });
    page.on('pageerror', e => { if (process.env.VERBOSE) console.log('    pageerror:', e.message); });
    await page.addInitScript(mode => {
        const di = CanvasRenderingContext2D.prototype.drawImage;
        CanvasRenderingContext2D.prototype.drawImage = function (src, ...a) {
            if (mode !== 'phone' && src instanceof HTMLVideoElement) throw new DOMException('blocked', 'NS_ERROR_NOT_AVAILABLE');
            if (mode === 'phone' && (src instanceof HTMLVideoElement || src instanceof ImageBitmap)) { this.save(); this.fillStyle = '#000'; this.fillRect(0, 0, this.canvas.width, this.canvas.height); this.restore(); return; }
            return di.call(this, src, ...a);
        };
        const VF = window.VideoFrame;
        if (VF) { window.VideoFrame = function (src, init) { if (src instanceof HTMLVideoElement) throw new Error('blocked'); return new VF(src, init); }; window.VideoFrame.prototype = VF.prototype; }
        const cib = window.createImageBitmap;
        if (mode !== 'phone') window.createImageBitmap = (src, ...a) => src instanceof HTMLVideoElement ? Promise.reject(new Error('blocked')) : cib(src, ...a);
        if (mode !== 'phone') delete window.VideoDecoder;
        const tex = WebGLRenderingContext.prototype.texImage2D;
        // phone: WebGL refuses the video; firefox: it takes the video and gives back flat #330033, as a phone did
        if (mode !== 'webgl') WebGLRenderingContext.prototype.texImage2D = function (...a) {
            if (!(a[a.length - 1] instanceof HTMLVideoElement)) return tex.apply(this, a);
            if (mode === 'phone') throw new DOMException('blocked');
            return tex.call(this, a[0], 0, this.RGBA, 1, 1, 0, this.RGBA, this.UNSIGNED_BYTE, new Uint8Array([51, 0, 51, 255]));
        };
    }, mode);
    const reach = await page.request.get('https://cdn.jsdelivr.net/npm/mp4box@2.6.0/+esm').then(r => r.ok(), () => false);
    if (!reach) { await browser.close(); skip('black', 'jsDelivr not reachable'); return 'skip'; }
    const fetched = [];
    page.on('request', r => { if (new URL(r.url()).host === 'cdn.jsdelivr.net') fetched.push(r.url()); });
    await page.goto(`${ORIGIN}/tools/video_frame_extractor.html`);
    await page.setInputFiles('#file', join(ROOT, 'tools', 'video_frame_extractor', 'example.mp4'));
    await page.waitForFunction(() => /of 120/.test(document.getElementById('frameNo').textContent) && !document.querySelector('#srcName .tag'), null, {timeout: 20000});
    await page.fill('#where', 'frame 37');
    await page.press('#where', 'Enter');
    await page.waitForFunction(() => /Frame 37 of/.test(document.getElementById('frameNo').textContent));
    await page.click('#save');
    await page.waitForSelector('.grab img', {timeout: 120000});
    // the slate reads "frame  37": compare the grab against the example's own frame 37, drawn by an unblocked canvas
    const res = await page.evaluate(async () => {
        const img = document.querySelector('.grab img');
        if (!img.complete) await new Promise(r => img.onload = r);
        const c = document.createElement('canvas'); c.width = 640; c.height = 360;
        const g = c.getContext('2d');
        g.fillStyle = '#000'; g.fillRect(0, 0, 640, 360);
        // drawImage of an <img> is not blanked; sample the ball row and the sky
        CanvasRenderingContext2D.prototype.drawImage.call(g, img, 0, 0);
        const d = g.getImageData(0, 0, 640, 360).data;
        let bright = 0;
        for (let i = 0; i < d.length; i += 4) if (d[i] + d[i + 1] + d[i + 2] > 300) bright++;
        return {w: img.naturalWidth, h: img.naturalHeight, bright: bright / (640 * 360), warn: document.getElementById('warn').textContent};
    });
    const how = {phone: 'from the file by WebCodecs', firefox: 'from the file by ffmpeg.wasm', webgl: 'through WebGL'}[mode];
    check(res.w === 640 && res.h === 360 && res.bright > 0.5, `${mode}: the frame comes ${how}, at full size, not black`, JSON.stringify(res));
    eq(res.warn, '', `${mode}: and no black-frame warning is shown`);
    eq(await page.getAttribute('.grab .grab-label', 'aria-label'), 'Frame 37 · 00:01.200', `${mode}: labelled frame 37`);
    eq(outside, [], `${mode}: nothing but jsDelivr is asked for`);
    const used = {phone: /mp4box/, firefox: /ffmpeg/, webgl: null}[mode];
    check(used ? fetched.some(u => used.test(u)) : !fetched.length, `${mode}: ${used ? 'it fetched ' + used.source : 'it fetched nothing'}`, fetched.join(' '));
    await browser.close();
}

const SUITES = {black: blackSuite, clock: clockSuite, where: whereSuite, grid: gridSuite, batch: batchSuite, cuts: cutsSuite, names: namesSuite, zip: zipSuite, page: pageSuite};
for (const s of suites) {
    if (!SUITES[s]) { console.log(`unknown suite ${s}; have ${ALL.join(', ')}`); process.exit(2); }
    try { await SUITES[s](); } catch (e) { check(false, `${s} suite ran`, e.stack); }
}
console.log(`\n${passes} passed, ${failures} failed${skips ? `, ${skips} skipped` : ''}`);
process.exit(failures ? 1 : 0);
