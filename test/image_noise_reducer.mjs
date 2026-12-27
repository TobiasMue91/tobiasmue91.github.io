#!/usr/bin/env node
// The Image Noise Reducer takes out the noise and leaves the picture: measured, not looked at.
//   node test/image_noise_reducer.mjs            # both parts, under half a minute
//   node test/image_noise_reducer.mjs core       # the <script id="core"> of the page in Node, no browser
//   node test/image_noise_reducer.mjs page       # the page in Chromium (needs Playwright)
//
// core: the noise it measures in made-up pictures is the noise put in, also where a JPEG has rounded it (on the JPEG's own grid the fine
//   waves are gone and it once read as a third of what it was); cleaning brings a picture nearer to the clean one by so many dB; a clean picture stays
//   as it is, to the eye; tiles meet without a seam; specks of up to three pixels go, lines one pixel wide and corners stay; transparency stays; tiny and odd sizes work;
//   the camera's notes (EXIF) go over, turned upright.
// page: the example is a real photo at ISO 6400; the same scene at ISO 100 from the same tripod (test/image_noise_reducer/iso100.jpg, both by Peter
//   Wemmert, CC0, from the Natural Image Noise Dataset) says how near it comes. Then a stranger's way: open, paste, a file that is no picture,
//   Save pressed before the work is done, formats, names, EXIF, the sliders and back, the view by keyboard.
// The constants in the core were set on 16 pairs of that dataset, plain and as JPEG (mean 26.2 -> 33.0 dB and 27.0 -> 32.8; the page before
//   this one gave 30.3 and 30.6 with its default), which are too large to keep here. After a change to the core, measure on such pairs again: this suite sees one.
// Not checked: Safari and Firefox (probes/engines.mjs), a real phone's memory.
import {readFileSync, existsSync, statSync} from 'node:fs';
import {createServer} from 'node:http';
import {join, extname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import vm from 'node:vm';

const ROOT = fileURLToPath(new URL('..', import.meta.url)), require = createRequire(import.meta.url), only = process.argv.slice(2);
let failed = 0, passed = 0;
const ok = (yes, what) => { if (yes) passed++; else { failed++; console.log('FAIL ' + what); } };
const between = (v, a, b, what) => ok(v >= a && v <= b, `${what}: ${(+v).toFixed(2)}, wanted ${a} to ${b}`);
const psnr = (a, b) => { let s = 0, n = 0; for (let i = 0; i < a.length; i += 4) for (let c = 0; c < 3; c++, n++) s += (a[i + c] - b[i + c]) ** 2; return 10 * Math.log10(65025 / (s / n + 1e-9)); };

function core() {
    const html = readFileSync(join(ROOT, 'tools/image_noise_reducer.html'), 'utf8'), box = {module: {}, console};
    vm.runInNewContext(/<script id="core">([\s\S]*?)<\/script>/.exec(html)[1], box);
    const D = box.module.exports;
    let seed = 11; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647, gauss = () => Math.sqrt(-2 * Math.log(rnd())) * Math.cos(6.2831853 * rnd());
    // Sky, a wall with fine lines, round things, a hard edge, coloured ground: 400 x 312, neither a multiple of 8 nor of 24.
    const w = 400, h = 312, clean = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        let r = 90 + y * .3, g = 130 + x * .1, b = 190 - y * .2;
        if (x > 250 && y > 60) { const l = (x + y) % 7 < 1.5 ? 45 : 0; r = 150 - l; g = 120 - l; b = 95 - l; }
        for (const [cx, cy, q, c] of [[90, 90, 46, [205, 60, 45]], [160, 210, 60, [60, 120, 70]], [60, 240, 34, [235, 225, 210]]]) if ((x - cx) ** 2 + (y - cy) ** 2 < q * q) [r, g, b] = c.map(v => v + (cx - x) * .4);
        clean.set([r, g, b, 255], (y * w + x) * 4);
    }
    const noisy = s => { const o = new Uint8ClampedArray(clean); for (let i = 0; i < o.length; i++) if (i % 4 < 3) o[i] = clean[i] + s * gauss(); return o; };
    const jpeg = (px, q) => {               // what a JPEG does to it: 8 x 8 waves rounded, fine ones more
        const o = new Uint8ClampedArray(px), b = new Float32Array(64);
        for (let c = 0; c < 3; c++) for (let y = 0; y + 8 <= h; y += 8) for (let x = 0; x + 8 <= w; x += 8) {
            for (let i = 0; i < 64; i++) b[i] = px[((y + (i >> 3)) * w + x + (i & 7)) * 4 + c];
            D.fdct2(b); for (let i = 0; i < 64; i++) { const s = q * (1 + ((i >> 3) + (i & 7)) * .45); b[i] = Math.round(b[i] / s) * s; } D.idct2(b);
            for (let i = 0; i < 64; i++) o[((y + (i >> 3)) * w + x + (i & 7)) * 4 + c] = b[i];
        }
        return o;
    };
    const AS_IS = {grain: 1, colour: 1, sharp: 0, dots: false}, go = (px, want = AS_IS, m = D.learn([{px, w, h}])) => D.run(new Uint8ClampedArray(px), w, h, m, want);

    const wave = Float32Array.from({length: 64}, () => rnd() * 200), back = wave.slice(); D.fdct2(back); const sum = a => a.reduce((s, v) => s + v * v, 0);
    between(sum(back) / sum(wave), .9999, 1.0001, 'the waves carry the energy of the square'); D.idct2(back); ok(back.every((v, i) => Math.abs(v - wave[i]) < 1e-3), 'waves and back give the square');
    for (const s of [5, 12, 25]) { const px = noisy(s), m = D.learn([{px, w, h}]); between(m.grain / s, .85, 1.2, `noise of ${s} measured`); between(m.colour / s, .85, 1.2, `colour noise of ${s} measured`); between(psnr(go(px, AS_IS, m), clean) - psnr(px, clean), s < 10 ? 3.5 : 7.5, 30, `noise of ${s}, gain in dB`); }
    { const px = jpeg(noisy(14), 9), m = D.learn([{px, w, h}]); between(m.grain, 7, 16, 'noise of 14 measured after a JPEG'); between(psnr(go(px, AS_IS, m), clean) - psnr(px, clean), 5, 30, 'after a JPEG, gain in dB'); }
    { const m = D.learn([{px: clean, w, h}]); between(m.grain, 0, 1.5, 'noise found in a clean picture'); between(psnr(go(clean), clean), 41, 200, 'a clean picture stays as it is, dB'); }
    { const px = noisy(12), m = D.learn([{px, w, h}]); ok(go(px, {grain: 0, colour: 0, sharp: 0, dots: false}, m).every((v, i) => v === px[i]), 'all at nothing leaves every value alone');
        const step = [.5, 1, 1.5].map(grain => psnr(go(px, {...AS_IS, grain}, m), px)); ok(step[0] > step[1] && step[1] > step[2], 'more grain taken out changes more');
        const only = go(px, {...AS_IS, grain: 0}, m), y = a => { let s = 0; for (let i = 0; i < a.length; i += 4) s += (a[i] + a[i + 1] + a[i + 2] - clean[i] - clean[i + 1] - clean[i + 2]) ** 2; return s; }; between(y(only) / y(px), .9, 1.05, 'colour noise alone leaves the brightness');
        // tiles as the page cuts them: 48 px more on each side, places a multiple of 24
        const all = go(px, AS_IS, m); let worst = 0;
        for (const [X, Y] of [[0, 0], [240, 0], [0, 168], [240, 168]]) { const x0 = Math.max(0, X - 48), y0 = Math.max(0, Y - 48), x1 = Math.min(w, X + 240 + 48), y1 = Math.min(h, Y + 168 + 48), t = new Uint8ClampedArray((x1 - x0) * (y1 - y0) * 4);
            for (let y = y0; y < y1; y++) t.set(px.subarray((y * w + x0) * 4, (y * w + x1) * 4), (y - y0) * (x1 - x0) * 4); D.run(t, x1 - x0, y1 - y0, m, AS_IS);
            for (let y = Y; y < Math.min(h, Y + 168); y++) for (let x = X; x < Math.min(w, X + 240); x++) for (let c = 0; c < 3; c++) worst = Math.max(worst, Math.abs(t[((y - y0) * (x1 - x0) + x - x0) * 4 + c] - all[(y * w + x) * 4 + c])); }
        between(worst, 0, 6, 'largest step between a tile and the whole'); }
    { const px = new Uint8ClampedArray(clean), hit = []; for (let i = 0; i < 1200; i++) { const x = 1 + Math.floor(rnd() * (w - 2)), y = 1 + Math.floor(rnd() * (h - 2)), v = i % 2 ? 255 : 0; hit.push([x, y]); px.set([v, v, v], (y * w + x) * 4); }
        for (let x = 20; x < 220; x++) px.set([255, 255, 255], (20 * w + x) * 4);
        const m = D.learn([{px, w, h}]); ok(m.dots > .001, 'one pixel in a hundred black or white is noticed'); ok(D.learn([{px: noisy(25), w, h}]).dots < .001, 'plain noise is not taken for dots');
        const r = go(px, {grain: 0, colour: 0, sharp: 0, dots: true}, m); let left = 0; for (const [x, y] of hit) { const o = (y * w + x) * 4; if (y !== 20 && Math.abs(r[o] - clean[o]) > 60) left++; } between(left / hit.length, 0, .03, 'share of dots left');
        let line = 0; for (let x = 22; x < 218; x++) if (r[(20 * w + x) * 4] > 240) line++; between(line, 180, 196, 'a line one pixel wide stays'); }
    { const px = noisy(10); for (let i = 3; i < px.length; i += 4) px[i] = i % 251; const r = go(px); ok(px.every((v, i) => i % 4 < 3 || r[i] === v), 'transparency stays'); }
    { const px = noisy(3), soft = go(px), hard = go(px, {...AS_IS, sharp: 1}), edge = a => { let s = 0; for (let i = 4; i < a.length; i += 4) s += Math.abs(a[i + 1] - a[i - 3]); return s; }; between(edge(hard) / edge(soft), 1.15, 4, 'sharpen makes edges steeper'); }
    // specks of one to three pixels, at the very edge too; corners, thin lines and blocks of four stay
    {
        const W = 60, H = 40, flat = new Uint8ClampedArray(W * H * 4).fill(120), dot = (q, x, y, v) => { const o = (y * W + x) * 4; q[o] = q[o + 1] = q[o + 2] = v; }, want = {grain: 0, colour: 0, sharp: 0, dots: true}, model = {sizes: [], far: 40};
        const px = new Uint8ClampedArray(flat); for (const [x, y] of [[0, 0], [59, 39], [20, 0], [0, 17], [59, 12], [30, 39], [10, 10], [11, 10], [20, 20], [21, 21], [40, 20], [41, 20], [40, 21]]) dot(px, x, y, 255); dot(px, 50, 30, 0); dot(px, 51, 30, 255);
        ok(D.run(px, W, H, model, want).every((v, i) => v === flat[i]), 'specks of one, two and three pixels go, at the edge and in the corner as well');
        { const q = new Uint8ClampedArray(flat); for (const [x, y] of [[10, 10], [11, 10], [10, 11], [11, 11], [30, 20], [31, 20], [32, 20], [33, 21], [34, 21]]) dot(q, x, y, 255); ok(D.run(q, W, H, model, want).some((v, i) => v !== flat[i]) && D.run(q, W, H, {...model, dots: .02}, want).every((v, i) => v === flat[i]), 'where specks are many, up to six that touch go as well'); }
        const keep = new Uint8ClampedArray(flat); for (let y = 5; y < 15; y++) for (let x = 5; x < 15; x++) dot(keep, x, y, 0); for (let x = 20; x < 55; x++) dot(keep, x, 8, 0); for (let i = 0; i < 20; i++) dot(keep, 20 + i, 15 + i, 255); for (const [x, y] of [[50, 20], [51, 20], [50, 21], [51, 21]]) dot(keep, x, y, 255);
        const was = new Uint8ClampedArray(keep); ok(D.run(keep, W, H, model, want).every((v, i) => v === was[i]), 'corners, lines straight and slanted, and a block of four stay');
    }
    { const px = noisy(12), m = D.learn([{px, w, h}]), rest = k => { const r = go(px, {grain: k, colour: k, sharp: 0, dots: false}, m); let s = 0; for (let i = 0; i < r.length; i += 4) s += (r[i] - clean[i]) ** 2; return Math.sqrt(s / r.length * 4); }, [a, b, c] = [.25, .5, .75].map(rest); ok(a > b && b > c && a < 12, `less removed leaves more grain, step by step: ${[a, b, c].map(v => v.toFixed(1))}`); }
    for (const [a, b] of [[1, 1], [7, 90], [15, 400], [16, 16], [33, 47], [64, 65], [9000 / 100, 17]]) { const px = new Uint8ClampedArray(a * b * 4).map(() => rnd() * 255); let r; try { r = D.run(px, a, b, D.learn([{px: new Uint8ClampedArray(px), w: a, h: b}]), {...AS_IS, dots: true, sharp: .5}); } catch (e) { r = e; } ok(r.length === a * b * 4, `${a} x ${b} works: ${r.message || ''}`); }
    for (const [a, b] of [[4032, 3024], [3024, 4032], [12000, 300], [200, 20000], [8000, 6000]]) { const s = D.samples(a, b); ok(s.length && s.every(t => t.x >= 0 && t.y >= 0 && t.x + t.w <= a && t.y + t.h <= b) && s.reduce((n, t) => n + t.w * t.h, 0) <= 3.2e6, `pieces to measure in ${a} x ${b} lie within it`); }
    { // EXIF, both byte orders: a tag before the orientation, orientation 6
        for (const le of [true, false]) { const n = (v, k) => { const o = []; for (let i = 0; i < k; i++) o.push(v >> 8 * (le ? i : k - 1 - i) & 255); return o; }, tiff = [...(le ? [73, 73] : [77, 77]), ...n(42, 2), ...n(8, 4), ...n(2, 2), ...n(0x10f, 2), ...n(2, 2), ...n(4, 4), 65, 66, 67, 0, ...n(0x112, 2), ...n(3, 2), ...n(1, 4), ...n(6, 2), 0, 0, ...n(0, 4)];
            const app = [255, 225, 0, tiff.length + 8, 69, 120, 105, 102, 0, 0, ...tiff], j = Uint8Array.from([255, 216, 255, 224, 0, 4, 1, 1, ...app, 255, 218, 1, 2]), e = D.exifOf(j); ok(e && e.length === app.length && e[10 + 8 + 2 + 12 + 8 + (le ? 0 : 1)] === 1, `EXIF found and turned upright (${le ? 'II' : 'MM'})`);
            const out = D.withExif(Uint8Array.from([255, 216, 255, 224, 0, 4, 9, 9, 255, 218]), e); ok(out[7] === 9 && out[8] === 255 && out[9] === 225 && D.exifOf(out).length === e.length, 'and put behind the JFIF header'); }
        ok(D.exifOf(Uint8Array.from([255, 216, 255, 225, 0, 200, 69, 120])) === null && D.exifOf(new Uint8Array(3)) === null, 'a cut-off header is no harm'); }
}

