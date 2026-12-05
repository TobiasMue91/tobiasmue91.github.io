#!/usr/bin/env node
// Test suite for tools/audio_pitch_shifter.html.
//
// The page promises three things a listener cannot check by ear: the pitch moves by exactly the semitones and
// cents shown, the length and timing stay the same to the sample, and the WAV it writes is the audio it rendered.
// This runs the page's DOM-free core (the <script id="core"> block) in Node and checks it against things that are
// certain: the frequencies of pure tones and chords (2^(n/12) of the input), sample-exact lengths, onsets that do
// not move, the spectral envelope of a synthetic vowel (formants stay put when asked to), a WAV header written
// by the RIFF rules, sample rates in hand-built headers of each container, and the shift notation people type.
// No browser, no server.
//
//   node test/audio_pitch_shifter.mjs                  # everything
//   node test/audio_pitch_shifter.mjs pitch formants   # named suites only
//   node test/audio_pitch_shifter.mjs --page=path.html # run against another copy of the page
//
// Suites: fft, identity, pitch, timing, formants, render, wav, sniff, parse.

import {readFileSync} from 'fs';
import {fileURLToPath} from 'url';
import {dirname, join} from 'path';
import vm from 'vm';

const HERE = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const pageArg = args.find(a => a.startsWith('--page='));
const PAGE = pageArg ? pageArg.slice(7) : join(HERE, '..', 'tools', 'audio_pitch_shifter.html');
const ALL = ['fft', 'identity', 'pitch', 'timing', 'formants', 'render', 'wav', 'ogg', 'sniff', 'parse'];
const picked = args.filter(a => !a.startsWith('--'));
const suites = picked.length ? picked : ALL;

let failures = 0, passes = 0;
const fail = (what, detail) => { failures++; console.log(`  FAIL  ${what}${detail ? '\n          ' + detail : ''}`); };
const pass = what => { passes++; if (process.env.VERBOSE) console.log(`  ok    ${what}`); };
const check = (ok, what, detail) => ok ? pass(what) : fail(what, detail);
const section = name => console.log(`\n=== ${name} ===`);

const HTML = readFileSync(PAGE, 'utf8');
const core = HTML.match(/<script id="core">([\s\S]*?)<\/script>/);
if (!core) { console.log('no <script id="core"> block in ' + PAGE); process.exit(1); }
const ctx = vm.createContext({});
vm.runInContext(core[1] + '\nthis.PitchCore = PitchCore;', ctx);
const P = ctx.PitchCore;

const TAU = 2 * Math.PI;
const cents = (f, ref) => 1200 * Math.log2(f / ref);
const db = v => 20 * Math.log10(v);

function tones(freqs, sr, seconds, amp = 0.5) {
    const n = Math.round(sr * seconds), x = new Float32Array(n);
    for (let i = 0; i < n; i++) { let s = 0; for (const f of freqs) s += Math.sin(TAU * f * i / sr); x[i] = amp * s / freqs.length; }
    return x;
}
// Least-squares fit of sinusoids at the given frequencies, block by block (phase free): energy explained vs residual.
function snr(x, freqs, sr) {
    const B = 4096, a = Math.floor(x.length * 0.25), b = Math.floor(x.length * 0.75);
    let sig = 0, tot = 0;
    for (let s = a; s + B <= b; s += B) {
        const r = Float64Array.from(x.subarray(s, s + B));
        let e = 0; for (const v of r) e += v * v; tot += e;
        for (const f of freqs) {
            let c = 0, d = 0;
            for (let i = 0; i < B; i++) { const ph = TAU * f * (s + i) / sr; c += r[i] * Math.cos(ph); d += r[i] * Math.sin(ph); }
            c *= 2 / B; d *= 2 / B;
            for (let i = 0; i < B; i++) { const ph = TAU * f * (s + i) / sr; r[i] -= c * Math.cos(ph) + d * Math.sin(ph); }
        }
        let er = 0; for (const v of r) er += v * v; sig += e - er;
    }
    return 10 * Math.log10(sig / Math.max(1e-30, tot - sig));
}
// Frequency of the strongest partial near `guess`: a fine DFT scan around it with golden-section refinement.
function freqNear(x, sr, guess) {
    const a = Math.floor(x.length * 0.25), n = Math.min(x.length - a, 1 << 15);
    const w = new Float64Array(n);
    for (let i = 0; i < n; i++) w[i] = x[a + i] * (0.5 - 0.5 * Math.cos(TAU * i / n));
    const mag = f => { let re = 0, im = 0; for (let i = 0; i < n; i++) { re += w[i] * Math.cos(TAU * f * i / sr); im += w[i] * Math.sin(TAU * f * i / sr); } return Math.hypot(re, im); };
    let lo = guess * Math.pow(2, -0.6 / 12), hi = guess * Math.pow(2, 0.6 / 12), best = guess, bm = 0;
    for (let k = 0; k <= 60; k++) { const f = lo + (hi - lo) * k / 60, m = mag(f); if (m > bm) { bm = m; best = f; } }
    lo = best - (hi - lo) / 60; hi = best + (hi - lo) / 60;
    for (let it = 0; it < 40; it++) { const m1 = lo + (hi - lo) * 0.382, m2 = lo + (hi - lo) * 0.618; if (mag(m1) > mag(m2)) hi = m2; else lo = m1; }
    return (lo + hi) / 2;
}
function rms(x, a, b) { let e = 0; for (let i = a; i < b; i++) e += x[i] * x[i]; return Math.sqrt(e / Math.max(1, b - a)); }
const renderOne = (x, sr, st, opts) => P.render(x, sr, st, opts || {}).data;

