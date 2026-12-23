#!/usr/bin/env node
// Test suite for tools/image_exif_data_viewer.html.
//
// The page is asked "does this photo give me away?". Until December 2026 it answered "nothing here gives you away" for every
// iPhone photo (HEIC), WebP and AVIF, because it could not read them, and its clean copies failed above a few hundred KB
// or came out lying on their side. So this holds it to:
//   core   the block <script id="core">, in Node, on files made by other software (exif_viewer.fixtures.json says how): what is
//          in them is found, "none" is said only of files searched to their end, cut-off and foreign files are refused, a
//          clean copy has nothing left and the same picture data; and the part shared with tools/metadata_cleaner.html is still the same text
//   page   in Chromium: what the visitor is told in each case, on a phone in sight, and the saved files opened again
//
//   node test/exif_viewer.mjs           # both, about 20 seconds
//   node test/exif_viewer.mjs core      # no browser
//
// page needs Playwright's Chromium. No server, no network: the picture of a HEIC (a decoder from a CDN) is blocked on purpose.

import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import vm from 'node:vm';

const at = p => new URL('../' + p, import.meta.url);
const HTML = readFileSync(at('tools/image_exif_data_viewer.html'), 'utf8');
const files = Object.fromEntries(Object.entries(JSON.parse(readFileSync(at('test/exif_viewer.fixtures.json'))).files).map(([k, v]) => [k, new Uint8Array(Buffer.from(v, 'base64'))]));
const picked = process.argv.slice(2);
let bad = 0, good = 0;
const ok = (yes, what, detail = '') => { yes ? good++ : bad++; if (!yes) console.log('  FAIL  ' + what + (detail ? '\n        ' + detail : '')); };
const suite = async (name, run) => { if (picked.length && !picked.includes(name)) return; console.log('=== ' + name); await run(); };

const WITH = ['photo.heic', 'photo.avif', 'photo.jpg', 'photo.png', 'photo.webp'], BARE = Object.keys(files).filter(n => n.startsWith('bare'));