async function page() {
    const {chromium} = require('playwright'), TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml'};
    const server = createServer((q, r) => { const f = join(ROOT, decodeURIComponent(q.url.split('?')[0])); if (!existsSync(f) || statSync(f).isDirectory()) return r.writeHead(404).end(); r.writeHead(200, {'content-type': TYPES[extname(f)] || 'application/octet-stream'}).end(readFileSync(f)); });
    await new Promise(go => server.listen(0, '127.0.0.1', go));
    const base = `http://127.0.0.1:${server.address().port}`, b = await chromium.launch();
    try {
        const c = await b.newContext({viewport: {width: 1100, height: 800}, acceptDownloads: true}), p = await c.newPage(), wrong = [];
        await c.route(u => u.hostname !== '127.0.0.1', r => r.abort()); p.on('pageerror', e => wrong.push(e.message));
        const done = () => p.waitForFunction(() => document.querySelector('.view').dataset.state === 'done', null, {timeout: 40000});
        const save = async () => { const [d] = await Promise.all([p.waitForEvent('download', {timeout: 40000}), p.click('#downloadButton')]); return {name: d.suggestedFilename(), data: readFileSync(await d.path())}; };
        // how near two JPEGs are, after evening out the exposure of the two shots
        const near = (a, z) => p.evaluate(async ([a, z]) => { const read = async u => { const i = new Image(); i.src = u; await i.decode(); const c = document.createElement('canvas'); c.width = i.naturalWidth; c.height = i.naturalHeight; const x = c.getContext('2d'); x.drawImage(i, 0, 0); return x.getImageData(0, 0, c.width, c.height).data; };
            const A = await read(a), Z = await read(z); let e = 0; for (let q = 0; q < 3; q++) { let n = 0, sx = 0, sy = 0, xx = 0, xy = 0; for (let i = q; i < A.length; i += 4) { n++; sx += A[i]; sy += Z[i]; xx += A[i] * A[i]; xy += A[i] * Z[i]; } const k = (n * xy - sx * sy) / (n * xx - sx * sx), d = (sy - k * sx) / n; let s = 0; for (let i = q; i < A.length; i += 4) s += (k * A[i] + d - Z[i]) ** 2; e += s / n / 3; } return 10 * Math.log10(65025 / e); }, [a, z]);
        const url = data => 'data:image/jpeg;base64,' + data.toString('base64'), at100 = url(readFileSync(join(ROOT, 'test/image_noise_reducer/iso100.jpg')));
        await p.goto(base + '/tools/image_noise_reducer.html'); await done();
        ok(/strong grain/.test(await p.textContent('#found')), 'the example is called what it is: ' + await p.textContent('#found'));
        const shot = await save(); ok(shot.name === 'wooden-horse-denoised.jpg', 'name of the saved example: ' + shot.name);
        const was = await near('/img/noise_sample.jpg', at100), is = await near(url(shot.data), at100); between(is - was, 5, 20, `ISO 6400 against ISO 100, ${was.toFixed(1)} dB before, gain`); console.log(`real photo: ${was.toFixed(1)} -> ${is.toFixed(1)} dB`);

        // a photo of one's own, with notes and turned; Save at once
        const own = await p.evaluate(async () => { const c = document.createElement('canvas'); c.width = 1500; c.height = 1100; const x = c.getContext('2d'), d = x.createImageData(1500, 1100); let s = 5; for (let i = 0; i < d.data.length; i++) { s = s * 16807 % 2147483647; d.data[i] = i % 4 === 3 ? 255 : 90 + (i / 6000 / 11) + (s / 2147483647 - .5) * 60; } x.putImageData(d, 0, 0); return (await new Promise(r => c.toBlob(b => { const f = new FileReader(); f.onload = () => r(f.result.split(',')[1]); f.readAsDataURL(b); }, 'image/jpeg', .95))); });
        const tiff = [73, 73, 42, 0, 8, 0, 0, 0, 1, 0, 0x12, 1, 3, 0, 1, 0, 0, 0, 6, 0, 0, 0, 0, 0, 0, 0], raw = Buffer.from(own, 'base64'), notes = Buffer.from([255, 225, 0, tiff.length + 8, 69, 120, 105, 102, 0, 0, ...tiff]), mine = Buffer.concat([raw.subarray(0, 2), notes, raw.subarray(2)]);
        await p.setInputFiles('#imageInput', {name: 'Party 2026.JPG', mimeType: 'image/jpeg', buffer: mine});
        await p.waitForFunction(() => /1100 × 1500/.test(document.querySelector('#found').textContent)); const early = await save();
        ok(await p.getAttribute('.view', 'data-state') === 'done', 'Save waited for the work'); ok(early.name === 'Party 2026-denoised.jpg', 'name: ' + early.name);
        const e = early.data.indexOf('Exif'); ok(e > 0 && early.data[e + 6 + 18] === 1, 'the notes of the camera are in the saved file, upright');
        const flat = await p.evaluate(async u => { const i = new Image(); i.src = u; await i.decode(); const c = document.createElement('canvas'); c.width = 1100; c.height = 1500; const x = c.getContext('2d'); x.drawImage(i, 0, 0); let worst = 0; for (const [a, b] of [[40, 40], [500, 460], [900, 1300]]) { const d = x.getImageData(a, b, 60, 60).data; let s = 0, q = 0, n = 0; for (let k = 0; k < d.length; k += 4) { s += d[k]; q += d[k] * d[k]; n++; } worst = Math.max(worst, Math.sqrt(q / n - (s / n) ** 2)); } return [i.naturalWidth, worst]; }, url(early.data)); ok(flat[0] === 1100, 'the saved photo stands upright'); between(flat[1], 0, 5, 'noise of 17 left in it, everywhere');
        await p.uncheck('#exif'); ok((await save()).data.indexOf('Exif') < 0, 'and are left out when asked');
        for (const [v, magic] of [['png', 'PNG'], ['webp', 'WEBP']]) { await p.selectOption('#formatSelect', v); const f = await save(); ok(f.name.endsWith('.' + v) && f.data.subarray(0, 16).includes(magic), `${v} is a ${v}`); }

        // sliders and back
        await p.locator('#grain').fill('0'); ok(await p.isVisible('#reset') && /none/.test(await p.textContent('#grainOut')), 'a moved slider says what it does'); await p.waitForTimeout(150); await done(); await p.click('#reset'); ok(await p.inputValue('#grain') === '100' && !await p.isVisible('#reset'), 'back to what was measured');
        // not a picture: said, and the photo stays
        await p.setInputFiles('#imageInput', {name: 'notes.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('hello')}); await p.waitForSelector('#say:visible'); ok(/notes\.jpg is not a picture/.test(await p.textContent('#say')) && /Party/.test(await p.textContent('#found')), 'a file that is no picture is named and the photo stays');
        // paste, transparent PNG
        await p.evaluate(async () => { const c = document.createElement('canvas'); c.width = 300; c.height = 200; const x = c.getContext('2d'); x.fillStyle = '#c33'; x.fillRect(0, 0, 150, 200); const f = new File([await new Promise(r => c.toBlob(r))], 'image.png', {type: 'image/png'}), d = new DataTransfer(); d.items.add(f); document.body.dispatchEvent(new ClipboardEvent('paste', {clipboardData: d, bubbles: true, cancelable: true})); });
        await p.waitForFunction(() => /300 × 200/.test(document.querySelector('#found').textContent)); await done(); ok(/Hardly any grain/.test(await p.textContent('#found')) && !await p.isVisible('#say'), 'a pasted picture opens, and a clean one is called clean'); ok(await p.inputValue('#formatSelect') === 'webp', 'a format picked by hand stays for the next photo');
        const png = await save(), clear = await p.evaluate(async u => { const i = new Image(); i.src = u; await i.decode(); const c = document.createElement('canvas'); c.width = 300; c.height = 200; const x = c.getContext('2d'); x.drawImage(i, 0, 0); return [...x.getImageData(280, 100, 1, 1).data, ...x.getImageData(20, 100, 1, 1).data]; }, 'data:image/png;base64,' + png.data.toString('base64')); ok(clear[3] === 0 && clear[7] === 255 && Math.abs(clear[4] - 204) < 3, 'its transparent half stays transparent');
        await p.reload(); await done(); await p.setInputFiles('#imageInput', {name: 'a.png', mimeType: 'image/png', buffer: await p.screenshot()}); await p.waitForFunction(() => /a\.png/.test(document.querySelector('#found').textContent)); await done(); ok(await p.inputValue('#formatSelect') === 'png', 'a PNG is saved as a PNG');
        // a tap on the whole photo looks closer at that spot
        await p.click('#zoomNow'); await p.waitForTimeout(60); { const b = await p.locator('#pic').boundingBox(); await p.mouse.click(b.x + b.width * .55, b.y + b.height * .3); } await p.waitForTimeout(60); ok(await p.isVisible('#map'), 'a tap on the whole photo looks closer');
        // the close-up comes back to where it was
        await p.reload(); await done(); await p.click('#map', {position: {x: 5, y: 5}}); await p.waitForTimeout(60); const at = () => p.evaluate(() => document.querySelector('#map i').style.cssText), a0 = await at(); await p.click('#zoomNow'); await p.waitForTimeout(60); await p.click('#zoomNow'); await p.waitForTimeout(60); ok(a0 === await at(), 'Close-up goes back to the spot one had chosen');
        // the view by keyboard
        await p.focus('#split'); await p.keyboard.press('Home'); await p.waitForTimeout(60); ok(await p.getAttribute('#split', 'aria-valuenow') === '0', 'the line moves by keyboard');
        ok(!wrong.length, 'no script error: ' + wrong.join(' | '));
    } finally { await b.close(); server.close(); }
}
if (!only.length || only.includes('core')) core();
if (!only.length || only.includes('page')) await page();
console.log(failed ? `${failed} failed, ${passed} passed` : `image noise reducer: all ${passed} passed`); process.exit(failed ? 1 : 0);
