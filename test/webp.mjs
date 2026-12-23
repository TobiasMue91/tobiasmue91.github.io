// Every page that saves WebP saves a real one in Safari too, where the browser cannot write it.
//   node test/webp.mjs                  # everything, about half a minute
//   node test/webp.mjs image_cropper    # webp.js itself and this page
//   ROOT=/other/checkout node test/webp.mjs   # the pages of another checkout, to see them before a change
//
// Safari is not here to be asked, so Chromium plays it: canvas.toBlob, toDataURL and convertToBlob are made to answer image/webp with a PNG, on the
// page and in its workers, as Safari's do (MDN's compatibility data: no version, no iPhone). Promises: (1) with webp.js they give a WebP of the right size, colours and
// transparency, close to Chromium's own in weight, many at once and each its own; (2) PNG and JPEG, and browsers that write WebP, never meet it or its 0.14 MB;
// (3) without a connection the answer is null and the reason is said; (4) each page in PAGES, driven like a visitor, hands over a file whose
// bytes and name both say WebP; (5) a page that can write image/webp loads webp.js or is in OWN with a reason.
// Needs Playwright's Chromium and the encoder: from jsDelivr, or offline after `npm i --no-save @jsquash/webp@1.5.0`. No server.
import {createServer} from 'node:http';
import {readFileSync, existsSync, statSync, readdirSync} from 'node:fs';
import {join, extname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import {resolveCdn} from './cdn_mirror.mjs';

const {chromium} = createRequire(import.meta.url)('playwright');
const HERE = fileURLToPath(new URL('..', import.meta.url)), ROOT = process.env.ROOT || HERE;
const only = process.argv.slice(2);
let failed = 0;
const ok = (yes, what) => { if (!yes) { failed++; console.log('FAIL ' + what); } else if (process.env.VERBOSE) console.log('ok   ' + what); };

const SAFARI = `(() => {
    const png = t => String(t).toLowerCase() === 'image/webp' ? 'image/png' : t;
    if (self.HTMLCanvasElement) {
        const {toBlob, toDataURL} = HTMLCanvasElement.prototype;
        HTMLCanvasElement.prototype.toBlob = function (f, t, q) { return toBlob.call(this, f, png(t), q); };
        HTMLCanvasElement.prototype.toDataURL = function (t, q) { return toDataURL.call(this, png(t), q); };
    }
    const {convertToBlob} = OffscreenCanvas.prototype;
    OffscreenCanvas.prototype.convertToBlob = function (o) { return convertToBlob.call(this, o && {...o, type: png(o.type)}); };
})();\n`;
// The same in every classic worker the page starts.
const WORKERS = `(() => {
    const Native = Worker, sim = ${JSON.stringify(SAFARI)};
    self.Worker = class extends Native { constructor(url, o) {
        super(o && o.type === 'module' ? url : URL.createObjectURL(new Blob([sim, 'importScripts(' + JSON.stringify(new URL(url, location.href).href) + ')'])), o);
    } };
})();`;

const TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.pdf': 'application/pdf'};
const server = createServer((q, r) => {
    const path = decodeURIComponent(new URL(q.url, 'http://x').pathname);
    if (path === '/bare') return r.writeHead(200, {'content-type': 'text/html'}).end('<body><script src="/webp.js"></script>');
    const f = join(ROOT, path);
    if (!f.startsWith(ROOT) || !existsSync(f) || !statSync(f).isFile()) return r.writeHead(404).end();
    r.writeHead(200, {'content-type': TYPES[extname(f)] || 'application/octet-stream'}).end(readFileSync(f));
});
await new Promise(done => server.listen(0, done));
const base = `http://localhost:${server.address().port}/`;
const browser = await chromium.launch();

async function open(path, {safari = true, offline = false} = {}) {
    const ctx = await browser.newContext({viewport: {width: 1200, height: 900}, acceptDownloads: true}), page = await ctx.newPage();
    page.encoder = 0;
    await ctx.route(u => /jsquash/.test(u.href), route => {
        page.encoder++;
        if (offline) return route.abort();
        const file = resolveCdn(route.request().url(), join(HERE, 'node_modules'));
        return file ? route.fulfill({body: readFileSync(file), headers: {'content-type': /wasm$/.test(file) ? 'application/wasm' : 'text/javascript', 'access-control-allow-origin': '*'}}) : route.continue();
    });
    if (safari) await page.addInitScript(SAFARI + WORKERS);
    page.setDefaultTimeout(15000);
    page.on('dialog', d => d.accept());
    await page.goto(base + path, {waitUntil: 'domcontentloaded', timeout: 20000});
    page.done = () => ctx.close();
    return page;
}
const kind = b => b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP' ? 'webp' : b[0] === 0x89 ? 'png' : b[0] === 0xff ? 'jpg' : b.toString('latin1', 0, 2) === 'PK' ? 'zip' : 'something else';

// 320 x 200: a clear left edge, then red, green and a soft gradient.
const maker = await open('bare', {safari: false});
const photo = {name: 'my photo.png', mimeType: 'image/png', buffer: Buffer.from(await maker.evaluate(() => {
    const c = document.createElement('canvas'), x = c.getContext('2d');
    c.width = 320; c.height = 200;
    x.fillStyle = '#e02020'; x.fillRect(40, 0, 100, 200);
    x.fillStyle = '#20a040'; x.fillRect(140, 0, 80, 200);
    const g = x.createLinearGradient(220, 0, 320, 200); g.addColorStop(0, '#fff'); g.addColorStop(1, '#014');
    x.fillStyle = g; x.fillRect(220, 0, 100, 200);
    return c.toDataURL().split(',')[1];
}), 'base64')};
const film = async () => ({name: 'clip.webm', mimeType: 'video/webm', buffer: Buffer.from(await maker.evaluate(async () => {
    const c = document.createElement('canvas'), x = c.getContext('2d'), chunks = [];
    c.width = 320; c.height = 180;
    const r = new MediaRecorder(c.captureStream(20), {mimeType: 'video/webm;codecs=vp8'});
    r.ondataavailable = e => chunks.push(e.data);
    r.start();
    for (let i = 0; i < 24; i++) { x.fillStyle = `hsl(${i * 12},80%,50%)`; x.fillRect(0, 0, 320, 180); await new Promise(f => setTimeout(f, 50)); }
    await new Promise(f => { r.onstop = f; r.stop(); });
    return btoa(String.fromCharCode(...new Uint8Array(await new Blob(chunks).arrayBuffer())));
}), 'base64')});

// ---------- webp.js itself ----------
async function itself() {
    let p = await open('bare');
    const draw = `window.pic = (n = 0, C = () => document.createElement('canvas')) => { const c = C(), x = c.getContext('2d'); c.width = 300 + n; c.height = 200;
        x.fillStyle = 'rgb(200,' + n * 20 + ',30)'; x.fillRect(50, 0, 300, 200); return c; };
        window.blobOf = (c, t, q) => new Promise(f => c.toBlob(f, t, q));
        window.look = async b => { const i = await createImageBitmap(b), x = new OffscreenCanvas(i.width, i.height).getContext('2d'); x.drawImage(i, 0, 0); return {type: b.type, size: b.size, w: i.width, clear: x.getImageData(10, 100, 1, 1).data[3], at: [...x.getImageData(200, 100, 1, 1).data]}; };`;
    await p.evaluate(draw);
    const plain = await p.evaluate(async () => [(await blobOf(pic())).type, (await blobOf(pic(), 'image/jpeg', .5)).type, webpAdded, webpWorker.length > 0]);
    ok(String(plain) === 'image/png,image/jpeg,true,true' && !p.encoder, 'PNG and JPEG go past it: ' + plain);
    const near = (a, b) => a.every((v, i) => Math.abs(v - b[i]) < 6);
    const many = await p.evaluate(async () => {
        const c = pic(9), last = blobOf(c, 'IMAGE/WEBP', .8);
        c.getContext('2d').clearRect(0, 0, 999, 999);       // drawn on at once: the picture asked for was the one before
        return [...await Promise.all([0, 1, 2, 3].map(async n => look(await blobOf(pic(n), 'image/webp', .8)))), await look(await last)];
    });
    ok(many.every((r, i) => { const n = [0, 1, 2, 3, 9][i]; return r.type === 'image/webp' && r.w === 300 + n && r.clear === 0 && near(r.at, [200, n * 20, 30, 255]); }), 'several at once, each its own: ' + JSON.stringify(many));
    ok(p.encoder === 2, 'the encoder is fetched once: ' + p.encoder);
    const more = await p.evaluate(async () => {
        const gl = document.createElement('canvas'), g = gl.getContext('webgl', {preserveDrawingBuffer: true}); gl.width = 300; gl.height = 200;
        if (g) { g.clearColor(0, 0, 1, 1); g.clear(g.COLOR_BUFFER_BIT); }
        const none = document.createElement('canvas'), wide = document.createElement('canvas'); none.width = 0; wide.width = 17000; wide.height = 2;
        return {gl: g ? await look(await blobOf(gl, 'image/webp')) : 'none', none: await blobOf(none, 'image/webp'), wide: await blobOf(wide, 'image/webp'),
            off: await look(await pic(0, () => new OffscreenCanvas(1, 1)).convertToBlob({type: 'image/webp', quality: .8})), exact: await look(await blobOf(pic(3), 'image/webp', 1)),
            small: (await blobOf(pic(), 'image/webp', 0)).size, url: pic().toDataURL('image/webp').slice(0, 14)};
    });
    ok(more.gl === 'none' || near(more.gl.at, [0, 0, 255, 255]), 'a WebGL canvas: ' + JSON.stringify(more.gl));
    ok(more.none === null && more.wide === null, 'no pixels, or a side over 16383: null');
    ok(more.off.type === 'image/webp' && String(more.exact.at) === '200,60,30,255', 'an OffscreenCanvas; quality 1 is lossless: ' + JSON.stringify(more));
    const inWorker = await p.evaluate(() => new Promise((yes, no) => {
        const w = new Worker(URL.createObjectURL(new Blob([webpWorker, `onmessage = async () => { const c = new OffscreenCanvas(64, 64), x = c.getContext('2d'); x.fillStyle = '#08f'; x.fillRect(0, 0, 64, 64); postMessage(await c.convertToBlob({type: 'image/webp'})); }`])));
        w.onmessage = e => yes(e.data.type); w.onerror = e => no(e.message); w.postMessage(0);
    }));
    ok(inWorker === 'image/webp', "a page's own worker: " + inWorker);
    // Against Chromium's own encoder, on a picture with noise and shapes.
    const busy = `(async q => { const c = document.createElement('canvas'), x = c.getContext('2d'); c.width = 900; c.height = 600; let s = 5; const r = () => (s = s * 16807 % 2147483647) / 2147483647;
        for (let i = 0; i < 900; i++) { x.fillStyle = 'hsla(' + r() * 360 + ',60%,' + r() * 90 + '%,.6)'; x.fillRect(r() * 900, r() * 600, r() * 160, r() * 90); }
        return (await new Promise(f => c.toBlob(f, 'image/webp', q))).size; })`;
    const [a75, a92] = [await p.evaluate(busy + '(.75)'), await p.evaluate(busy + '(.92)')];
    await p.done();
    p = await open('bare', {safari: false});
    const [b75, b92] = [await p.evaluate(busy + '(.75)'), await p.evaluate(busy + '(.92)')];
    ok(Math.abs(a75 / b75 - 1) < .06 && Math.abs(a92 / b92 - 1) < .06, `weight against Chromium's own: ${a75}/${b75}, ${a92}/${b92}`);
    ok(await p.evaluate(() => !webpAdded && webpWorker === '' && /native code/.test(HTMLCanvasElement.prototype.toBlob)) && !p.encoder, 'a browser that writes WebP is left alone');
    await p.done();

    p = await open('bare', {offline: true});
    await p.evaluate(draw);
    ok(await p.evaluate(async () => await blobOf(pic(), 'image/webp') === null && /internet connection/.test(document.querySelector('[role=status]').textContent)), 'offline: null, and the reason is said');
    ok(await p.evaluate(async () => (await blobOf(pic(), 'image/png')).type) === 'image/png', 'offline: PNG still works');
    await p.done();

    // An encoder that breaks (here: no memory to be had) says so in words of ours, and the next picture works.
    p = await open('bare');
    await p.evaluate(draw);
    const broken = await p.evaluate(() => new Promise(f => {
        const src = webpWorker + `const real = WebAssembly.Instance; let bad = true;
            WebAssembly.Instance = function (m, i) { if (bad) { bad = false; throw new RangeError('Aborted(). Build with -sASSERTIONS'); } return new real(m, i); };
            onmessage = async () => { const out = []; for (let n = 0; n < 2; n++) { const c = new OffscreenCanvas(9, 9); c.getContext('2d'); out.push(await c.convertToBlob({type: 'image/webp'}).then(b => b.type, e => e.message)); } postMessage(out); }`;
        const w = new Worker(URL.createObjectURL(new Blob([src]))); w.onmessage = e => f(e.data); w.postMessage(0);
    }));
    ok(/too large for this device/.test(broken[0]) && broken[1] === 'image/webp', 'a broken encoder: ' + broken);
    await p.done();
}

// ---------- the pages ----------
const put = (p, sel, f = photo) => p.locator(sel).first().setInputFiles([f]);
const PAGES = {
    image_compressor: async p => { await put(p, 'input[type=file]'); await p.selectOption('#format', 'image/webp'); return async () => { await p.waitForFunction(() => !document.getElementById('save').disabled); await p.waitForTimeout(600); await p.click('#save'); }; },
    image_cropper: async p => { await put(p, 'input[type=file]'); await p.click('#saveOpts summary'); await p.selectOption('#fmt', 'image/webp'); await p.waitForTimeout(1500); return () => p.click('#dl'); },
    image_resizer: async p => { await put(p, 'input[type=file]'); await p.click('[data-fmt=webp]'); await p.waitForTimeout(1500); return () => p.click('#dl'); },
    image_splitter: async p => { await put(p, 'input[type=file]'); await p.locator('select:has(option[value=webp])').evaluate(s => { for (let d = s; d; d = d.parentElement) if (d.tagName === 'DETAILS') d.open = true; s.value = 'webp'; s.dispatchEvent(new Event('input', {bubbles: true})); s.dispatchEvent(new Event('change', {bubbles: true})); }); await p.waitForTimeout(300); return () => p.click('#zip'); },
    image_placeholder_generator: async p => { await p.locator('#fmt >> text=WebP').click(); await p.waitForTimeout(1200); return () => p.click('#dl'); },
    photo_filter_editor: async p => { await put(p, 'input[type=file]'); await p.waitForTimeout(600); await p.locator('#saveAs').evaluate(s => { s.value = [...s.options].find(o => /^webp/.test(o.value)).value; s.dispatchEvent(new Event('change', {bubbles: true})); }); return () => p.click('#download'); },
    pixelate: async p => { await put(p, 'input[type=file]'); await p.locator('select:has(option[value=webp])').evaluate(s => { s.value = 'webp'; s.dispatchEvent(new Event('input', {bubbles: true})); s.dispatchEvent(new Event('change', {bubbles: true})); }); await p.waitForTimeout(1200); return () => p.click('#download'); },
    image_editor: async p => { await put(p, 'input[type=file]'); await p.waitForTimeout(600); await p.click('#btnExport'); await p.click('#expFmt [data-fmt=webp]'); return () => p.click('#expGo'); },
    image_noise_reducer: async p => { await put(p, 'input[type=file]'); await p.waitForTimeout(600); await p.locator('#formatSelect').evaluate(s => { s.value = 'webp'; }); return () => p.locator('#downloadButton').evaluate(b => { b.disabled = false; b.click(); }); },
    video_frame_extractor: async (p, clip) => { await put(p, 'input[type=file]', clip); await p.locator('input[name=fmt][value=webp]').evaluate(r => r.click()); await p.waitForTimeout(1000); return () => p.click('#save'); },
    video_thumbnail_extractor: async (p, clip) => { await put(p, 'input[type=file]', clip); await p.selectOption('#format', 'webp'); await p.waitForTimeout(500); await p.click('#btnCapture'); const b = p.locator('[title*=ownload], .thumb-card button').first(); await b.waitFor({state: 'attached'}); return () => b.evaluate(x => x.click()); },
    pdf_to_image_converter: async p => { await p.waitForTimeout(1500); if (!await p.locator('#webpOpt').count()) throw new Error('no WebP choice'); await p.click('#webpOpt'); await p.waitForTimeout(1500); return () => p.click('#dlBtn'); },
    everything_converter: async p => { await put(p, 'input[type=file]'); await p.waitForTimeout(800); await p.evaluate(() => { inputFiles[0].targetMime = 'image/webp'; }); await p.click('#convertBtn'); await p.locator('.btn-download').first().waitFor(); return () => p.locator('.btn-download').first().click(); },
};
// Offered by these too, but not driven here; image_background_remover needs its 40 MB model for a cutout and then saves through the page's canvas.toBlob.
const OWN = {image_converter: 'fetches libwebp itself', metadata_cleaner: 'cuts pieces out of the file, encodes nothing'};

async function onPage(id, clip) {
    const p = await open(`tools/${id}.html`);
    try {
        const press = await PAGES[id](p, clip), wait = p.waitForEvent('download');
        wait.catch(() => {});
        await press();
        const d = await wait, name = d.suggestedFilename();
        let b = readFileSync(await d.path()), k = kind(b);
        if (k === 'zip') { const at = b.indexOf('RIFF'), png = b.indexOf(Buffer.from([0x89, 0x50, 0x4e, 0x47])); k = at >= 0 && png < 0 ? 'webp' : png >= 0 ? 'png inside a zip' : 'unknown'; }
        ok(k === 'webp' && /\.(webp|zip)$/.test(name), `${id}: ${name} is ${k}, ${b.length} bytes`);
    } catch (x) { ok(false, `${id}: ${x.message.split('\n')[0]}`); } finally { await p.done(); }
}
if (existsSync(join(ROOT, 'webp.js'))) await itself();
const WRITES = /to(Blob|DataURL)|convertToBlob/, NAMES = /data-f(orma|m)t="(image\/)?webp"|value="(image\/)?webp"|\bwebp: *\{mime|: *'image\/webp'|outputs: \[[^\]]*'image\/webp'/;
for (const f of readdirSync(join(ROOT, 'tools'))) {
    const src = f.endsWith('.html') && readFileSync(join(ROOT, 'tools', f), 'utf8'), id = f.slice(0, -5);
    if (!src || !WRITES.test(src) || !NAMES.test(src) || /<script src="\.\.\/webp\.js"><\/script>/.test(src)) continue;
    if (!OWN[id]) ok(false, `${id} can save WebP but not from an iPhone: load webp.js, or name the reason in OWN`);
}
const clip = await film(), queue = Object.keys(PAGES).filter(id => !only.length || only.includes(id));
await maker.done();
await Promise.all([1, 2, 3].map(async () => { while (queue.length) await onPage(queue.shift(), clip); }));
await browser.close();
server.close();
console.log(failed ? `${failed} failed` : 'webp: all passed');
process.exitCode = failed ? 1 : 0;
