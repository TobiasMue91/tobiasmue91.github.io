#!/usr/bin/env node
// Test suite for tools/audio_cutter.html.
//
// The page promises that what you hear is what you save, that a cut never clicks, and that the file is exactly as long
// as it says. None of that can be seen on the page, so it is measured here.
//
//   node test/audio_cutter.mjs              # everything
//   node test/audio_cutter.mjs join page    # named suites only
//
// Suites: time (times people type), edges (moving a start or end, the parts between pieces), join (crossfades, fades, reading in
// chunks), files (WAV bytes, file headers, bitrates, the MP3 Info frame), page (Chromium: open, cut, undo, save, come back).
// The page suite decodes the saved MP3 again and needs the LAME encoder: from node_modules after
// `npm i --no-save @breezystack/lamejs@1.2.7`, else from the CDN the page uses. No server needed.
import {readFileSync, existsSync} from 'node:fs';
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {join, extname} from 'node:path';
import vm from 'node:vm';

const ROOT = fileURLToPath(new URL('..', import.meta.url)), PAGE = join(ROOT, 'tools/audio_cutter.html');
const picked = process.argv.slice(2), want = s => !picked.length || picked.includes(s);
let passed = 0, failed = 0;
const check = (ok, what, detail) => { if (ok) passed++; else { failed++; console.log('  FAIL  ' + what + (detail === undefined ? '' : '\n        ' + detail)); } };
const same = (a, b, what) => check(JSON.stringify(a) === JSON.stringify(b), what, JSON.stringify(a) + ' instead of ' + JSON.stringify(b));
const html = readFileSync(PAGE, 'utf8'), box = vm.createContext({});
const Cut = vm.runInContext(html.match(/<script id="core">([\s\S]*?)<\/script>/)[1] + ';Cut', box);
const RATE = 44100, TAU = 2 * Math.PI, sine = (n, f = 220, g = .5) => Float32Array.from({length: n}, (_, i) => g * Math.sin(TAU * f * i / RATE));
const biggestStep = x => { let m = 0; for (let i = 1; i < x.length; i++) m = Math.max(m, Math.abs(x[i] - x[i - 1])); return m; };

