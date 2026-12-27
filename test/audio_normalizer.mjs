#!/usr/bin/env node
// Test suite for tools/audio_normalizer.html.
//
// The page's promise is a number: normalize to -16 LUFS and a loudness meter reads -16, with
// no peak past -1 dBTP. Nothing on the page can show whether that is true - it grades its own
// output - so this runs the page's core script (the <script id="core"> block, which has no
// DOM) in Node and checks it against things that are certain: the EBU Tech 3341 test signals,
// the K-weighting curve from the coefficients BS.1770 publishes, and analytic true peaks.
// Those need no browser. `page` opens the page in Chromium with files made on the spot and reads what is saved with this suite's own
// eyes: many files land on the target, an MP3 stays one and keeps its tag, a setting changes all of them, bad files say so.
// Needs Playwright; the MP3 encoder comes from node_modules (npm i --no-save @breezystack/lamejs@1.2.7) or its CDN, else MP3 is left out.
//
//   node test/audio_normalizer.mjs                  # everything
//   node test/audio_normalizer.mjs meter limiter    # named suites only
//   node test/audio_normalizer.mjs --page=path.html # run against another copy of the page
//
// Suites: meter, truepeak, limiter, render, even, files, page. Together about 45 seconds.

import {readFileSync, existsSync, writeFileSync, mkdtempSync, rmSync} from 'fs';
import {createServer} from 'http';
import {createRequire} from 'module';
import {tmpdir} from 'os';
import {fileURLToPath} from 'url';
import {dirname, join} from 'path';
import vm from 'vm';

const HERE = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const pageArg = args.find(a => a.startsWith('--page='));
const PAGE = pageArg ? pageArg.slice(7) : join(HERE, '..', 'tools', 'audio_normalizer.html');
const ALL = ['meter', 'truepeak', 'limiter', 'render', 'even', 'files', 'page'];
const picked = args.filter(a => !a.startsWith('--'));
const suites = picked.length ? picked : ALL;

let failures = 0, passes = 0;
const fail = (what, detail) => {
    failures++;
    console.log(`  FAIL  ${what}${detail ? '\n          ' + detail : ''}`);
};
const pass = what => {
    passes++;
    if (process.env.VERBOSE) console.log(`  ok    ${what}`);
};
const check = (ok, what, detail) => ok ? pass(what) : fail(what, detail);
const section = name => console.log(`\n=== ${name} ===`);

const HTML = readFileSync(PAGE, 'utf8');
const core = HTML.match(/<script id="core">([\s\S]*?)<\/script>/);
if (!core) {
    console.log('no <script id="core"> block in ' + PAGE);
    process.exit(1);
}
const ctx = vm.createContext({TextEncoder});
vm.runInContext(core[1] + '\nthis.Loudness = Loudness; this.Files = Files;', ctx);
const {energies, gated, integrated, even, truePeak, limit, render} = ctx.Loudness, Files = ctx.Files;

const db = v => 20 * Math.log10(v), CEIL = Math.pow(10, -1 / 20);

