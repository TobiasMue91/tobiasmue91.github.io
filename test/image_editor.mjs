// Photo Editor (tools/image_editor.html): what a finger can do on a phone, where the settings are a drawer.
//   node test/image_editor.mjs            # or: npm run test:image_editor
//
// The text tool said "Type some text in the panel first" and no panel was in sight, and nothing on the screen applied a crop.
// With the Move tool, the one the page starts with, a click without a drag wiped out the whole photo.
// Promises: a click or tap on the photo leaves it whole; on a phone, held upright and sideways, a picture is cropped, given a text, and has that text moved, with taps and
// drags on what is in sight alone, the drawer never opened; the picture keeps clear of the strip; the drawer opens and closes from the
// strip and leaves it in sight; a text is readable on a photo of 4000 px and stays inside it; on a desktop there is no strip
// and a click stamps a text as before. The dialogs for a new canvas and for saving fit or scroll.
// Needs Playwright's Chromium and no server. Takes about ten seconds.
import {createServer} from 'node:http';
import {readFileSync, existsSync} from 'node:fs';
import {join, extname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';

const {chromium} = createRequire(import.meta.url)('playwright');
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const server = createServer((q, r) => {
    const f = join(ROOT, new URL(q.url, 'http://x').pathname);
    if (!f.startsWith(ROOT) || !existsSync(f)) return r.writeHead(404).end();
    r.writeHead(200, {'content-type': {'.html': 'text/html', '.js': 'text/javascript'}[extname(f)] || 'application/octet-stream'}).end(readFileSync(f));
});
await new Promise(go => server.listen(0, '127.0.0.1', go));
const url = `http://127.0.0.1:${server.address().port}/tools/image_editor.html`;

let failed = 0, passed = 0;
const ok = (yes, what) => { if (yes) passed++; else { failed++; console.error('FAIL ' + what); } };
const browser = await chromium.launch();

async function open(viewport, w, h, touch = true) {
    const context = await browser.newContext({viewport, isMobile: touch, hasTouch: touch, serviceWorkers: 'block'});
    await context.route(u => u.hostname !== '127.0.0.1', r => r.abort());
    const page = await context.newPage();
    page.on('pageerror', e => ok(false, 'error on the page: ' + e.message));
    await page.goto(url, {waitUntil: 'domcontentloaded'});
    const photo = await page.evaluate(([w, h]) => {
        const c = document.createElement('canvas'); c.width = w; c.height = h;
        const x = c.getContext('2d'); x.fillStyle = '#246'; x.fillRect(0, 0, w, h);
        return c.toDataURL('image/png').split(',')[1];
    }, [w, h]);
    await page.setInputFiles('#fileInput', {name: 'photo.png', mimeType: 'image/png', buffer: Buffer.from(photo, 'base64')});
    await page.waitForFunction(() => State.doc && document.querySelector('#stMsg').textContent.startsWith('Loaded'));
    await page.waitForTimeout(200);
    return page;
}
const box = (page, s) => page.locator(s).boundingBox();
// A finger that goes down, moves and comes up, as shares of the picture
async function drag(page, x0, y0, x1, y1) {
    const v = await box(page, '#view'), at = (x, y) => ({x: v.x + v.width * x, y: v.y + v.height * y}), cdp = await page.context().newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', {type: 'touchStart', touchPoints: [at(x0, y0)]});
    for (let i = 1; i <= 6; i++) await cdp.send('Input.dispatchTouchEvent', {type: 'touchMove', touchPoints: [at(x0 + (x1 - x0) * i / 6, y0 + (y1 - y0) * i / 6)]});
    // At rest before it lifts: lifted at speed it counts as a fling, and Chromium takes the next tap for stopping that
    for (let i = 0; i < 3; i++) { await page.waitForTimeout(60); await cdp.send('Input.dispatchTouchEvent', {type: 'touchMove', touchPoints: [at(x1, y1)]}); }
    await cdp.send('Input.dispatchTouchEvent', {type: 'touchEnd', touchPoints: []});
}
const tap = async (page, x, y) => { const v = await box(page, '#view'); await page.touchscreen.tap(v.x + v.width * x, v.y + v.height * y); };
// The box around the pixels of the active layer
const ink = page => page.evaluate(() => {
    const c = activeLayer().canvas, d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    let l = c.width, r = -1, t = c.height, b = -1;
    for (let y = 0; y < c.height; y += 2) for (let x = 0; x < c.width; x += 2) if (d[(y * c.width + x) * 4 + 3] > 40) { l = Math.min(l, x); r = Math.max(r, x); t = Math.min(t, y); b = Math.max(b, y); }
    return {l, r, t, b, w: c.width, h: c.height};
});

// Nothing of the photo was wiped out, and no step was added to undo
const full = page => page.evaluate(() => { const c = activeLayer().canvas; return [.1, .5, .9].every(f => c.getContext('2d').getImageData(c.width * f | 0, c.height * f | 0, 1, 1).data[3] === 255) && History.stack.length === 1; });

async function phone(name, viewport) {
    const page = await open(viewport, 1600, 1200), shut = () => page.evaluate(() => !document.querySelector('#inspector').classList.contains('open'));
    const strip = await box(page, '#strip'), view = await box(page, '#view');
    ok(strip && strip.y + strip.height <= viewport.height && view.y + view.height <= strip.y, `${name}: the strip is in sight and off the picture`);

    await page.locator('#strip .more').tap();
    await page.waitForTimeout(300);
    const drawer = await box(page, '#inspector');
    ok(drawer.x < viewport.width - 200 && drawer.y + drawer.height <= strip.y + 1 && await page.locator('#strip .more').innerText() === 'Close', `${name}: "Adjust" opens the drawer above the strip`);
    await page.locator('#strip .more').tap();
    ok(await shut() && await page.locator('#strip .more').innerText() === 'Adjust', `${name}: and closes it`);

    await page.waitForTimeout(300); // until the drawer has slid off the picture
    await tap(page, .5, .5);
    ok(await full(page), `${name}: a tap on the photo leaves it where it is`);
    const rail = await page.evaluate(() => [...document.querySelectorAll('.tool[data-tool]:not([data-tool=fit])')].every(e => { const b = e.getBoundingClientRect(); return b.top >= 0 && b.bottom <= innerHeight; }));
    ok(rail, `${name}: all eight tools are in sight`);
    await page.locator('[data-tool=crop]').tap();
    ok(await page.locator('[data-do=crop]').count() === 0, `${name}: nothing to apply before a crop is drawn`);
    await drag(page, .25, .25, .75, .75);
    await page.evaluate(() => { State.crop = {x: 700, y: 500, w: 200, h: 200}; drawOverlay(); });
    await drag(page, .5, .5, .5, .4);
    const small = await page.evaluate(() => State.crop);
    ok(Math.abs(small.w - 200) < 2 && Math.abs(small.y - 380) < 20, `${name}: a small crop box is moved by its middle, got ${JSON.stringify(small)}`);
    await page.evaluate(() => { State.crop = {x: 400, y: 300, w: 800, h: 600}; drawOverlay(); });
    await page.locator('#strip .more').tap();
    await page.locator('[data-tool=brush]').tap();
    ok(await page.locator('#strip .more').innerText() === 'Close', `${name}: the button still says what it does when the tool changes under an open drawer`);
    await page.locator('#strip .more').tap();
    await page.locator('[data-tool=crop]').tap();
    await drag(page, .25, .25, .75, .75);
    await page.locator('[data-do=crop]').tap();
    const doc = await page.evaluate(() => State.doc);
    ok(Math.abs(doc.w - 800) < 30 && Math.abs(doc.h - 600) < 30 && await shut(), `${name}: half the picture is cropped by finger, got ${doc.w} x ${doc.h}`);

    await page.locator('[data-tool=text]').tap();
    ok(await page.evaluate(() => document.activeElement.id !== 'txtVal'), `${name}: no keyboard for a field in the shut drawer`);
    await tap(page, .3, .5);
    await page.waitForTimeout(100);
    ok(await page.evaluate(() => document.activeElement.id === 'stripText' && State.layers.length === 1), `${name}: a tap without a text leads to the field for it`);
    await page.keyboard.type('Hello there');
    await tap(page, .3, .5);
    ok(await page.evaluate(() => State.layers.length === 2 && State.tool === 'move') && await shut(), `${name}: the text stands on the picture`);
    const before = await ink(page);
    await drag(page, .5, .5, .5, .75);
    const after = await ink(page);
    ok(before.r > before.l && Math.abs(after.t - before.t - before.h * .25) < before.h * .04 && await page.evaluate(() => State.layers.length === 2), `${name}: and a drag moves it, without a second one`);
    await page.locator('#btnUndo').tap();
    await page.locator('#btnUndo').tap();
    ok(await page.evaluate(() => State.layers.length === 1) && /filters/.test(await page.locator('#strip').innerText()), `${name}: two steps back take it off again`);

    await page.locator('[data-tool=select]').tap();
    await drag(page, .1, .1, .6, .6);
    await page.locator('[data-do=cropsel]').tap();
    ok(await page.evaluate(w => Math.abs(State.doc.w - w / 2) < 20, doc.w), `${name}: a marked region is cropped to`);
    for (const [button, dialog, last] of [['#btnNew', '#newModal', 'Create canvas'], ['#btnExport', '#exportModal', 'Download']]) {
        await page.locator(button).tap();
        const go = page.locator(dialog + ' button').filter({hasText: last}).last();
        await go.scrollIntoViewIfNeeded();
        const g = await go.boundingBox(), d = await box(page, dialog + ' > div');
        ok(d.x >= 0 && d.x + d.width <= viewport.width && g.y >= 0 && g.y + g.height <= viewport.height, `${name}: "${last}" can be reached in its dialog`);
        await page.locator(dialog + ' button').first().tap();
        ok(await page.locator(dialog).count() === 0, `${name}: and the dialog closed again`);
    }
    await page.context().close();
}

async function large() {
    const page = await open({width: 390, height: 664}, 4032, 3024);
    await page.locator('[data-tool=text]').tap();
    await page.locator('#stripText').fill('Happy birthday');
    await tap(page, .7, .5);
    const i = await ink(page), v = await box(page, '#view');
    ok((i.b - i.t) / i.h * v.height > 10, `a text can be read on a large photo: ${((i.b - i.t) / i.h * v.height).toFixed(1)} px high on the screen`);
    ok(i.r < i.w - 4 && i.l > 0, 'a text put near the right edge stays inside the picture');
    await page.locator('[data-tool=text]').tap();
    await page.locator('#stripText').fill('This is a rather long caption for a photo from the hills');
    await tap(page, .5, .3);
    const l = await ink(page);
    ok(l.r < l.w - 4 && l.l > 4 && l.r - l.l > l.w * .8, `a long line is set smaller until it fits, ${l.l} to ${l.r} of ${l.w}`);
    await page.context().close();
}

async function desktop() {
    const page = await open({width: 1280, height: 800}, 1280, 800, false);
    ok(!await page.locator('#strip').isVisible(), 'no strip on a desktop');
    const at = await box(page, '#view');
    await page.mouse.click(at.x + at.width / 2, at.y + at.height / 2);
    ok(await full(page), 'a click on the photo leaves it where it is');
    await page.locator('[data-tool=text]').click();
    await page.waitForTimeout(50);
    await page.keyboard.type('One');
    for (const y of [.3, .6]) { const v = await box(page, '#view'); await page.mouse.click(v.x + v.width * .3, v.y + v.height * y); }
    ok(await page.evaluate(() => State.layers.length === 3 && State.tool === 'text'), 'every click stamps the text on a desktop');
    await page.context().close();
}

await Promise.all([phone('upright', {width: 390, height: 664}), phone('sideways', {width: 750, height: 340}), large(), desktop()].map(p => p.catch(e => ok(false, e.message.split('\n')[0]))));
await browser.close();
server.close();
console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