/* ---------------- FFT ---------------- */
if (suites.includes('fft')) {
    section('fft');
    for (const n of [8, 64, 1024]) {
        const x = Array.from({length: n}, (_, i) => Math.sin(i * 0.37) + 0.3 * Math.cos(i * 1.9) + (i % 7) / 10);
        const re = Float64Array.from(x), im = new Float64Array(n);
        P.fft(re, im, false);
        let err = 0;
        for (let k = 0; k < n; k++) {
            let r = 0, m = 0;
            for (let t = 0; t < n; t++) { r += x[t] * Math.cos(TAU * k * t / n); m -= x[t] * Math.sin(TAU * k * t / n); }
            err = Math.max(err, Math.abs(r - re[k]), Math.abs(m - im[k]));
        }
        check(err < 1e-9 * n, `fft ${n} matches the direct DFT`, `max error ${err}`);
        const rr = new Float64Array(n / 2 + 1), ri = new Float64Array(n / 2 + 1);
        P.rfft(Float64Array.from(x), rr, ri);
        let e2 = 0;
        for (let k = 0; k <= n / 2; k++) e2 = Math.max(e2, Math.abs(rr[k] - re[k]), Math.abs(ri[k] - im[k]));
        check(e2 < 1e-9 * n, `rfft ${n} matches the complex fft`, `max error ${e2}`);
        const y = new Float64Array(n);
        P.irfft(rr, ri, y);
        let e3 = 0;
        for (let t = 0; t < n; t++) e3 = Math.max(e3, Math.abs(y[t] / n - x[t]));
        check(e3 < 1e-12, `irfft ${n} inverts rfft`, `max error ${e3}`);
    }
}

/* ---------------- identity at 0 semitones ---------------- */
if (suites.includes('identity')) {
    section('identity');
    const sr = 44100, x = new Float32Array(sr);
    let s = 12345;
    for (let i = 0; i < x.length; i++) { s = (s * 16807) % 2147483647; x[i] = (s / 2147483647 - 0.5) * 0.8; }
    const y = renderOne(x, sr, 0);
    let same = y.length === x.length;
    for (let i = 0; same && i < x.length; i++) same = y[i] === x[i];
    check(same, '0 semitones renders the input bit for bit');
    // the streaming shifter at ratio 1 (what the player runs while a shift is being changed back to 0)
    const sh = new P.Shifter({sampleRate: sr}), out = new Float32Array(x.length + sh.latency), inp = new Float32Array(x.length + sh.latency);
    inp.set(x); sh.process(inp, out);
    let err = 0;
    for (let i = 0; i < x.length; i++) err = Math.max(err, Math.abs(out[i + sh.latency] - x[i]));
    check(err < 1e-5, 'the file shifter at ratio 1 reconstructs the input exactly', `error ${err}`);
    const live = new P.Shifter({sampleRate: sr, live: true}), o2 = new Float32Array(inp.length);
    live.process(inp, o2);
    err = 0;
    for (let i = 0; i < x.length; i++) err = Math.max(err, Math.abs(o2[i + live.latency] - x[i]));
    check(err < 1e-5, 'the live single-band shifter at ratio 1 reconstructs the input exactly', `error ${err}`);
    check(new P.Shifter({sampleRate: 44100}).latency === 4096 && new P.Shifter({sampleRate: 96000}).latency === 8192 && new P.Shifter({sampleRate: 48000, live: true}).latency === 2048,
        'frames of ~93 ms for files (4096 at 44.1 kHz, 8192 at 96 kHz), ~46 ms live (2048 at 48 kHz)');
}