if (want('time')) {
    for (const [t, v] of [['65.25', 65.25], ['1:05,25', 65.25], [' 0:00 ', 0], ['1:02:03.4', 3723.4], ['30 s', 30], ['30sec', 30], ['1m 5s', 65], ['2 min', 120], ['1h2m', 3720], ['2m10', 130], ['1h20', 4800], ['1m 5', 65], ['.5', .5], ['90', 90], ['1 : 30', 90]])
        check(Math.abs(Cut.parseTime(t) - v) < 1e-9, 'reads ' + t, Cut.parseTime(t));
    for (const t of ['', '  ', 'abc', '1:', '1:2:3:4', '-5', '1.5:20', '1:-2', 'NaN', '1e3', ':']) check(Number.isNaN(Cut.parseTime(t)), 'refuses "' + t + '"', Cut.parseTime(t));
    same([0, 59.9996, 65.25, 3723.4].map(t => Cut.formatTime(t)), ['0:00.000', '1:00.000', '1:05.250', '1:02:03.400'], 'writes times, rounding carries over');
    same([Cut.formatTime(59.96, 1), Cut.formatTime(3599.7, 0)], ['1:00.0', '1:00:00'], 'writes shorter times');
    for (let i = 0; i < 4000; i++) { const t = i * 7.919 / 3 % 9000, r = Math.round(t * 1000) / 1000; if (Math.abs(Cut.parseTime(Cut.formatTime(t)) - r) > 1e-9) { check(false, 'round trip ' + t); break; } }
}
if (want('edges')) {
    const p = {s: 2, e: 5};
    same(Cut.setEdge(p, 's', 3, 10), {s: 3, e: 5}, 'start moves'); same(Cut.setEdge(p, 'e', 7, 10), {s: 2, e: 7}, 'end moves');
    same(Cut.setEdge(p, 's', 6, 10), {s: 6, e: 9}, 'a start past the end takes the piece along'); same(Cut.setEdge(p, 'e', 1, 10), {s: 0, e: 3}, 'an end before the start, too');
    same(Cut.setEdge(p, 's', 99, 10), {s: 7, e: 10}, 'never past the file'); same(Cut.setEdge(p, 's', -4, 10), {s: 0, e: 5}, 'never before it');
    same(Cut.gaps([{s: 4, e: 6}, {s: 1, e: 2}, {s: 5, e: 7}], 10), [{s: 0, e: 1}, {s: 2, e: 4}, {s: 7, e: 10}], 'cutting out: overlapping pieces in any order');
    same(Cut.gaps([{s: 0, e: 10}], 10), [], 'cutting out everything leaves nothing');
}
if (want('join')) {
    const x = sine(RATE * 4), span = (a, b) => ({start: Math.round(a * RATE), end: Math.round(b * RATE)}), all = r => r.read(0, r.length)[0];
    let r = Cut.renderer([x], [span(0, 4)], RATE); check(all(r).every((v, i) => v === x[i]), 'a whole file comes out untouched');
    r = Cut.renderer([x], [span(0, 1.5), span(1.5, 4)], RATE); check(all(r).every((v, i) => v === x[i]), 'pieces that touch are continuous');
    const natural = biggestStep(x), sets = [[span(.5, 1.001), span(2.003, 3)], [span(2, 3), span(.3, 1.0007), span(1.5, 1.52)], [span(0, 1.0011), span(3.0003, 4)], [span(3, 4), span(0, 1.001)], [span(1, 2.0003), span(1, 2.0003)]];
    for (const s of sets) { const q = Cut.renderer([x], s, RATE), y = all(q); same(q.length, s.reduce((a, b) => a + b.end - b.start, 0), 'length is the sum of the pieces'); check(biggestStep(y) < natural * 1.6, 'no click at a join', biggestStep(y) + ' against ' + natural); check(Math.abs(y[0]) < .01 && Math.abs(y[y.length - 1]) < .02 || s[0].start === 0 || s.at(-1).end === x.length, 'cut ends start and end in silence'); }
    // constant loudness through a join of unrelated sound
    let seed = 1; const rnd = () => (seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 2147483648 - 1, noise = Float32Array.from({length: RATE * 4}, rnd), rms = a => Math.sqrt(a.reduce((s, v) => s + v * v, 0) / a.length);
    r = Cut.renderer([noise], [span(.5, 1.5), span(2.5, 3.5)], RATE); const at = Math.round(RATE * (1 - .005)), inside = rms(r.read(at, RATE / 100)[0]); check(Math.abs(inside / rms(noise) - 1) < .12, 'the level holds through a crossfade', inside / rms(noise));
    // chunks of any size give the same samples as one read
    const y2 = sine(RATE * 4, 330); for (const s of sets) for (const size of [1, 997, 11025]) { const q = Cut.renderer([x, y2], s, RATE, {fadeIn: .3, fadeOut: 1}), whole = q.read(0, q.length); let ok = true; for (let i = 0; i < q.length && ok; i += size) { const c = q.read(i, size); for (let k = 0; k < 2; k++) for (let j = 0; j < c[k].length; j++) if (c[k][j] !== whole[k][i + j]) ok = false; if (size === 1 && i > 3000) i += 4001; } check(ok, 'reading ' + size + ' at a time'); }
    const one = new Float32Array(RATE * 4).fill(1); r = Cut.renderer([one], [span(0, 4)], RATE, {fadeIn: 1, fadeOut: 2}); const f = all(r);
    check(f[0] < 1e-6 && Math.abs(f[RATE / 2] - .5) < .001 && f[RATE] === 1 && f[2 * RATE - 1] === 1 && Math.abs(f[3 * RATE] - .5) < .001 && f[f.length - 1] < 1e-6, 'fades last as long as they say');
    r = Cut.renderer([one], [span(0, 1)], RATE, {fadeIn: 5, fadeOut: 5}); check(all(r).every(v => v >= 0 && v <= 1), 'fades longer than the result share it');
    r = Cut.renderer([x], [span(2, 3), span(0, 1)], RATE); same([r.toSource(0), r.toSource(RATE), r.fromSource(2.5 * RATE), r.fromSource(1.5 * RATE)], [2 * RATE, 0, RATE / 2, -1], 'the line finds its way between result and file');
    r = Cut.renderer([x], [], RATE); same([r.length, r.read(0, 10)[0].length], [0, 0], 'nothing kept is nothing, not an error');
    // the picture's levels agree with the samples
    const g = Cut.levels([x, y2]); let l; while (!(l = g.next()).done); const [pk, av] = Cut.levelAt(l.value, [x, y2], RATE, 2 * RATE); check(Math.abs(pk - .5) < .001 && Math.abs(av - .5 / Math.SQRT2) < .003, 'levels', pk + ' ' + av);
}
if (want('files')) {
    const h = Cut.wavHeader(100, 2, RATE), v = new DataView(h.buffer); same([v.getUint32(4, true), v.getUint32(24, true), v.getUint32(28, true), v.getUint16(32, true), v.getUint32(40, true), Cut.sniff(new Uint8Array([...h, ...Array(20).fill(0)]))], [436, RATE, RATE * 4, 4, 400, {kind: 'wav', rate: RATE}], 'WAV header');
    same([...Cut.pcm16([Float32Array.of(0, 1, 2, -1, -3, .5), new Float32Array(6)])].filter((_, i) => !(i % 2)), [0, 32767, 32767, -32768, -32768, 16384], 'samples are rounded and never wrap around');
    same(Cut.crc16(new TextEncoder().encode('123456789'), 9), 0xBB3D, 'CRC-16/ARC check value');
    same([0, 8000, 22050, 44100, 48000, 96000, 88200, 192000, 7350].map(Cut.decodeRate), [44100, 8000, 22050, 44100, 48000, 48000, 44100, 48000, 48000], 'rates MP3 knows');
    same([[44100, false, 0], [44100, false, 128], [44100, false, 256], [48000, false, 319.6], [44100, true, 0], [22050, true, 0], [8000, true, 0], [44100, false, 210]].map(a => Cut.mp3Kbps(...a)), [192, 192, 256, 320, 128, 128, 64, 224], 'bitrate: 192 or the source, whichever is higher');
    const mp3 = new Uint8Array(3000); for (const i of [20, 437, 854]) mp3.set([0xFF, 0xFB, 0x90, 0x00], i); mp3.set([73, 68, 51, 3, 0, 0, 0, 0, 0, 10]); same(Cut.sniff(mp3), {kind: 'mp3', rate: 44100}, 'MP3 behind an ID3 tag');
    for (const junk of [[], [1], Array(64).fill(255), [...'RIFF    WAVEfmt '].map(c => c.charCodeAt(0)), [...'fLaC'].map(c => c.charCodeAt(0))]) { let e; try { Cut.sniff(Uint8Array.from(junk)); } catch (x) { e = x; } check(!e, 'broken headers do no harm', e); }
    same(['song.mp3', 'My.Song.v2.m4a', 'noext', '.mp3', 'Lied ü 日本.wav'].map(n => Cut.outName(n, 'mp3')), ['song-cut.mp3', 'My.Song.v2-cut.mp3', 'noext-cut.mp3', 'audio-cut.mp3', 'Lied ü 日本-cut.mp3'], 'names');
}

const wavFile = (channels, rate = RATE) => Buffer.concat([Buffer.from(Cut.wavHeader(channels[0].length, channels.length, rate)), Buffer.from(Cut.pcm16(channels).buffer)]);
if (want('page')) {
    const need = createRequire(import.meta.url); let chromium; try { ({chromium} = need('playwright')); } catch (e) { console.log('  page suite skipped: no Playwright'); }
    if (chromium) {
        const TYPE = {'.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml'};
        const server = createServer((q, r) => { const f = join(ROOT, decodeURIComponent(new URL(q.url, 'http://x').pathname)); if (!existsSync(f)) return r.writeHead(404).end(); r.writeHead(200, {'content-type': TYPE[extname(f)] || 'application/octet-stream'}).end(readFileSync(f)); }).listen(0);
        await new Promise(r => server.once('listening', r));
        const url = `http://localhost:${server.address().port}/tools/audio_cutter.html`, browser = await chromium.launch({env: {...process.env, LC_ALL: 'C.UTF-8'}}), errors = [];
        const local = join(ROOT, 'node_modules/@breezystack/lamejs/dist/lamejs.iife.js'); let lame = existsSync(local) ? readFileSync(local) : null;
        if (!lame) try { const r = await fetch('https://cdn.jsdelivr.net/npm/@breezystack/lamejs@1.2.7/dist/lamejs.iife.js'); if (r.ok) lame = Buffer.from(await r.arrayBuffer()); } catch (e) {}
        const visit = async (opts = {}, noLame) => {
            const ctx = await browser.newContext({viewport: {width: 1100, height: 900}, acceptDownloads: true, ...opts});
            await ctx.route(/^https:/, r => /lamejs/.test(r.request().url()) && lame && !noLame ? r.fulfill({body: lame, contentType: 'text/javascript', headers: {'access-control-allow-origin': '*'}}) : r.abort());
            const p = await ctx.newPage(); p.on('pageerror', e => errors.push(e.message)); await p.goto(url); await p.waitForFunction(() => window.__cutter && __cutter.src); return p;
        };
        const open = async (p, name, body) => { await p.setInputFiles('#pickFile', {name, mimeType: '', buffer: body}); await p.waitForFunction(n => __cutter.src.name === n && document.getElementById('busy').hidden, name); };
        const type = async (p, id, v) => { await p.fill('#' + id, v); await p.press('#' + id, 'Enter'); };
        const save = async p => { const d = p.waitForEvent('download'); await p.click('#saveBtn'); const f = await d; await p.waitForSelector('#note:not([hidden])'); return {name: f.suggestedFilename(), body: readFileSync(await f.path())}; };
        const decode = (p, body, rate) => p.evaluate(async ([b, rate]) => { const a = await new OfflineAudioContext(1, 1, rate).decodeAudioData(Uint8Array.from(atob(b), c => c.charCodeAt(0)).buffer); return {n: a.length, ch: a.numberOfChannels, x: [...a.getChannelData(0)]}; }, [body.toString('base64'), rate]);
        const song = Float32Array.from({length: RATE * 12}, (_, i) => .4 * Math.sin(TAU * (200 + 40 * Math.floor(i / RATE)) * i / RATE));        // another pitch every second
        const pieces = p => p.evaluate(() => __cutter.S.p);

        await Promise.all([(async () => {       // cut, undo, save both ways, come back
            const p = await visit(); check(await p.isVisible('#ftag') && (await p.textContent('#sum strong')) === '0:06.4' && !await p.isVisible('#saveBtn'), 'opens on a cut example, which is not offered for saving');
            await open(p, 'Lied ü.wav', wavFile([song, song])); same(await pieces(p), [{s: 0, e: 12}], 'a file without a type opens whole');
            await type(p, 'ts', '0:03,5'); await type(p, 'te', '7.25'); same(await pieces(p), [{s: 3.5, e: 7.25}], 'typed times');
            await type(p, 'tl', '30'); same(await pieces(p), [{s: 0, e: 12}], 'a length longer than the file'); await p.click('#undo'); same(await pieces(p), [{s: 3.5, e: 7.25}], 'undo');
            await p.fill('#ts', 'soon'); await p.press('#ts', 'Enter'); check(await p.isVisible('#es') && (await p.inputValue('#ts')) === 'soon', 'what is not a time stays, with a word about it'); await p.press('#ts', 'Escape'); check(!await p.isVisible('#es'), 'and Escape puts it back');
            await p.press('#ts', 'ArrowUp'); same((await pieces(p))[0].s, 3.51, 'arrow nudge'); await p.press('#ts', 'ArrowDown'); await p.click('[data-nudge="e,1"]'); same((await pieces(p))[0].e, 7.35, 'button nudge'); await p.click('[data-nudge="e,-1"]');
            if (lame) {
                const f = await save(p); same(f.name, 'Lied ü-cut.mp3', 'saved under its name'); const d = await decode(p, f.body, RATE); same([d.n, d.ch], [Math.round(3.75 * RATE), 2], 'the MP3 is exactly as long as the piece');
                let best = [0, 0]; for (let k = -60; k <= 60; k++) { let s = 0; for (let i = 2000; i < 12000; i++) s += d.x[i + k] * song[Math.round(3.5 * RATE) + i]; if (s > best[1]) best = [k, s]; } same(best[0], 0, 'and starts at the very sample'); same(Cut.sniff(new Uint8Array(f.body)), {kind: 'mp3', rate: RATE}, 'at the rate of the file');
            } else console.log('  MP3 part skipped: LAME not reachable');
            await p.selectOption('#fmt', 'wav'); await p.click('#mCut'); same(await pieces(p), [{s: 3.5, e: 7.25}], 'switching to cut out keeps the selection'); const w = await save(p), y = new Int16Array(w.body.buffer.slice(w.body.byteOffset + 44, w.body.byteOffset + w.body.length)), r = Cut.pcm16(Cut.renderer([song, song].map(c => Float32Array.from(Cut.pcm16([c]), v => v / 32768)), Cut.toSpans(Cut.gaps([{s: 3.5, e: 7.25}], 12), RATE, song.length), RATE).read(0, 1e9));
            same([w.name, y.length], ['Lied ü-cut.wav', r.length], 'the part is cut out of the middle'); check(y.every((v, i) => Math.abs(v - r[i]) <= 2), 'sample for sample');
            await p.waitForTimeout(400); await p.reload(); await p.waitForFunction(() => window.__cutter && __cutter.src); await open(p, 'Lied ü.wav', wavFile([song, song])); same(await p.evaluate(() => [__cutter.S.p, __cutter.S.cut, document.getElementById('fmt').value]), [[{s: 3.5, e: 7.25}], true, 'wav'], 'the cuts are back with the file');
            await p.click('#note button'); same(await pieces(p), [{s: 0, e: 12}], 'and can be started over');
            await p.setInputFiles('#pickFile', {name: 'notes.mp3', mimeType: 'audio/mpeg', buffer: Buffer.from('this is not sound')}); await p.waitForSelector('#note.bad'); check(/notes\.mp3/.test(await p.textContent('#note')) && await p.evaluate(() => __cutter.src.name === 'Lied ü.wav'), 'a file it cannot read is named and the open one stays');
            await p.context().close();
        })(), (async () => {                    // mouse and pieces
            const p = await visit(); await open(p, 'a.wav', wavFile([song])); const b = await p.locator('#wave').boundingBox(), X = t => b.x + 28 + t / 12 * (b.width - 56), mid = b.y + 90;
            const pull = async (t0, t1, y = mid) => { await p.mouse.move(X(t0), y); await p.mouse.down(); await p.mouse.move(X((t0 + t1) / 2), y, {steps: 3}); await p.mouse.move(X(t1), y, {steps: 3}); await p.mouse.up(); }, near = (a, t) => a.length === t.length && a.every((q, i) => Math.abs(q.s - t[i][0]) < .03 && Math.abs(q.e - t[i][1]) < .03);
            await pull(0, 2); check(near(await pieces(p), [[2, 12]]), 'pull the start in', JSON.stringify(await pieces(p))); await pull(12, 5); check(near(await pieces(p), [[2, 5]]), 'pull the end in', JSON.stringify(await pieces(p)));
            await pull(7, 9); check(near(await pieces(p), [[2, 5], [7, 9]]), 'draw a second piece', JSON.stringify(await pieces(p))); await pull(8, 10); check(near(await pieces(p), [[2, 5], [9, 11]]), 'move it', JSON.stringify(await pieces(p)));
            await p.click('#list li:nth-child(2) button[title=Earlier]'); check(near(await pieces(p), [[9, 11], [2, 5]]), 'reorder'); same(await p.textContent('#sum strong'), '0:05.0', 'length of the result'); await p.click('#sort'); check(near(await pieces(p), [[2, 5], [9, 11]]), 'sort by time');
            await p.evaluate(() => scrollTo(0, 0)); await p.mouse.click(X(6), mid); await p.click('#add'); check((await pieces(p)).length === 3 && Math.abs((await pieces(p))[2].s - 6) < .03, 'a piece starts at the line'); await p.focus('#wave'); await p.keyboard.press('Delete'); same((await pieces(p)).length, 2, 'Delete removes it'); await p.keyboard.press('Control+z'); same((await pieces(p)).length, 3, 'Ctrl+Z brings it back'); await p.keyboard.press('Control+Shift+z'); same((await pieces(p)).length, 2, 'and redo');
            for (const [key, mode] of [['Space', 'result'], ['Space', null]]) { await p.keyboard.press(key); await p.waitForTimeout(350); same(await p.evaluate(() => __cutter.playing), mode, 'Space'); }
            await p.evaluate(() => { __cutter.line = 10; }); await p.click('#play'); await p.waitForTimeout(500); let at0 = await p.evaluate(() => __cutter.line); check(at0 >= 2 && at0 < 3.5, 'the result plays from its beginning', at0); await p.keyboard.press('Escape');
            await p.mouse.click(X(4), mid); await p.click('#play'); await p.waitForTimeout(400); at0 = await p.evaluate(() => __cutter.line); check(at0 >= 4 && at0 < 5, 'or from where the marker was put', at0); await p.keyboard.press('Escape');
            for (const on of ['result', null]) { await p.click('[data-hear=e]'); await p.waitForTimeout(300); same(await p.evaluate(() => __cutter.playing), on, 'the small button starts and stops'); }
            await p.evaluate(() => { __cutter.line = 6; }); await p.click('#playAll'); await p.waitForTimeout(700); await p.click('[data-here=s]'); const at = await p.evaluate(() => __cutter.S.p[__cutter.S.p.length - 1].s); check((await pieces(p)).some(q => q.s > 6.1 && q.s < 8), 'an end can be set while it plays', at); await p.keyboard.press('Escape'); check(await p.evaluate(() => !__cutter.playing), 'Escape stops');
            await p.context().close();
        })(), (async () => {                    // no encoder, and a phone
            const p = await visit({}, true); await open(p, 'a.wav', wavFile([song])); await p.click('#saveBtn'); await p.waitForSelector('#note.bad'); check(/WAV/.test(await p.textContent('#note')), 'without the encoder it offers WAV'); const d = p.waitForEvent('download'); await p.click('#note button >> nth=0'); check(/\.wav$/.test((await d).suggestedFilename()), 'and saves it'); await p.context().close();
            const q = await visit({viewport: {width: 375, height: 620}, isMobile: true, hasTouch: true}); await open(q, 'a.wav', wavFile([song])); check(await q.evaluate(() => { const r = document.getElementById('saveBtn').getBoundingClientRect(), t = document.getElementById('te').getBoundingClientRect(); return r.bottom <= innerHeight && t.bottom < r.top && document.documentElement.scrollWidth <= innerWidth; }), 'a phone shows both ends and Save without scrolling'); await q.context().close();
        })()]);
        for (const [width, height] of [[320, 560], [667, 331], [844, 340], [800, 800]]) {
            const p = await visit({viewport: {width, height}, isMobile: width !== 800, hasTouch: true}), wide = () => p.evaluate(() => [...document.querySelectorAll('main button,main input,main select')].filter(e => e.offsetWidth && (e.getBoundingClientRect().right > innerWidth + 1 || e.scrollWidth > e.clientWidth + 1 && e.tagName === 'BUTTON')).map(e => e.id || e.textContent.trim()));
            const first = await wide(); await open(p, 'a.wav', wavFile([song])); await p.click('#add'); same([first, await wide()], [[], []], 'everything fits at ' + width + ' x ' + height); same(await p.evaluate(() => [...document.querySelectorAll('[data-here]')].map(b => b.textContent.trim())), ['Start at 0:00.0', 'End at 0:00.0'], 'the marker buttons name its time'); await p.context().close();
        }
        {   // a finger: cut a part out of an untouched file
            const p = await visit({viewport: {width: 390, height: 664}, isMobile: true, hasTouch: true}); await open(p, 'a.wav', wavFile([song])); await p.tap('#mCut'); same(await pieces(p), [{s: 4.8, e: 7.2}], 'cutting out of a whole file starts with a part of it');
            await p.fill('#ts', 'x'); await p.tap('#saveBtn'); await p.waitForTimeout(200); check(await p.evaluate(() => document.activeElement.id === 'ts' && document.getElementById('note').hidden), 'Save waits while a time is wrong'); await p.fill('#ts', '2m10'); await p.press('#ts', 'Enter'); same((await pieces(p))[0].e, 12, 'a time past the end stops at the end');
            const c = await p.context().newCDPSession(p), b = await p.locator('#wave').boundingBox(), was = JSON.stringify(await pieces(p)), y = b.y + 80, touch = (type, ...at) => c.send('Input.dispatchTouchEvent', {type, touchPoints: at.map(([x, y], id) => ({x, y, id}))});
            await touch('touchStart', [60, y]); await touch('touchMove', [80, y]); await touch('touchMove', [120, y]); check(JSON.stringify(await pieces(p)) !== was, 'a finger draws'); await touch('touchStart', [120, y], [300, y]); await touch('touchMove', [60, y], [340, y]); await touch('touchEnd');
            check(JSON.stringify(await pieces(p)) === was && await p.evaluate(() => __cutter.view.b - __cutter.view.a < 9), 'a second finger makes it a pinch: the view zooms, the cut is as before', JSON.stringify([was, await pieces(p), await p.evaluate(() => __cutter.view)]));
            await p.tap('#add'); await p.tap('#list li:nth-child(2) button[title=Remove]'); same((await pieces(p)).length, 1, 'removed'); await p.tap('#note button >> nth=0'); same((await pieces(p)).length, 2, 'and back'); await p.context().close();
        }
        same(errors, [], 'no page errors'); await browser.close(); server.close();
    }
}
console.log(`${passed} passed, ${failed} failed`); process.exit(failed ? 1 : 0);
