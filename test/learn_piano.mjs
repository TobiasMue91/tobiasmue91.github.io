#!/usr/bin/env node
// Test suite for tools/learn_piano.html (Learn Piano).
//
// The page promises music that is written correctly, a lesson that knows a right key from a wrong one, whatever it is played
// on, and progress that stays. The logic is the page's DOM-free <script id="core">, run here in Node's vm; the rest is the real
// page in Chromium. What checks each promise:
//   music   every song and every exercise: bars add up, both hands are equally long, no two hands on one key, all within the
//           keys a computer keyboard reaches (C3 to G5), fingers 1 to 5; twelve melodies note by note against the tune as printed
//   judge   playing in time: the window, early and late, extra notes, chords, tapping, which bars need work
//   hint    where the right key is, seen from the wrong one, sharps, octaves and German names included
//   hands   where the five fingers lie: every written finger on its note, in order, a hand never wider than a ninth or so; the octave in
//           words; how long a result stays before the page turns by itself
//   cards   the hard notes come more often and never the same one twice
//   save    damaged, foreign and older saves; two tabs merged without loss; erased stays erased
//   hear    the microphone's ear on synthesized piano notes with noise, room echo and a phone's missing low end: a tune, chords, repeated
//           notes; an octave or a neighbour is not taken for the note; silence and noise play nothing
//   page    a lesson by touch, a wrong key, a reload, the computer keyboard, a MIDI keyboard (a stand-in), a piano through
//           the microphone (a sound file), a run in time, the rings of the fingers on their keys, going on to the next step and lesson, a hand one octave off, a shared address, a hidden tab, both phone positions, and no request to anyone else
//
// The hearing was tuned and measured on recordings of two grand pianos that are too large for this repository (npm:
// tonejs-instrument-piano-mp3 and @audio-samples/piano-mp3-velocity8): 80-100% of single notes (mostly above 90, a quiet bass worst), 75-100% of chords. After changing Ear,
// measure on them again; the synthesized notes here only catch what is plainly broken.
//
//   npm run test:piano                       # about 25 seconds; needs Playwright's Chromium, no server
//   node test/learn_piano.mjs music hear     # named suites only