/* ---------------- pitch ---------------- */
if (suites.includes('pitch')) {
    section('pitch');
    // pure tones across the range and the sample rates people have
    const cases = [];
    for (const sr of [44100, 48000]) for (const f of [110, 440, 2500]) for (const st of [-24, -12, -7, -1, 0.5, 1, 7, 12, 24]) cases.push([sr, f, st]);
    cases.push([22050, 440, 5], [96000, 440, -5], [96000, 7000, 12], [44100, 55, 3], [44100, 41.2, -2], [44100, 9000, 5], [8000, 300, 4]);
    let worst = 0, worstCase = '';
    for (const [sr, f, st] of cases) {
        const target = f * Math.pow(2, st / 12);
        if (target > sr * 0.45) continue;
        const y = renderOne(tones([f], sr, 1.5), sr, st);
        const got = freqNear(y, sr, target), c = Math.abs(cents(got, target));
        if (c > worst) { worst = c; worstCase = `${f} Hz ${st > 0 ? '+' : ''}${st} st at ${sr}`; }
        check(c < 1, `${f} Hz shifted ${st} st at ${sr} Hz lands on ${target.toFixed(2)} Hz`, `got ${got.toFixed(2)} Hz (${cents(got, target).toFixed(2)} cents)`);
        // below 60 Hz a 93 ms frame holds only a few periods: the floor is lower there
        const q = snr(y, [target], sr), min = target < 60 ? 24 : 30;
        check(q > min, `${f} Hz ${st} st at ${sr}: a clean tone (SNR > ${min} dB)`, `SNR ${q.toFixed(1)} dB`);
        const lvl = rms(y, y.length >> 2, (3 * y.length) >> 2) / (0.5 / Math.SQRT2);
        check(Math.abs(db(lvl)) < 1, `${f} Hz ${st} st at ${sr}: level kept within 1 dB`, `${db(lvl).toFixed(2)} dB`);
    }
    console.log(`  worst pitch error ${worst.toFixed(3)} cents (${worstCase})`);
    // cents alone: the A440 -> A432 retune
    {
        const sr = 44100, y = renderOne(tones([440], sr, 2), sr, -0.3177);
        const got = freqNear(y, sr, 432);
        check(Math.abs(got - 432) < 0.1, '440 Hz retuned by -31.77 cents is 432 Hz', `got ${got.toFixed(3)}`);
    }
    // chords and close partials: every partial lands where it should, little else appears
    for (const [freqs, st, min] of [[[261.63, 329.63, 392], 5, 25], [[220, 277.18, 329.63], -7, 20], [[98, 123.47, 146.83, 196], -3, 18],
        [[110, 440, 1760], 3, 35], [[1000, 1100], 2, 25], [[3000, 5000], -5, 35], [[82.41, 110, 146.83, 196, 246.94, 329.63], 2, 15]]) {
        const sr = 44100, r = Math.pow(2, st / 12), y = renderOne(tones(freqs, sr, 2), sr, st);
        const q = snr(y, freqs.map(f => f * r), sr);
        check(q > min, `chord ${freqs.join('/')} shifted ${st}: partials in place (SNR > ${min} dB)`, `SNR ${q.toFixed(1)} dB`);
        for (const f of freqs) {
            const got = freqNear(y, sr, f * r);
            check(Math.abs(cents(got, f * r)) < 3, `chord partial ${f} -> ${(f * r).toFixed(2)} Hz`, `got ${got.toFixed(2)}`);
        }
    }
    // a gliding tone (vibrato-like) keeps gliding, at the shifted pitch
    {
        const sr = 44100, n = sr * 2, x = new Float32Array(n);
        let ph = 0;
        for (let i = 0; i < n; i++) { const f = 440 * Math.pow(2, 0.5 * Math.sin(TAU * 5 * i / sr) / 12); ph += TAU * f / sr; x[i] = 0.5 * Math.sin(ph); }
        const y = renderOne(x, sr, 4);
        // zero-crossing frequency over the middle second averages the vibrato
        let zc = 0;
        for (let i = sr / 2 + 1; i < 1.5 * sr; i++) if (y[i - 1] < 0 && y[i] >= 0) zc++;
        const target = 440 * Math.pow(2, 4 / 12);
        check(Math.abs(cents(zc, target)) < 10, 'vibrato 440 Hz +4 st averages to 554 Hz', `got ${zc} crossings/s`);
        const lvl = db(rms(y, sr / 2, 1.5 * sr) / (0.5 / Math.SQRT2));
        check(Math.abs(lvl) < 1.5, 'vibrato keeps its level within 1.5 dB', `${lvl.toFixed(2)} dB`);
    }
}

