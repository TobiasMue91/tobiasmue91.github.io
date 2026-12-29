#!/usr/bin/env node
// Test suite for tools/sound_effect_generator.html (Sound Effect Generator).
//
//   npm run test:soundeffect                              # or: node test/sound_effect_generator.mjs, about 20 seconds
//   node test/sound_effect_generator.mjs voice links      # named parts only; all but `page` run without a browser
//
// Nobody who works here hears the page, so what it promises is held in numbers:
//
//   voice     the samples are jsfxr's (npm jsfxr 1.4.1, the voice behind sfxr.me) to five decimals: 24 of its own random sounds, 24 samples of each, in
//             sound_effect_generator.json. When it was written, 60 sounds were also compared with DrPetter's C++ source of sfxr 1.2.1 (correlation above 0.91
//             throughout, above 0.99 for 55; that one counts in float32). To compare with a newer jsfxr: replace its Math.random by `dice(1)`, divide by e^0.25 - 1
//   links     codes of sfxr.me, its JSON, links of this page, damaged ones, ones in the middle of a chat message; a link holds the whole sound
//   families  every pad gives what its name says, 40 rolls each, measured in the wave: a coin steps up, a jump rises, a laser falls, a siren repeats; none silent, none too deep
//             for a phone's speaker, none runs off beyond hearing, no two alike; "Similar" is another sound, but near
//   render    what is heard is what is saved: the same samples every time, noise too; one peak level; no click at the end; notes where they belong; nothing breaks at the ends of the ranges
//   files     WAV and ZIP, field by field
//   page      Chromium: a phone's first screen, every button and key, names, undo, locks, the list, sounds of the page before December 2026 (their samples against its own WAV files,
//             recorded in the same JSON), broken storage, no error, no request that carries anything away
import {readFileSync, existsSync} from 'node:fs';
import {createServer} from 'node:http';
import {fileURLToPath} from 'node:url';
import {join, extname} from 'node:path';
import {createRequire} from 'node:module';

const ROOT = fileURLToPath(new URL('..', import.meta.url)), PAGE = 'tools/sound_effect_generator.html', html = readFileSync(join(ROOT, PAGE), 'utf8');
const C = new Function(html.match(/<script id="core">([\s\S]*?)<\/script>/)[1] + '\nreturn {PARAMS, KINDS, RATE, plain, dice, tidy, voice, render, picture, roll, similar, toCode, fromCode, fromText, toHash, slug, wav, zip, hz, fromHz, jumpSemis, fromSemis, stepMs, fromStepMs, envMs, fromEnvMs, slideOct, fromSlideOct, noteName, readNotes};')();
const GOLD = JSON.parse(readFileSync(join(ROOT, 'test/sound_effect_generator.json'), 'utf8'));
const ALL = ['voice', 'links', 'families', 'render', 'files', 'page'];
const want = process.argv.slice(2).filter(a => ALL.includes(a)), parts = want.length ? want : ALL;
let pass = 0, fail = 0;
const ok = (c, what, more = '') => { if (c) pass++; else { fail++; console.log('  FAIL ' + what + (more === '' ? '' : ': ' + more)); } };
const eq = (a, b, what) => ok(JSON.stringify(a) === JSON.stringify(b), what, `got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`);
const near = (a, b, by, what) => ok(Math.abs(a - b) <= by, what, `got ${a}, want ${b} ± ${by}`);
const SAME = s => C.toHash(s);

