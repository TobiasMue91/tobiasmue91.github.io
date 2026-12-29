/* tools/drawing_for_kids.html: what a small hand does to a picture must not spoil it. Needs Chromium.
     node test/drawing_for_kids.mjs [part ...]        parts: core pages hands sheet keep sticker paper
   core    the bucket: an outline holds the paint, also one that is open a little; no seam at a soft edge; the paint stops at the lines of a page
   pages   every page of the book draws, its button exists, and everything one would colour is an area of its own
   hands   a second finger, a palm and a pen draw no line across the picture; "stay inside the lines"; mirror; stickers
   sheet   turning the phone, undo and redo, another page, the paper's colour: no drawing is lost or bent
   keep    a picture comes back after a reload, also one of the old page; earlier ones lie in "My pictures"
   sticker the eraser lifts a whole one, pulling moves it; undo across pages; the bin; the Back key; what Undo emptied is kept
   paper   an untouched page prints as large as the paper, a picture as it is */
import {createServer} from 'node:http';
import {readFileSync, existsSync, statSync} from 'node:fs';
import {join, extname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';

const {chromium} = createRequire(import.meta.url)('playwright'), ROOT = fileURLToPath(new URL('..', import.meta.url)), html = readFileSync(join(ROOT, 'tools/drawing_for_kids.html'), 'utf8');
const named = process.argv.slice(2), part = n => !named.length || named.includes(n);
let passed = 0, failed = 0; const ok = (yes, what, more = '') => { yes ? passed++ : failed++; console.log(`${yes ? 'ok  ' : 'FAIL'} ${what}${yes || more === '' ? '' : '  ' + (typeof more === 'string' ? more : JSON.stringify(more))}`); };

if (part('core')) {
    const Core = new Function(html.match(/<script id="core">([^]*?)<\/script>/)[1] + '; return Core;')(), W = 400, H = 400, INK = 0xffd06020 >>> 0, INK3 = 0xd06020;
    // a ring drawn with soft edges, open by `gap` pixels on its right
    const ring = (gap, opaque) => { const px = new Uint32Array(W * H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const d = 6 - Math.abs(Math.hypot(x - 200, y - 200) - 110), a = Math.max(0, Math.min(1, d + .5)); if (x > 200 && Math.abs(y - 200) < gap / 2) continue; if (opaque) { const m = s => Math.round((INK >>> s & 255) * a + 255 * (1 - a)); px[y * W + x] = (255 << 24 | m(16) << 16 | m(8) << 8 | m(0)) >>> 0; } else if (a) px[y * W + x] = (Math.round(a * 255) << 24 | INK3) >>> 0; } return px; };
    const at = (px, x, y) => px[y * W + x] & 0xffffff, G = 0x40c020;
    for (const [what, gap] of [['closed', 0], ['open by 12 pixels', 12]]) {
        const a = ring(gap); Core.pour(a, W, H, {x: 200, y: 200, color: G, gap: 10}); ok(at(a, 200, 200) === G && a[5 * W + 5] === 0, `poured into a ring that is ${what}, the paint stays in`);
        const b = ring(gap); Core.pour(b, W, H, {x: 5, y: 5, color: G, gap: 10}); ok(at(b, 5, 5) === G && b[200 * W + 200] === 0, `poured beside it, it stays out`);
    }
    const wide = ring(60); Core.pour(wide, W, H, {x: 200, y: 200, color: G, gap: 10}); ok(at(wide, 5, 5) === G, 'a ring that is wide open holds nothing');
    for (const opaque of [false, true]) {
        const a = ring(0, opaque); Core.pour(a, W, H, {x: 200, y: 200, color: G, gap: 10}); let pale = 0;
        for (let y = 90; y < 310; y++) for (let x = 90; x < 310; x++) if (Math.hypot(x - 200, y - 200) < 110) { const p = a[y * W + x]; if (p >>> 24 < 250 || ((p & 255) > 0x60 && (p >> 8 & 255) > 0xc8 && (p >> 16 & 255) > 0x90)) pale++; }
        ok(!pale, `no pale seam between paint and line (${opaque ? 'over older paint' : 'on bare paper'})`, pale);
    }
    const dark = new Uint8Array(W * H); for (let y = 0; y < H; y++) for (let x = 196; x < 204; x++) dark[y * W + x] = 255;
    const reg = Core.regions(dark, W, H, 3), px = new Uint32Array(W * H), box = Core.pour(px, W, H, {x: 50, y: 50, color: G, of: reg.of});
    ok(reg.count === 2 && box.x === 0 && box.x + box.w >= 198 && box.x + box.w <= 200, 'on a page the paint ends under the line', box);
    ok(Core.pour(px, W, H, {x: -4, y: 9999, color: G}) === null, 'a tap beside the sheet does nothing');
    const big = new Uint32Array(1400 * 1400), t = performance.now(); Core.pour(big, 1400, 1400, {x: 9, y: 9, color: G, gap: 22}); ok(performance.now() - t < 2500, 'a whole sheet takes a moment, not seconds', Math.round(performance.now() - t) + ' ms');
}

const TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml'};
const server = createServer((q, r) => { const f = join(ROOT, decodeURIComponent(new URL(q.url, 'http://x').pathname)); if (!f.startsWith(ROOT) || !existsSync(f) || !statSync(f).isFile()) return r.writeHead(404).end(); r.writeHead(200, {'content-type': TYPES[extname(f)] || 'application/octet-stream'}).end(readFileSync(f)); });
await new Promise(go => server.listen(0, '127.0.0.1', go));
const URL0 = `http://127.0.0.1:${server.address().port}/tools/drawing_for_kids.html`, browser = await chromium.launch(), PHONE = {viewport: {width: 390, height: 664}, isMobile: true, hasTouch: true};
const thrown = [];
async function visit(query = '', init, as = PHONE) {
    const c = await browser.newContext({...as, reducedMotion: 'reduce', acceptDownloads: true}), p = await c.newPage(); p.on('pageerror', e => thrown.push(e.message)); p.on('dialog', d => d.accept());
    await c.route(u => u.hostname !== '127.0.0.1' && /^http/.test(u.protocol), r => r.abort()); if (init) await p.addInitScript(init);
    await p.goto(URL0 + query); await p.waitForFunction(() => typeof keeper !== 'undefined' && keeper);
    const cdp = await c.newCDPSession(p), touch = (type, pts = []) => cdp.send('Input.dispatchTouchEvent', {type, touchPoints: pts.map(([x, y, id = 0, radiusX = 12]) => ({x, y, id, radiusX, radiusY: radiusX}))});
    // sheet coordinates (0-1) to the screen
    const xy = (u, v) => p.evaluate(([u, v]) => { const r = sheet.getBoundingClientRect(); return [r.left + r.width * u, r.top + r.height * v]; }, [u, v]);
    const line = async (...pts) => { const q = []; for (const [u, v] of pts) q.push(await xy(u, v)); await touch('touchStart', [q[0]]); for (const a of q.slice(1)) await touch('touchMove', [a]); await touch('touchEnd'); };
    const ring = (u, v, r) => p.evaluate(() => D.w / D.h).then(a => line(...Array.from({length: 41}, (_, i) => [u + r * Math.cos(i * Math.PI / 20), v + r * a * Math.sin(i * Math.PI / 20)])));
    const tap = (u, v) => line([u, v]);
    const color = n => p.evaluate(n => document.querySelector(`#colors [aria-label="${n}"]`).click(), n), tool = t => p.evaluate(t => { S.tool = t; marks(); }, t);
    // what is seen at a place of the sheet, and how much of the sheet is painted
    const see = (u, v) => p.evaluate(([u, v]) => { const c = flat(), d = c.getContext('2d').getImageData(Math.floor(u * (D.w - 1)), Math.floor(v * (D.h - 1)), 1, 1).data; return '#' + [d[0], d[1], d[2]].map(n => n.toString(16).padStart(2, '0')).join(''); }, [u, v]);
    const ink = () => p.evaluate(() => { const d = P.getImageData(0, 0, D.w, D.h).data; let n = 0, x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1; for (let i = 3; i < d.length; i += 4) if (d[i] > 20) { n++; const q = i >> 2, x = q % D.w, y = q / D.w | 0; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } return {n, box: [x0, y0, x1, y1]}; });
    const page = async id => { await p.evaluate(id => { book(); document.querySelector(`[data-page="${id}"]`).click(); }, id); await p.waitForTimeout(60); };
    return {c, p, touch, xy, line, ring, tap, color, tool, see, ink, page, settle: ms => p.waitForTimeout(ms), close: () => c.close()};
}

const PARTS = {
    async pages() {
        const v = await visit(), all = await v.p.evaluate(() => Object.keys(PAGES).map(id => { const c = make(700, 700, true); try { drawPage(c, id, 700, 700); } catch (e) { return {id, error: e.message}; } const px = c.getImageData(0, 0, 700, 700).data, dark = new Uint8Array(490000); for (let i = 0; i < dark.length; i++) dark[i] = 255 - px[i * 4]; const a = Core.regions(dark, 700, 700, 0); return {id, button: !!document.querySelector(`#pages [data-page="${id}"]`), areas: a.size.filter(n => n > 250).length, most: Math.max(...a.size) / 490000, black: dark.filter(q => q > 128).length / 490000}; }));
        ok(all.length >= 35 && all.every(a => !a.error && a.button), `${all.length} pages draw and have their button`, all.filter(a => a.error || !a.button));
        ok(all.every(a => a.areas >= 8), 'each has eight or more areas to colour', all.filter(a => a.areas < 8)); ok(all.every(a => a.most < .72), 'on none is nearly all of it one area', all.filter(a => a.most >= .72)); ok(all.every(a => a.black > .03 && a.black < .3), 'each is lines on white', all.filter(a => a.black <= .03 || a.black >= .3));
        ok(await v.p.evaluate(() => document.querySelectorAll('#pages [data-page]').length === Object.keys(PAGES).length + 1 && !document.querySelector('#book').hidden), 'the book lies open on a first visit, with a blank sheet before the pages');
        await v.close();
        const w = await visit('?page=rocket'); ok(await w.p.evaluate(() => D.page === 'rocket' && document.querySelector('#book').hidden), '?page=rocket opens the rocket'); await w.close();
        const x = await visit('?page=constructor'); ok(await x.p.evaluate(() => !document.querySelector('#book').hidden && D.page === ''), 'an unknown page opens the book'); await x.close();
    },
    async hands() {
        const v = await visit(); await v.page(''); await v.color('Red');
        const [ax, ay] = await v.xy(.1, .1), [bx, by] = await v.xy(.9, .9);
        await v.touch('touchStart', [[ax, ay]]); await v.touch('touchStart', [[ax, ay], [bx, by, 1]]);
        for (let i = 1; i < 12; i++) await v.touch('touchMove', [[ax + i * 12, ay], [bx - i % 3, by, 1]]); await v.touch('touchEnd'); await v.settle(60);
        ok(await v.see(.5, .5) === '#ffffff' && await v.see(.3, .1) === '#e8352e' && await v.see(.9, .9) === '#e8352e', 'two fingers draw two lines, and none between them');
        const n = (await v.ink()).n; await v.touch('touchStart', [[bx, ay, 2, 60]]); await v.touch('touchMove', [[bx - 90, ay + 60, 2, 60]]); await v.touch('touchEnd'); ok((await v.ink()).n === n, 'the side of a hand draws nothing');
        await v.page('cat'); await v.tool('brush'); await v.color('Blue'); await v.tool('brush'); await v.line([.02, .5], [.98, .5]); await v.settle(60);
        const s = await v.p.evaluate(() => { const y = D.h >> 1, of = regions.of, d = P.getImageData(0, 0, D.w, D.h).data, home = of[Math.round(.03 * D.w) + y * D.w]; let out = 0, inn = 0; for (let i = 0; i < of.length; i++) if (d[i * 4 + 3] > 20) of[i] === home ? inn++ : out++; return {out, inn}; }); ok(s.inn > 5000 && s.out === 0, 'a line begun in the sky stays in the sky', s);
        await v.p.evaluate(() => { S.inside = false; }); await v.line([.02, .5], [.98, .5]); ok(await v.p.evaluate(() => P.getImageData(D.w >> 1, D.h >> 1, 1, 1).data[3]) === 255, 'and goes across once that is switched off');
        await v.page(''); await v.color('Green'); await v.tool('pencil'); await v.p.click('#do-mirror'); await v.line([.2, .3], [.2, .6]); ok(await v.see(.2, .4) === await v.see(.8, .4) && await v.see(.8, .4) === '#2b9a4b', 'the mirror draws on both sides'); await v.p.click('#do-mirror');
        for (const t of ['pencil', 'crayon', 'brush', 'spray', 'sticker', 'shape']) { await v.page(''); await v.tool(t); await v.line([.4, .5], [.5, .5], [.6, .5]); await v.settle(120); if (t === 'sticker') await v.p.evaluate(() => { stuck = []; }); const i = await v.ink(); ok(i.n > 800, `${t} leaves something on the sheet`, i); await v.tool('eraser'); await v.p.evaluate(() => { S.size = 3; }); for (let y = .3; y < .75; y += .05) await v.line([.05, y], [.95, y]); ok((await v.ink()).n < i.n / 10, `and the eraser takes the ${t} off`); await v.p.evaluate(() => { S.size = 1; }); }
        // the sheet is the biggest thing in every window; an exactly square one once got the rules for wide and for tall at the same time
        for (const [w, h] of [[800, 800], [700, 700], [500, 500], [799, 800], [801, 800], [1024, 1024], [320, 568], [568, 320], [1920, 1080]]) { await v.p.setViewportSize({width: w, height: h}); await v.settle(250);
            const [part, hit] = await v.p.evaluate(() => { const r = sheet.getBoundingClientRect(), all = [...document.querySelectorAll('.tools button,.does button,.colors button')].map(b => b.getBoundingClientRect()); return [Math.max(r.width / innerWidth, r.height / innerHeight), all.filter(b => b.left < -1 || b.top < -1 || b.right > innerWidth + 1 || b.bottom > innerHeight + 1 || (b.left < r.right - 1 && b.right > r.left + 1 && b.top < r.bottom - 1 && b.bottom > r.top + 1)).length]; });
            ok(part > .5 && !hit, `a window of ${w} x ${h}: a large sheet, and every button beside it`, [part, hit]); }
        await v.close();
    },
    async sheet() {
        const v = await visit(); await v.page(''); await v.color('Blue'); await v.ring(.5, .5, .3); const before = await v.ink(), shape = i => (i.box[2] - i.box[0]) / (i.box[3] - i.box[1]);
        await v.p.setViewportSize({width: 750, height: 340}); await v.settle(200); await v.tool('pencil'); await v.line([.05, .05], [.1, .05]); await v.p.setViewportSize({width: 390, height: 664}); await v.settle(200);
        const r = await v.p.evaluate(() => { const q = sheet.getBoundingClientRect(); return Math.abs(q.width / q.height - D.w / D.h); }); await v.p.click('#do-undo'); const after = await v.ink();
        ok(Math.abs(shape(before) - 1) < .05 && JSON.stringify(after) === JSON.stringify(before) && r < .01, 'a circle stays a circle when the phone is turned, drawn on and turned back', {before, after, r});
        await v.tool('fill'); await v.color('Yellow'); await v.tap(.05, .05); await v.settle(60); ok(await v.see(.05, .05) === '#ffd21f' && await v.see(.5, .5) === '#ffffff', 'paint poured around the circle stays out of it');
        await v.p.click('#do-undo'); ok(await v.see(.05, .05) === '#ffffff', 'undo takes it back'); await v.p.click('#do-redo'); ok(await v.see(.05, .05) === '#ffd21f', 'redo pours it again');
        await v.page('fish'); ok(await v.p.evaluate(() => D.page === 'fish' && !D.painted), 'a page from the book lies on the table'); await v.p.click('#do-undo'); ok(await v.see(.05, .05) === '#ffd21f' && await v.p.evaluate(() => D.page === ''), 'undo brings back the drawing it replaced'); await v.p.click('#do-redo');
        await v.color('Red'); await v.tool('fill'); await v.tap(.5, .5); await v.p.click('#do-undo'); await v.settle(30); ok(await v.p.evaluate(() => D.page === 'fish' && !D.painted && L.getImageData(0, 0, D.w, D.h).data.some((q, i) => i % 4 === 3 && q)), 'undo on a page takes the paint and leaves its lines');
        await v.tool('fill'); await v.tap(.5, .5); const red = await v.ink(); await v.p.evaluate(() => { document.querySelector('#papers [data-c="#1a1a2e"]').click(); }); const night = await v.ink(); ok(night.n === red.n && await v.p.evaluate(() => D.paper) === '#1a1a2e', 'another colour of paper keeps the drawing');
        const same = await v.p.evaluate(() => steps.length); await v.tap(.5, .5); ok(await v.p.evaluate(() => steps.length) === same, 'pouring the colour that is there is no step to undo');
        await v.tap(.02, .02); ok(await v.p.evaluate(() => D.painted), 'the bucket works on dark paper'); for (let i = 0; i < 90; i++) await v.p.evaluate(() => { touch(0, 0, D.w, D.h); commit(); }); ok(await v.p.evaluate(() => steps.reduce((a, s) => a + weight(s), 0) <= ROOM && steps.length > 3), 'undo keeps within its memory'); await v.close();
    },
    async keep() {
        const v = await visit(); await v.page('owl'); await v.color('Purple'); await v.tool('fill'); await v.tap(.5, .62); await v.settle(700); const was = await v.ink();
        await v.p.reload(); await v.settle(500); ok(JSON.stringify(await v.ink()) === JSON.stringify(was) && await v.p.evaluate(() => D.page === 'owl' && document.querySelector('#book').hidden), 'a coloured page is there after a reload');
        await v.page(''); await v.tool('pencil'); await v.line([.2, .2], [.8, .8]); await v.p.click('#do-more'); await v.p.waitForSelector('#mine img', {timeout: 5000}); ok(await v.p.locator('#mine img').count() === 1, 'the one before lies in "My pictures"');
        await v.p.click('#mine button'); await v.settle(500); ok(JSON.stringify(await v.ink()) === JSON.stringify(was) && await v.p.evaluate(() => D.page === 'owl'), 'and comes back as it was'); await v.p.click('#do-more'); await v.settle(500); ok(await v.p.locator('#mine img').count() === 1, 'while the other one takes its place');
        await v.p.goto(URL0 + '?page=lion'); await v.settle(700); ok(await v.p.evaluate(() => D.page) === 'lion', 'a link to a page opens it'); await v.page('owl'); await v.settle(700); await v.p.reload(); await v.settle(500); ok(await v.p.evaluate(() => D.page) === 'owl', 'and a reload does not bring it a second time'); await v.p.click('#do-more'); await v.settle(500); ok(await v.p.locator('#mine img').count() === 2, 'and what lay on the table is in "My pictures"'); await v.p.click('.bin'); await v.p.click('.yes:visible'); await v.settle(300);
        await v.p.click('.bin'); await v.p.click('.yes:visible'); await v.settle(400); ok(await v.p.locator('#mine img').count() === 0, '"Throw away" beside the bin throws a picture away');
        await v.p.keyboard.press('Escape'); await v.p.click('#do-more'); await v.settle(400); await v.p.locator('.back').first().click(); await v.settle(400); await v.p.click('.bin'); await v.p.click('.bin'); await v.settle(200); ok(await v.p.locator('#mine img').count() === 1, 'two quick taps on the bin throw nothing away, and "Put it back" brings it back'); await v.p.click('.bin'); await v.p.click('.yes:visible'); await v.settle(300);
        const got = v.p.waitForEvent('download'); await v.p.keyboard.press('Escape'); await v.p.evaluate(() => { Object.defineProperty(navigator, 'canShare', {value: undefined}); }); await v.p.click('#do-save'); const f = await got; ok(/^owl-coloring-page-\d{8}-\d{6}\.png$/.test(f.suggestedFilename()), 'Save gives a file', f.suggestedFilename()); await v.close();
        const url = await (async () => { const w = await visit(); const u = await w.p.evaluate(() => { const c = document.createElement('canvas'); c.width = 390; c.height = 592; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 390, 592); x.fillStyle = '#4D96FF'; x.fillRect(100, 100, 100, 200); return c.toDataURL(); }); await w.close(); return u; })();
        const old = await visit('', `if (!localStorage.getItem('kept.drawing_for_kids')) localStorage.setItem('kept.drawing_for_kids', ${JSON.stringify(JSON.stringify({v: 1, address: '', work: url}))})`); await old.settle(400);
        const a = await old.p.evaluate(() => [D.w / D.h, D.painted, localStorage.getItem('kept.drawing_for_kids').slice(0, 60)]); ok(Math.abs(a[0] - 390 / 592) < .01 && a[1] && await old.see(.38, .3) === '#4d96ff', 'a drawing kept by the old page opens whole', a); await old.close();
        for (const bad of ['{"v":2,"w":9e9}', '"data:text/html,x"', '{"v":2,"w":900,"h":900,"page":"constructor","paper":"#ffffff","paint":null}']) { const w = await visit('', `localStorage.setItem('kept.drawing_for_kids', '{"v":1,"address":"","work":${bad}}')`); ok(await w.p.evaluate(() => !D.painted), `a damaged one starts afresh: ${bad.slice(0, 28)}`); await w.close(); }
    },
    async sticker() {
        const v = await visit(), lines = () => v.p.evaluate(() => { const d = L.getImageData(0, 0, D.w, D.h).data; let n = 0; for (let i = 3; i < d.length; i += 4) n += d[i] > 128; return n; });
        await v.page('unicorn'); const whole = await lines(); await v.tool('sticker'); await v.tap(.4, .55); await v.settle(60); const cutOut = await lines(); ok(cutOut < whole - 400, 'a sticker lies on top of the lines of a page', {whole, cutOut});
        await v.settle(700); await v.p.reload(); await v.settle(600); ok(Math.abs(await lines() - cutOut) < 60, 'also after a reload', await lines());
        await v.tool('eraser'); await v.p.evaluate(() => { S.size = 3; }); for (let y = .35; y < .8; y += .04) await v.line([.1, y], [.8, y]); await v.settle(60); ok(Math.abs(await lines() - whole) < 400, 'the eraser brings the lines back', {whole, now: await lines()});
        const all = await v.p.evaluate(() => steps.length); for (let i = 0; i < all; i++) await v.p.click('#do-undo'); ok(Math.abs(await lines() - cutOut) < 60, 'and undo the sticker');
        await v.page('unicorn'); await v.color('Pink'); await v.tool('fill'); await v.tap(.45, .65); await v.settle(60); const px = () => v.p.evaluate(() => [P, L].map(c => { const d = c.getImageData(0, 0, D.w, D.h).data; let n = 0; for (let i = 0; i < d.length; i++) n = (n * 31 + (d[i] >> 3)) | 0; return n; }).join()), before = await px(), pink = () => { const o = regions.of, n = o[(D.w * .45 | 0) + (D.h * .65 | 0) * D.w], d = P.getImageData(0, 0, D.w, D.h).data; let bad = 0; for (let i = 0; i < o.length; i++) if (o[i] === n && (Math.abs(d[i * 4] - 255) > 6 || Math.abs(d[i * 4 + 1] - 122) > 6)) bad++; return bad; }, plain = await v.p.evaluate(pink);
        await v.tool('sticker'); await v.tap(.42, .6); await v.settle(60); const on = await px(); await v.tool('eraser'); await v.tap(.42, .6); await v.settle(60); const off = Math.abs(await v.p.evaluate(pink) - plain);
        ok(on !== before && off < 200 && Math.abs(await lines() - whole) < 400, 'one touch with the eraser takes the whole sticker off, and the colour under it is there', off); await v.p.click('#do-undo'); ok(await px() === on, 'undo puts it on again'); await v.p.click('#do-undo'); ok(await px() === before, 'and off'); await v.p.click('#do-redo'); await v.tap(.42, .6); await v.settle(60); ok(await px() !== on, 'after redo it comes off again');
        await v.page('cat'); await v.tool('sticker'); await v.p.evaluate(() => { S.size = 1; }); await v.tap(.3, .3); await v.settle(60); const [n0, i0] = [await v.p.evaluate(() => stuck.filter(s => s.on).length), await v.ink()]; await v.line([.3, .3], [.4, .4], [.7, .7]); await v.settle(60);
        const now = await v.p.evaluate(() => stuck.filter(s => s.on).map(s => [s.x / D.w, s.y / D.h])), i1 = await v.ink(); ok(n0 === 1 && now.length === 1 && Math.abs(now[0][0] - .7) < .02 && Math.abs(i1.n - i0.n) < i0.n / 20 && i1.box[0] > i0.box[2] - 5, 'a sticker that is pulled moves', {now, i0, i1});
        await v.p.click('#do-undo'); ok(JSON.stringify(await v.ink()) === JSON.stringify(i0), 'and one undo puts it where it was');
        await v.tool('eraser'); await v.line([.05, .3], [.3, .3], [.95, .3]); await v.settle(60); ok(await v.p.evaluate(() => !stuck.some(s => s.on)) && (await v.ink()).n < 50, 'an eraser that runs into it takes it off whole', await v.ink());
        const at0 = v.p.url(); for (let i = 0; i < 4; i++) { await v.p.click('#do-size'); await v.p.keyboard.press('Escape'); await v.settle(120); } await v.settle(900); ok(v.p.url() === at0, 'panels opened and closed quickly do not leave the page'); await v.close();
        const w = await visit(), fill = async (x, y, c) => { await w.color(c); await w.tool('fill'); await w.tap(x, y); await w.settle(60); }, shelf = () => w.p.evaluate(() => [...document.querySelectorAll('#shelf button')].map(b => b.getAttribute('aria-label')).join());
        await w.page('cat'); await fill(.5, .4, 'Red'); await w.page('dog'); await w.p.click('#do-undo'); ok(await w.p.evaluate(() => D.page === 'cat' && D.painted), 'undo right after opening a page goes back to the picture before');
        await w.page('dog'); await fill(.5, .75, 'Green'); await fill(.05, .4, 'Blue'); const dog = await w.ink(); for (let i = 0; i < 6; i++) await w.p.evaluate(() => doUndo());
        ok(await w.p.evaluate(() => D.page === 'dog' && !D.painted && document.querySelector('#do-undo').disabled), 'undo pressed again and again stops where the picture began'); for (let i = 0; i < 2; i++) await w.p.click('#do-redo'); ok(JSON.stringify(await w.ink()) === JSON.stringify(dog), 'and redo brings all of it back');
        await w.page('fish'); await w.p.click('#do-undo'); await fill(.05, .1, 'Yellow'); await w.p.click('#do-pages'); await w.settle(500); ok(/cat/.test(await shelf()), 'the earlier picture is on the shelf in the book', await shelf()); await w.p.click('#shelf button:not(.now)'); await w.settle(500); const open = await w.p.evaluate(() => D.page); await w.p.click('#do-undo'); await w.settle(100); ok(open !== await w.p.evaluate(() => D.page) && await w.p.evaluate(() => D.painted), 'undo leads back from a picture that was opened', open); await w.p.evaluate(() => { while (D.page !== 'dog') doUndo(); }); await w.p.click('#do-pages'); await w.settle(500);
        await w.p.click('#shelf .again'); await w.settle(300); ok(await w.p.evaluate(() => D.page === 'dog' && !D.painted), '"Start again" gives the page afresh'); await w.p.click('#do-pages'); await w.settle(500); ok(/dog/.test(await shelf()) && /cat/.test(await shelf()), 'and keeps the one before', await shelf());
        await w.page('rocket'); await fill(.05, .5, 'Purple'); await w.p.evaluate(() => { for (let i = 0; i < 6; i++) doUndo(); }); ok(await w.p.evaluate(() => !D.painted), 'a picture undone to the empty page'); await w.page('owl'); await w.p.click('#do-pages'); await w.settle(500); ok(/rocket/.test(await shelf()), 'is kept when another page is opened', await shelf());
        await w.page('owl'); await fill(.05, .1, 'Red'); await w.p.reload(); await w.settle(600); ok(await w.p.evaluate(() => S.color === '#e8352e' && document.querySelector('#colors [aria-checked=true]').getAttribute('aria-label') === 'Red'), 'the crayon is still the red one after a reload'); await w.close();
        const k = await visit(); await k.p.keyboard.press('Tab'); ok(await k.p.evaluate(() => document.activeElement.dataset.page === ''), 'the first Tab goes into the book, not behind it'); await k.p.keyboard.press('ArrowRight'); await k.p.keyboard.press('Enter'); await k.settle(200); ok(await k.p.evaluate(() => D.page) === 'cat', 'arrows and Enter choose a page');
        await k.p.click('#do-shapes, [data-tool="shape"]'); await k.p.goBack(); await k.settle(200); ok(await k.p.evaluate(() => document.querySelector('#shapes').hidden && location.href.includes('drawing_for_kids')), 'Back closes a panel and stays on the page'); await k.close();
    },
    async paper() {
        const v = await visit(); await v.page('castle'); const size = async () => { await v.p.evaluate(() => dispatchEvent(new Event('beforeprint'))); const r = await v.p.evaluate(() => { const c = document.querySelector('#print canvas'); return [c.width, c.height, [...document.styleSheets].map(s => s.cssRules[0].cssText).find(t => t.startsWith('@page'))]; }); return r; };
        const a = await size(); ok(a[1] / a[0] > 1.4 && /portrait/.test(a[2]), 'an untouched page fills a sheet of paper', a); await v.p.evaluate(() => dispatchEvent(new Event('afterprint'))); await v.color('Red'); await v.tap(.5, .9); const b = await size(), d = await v.p.evaluate(() => [D.w, D.h]); ok(b[0] === d[0] && b[1] === d[1], 'a coloured one prints as it is', [b, d]);
        await v.p.evaluate(() => dispatchEvent(new Event('afterprint'))); const pdf = await v.p.pdf({printBackground: false, format: 'A4'}); ok((pdf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) || []).length === 1, 'on one sheet'); await v.close();
    }
};
await Promise.all(Object.keys(PARTS).filter(part).map(k => PARTS[k]().catch(e => ok(false, `${k} ran to its end`, e.message.split('\n')[0]))));
ok(!thrown.length, 'nothing was thrown', thrown); await browser.close(); server.close();
console.log(`${passed} passed, ${failed} failed`); process.exit(failed ? 1 : 0);