/* ---------------- timing ---------------- */
if (suites.includes('timing')) {
    section('timing');
    for (const n of [0, 1, 100, 4097, 44101]) {
        const y = renderOne(tones([440], 44100, n / 44100), 44100, 3);
        check(y.length === n, `${n} samples in, ${n} out`);
    }
    // a tone burst starts and stops where it did
    for (const st of [-12, 7, 12]) {
        const sr = 48000, n = sr * 2, x = new Float32Array(n), a = Math.round(0.7 * sr), b = Math.round(1.3 * sr);
        for (let i = a; i < b; i++) x[i] = 0.5 * Math.sin(TAU * 600 * i / sr);
        const y = renderOne(x, sr, st), env = i => rms(y, i - 240, i + 240);
        // the -6 dB points of the envelope
        let on = 0, off = 0;
        const half = 0.5 * 0.5 / Math.SQRT2;
        for (let i = 480; i < n - 480; i += 24) { if (!on && env(i) > half) on = i; if (on && env(i) > half) off = i; }
        check(Math.abs(on - a) < 0.012 * sr, `burst at ${st} st starts on time`, `${((on - a) / sr * 1000).toFixed(1)} ms off`);
        check(Math.abs(off - b) < 0.012 * sr, `burst at ${st} st stops on time`, `${((off - b) / sr * 1000).toFixed(1)} ms off`);
        check(rms(y, 0, a - 0.1 * sr) < 0.01, `burst at ${st} st: silence before it stays quiet (pre-echo < -37 dB)`, `${db(rms(y, 0, a - 0.1 * sr)).toFixed(1)} dB`);
    }
    // a click stays a click: most of its energy within 30 ms of where it was
    {
        const sr = 44100, x = new Float32Array(sr), at = 22050;
        for (let i = 0; i < 64; i++) x[at + i] = 0.8 * Math.exp(-i / 8) * Math.sin(i * 1.3);
        const y = renderOne(x, sr, 5);
        const near = rms(y, at - 1323, at + 1323) ** 2 * 2646, all = rms(y, 0, sr) ** 2 * sr;
        check(near / all > 0.85, 'a click keeps 85% of its energy within 30 ms', `${(100 * near / all).toFixed(1)}%`);
    }
    // silence stays silence, a streaming shifter fed in odd block sizes matches one fed at once
    {
        const y = renderOne(new Float32Array(30000), 44100, 7);
        check(y.every(v => v === 0), 'silence in, silence out');
        const sr = 44100, x = tones([330, 495], sr, 1);
        const a = new P.Shifter({sampleRate: sr}), b = new P.Shifter({sampleRate: sr});
        a.setSemitones(-5); b.setSemitones(-5);
        const ya = new Float32Array(x.length); a.process(x, ya);
        const yb = new Float32Array(x.length);
        for (let p = 0, k = 1; p < x.length; k = (k * 7 + 3) % 1000 + 1) { const q = Math.min(x.length, p + k); b.process(x.subarray(p, q), yb.subarray(p, q)); p = q; }
        let d = 0; for (let i = 0; i < x.length; i++) d = Math.max(d, Math.abs(ya[i] - yb[i]));
        check(d < 1e-6, 'block size does not change the output', `max difference ${d}`);
    }
}

/* ---------------- formants ---------------- */
if (suites.includes('formants')) {
    section('formants');
    // a synthetic vowel: a 130 Hz pulse train through resonances at 700, 1220 and 2600 Hz ("ah")
    const sr = 44100, n = sr * 2, src = new Float32Array(n);
    for (let i = 0; i < n; i += Math.round(sr / 130)) src[i] = 1;
    let x = src;
    for (const [f, bw] of [[700, 110], [1220, 120], [2600, 160]]) {
        const r = Math.exp(-Math.PI * bw / sr), c = 2 * r * Math.cos(TAU * f / sr), out = new Float32Array(n);
        for (let i = 0; i < n; i++) out[i] = x[i] + c * (i > 0 ? out[i - 1] : 0) - r * r * (i > 1 ? out[i - 2] : 0);
        x = out;
    }
    let pk = 0; for (const v of x) pk = Math.max(pk, Math.abs(v));
    x = x.map(v => 0.5 * v / pk);
    // Measure the amplitude of every harmonic; the input's harmonics sample its envelope. After a shift, each new
    // harmonic should sit on the input's envelope (interpolated in dB) when formants are kept.
    const f0 = sr / Math.round(sr / 130);
    function amp(y, f) {
        let re = 0, im = 0; const a = sr / 2, N = sr / 2;
        for (let i = 0; i < N; i++) { const w = 0.5 - 0.5 * Math.cos(TAU * i / N); re += y[a + i] * w * Math.cos(TAU * f * i / sr); im += y[a + i] * w * Math.sin(TAU * f * i / sr); }
        return Math.hypot(re, im) / N * 4;
    }
    const inH = [];
    for (let h = 1; h * f0 < 4000; h++) inH.push([h * f0, Math.log(amp(x, h * f0))]);
    const envIn = f => {
        for (let i = 0; i < inH.length - 1; i++) if (f >= inH[i][0] && f <= inH[i + 1][0]) { const t = (f - inH[i][0]) / (inH[i + 1][0] - inH[i][0]); return Math.exp(inH[i][1] * (1 - t) + inH[i + 1][1] * t); }
        return Math.exp(inH[inH.length - 1][1]);
    };
    const envErr = (y, r) => {
        const e = [];
        for (let h = 1; h * f0 * r < 3500; h++) if (h * f0 * r >= f0) e.push(db(amp(y, h * f0 * r) / envIn(h * f0 * r)));
        return Math.sqrt(e.reduce((a, b) => a + b * b, 0) / e.length);
    };
    for (const st of [5, -5, 9]) {
        const r = Math.pow(2, st / 12);
        const kept = renderOne(x, sr, st, {formants: true}), moved = renderOne(x, sr, st, {formants: false});
        const ek = envErr(kept, r), em = envErr(moved, r);
        check(ek < 7, `${st} st with formants kept: harmonics follow the original vowel envelope (RMS error < 7 dB)`, `${ek.toFixed(1)} dB`);
        check(ek < 0.6 * em, `${st} st: keeping formants is much closer to the original envelope than not`, `${ek.toFixed(1)} vs ${em.toFixed(1)} dB`);
        const got = freqNear(kept, sr, f0 * r * 5);
        check(Math.abs(cents(got, f0 * r * 5)) < 5, `${st} st with formants kept: the pitch still moves (5th harmonic at ${(f0 * r * 5).toFixed(1)} Hz)`, `got ${got.toFixed(1)}`);
    }
}