function mulberry(a) {
    return () => {
        a |= 0; a = a + 0x6D2B79F5 | 0;
        let t = Math.imul(a ^ a >>> 15, 1 | a);
        t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
        return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
}

const sine = (sr, sec, f, amp, phase = 0) =>
    Float32Array.from({length: Math.round(sr * sec)}, (_, i) => amp * Math.sin(2 * Math.PI * f * i / sr + phase));
const concat = parts => {
    const out = new Float32Array(parts.reduce((n, p) => n + p.length, 0));
    let o = 0;
    for (const p of parts) out.set(p, o), o += p.length;
    return out;
};

// Programme material. Speech: syllables of filtered noise in words and phrases, with pauses of
// room tone between phrases and a second talker 8 dB hotter than the first, plus a few plosives.
function speech(sr, sec, seed) {
    const rnd = mulberry(seed), x = new Float32Array(Math.round(sr * sec));
    let i = 0, lp = 0, talker = 0;
    while (i < x.length) {
        const gain = talker++ % 2 ? .5 : .2, words = 3 + Math.floor(rnd() * 8);
        for (let w = 0; w < words && i < x.length; w++) {
            const len = Math.floor(sr * (.12 + rnd() * .3));
            for (let k = 0; k < len && i < x.length; k++, i++) {
                lp += .25 * ((rnd() * 2 - 1) - lp);
                x[i] = gain * Math.sin(Math.PI * k / len) * lp * 3;
            }
            if (rnd() < .3) for (let k = 0; k < sr * .004 && i + k < x.length; k++) x[i + k] += gain * 1.6 * (k % 2 ? 1 : -1);
            i += Math.floor(sr * (.03 + rnd() * .1));
        }
        const pause = Math.floor(sr * (1 + rnd() * 2.5));
        for (let k = 0; k < pause && i < x.length; k++, i++) x[i] = .001 * (rnd() * 2 - 1);
    }
    return x;
}

// Music: a bass line near 50 Hz with harmonics, a kick on every beat and noisy hats between.
function music(sr, sec, seed) {
    const rnd = mulberry(seed), x = new Float32Array(Math.round(sr * sec)), beat = Math.round(sr * .5);
    for (let i = 0; i < x.length; i++) {
        const t = i / sr, b = i % beat, f = [49, 55, 41, 62][Math.floor(i / (beat * 4)) % 4];
        x[i] = .3 * Math.sin(2 * Math.PI * f * t) + .12 * Math.sin(4 * Math.PI * f * t) + .06 * Math.sin(6 * Math.PI * f * t)
            + .5 * Math.exp(-b / (sr * .06)) * Math.sin(2 * Math.PI * 60 * b / sr * (1 + Math.exp(-b / (sr * .02))))
            + (b > beat / 2 ? .05 * Math.exp(-(b - beat / 2) / (sr * .02)) * (rnd() * 2 - 1) : 0);
    }
    return x;
}

// |H(f)| of the K-weighting filter from the 48 kHz coefficients printed in ITU-R BS.1770-4,
// independent of how the page derives its own.
function kGain48(f) {
    const stages = [[[1.53512485958697, -2.69169618940638, 1.19839281085285], [1, -1.69065929318241, .73248077421585]],
        [[1, -2, 1], [1, -1.99004745483398, .99007225036621]]];
    let g = 1;
    for (const [b, a] of stages) {
        const w = 2 * Math.PI * f / 48000, re = (c, k) => c[0] + c[1] * Math.cos(w) + c[2] * Math.cos(2 * w),
            im = c => -(c[1] * Math.sin(w) + c[2] * Math.sin(2 * w));
        g *= Math.hypot(re(b), im(b)) / Math.hypot(re(a), im(a));
    }
    return g;
}

// The in-between values the plain way, for checking the page's fast version against.
const P0 = [.001708984375, .010986328125, -.0196533203125, .033203125, -.0594482421875, .1373291015625,
    .97216796875, -.102294921875, .047607421875, -.026611328125, .014892578125, -.00830078125];
const P1 = [-.0291748046875, .029296875, -.0517578125, .089111328125, -.16650390625, .465087890625,
    .77978515625, -.2003173828125, .1015625, -.0582275390625, .0330810546875, -.0189208984375];
const PHASES = [P0, P1, P1.slice().reverse(), P0.slice().reverse()];

function slowTruePeak(chans) {
    let pk = 0;
    for (const x of chans) for (let i = 0; i < x.length; i++) {
        pk = Math.max(pk, Math.abs(x[i]));
        if (i >= 6 && i < x.length - 5) for (const f of PHASES) {
            let v = 0;
            for (let t = 0; t < 12; t++) v += f[t] * x[i - 6 + t];
            pk = Math.max(pk, Math.abs(v));
        }
    }
    return pk;
}

if (suites.includes('meter')) {
    section('meter');
    // EBU Tech 3341, minimum requirements 1-5: stereo 1 kHz sine, expected -23 LUFS (-33 for #2), +-0.1 LU
    const EBU = [['1: -23 dBFS for 20 s', [[-23, 20]], -23], ['2: -33 dBFS for 20 s', [[-33, 20]], -33],
        ['3: -36/-23/-36 dBFS', [[-36, 10], [-23, 60], [-36, 10]], -23],
        ['4: -72/-36/-23/-36/-72 dBFS', [[-72, 10], [-36, 10], [-23, 60], [-36, 10], [-72, 10]], -23],
        ['5: -26/-20/-26 dBFS', [[-26, 20], [-20, 20.1], [-26, 20]], -23]];
    for (const sr of [48000, 44100]) for (const [name, segs, want] of EBU) {
        const x = concat(segs.map(([d, s]) => sine(sr, s, 1000, Math.pow(10, d / 20))));
        const got = integrated([x, x], sr);
        check(Math.abs(got - want) <= .1, `EBU Tech 3341 test ${name} at ${sr} Hz`, `read ${got.toFixed(3)}, expected ${want} +-0.1`);
    }
    const cal = integrated([sine(48000, 10, 997, 1)], 48000);
    check(Math.abs(cal + 3.01) <= .05, '997 Hz at 0 dBFS in one channel reads -3.01 LUFS', `read ${cal.toFixed(3)}`);
    // the K-weighting curve, bass included: a stereo sine reads 20 log(amplitude x |H(f)|)
    for (const sr of [48000, 44100]) for (const f of [20, 30, 40, 60, 100, 200, 1000, 3000, 10000]) {
        const amp = .1, x = sine(sr, 6, f, amp), got = integrated([x, x], sr), want = -.691 + 10 * Math.log10(amp * amp * kGain48(f) ** 2);
        check(Math.abs(got - want) <= .05, `K-weighting at ${f} Hz, ${sr} Hz`, `read ${got.toFixed(3)}, BS.1770 coefficients give ${want.toFixed(3)}`);
    }
    // gating: pauses do not count as quiet programme (averaged in, 30 s of silence would take 4 dB
    // off this one; the few blocks straddling the edges are partly tone and rightly cost 0.07)
    const tone = sine(48000, 20, 440, .1), gappy = concat([tone.subarray(0, 480000), new Float32Array(48000 * 30), tone.subarray(480000)]);
    const a = integrated([tone], 48000), b = integrated([gappy], 48000);
    check(Math.abs(a - b) <= .1, '30 s of silence inside the programme changes nothing', `${a.toFixed(3)} alone, ${b.toFixed(3)} with the gap`);
    const quiet = integrated([concat([tone, sine(48000, 20, 440, .01)])], 48000);
    check(Math.abs(quiet - a) <= .1, 'a passage 20 dB down falls under the relative gate', `${quiet.toFixed(3)} against ${a.toFixed(3)}`);
    // channel weights: surrounds count 1.41x, the LFE not at all (Web Audio's 5.1 order L R C LFE SL SR)
    const z = new Float32Array(48000 * 6), s = sine(48000, 6, 1000, .1);
    const front = integrated([s, z, z, z, z, z], 48000), surround = integrated([z, z, z, z, s, z], 48000);
    check(Math.abs(surround - front - 10 * Math.log10(1.41)) <= .01, 'a surround channel counts 1.41x', `+${(surround - front).toFixed(3)} dB`);
    check(integrated([z, z, z, s, z, z], 48000) === -Infinity, 'the LFE is not counted');
    check(integrated([new Float32Array(48000 * 3)], 48000) === -Infinity, 'silence has no loudness');
    check(integrated([sine(48000, .35, 440, .5)], 48000) === -Infinity, 'under 400 ms has no loudness');
    check(integrated([sine(48000, 5, 440, 1e-4)], 48000) === -Infinity, 'everything under -70 LUFS has no loudness');
}

if (suites.includes('truepeak')) {
    section('truepeak');
    const rnd = mulberry(7);
    let worst = 0, where = '';
    for (const n of [1, 5, 11, 12, 13, 17, 255, 256, 257, 300, 511, 1000, 4099]) for (let trial = 0; trial < 12; trial++) {
        const x = Float32Array.from({length: n}, () => (rnd() - .5) * (rnd() < .05 ? 2 : .1));
        const k = Math.floor(rnd() * n);
        if (trial % 3 === 0) for (let i = Math.max(0, k - 3); i < Math.min(n, k + 3); i++) x[i] = (i % 2 ? 1 : -1) * .9;
        const d = Math.abs(truePeak([x]) - slowTruePeak([x]));
        if (d > worst) worst = d, where = `length ${n}, burst at ${k}`;
    }
    check(worst < 1e-6, 'agrees with the plain interpolator everywhere, ends included', `off by ${worst} (${where})`);
    const cases = [['a quarter-rate sine at 45 degrees', sine(48000, 1, 12000, 1, Math.PI / 4), 0, .1],
        ['997 Hz at -6 dBFS', sine(48000, 1, 997, .5), -6.02, .05], ['a sine that hits its peak on a sample', sine(48000, 1, 8000, .8, Math.PI / 6), db(.8), .05]];
    for (const [name, x, want, tol] of cases) {
        const got = db(truePeak([x]));
        check(Math.abs(got - want) <= tol, `${name}: ${want.toFixed(2)} dBTP`, `read ${got.toFixed(3)}`);
    }
    const sp = Math.max(...sine(48000, 1, 12000, 1, Math.PI / 4).map(Math.abs));
    check(db(sp) < -2.9, 'the same quarter-rate sine is 3 dB lower on the samples - the case sample peak misses');
}

if (suites.includes('limiter')) {
    section('limiter');
    for (const [name, make] of [['speech', speech], ['music', music]]) for (const gain of [3, 8, 14, 20]) for (const sr of [44100, 48000]) {
        const x = make(sr, 30, gain * 7 + sr), k = Math.pow(10, gain / 20), y = [x.map(v => v * k)];
        const reduction = limit(y, sr, CEIL), tp = db(truePeak(y));
        check(tp <= -1 + .01, `${name} +${gain} dB at ${sr} Hz stays under -1 dBTP`, `true peak ${tp.toFixed(3)} dBTP after ${reduction.toFixed(1)} dB of limiting`);
    }
    const quiet = [sine(48000, 2, 440, .7)], copy = quiet[0].slice();
    check(limit(quiet, 48000, CEIL) === 0 && quiet[0].every((v, i) => v === copy[i]), 'audio under the ceiling passes through untouched');
    // one spike on a steady level: the gain arrives at exactly what the spike needs, along a 5 ms ramp
    const steady = new Float32Array(48000).fill(.5);
    steady[24000] = 1;
    const out = steady.slice();
    limit([out], 48000, .8);
    const g = Array.from(out, (v, i) => v / steady[i]);
    const start = g.findIndex(v => v < .9999), step = Math.max(...g.slice(1).map((v, i) => Math.abs(v - g[i])));
    check(Math.abs(g[24000] - .8) < 1e-5, 'the spike gets exactly the gain it needs', `gain ${g[24000].toFixed(6)}`);
    check(start >= 24000 - 241 && start <= 24000 - 239, 'the gain starts to fall 5 ms ahead of the spike', `${24000 - start} samples ahead`);
    check(step <= .2 / 240 + 1e-6, 'and falls in a straight ramp, no step', `largest step ${step.toFixed(6)}`);
    // the opening and the end of a file are covered like the middle
    for (const [name, x] of [['a file that starts loud', sine(48000, 1, 440, 20)], ['a file that ends on a burst', concat([sine(48000, 1, 440, .1), sine(48000, .001, 440, 20)])]]) {
        limit([x], 48000, CEIL);
        check(db(truePeak([x])) <= -1 + .01, `${name} stays under -1 dBTP`, `true peak ${db(truePeak([x])).toFixed(3)}`);
    }
}

if (suites.includes('render')) {
    section('render');
    for (const [name, make] of [['speech', speech], ['music', music]]) {
        const sr = 48000, src = [make(sr, 40, 3)], dst = [new Float32Array(src[0].length)], from = integrated(src, sr);
        for (const target of [-23, -16, -14]) {
            const r = await render(src, dst, sr, {gainDb: target - from, ceiling: CEIL, level: ch => integrated(ch, sr), target});
            const got = integrated(dst, sr), tp = db(truePeak(dst));
            check(Math.abs(got - target) <= .1 && tp <= -1 + .01, `${name} to ${target} LUFS lands there under -1 dBTP`,
                `${got.toFixed(3)} LUFS, ${tp.toFixed(2)} dBTP, ${r.reduction.toFixed(1)} dB of limiting`);
        }
        // a target nothing sensible can reach: it stops short instead of piling on gain
        const r = await render(src, dst, sr, {gainDb: -from, ceiling: CEIL, level: ch => integrated(ch, sr), target: 0});
        const extra = r.gainDb + from;
        check(extra <= 15 && db(truePeak(dst)) <= -1 + .01, `${name} to 0 LUFS stops short, still under -1 dBTP`,
            `make-up ${extra.toFixed(1)} dB, reached ${integrated(dst, sr).toFixed(2)} LUFS`);
    }
    const src = [sine(48000, 5, 440, .25)], dst = [new Float32Array(src[0].length)];
    await render(src, dst, 48000, {gainDb: 6, dc: [0], ceiling: 0, level: null, target: 0});
    check(dst[0].every((v, i) => Math.abs(v - src[0][i] * Math.pow(10, 6 / 20)) < 1e-6), 'without a ceiling or a level it is a plain gain');
    const off = [src[0].map(v => v + .1)];
    await render(off, dst, 48000, {gainDb: 0, dc: [.1], ceiling: 0, level: null, target: 0});
    check(dst[0].every((v, i) => Math.abs(v - src[0][i]) < 1e-6), 'a DC offset is taken off before the gain');
}

// The encoder the page loads, for the suites that write an MP3.
const ROOT = join(HERE, '..'), LOCAL = join(ROOT, 'node_modules/@breezystack/lamejs/dist/lamejs.iife.js');
let lame = null;
if (suites.includes('files') || suites.includes('page')) {
    if (existsSync(LOCAL)) lame = readFileSync(LOCAL, 'utf8');
    else try {
        const r = await fetch('https://cdn.jsdelivr.net/npm/@breezystack/lamejs@1.2.7/dist/lamejs.iife.js');
        if (r.ok) lame = await r.text();
    } catch (e) {}
    if (!lame) console.log('  no MP3 encoder at hand: its checks are left out');
    else vm.runInContext(lame + '\nthis.lamejs = lamejs;', ctx);
}
const latin = s => Uint8Array.from(s, c => c.charCodeAt(0)), join8 = (...p) => Uint8Array.from(p.flatMap(x => [...x]));
const frame3 = (id, body) => join8(latin(id), [0, 0, body.length >> 8, body.length & 255, 0, 0], body);
const tag3 = (...frames) => { const b = join8(...frames); return join8(latin('ID3'), [3, 0, 0, 0, 0, b.length >> 7, b.length & 127], b); };

if (suites.includes('even')) {
    section('even');
    const sr = 44100, rnd = mulberry(11), x = new Float32Array(sr * 90);
    // two people in turns of 15 s, 18 dB apart, four seconds of speech and one of room noise
    for (let i = 0, lp = 0; i < x.length; i++) {
        const t = i / sr;
        lp += .25 * ((rnd() * 2 - 1) - lp);
        x[i] = t % 5 > 4 ? .0004 * (rnd() * 2 - 1) : (Math.floor(t / 15) % 2 ? .4 : .05) * lp * Math.abs(Math.sin(t * 9));
    }
    const at = (y, a, b) => integrated([y.subarray(a * sr, b * sr)], sr), y = x.slice(), r = even([y], sr);
    const before = at(x, 17, 28) - at(x, 2, 13), after = at(y, 17, 28) - at(y, 2, 13);
    check(before > 17 && Math.abs(after) < 4, 'two talkers 18 dB apart come within 4 dB', `${before.toFixed(1)} dB before, ${after.toFixed(1)} after`);
    check(r.up <= 24 && r.down <= 10, 'and never by more than 24 up or 10 down', JSON.stringify(r));
    const room = at(y, 19.1, 19.9) - at(x, 19.1, 19.9);
    check(Math.abs(room) < 2, 'the pauses of the loud one are not pulled up', `${room.toFixed(1)} dB`);
    let jump = 0;
    const tone = sine(sr, 40, 300, .3), t2 = tone.map((v, i) => i < sr * 20 ? v : v * .1), g = t2.slice();
    even([g], sr);
    for (let i = sr; i < g.length; i++) if (Math.abs(t2[i]) > 1e-3 && Math.abs(t2[i - 1]) > 1e-3) jump = Math.max(jump, Math.abs(g[i] / t2[i] - g[i - 1] / t2[i - 1]));
    check(jump < .001, 'the gain glides, it never steps', `largest step ${jump}`);
    const still = tone.slice();
    even([still], sr);
    check(still.every((v, i) => Math.abs(v - tone[i]) < 1e-3), 'a steady sound stays as it is');
    for (const n of [0, 100, sr]) { const s = new Float32Array(n).fill(.1); even([s], sr); check(s.every(v => Math.abs(v - .1) < 1e-6), `${n} samples are too short to even out and stay`); }
    // several files as one programme read like the same sound in one file
    const a = sine(48000, 20, 1000, .2), b = sine(48000, 20, 1000, .1);
    const one = integrated([concat([a, b])], 48000), two = gated(energies([a], 48000), energies([b], 48000));
    check(Math.abs(one - two) < .05, 'an album is as loud as its songs one after the other', `${one.toFixed(3)} and ${two.toFixed(3)}`);
}

if (suites.includes('files')) {
    section('files');
    const title = frame3('TIT2', join8([0], latin('Song'))), gain = frame3('TXXX', join8([0], latin('replaygain_track_gain'), [0], latin('-9 dB'))), wide = frame3('TXXX', join8([1, 255, 254], [...'REPLAYGAIN_TRACK_GAIN'].flatMap(c => [c.charCodeAt(0), 0]), [0, 0], latin('x')));
    const other = frame3('TXXX', join8([0], latin('mood'), [0], latin('calm'))), rva = frame3('RVA2', latin('track')), norm = frame3('COMM', join8([0], latin('eng'), latin('iTunNORM'), [0], latin(' 00')));
    const got = Files.tags(join8(tag3(title, gain, wide, other, rva, norm), new Uint8Array(40), [255, 251]));
    check(Buffer.compare(Buffer.from(got.front), Buffer.from(tag3(title, other))) === 0, 'a tag keeps title and mood and loses every old volume note', Buffer.from(got.front).toString('latin1'));
    const v1 = join8(latin('TAG'), new Uint8Array(125));
    check(Files.tags(join8(new Uint8Array(300), v1)).back.length === 128 && !Files.tags(new Uint8Array(300)).front.length, 'an old tag at the end is kept, no tag is no tag');
    const odd = join8(latin('ID3'), [2, 0, 0, 0, 0, 0, 5], [1, 2, 3, 4, 5]), cutoff = join8(latin('ID3'), [3, 0, 0, 0, 0, 9, 9], [1, 2]);
    check(Files.tags(join8(odd, [9, 9])).front.length === 15 && !Files.tags(cutoff).front.length, 'a tag of version 2.2 is taken as it is, half a tag is left out');
    for (const bits of [16, 24]) {
        const src = [sine(48000, .1, 440, .5), sine(48000, .1, 880, 1.2)], w = Files.wav(src, 48000, bits), v = new DataView(w.buffer), info = Files.about(w), top = 2 ** (bits - 1) - 1;
        let worst = 0;
        for (let i = 0; i < src[0].length; i++) for (let c = 0; c < 2; c++) {
            const o = 44 + (i * 2 + c) * bits / 8, s = bits === 16 ? v.getInt16(o, true) : v.getUint8(o) | v.getUint8(o + 1) << 8 | v.getInt8(o + 2) << 16;
            worst = Math.max(worst, Math.abs(s - Math.max(-1, Math.min(1, src[c][i])) * top));
        }
        check(worst <= .51 && info.kind === 'wav' && info.bits === bits && info.rate === 48000, `a WAV of ${bits} bits holds the sound, clamped and never wrapped`, `off by ${worst}`);
    }
    check(Files.crc32([latin('1234'), latin('56789')]) === 0xCBF43926, 'CRC-32 of "123456789", the published check value');
    for (const [n, rate] of [[1, 44100], [1152 * 800, 44100], [1152 * 800 + 1, 48000], [576 * 2000 + 77, 22050]]) {
        const cuts = Files.pieces(n, rate), g = rate < 32000 ? 576 : 1152;
        check(cuts[0].from === 0 && cuts.at(-1).to === n && cuts.every((c, i) => c.from + c.skip * g === i * 800 * g), `${n} samples at ${rate} Hz are cut without a gap`);
    }
    if (lame) {
        const encode = (chans, rate, kbps) => { const e = new ctx.lamejs.Mp3Encoder(chans.length, rate, kbps), a = e.encodeBuffer(...chans), b = e.flush(); return join8(a, b); };
        const rnd = mulberry(5), n = 1152 * 60 + 333, pcm = Int16Array.from({length: n}, (_, i) => 6000 * Math.sin(i * .03) + 4000 * (rnd() - .5));
        const whole = encode([pcm], 44100, 128), split = Files.pieces(n, 44100, 20).map(c => Files.cutFrames(encode([pcm.subarray(c.from, c.to)], 44100, 128), c.skip, c.take));
        const count = b => { let k = 0, back = 0; for (let i = 0, f; (f = Files.frame(b, i)); i += f.size, k++) back += b[i + 4] | b[i + 5] >> 7; return [k, back]; };
        const [a, b] = [count(whole), count(join8(...split))];
        check(a[0] === b[0], 'an MP3 made in pieces has as many frames as one made in one go', `${a[0]} and ${b[0]}`);
        check(a[1] === 0 && b[1] === 0, 'and no frame leans on an earlier one, which is what makes pieces possible');
    }
}

if (suites.includes('page')) {
    section('page');
    const {chromium} = createRequire(import.meta.url)('playwright');
    const TYPES = {html: 'text/html', js: 'text/javascript', json: 'application/json', css: 'text/css', webp: 'image/webp', png: 'image/png'}, dir = mkdtempSync(join(tmpdir(), 'normalizer-'));
    const server = createServer((q, r) => { const f = join(ROOT, decodeURIComponent(new URL(q.url, 'http://x').pathname)); try { const b = f.endsWith('audio_normalizer.html') ? HTML : readFileSync(f); r.writeHead(200, {'content-type': TYPES[f.split('.').pop()] || 'application/octet-stream'}).end(b); } catch (e) { r.writeHead(404).end(); } });
    await new Promise(go => server.listen(0, '127.0.0.1', go));
    const browser = await chromium.launch({env: {...process.env, LC_ALL: 'C.UTF-8'}}), put = (name, b) => { writeFileSync(join(dir, name), b); return join(dir, name); };
    const visit = async (noLame, view) => {
        const c = await browser.newContext({acceptDownloads: true, ...view}), p = await c.newPage(), errors = [];
        await c.route(/^https:/, r => /lamejs/.test(r.request().url()) && lame && !noLame ? r.fulfill({body: lame, contentType: 'text/javascript', headers: {'access-control-allow-origin': '*'}}) : r.abort());
        p.on('pageerror', e => errors.push(e.message));
        await p.goto(`http://127.0.0.1:${server.address().port}/tools/audio_normalizer.html`);
        return {p, errors, done: () => p.waitForFunction(() => document.querySelector('#busy').hidden && [...document.querySelectorAll('.file')].every(f => f.querySelector('.why.bad') || /dB (louder|quieter)|right|silent|evened/.test(f.innerText)), null, {timeout: 40000}),
            save: async s => { const [d] = await Promise.all([p.waitForEvent('download'), p.locator(s).click()]); const f = join(dir, 'out-' + Math.random().toString(36).slice(2)); await d.saveAs(f); return {name: d.suggestedFilename(), b: new Uint8Array(readFileSync(f))}; }};
    };
    const wave = b => { const v = new DataView(b.buffer, b.byteOffset, b.byteLength), c = v.getUint16(22, true), n = (b.length - 44) / 2 / c; return Array.from({length: c}, (_, k) => Float32Array.from({length: n}, (_, i) => v.getInt16(44 + (i * c + k) * 2, true) / 32768)); };
    const quiet = speech(44100, 12, 4).map(v => v * .05), loud = music(44100, 12, 5);
    const files = [put('Käse quiet.wav', Files.wav([quiet], 44100, 16)), put('loud.wav', Files.wav([loud, loud], 44100, 16))];
    const row = i => `.file:nth-child(${i}) .foot > .btn`;

    const v = await visit();
    await v.done();
    check(await v.p.locator('.file').count() === 1 && await v.p.locator('.file .btn').isHidden() && await v.p.locator('#set').isHidden(), 'a visitor finds one example, already done, and no settings yet');
    await v.p.setInputFiles('#fileInput', [...files, put('silent.wav', Files.wav([new Float32Array(44100)], 44100, 16)), put('empty.mp3', ''), put('letter.mp3', 'Dear all')]);
    await v.done();
    const outs = [await v.save(row(1)), await v.save(row(2))];
    for (const o of outs) { const got = integrated(wave(o.b), 44100), tp = db(truePeak(wave(o.b))); check(Math.abs(got + 14) <= .15 && tp <= -.95, `${o.name} is at -14 LUFS under -1 dBTP`, `${got.toFixed(2)} LUFS, ${tp.toFixed(2)} dBTP`); }
    check(outs[0].name === 'Käse quiet_normalized.wav', 'and has the name of its file', outs[0].name);
    const texts = await v.p.locator('.file').allInnerTexts();
    check(/silent from beginning to end/.test(texts[2]) && /empty/.test(texts[3]) && /no sound in this file/.test(texts[4]), 'a silent, an empty and a wrong file each say what they are', texts.slice(2).join(' / '));
    const z = await v.save('#all'), zv = new DataView(z.b.buffer);
    check(z.name === 'all_normalized.zip' && zv.getUint16(z.b.length - 12, true) === 2 && Files.crc32([z.b.subarray(30 + zv.getUint16(26, true), 30 + zv.getUint16(26, true) + zv.getUint32(18, true))]) === zv.getUint32(14, true), 'the ZIP holds the two that worked, the first whole');
    await v.p.click('#goal-tv');
    await v.done();
    check(Math.abs(integrated(wave((await v.save(row(1))).b), 44100) + 23) <= .15, 'another target sets every file again');
    await v.p.check('#album');
    await v.done();
    const both = [wave((await v.save(row(1))).b), wave((await v.save(row(2))).b)], gap = integrated(both[1], 44100) - integrated(both[0], 44100), was = integrated([loud, loud], 44100) - integrated([quiet], 44100);
    check(Math.abs(gap - was) < .2, 'an album keeps the distance between its files', `${was.toFixed(2)} before, ${gap.toFixed(2)} after`);
    await v.p.click('#goal-loud');
    await v.done();
    const top = [wave((await v.save(row(1))).b), wave((await v.save(row(2))).b)], wide = integrated(top[1], 44100) - integrated(top[0], 44100);
    check(Math.abs(wide - was) < .7 && db(truePeak(top[1])) < -.95, 'also at a target its loudest file cannot reach', `${was.toFixed(2)} before, ${wide.toFixed(2)} after`);
    await v.p.uncheck('#album');
    await v.p.click('#goal-own');
    await v.p.selectOption('#mode', 'peak');
    await v.p.fill('#target', '-0,3');
    await v.p.press('#target', 'Tab');
    await v.done();
    await v.p.click('#target');
    await v.p.waitForTimeout(100);
    await v.p.keyboard.type('19');
    check(await v.p.inputValue('#target') === '19', 'typing into the target takes the place of the old number', await v.p.inputValue('#target'));
    await v.p.fill('#target', '1914');
    await v.p.press('#target', 'Tab');
    check(await v.p.isVisible('#wrong') && /−0\.3 dB peak/.test(await v.p.locator('.said').first().innerText()), 'a number that cannot be meant is refused and changes nothing');
    await v.p.fill('#target', '-0.3 dB');
    await v.p.press('#target', 'Tab');
    await v.done();
    const pk = wave((await v.save(row(1))).b)[0].reduce((m, v) => Math.max(m, Math.abs(v)), 0);
    check(Math.abs(db(pk) + .3) < .02, 'an own target of -0,3 dB peak, typed with a comma', db(pk).toFixed(3));
    await v.p.click('.file:nth-child(1) .play');
    await v.p.waitForFunction(() => !/^0:00/.test(document.querySelector('.time').textContent), null, {timeout: 6000}).catch(() => {});
    await v.p.click('.file:nth-child(1) .ab button:first-child');
    check(/^0:0[1-9]/.test(await v.p.locator('.time').first().innerText()) && /^Pause/.test(await v.p.locator('.play').first().getAttribute('aria-label')), 'it plays, and "Before" goes on at the same place');
    await v.p.reload();
    await v.done();
    check(await v.p.locator('#goal-own').getAttribute('aria-pressed') === 'true' && await v.p.inputValue('#target') === '−0.3', 'the settings are there again after a reload');
    check(!v.errors.length, 'no error on the page', v.errors.join(' | '));

    // the page's keys: a second file while the first is worked on, and a removal, leave nothing hanging
    const w = await visit();
    await w.p.setInputFiles('#fileInput', files[0]); await w.p.setInputFiles('#fileInput', files[1]); await w.p.click('.file:nth-child(1) .x'); await w.p.click('#goal-voice'); await w.p.click('#goal-loud');
    await w.done();
    check(await w.p.locator('.file').count() === 1 && /−9\.0 LUFS/.test(await w.p.locator('.said').innerText()), 'adding, removing and changing one\'s mind while it works ends at the last wish', await w.p.locator('.said').innerText());

    if (lame) {
        const pcm = Int16Array.from(loud, x => x * 9000), e = new ctx.lamejs.Mp3Encoder(1, 44100, 128), cover = frame3('APIC', new Uint8Array(500).fill(7));
        const song = put('song.mp3', join8(tag3(frame3('TIT2', join8([0], latin('Song'))), cover), e.encodeBuffer(pcm), e.flush()));
        const m = await visit(false, {viewport: {width: 390, height: 664}, isMobile: true, hasTouch: true});
        await m.p.setInputFiles('#fileInput', song);
        await m.done();
        const o = await m.save(row(1)), head = Buffer.from(o.b.subarray(0, 700)).toString('latin1');
        check(o.name === 'song_normalized.mp3' && /^ID3/.test(head) && /TIT2/.test(head) && /APIC/.test(head), 'an MP3 comes back as one, with its title and cover', o.name);
        writeFileSync(join(dir, 'back.mp3'), o.b);
        const back = await m.p.evaluate(async b => { const d = await new OfflineAudioContext(1, 1, 44100).decodeAudioData(new Uint8Array(b).buffer); return [...d.getChannelData(0)]; }, [...o.b]);
        const got = integrated([Float32Array.from(back)], 44100);
        check(Math.abs(got + 14) <= .2 && Math.abs(back.length - loud.length) < 3000, 'and is at -14 LUFS once decoded, as long as before', `${got.toFixed(2)} LUFS, ${back.length} of ${loud.length} samples`);
        check(!m.errors.length && await m.p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'no error and nothing wider than a phone', m.errors.join(' | '));
        const n = await visit(true);
        await n.p.setInputFiles('#fileInput', song);
        await n.done();
        check(/could not be loaded/.test(await n.p.locator('#note').innerText()) && (await n.save(row(1))).name === 'song_normalized.wav', 'without the encoder the page says so and gives a WAV');
        // noise is what an encoder changes most: level and peaks have to be right in the saved MP3, not in what went into it
        const h = await visit(), hiss = speech(44100, 40, 9).map((v, i) => v * (i < 44100 * 20 ? .3 : .02)), rough = new ctx.lamejs.Mp3Encoder(1, 44100, 96), q = Int16Array.from(hiss, x => x * 32767);
        await h.p.setInputFiles('#fileInput', put('talk.mp3', join8(rough.encodeBuffer(q), rough.flush())));
        await h.done();
        const read = async b => [Float32Array.from(await h.p.evaluate(async b => { const d = await new OfflineAudioContext(1, 1, 44100).decodeAudioData(new Uint8Array(b).buffer); return [...d.getChannelData(0)]; }, [...b]))];
        const x = await read((await h.save(row(1))).b);
        check(Math.abs(integrated(x, 44100) + 14) <= .15 && db(truePeak(x)) < -.9, 'a noisy talk is at -14 LUFS under -1 dBTP in the saved MP3, too', `${integrated(x, 44100).toFixed(2)} LUFS, ${db(truePeak(x)).toFixed(2)} dBTP`);
        check(await h.p.locator('.hint').isVisible(), 'a talk with a quiet half is offered to be evened out');
        await h.p.click('.link');
        await h.done();
        const y = await read((await h.save(row(1))).b), part = (z, a, b) => integrated([z[0].subarray(a * 44100, b * 44100)], 44100);
        check(part(x, 1, 18) - part(x, 22, 39) > 17 && part(y, 1, 18) - part(y, 22, 39) < 6 && /evened out/.test(await h.p.locator('.said').innerText()), 'and one tap does it', `${(part(x, 1, 18) - part(x, 22, 39)).toFixed(1)} dB apart, then ${(part(y, 1, 18) - part(y, 22, 39)).toFixed(1)}`);
        check(!h.errors.length, 'still no error', h.errors.join(' | '));
    }
    await browser.close();
    server.close();
    rmSync(dir, {recursive: true});
}

console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
