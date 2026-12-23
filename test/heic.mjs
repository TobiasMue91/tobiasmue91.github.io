// An iPhone photo (HEIC) opens on every page that takes pictures, in browsers that cannot read HEIC.
//   node test/heic.mjs             # everything, under a minute
//   node test/heic.mjs pixelate    # heic.js itself and this page
//
// heic.js stands in front of a page's own file handling (its header says how). Promises: (1) a chosen, dropped or pasted HEIC reaches
// the page as an upright JPEG with the photo's colour profile, other files beside it untouched and in order; (2) heicSize() knows the
// HEIC's size; (3) a damaged photo, or no decoder, hands the page the original, and a missing connection is said; (4) where one
// photo is wanted a later choice beats one still being turned, where many are, none is lost; (5) files that are not HEIC, and browsers that read HEIC, never meet any of it, nor its 0.8 MB;
// (6) every page with a picture field for photos has heic.js or is in OWN with a reason, and its field really hands over a JPEG.
// Not promised: what a page then does with the JPEG (its own suite's business), and Safari, which is not here to be asked.
// Needs Playwright's Chromium and the decoder: from jsDelivr, or offline after `npm i --no-save heic-to@1.6.7`. No server.
import {createServer} from 'node:http';
import {readFileSync, existsSync, statSync} from 'node:fs';
import {join, extname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import {resolveCdn} from './cdn_mirror.mjs';

const {chromium} = createRequire(import.meta.url)('playwright');
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const only = process.argv.slice(2);
let failed = 0;
const ok = (yes, what) => { if (!yes) { failed++; console.log('FAIL ' + what); } };

// 96 x 128, red above blue, with an sRGB profile.
const HEIC = 'AAAAHGZ0eXBoZWljAAAAAG1pZjFoZWljbWlhZgAAA5ttZXRhAAAAAAAAACFoZGxyAAAAAAAAAABwaWN0AAAAAAAAAAAAAAAAAAAAACJpbG9jAAAAAERAAAEAAQAAAAADvwABAAAAAAAAAMUAAAAjaWluZgAAAAAAAQAAABVpbmZlAgAAAAABAABodmMxAAAAAA5waXRtAAAAAAABAAADG2lwcnAAAAL8aXBjbwAAAHhodmNDAQNwAAAAkAAAAAAAHvAA/P34+AAADwNgAAEAGEABDAH//wNwAAADAJAAAAMAAAMAHroCQGEAAQArQgEBA3AAAAMAkAAAAwAAAwAeoDCAgWW6kkprm4CGgwIAAAMAMgAAAwACEGIAAQAHRAHBcrAiQAAAAlhjb2xycHJvZgAAAkxsY21zBEAAAG1udHJSR0IgWFlaIAfqAAwAFwALAAUAKGFjc3BBUFBMAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD21gABAAAAANMtbGNtcwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAC2Rlc2MAAAEIAAAANmNwcnQAAAFAAAAATHd0cHQAAAGMAAAAFGNoYWQAAAGgAAAALHJYWVoAAAHMAAAAFGJYWVoAAAHgAAAAFGdYWVoAAAH0AAAAFHJUUkMAAAIIAAAAIGdUUkMAAAIIAAAAIGJUUkMAAAIIAAAAIGNocm0AAAIoAAAAJG1sdWMAAAAAAAAAAQAAAAxlblVTAAAAGgAAABwAcwBSAEcAQgAgAGIAdQBpAGwAdAAtAGkAbgAAbWx1YwAAAAAAAAABAAAADGVuVVMAAAAwAAAAHABOAG8AIABjAG8AcAB5AHIAaQBnAGgAdAAsACAAdQBzAGUAIABmAHIAZQBlAGwAeVhZWiAAAAAAAAD21gABAAAAANMtc2YzMgAAAAAAAQxCAAAF3v//8yUAAAeTAAD9kP//+6H///2iAAAD3AAAwG5YWVogAAAAAAAAb6AAADj1AAADkFhZWiAAAAAAAAAknwAAD4QAALbDWFlaIAAAAAAAAGKXAAC3hwAAGNlwYXJhAAAAAAADAAAAAmZmAADypwAADVkAABPQAAAKW2Nocm0AAAAAAAMAAAAAo9cAAFR7AABMzQAAmZoAACZmAAAPXAAAABRpc3BlAAAAAAAAAGAAAACAAAAAEHBpeGkAAAAAAwgICAAAABdpcG1hAAAAAAAAAAEAAQSBAgMEAAAAzW1kYXQAAADBKAGvCeAjNqI///vRff/+3Meh/rWzkFP/FWkGZWwdP//463h3+pLB//yCo4suKKxH3SopxOHvao6rQQwI+52qVipgs9qgaHZWFJTfe9W4fgUmHKp9kIvPK3l7hCJTHMWJdYfxG3zGnkcYeA988qP1/rfp/kn1LywwLQ6Opg7WPg7uU+kDCR3QpVYvgJX41C2pwlBwJxmAgUPdb54hO5b95SjthH4kHQ3+fsc/1XYpH5xDndsidYsH0GCgiw76l/62UA==';
// Pages with a photo field and no heic.js.
const OWN = {
    document_scanner: 'turns HEIC itself', everything_converter: 'turns HEIC itself', image_exif_data_viewer: 'reads the file as it is',
    css_cursor_playground: 'a cursor of at most 128 px', online_pixel_art_editor: 'pixel art', pixel_art_animator: 'pixel art',
};

const entries = [...JSON.parse(readFileSync(join(ROOT, 'data/games.json'))), ...JSON.parse(readFileSync(join(ROOT, 'data/tools.json')))].map(e => ({id: e.id, url: e.url, src: readFileSync(join(ROOT, e.url), 'utf8')}));
const FIELD = /<input\b[^>]*type="file"[^>]*accept="[^"]*image\/(\*|jpeg)|<input\b[^>]*accept="[^"]*image\/(\*|jpeg)[^>]*type="file"/;
const LATE = /\.accept\s*=\s*'[^']*image\/(\*|jpeg)/;   // a field made by script
const SCRIPT = /<script src="\.\.\/heic\.js" defer><\/script>/;
for (const e of entries) if ((FIELD.test(e.src) || LATE.test(e.src)) && !SCRIPT.test(e.src) && !OWN[e.id]) ok(false, `${e.id} takes photos but not from an iPhone: load heic.js, or name the reason in OWN`);

const TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.svg': 'image/svg+xml'};
const server = createServer((q, r) => {
    const path = decodeURIComponent(new URL(q.url, 'http://x').pathname);
    if (path === '/bare') return r.writeHead(200, {'content-type': 'text/html'}).end('<script src="/heic.js" defer></script><input type=file id=f multiple accept="image/*"><div id=zone>zone</div>');
    const f = join(ROOT, path);
    if (!f.startsWith(ROOT) || !existsSync(f) || !statSync(f).isFile()) return r.writeHead(404).end();
    r.writeHead(200, {'content-type': TYPES[extname(f)] || 'application/octet-stream'}).end(readFileSync(f));
});
await new Promise(done => server.listen(0, done));
const base = `http://localhost:${server.address().port}/`;
const browser = await chromium.launch();

async function open(path, {offline = false, native = false} = {}) {
    const ctx = await browser.newContext({viewport: {width: 900, height: 800}}), page = await ctx.newPage();
    page.decoder = 0;
    await page.route(u => !u.href.startsWith(base) && /^http/.test(u.href), route => {
        const url = route.request().url();
        if (!/npm\/heic-to@/.test(url)) return route.abort();
        page.decoder++;
        const file = resolveCdn(url, join(ROOT, 'node_modules'));
        if (offline) return route.abort();
        return file ? route.fulfill({body: readFileSync(file), headers: {'content-type': 'text/javascript', 'access-control-allow-origin': '*'}}) : route.continue();
    });
    page.on('dialog', d => d.accept());
    // A stand-in for Safari: the little probe picture loads.
    if (native) await page.addInitScript(() => {
        const src = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src');
        Object.defineProperty(HTMLImageElement.prototype, 'src', {...src, set(v) { src.set.call(this, /^data:image\/heic/.test(v) ? 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>' : v); }});
    });
    await page.goto(base + path, {waitUntil: 'domcontentloaded', timeout: 20000});
    page.done = () => ctx.close();
    return page;
}
const photo = (name = 'IMG_1.HEIC') => ({name, mimeType: 'image/heic', buffer: Buffer.from(HEIC, 'base64')});
const png = {name: 'b.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')};

// What the page's own handlers get, on the bare page.
const listen = page => page.evaluate(() => {
    window.got = [];
    const note = (how, files) => got.push({how, files: [...files]});
    f.addEventListener('input', () => note('input', f.files));
    f.addEventListener('change', () => note('change', f.files));
    zone.addEventListener('drop', e => { e.preventDefault(); note('drop', e.dataTransfer.files); });
    document.addEventListener('paste', e => note('paste', e.clipboardData.files));
});
const names = page => page.evaluate(() => got.map(g => g.how + ':' + g.files.map(x => x.name).join('+')).join(' '));
const wait = (page, n) => page.waitForFunction(n => got.length >= n, n, {timeout: 15000}).then(() => true, () => false);
const give = (page, how, id) => page.evaluate(([b64, how, id]) => {
    const dt = new DataTransfer();
    dt.items.add(new File([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], 'IMG_1.HEIC', {type: ''}));   // Windows names no type
    const o = {bubbles: true, cancelable: true};
    return document.getElementById(id).dispatchEvent(how === 'drop' ? new DragEvent('drop', {...o, dataTransfer: dt}) : new ClipboardEvent('paste', {...o, clipboardData: dt}));
}, [HEIC, how, id]);

async function itself() {
    let p = await open('bare');
    await listen(p);
    const both = first => p.evaluate(([b64, one]) => {   // both within one tick, or the small photo is ready before the second choice
        got.length = 0;
        f.multiple = !one;
        for (const file of [new File([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], 'IMG_1.HEIC'), new File(['x'], 'b.png', {type: 'image/png'})]) {
            const dt = new DataTransfer();
            dt.items.add(file);
            if (one === 'fields' && file.name === 'b.png') { zone.dispatchEvent(new DragEvent('drop', {bubbles: true, cancelable: true, dataTransfer: dt})); continue; }
            f.files = dt.files;
            for (const type of ['input', 'change']) f.dispatchEvent(new Event(type, {bubbles: true}));
        }
    }, [HEIC, first]);
    await p.click('#f').catch(() => {});
    ok(await p.evaluate(() => /\.heic/.test(f.accept)), 'the file dialog offers HEIC');
    await p.setInputFiles('#f', [png]);
    ok(await names(p) === 'input:b.png change:b.png' && !p.decoder, 'a PNG goes straight through, without the decoder');
    await p.evaluate(() => { got.length = 0; });
    await p.setInputFiles('#f', [photo(), png, photo('two.heif')]);
    ok(await wait(p, 2) && await names(p) === 'input:IMG_1.jpg+b.png+two.jpg change:IMG_1.jpg+b.png+two.jpg', 'chosen: HEIC to JPEG, order and neighbours kept; got ' + await names(p));
    const r = await p.evaluate(async () => {
        const file = got.at(-1)?.files[0];
        if (!file) return {};
        const img = await createImageBitmap(file), c = new OffscreenCanvas(img.width, img.height).getContext('2d'), b = new Uint8Array(await file.arrayBuffer());
        c.drawImage(img, 0, 0);
        const at = y => [...c.getImageData(48, y, 1, 1).data], text = new TextDecoder('latin1').decode(b);
        return {type: file.type, w: img.width, h: img.height, top: at(20), low: at(110), icc: text.indexOf('ICC_PROFILE'), acsp: text.indexOf('acsp'), size: heicSize(file), png: heicSize(got.at(-1).files[1]), pill: !!document.querySelector('[role=status]')};
    });
    ok(r.type === 'image/jpeg' && r.w === 96 && r.h === 128 && r.top?.[0] > 200 && r.top[2] < 60 && r.low[2] > 200 && r.low[0] < 60, 'the JPEG shows the photo, upright: ' + JSON.stringify(r));
    ok(r.icc > 0 && r.acsp > r.icc, 'the colour profile came along');
    ok(r.size === Buffer.from(HEIC, 'base64').length && r.png === undefined, 'heicSize() knows the HEIC and nothing else');
    ok(!r.pill, 'the notice is gone when the photo is there');
    for (const how of ['drop', 'paste']) {
        await p.evaluate(() => { got.length = 0; });
        await give(p, how, 'zone');
        ok(await wait(p, 1) && await names(p) === how + ':IMG_1.jpg', `${how}: ${await names(p)}`);
    }
    await p.evaluate(() => { got.length = 0; });
    await give(p, 'drop', 'f');
    ok(await wait(p, 2) && await names(p) === 'input:IMG_1.jpg change:IMG_1.jpg', 'dropped onto the field itself: ' + await names(p));
    await p.evaluate(() => { got.length = 0; });
    for (const [how, want] of [['field', 'input:b.png change:b.png'], ['fields', 'drop:b.png'], ['', 'input:b.png change:b.png input:IMG_1.jpg change:IMG_1.jpg']]) {
        await both(how);
        await p.waitForTimeout(900);
        ok(await names(p) === want, `two choices, ${how ? 'one photo wanted' : 'many wanted'}: ${await names(p)}`);
    }
    await p.evaluate(() => { f.multiple = true; zone.addEventListener('dragleave', () => got.push({how: 'dragleave', files: []}), {once: true}); got.length = 0; });
    await give(p, 'drop', 'zone');
    ok(await wait(p, 2) && await names(p) === 'dragleave: drop:IMG_1.jpg', 'the page hears at once that the drag is over: ' + await names(p));
    await p.evaluate(() => { got.length = 0; });
    await p.setInputFiles('#f', [{...photo('bad.heic'), buffer: Buffer.alloc(3000, 65)}, photo()]);
    ok(await wait(p, 2) && (await names(p)).endsWith('change:bad.heic+IMG_1.jpg'), 'a damaged photo goes through as it was, the next one is turned: ' + await names(p));
    await p.done();

    p = await open('bare', {offline: true});
    await listen(p);
    await p.setInputFiles('#f', [photo()]);
    ok(await wait(p, 2) && (await names(p)).endsWith('change:IMG_1.HEIC') && /internet connection/.test(await p.textContent('[role=status]').catch(() => '')), 'no decoder: the original goes through and the reason is said');
    await p.done();

    p = await open('bare', {native: true});
    await listen(p);
    await p.setInputFiles('#f', [photo()]);
    await wait(p, 2);
    ok(await names(p) === 'input:IMG_1.HEIC change:IMG_1.HEIC' && !p.decoder, 'a browser that reads HEIC is left alone');
    await p.done();
}

// Every page: whatever its own script does later, the change event at its photo field carries a JPEG.
async function onPage(e) {
    const p = await open(e.url);
    try {
        await p.waitForTimeout(300);
        const n = await p.evaluate(() => {
            const all = [...document.querySelectorAll('input[type=file]')], i = all.findIndex(x => /image\/(\*|jpeg)/.test(x.accept));
            if (i >= 0) { all[i].id ||= 'heic-test'; all[i].addEventListener('change', () => { window.__type = all[i].files[0]?.type; }, true); }
            return i;
        });
        if (n < 0) return ok(false, `${e.id}: no photo field in the page`);
        await p.locator('input[type=file]').nth(n).setInputFiles([photo()]);
        const type = await p.waitForFunction(() => window.__type, null, {timeout: 20000}).then(h => h.jsonValue(), () => 'nothing');
        ok(type === 'image/jpeg', `${e.id}: the page got ${type}`);
    } catch (x) { ok(false, `${e.id}: ${x.message.split('\n')[0]}`); } finally { await p.done(); }
}
async function converter() {
    const about = p => p.evaluate(() => document.getElementById('filePreviews').innerText);
    for (const native of [false, true]) {
        const p = await open('tools/image_converter.html', {native});
        await p.route(/jszip/, r => r.fulfill({contentType: 'text/javascript', headers: {'access-control-allow-origin': '*'}, body: 'export default class {}'}));
        await p.reload({waitUntil: 'domcontentloaded'});
        await p.waitForTimeout(300);
        // In the native round a PNG under a HEIC name stands for a photo that browser can show.
        await p.setInputFiles('#fileInput', [native ? {...png, name: 'IMG_1.HEIC', mimeType: 'image/heic'} : photo(), {...photo('bad.heic'), buffer: Buffer.alloc(3000, 65)}]);
        await p.waitForFunction(() => /bad\.heic/.test(filePreviews.innerText), null, {timeout: 15000}).catch(() => {});
        const said = await about(p);
        ok(/IMG_1/.test(said) && /bad\.heic\s+This HEIC photo could not be opened/.test(said) && await p.evaluate(() => fileCount.textContent === '1' && document.querySelector('.format-pill.selected').dataset.format === 'image/jpeg'), `Image Converter${native ? ' in a browser that reads HEIC' : ''}: ${said}`);
        await p.done();
    }
}
const pages = entries.filter(e => SCRIPT.test(e.src) && FIELD.test(e.src) && (!only.length || only.includes(e.id)));
await itself();
if (!only.length || only.includes('image_converter')) await converter();
const queue = [...pages];
await Promise.all([1, 2, 3].map(async () => { while (queue.length) await onPage(queue.shift()); }));
await browser.close();
server.close();
console.log(failed ? `${failed} failed` : `heic: all passed, ${pages.length} pages take an iPhone photo`);
process.exit(failed ? 1 : 0);