/* ---------------- render: mix, gain, peak ---------------- */
if (suites.includes('render')) {
    section('render');
    const sr = 44100, x = tones([440], sr, 1, 0.5);
    const dry = P.render(x, sr, 7, {mix: 0});
    check(dry.data.every((v, i) => v === x[i]), 'mix 0 is the original');
    const half = P.render(x, sr, 12, {mix: 0.5}).data, wet = P.render(x, sr, 12, {mix: 1}).data;
    let e = 0; for (let i = 0; i < x.length; i++) e = Math.max(e, Math.abs(half[i] - 0.5 * (wet[i] + x[i])));
    check(e < 1e-6, 'mix 50% is half shifted, half original');
    const g = P.render(x, sr, 0, {gain: Math.pow(10, 6 / 20)});
    check(Math.abs(g.peak - 0.5 * Math.pow(10, 6 / 20)) < 1e-4, '+6 dB doubles the level and the reported peak follows', `peak ${g.peak}`);
    let calls = 0;
    const cancelled = P.render(tones([440], sr, 3), sr, 3, {}, () => { calls++; return false; });
    check(cancelled === null && calls === 1, 'returning false from progress cancels the render');
    const steps = [];
    P.render(tones([440], sr, 3), sr, 3, {}, f => { steps.push(f); });
    check(steps[steps.length - 1] === 1 && steps.every((f, i) => i === 0 || f >= steps[i - 1]), 'progress rises to 1');
}

/* ---------------- WAV ---------------- */
if (suites.includes('wav')) {
    section('wav');
    const L = Float32Array.from([0, 0.5, -0.5, 1, -1, 1.5, -1.5, 1e-6]), R = L.map(v => -v);
    for (const bits of [16, 24]) {
        const buf = P.encodeWav([L, R], 48000, bits), v = new DataView(buf), s = o => String.fromCharCode(...new Uint8Array(buf, o, 4));
        const bps = bits / 8;
        check(s(0) === 'RIFF' && s(8) === 'WAVE' && s(12) === 'fmt ' && s(36) === 'data', `${bits}-bit: RIFF/WAVE/fmt /data chunks`);
        check(v.getUint32(4, true) === buf.byteLength - 8, `${bits}-bit: RIFF size`);
        check(v.getUint16(20, true) === 1 && v.getUint16(22, true) === 2 && v.getUint32(24, true) === 48000, `${bits}-bit: PCM, 2 channels, 48000 Hz`);
        check(v.getUint32(28, true) === 48000 * 2 * bps && v.getUint16(32, true) === 2 * bps && v.getUint16(34, true) === bits, `${bits}-bit: byte rate, block align, bits`);
        check(v.getUint32(40, true) === L.length * 2 * bps && buf.byteLength === 44 + L.length * 2 * bps, `${bits}-bit: data size`);
        const read = (i, c) => {
            const o = 44 + (i * 2 + c) * bps;
            if (bits === 16) return v.getInt16(o, true) / 32767;
            const u = v.getUint8(o) | v.getUint8(o + 1) << 8 | v.getInt8(o + 2) << 16;
            return u / 8388607;
        };
        const tol = bits === 16 ? 2.5 / 32767 : 1 / 8388607;
        check(Math.abs(read(1, 0) - 0.5) < tol && Math.abs(read(2, 0) + 0.5) < tol && Math.abs(read(1, 1) + 0.5) < tol, `${bits}-bit: ±0.5 round-trips, channels interleaved`);
        check(read(5, 0) <= 1 && read(5, 0) > 0.999 && read(6, 0) >= -1.0001 && read(6, 0) < -0.999, `${bits}-bit: values past full scale clamp instead of wrapping`);
    }
    const half = P.encodeWav([Float32Array.from([0.8])], 44100, 24, 0.5), hv = new DataView(half);
    const u = hv.getUint8(44) | hv.getUint8(45) << 8 | hv.getInt8(46) << 16;
    check(Math.abs(u / 8388607 - 0.4) < 1e-6, 'the gain argument scales the written samples');
    const sil = new DataView(P.encodeWav([new Float32Array(1000)], 44100, 16));
    let mx = 0; for (let i = 0; i < 1000; i++) mx = Math.max(mx, Math.abs(sil.getInt16(44 + 2 * i, true)));
    check(mx <= 1, '16-bit dither stays within one step on silence', `max ${mx}`);
}

