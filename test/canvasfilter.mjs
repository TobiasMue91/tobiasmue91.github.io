// What a page draws through ctx.filter looks in Safari as it does elsewhere: brightness in the Photo Editor, soft shadows in games.
//   node test/canvasfilter.mjs                  # everything, about 15 seconds
//   node test/canvasfilter.mjs image_editor     # canvasfilter.js itself and this page
//   ROOT=/other/checkout node test/canvasfilter.mjs   # the pages of another checkout, to see them before a change
//
// Safari has no ctx.filter (caniuse: none up to iOS 26.5; WebKitGTK 2.52 asked itself), so it is taken out of Chromium, and canvasfilter.js put in its place.
// Promises: (1) for 16 filters on a picture, straight and turned, and 5 on paths, rectangles, text, gradients, under a clip, a blend mode, a shadow of the
// page's own and at the edge, the result is Chromium's own within a few levels of 255; (2) the filter goes along with save(), restore() and a new size, a filter that
// makes no sense is ignored, and the page can go on with its path; (3) a browser that has ctx.filter keeps its methods untouched; (4) every page that sets a canvas
// filter loads the script, and none loads it for nothing; (5) in the Photo Editor each slider changes the picture and the saved file is the one Chromium saves;
// the CSS Filter Generator, the Image Cropper's preview and the comparison show and save what was set; (6) every page with the script opens without an error.
// Not promised: speed, and what Safari's own shadows look like. The same drawings in a real WebKit: .claude/skills/free-choice/probes/engines.mjs.
// Needs Playwright's Chromium, no server.
import {createServer} from 'node:http';
import {readFileSync, existsSync, statSync, readdirSync} from 'node:fs';
import {join, extname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';

const {chromium} = createRequire(import.meta.url)('playwright');
const ROOT = process.env.ROOT || fileURLToPath(new URL('..', import.meta.url));
const only = process.argv.slice(2);
let failed = 0;
const ok = (yes, what) => { if (!yes) { failed++; console.log('FAIL ' + what); } else if (process.env.VERBOSE) console.log('ok   ' + what); };

const TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.wasm': 'application/wasm'};
const server = createServer((q, r) => {
    const path = decodeURIComponent(new URL(q.url, 'http://x').pathname);
    if (path === '/bare') return r.writeHead(200, {'content-type': 'text/html'}).end('<body><script src="/canvasfilter.js"></script>');
    const f = join(ROOT, path);
    if (!f.startsWith(ROOT) || !existsSync(f) || !statSync(f).isFile()) return r.writeHead(404).end();
    r.writeHead(200, {'content-type': TYPES[extname(f)] || 'application/octet-stream'}).end(readFileSync(f));
});
await new Promise(done => server.listen(0, '127.0.0.1', done));
const base = `http://127.0.0.1:${server.address().port}/`;
const browser = await chromium.launch();
async function open(path, safari) {
    const ctx = await browser.newContext({viewport: {width: 1280, height: 850}, acceptDownloads: true}), page = await ctx.newPage();
    await ctx.route(u => /^https?:$/.test(u.protocol) && u.hostname !== '127.0.0.1', r => r.abort());
    if (safari) await page.addInitScript(() => { delete CanvasRenderingContext2D.prototype.filter; delete OffscreenCanvasRenderingContext2D.prototype.filter; });
    page.errors = [];
    page.on('pageerror', e => page.errors.push(e.message));
    page.on('dialog', d => d.accept());
    page.setDefaultTimeout(10000);
    await page.goto(base + path, {waitUntil: 'load', timeout: 25000});
    page.done = () => ctx.close();
    return page;
}

// ---------- canvasfilter.js itself, drawing by drawing ----------
const PICTURE = ['brightness(1.4)', 'brightness(60%)', 'contrast(1.7)', 'contrast(.4)', 'saturate(1.9)', 'saturate(0)', 'hue-rotate(80deg)', 'hue-rotate(-.3turn)', 'grayscale(1)', 'sepia(70%)', 'invert(1)', 'opacity(.4)',
    'blur(1px)', 'blur(3.5px)', 'blur(20px)', 'brightness(1.2) contrast(1.3) saturate(1.5) hue-rotate(30deg)', 'brightness(1.2) blur(4px) brightness(.8)', 'drop-shadow(6px 4px 3px #000)', 'drop-shadow(rgba(200,0,0,.5) -5px 9px) sepia(1)'];
const SHAPES = ['blur(1.5px)', 'blur(5px)', 'brightness(.5)', 'saturate(.3) blur(3px)', 'opacity(.5) blur(2px)'];
function drawings([PICTURE, SHAPES]) {
    const W = 240, H = 160, out = {};
    const paper = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d', {willReadFrequently: true}); x.fillStyle = '#e8e4d8'; x.fillRect(0, 0, W, H); return x; };
    const keep = (name, x) => { const d = x.getImageData(0, 0, W, H).data; let s = ''; for (let i = 0; i < d.length; i += 4096) s += String.fromCharCode(...d.subarray(i, i + 4096)); out[name] = btoa(s); };
    const photo = paper();
    let g = photo.createLinearGradient(0, 0, W, H); g.addColorStop(0, '#803020'); g.addColorStop(.5, '#f0d060'); g.addColorStop(1, '#2060a0');
    photo.fillStyle = g; photo.fillRect(0, 0, W, H); photo.fillStyle = '#fff'; photo.fillRect(30, 30, 40, 40); photo.fillStyle = '#111'; photo.fillRect(120, 60, 3, 80);
    photo.clearRect(180, 20, 30, 30); photo.fillStyle = 'rgba(200,0,90,.5)'; photo.fillRect(185, 25, 20, 20);
    for (const f of PICTURE) {
        let x = paper(); x.filter = f; x.drawImage(photo.canvas, 0, 0); keep('picture, ' + f, x);
        x = paper(); x.save(); x.translate(120, 20); x.rotate(.4); x.scale(.5, .6); x.filter = f; x.drawImage(photo.canvas, 10, 10, 200, 100, 0, 0, 200, 150); x.restore(); x.fillStyle = '#0a0'; x.fillRect(0, 0, 20, 20); keep('picture turned, ' + f, x);
    }
    for (const f of SHAPES) {
        let x = paper(); x.translate(60, 60); x.scale(2, 1); x.beginPath(); x.moveTo(0, 0); x.rotate(.3); x.lineTo(40, 0); x.arc(20, 20, 15, 0, 3); x.closePath();
        x.filter = f; x.fillStyle = 'rgba(200,40,20,.8)'; x.fill(); x.strokeStyle = '#024'; x.lineWidth = 4; x.stroke(); x.filter = 'none'; x.lineWidth = 1; x.lineTo(60, 60); x.stroke(); keep('path, gone on with, ' + f, x);
        x = paper(); x.filter = f; x.fillStyle = '#235'; x.fillRect(20, 20, 90, 50); x.strokeStyle = 'red'; x.lineWidth = 5; x.strokeRect(130, 20, 60, 70); x.fill(new Path2D('M20 100h60v40h-60z')); x.font = '30px sans-serif'; x.fillText('Soft', 110, 140); keep('rectangles, Path2D, text, ' + f, x);
        x = paper(); g = x.createRadialGradient(120, 80, 5, 120, 80, 70); g.addColorStop(0, '#fff'); g.addColorStop(.5, 'orange'); g.addColorStop(1, 'rgba(90,0,60,.2)'); x.fillStyle = g;
        x.beginPath(); x.rect(0, 0, 150, H); x.clip(); x.filter = f; x.beginPath(); x.arc(120, 80, 60, 0, 7); x.fill(); keep('gradient under a clip, ' + f, x);
        x = paper(); x.globalCompositeOperation = 'multiply'; x.filter = f; x.fillStyle = '#8ac'; x.fillRect(20, 20, 200, 100); keep('multiply, ' + f, x);
        x = paper(); x.shadowColor = '#00f'; x.shadowOffsetX = 20; x.shadowBlur = 6; x.filter = f; x.fillStyle = '#8a4'; x.fillRect(40, 40, 80, 60); keep('a shadow of its own, ' + f, x);
        x = paper(); x.fillStyle = '#8a4'; x.filter = f; x.fillRect(-15, -15, 40, 40); x.fillRect(230, 150, 60, 60); keep('over the edge, ' + f, x);
    }
    return out;
}
// The manners of the property; true in Chromium as it comes, too.
function manners() {
    const x = document.createElement('canvas').getContext('2d'), said = {};
    said.none = x.filter === 'none' && 'filter' in x;
    x.filter = 'blur(3px)'; x.save(); x.filter = 'none'; x.save(); x.restore(); said.inside = x.filter === 'none'; x.restore(); said.restored = x.filter === 'blur(3px)';
    for (const bad of ['oops(3)', 'blur(-1px)', 'blur(3)', 'brightness(1.2) nonsense', 'brightness(-1)', '', 'drop-shadow(3px)', 'hue-rotate(5px)']) x.filter = bad;
    said.nonsense = x.filter === 'blur(3px)';
    for (const good of ['blur(0)', 'brightness()', 'contrast(1e-1)', 'BRIGHTNESS(50%)', 'hue-rotate(0)']) { x.filter = good; if (x.filter.toLowerCase() !== good.toLowerCase()) said['takes ' + good] = false; }
    x.canvas.width = 50; said.size = x.filter === 'none';
    const o = new OffscreenCanvas(20, 20).getContext('2d'); o.fillStyle = '#806040'; o.filter = 'brightness(.5)'; o.fillRect(0, 0, 20, 20);
    said.offscreen = Math.abs(o.getImageData(5, 5, 1, 1).data[0] - 64) < 2;
    return said;
}
async function itself() {
    const [own, safari] = await Promise.all([open('bare', false), open('bare', true)]);
    ok(await own.evaluate(() => ['fill', 'drawImage', 'save', 'lineTo', 'setTransform'].every(k => /native code/.test(CanvasRenderingContext2D.prototype[k])) && !Object.getOwnPropertySymbols(CanvasRenderingContext2D.prototype).some(s => /canvasfilter/.test(String(s)))),
        'a browser that has ctx.filter is left alone');
    const [a, b] = await Promise.all([own, safari].map(p => p.evaluate(drawings, [PICTURE, SHAPES])));
    for (const name in a) {
        const x = Buffer.from(a[name], 'base64'), y = Buffer.from(b[name], 'base64');
        let most = 0, sum = 0;
        for (let i = 0; i < x.length; i++) { const d = Math.abs(x[i] - y[i]); sum += d; if (d > most) most = d; }
        const mean = sum / x.length, soft = /blur|drop/.test(name);
        ok(mean < (soft ? 1.6 : .7) && most <= (soft ? 24 : 8), `${name}: off by ${mean.toFixed(2)} on average, ${most} at most`);
    }
    for (const [who, p] of [['Chromium', own], ['the stand-in', safari]]) for (const [k, v] of Object.entries(await p.evaluate(manners))) ok(v, `${who}: ${k}`);
    // A picture from another site: its pixels may not be read, but it is drawn.
    const foreign = await safari.evaluate(async () => {
        const im = new Image(); im.src = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><rect width="40" height="40" fill="red"/></svg>'); await im.decode();
        const x = document.createElement('canvas').getContext('2d'), {getImageData} = CanvasRenderingContext2D.prototype;
        CanvasRenderingContext2D.prototype.getImageData = () => { throw new DOMException('tainted', 'SecurityError'); };
        x.filter = 'brightness(.5)'; x.drawImage(im, 0, 0);
        CanvasRenderingContext2D.prototype.getImageData = getImageData;
        return [...x.getImageData(5, 5, 1, 1).data];
    });
    ok(foreign[0] === 255 && foreign[3] === 255, 'a picture that may not be read is drawn as it is: ' + foreign);
    await Promise.all([own.done(), safari.done()]);
}

// ---------- the pages ----------
const maker = await open('bare', false);
const photo = {name: 'photo.png', mimeType: 'image/png', buffer: Buffer.from(await maker.evaluate(() => {
    const c = document.createElement('canvas'), x = c.getContext('2d'); c.width = 600; c.height = 400;
    const g = x.createLinearGradient(0, 0, 600, 400); g.addColorStop(0, '#803020'); g.addColorStop(1, '#2060a0'); x.fillStyle = g; x.fillRect(0, 0, 600, 400); x.fillStyle = '#ccc'; x.fillRect(200, 100, 200, 200);
    return c.toDataURL().split(',')[1];
}), 'base64')};
// Nine spots of a saved picture.
const spots = async (p, d) => maker.evaluate(async b64 => {
    const im = new Image(); im.src = 'data:image/png;base64,' + b64; await im.decode();
    const c = document.createElement('canvas'), x = c.getContext('2d'); c.width = im.width; c.height = im.height; x.drawImage(im, 0, 0);
    return [.1, .34, .9].flatMap(u => [.1, .26, .9].flatMap(v => [...x.getImageData(im.width * u | 0, im.height * v | 0, 1, 1).data]));
}, readFileSync(await d.path()).toString('base64'));
const slide = (p, sel, v) => p.locator(sel).first().evaluate((s, v) => { s.value = v; s.dispatchEvent(new Event('input', {bubbles: true})); s.dispatchEvent(new Event('change', {bubbles: true})); }, v);
const middle = (p, sel) => p.evaluate(sel => { const c = document.querySelector(sel); return [...c.getContext('2d').getImageData(c.width * .5 | 0, c.height * .5 | 0, 1, 1).data]; }, sel);
const saved = async (p, press) => { const d = p.waitForEvent('download'); d.catch(() => {}); await press(); return spots(p, await d); };
// Does `act` change what `read` gives? Waits for it (5 s, then it did not) and until it stands still again: with fixed pauses a busy machine pressed Download before the photo was in.
async function changes(p, read, act) {
    const was = String(await read()); let now = was;
    await act();
    for (const end = Date.now() + 5000; now === was && Date.now() < end;) { await p.waitForTimeout(40); now = String(await read()); }
    await still(p, read);
    return now !== was;
}
async function still(p, read) { for (let last, now = String(await read()); last !== now;) { last = now; await p.waitForTimeout(200); now = String(await read()); } }
const PAGES = {
    image_editor: async p => {
        const seen = {};
        const shown = () => p.evaluate(() => { const c = [...document.querySelectorAll('canvas')].sort((a, b) => b.width * b.height - a.width * a.height)[0], d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let h = 0; for (let i = 0; i < d.length; i += 97) h = (h * 31 + d[i]) | 0; return h; });
        ok(await changes(p, shown, () => p.locator('input[type=file]').first().setInputFiles([photo])), 'image_editor: the photo opens');
        const sliders = p.locator('input[type=range]:visible');
        for (const name of ['Exposure', 'Brightness', 'Contrast', 'Saturation', 'Hue shift', 'Blur']) {
            const s = p.locator(`xpath=//*[normalize-space(text())="${name}"]/following::input[@type="range"][1]`);
            const set = v => s.evaluate((s, v) => { s.value = v; s.dispatchEvent(new Event('input', {bubbles: true})); s.dispatchEvent(new Event('change', {bubbles: true})); }, v);
            seen[name] = await changes(p, shown, () => set(50)); if (seen[name]) await changes(p, shown, () => set(0));
        }
        for (const [n, v] of [[0, 40], [2, 30]]) await changes(p, shown, () => sliders.nth(n).evaluate((s, v) => { s.value = v; s.dispatchEvent(new Event('input', {bubbles: true})); s.dispatchEvent(new Event('change', {bubbles: true})); }, v));
        await p.click('#btnExport');
        const file = await saved(p, () => p.click('#expGo'));
        for (const n in seen) ok(seen[n], `image_editor: "${n}" changes the picture`);
        return file;
    },
    css_filter_playground: async p => {
        await p.locator('input[type=file]').first().setInputFiles([photo]);
        await p.waitForFunction(() => { const i = document.querySelector('#orig'); return document.querySelector('#stage').dataset.label === 'photo.png' && i.complete && i.naturalWidth === 600; });
        return saved(p, () => p.click('#dl'));
    },
    image_cropper: async p => {
        const pic = () => p.evaluate(() => { const c = document.querySelector('canvas'), x = [...document.querySelectorAll('canvas')].find(k => k.width > 300) || c; return [...x.getContext('2d').getImageData(x.width * .5 | 0, x.height * .5 | 0, 1, 1).data]; });
        await p.locator('input[type=file]').first().setInputFiles([photo]);
        await p.waitForFunction(() => /600\D+400/.test(document.querySelector('#dims').textContent)); await still(p, pic);
        ok(await changes(p, pic, () => slide(p, '#bri', 60)), 'image_cropper: brightness changes the preview');
        return pic();
    },
    image_comparison_slider: async p => {
        const pic = () => p.evaluate(() => { const c = [...document.querySelectorAll('canvas')].sort((a, b) => b.width * b.height - a.width * a.height)[0], x = c.getContext('2d'); return [.2, .8].flatMap(u => [...x.getImageData(c.width * u | 0, c.height * .4 | 0, 1, 1).data]); });
        await p.waitForFunction(() => { const c = [...document.querySelectorAll('canvas')].sort((a, b) => b.width * b.height - a.width * a.height)[0]; return c.getContext('2d').getImageData(c.width * .2 | 0, c.height * .4 | 0, 1, 1).data[3]; });
        await still(p, pic);
        ok(await changes(p, pic, () => p.locator('input[type=range]').evaluateAll(l => { for (const s of l) if (/bright/i.test(s.id + s.name + s.ariaLabel + s.dataset.k + (s.closest('label')?.textContent || ''))) { s.value = 60; s.dispatchEvent(new Event('input', {bubbles: true})); s.dispatchEvent(new Event('change', {bubbles: true})); } })), 'image_comparison_slider: brightness changes the picture');
        return pic();
    },
};
const close = (a, b, by = 6) => a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) <= by);
async function driven(id) {
    const path = `tools/${id}.html`, [own, safari] = await Promise.all([open(path, false), open(path, true)]);
    try {
        const [a, b] = await Promise.all([PAGES[id](own), PAGES[id](safari)]);
        ok(close(a, b), `${id}: the same picture in both, ${a.slice(0, 12)} against ${b.slice(0, 12)}`);
    } catch (x) { ok(false, `${id}: ${x.message.split('\n')[0]}`); } finally { await Promise.all([own.done(), safari.done()]); }
}