await suite('core', () => {
    const src = HTML.match(/<script id="core">([\s\S]*?)<\/script>/)[1];
    const ctx = vm.createContext({TextDecoder, TextEncoder});
    vm.runInContext(src + '\nthis.P = PhotoMeta;', ctx);
    const P = ctx.P, get = (n, l) => (P.read(files[n]).fields.find(f => f.label === l) || {}).value;
    const refused = b => { try { P.read(b); return ''; } catch (e) { return e.userFacing ? e.message : 'not in words: ' + e.message; } };

    const cleaner = readFileSync(at('tools/metadata_cleaner.html'), 'utf8');
    const shared = src.slice(src.indexOf('/* shared: begin */') + 19, src.indexOf('/* shared: end */')).trim();
    ok(shared.length > 20000 && cleaner.includes(shared), 'the shared part is word for word that of tools/metadata_cleaner.html', 'copy the changed lines over');

    for (const n of WITH) {
        ok(get(n, 'GPS position') === '33.85667° S, 151.21000° E', n + ': GPS', get(n, 'GPS position'));
        ok(get(n, 'Camera model') === 'iPhone 15 Pro' && get(n, 'Date taken') === '2026-12-20 10:11:12', n + ': camera and date');
        ok(P.read(files[n]).exif?.length > 100, n + ': the Exif block is handed on');
    }
    ok(get('photo.tif', 'Artist') === 'Jane Example', 'TIFF: tags are read');
    ok(get('xmp_only.jpg', 'Creator') === 'Jane Example' && Math.abs(P.xmpDegrees(get('xmp_only.jpg', 'GPS latitude')) + 33.856667) < 1e-5 && Math.abs(P.xmpDegrees(get('xmp_only.jpg', 'GPS longitude')) - 151.21) < 1e-9, 'XMP alone: name and position');
    for (const v of ['', null, '52.5', '52,31', 'N', '52,31.2X']) ok(P.xmpDegrees(v) === null, 'no position in ' + JSON.stringify(v));
    for (const n of BARE) ok(P.read(files[n]).fields.length === 0, n + ': nothing found', JSON.stringify(P.read(files[n]).fields));

    // "none" is only for files searched to their end
    for (const n of WITH) {
        const b = files[n];
        let lied = '';
        for (let cut = 12; cut < b.length; cut += Math.max(1, b.length >> 6)) {
            const part = b.slice(0, cut);
            try { if (!P.read(part).fields.length) lied = cut + ' of ' + b.length; } catch (e) { if (!e.userFacing) lied = 'threw ' + e.message; }
        }
        ok(!lied, n + ': cut off anywhere it never says "nothing"', lied);
    }
    ok(/cannot look inside/.test(refused(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"/>'))), 'SVG is refused in words');
    ok(/empty/.test(refused(new Uint8Array(0))), 'an empty file is refused in words');
    let seed = 7, silent = 0;
    for (let i = 0; i < 2000; i++) { // random damage never ends in anything but words
        const b = files[WITH[i % WITH.length]].slice();
        for (let k = 0; k < 6; k++) { seed = Math.imul(seed, 48271) >>> 0; b[seed % Math.min(b.length, 700)] = seed >>> 20; }
        if (refused(b).startsWith('not in words')) silent++;
    }
    ok(!silent, 'damaged files: every failure is in words', silent + ' of 2000');

    for (const n of [...WITH, 'xmp_only.jpg', ...BARE]) {
        const c = P.clean(files[n]), left = P.read(c.bytes).fields.filter(f => f.label !== 'Orientation');
        const text = Buffer.from(c.bytes).toString('latin1');
        ok(!left.length && !/iPhone|SN-12345|Jane|GPSLat/.test(text), n + ': nothing left in the copy');
        ok(/heic|avif/.test(n) ? c.bytes.length === files[n].length : P.read(c.bytes).orientation === (n.startsWith('photo') ? 6 : 0), n + ': stays the way up it was');
    }
});

await suite('page', async () => {
    const {chromium} = createRequire(import.meta.url)('playwright');
    const browser = await chromium.launch();
    const open = async (view = {viewport: {width: 1280, height: 800}}) => {
        const context = await browser.newContext({...view, acceptDownloads: true}), page = await context.newPage();
        page.errors = [];
        page.on('pageerror', e => page.errors.push(e.message));
        await page.route('**/*', r => {
            const u = new URL(r.request().url());
            if (u.hostname !== 'exif.test') return u.protocol === 'blob:' || u.protocol === 'data:' ? r.continue() : r.abort();
            try { return r.fulfill({body: readFileSync(at(u.pathname.slice(1))), contentType: /html$/.test(u.pathname) ? 'text/html' : /js$/.test(u.pathname) ? 'text/javascript' : 'application/octet-stream'}); }
            catch { return r.fulfill({status: 404}); }
        });
        await page.goto('http://exif.test/tools/image_exif_data_viewer.html');
        return page;
    };
    const give = async (page, ...list) => {
        await page.setInputFiles('#fileInput', list.map(x => typeof x === 'string' ? {name: x, mimeType: '', buffer: Buffer.from(files[x])} : x));
        await page.waitForFunction(n => document.querySelectorAll('.frame').length === n && !document.querySelector('.scanline.on'), list.length);
    };
    const view = async (page, v) => { await page.click(`[data-v="${v}"].viewtab`); return page.innerText(`.view[data-v="${v}"]`); };
    const save = async (page, sel = '#scrubRollBtn') => { const [x] = await Promise.all([page.waitForEvent('download', {timeout: 10000}), page.click(sel, {timeout: 10000})]); return {name: x.suggestedFilename(), bytes: readFileSync(await x.path())}; };
    // the picture as a browser shows it: size, and in which corner the red patch is
    const look = (page, bytes, type) => page.evaluate(async ([b64, type]) => {
        const im = new Image();
        im.src = `data:${type};base64,${b64}`;
        await im.decode();
        const c = document.createElement('canvas'), w = c.width = im.naturalWidth, h = c.height = im.naturalHeight, x = c.getContext('2d');
        x.drawImage(im, 0, 0);
        const red = [[2, 2], [w - 3, 2], [2, h - 3], [w - 3, h - 3]].map(p => x.getImageData(...p, 1, 1).data).findIndex(p => p[0] > 170 && p[2] < 90);
        return `${w}x${h} red ${['top left', 'top right', 'bottom left', 'bottom right'][red]}`;
    }, [Buffer.from(bytes).toString('base64'), type]);

    await Promise.all([
        ...WITH.map(async n => {
            const p = await open();
            await give(p, n);
            const text = await view(p, 'overview');
            ok(/iPhone 15 Pro/.test(text) && /-33\.85667, 151\.21000/.test(text) && /2026-12-20/.test(text), n + ': overview names place, date and camera', text);
            const priv = await view(p, 'privacy');
            ok(/High risk/.test(priv) && /GPS/.test(priv) && /SN-12345/.test(priv), n + ': privacy report', priv);
            ok(/GPSLatitude/.test(await view(p, 'tags')), n + ': all tags');
            await view(p, 'privacy');
            const out = await save(p, '#scrubBtn');
            ok(out.name === n.replace('.', '-clean.'), n + ': the copy keeps its kind', out.name);
            if (out.bytes && n !== 'photo.heic') {
                const type = 'image/' + n.split('.')[1].replace('jpg', 'jpeg'), before = await look(p, files[n], type), after = await look(p, out.bytes, type);
                ok(before === after && /red/.test(after), n + ': the copy looks like the photo', before + ' / ' + after);
            }
            ok(!p.errors.length, n + ': no errors', p.errors.join());
            if (out.bytes) { // the copy, given back to the page
                await p.click('#clearBtn');
                await give(p, {name: out.name, mimeType: '', buffer: out.bytes});
                ok(/No metadata in this/.test(await view(p, 'overview')) && !/risk/i.test(await view(p, 'privacy')), n + ': the page calls its own copy clean');
            }
            await p.context().close();
        }),
        (async () => {
            const p = await open();
            await give(p, 'xmp_only.jpg');
            const t = await view(p, 'overview');
            ok(/-33\.85667/.test(t) && /Jane Example/.test(t), 'position and name kept only in XMP are shown', t);
            await p.context().close();
        })(),
        (async () => {
            const p = await open();
            await give(p, 'bare.heic');
            ok(/No metadata in this HEIC/.test(await view(p, 'overview')) && /No metadata/.test(await view(p, 'privacy')), 'a bare HEIC: none, and which kind of file');
            await p.click('#clearBtn');
            await give(p, {name: 'cut.heic', mimeType: 'image/heic', buffer: Buffer.from(files['photo.heic'].slice(0, 300))});
            const all = await view(p, 'overview') + await view(p, 'privacy') + await view(p, 'tags');
            ok(/not checked/i.test(all) && /may still contain/.test(all) && !/No metadata|nothing here|No risk/i.test(all), 'a damaged photo is never called clean', all);
            ok(await p.isDisabled('#scrubRollBtn'), 'no copy is offered of a file that cannot be cleaned');
            await p.click('#clearBtn');
            await give(p, 'photo.jpg', {name: 'cut.heic', mimeType: 'image/heic', buffer: Buffer.from(files['photo.heic'].slice(0, 300))});
            ok(/from 1 photo$/.test(await p.textContent('#scrubRollBtn')), 'two files, one of them damaged: the button counts one');
            ok((await save(p)).name === 'photo-clean.jpg', 'the good one is saved');
            await p.waitForFunction(() => /cut\.heic: /.test(document.querySelector('#toast').textContent));
            ok(await p.isEnabled('#scrubRollBtn'), 'the damaged one is named, and the button works again');
            await p.context().close();
        })(),
        (async () => { // a photo of camera size: the old page ran out of stack at about 125 KB
            const p = await open();
            const noise = Buffer.from(await p.evaluate(async () => {
                const c = document.createElement('canvas'); c.width = 2400; c.height = 1600;
                const x = c.getContext('2d'), d = x.createImageData(2400, 1600);
                let s = 1;
                for (let i = 0; i < d.data.length; i++) d.data[i] = i % 4 === 3 ? 255 : (s = Math.imul(s, 48271) >>> 0) >>> 24;
                x.putImageData(d, 0, 0);
                x.fillStyle = 'rgb(230,20,20)'; x.fillRect(0, 0, 800, 500);
                return c.toDataURL('image/jpeg', .9).split(',')[1];
            }), 'base64');
            const j = Buffer.from(files['photo.jpg']);
            let o = 2; while (j.readUInt16BE(o) !== 0xFFE1) o += 2 + j.readUInt16BE(o + 2);
            const big = Buffer.concat([noise.subarray(0, 2), j.subarray(o, o + 2 + j.readUInt16BE(o + 2)), noise.subarray(2)]);
            await give(p, {name: 'IMG_0001.JPG', mimeType: 'image/jpeg', buffer: big});
            const out = await save(p);
            ok(big.length > 2e6 && out.name === 'IMG_0001-clean.JPG' && out.bytes.length > 2e6 && !out.bytes.includes('iPhone'), 'a photo of ' + (big.length / 1e6).toFixed(1) + ' MB is saved without metadata', out.name);
            ok(await look(p, out.bytes, 'image/jpeg') === '1600x2400 red top right', 'and stands upright', await look(p, out.bytes, 'image/jpeg'));
            ok(!p.errors.length, 'no errors', p.errors.join());
            await p.context().close();
        })(),
        (async () => {
            const p = await open({viewport: {width: 390, height: 664}, isMobile: true, hasTouch: true});
            await give(p, 'photo.jpg');
            ok(await p.evaluate(() => ratioName(3 / 4) + ratioName(16 / 9) + ratioName(1)) === '3:416:91:1', 'aspect of portrait, landscape and square');
            await p.waitForTimeout(900);
            const box = await p.locator('.hero-grid').boundingBox();
            ok(box && box.y > 0 && box.y + 140 < 664, 'phone: place and date are on the screen once the photo is read', JSON.stringify(box));
            ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'phone: nothing sticks out');
            await p.context().close();
        })()
    ]);
    await browser.close();
});

console.log(`\n${good} passed, ${bad} failed`);
process.exit(bad ? 1 : 0);