/* ---------------- Ogg Opus container (RFC 3533 pages, RFC 7845 headers) ---------------- */
if (suites.includes('ogg')) {
    section('ogg');
    check(P.oggCrc(new TextEncoder().encode('123456789')) === 0x89a1897f, 'Ogg CRC-32 (poly 0x04c11db7, init 0, unreflected) matches its check value',
        P.oggCrc(new TextEncoder().encode('123456789')).toString(16));
    // 120 packets of 960 samples (2.4 s), one of them longer than 255 bytes so it needs two lacing values
    const pk = [], sm = [];
    for (let i = 0; i < 120; i++) { pk.push(new Uint8Array(i === 7 ? 300 : 40 + i % 9).fill(i)); sm.push(960); }
    const total = 120 * 960 - 700, file = P.oggOpus(pk, sm, 2, 312, 44100, total), v = new DataView(file.buffer);
    const pages = [];
    for (let o = 0; o < file.length;) {
        const ok = file[o] === 0x4f && file[o + 1] === 0x67 && file[o + 2] === 0x67 && file[o + 3] === 0x53;
        if (!ok) { pages.push(null); break; }
        const nseg = file[o + 26], lac = file.subarray(o + 27, o + 27 + nseg), body = lac.reduce((a, b) => a + b, 0), len = 27 + nseg + body;
        const copy = file.slice(o, o + len); new DataView(copy.buffer).setUint32(22, 0, true);
        pages.push({flags: file[o + 5], gran: v.getUint32(o + 6, true) + v.getUint32(o + 10, true) * 4294967296, seq: v.getUint32(o + 18, true),
            crcOK: P.oggCrc(copy) === v.getUint32(o + 22, true), lac: Array.from(lac), body: file.subarray(o + 27 + nseg, o + len)});
        o += len;
    }
    check(pages.every(Boolean), 'every page starts with OggS and the pages tile the file exactly');
    check(pages.every(p => p.crcOK), 'every page carries a correct CRC');
    check(pages.every((p, i) => p.seq === i), 'page sequence numbers count up from 0');
    const head = pages[0].body, hv = new DataView(head.buffer, head.byteOffset);
    check(pages[0].flags === 2 && String.fromCharCode(...head.subarray(0, 8)) === 'OpusHead' && head.length === 19, 'first page: OpusHead alone, beginning-of-stream flag');
    check(head[8] === 1 && head[9] === 2 && hv.getUint16(10, true) === 312 && hv.getUint32(12, true) === 44100 && hv.getInt16(16, true) === 0 && head[18] === 0,
        'OpusHead: version 1, 2 channels, pre-skip 312, input rate, 0 dB gain, mapping family 0');
    check(String.fromCharCode(...pages[1].body.subarray(0, 8)) === 'OpusTags' && pages[1].gran === 0 && pages[1].flags === 0, 'second page: OpusTags, granule 0');
    const audio = pages.slice(2), last = audio[audio.length - 1];
    check(last.flags === 4 && audio.slice(0, -1).every(p => p.flags === 0), 'only the last page is end-of-stream');
    check(last.gran === 312 + total, 'the last granule is pre-skip + the true length, so players trim the padding', last.gran);
    check(audio.every((p, i) => i === 0 || p.gran >= audio[i - 1].gran), 'granules never go back');
    // reassemble packets from the lacing values and compare
    const back = [];
    for (const p of audio) { let cur = 0, o = 0; for (const l of p.lac) { cur += l; if (l < 255) { back.push(p.body.subarray(o, o + cur)); o += cur; cur = 0; } } }
    check(back.length === 120 && back.every((b, i) => b.length === pk[i].length && b.every(x => x === i)), 'packets come back intact from the lacing, the 300-byte one included');
    check(audio[0].gran === 50 * 960, 'a full page ends on the count of samples decoded so far, pre-skip included (RFC 7845 \u00a74)', audio[0].gran);
    const mono = P.oggOpus([], [], 1, 312, 48000, 0);
    check(mono[0] === 0x4f && mono[27 + 1 + 9] === 1, 'an empty mono stream still makes a valid head', mono.length);
}

