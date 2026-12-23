// tools/image_converter.html: the DOM-free <script id="core"> in Node's vm, then the page itself in Chromium.
//   node test/image_converter.mjs          # everything, about 20 s
//   node test/image_converter.mjs core     # no browser
//
// Promises: (1) a file is judged by its bytes, not its name; sizes, limits and edge lengths are read as people write them;
// (2) no two results of a batch share a name, and the ZIP opens (read back by Python's zipfile); (3) under a limit the best
// quality that fits is found, and "does not fit" is said; (4) what is saved really is the format its name says - also where
// canvas.toBlob hands back a PNG for WEBP, as Safari does (played here by a patched toBlob; libwebp then comes from jsDelivr,
// or offline after `npm i --no-save @jsquash/webp@1.4.0`); (5) no size limit, one broken file does not stop the others,
// nothing is sent anywhere. Not promised: Safari itself, which is not here to be asked. HEIC: test/heic.mjs.
import {createServer} from 'node:http';
import {readFileSync, existsSync, statSync, writeFileSync, mkdtempSync, rmSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join, extname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import vm from 'node:vm';
import {resolveCdn} from './cdn_mirror.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const html = readFileSync(join(ROOT, 'tools/image_converter.html'), 'utf8');
const box = vm.createContext({TextEncoder});
vm.runInContext(/<script id="core">([\s\S]*?)<\/script>/.exec(html)[1], box);
const C = box.ImageCore;
let failed = 0, n = 0;
const ok = (yes, what) => { n++; if (!yes) { failed++; console.log('FAIL ' + what); } };
const eq = (got, want, what) => ok(JSON.stringify(got) === JSON.stringify(want), `${what}: ${JSON.stringify(got)}, not ${JSON.stringify(want)}`);
const tmp = mkdtempSync(join(tmpdir(), 'ic-'));

async function core() {
    const B = (...p) => vm.runInContext('Uint8Array', box).from(Buffer.concat(p.map(x => typeof x === 'string' ? Buffer.from(x, 'latin1') : Buffer.from(x))));
    for (const [b, want] of [[B([255, 216, 255, 224]), 'jpg'], [B([137], 'PNG\r\n'), 'png'], [B('GIF89a'), 'gif'], [B('RIFF', [1, 0, 0, 0], 'WEBPVP8 '), 'webp'], [B('BM', [9, 9]), 'bmp'], [B('%PDF-1.7'), 'pdf'],
        [B([0, 0, 0, 28], 'ftypheic', [0, 0, 0, 0], 'mif1heic'), 'heic'], [B([0, 0, 0, 28], 'ftypmif1', [0, 0, 0, 0], 'mif1avif'), 'avif'], [B([0, 0, 0, 28], 'ftypisom', [0, 0, 0, 0], 'isomavc1'), 'video'],
        [B('<?xml version="1.0"?><!-- x --><svg>'), 'svg'], [B(Buffer.from('\ufeff<svg width="1"/>', 'utf16le')), 'svg'], [B('hello'), ''], [B(''), '']]) eq(C.sniff(b), want, 'sniff');
    const frame = [0x2c, 0, 0, 0, 0, 1, 0, 1, 0, 0, 2, 2, 0x44, 1, 0], gif = [...Buffer.from('GIF89a'), 1, 0, 1, 0, 0x80, 0, 0, 0, 0, 0, 255, 255, 255], gce = [0x21, 0xf9, 4, 0, 0, 0, 0, 0];
    eq([C.animated(B(gif, gce, frame, [0x3b]), 'gif'), C.animated(B(gif, gce, frame, gce, frame, [0x3b]), 'gif'), C.animated(B(gif, [0x2c]), 'gif')], [false, true, false], 'moving GIF');
    eq([C.animated(B('RIFF', [0, 0, 0, 0], 'WEBPVP8X', [10, 0, 0, 0, 2]), 'webp'), C.animated(B('RIFF', [0, 0, 0, 0], 'WEBPVP8X', [10, 0, 0, 0, 16]), 'webp')], [true, false], 'moving WEBP');

    eq([0, 999, 1000, 1540, 99960, 999499, 999500, 1234567, 20e6].map(C.bytes), ['0 B', '999 B', '1 KB', '1.5 KB', '100 KB', '999 KB', '1.0 MB', '1.2 MB', '20.0 MB'], 'bytes');
    for (const [s, want] of [['500 KB', 5e5], ['0,5 MB', 5e5], ['1.5mb', 15e5], ['200', 2e5], [' 200k ', 2e5], ['2 MiB', 2e6], ['', null], ['0', null], ['-5 KB', null], ['1 2', null], ['abc', null], ['500 B', null]]) eq(C.parseLimit(s), want, `limit "${s}"`);
    for (const [s, want] of [['', 0], ['1920', 1920], ['1920 px', 1920], ['1.920', 1920], ['1,920', 1920], ['0', null], ['-3', null], ['12.5', null], ['99999', null], ['x', null]]) eq(C.parseEdge(s), want, `edge "${s}"`);

    eq(C.plan(4032, 3024, {edge: 1920}), {w: 1920, h: 1440, cut: false}, 'shrink');
    eq(C.plan(800, 600, {edge: 1920}), {w: 800, h: 600, cut: false}, 'a photo never grows');
    eq(C.plan(24, 24, {edge: 1024, vector: true}), {w: 1024, h: 1024, cut: false}, 'a drawing does');
    eq(C.plan(5000, 2, {edge: 400}), {w: 400, h: 1, cut: false}, 'never 0 px');
    const wide = C.plan(20000, 1000, {maxEdge: 16383}), big = C.plan(8064, 6048, {maxArea: 16777216});
    ok(wide.w <= 16383 && wide.w > 16380 && wide.cut, 'WEBP side limit ' + JSON.stringify(wide));
    ok(big.w * big.h <= 16777216 && big.w * big.h > 16.6e6 && big.cut, 'area limit ' + JSON.stringify(big));

    eq(C.names(['logo.png', 'logo.jpg', 'LOGO.gif', 'a.b.HEIC', 'photo', '.png', 'logo (2).png', 'v1.2'], 'webp'), ['logo.webp', 'logo (2).webp', 'LOGO (3).webp', 'a.b.webp', 'photo.webp', 'picture.webp', 'logo (2) (2).webp', 'v1.2.webp'], 'names');
    let calls = 0;
    const enc = f => q => { calls++; return {size: f(q), q}; };
    for (const [limit, f] of [[5000, q => q * 100], [777, q => q * q], [100000, q => 1000 + q ** 3 / 8]]) {
        calls = 0;
        const r = await C.under(limit, enc(f));
        const best = Math.max(...Array.from({length: 95}, (_, i) => i + 1).filter(q => f(q) <= limit));
        ok(r.fits && r.out.size <= limit && (r.q === best || r.out.size >= limit * .97) && r.out.q === r.q && calls <= 9, `limit ${limit}: q ${r.q}, best ${best}, ${calls} tries`);
    }
    eq((await C.under(50, enc(q => q * 100))).fits, false, 'a limit out of reach is said');

    const s = a => { const r = C.svgSize(a); return [Math.round(r.w), Math.round(r.h), r.box]; };
    eq(s('<svg width="10mm" height="1in">'), [38, 96, false], 'svg units');
    eq(s('<?xml?><svg viewBox="0 0 24 12">'), [24, 12, true], 'svg viewBox');
    eq(s("<svg width='100%' height='100%' viewBox='0,0,40,20'>"), [40, 20, true], 'svg percent');
    eq(s('<svg width="100" viewBox="0 0 40 20">'), [100, 50, true], 'svg one side');
    eq(s('<svg>'), [300, 150, false], 'svg nothing');
    eq(C.svgAt('<svg width="10" height="20" stroke-width="3"><rect width="5"/></svg>', 100, 200), '<svg width="100" height="200" viewBox="0 0 10 20" xmlns="http://www.w3.org/2000/svg" stroke-width="3"><rect width="5"/></svg>', 'svg at a size');

    const zip = join(tmp, 'a.zip');
    writeFileSync(zip, Buffer.concat(C.zip([{name: 'Zoë 😀.jpg', data: B('one')}, {name: 'b.png', data: B([0, 255, 128])}], new Date(2026, 1, 28, 13, 5, 8)).map(p => Buffer.from(p))));
    eq(JSON.parse(execFileSync('python3', ['-c', 'import zipfile,sys,json;z=zipfile.ZipFile(sys.argv[1]);assert z.testzip() is None;print(json.dumps([[i.filename,list(z.read(i)),list(i.date_time)] for i in z.infolist()]))', zip])), [['Zoë 😀.jpg', [111, 110, 101], [2026, 2, 28, 13, 5, 8]], ['b.png', [0, 255, 128], [2026, 2, 28, 13, 5, 8]]], 'zip');
}

async function page() {
    const {chromium, devices} = createRequire(import.meta.url)('playwright');
    const TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.webp': 'image/webp'};
    const server = createServer((q, r) => {
        const f = join(ROOT, decodeURIComponent(new URL(q.url, 'http://x').pathname));
        if (!f.startsWith(ROOT) || !existsSync(f) || !statSync(f).isFile()) return r.writeHead(404).end();
        r.writeHead(200, {'content-type': TYPES[extname(f)] || 'application/octet-stream'}).end(readFileSync(f));
    });
    await new Promise(d => server.listen(0, d));
    const base = `http://localhost:${server.address().port}/`, browser = await chromium.launch();

    const open = async (name, run, {safari, offline, phone} = {}) => {
        const ctx = await browser.newContext(phone ? devices['iPhone 13'] : {viewport: {width: 1200, height: 850}}), p = await ctx.newPage(), bad = [];
        p.setDefaultTimeout(20000);
        p.cdn = 0;
        p.on('pageerror', e => bad.push(e.message));
        p.on('request', r => { if (r.method() !== 'GET') bad.push('sent something: ' + r.url()); });
        await ctx.route(u => /^http/.test(u.href) && !u.href.startsWith(base), r => {
            p.cdn++;
            const file = resolveCdn(r.request().url(), join(ROOT, 'node_modules'));
            if (offline) return r.abort();
            return file ? r.fulfill({body: readFileSync(file), headers: {'access-control-allow-origin': '*'}}) : r.continue();
        });
        if (safari) await p.addInitScript(() => { const t = HTMLCanvasElement.prototype.toBlob; HTMLCanvasElement.prototype.toBlob = function (cb, type, q) { return t.call(this, cb, type === 'image/webp' ? 'image/png' : type, q); }; });
        try {
            await p.addInitScript(() => {
                window.pic = async (w, h, name, type = 'image/png', {clear, noise} = {}) => {
                    const c = document.createElement('canvas'), x = c.getContext('2d');
                    c.width = w; c.height = h;
                    if (!clear) { x.fillStyle = '#c04020'; x.fillRect(0, 0, w, h); x.fillStyle = '#2040c0'; x.fillRect(0, h / 2, w, h / 2); } else { x.fillStyle = '#0a0'; x.fillRect(0, 0, w / 2, h); }
                    if (noise) { let s = 7; const d = x.getImageData(0, 0, w, h); for (let i = 0; i < d.data.length; i++) if (i % 4 < 3) d.data[i] = (s = s * 16807 % 2147483647) & 255; x.putImageData(d, 0, 0); }
                    return new File([await new Promise(r => c.toBlob(r, type, .95))], name, {type});
                };
                window.give = (...f) => { const t = new DataTransfer(); f.forEach(x => t.items.add(x)); document.body.dispatchEvent(new DragEvent('drop', {bubbles: true, cancelable: true, dataTransfer: t})); };
            });
            await p.goto(base + 'tools/image_converter.html');
            await run(p);
        } catch (e) { bad.push(e.message.split('\n')[0]); }
        ok(!bad.length, `${name}: ${bad.join(' | ')}`);
        await ctx.close();
    };
    const done = (p, k) => p.waitForFunction(k => list.children.length === k && !/Converting/.test(list.innerText + sum.innerText) && !list.querySelector('.stale') && !/^Example/.test(count.innerText), k);
    const saved = async (p, button = '#go') => { const [d] = await Promise.all([p.waitForEvent('download'), p.click(button)]); return {name: d.suggestedFilename(), data: readFileSync(await d.path())}; };
    const kind = b => C.sniff(vm.runInContext('Uint8Array', box).from(b));
    const file = (name, text) => ({name, mimeType: '', buffer: Buffer.from(text)});
    const pixels = (p, b) => p.evaluate(async b64 => { const i = await createImageBitmap(await (await fetch('data:;base64,' + b64)).blob()), c = new OffscreenCanvas(i.width, i.height).getContext('2d'); c.drawImage(i, 0, 0); return {w: i.width, h: i.height, first: [...c.getImageData(1, 1, 1, 1).data], last: [...c.getImageData(i.width - 2, i.height - 2, 1, 1).data]}; }, b.toString('base64'));
    const near = (a, b) => b.every((v, i) => Math.abs(v - a[i]) < 9);

    await Promise.all([
        open('batch', async p => {
            await p.waitForFunction(() => /evening[^]*smaller/.test(list.innerText));
            let r;
            ok(await p.isHidden('#bar'), 'nothing to save before a picture is chosen');
            await p.evaluate(async () => give(await pic(100, 80, 'logo.png', 'image/png', {clear: 1}), await pic(200, 80, 'logo.jpg', 'image/jpeg'), new File(['nope'], 'broken.png', {type: 'image/png'}), new File(['%PDF-1.4'], 'doc.pdf'), new File([], 'nothing.jpg')));
            await done(p, 5);
            const t = await p.innerText('#list');
            ok(/not a picture/.test(t) && /This is a PDF[^]*PDF to Image/.test(t) && /empty/.test(t), 'what cannot be converted says why');
            ok(await p.getAttribute('[data-to=jpg]', 'aria-pressed') === 'true', 'the circled format is the one used');
            eq(await p.innerText('#count'), '2 pictures, 3 not converted', 'the count');
            await p.click('[data-to=webp]');
            await done(p, 5);
            r = await saved(p);
            const zip = join(tmp, 'b.zip');
            writeFileSync(zip, r.data);
            const names = JSON.parse(execFileSync('python3', ['-c', 'import zipfile,sys,json;z=zipfile.ZipFile(sys.argv[1]);assert z.testzip() is None;print(json.dumps([[i.filename,z.read(i)[8:12].decode()] for i in z.infolist()]))', zip]));
            eq(names, [['logo.webp', 'WEBP'], ['logo (2).webp', 'WEBP']], 'same names');
            await p.click('[data-to=jpg]');
            await done(p, 5);
            ok(await p.isVisible('#fill'), 'JPG asks what goes behind see-through parts');
            r = await saved(p, '#list li:nth-child(1) .save');
            ok(r.name === 'logo.jpg' && near((await pixels(p, r.data)).last, [255, 255, 255]), 'white behind it');
            await p.fill('#fill', '#0000ff');
            await p.waitForTimeout(350);
            await done(p, 5);
            ok(near((await pixels(p, (await saved(p, '#list li:nth-child(1) .save')).data)).last, [0, 0, 255]), 'or the chosen colour');
            await p.click('#clear');
            ok(await p.locator('#list li').count() === 0 && await p.isDisabled('#go'), 'remove all');
            await p.click('#say button');
            await done(p, 5);
            await p.click('[aria-label="Compare logo.png before and after"]');
            await p.waitForFunction(() => imB.complete);
            ok(await p.evaluate(() => cmp.open && imB.naturalWidth === 100 && pair.clientWidth > 100), 'compare opens');
            await p.click('#zoom'); await p.waitForTimeout(50);
            eq(await p.evaluate(() => pair.clientWidth), 100, 'real size');
        }),
        open('limits and sizes', async p => {
            await p.evaluate(async () => give(await pic(1000, 750, 'noise.png', 'image/png', {noise: 1})));
            await done(p, 1);
            await p.click('[data-to=webp]'); await p.click('[data-mode=limit]');
            await p.fill('#limit', '0,2 MB');
            await p.waitForTimeout(600); await done(p, 1);
            let r = await saved(p);
            ok(kind(r.data) === 'webp' && r.data.length <= 2e5 && r.data.length > 1.2e5, 'under 0,2 MB: ' + r.data.length);
            await p.click('#limit'); await p.keyboard.type('0,3 MB'); await p.keyboard.press('Tab');
            eq(await p.inputValue('#limit'), '300 KB', 'typing replaces what was there, from the first character');
            await p.fill('#limit', '2 KB');
            await p.waitForTimeout(600); await done(p, 1);
            ok(/Smallest this gets/.test(await p.innerText('#list')), 'a limit out of reach is said');
            await p.fill('#limit', 'tiny');
            ok(await p.getAttribute('#limit', 'aria-invalid') === 'true' && /500 KB or 2 MB/.test(await p.innerText('#limitHelp')), 'nonsense gets help');
            ok(await p.isDisabled('#go'), 'and cannot be saved with the old limit');
            await p.click('[data-to=png]'); await p.fill('#edge', '300 px');
            await p.waitForTimeout(600); await done(p, 1);
            r = await saved(p);
            const i = await pixels(p, r.data);
            eq([r.name, kind(r.data), i.w, i.h], ['noise.png', 'png', 300, 225], 'longest side');
            await p.reload();
            ok(await p.getAttribute('[data-to=png]', 'aria-pressed') === 'true' && await p.inputValue('#edge') === '300', 'the settings come back');
            await p.evaluate(async () => give(await pic(1000, 750, 'noise.png', 'image/png', {noise: 1})));
            await done(p, 1);
            ok(/at most 300 px/.test(await p.innerText('#sum')), 'and are named beside Save');
            await p.click('[data-to=webp]'); await done(p, 1);
            const tall = await p.evaluate(async () => { const h = [], o = new MutationObserver(() => h.push(list.offsetHeight)); o.observe(list, {childList: true, subtree: true}); quality.value = 30; document.querySelector('[data-mode=quality]').click(); quality.dispatchEvent(new Event('input')); await new Promise(r => setTimeout(r, 900)); return [...new Set(h)]; });
            eq(tall.length, 1, 'rows keep their height while converting again');
        }),
        open('drawings, odd names, the same file again', async p => {
            const svg = {...file('icon.svg', '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><rect width="12" height="24" fill="#f00"/></svg>'), mimeType: 'image/svg+xml'};
            await p.setInputFiles('#fileInput', [svg]);
            await done(p, 1);
            await p.click('[data-to=png]'); await done(p, 1);
            await p.fill('#edge', '1024');
            await p.waitForTimeout(600); await done(p, 1);
            const i = await p.evaluate(async b => { const m = await createImageBitmap(await (await fetch('data:;base64,' + b)).blob()), c = new OffscreenCanvas(m.width, m.height).getContext('2d'); c.drawImage(m, 0, 0); return [m.width, m.height, ...[509, 514].map(x => c.getImageData(x, 500, 1, 1).data[3])]; }, (await saved(p)).data.toString('base64'));
            eq(i, [1024, 1024, 255, 0], 'an SVG grows and stays sharp');
            await p.click('.x');
            await p.setInputFiles('#fileInput', [svg]);
            await done(p, 1);
            const wrong = await p.evaluate(async () => { const f = await pic(60, 40, 'x', 'image/webp'); return [...new Uint8Array(await f.arrayBuffer())]; });
            await p.setInputFiles('#fileInput', [{name: 'really-webp.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(wrong)}]);
            await done(p, 2);
            ok(/really-webp\s*\.png\s+(×\s+)?WEBP/.test(await p.innerText('#list')), 'judged by its bytes');
        }),
        open('a photo over the old 10 MB', async p => {
            const size = await p.evaluate(async () => { const f = await pic(3000, 2200, 'camera.png', 'image/png', {noise: 1}); give(f); return f.size; });
            await done(p, 1);
            const r = await saved(p);
            ok(size > 10485760 && r.name === 'camera.jpg' && kind(r.data) === 'jpg', `${size} bytes in, ${r.name}`);
        }),
        open('Safari', async p => {
            await p.evaluate(async () => give(await pic(640, 480, 'photo.jpg', 'image/jpeg', {noise: 1}), await pic(90, 60, 'clear.png', 'image/png', {clear: 1})));
            await done(p, 2);
            await p.click('[data-to=webp]'); await done(p, 2);
            const r = await saved(p, '#list li:nth-child(1) .save'), c = await saved(p, '#list li:nth-child(2) .save'), i = await pixels(p, c.data);
            ok(r.name === 'photo.webp' && kind(r.data) === 'webp' && kind(c.data) === 'webp', `WEBP is WEBP: ${r.name} holds ${kind(r.data)}`);
            ok(i.w === 90 && near(i.first, [0, 170, 0, 255]) && i.last[3] === 0, 'colours and transparency survive ' + JSON.stringify(i));
        }, {safari: true, phone: true}),
        open('Safari without a connection', async p => {
            await p.evaluate(async () => give(await pic(64, 48, 'photo.jpg', 'image/jpeg')));
            await p.click('[data-to=webp]');
            await done(p, 1);
            ok(/internet connection once/.test(await p.innerText('#list')) && await p.isDisabled('#go'), 'no false WEBP');
            await p.click('[data-to=png]'); await done(p, 1);
            ok(kind((await saved(p)).data) === 'png', 'PNG works offline');
        }, {safari: true, offline: true}),
        open('Chromium asks nobody', async p => {
            await p.click('[data-to=webp]');
            await p.waitForFunction(() => /evening[^]*smaller/.test(list.innerText));
            eq(p.cdn, 0, 'requests to other sites');
        }),
    ]);
    await browser.close();
    server.close();
}
await core();
if (process.argv[2] !== 'core') await page();
rmSync(tmp, {recursive: true});
console.log(failed ? `${failed} of ${n} failed` : `image_converter: all ${n} passed`);
process.exit(failed ? 1 : 0);