import {createServer} from 'node:http';
import {readFileSync, writeFileSync, existsSync, statSync, mkdtempSync, rmSync} from 'node:fs';
import {join, extname} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import vm from 'node:vm';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const ALL = ['music', 'judge', 'hint', 'hands', 'cards', 'save', 'hear', 'page'], picked = process.argv.slice(2), on = s => !picked.length || picked.includes(s);
if (picked.some(p => !ALL.includes(p))) { console.log('suites: ' + ALL.join(' ')); process.exit(1); }
let failed = 0, passed = 0;
const check = (ok, what, detail) => { if (ok) passed++; else { failed++; console.log(`  FAIL  ${what}${detail !== undefined ? ': ' + detail : ''}`); } };
const eq = (got, want, what) => check(JSON.stringify(got) === JSON.stringify(want), what, `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);

const html = readFileSync(join(ROOT, 'tools/learn_piano.html'), 'utf8');
const box = {module: {exports: {}}};
vm.runInNewContext(html.match(/<script id="core">([\s\S]*?)<\/script>/)[1], box);
const C = box.module.exports;
let seed = 11;
const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x80000000;

if (on('music')) {
    const pieces = [...C.SONGS.map(s => [s.id, s]), ...C.LESSONS.flatMap(l => l.steps.map((s, i) => [`${l.id} step ${i + 1}`, s.piece]))].filter(x => x[1]);
    for (const [id, p] of pieces) {
        const q = C.readPiece(p), beats = (p.time || [4, 4])[0];
        for (const part of [q.r, q.l]) if (part) {
            const at = [...part.bars, part.total], long = at.slice(1).map((t, i) => t - at[i]), inner = long.slice(1, -1), pick = long[0] < beats;
            check(inner.every(d => d === beats), `${id}: every bar has ${beats} beats`, long.join(' '));
            check(pick ? long[0] + long[long.length - 1] === beats || long[long.length - 1] === beats : long[0] === beats, `${id}: first and last bar`, long.join(' '));
            check(part.notes.every(n => n.finger <= 5 && n.midi >= 48 && n.midi <= 79), `${id}: fingers and range`);
        }
        if (q.r && q.l) {
            eq([q.r.total, ...q.r.bars], [q.l.total, ...q.l.bars], `${id}: both hands have the same bars`);
            for (const a of q.r.notes) for (const b of q.l.notes) if (a.t < b.t + b.d && b.t < a.t + a.d) check(a.midi > b.midi, `${id}: hands apart at beat ${a.t}`, `${a.midi} ${b.midi}`);
        }
    }
    const tune = id => C.stepsOf(C.song(id), C.song(id).r ? 'r' : 'l').map(s => s.notes[s.notes.length - 1]).map(n => 'CDEFGAB'[n.letter] + (n.acc > 0 ? '#' : n.acc < 0 ? 'b' : '')).join('');
    // as printed: hymnals and songbooks; Silent Night also against the Essen folk song collection (B0748)
    const PRINTED = {
        'mary-had-a-little-lamb': 'EDCDEEEDDDEGGEDCDEEEEDDEDC',
        'ode-to-joy': 'EEFGGFEDCCDEEDDEEFGGFEDCCDEDCCDDECDEFECDEFEDCDGEEFGGFEDCCDEDCC',
        'when-the-saints': 'CEFGCEFGCEFGECEDEEDCEGGFEFGECDC',
        'jingle-bells': 'EEEEEEEGCDEFFFFFEEEEEDDEDGEEEEEEEGCDEFFFFFEEEEGGFDC',
        'twinkle-twinkle': 'CCGGAAGFFEEDDCGGFFEEDGGFFEEDCCGGAAGFFEEDDC',
        'frere-jacques': 'CDECCDECEFGEFGGAGFECGAGFECCGCCGC',
        'happy-birthday': 'GGAGCBGGAGDCGGGECBAFFECDC',
        'silent-night': 'GAGEGAGEDDBCCGAACBAGAGEAACBAGAGEDDFDBCECGEGFDC',
        'amazing-grace': 'GCECEDCAGGCECEDGEGEGECGACCAGGCECEDC',
        'minuet-in-g': 'DGABCDGGECDEF#GGGCDCBABCBAGF#GABGADGABCDGGECDEF#GGGCDCBABCBAGABAGF#G',
        'fur-elise': 'ED#ED#EBDCACEABEG#BCEED#ED#EBDCACEABECBA',
        'mountain-king': 'ABCDECED#BD#DBbDABCDECEAGECEGABCDECED#BD#DBbDABCDECEAGECEGA'};
    for (const id in PRINTED) eq(tune(id), PRINTED[id], `the tune of ${id}`);
    const tie = C.parsePart('G4/h.~ | G4/h E/q', 'r'); eq(C.stepsOf({r: 'G4/h.~ | G4/h E/q'}).length, 2, 'a tied note is struck once'); check(tie.notes[1].held, 'and marked as held');
    for (const bad of ['H4/q', 'C4/x', '(C E', '6']) { let threw = false; try { C.parsePart(bad, 'r'); } catch { threw = true; } check(threw, `"${bad}" is refused`); }
    eq(C.keyRange(60, 67, 10), [60, 76], 'ten white keys from middle C'); eq(C.keyRange(61, 66, 1), [60, 67], 'black keys at the edge bring their neighbours');
    const n = C.LESSONS.length; check(html.includes(`${n} interactive lessons`) && html.includes(`There are ${n} lessons`), `the page's texts say ${n} lessons`); check(html.includes(`${C.SONGS.length} easy songs`), `and ${C.SONGS.length} songs`);
}

if (on('judge')) {
    const steps = C.stepsOf({r: 'C4/q D E F | (C4 E4)/h G4/h'}, 'r');
    let j = new C.Judge(steps, 60);
    eq(j.win, .22, 'at 60 beats a note may be 0.22 s off');
    for (const [m, b] of [[60, .1], [62, 1.1], [64, 2.1], [65, 3.1], [60, 4.1], [64, 4.1], [67, 6.1]]) j.play(m, b);
    let r = j.result([0, 4]); eq([r.hit, r.of, r.wrong, r.ms, r.pass, r.from], [7, 7, 0, 100, true, -1], 'all of it, 100 ms late');
    j = new C.Judge(steps, 60); j.play(60, .3); j.play(61, 1); r = j.result([0, 4]); eq([r.hit, r.wrong, r.pass], [0, 2, false], 'too late and beside it are both wrong');
    j = new C.Judge(steps, 60); for (const [m, b] of [[60, 0], [62, 1], [64, 2], [65, 3], [60, 4]]) j.play(m, b); r = j.result([0, 4]); eq([r.hit, r.from, r.to], [5, 1, 1], 'the bar with the misses is named');
    j = new C.Judge(steps, 60); j.play(60, 0); eq(j.play(60, .05), null, 'one note counts once');
    j = new C.Judge(C.stepsOf({r: 'C4/e C C C C/h'}), 60, true); for (const b of [0, .5, 1, 1.5, 2]) j.play(71, b); eq(j.result().hit, 5, 'tapping takes any key');
    j = new C.Judge(C.stepsOf({r: 'C4/e C C C C/h'}), 200); check(j.win < .25, 'fast eighths: a note cannot be taken for its neighbour', j.win);
    eq(new C.Judge([], 60).result().of, 0, 'nothing to play is no error');
}