const suites = {
voice() {
    for (const g of GOLD.sfxr) {
        const s = C.fromCode(g.code), {out} = C.voice(s, s.freq, C.dice(1));
        eq(out.length, g.length, g.kind + ' has the length of jsfxr\'s');
        const worst = Math.max(...g.at.map((v, k) => Math.abs(v - out[Math.floor((k + .5) / g.at.length * out.length)])));
        ok(worst < 2e-5, g.kind + ' has the samples of jsfxr\'s', 'off by ' + worst);
    }
},
links() {
    const g = GOLD.sfxr[0], s = C.fromCode(g.code);
    for (const text of [g.code, '#' + g.code, 'https://sfxr.me/#' + g.code, '  https://sfxr.me/#' + g.code + '\n', 'hey, listen: https://sfxr.me/#' + g.code + ' lol', '«https://sfxr.me/#' + g.code + '».'])
        eq(C.fromText(text)?.sound, s, 'reads ' + text.replace(g.code, '…').trim());
    const j = GOLD.sfxr.find(x => x.json), near5 = (a, b) => C.PARAMS.every(([k]) => Math.abs(a[k] - b[k]) < 1e-6);
    ok(near5(C.fromText(JSON.stringify(j.json)).sound, C.fromCode(j.code)), 'reads the JSON of sfxr.me');
    for (const bad of ['', 'hello', '#', '{', '{"a":1}', '{"p_base_freq":"x"}', 'https://sfxr.me/#', g.code.slice(0, -4), g.code + 'zz', g.code.replace(/.$/, '0'), 'https://www.gptgames.dev/tools/sound_effect_generator.html', 'z'.repeat(130)])
        eq(C.fromText(bad), null, 'refuses ' + JSON.stringify(bad.slice(0, 30)));
    for (const kind of Object.keys(C.KINDS)) for (let i = 0; i < 6; i++) {
        const s = {...C.roll(kind, i + 50), vol: [.8, .35][i % 2], drive: [0, .5, 0][i % 3]}, h = C.toHash(s, 'Größe & 金 #1 100%'), back = C.fromText('https://x.y/z' + h);
        eq(back.name, 'Größe & 金 #1 100%', 'a name survives the link');
const a = C.render(s).samples, b = C.render(back.sound).samples;
        ok(a.length === b.length && a.every((v, k) => v === b[k]), kind + ' is the same from its link, sample for sample');
        eq(C.toHash(back.sound, back.name), h, 'a link read and written again is the same link');
    }
    eq(C.fromText('hey ' + 'https://x.y/z' + C.toHash(s, 'My coin') + ' lol').name, 'My coin', 'what follows a link in a message is no part of its name');
    const wild = C.fromText('#' + g.code + '&n=1.x.999.-999&g=-5&d=9&v=nope&r=-1').sound;
    eq([wild.notes, wild.gap, wild.drive, wild.vol], [[1, 48, -48], 10, 1, .8], 'nonsense in a link is brought into range');
},
families() {
    const f = r => r.notes.at(-1).trace, first = r => r.notes[0].trace[0], end = r => f(r).at(-1);
    const rule = {
        coin: (s, r) => { const t = r.notes[0].trace, by = 12 * Math.log2(t.at(-1) / t[0]); return s.jump > 0 && by > 3.4 && by < 12.6 && r.seconds < .8; },
        jump: (s, r) => end(r) > first(r) * 1.3 && r.seconds < .6,
        laser: (s, r) => end(r) < first(r) * .7 && r.seconds < .6,
        explosion: (s, r) => s.wave === 3 && r.seconds > .4 && r.seconds < 1.8,
        powerup: (s, r) => Math.max(...f(r)) > first(r) * 1.3 && r.seconds > .3 && r.seconds < 1.2,
        hit: (s, r) => r.seconds < .35 && end(r) < first(r) * .8,
        blip: (s, r) => r.seconds < .2 && Math.abs(end(r) / first(r) - 1) < .02,
        click: (s, r) => r.seconds < .06,
        success: (s, r) => s.notes.length > 1 && s.notes.at(-1) > 0 && r.seconds < 1.5,
        error: (s, r) => s.notes.length > 1 && s.notes.at(-1) <= 0 && first(r) < 210,
        notify: (s, r) => s.wave !== 0 && first(r) > 600 && r.seconds < 1.8,
        whoosh: (s, r) => { const l = C.picture(r, true, 40).map(c => c.level), at = l.indexOf(Math.max(...l)); return s.wave === 3 && at > 5 && at < 32; },
        gameover: (s, r) => s.notes.at(-1) < 0 && r.seconds > .6 && r.seconds < 2,
        alarm: (s, r) => { const t = f(r); let back = 0; for (let i = 1; i < t.length; i++) if (Math.abs(Math.log2(t[i] / t[i - 1])) > .25) back++; return back >= 2 && r.seconds > .9; },
        beep: (s, r) => { const t = f(r); return Math.max(...t) / Math.min(...t) < 1.01; },
        surprise: (s, r) => r.seconds > .02 && r.seconds < 8
    };
    eq(Object.keys(rule), Object.keys(C.KINDS), 'every pad has its rule');
    for (const kind of Object.keys(C.KINDS)) {
        const seen = new Set(), bad = [];
        for (let i = 0; i < 40; i++) {
            const s = C.roll(kind, i * 101 + 7), r = C.render(s);
            seen.add(SAME(s));
            if (!rule[kind](s, r)) bad.push(C.toHash(s));
            if (r.silent) bad.push('silent ' + C.toHash(s));
            let y = 0, high = 0, sum = 0; const x = r.samples;
            for (let k = 1; k < x.length; k++) { y = .9723 * (y + x[k] - x[k - 1]); high += y * y; sum += x[k] * x[k]; }
            if (high < .05 * sum) bad.push('too deep for a phone ' + C.toHash(s));
            if (s.wave !== 3 && r.notes.some(n => n.trace.filter(h => h > 9000).length > n.trace.length * .06)) bad.push('beyond hearing ' + C.toHash(s));
        }
        ok(!bad.length, C.KINDS[kind] + ' is what its name says', bad.length + ' of 40 are not, such as ' + bad[0]);
        ok(seen.size > 30, C.KINDS[kind] + ' is another one each time', seen.size + ' of 40');
    }
    for (let i = 0; i < 48; i++) {
        const s = C.roll(Object.keys(C.KINDS)[i % 16], i), t = C.similar(s, i + 900);
        ok(SAME(s) !== SAME(t) && t.wave === s.wave && t.notes.join() === s.notes.join(), 'similar is another sound of the same wave and notes');
        ok(C.PARAMS.every(([k]) => Math.abs(t[k] - s[k]) < .061), 'similar stays near');
        ok(C.PARAMS.every(([k]) => s[k] !== 0 || t[k] === 0), 'similar switches nothing on');
        eq(C.similar(s, i + 900), t, 'the same seed gives the same');
    }
},
render() {
    for (const kind of Object.keys(C.KINDS)) {
        const s = C.roll(kind, 11), a = C.render(s), b = C.render(s);
        ok(a.samples.length === b.samples.length && a.samples.every((v, i) => v === b.samples[i]), kind + ' is the same every time, noise too');
        near(Math.max(...[...a.samples].map(Math.abs)), .72, .002, kind + ' peaks at 0.9 of the volume 80 %');
        ok(Math.abs(a.samples.at(-1)) < .03, kind + ' ends without a click', a.samples.at(-1));
        ok(!a.samples.some(Number.isNaN), 'no NaN in ' + kind);
    }
    // The end of a hold without a fade, and of a laser that reaches its lowest pitch: sfxr stops there in the middle of a wave.
    for (const o of [{hold: .4, fade: 0, freq: .3}, {hold: .5, fade: .5, freq: .7, slide: -.4, floor: .4}]) ok(Math.abs(C.render(C.tidy({...C.plain(), ...o})).samples.at(-1)) < .02, 'an abrupt end is eased');
    // Pitch measured in the wave, not taken from the numbers: the strongest of the frequencies around the one that is said.
    const strongest = (x, from, to, a, b) => { let best = 0, at = 0; for (let f = a; f <= b; f *= 1.004) { let re = 0, im = 0; for (let i = from; i < to; i++) { re += x[i] * Math.cos(2 * Math.PI * f * i / C.RATE); im += x[i] * Math.sin(2 * Math.PI * f * i / C.RATE); } if (re * re + im * im > best) { best = re * re + im * im; at = f; } } return at; };
    for (const h of [110, 440, 987.77, 2500]) { const s = C.tidy({...C.plain(), wave: 2, freq: C.fromHz(h), hold: .4, fade: .1}); near(strongest(C.render(s).samples, 500, 6000, h / 1.2, h * 1.2) / h, 1, .012, h + ' Hz sounds at ' + h + ' Hz'); }
    { const s = C.tidy({...C.plain(), wave: 2, freq: C.fromHz(500), hold: C.fromEnvMs(150), fade: 0, notes: [0, 7, 12], gap: 200}), r = C.render(s), at = n => strongest(r.samples, n * 8820 + 300, n * 8820 + 6000, 400, 1200);
        near(r.seconds, .55, .002, 'three notes of 150 ms every 200 ms last 0.55 s'); near(at(1) / at(0), 2 ** (7 / 12), .02, 'the second note is a fifth higher'); near(at(2) / at(0), 2, .03, 'the third an octave'); }
    for (const [k, , lo] of C.PARAMS) for (const v of [lo, 0, 1]) { const r = C.render(C.tidy({...C.plain(), [k]: v})); ok(r.samples.length > 0 && !r.samples.some(v => !Number.isFinite(v) || Math.abs(v) > 1), k + ' at ' + v + ' breaks nothing'); }
    for (const over of [{}, {freq: 0}, {vol: 0}, {low: 0}, {drive: 1}, {attack: 0, hold: 0, fade: 0}]) { const r = C.render(C.tidy({...C.plain(), ...over})), top = Math.max(...[...r.samples].map(Math.abs)); eq(r.silent, top === 0 || !(top > .0005), 'silence is known as such: ' + JSON.stringify(over)); }
    eq(C.tidy({wave: 'x', freq: NaN, notes: 'no', gap: null, seed: 'x'}).freq, .3, 'rubbish becomes the plain sound');
    for (const n of [-24, -5, 1, 5, 7, 12, 24]) near(C.jumpSemis(C.fromSemis(n)), n, .02, n + ' semitones there and back');
    for (const ms of [20, 100, 400]) { near(C.stepMs(C.fromStepMs(ms)), ms, .1, ms + ' ms there and back'); near(C.envMs(C.fromEnvMs(ms)), ms, .1, ms + ' ms of envelope there and back'); }
    near(C.slideOct(C.fromSlideOct(-3.5)), -3.5, .001, 'a slide there and back');
    for (const [text, first, notes] of [['C5 F5 C6', 'C5', [0, 5, 12]], ['c5,e♭5; g5', 'C5', [0, 3, 7]], ['A4', 'A4', [0]], ['Bb3 A3 F#3', 'A♯3', [0, -1, -4]], ['0 5 12', '', [0, 5, 12]], ['0 −3', '', [0, -3]]]) { const r = C.readNotes(text); eq([r && r.freq ? C.noteName(C.hz(r.freq)) : '', r?.notes], [first, notes], 'notes written as ' + text); }
    near(C.hz(C.readNotes('C5').freq), 523.25, .1, 'C5 is 523 Hz');
    for (const bad of ['', 'H5', 'C', 'C9', 'C5 x', '1 C5', 'C1 C8', 'A4 '.repeat(9)]) eq(C.readNotes(bad), null, 'no notes: ' + bad);
    eq([440, 261.63, 1046.5, 27.5].map(C.noteName), ['A4', 'C4', 'C6', 'A0'], 'names of notes');
},
files() {
    const w = C.wav(Float32Array.of(0, .5, -.5, 1, -1, 2)), v = new DataView(w.buffer), text = (a, n) => String.fromCharCode(...w.slice(a, a + n));
    eq([text(0, 4), v.getUint32(4, true), text(8, 8), v.getUint32(16, true), v.getUint16(20, true), v.getUint16(22, true), v.getUint32(24, true), v.getUint32(28, true), v.getUint16(32, true), v.getUint16(34, true), text(36, 4), v.getUint32(40, true)],
        ['RIFF', 48, 'WAVEfmt ', 16, 1, 1, 44100, 88200, 2, 16, 'data', 12], 'the head of the WAV');
    eq([0, 1, 2, 3, 4, 5].map(i => v.getInt16(44 + 2 * i, true)), [0, 16384, -16383, 32767, -32767, 32767], 'its samples, clipped and not wrapped');
    const z = C.zip([{name: 'münze.wav', data: new TextEncoder().encode('123456789')}, {name: 'b.wav', data: new Uint8Array(0)}], new Date(2026, 11, 29, 13, 14, 16)), d = new DataView(z.buffer);
    eq([d.getUint32(0, true).toString(16), d.getUint32(14, true).toString(16), d.getUint32(z.length - 22, true).toString(16), d.getUint16(z.length - 12, true)], ['4034b50', 'cbf43926', '6054b50', 2], 'a ZIP with the CRC every table gives for 123456789');
    eq(['Gold big', 'Größe: 2/3', '..', '🎉', '金 1', 'a'.repeat(200)].map(n => C.slug(n)), ['gold-big', 'große-2-3', 'sound', 'sound', '金-1', 'a'.repeat(60)], 'names of files');
},
async page() {
    const {chromium} = createRequire(import.meta.url)('playwright');
    const TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png', '.webmanifest': 'application/manifest+json'};
    const server = createServer((q, r) => { const f = join(ROOT, decodeURIComponent(new URL(q.url, 'http://x').pathname)); if (!existsSync(f)) return r.writeHead(404).end(); r.writeHead(200, {'content-type': TYPES[extname(f)] || 'application/octet-stream'}).end(readFileSync(f)); });
    await new Promise(go => server.listen(0, '127.0.0.1', go));
    const base = `http://127.0.0.1:${server.address().port}/`, U = base + PAGE, browser = await chromium.launch();
    const PHONE = {viewport: {width: 390, height: 664}, isMobile: true, hasTouch: true};
    // What is played and saved is caught at the browser's own doors.
    const open = async (o = {}, {store = {}, hash = '', init} = {}) => {
        const c = await browser.newContext({viewport: {width: 1280, height: 800}, permissions: ['clipboard-read', 'clipboard-write'], ...o}), errors = [];
        await c.route(u => u.hostname !== '127.0.0.1' && /^http/.test(u.protocol), r => r.abort());
        await c.addInitScript(store => { for (const [k, v] of Object.entries(store)) if (localStorage[k] === undefined) localStorage[k] = v;
            window.__played = []; const start = AudioBufferSourceNode.prototype.start; AudioBufferSourceNode.prototype.start = function (...a) { window.__played.push([...this.buffer.getChannelData(0)]); return start.apply(this, a); };
            window.__files = []; URL.createObjectURL = b => { window.__blob = b; return 'blob:x'; }; HTMLAnchorElement.prototype.click = function () { window.__files.push({name: this.download, blob: window.__blob}); }; }, store);
        if (init) await c.addInitScript(init);
        const p = await c.newPage(); p.setDefaultTimeout(4000);
        p.on('pageerror', e => errors.push(e.message));
        await p.goto(U + hash); await p.waitForFunction(() => document.getElementById('says').textContent);
        const has = {p, errors, played: () => p.evaluate(() => window.__played.length), name: () => p.inputValue('#name'), says: () => p.textContent('#says'),
            list: () => p.evaluate(() => JSON.parse(localStorage.sfx_favorites || '[]')), out: k => p.textContent(`output[for=c-${k}]`),
            pad: async k => { const n = await has.played(); await p.click(`[data-kind=${k}]`); await p.waitForFunction(n => window.__played.length > n, n); },
            file: async i => p.evaluate(async i => { const f = window.__files.at(i); return {name: f.name, bytes: [...new Uint8Array(await f.blob.arrayBuffer())]}; }, i), files: () => p.evaluate(() => window.__files.length),
            set: (k, v) => p.evaluate(([k, v]) => { const e = document.getElementById('c-' + k); e.value = v; e.dispatchEvent(new Event('input')); e.dispatchEvent(new Event('change')); }, [k, v]), close: async what => { eq(errors, [], what + ': no error'); await c.close(); }};
        return has;
    };
    const samples = bytes => { const v = new DataView(Uint8Array.from(bytes).buffer); return Array.from({length: (bytes.length - 44) / 2}, (_, i) => v.getInt16(44 + 2 * i, true)); };

    const jobs = {
    async phone() {
        const t = await open(PHONE), {p} = t;
        const seen = await p.evaluate(() => ['#play', '#save', '#like', '#keep', ...Object.keys(KINDS).map(k => `[data-kind=${k}]`)].filter(s => { const r = document.querySelector(s).getBoundingClientRect(); return r.bottom > innerHeight || r.right > innerWidth; }));
        eq(seen, [], 'a phone\'s first screen holds the sound, what to do with it and every pad');
        eq(await p.evaluate(() => document.documentElement.scrollWidth), 390, 'the page is as wide as the phone');
        eq(await p.getAttribute('#all', 'open'), null, 'on a phone all controls stay folded up');
        eq([await t.name(), await t.played()], ['Coin', 0], 'a coin lies there, and nothing plays by itself');
        await t.pad('coin');
        eq([await t.name(), await p.locator('.take').count()], ['Coin', 1], 'the first coin somebody hears is "Coin"');
        await t.pad('coin'); await t.pad('laser');
        eq([await t.name(), await p.locator('.take').count()], ['Laser', 3], 'every sound made stands in the row');
        await p.click('#save'); await p.waitForFunction(() => window.__files.length);
        const f = await t.file(0), heard = await p.evaluate(() => window.__played.at(-1));
        eq(f.name, 'laser.wav', 'the file has the sound\'s name');
        ok(samples(f.bytes).every((v, i) => Math.abs(v - heard[i] * 32767) < 1) && samples(f.bytes).length === heard.length, 'the file holds what was heard, sample for sample');
        await p.locator('.about').scrollIntoViewIfNeeded(); await p.waitForSelector('#dock:not([hidden])');
        const n = await t.played(); await p.click('#dock .go'); await p.waitForFunction(n => window.__played.length > n, n);
        await p.click('#dock .btn:last-child'); eq((await t.list()).length, 1, 'the bar below plays and keeps, too');
        await p.click('.take:last-child'); eq(await t.name(), 'Coin', 'an earlier sound is one tap away');
        for (const s of ['.btn', '.pad', '.take', '.waves button']) ok(await p.evaluate(s => [...document.querySelectorAll(s)].filter(e => e.offsetParent).every(e => e.getBoundingClientRect().height >= 38), s), s + ' is large enough for a finger');
        await t.close('phone');
    },
    async names() {
        const t = await open(PHONE), {p} = t;
        await t.pad('coin');
        await p.click('#name'); await p.keyboard.type('red mad gold'); await p.keyboard.press('Enter');
        eq([await t.name(), await t.played()], ['red mad gold', 1], 'a tap on the name selects it, and typing plays nothing');
        await p.click('#keep'); eq((await t.list()).map(e => e.name), ['red mad gold'], 'kept under its name');
        await p.click('#keep'); eq((await t.list()).length, 1, 'a second tap on Keep neither doubles nor deletes it');
        await p.click('#like'); await p.waitForFunction(() => window.__played.length === 2); eq(await t.name(), 'red mad gold 2', 'a similar one is numbered');
        await t.set('length', .9); await p.waitForTimeout(100); await p.click('#keep');
        await t.set('length', .5); await p.waitForTimeout(100); await p.click('#keep');
        eq((await t.list()).map(e => e.name), ['red mad gold 3', 'red mad gold 2', 'red mad gold'], 'a changed version that is kept too gets a name of its own');
        await p.click('[aria-label="Rename red mad gold"]'); await p.keyboard.type('coin <b>1</b>'); await p.keyboard.press('Enter');
        eq((await t.list()).at(-1).name, 'coin <b>1</b>', 'renamed in the list'); eq(await p.locator('.kept b').count(), 0, 'a name is text, never markup');
        await p.fill('#name', '  '); await p.keyboard.press('Enter'); eq(await t.name(), 'red mad gold 3', 'an empty name is no name');
        await p.click('#zip'); await p.waitForFunction(() => window.__files.length);
        const f = await t.file(0), s = Buffer.from(f.bytes).toString('latin1');
        ok(f.name === 'sound-effects.zip' && ['coin-b-1-b.wav', 'red-mad-gold-2.wav', 'red-mad-gold-3.wav'].every(n => s.includes(n)), 'all of them in one ZIP');
        await p.reload(); await p.waitForFunction(() => document.getElementById('says').textContent);
        eq([await t.name(), await p.locator('.kept li').count()], ['red mad gold 3', 3], 'all there after a reload');
        await t.close('names');
    },
    async undo() {
        const t = await open(), {p} = t;
        ok(await p.isDisabled('#undo'), 'nothing to undo on arrival');
        await t.pad('jump'); const len = await t.out('length'), pitch = await t.out('freq');
        await p.focus('#c-length'); for (let i = 0; i < 6; i++) await p.keyboard.press('ArrowRight');
        ok(await t.out('length') !== len, 'arrow keys move a slider'); await p.keyboard.press('Control+z');
        eq(await t.out('length'), len, 'a run of arrow keys is one step back'); await p.keyboard.press('Control+Shift+z'); ok(await t.out('length') !== len, 'and one step forth again'); await p.click('#undo');
        await t.set('freq', .3); ok(await t.out('freq') !== pitch, 'pitch moves'); await p.fill('#name', 'mine'); await p.keyboard.press('Enter'); await p.click('#undo');
        eq([await t.out('freq'), await t.name()], [pitch, 'mine'], 'undo takes back the sound, not its name');
        await p.click('#keep'); await p.click('[aria-label="Delete mine"]'); eq((await t.list()).length, 0, 'deleted'); await p.click('#undo'); eq((await t.list()).length, 1, 'the Undo button brings a deleted sound back');
        await p.click('[aria-label="Delete mine"]'); await p.click('#toast button'); eq((await t.list()).length, 1, 'so does the one in the message');
        await t.close('undo');
    },
    async keys() {
        const t = await open(), {p} = t, now = async f => { const n = await t.played(); await f(); await p.waitForTimeout(150); return await t.played() - n; };
        await t.pad('coin'); await p.click('#keep');
        eq(await now(() => p.keyboard.press('Space')), 1, 'Space plays, also after a click on another button'); eq([(await t.list()).length, await p.locator('.take').count()], [1, 1], 'and does not press that button');
        await p.click('[data-kind=coin]'); const name = await t.name(); await now(() => p.keyboard.press('Space')); eq(await t.name(), name, 'nor rolls another coin');
        await p.focus('#play'); await p.keyboard.press('Tab'); await p.keyboard.press('Tab'); await now(() => p.keyboard.press('Space')); ok(await t.name() !== name, 'who comes by Tab presses the button with Space');
        eq(await now(() => p.keyboard.press('r')), 1, 'R surprises'); ok((await t.name()).startsWith('Surprise'), 'with a surprise'); eq(await now(() => p.keyboard.press('m')), 1, 'M makes a similar one');
        await p.keyboard.press('d'); await p.waitForFunction(() => window.__files.length); await p.keyboard.press('Control+s'); eq((await t.list()).length, 2, 'Ctrl+S keeps'); eq(await now(() => p.keyboard.press('Alt+r')), 0, 'Alt+R is the browser\'s');
        await p.click('#c-freq'); await p.keyboard.press('Tab'); await p.keyboard.press('Shift+Tab'); eq(await now(() => p.keyboard.press('Space')), 1, 'Space plays from a slider');
        await t.close('keys');
    },
    async controls() {
        const t = await open(), {p} = t;
        ok(await p.locator('.ctl .lock').first().isVisible(), 'a desktop shows all controls with their locks');
        const ids = await p.evaluate(() => [...document.querySelectorAll('.ctl input')].map(e => e.id.slice(2)));
        eq(ids.length, 26, 'every control is there');
        for (const id of ids) for (const v of [0, 1, .5]) await t.set(id, v);
        await t.pad('beep');
        for (const [id, v, w] of [['vol', 0, 'Silent: Volume is at 0.'], ['low', 0, 'Silent: the low-pass filter takes all of it away.']]) { await t.set(id, v); await p.waitForFunction(() => document.getElementById('says').textContent.startsWith('Silent')); eq(await t.says(), w, 'silence is explained'); ok(await p.isDisabled('#save'), 'and not saved'); await p.click('#undo'); await p.waitForFunction(() => !document.getElementById('save').disabled); }
        await t.set('vibDepth', .4); ok(/^[1-9]/.test(await t.out('vibRate')), 'Vibrato brings a speed along', await t.out('vibRate')); ok(!/−0\.0|NaN|undefined|Infinity/.test(await p.textContent('#tune')), 'no odd readout');
        await t.set('slide', .5); await t.set('freq', .6); await p.click('[aria-label^="Lock Pitch:"]'); await p.click('[aria-label^="Lock Length:"]'); const pitch = await t.out('freq'), len = parseFloat(await t.out('length'));
        await t.pad('hit'); await t.pad('success'); eq((await t.out('freq')).split(' ')[0], pitch.split(' ')[0], 'a locked pitch stays'); near(parseFloat(await t.out('length')), len, 1, 'a locked length stays');
        await p.reload(); await p.waitForFunction(() => document.getElementById('says').textContent); eq(await p.getAttribute('[aria-label^="Lock Pitch:"]', 'aria-pressed'), 'true', 'a lock is still there, and seen, after a reload'); await p.click('[aria-label^="Lock Pitch:"]'); await p.click('[aria-label^="Lock Length:"]');
        await p.selectOption('#c-notes', '0,4,7'); await p.waitForFunction(() => document.getElementById('says').textContent.startsWith('3 notes')); pass++;
        await p.fill('#c-own', 'C5 F5 C6'); await p.keyboard.press('Enter'); await p.waitForFunction(() => document.getElementById('says').textContent === '3 notes from 523 Hz (C5)'); eq([await t.out('freq'), await p.inputValue('#c-own')], ['523 Hz (C5)', 'C5 F5 C6'], 'one\'s own notes, exactly on pitch');
        await p.fill('#c-own', 'C5 H9'); await p.keyboard.press('Enter'); ok(/^Write notes like/.test(await p.textContent('#c-own + .bad')), 'notes that cannot be read are said so');
        await p.click('.waves >> text=Triangle'); eq(await p.getAttribute('.waves >> text=Triangle', 'aria-pressed'), 'true', 'a wave is chosen');
        await t.close('controls');
    },
    async links() {
        const t = await open({}, {hash: '#' + GOLD.sfxr[1].code + '&name=From%20a%20friend'}), {p} = t;
        eq(await t.name(), 'From a friend', 'a link opens with its sound'); eq(await t.played(), 0, 'and does not play by itself');
        await p.click('#copy'); const link = await p.evaluate(() => navigator.clipboard.readText()); ok(link.startsWith(U + '#') && link.endsWith('&name=From%20a%20friend'), 'the copied link leads here', link);
        await p.fill('#link', 'https://sfxr.me/#' + GOLD.sfxr[0].code.slice(0, 50)); ok(/damaged/.test(await p.textContent('#linkBad')), 'a cut link is called damaged'); await p.fill('#link', 'hello'); ok(/^No sound/.test(await p.textContent('#linkBad')), 'other text has no sound in it');
        await p.fill('#link', ''); eq(await p.textContent('#linkBad'), '', 'an empty field is no mistake');
        await p.fill('#link', 'look: https://sfxr.me/#' + GOLD.sfxr[0].code + ' !!'); await p.waitForFunction(() => window.__played.length); eq([await t.name(), await p.inputValue('#link')], ['Sound', ''], 'a link of sfxr.me opens and plays');
        await t.close('links');
    },
    async old() {
        const sfx_favorites = JSON.stringify([...GOLD.old.map((g, i) => ({name: 'old ' + i, params: g.params, ts: i})), null, {name: 'odd'}, {name: 'cut', params: {waveType: 'x'}}]);
        const t = await open({}, {store: {sfx_favorites}}), {p} = t;
        eq(await p.locator('.kept li').count(), GOLD.old.length + 1, 'every sound of the earlier version is listed, broken entries are passed over');
        for (let i = 0; i < GOLD.old.length; i++) {
            await p.click(`[aria-label="Download old ${i} as WAV"]`); await p.waitForFunction(i => window.__files.length > i, i);
            const x = samples((await t.file(-1)).bytes), g = GOLD.old[i], worst = Math.max(...g.at.map((v, k) => Math.abs(v - (x[Math.floor((k + .5) / g.at.length * g.step)] || 0))));
            ok(worst < 40, 'old ' + i + ' (' + g.params.waveType + ') sounds as it did', 'off by ' + worst + ' of 32767');
        }
        await p.click('text=old 0'); await p.waitForFunction(() => window.__played.length); ok(await p.isVisible('.old'), 'it opens with the controls it was made with'); await t.set('distortion', 50); eq(await t.out('distortion'), '50 %', 'and can be changed');
        await p.click('#like'); await p.click('#copy'); const link = await p.evaluate(() => navigator.clipboard.readText()), u = await open({}, {hash: link.slice(link.indexOf('#'))}); eq(await u.name(), await t.name(), 'its link opens elsewhere'); await u.close('old link');
        await t.pad('coin'); eq(await p.locator('.old').count(), 0, 'a new sound has the new controls'); await p.click('#keep');
        const l = await t.list(); eq([l.length, l[1].params, l.at(-3)], [GOLD.old.length + 4, GOLD.old[0].params, null], 'keeping a sound leaves the others untouched');
        await t.close('old');
    },
    async storage() {
        for (const [what, store] of Object.entries({'damaged': {sfx_favorites: '{', sfx_takes: '{"at":5,"takes":[[1,2,3],["coin","x","#bad"]]}'}, 'an object': {sfx_favorites: '{}', sfx_takes: 'null'}, 'a word': {sfx_favorites: 'null', sfx_takes: '[]'}})) {
            const t = await open({}, {store}); eq(await t.name(), 'Coin', what + ' storage: a fresh start'); await t.p.click('#keep'); eq((await t.list()).length, 1, what + ' storage: keeping works'); await t.close(what); }
        const t = await open({}, {init: () => { Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError'); }; }}); await t.pad('coin'); await t.p.click('#keep'); ok(/no room/.test(await t.p.textContent('#toast')), 'a full storage is said'); await t.close('full storage');
        const a = await open(), b = await a.p.context().newPage(); await b.goto(U); await b.waitForSelector('.pad'); await a.pad('jump'); await a.p.click('#keep'); await b.waitForSelector('.kept li'); await b.click('#keep'); eq((await a.list()).length, 2, 'two tabs keep into one list'); await a.close('two tabs');
    }};
    const todo = Object.entries(jobs);
    await Promise.all([0, 1, 2].map(async () => { for (let j; j = todo.shift();) try { await j[1](); } catch (e) { ok(false, 'page, ' + j[0], e.message.split('\n').slice(0, 3).join(' ') + (/sound_effect_generator.mjs:\d+:\d+/.exec(e.stack) || '')); } }));
    await browser.close(); server.close();
}};
const began = Date.now();
for (const part of parts) { const f = fail; await suites[part](); console.log((f === fail ? 'ok   ' : 'FAIL ') + part); }
console.log(`${pass} passed, ${fail} failed, ${((Date.now() - began) / 1000).toFixed(0)} s`);
process.exit(fail ? 1 : 0);