const LOADS = /<script src="\.\.\/canvasfilter\.js"><\/script>/;
const SETS = /(?<![\w.$])[a-zA-Z_$][\w$]*\.filter\s*=(?![=>])\s*[^;]{0,60}/g;
// The same words for something else.
const OTHER = {todo_list: 'state', archive_tool: 'a search field', zip_extractor: 'a search field', html_link_extractor: 'a search field', focus_noise: 'an audio node'};
const with_ = [];
for (const kind of ['games', 'tools']) for (const f of readdirSync(join(ROOT, kind))) {
    if (!f.endsWith('.html')) continue;
    const id = f.slice(0, -5), src = readFileSync(join(ROOT, kind, f), 'utf8');
    // a box of Contents May Vary is a document of its own, in a frame with a canvas of its own: what the page around it loads does not reach it
    for (const [i, part] of src.split(/(?=<template data-world=")/).entries()) {
        const box = i && /data-world="(\w+)"/.exec(part)[1], name = box ? `${id}, box ${box},` : id, sets = (part.match(SETS) || []).length > 0 && !OTHER[id], loads = LOADS.test(part);
        if (loads) with_.push(`${kind}/${f}` + (box ? `?world=${box}` : ''));
        ok(!sets || loads, `${name} sets ctx.filter, which Safari does not know: load canvasfilter.js there, or name the reason in OTHER`);
        ok(sets || !loads, `${name} loads canvasfilter.js but sets no canvas filter`);
    }
}

const wanted = id => !only.length || only.includes(id);
const jobs = [];
if (existsSync(join(ROOT, 'canvasfilter.js'))) jobs.push(itself); else ok(false, 'there is no canvasfilter.js');
for (const id of Object.keys(PAGES).filter(wanted)) jobs.push(() => driven(id));
for (const path of with_.filter(p => wanted(p.split(/[/.]/)[1]))) jobs.push(async () => {
    const p = await open(path, true);
    await p.waitForTimeout(500);
    const doc = path.includes('?world=') ? await (await p.waitForSelector('#stage iframe', {state: 'attached', timeout: 60000})).contentFrame() : p;       // a lake in software 3D takes its time
    if (doc !== p) await doc.waitForFunction(() => self.K && document.querySelector('canvas'), null, {timeout: 60000});
    const errors = p.errors.filter(e => !/is not defined|dynamically imported module|module specifier/.test(e));      // libraries from hosts that are blocked here
    ok(!errors.length && await doc.evaluate(() => 'filter' in CanvasRenderingContext2D.prototype), `${path} opens in Safari: ${errors}`);
    await p.done();
});
await Promise.all(Array.from({length: 3}, async () => { for (let job; job = jobs.shift();) await job().catch(e => ok(false, e.message.split('\n')[0] + ' ' + (e.stack.match(/canvasfilter\.mjs:\d+/) || ''))); }));
await maker.done(); await browser.close(); server.close();
console.log(failed ? `${failed} failed` : `canvasfilter: all good (${with_.length} pages load it)`);
process.exit(failed ? 1 : 0);