if (on('hint')) {
    const H = (want, got, style) => C.hint(typeof want === 'string' ? C.parsePart(want, 'r').notes[0] : C.spelled(want), got, style);
    eq(H(64, 62), 'That was D. E is the next white key to the right.', 'one key'); eq(H(60, 67), 'That was G. C is four white keys to the left.', 'four keys');
    eq(H(60, 61), 'That was C♯. C is the white key just left of it.', 'from a black key'); eq(H(65, 61), 'That was C♯. F is three white keys to the right.', 'from a black key further off'); eq(H(60, 63), 'That was E♭. C is two white keys to the left.', 'and to the left');
    eq(H('F#4', 65), 'That was F. F♯ is the black key between F and G.', 'a black key'); eq(H('Bb4', 71, 'de'), 'That was H. B is the black key between A and H.', 'German names'); eq(H(72, 60), 'Right note, but an octave too low.', 'an octave'); eq(H(60, 84), 'Right note, but two octaves too high.', 'two');
}

if (on('cards')) {
    const pool = ['t60', 't62', 't64', 't65'], stats = {t60: {n: 9, ok: 1, ms: 900}, t62: {n: 9, ok: .2, ms: 6000}, t64: {n: 9, ok: 1, ms: 900}, t65: {n: 9, ok: 1, ms: 900}}, seen = {};
    let last = null, twice = 0;
    for (let i = 0; i < 4000; i++) { const id = C.pickCard(pool, stats, last, rnd); if (id === last) twice++; seen[id] = (seen[id] || 0) + 1; last = id; }
    eq(twice, 0, 'never the same note twice running'); check(seen.t62 > seen.t60 * 1.5, 'a hard note comes more often', JSON.stringify(seen)); check(pool.every(p => seen[p] > 300), 'the easy ones still come');
    eq(C.pickCard(['t60'], {}, 't60', rnd), 't60', 'a pool of one'); check(C.pickCard(pool, {}, 't65', () => .9999999) !== 't65', 'nor at the end of the dice');
}

if (on('save')) {
    for (const junk of [null, 5, 'x', [], {done: 7, songs: [], read: {t60: null, evil: {n: 1}}, days: {x: 1}, set: {a: {}}}]) { const s = C.cleanSave(junk); eq([s.v, Object.keys(s.done).length, Object.keys(s.read).length, Object.keys(s.days).length], [1, 0, 0, 0], `a save of ${JSON.stringify(junk)}`); }
    const a = {done: {x: [0, 1]}, songs: {ode: {r: 1}}, days: {'2026-01-01': 60}}, b = {done: {x: [1, 2], y: [0]}, songs: {ode: {r: 2, l: 1}}, days: {'2026-01-01': 90}}, m = C.mergeSave(a, b);
    eq([m.done.x, m.done.y, m.songs.ode, m.days['2026-01-01']], [[0, 1, 2], [0], {r: 3, l: 1}, 90], 'two tabs together');
    eq(C.mergeSave(a, {era: 1}).done, {}, 'erased in the other tab'); eq(C.mergeSave({era: 1}, a).done, {}, 'erased here');
}