/* ---------------- sniffing the sample rate from headers ---------------- */
if (suites.includes('sniff')) {
    section('sniff');
    const bytes = (...parts) => { const out = []; for (const p of parts) { if (typeof p === 'string') for (const c of p) out.push(c.charCodeAt(0)); else out.push(...p); } return Uint8Array.from(out.concat(new Array(64).fill(0))); };
    const le32 = v => [v & 255, v >> 8 & 255, v >> 16 & 255, v >>> 24 & 255], be32 = v => [v >>> 24 & 255, v >> 16 & 255, v >> 8 & 255, v & 255];
    const wav = r => bytes('RIFF', le32(100), 'WAVE', 'fmt ', le32(16), [1, 0, 2, 0], le32(r), le32(r * 4), [4, 0, 16, 0], 'data', le32(0));
    check(P.sniffRate(wav(22050)) === 22050 && P.sniffRate(wav(96000)) === 96000, 'WAV: 22050 and 96000');
    check(P.sniffRate(bytes('RIFF', le32(100), 'WAVE', 'LIST', le32(5), [1, 2, 3, 4, 5, 0], 'fmt ', le32(16), [1, 0, 1, 0], le32(32000), le32(64000), [2, 0, 16, 0])) === 32000,
        'WAV: fmt after an odd-sized LIST chunk (padding byte)');
    // AIFF COMM: 80-bit extended 44100 = 0x400E AC44 0000 0000 0000
    check(P.sniffRate(bytes('FORM', be32(100), 'AIFF', 'COMM', be32(18), [0, 2, 0, 0, 0, 0, 0, 16, 0x40, 0x0e, 0xac, 0x44, 0, 0, 0, 0, 0, 0])) === 44100, 'AIFF: 44100 from the 80-bit float');
    // FLAC STREAMINFO: 20-bit rate at byte 18. 48000 = 0x0BB80
    check(P.sniffRate(bytes('fLaC', [0, 0, 0, 34], [16, 0, 16, 0, 0, 0, 0, 0, 0, 0], [0x0b, 0xb8, 0x02])) === 48000, 'FLAC: 48000 from STREAMINFO');
    check(P.sniffRate(bytes('OggS', new Array(24).fill(0), [1], 'vorbis', le32(0), [2], le32(44100))) === 44100, 'Ogg Vorbis: 44100 from the identification header');
    check(P.sniffRate(bytes('OggS', new Array(24).fill(0), 'OpusHead', [1, 2])) === 48000, 'Ogg Opus: always 48000');
    // MP3 frame headers: MPEG-1 layer III 44100 (FF FB 90), 48000 (FF FB 94), MPEG-2 22050 (FF F3 90), behind an ID3 tag
    check(P.sniffRate(bytes([0xff, 0xfb, 0x90, 0x64])) === 44100, 'MP3: MPEG-1 44100');
    check(P.sniffRate(bytes([0xff, 0xfb, 0x94, 0x64])) === 48000, 'MP3: MPEG-1 48000');
    check(P.sniffRate(bytes([0xff, 0xf3, 0x90, 0x64])) === 22050, 'MP3: MPEG-2 22050');
    check(P.sniffRate(bytes('ID3', [4, 0, 0, 0, 0, 0, 10], new Array(10).fill(0), [0xff, 0xfb, 0x94, 0x64])) === 48000, 'MP3: frame after a 10-byte ID3v2 tag');
    // MP4: ftyp then a sample entry 'mp4a' with 16.16 rate at +28 from the type
    const mp4a = ['mp4a', [0, 0, 0, 0, 0, 0, 0, 1], [0, 0, 0, 0, 0, 0, 0, 0], [0, 2, 0, 16, 0, 0, 0, 0], [0xac, 0x44, 0, 0]];
    check(P.sniffRate(bytes([0, 0, 0, 20], 'ftypM4A ', [0, 0, 0, 0], 'M4A ', [0, 0, 0, 40], ...mp4a)) === 44100, 'M4A: 44100 from the mp4a sample entry');
    check(P.sniffRate(bytes('hello, this is not audio at all')) === 0, 'text: unknown (0)');
    check(P.sniffRate(Uint8Array.from([1, 2, 3])) === 0 && P.sniffRate(new Uint8Array(0)) === 0, 'tiny and empty input: unknown (0)');
    check(P.sniffRate(wav(1000)) === 0, 'an implausible 1000 Hz header is ignored');
}