// ---- the ear
const SR = 48000, strings = {};
const string = m => strings[m] = strings[m] || C.pianoNote(m, SR);
function playing(seq, {gain = .4, noise = .002, room = true, low = 200} = {}) {
    const x = new Float32Array(Math.ceil((seq[seq.length - 1].t + 1.6) * SR));
    for (const s of seq) for (const m of s.midis) { const y = string(m), at = Math.round((s.t + rnd() * .01) * SR), g = gain * (.5 + .5 * rnd()), hold = s.d * SR; for (let i = 0; i < y.length && at + i < x.length; i++) { const k = i > hold ? Math.exp(-(i - hold) / SR / .09) : 1; if (k < .001) break; x[at + i] += y[i] * g * k; } }
    if (room) { const y = x.slice(); for (let e = 0; e < 25; e++) { const d = Math.round((.005 + rnd() * .25) * SR), g = (rnd() * 2 - 1) * .3 * Math.exp(-e / 9); for (let i = d; i < x.length; i++) x[i] += y[i - d] * g; } }
    let p = 0, q = 0; const a = 1 / (1 + 2 * Math.PI * low / SR);
    for (let i = 0; i < x.length; i++) { const v = x[i]; q = a * (q + v - p); p = v; x[i] = q + noise * (rnd() * 2 - 1); }
    return x;
}
function follow(x, seq, shift = 0) {
    const ear = new C.Ear(SR), buf = new Float32Array(8192); let i = 0, done = new Set(), hit = 0, wrong = 0;
    for (let end = 960; end < x.length && i < seq.length; end += 960) {
        const t = end / SR; for (let k = 0; k < 8192; k++) buf[k] = end - 8192 + k >= 0 ? x[end - 8192 + k] : 0;
        const want = seq[i].midis.map(m => m + shift).filter(m => !done.has(m));
        for (const g of ear.feed(buf, t, want)) if (g.ok) { done.add(g.midi); if (done.size === seq[i].midis.length) { hit++; i++; done = new Set(); break; } } else wrong++;
        if (i + 1 < seq.length && t > seq[i + 1].t) { i++; done = new Set(); }
    }
    return {hit, wrong, share: hit / seq.length};
}
const line = (list, gap, at = .5) => list.map((m, i) => ({t: at + i * gap, midis: [].concat(m), d: gap * .95}));
if (on('hands')) {
    const pieces = [...C.SONGS.map(x => [x.id, x]), ...C.LESSONS.flatMap(l => l.steps.map((x, i) => [l.id + '/' + i, x.piece, x.any])).filter(x => x[1] && !x[2])];
    for (const [id, p] of pieces) for (const h of 'rl') if (p[h]) {
        const mine = C.readPiece(p).notes.filter(n => n.hand === h), sign = h === 'r' ? 1 : -1;
        check(mine.every(n => n.by && C.placeAt(p, h, n.t).keys[n.by] === n.midi), `${id} ${h}: every note under the finger that is written`);
        check(C.places(p, h).every(x => { const k = x.keys.filter(m => m !== undefined); return k.length > 3 && k.every((m, i) => !i || (m - k[i - 1]) * sign > 0) && Math.abs(k[0] - k[k.length - 1]) <= 14; }), `${id} ${h}: five fingers in order, within reach`);
    }
    eq(C.places(C.LESSONS.find(l => l.id === 'thumb-under').steps[0].piece, 'r').map(x => x.keys[1]), [60, 65, 60], 'the scale: thumb on C, under to F, and back');
    eq(C.places(C.song('mary-had-a-little-lamb'), 'r').length, 1, 'a five finger song has one place'); eq(C.placeText(C.song('ode-to-joy'), 'b', 0), 'Left little finger on low C, right thumb on middle C', 'both hands in words');
    eq([48, 50, 55, 60, 64, 67, 72, 76].map(m => C.whereIs(m)), ['low C', 'the D right of low C', 'the G left of middle C', 'middle C', 'the E right of middle C', 'the G right of middle C', 'high C', 'the E right of high C'], 'keys in words');
    eq([88, 76, 61, 49].map(C.middleIs), [4, 3, 3, 3], 'which C from the left is the middle one');
    const go = (k, x) => C.turnAfter(k, {slips: 0, notes: 12, pass: true, ...x});
    check(go('find') > 0 && go('play') > 0 && go('play', {slips: 1}) > 0 && go('play', {slips: 4}) > 0 && go('cards') > 0 && go('time') > 0 && go('play', {last: true}) >= 5000, 'whatever was passed goes on, with a few wrong keys, too');
    eq([go('time', {pass: false}), go('play', {slips: 9}), go('play', {back: true})], [0, 0, 0], 'what needs another try stays');
}

if (on('hear')) {
    const tune = line([60, 62, 64, 65, 67, 67, 65, 64, 62, 60, 64, 67, 72, 71, 69, 67], .5), bass = line([48, 50, 52, 53, 55, 53, 52, 50, 48], .6);
    const chords = line([[48, 52, 55], [48, 53, 57], [48, 52, 55], [50, 55, 59], [48, 52, 57], [60, 64, 67]], 1.1);
    let r = follow(playing(tune), tune); check(r.share >= .93 && r.wrong <= 1, 'a tune', JSON.stringify(r));
    r = follow(playing(tune, {gain: .05, noise: .0006}), tune); check(r.share >= .85, 'played softly', JSON.stringify(r));
    r = follow(playing(bass), bass); check(r.share >= .85, 'the left hand', JSON.stringify(r));
    r = follow(playing(chords), chords); check(r.share >= .8, 'chords', JSON.stringify(r));
    for (const [shift, max] of [[12, .2], [1, .07], [-1, .07], [2, .13]]) { r = follow(playing(tune), tune, shift); const same = shift === 1 || shift === -1 || shift === 2 ? 0 : 0; check(r.share <= max + same, `${shift} keys beside the note is not the note`, JSON.stringify(r)); }
    r = follow(playing([{t: 4, midis: [60], d: .1}], {gain: 0, noise: .01}), line([60, 62], 2)); eq([r.hit, r.wrong], [0, 0], 'hiss plays nothing');
    r = follow(new Float32Array(SR * 3), line([60], 1)); eq([r.hit, r.wrong], [0, 0], 'silence plays nothing');
    const y = C.pianoNote(60), e = (a, b) => { let s = 0; for (let i = a * 32000 | 0; i < b * 32000; i++) s += y[i] * y[i]; return s; };
    check(y.every(Number.isFinite) && Math.max(...y) <= .81 && e(0, .3) > 20 * e(1.5, 1.8) && Math.abs(y[y.length - 1]) < 1e-3, 'the voice is struck, dies away and ends without a click');
}