/* ---------------- the shift as people type it ---------------- */
if (suites.includes('parse')) {
    section('parse');
    const ok = [
        ['+3', 3], ['3', 3], ['-2', -2], ['−2', -2], ['–2', -2], ['2,5', 2.5], ['2.5', 2.5], ['.5', 0.5], [' +3 st ', 3],
        ['3st', 3], ['+2 ST.', 2], ['3 semitones', 3], ['1 semitone', 1], ['+1 semi', 1], ['2 Halbtöne', 2], ['50 cents', 0.5],
        ['-15c', -0.15], ['+15¢', 0.15], ['-1 octave', -12], ['2 oct', 24], ['-3 st +15c', -2.85], ['-1 oct +3 st', -9],
        ['0', 0], ['-0', 0], ['24', 24], ['-24.5', -24.5], ['＋4', 4], ['-31.77 cents', -0.32], ['1.006', 1.01],
    ];
    for (const [t, v] of ok) { const r = P.parseShift(t); check(r.ok && r.semitones === v && !Object.is(r.semitones, -0), `"${t}" -> ${v}`, JSON.stringify(r)); }
    // tunings: retune from A = 440 Hz, or from the first number
    for (const [t, v] of [['432 Hz', -0.32], ['432hz', -0.32], ['A=432', -0.32], ['a4 = 444 hz', 0.16], ['440 -> 432', -0.32], ['440 to 432 Hz', -0.32], ['442 \u2192 440', -0.08], ['415 Hz', -1.01]]) {
        const r = P.parseShift(t); check(r.ok && r.semitones === v, `tuning "${t}" -> ${v} st`, JSON.stringify(r));
    }
    check(!P.parseShift('300 hz').ok && /432 Hz/.test(P.parseShift('300 hz').error), 'a tuning outside 380-500 Hz is refused with an example');
    check(/type 432 Hz/.test(P.parseShift('432').error), 'a bare 432 suggests typing it as a tuning');
    check(P.describe(0, -32).example === 'Same key, a little lower \u00b7 A 440 \u2192 432 Hz' && P.describe(0, 16).example === 'Same key, a little higher \u00b7 A 440 \u2192 444 Hz',
        'a retune names the concert A it lands on', P.describe(0, -32).example);
    const bad = ['abc', '3 st 3 st 3', '25', '-24.6', '3 apples', '1e3', '++3', '3 3 3', '3 octaves'];
    for (const t of bad) check(!P.parseShift(t).ok && P.parseShift(t).error, `"${t}" is refused with a reason`, JSON.stringify(P.parseShift(t)));
    check(P.parseShift('').empty && P.parseShift('   ').empty, 'empty input is "empty", not an error to shout about');
    check(P.parseShift('-').partial && P.parseShift('+').partial, 'a lone sign is "partial" (typing in progress)');

    const sp = [[-2.85, -3, 15], [2.5, 2, 50], [-2.5, -2, -50], [2.51, 3, -49], [0.15, 0, 15], [-0.5, 0, -50], [0, 0, 0], [24.5, 24, 50], [-12, -12, 0]];
    for (const [t, s, c] of sp) { const r = P.split(t); check(r.semis === s && r.cents === c && !Object.is(r.semis, -0) && !Object.is(r.cents, -0), `split ${t} -> ${s} st ${c} c`, JSON.stringify(r)); }

    const lab = [[[-3, 15], '−3 st +15¢'], [[2, 0], '+2 st'], [[0, 0], '0 st'], [[0, -32], '−32¢']];
    for (const [[s, c], want] of lab) check(P.label(s, c) === want, `label ${s} ${c} -> ${want}`, P.label(s, c));
    check(P.label(-3, 15, true) === '-3 st +15c', 'ascii label for file names');

    const desc = [[2, 0, 'Whole step up', 'C becomes D, G becomes A'], [-3, 0, 'Minor third down', 'C becomes A, G becomes E'],
        [5, 0, 'Perfect fourth up', 'C becomes F, G becomes C'], [-1, 0, 'Half step down', 'C becomes B, G becomes F♯'],
        [6, 0, 'Tritone up', 'C becomes F♯, G becomes C♯'], [12, 0, 'Octave up', 'Same key, one octave higher'],
        [-24, 0, 'Two octaves down', 'Same key, two octaves lower'], [19, 0, 'Octave plus a perfect fifth up', 'C becomes G, G becomes D'],
        [-13, 0, 'Octave plus a half step down', 'C becomes B, G becomes F♯'], [0, 0, 'Original pitch', 'Nothing is changed'],
        [-3, 15, 'Minor third down', 'C becomes A, G becomes E, 15 cents sharp'], [0, -32, 'Retuned 32 cents flat', 'Same key, a little lower · A 440 → 432 Hz'],
        [3, 0, 'Minor third up', 'C becomes E♭, G becomes B♭'], [-8, 0, 'Minor sixth down', 'C becomes E, G becomes B']];
    for (const [s, c, iv, ex] of desc) { const d = P.describe(s, c); check(d.interval === iv && d.example === ex, `describe ${s} ${c}: ${iv} / ${ex}`, JSON.stringify(d)); }

    check(P.outName('Hey Jude.mp3', -3, 15) === 'Hey Jude (-3 st +15c).wav', 'file name keeps the name, drops the extension, adds the shift');
    check(P.outName('a/b:c?.wav', 2, 0) === 'a_b_c_ (+2 st).wav', 'characters file systems refuse are replaced');
    check(P.outName('', 0, -32) === 'audio (-32c).wav' && P.outName('.mp3', 1, 0) === 'audio (+1 st).wav', 'no name: "audio"');
    check(P.outName('take.final.v2', 1, 0) === 'take.final (+1 st).wav', 'only a short trailing extension is dropped');
}

console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