if (on('page')) {
    const {chromium} = createRequire(import.meta.url)('playwright');
    const TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.webp': 'image/webp', '.svg': 'image/svg+xml'};
    const server = createServer((q, r) => {
        const f = join(ROOT, decodeURIComponent(new URL(q.url, 'http://x').pathname));
        if (!f.startsWith(ROOT) || !existsSync(f) || !statSync(f).isFile()) { r.writeHead(404).end(); return; }
        r.writeHead(200, {'content-type': TYPES[extname(f)] || 'application/octet-stream'}).end(readFileSync(f));
    });
    await new Promise(go => server.listen(0, '127.0.0.1', go));
    const base = `http://127.0.0.1:${server.address().port}`, U = base + '/tools/learn_piano.html', tmp = mkdtempSync(join(tmpdir(), 'piano-'));
    const x = playing(line([60, 62, 64, 65, 67, 67, 65, 64, 62, 60], .7, 2.5)), wav = Buffer.alloc(44 + x.length * 2);
    wav.write('RIFF', 0); wav.writeUInt32LE(36 + x.length * 2, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22); wav.writeUInt32LE(SR, 24); wav.writeUInt32LE(SR * 2, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(x.length * 2, 40);
    x.forEach((v, i) => wav.writeInt16LE(Math.max(-1, Math.min(1, v)) * 32000 | 0, 44 + i * 2)); writeFileSync(join(tmp, 'scale.wav'), wav);
    const browser = await chromium.launch({args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${join(tmp, 'scale.wav')}%noloop`]});
    const visit = async (what, opts, hash, act) => {
        const c = await browser.newContext(opts), p = await c.newPage(), bad = [];
        p.on('pageerror', e => bad.push(e.message)); p.on('console', m => { if (m.type() === 'error') bad.push(m.text()); }); p.on('request', q => { if (!/^(blob|data):/.test(q.url()) && !q.url().startsWith(base)) bad.push('asks ' + q.url()); });
        try { await p.goto(U + hash); await act(p, c); } catch (e) { check(false, what, e.message.split('\n')[0]); }
        eq(bad, [], `${what}: no errors, no strangers`); await c.close();
    };
    const PHONE = {viewport: {width: 390, height: 664}, hasTouch: true, isMobile: true}, DESK = {viewport: {width: 1366, height: 768}, permissions: ['microphone']};
    const state = p => p.evaluate(() => { const {task, P, place, source} = PianoPage.state; return {kind: task.kind, i: P.i, over: !!P.over, slips: P.slips, step: place.step, id: (place.lesson || place.song || place.deck).id, source}; });
    const text = p => p.textContent('#text'), tap = (p, m) => p.tap(`.k[data-m="${m}"]`, {position: {x: 14, y: 120}});
    const playOut = p => p.evaluate(() => { for (let g = 0; g < 400 && !PianoPage.state.P.over; g++) { const m = PianoPage.wanted()[0], o = {bubbles: true, cancelable: true, pointerId: 1, button: 0}; const k = document.querySelector(`.k[data-m="${m}"]`); k.dispatchEvent(new PointerEvent('pointerdown', o)); k.dispatchEvent(new PointerEvent('pointerup', o)); } });
    await Promise.all([
        visit('a phone', PHONE, '', async p => {
            const seen = await p.evaluate(() => ['#text', '#sheet', '#keys'].every(s => { const r = document.querySelector(s).getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight + 1 && r.height > 20; }) && document.documentElement.scrollWidth <= innerWidth);
            check(seen, 'text, sheet and keys stand on the first screen'); eq(await p.locator('.k.lit').getAttribute('data-m'), '60', 'middle C is lit');
            await tap(p, 60); check(/That is it/.test(await text(p)), 'one tap, and the first step is done', await text(p));
            await p.waitForFunction(() => PianoPage.state.place.step === 1); eq(await p.locator('.k.lit').count(), 0, 'the second step is without the light'); eq(await p.locator('.k .nm').allTextContents().then(a => a.join('')), 'C', 'and without names on the keys, but for middle C');
            await tap(p, 62); check(/That was D\. C is six white keys to the right/.test(await text(p)), 'a wrong key is told where the right one is', await text(p));
            const heads = () => p.evaluate(() => { const o = document.getElementById('run').getBoundingClientRect(); return [...document.querySelectorAll('#run .head')].map(e => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2 - o.left, r.top + r.height / 2 - o.top]; }); });
            await tap(p, 72); await p.waitForFunction(() => PianoPage.state.place.step === 2); const drawn = await heads();
            const off = await p.evaluate(async drawn => { const o = {bubbles: true, cancelable: true, pointerId: 1, button: 0}, k = document.querySelector('.k[data-m="60"]'); k.dispatchEvent(new PointerEvent('pointerdown', o)); k.dispatchEvent(new PointerEvent('pointerup', o)); let far = 0; const t = performance.now(); while (performance.now() - t < 500) { await new Promise(requestAnimationFrame); const b = document.getElementById('run').getBoundingClientRect(), r = document.querySelector('#run .head').getBoundingClientRect(); far = Math.max(far, Math.hypot(r.left + r.width / 2 - b.left - drawn[0][0], r.top + r.height / 2 - b.top - drawn[0][1])); } return far; }, drawn);
            check(off < .3, 'the head of a played note stays on its stem, while it is inked and after', `${off.toFixed(1)} px away`); await p.reload(); eq((await state(p)).step, 2, 'a reload goes on at the same step');
            await p.tap('#menu'); await p.waitForTimeout(300); await p.tap('[data-tab=songs]'); await p.tap('text=Ode to Joy'); await p.waitForTimeout(350); eq((await state(p)).id, 'ode-to-joy', 'a song from the drawer'); check(await p.locator('#side').isHidden(), 'the drawer closes');
            await playOut(p); check(/without a single wrong key/.test(await text(p)), 'played through', await text(p)); await p.tap('#extra'); check(await p.evaluate(() => PianoPage.state.task.help === 1 && !document.querySelector('.k.lit')), 'the next offer takes the lights away');
        }),
        visit('hands and pages', PHONE, '#lesson-five-fingers', async p => {
            const rings = () => p.evaluate(() => [...document.querySelectorAll('.dot')].filter(d => !d.hidden).map(d => { const r = d.getBoundingClientRect(), x = r.left + r.width / 2, k = document.elementsFromPoint(x, r.top + r.height / 2).find(e => e.classList.contains('k')), b = k && k.getBoundingClientRect(); return [d.textContent, k && +k.dataset.m, !!k && Math.abs(b.left + b.width / 2 - x) < 1.5, d.classList.contains('now')]; }));
            await p.waitForTimeout(350); eq(await rings(), [['1', 60, true, false], ['2', 62, true, false], ['3', 64, true, true], ['4', 65, true, false], ['5', 67, true, false]], 'each ring on its key, the next one filled');
            check(/thumb on middle C/.test(await p.textContent('#mapText')), 'and in words'); await tap(p, 62); await playOut(p); check(/with 1 wrong key/.test(await text(p)), 'one wrong key', await text(p));
            eq((await state(p)).step, 0, 'the result can be read'); await p.waitForFunction(() => PianoPage.state.place.step === 1, null, {timeout: 6000}); check(true, 'and the page goes on by itself all the same');
            await playOut(p); await p.tap('#title'); check(!await p.locator('#next.turning').count(), 'a touch stops it'); await p.waitForTimeout(3600); eq((await state(p)).step, 1, 'and it stays'); await p.tap('#next');
            await playOut(p); check(/Next: Read the notes/.test(await text(p)), 'the end of a lesson names the next', await text(p)); await p.waitForFunction(() => PianoPage.state.place.lesson.id === 'read-notes', null, {timeout: 8000}); eq((await state(p)).step, 0, 'and goes there');
            await p.goto(U + '#song-twinkle-twinkle'); await p.tap('#optBtn'); await p.tap('#oHands [data-v=b]'); await p.waitForTimeout(400); const r = await rings(); check(r.length === 10 && r.every(x => x[1] && x[2]), 'ten rings for two hands', JSON.stringify(r));
            await p.tap('#setBtn'); await p.locator('#sTurn').uncheck(); await p.tap('#setDlg [data-close]'); await p.goto(U + '#lesson-middle-c'); await p.tap('#dots button >> nth=0'); await tap(p, 60); await p.waitForTimeout(2300); eq((await state(p)).step, 0, 'switched off, it waits for the button');
        }),
        visit('a computer', DESK, '#lesson-five-fingers', async p => {
            for (const k of ['KeyE', 'KeyR', 'KeyT']) await p.keyboard.press(k); eq((await state(p)).i, 3, 'E R T are E F G'); await p.keyboard.press('KeyW'); check(/That was D/.test(await text(p)), 'W is D');
            await p.keyboard.press('Space'); eq((await state(p)).step, 0, 'the space bar does not skip an unfinished step');
            await p.keyboard.down('Control'); await p.keyboard.press('KeyT').catch(() => {}); await p.keyboard.up('Control'); eq((await state(p)).i, 3, 'Ctrl and a letter is not a note');
            await p.goto(U + '#song-twinkle-twinkle'); await p.click('#oHands [data-v=b]'); await playOut(p); eq((await state(p)).over, true, 'both hands, played one key after the other');
            await p.click('#setBtn'); await p.selectOption('#sNames', 'do'); await p.click('#setDlg [data-close]'); check((await p.locator('.k .nm').allTextContents()).includes('Sol'), 'the names of the notes can be Do Re Mi');
            const marks = () => p.evaluate(() => PianoPage.state.save.songs['twinkle-twinkle']); eq(await marks(), {b: 1}, 'the song is marked as played');
            await p.click('#setBtn'); await p.click('#wipe'); eq(await marks(), undefined, 'erased'); await p.click('#wipe'); eq(await marks(), {b: 1}, 'and brought back');
        }),
        visit('in time', DESK, '#lesson-first-chord', async p => {
            await p.evaluate(() => { const t = {title: '', steps: [{kind: 'time', say: '', piece: {r: 'C4/q D E F | G/w'}, hands: 'r', help: 2, bpm: 200}, {kind: 'play', say: '', piece: {r: 'C4/q'}, hands: 'r', help: 2}]}; PIANO.LESSONS[0].steps.splice(0, 9, ...t.steps); location.hash = 'lesson-middle-c'; });
            await p.waitForTimeout(100); await p.click('#start');
            await p.evaluate(() => new Promise(go => { const hit = m => { const o = {bubbles: true, cancelable: true, pointerId: 1, button: 0}, k = document.querySelector(`.k[data-m="${m}"]`); k.dispatchEvent(new PointerEvent('pointerdown', o)); k.dispatchEvent(new PointerEvent('pointerup', o)); }; (function f() { const P = PianoPage.state.P; if (P.over) return go(); if (P.run) for (const n of P.judge.notes) if (!n.sent && P.pos >= n.t) { n.sent = 1; if (n.t !== 2) hit(n.midi); } requestAnimationFrame(f); })(); }));
            check(/4 of 5 notes in time/.test(await text(p)) && /Bar 1 needs work/.test(await text(p)), 'four of five, and where the fifth was', await text(p)); eq(await p.locator('.n.miss').count(), 1, 'the missed note is red');
            await p.setViewportSize({width: 844, height: 390}); await p.waitForTimeout(250); eq(await p.locator('.n.miss').count(), 1, 'also after the window changed'); await p.click('#extra'); eq((await state(p)).kind, 'play', 'that bar can be practised');
            await p.goto(U + '#song-hot-cross-buns'); await p.click('#hear'); await p.waitForTimeout(500); check(await p.evaluate(() => PianoPage.state.held.length > 0), 'Listen presses the keys');
            await p.evaluate(() => { Object.defineProperty(document, 'hidden', {value: true, configurable: true}); document.dispatchEvent(new Event('visibilitychange')); }); check(await p.evaluate(() => !PianoPage.state.P.run && !PianoPage.state.held.length), 'a hidden tab falls silent');
        }),
        visit('a MIDI keyboard', DESK, '#lesson-five-fingers', async p => {
            await p.evaluate(() => { const i = window.piano = {name: 'Test Piano', state: 'connected'}; Object.defineProperty(navigator, 'requestMIDIAccess', {value: async () => window.access = {inputs: new Map([['1', i]])}}); window.send = (...d) => i.onmidimessage({data: d, timeStamp: performance.now()}); });
            await p.click('#inBtn'); await p.click('#midiBtn'); await p.waitForFunction(() => /Test Piano/.test(document.getElementById('midiState').textContent)); await p.click('#inDlg [data-close]');
            await p.evaluate(() => { send(0x90, 64, 80); send(0x90, 64, 0); send(0x90, 65, 80); send(0x80, 65, 0); send(0xf8); }); eq(await state(p).then(s => [s.i, s.source]), [2, 'midi'], 'its keys play the lesson');
            await p.evaluate(() => { send(0xb0, 64, 127); send(0x90, 67, 80); send(0x80, 67, 0); }); eq((await state(p)).i, 3, 'with the pedal, too');
            await p.evaluate(() => { piano.state = 'disconnected'; access.onstatechange(); }); eq((await state(p)).source, 'screen', 'unplugged');
            await p.evaluate(() => { piano.state = 'connected'; access.onstatechange(); document.querySelectorAll('#dots button')[1].click(); send(0x90, 72, 80); send(0x80, 72, 0); }); check(/an octave too high/.test(await text(p)), 'an octave off is named', await text(p)); check(await p.locator('#extra').isHidden(), 'once may be a slip');
            await p.evaluate(() => { send(0x90, 72, 80); send(0x80, 72, 0); }); await p.click('#extra'); await p.evaluate(() => { send(0x90, 72, 80); send(0x80, 72, 0); send(0x90, 74, 80); }); eq((await state(p)).i, 2, 'and that octave can be kept');
            await p.evaluate(() => { location.hash = 'song-ode-to-joy'; }); await p.waitForTimeout(100); await p.click('#oHands [data-v=b]'); await p.evaluate(() => { send(0x90, 88, 80); send(0x80, 88, 0); }); check(/too high/.test(await text(p)), 'two hands: the octave is told from the note that is meant', await text(p));
            await p.goto(U + '#song-hot-cross-buns'); await p.click('#oMode [data-v=time]'); await p.keyboard.press('KeyE'); await p.waitForFunction(() => PianoPage.state.P.run, null, {timeout: 2000}); check(true, 'the first note starts the clicks');
        }),
        visit('a piano in the room', DESK, '#lesson-five-fingers', async p => {
            await p.locator('#dots button').nth(1).click(); await p.click('#inBtn'); await p.click('#micBtn'); await p.waitForFunction(() => /Listening/.test(document.getElementById('micState').textContent)); await p.click('#inDlg [data-close]');
            await p.waitForFunction(() => PianoPage.state.P.over, null, {timeout: 14000}).catch(() => {}); const s = await state(p); check(s.over, 'ten notes heard through the microphone', `${s.i} of 10`);
            await p.click('#inBtn'); await p.click('#micBtn'); eq((await state(p)).source, 'screen', 'and it stops listening');
        }),
        visit('a damaged save', PHONE, '#nonsense', async p => {
            await p.evaluate(() => localStorage.setItem('learn_piano', '{"done":[1],"at":"lesson-gone"')); await p.reload(); eq((await state(p)).id, 'middle-c', 'starts afresh');
            await p.goto(U + '#read-both'); await p.reload(); for (let i = 0; i < 3; i++) { await p.waitForFunction(() => PianoPage.wanted().length); await p.evaluate(() => { const o = {bubbles: true, cancelable: true, pointerId: 1, button: 0}; const k = document.querySelector(`.k[data-m="${PianoPage.wanted()[0]}"]`); k.dispatchEvent(new PointerEvent('pointerdown', o)); k.dispatchEvent(new PointerEvent('pointerup', o)); }); }
            eq(await p.evaluate(() => PianoPage.state.P.log.length), 3, 'single notes are read and played');
        })
    ]);
    await browser.close(); server.close(); rmSync(tmp, {recursive: true, force: true});
}
console.log(failed ? `\n${failed} of ${passed + failed} checks failed` : `ok, ${passed} checks`);
process.exit(failed ? 1 : 0);
