#!/usr/bin/env node
// Test suite for tools/passport_photo.html (Passport Photo Maker).
//
// The page promises a photo an office takes: the head at the size its rule names, the file within its pixels and kilobytes,
// the print at its true size. And it promises to say so when the photo cannot give that, or when the office takes no photo
// from home at all. The numbers of the rules stand here a second time, typed from the offices' pages, so that a slip in the page shows.
//
//   node test/passport_photo.mjs              # everything; `page` needs Chromium
//   node test/passport_photo.mjs core         # without a browser
//
//   core   the rules; the cut on 6,000 random photos and faces, held against the rule and the photo's corners by sums of its
//          own; when it says there is too little photo, no allowed cut exists; file sizes; density in the JPEG; sheets (no photo
//          overlaps another or leaves the paper); the PDF's cross references; sizes as people type them; the wall behind the head
//   page   in Chromium: a face is found, a sideways photo turned and the lines set, and called a guess until a line is moved; with
//          pretend photos without a face, or without data/facefinder, nothing is saved before both lines are set by hand; the saved file has the pixels, density and
//          weight of its rule and the head where the lines were, sheet and PDF measure right, UK and France offer no cut
import {readFileSync} from 'node:fs';
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import vm from 'node:vm';

const root = new URL('../', import.meta.url), html = readFileSync(new URL('tools/passport_photo.html', root), 'utf8');
const box = {module: {exports: {}}, Uint8Array};
vm.runInNewContext(html.match(/<script id="core">([\s\S]*?)<\/script>/)[1], box);
const C = box.module.exports, pick = process.argv.slice(2).filter(a => !a.startsWith('--')), on = s => !pick.length || pick.includes(s);
let passed = 0, failed = 0;
const ok = (cond, what) => { if (cond) passed++; else { failed++; console.log('FAIL ' + what); } };
const near = (a, b, t) => Math.abs(a - b) <= t;

if (on('core')) {
    // id: width, height in mm, head from, to in mm, least pixels, most pixels, least and most KB
    const RULE = {
        us: [50.8, 50.8, 25.4, 35], 'us-visa': [50.8, 50.8, 25.4, 35, [600, 600], [1200, 1200], 0, 240], india: [35, 45, 36, 38.25, [630, 810], [630, 810]],
        schengen: [35, 45, 32, 36], 'india-visa': [50.8, 50.8, 25.4, 38, [350, 350], [1000, 1000], 10, 300], oci: [51, 51, 38, 43, [200, 200], [900, 900], 0, 200],
        'canada-visa': [35, 45, 31, 36], 'china-visa': [33, 48, 28, 33], 'japan-visa': [35, 45, 32, 36], 'nz-visa': [37.5, 50, 35, 40, [900, 1200], [2250, 3000], 500, 3000],
        australia: [35, 45, 32, 36], nz: [37.5, 50, 35, 40, [900, 1200], [4500, 6000], 250, 5000], singapore: [35, 45, 25, 35, [400, 514], [400, 514], 0, 60], '35x45': [35, 45, 32, 36]
    };
    for (const [id, r] of Object.entries(RULE)) {
        const s = C.spec(id);
        ok(s && s.w === r[0] && s.h === r[1] && s.head[0] === r[2] && s.head[1] === r[3], `${id}: size and head`);
        ok(JSON.stringify(s.px || null) === JSON.stringify(r[4] ? [r[4], r[5]] : null), `${id}: pixels`);
        ok(JSON.stringify(s.kb || null) === JSON.stringify(r[7] ? [r[6], r[7]] : null), `${id}: kilobytes`);
        ok(s.aim > s.head[0] && s.aim < s.head[1], `${id}: aims within the rule`);
    }
    const make = C.SPECS.filter(s => s.how === 'make' && !s.custom);
    ok(make.length === Object.keys(RULE).length, 'every size that is cut here is held to its rule');
    for (const s of C.SPECS) if (s.src) ok(/^https:\/\//.test(s.src[1]) && s.src[0], `${s.id}: names its source`); else ok(s.group === 'By size', `${s.id}: only a bare size has no source`);
    // Whether the hair counts, in the offices' words: state.gov "from the top of the head, including the hair"; canada.ca "the point where the skull would be"
    const TOP = {hair: ['us', 'us-visa', 'india-visa', 'oci', 'nz', 'nz-visa'], skull: ['schengen', 'canada-visa', 'australia', 'singapore'], unsaid: ['china-visa', 'japan-visa', 'india']};
    for (const [top, ids] of Object.entries(TOP)) for (const id of ids) ok(C.spec(id).top === top, `${id}: the head ends at the ${top}`);
    for (const id of ['uk', 'ireland']) ok(C.spec(id).how === 'original', `${id} wants the untouched photo`);
    for (const id of ['canada', 'france', 'germany']) ok(C.spec(id).how === 'shop', `${id} takes no photo from home`);

    // Random photos and faces. The corners are turned back by hand here.
    let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    const inside = (x, y, W, H, a) => { const u = (x - W / 2) * Math.cos(-a) - (y - H / 2) * Math.sin(-a), v = (x - W / 2) * Math.sin(-a) + (y - H / 2) * Math.cos(-a); return Math.abs(u) <= W / 2 + 1 && Math.abs(v) <= H / 2 + 1; };
    let fine = 0, short = 0, wrong = 0, lazy = 0;
    for (let i = 0; i < 6000; i++) {
        const s = make[i % make.length], W = 300 + rnd() * 5000, H = 300 + rnd() * 5000, a = rnd() < .5 ? 0 : (rnd() - .5) * .5, hh = H * (.08 + rnd() * .6), top = rnd() * (H - hh), f = {cx: W * (.2 + rnd() * .6), top, chin: top + hh};
        const r = C.cut(s, f, W, H, a), k = hh / r.head;
        const corners = c => [[c.x, c.y], [c.x + c.w, c.y], [c.x, c.y + c.h], [c.x + c.w, c.y + c.h]].every(([x, y]) => inside(x, y, W, H, a));
        if (r.ok) {
            fine++;
            const head = hh / r.h * s.h;                                  // measured in the picture that comes out
            const eyes = (r.y + r.h - (top + hh * (s.top === 'hair' ? .535 : .5))) / r.h * s.h;
            if (!corners(r) || head < s.head[0] - 1e-6 || head > s.head[1] + 1e-6 || !near(r.w / r.h, s.w / s.h, 1e-9) || r.y >= top || r.y + r.h <= top + hh || !near(r.x + r.w / 2, f.cx, r.w * .031) || (s.eyes && (eyes < s.eyes[0] - 1e-6 || eyes > s.eyes[1] + 1e-6))) wrong++;
        } else {
            short++;
            if (!r.short.length) wrong++;
            // Is there really none? The largest head allowed needs the least photo.
            const kk = hh / s.head[1], w = s.w * kk, h = s.h * kk;
            for (let g = .15; g <= .75; g += .05) if (corners({x: f.cx - w / 2, y: top - (h - hh) * g, w, h}) && !s.eyes) { lazy++; break; }
        }
    }
    ok(wrong === 0, `${wrong} of 6000 cuts break the rule or leave the photo`);
    ok(lazy <= short * .02, `${lazy} of ${short} refusals although a cut was there`);
    ok(fine > 1500 && short > 1000, `both kinds came up: ${fine} cut, ${short} refused`);
    const s35 = C.spec('schengen');
    ok(C.cut(s35, {cx: 500, top: 5, chin: 405}, 1000, 1000, 0).short?.join() === 'above', 'a head at the upper edge: too little photo above it');
    ok(C.cut(s35, {cx: 60, top: 300, chin: 700}, 1000, 1000, 0).short?.join() === 'left', 'a face at the left edge: too little photo on the left');

    const big = {cx: 2000, top: 900, chin: 2100}, size = (id, W = 4000) => { const s = C.spec(id), f = W / 4000; return C.outSize(s, C.cut(s, {cx: 2000 * f, top: 900 * f, chin: 2100 * f}, W, W, 0)); };
    ok(size('us-visa').w === 1200 && size('us-visa').h === 1200 && size('us-visa', 400).w === 600, 'US visa: never above 1200 pixels nor below 600');
    ok(size('india').w === 630 && size('india').h === 810 && size('singapore').h === 514, 'fixed pixels are met to the pixel');
    ok(near(size('us').dpi, size('us').w / 2, 1), 'two inches: the density is half the pixels');

    const jf = new Uint8Array([0xFF, 0xD8, 0xFF, 0xE0, 0, 16, 0x4A, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0, 0xFF, 0xD9]), bare = new Uint8Array([0xFF, 0xD8, 0xFF, 0xDB, 0, 2, 0xFF, 0xD9]);
    const dens = b => b[13] === 1 && b[14] * 256 + b[15] === 600 && b[16] * 256 + b[17] === 600;
    ok(dens(C.setDpi(jf, 600)) && jf[13] === 0 && C.setDpi(jf, 600).length === jf.length, 'density written into a JFIF head, the original untouched');
    ok(dens(C.setDpi(bare, 600)) && C.setDpi(bare, 600).length === bare.length + 18, 'and into a JPEG without one');

    for (const paper of C.PAPERS) for (const s of make.filter(s => s.print)) {
        const sh = C.sheet(paper, s), bad = [];
        if (!sh) { ok(false, `${s.id} on ${paper.id}`); continue; }
        sh.at.forEach((p, i) => {
            if (p.x < 0 || p.y < 0 || p.x + s.w > sh.w || p.y + s.h > sh.h) bad.push('off the paper');
            if (p.y + s.h > sh.ruler.y) bad.push('on the ruler');
            sh.at.slice(i + 1).forEach(q => { if (Math.abs(p.x - q.x) < s.w && Math.abs(p.y - q.y) < s.h) bad.push('overlap'); });
        });
        if (sh.ruler.len !== 50 || sh.ruler.x < 0 || sh.ruler.x + 50 > sh.w || sh.ruler.y > sh.h) bad.push('ruler');
        for (const m of C.marks(sh, s)) for (const p of sh.at) if (m[0] < p.x + s.w && m[2] > p.x && m[1] < p.y + s.h && m[3] > p.y) bad.push('a mark crosses a photo');
        ok(!bad.length, `${s.id} on ${paper.id}: ${[...new Set(bad)]}`);
    }
    ok(C.sheet(C.PAPERS[0], s35).at.length === 8 && C.sheet(C.PAPERS[0], C.spec('us')).at.length === 2, 'a 4×6 holds eight of 35 × 45 mm, two of 2 × 2 in');
    ok(C.sheet(C.PAPERS[0], C.customSpec('150', '190', 'mm', 70, 0)) === null, 'too large for the paper');
    const doc = Buffer.from(C.pdf(bare, 1200, 1200, C.sheet(C.PAPERS[2], C.spec('us')), C.spec('us'), 'a (b)')).toString('latin1');
    const table = [...doc.slice(doc.indexOf('\nxref\n')).matchAll(/(\d{10}) 00000 n/g)].map(m => +m[1]);
    ok(table.length === 6 && table.every((o, i) => doc.startsWith(`${i + 1} 0 obj`, o)) && doc.startsWith('xref', +doc.match(/startxref\n(\d+)/)[1]), 'the PDF\'s table points at its objects');
    ok(doc.includes('144.000 0 0 144.000') && doc.includes('/MediaBox [0 0 612.000 792.000]') && doc.includes('a \\(b\\)'), 'two inches are 144 points on Letter paper');

    const L = t => { const r = C.parseLength(t); return r && r.n + r.unit; };
    for (const [t, w] of [['35', '35'], [' 3,5 cm ', '3.5cm'], ['2in', '2in'], ['2"', '2in'], ['600 PX', '600px'], ['', null], ['0', null], ['-3', null], ['abc', null], ['3x4', null]]) ok(L(t) === w, `"${t}" reads as ${w}, got ${L(t)}`);
    ok(near(C.customSpec('4,5', '5,5 cm', 'cm', 70, 0).h, 55, 1e-9) && C.customSpec('600', '800', 'px', 70, 100).px[0].join() === '600,800' && C.customSpec('600', '800', 'px', 70, 100).kb[1] === 100, 'other sizes in cm and in pixels');
    ok(C.cut(C.customSpec('3', '4', 'cm', 0, 0), {cx: 500, top: 100, chin: 900}, 1000, 1100, 0).ok && !C.cut(C.customSpec('3', '4', 'cm', 70, 0), {cx: 500, top: 100, chin: 900}, 1000, 1100, 0).ok, 'without a head share the cut follows the photo, with one it does not');
    ok(C.customSpec('x', '45', 'mm').err === 'w' && C.customSpec('35', '900', 'mm').err === 'h' && C.customSpec('35', '600 px', 'mm').err === 'h', 'and what cannot be one');

    const wall = (paint) => { const w = 210, h = 270, d = new Uint8ClampedArray(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const c = paint(x, y); d.set([c[0], c[1], c[2], 255], (y * w + x) * 4); } return C.background(d, w, h, 30, 230); };
    const says = (p, want) => C.backgroundSays(wall(p), want).ok;
    ok(says(() => [235, 235, 232], 'white') && says(() => [200, 202, 205], 'light') && !says(() => [120, 122, 121], 'white'), 'white and light grey walls pass, a dim one does not');
    ok(!says(() => [20, 20, 20], 'light') && !says(x => x < 100 ? [235, 235, 235] : [150, 150, 150], 'light') && !says((x, y) => y % 40 < 20 ? [240, 240, 240] : [170, 170, 170], 'light') && !says(() => [120, 190, 240], 'light'), 'dark, half in shadow, patterned, blue');
    const bun = (x, y) => (x - 105) ** 2 / 118 ** 2 + (y - 110) ** 2 / 105 ** 2 < 1 ? [90, 70, 50] : [232, 232, 230];
    ok(says(bun, 'light') && wall(bun).edge > .5 && wall(() => [232, 232, 230]).edge === 0, 'wide hair is not the wall, and is seen to reach the edge');
    ok(!says(() => [250, 250, 250], 'tint') && says(() => [225, 225, 220], 'tint'), 'New Zealand: light, but not white');
    const orig = (w, h, kb) => C.checkOriginal(C.spec('uk'), w, h, kb * 1000).every(c => c.ok);
    ok(orig(3024, 4032, 2500) && !orig(500, 700, 200) && !orig(3024, 4032, 12000) && !orig(4032, 3024, 2500), 'UK: the untouched photo against 600 × 750 and 50 KB to 10 MB');
}

if (on('page')) {
    const {chromium} = createRequire(import.meta.url)('playwright');
    const types = {html: 'text/html', js: 'text/javascript', json: 'application/json'};
    const server = createServer((q, r) => { try { const p = new URL(q.url, 'http://x').pathname.slice(1); r.writeHead(200, {'content-type': types[p.split('.').pop()] || 'application/octet-stream'}).end(readFileSync(new URL(p, root))); } catch { r.writeHead(404).end(); } });
    await new Promise(go => server.listen(0, '127.0.0.1', go));
    const url = `http://127.0.0.1:${server.address().port}/tools/passport_photo.html`, browser = await chromium.launch(), errors = [];
    // A pretend portrait: light wall with some grain, a head with a red cap line at y = 700 and a blue line for the chin at y = 1700, middle at x = 1500
    const maker = await browser.newPage(), portrait = Buffer.from((await maker.evaluate(() => {
        const c = document.createElement('canvas'); c.width = 3000; c.height = 4000; const x = c.getContext('2d');
        x.fillStyle = '#eceeed'; x.fillRect(0, 0, 3000, 4000); x.fillStyle = '#345'; x.fillRect(500, 2000, 2000, 2000);
        x.fillStyle = '#c99'; x.fillRect(1150, 700, 700, 1300);
        for (let i = 0; i < 60000; i++) { x.fillStyle = `rgba(${i * 37 % 255},${i * 91 % 255},${i * 53 % 255},.06)`; x.fillRect(i * 7919 % 3000, i * 104729 % 4000, 9, 9); }
        x.fillStyle = '#f00'; x.fillRect(1150, 700, 700, 12); x.fillStyle = '#00f'; x.fillRect(1150, 1688, 700, 12); return c.toDataURL('image/jpeg', .95);
    })).split(',')[1], 'base64');
    const session = async (id, phone, look) => {
        const context = await browser.newContext(phone ? {viewport: {width: 390, height: 664}, isMobile: true, hasTouch: true} : {viewport: {width: 1280, height: 800}}), page = await context.newPage();
        page.on('pageerror', e => errors.push(`${id}: ${e.message}`));
        await page.goto(`${url}?for=${id}`); await page.waitForFunction(() => document.querySelector('#chk li') || document.body.classList.contains('shop'));
        await page.setInputFiles('#file', {name: 'IMG_1.jpg', mimeType: 'image/jpeg', buffer: portrait}); await page.waitForTimeout(500);
        try { await look(page); } catch (e) { ok(false, `${id}: ${e.message.split('\n')[0]}`); }
        await context.close();
    };
    // Puts line, line and oval where they belong, with the mouse and then the keys
    const place = async page => {
        const at = () => page.evaluate(() => { const s = document.querySelector('#stage').getBoundingClientRect(), k = Math.min(s.width / 3000, s.height / 4000), oy = (s.height - 4000 * k) / 2, ox = (s.width - 3000 * k) / 2, b = i => document.querySelector(i).getBoundingClientRect(); return {k, crown: (b('#crown').y + 22 - s.y - oy) / k, chin: (b('#chin').y + 22 - s.y - oy) / k, cx: (b('#face').x + b('#face').width / 2 - s.x - ox) / k}; });
        const pull = async (sel, dx, dy) => { const b = await page.locator(sel).boundingBox(), x = b.x + (sel === '#face' ? b.width / 2 : b.width - 20), y = b.y + b.height / 2; await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + dx, y + dy, {steps: 3}); await page.mouse.up(); await page.waitForTimeout(60); };
        let a = await at(); await pull('#chin', 0, (1700 - a.chin) * a.k); a = await at(); await pull('#crown', 0, (700 - a.crown) * a.k); a = await at(); await pull('#face', (1500 - a.cx) * a.k, 0);
        return at();
    };
    const save = async (page, sel) => { const [d] = await Promise.all([page.waitForEvent('download', {timeout: 15000}), page.click(sel)]); return {name: d.suggestedFilename(), bytes: readFileSync(await d.path())}; };
    // Reads the saved picture back: its size and where red and blue lie, in shares of the height
    const read = (page, f) => page.evaluate(async b64 => {
        const b = await createImageBitmap(await (await fetch('data:image/jpeg;base64,' + b64)).blob()), c = document.createElement('canvas'); c.width = b.width; c.height = b.height; const x = c.getContext('2d'); x.drawImage(b, 0, 0);
        const d = x.getImageData(b.width >> 1, 0, 1, b.height).data; let red = -1, blue = -1;
        for (let y = 0; y < b.height; y++) { const [r, g, u] = [d[y * 4], d[y * 4 + 1], d[y * 4 + 2]]; if (red < 0 && r > 180 && g < 110 && u < 110) red = y; if (u > 170 && r < 110) blue = y + 1; }
        return {w: b.width, h: b.height, head: (blue - red) / b.height};
    }, f.bytes.toString('base64'));
    const jobs = [];
    for (const [id, phone] of [['us', 1], ['us-visa', 0], ['india', 1], ['schengen', 0], ['india-visa', 0], ['china-visa', 1], ['nz-visa', 0], ['singapore', 1]]) jobs.push(() => session(id, phone, async page => {
        const s = C.spec(id); let early = false; page.once('download', () => early = true);
        await page.click('#save'); await page.waitForTimeout(400);
        ok(!early && /First set the lines/.test(await page.innerText('#stop')), `${id}: saves nothing before the lines are set`);
        ok(/not measured yet/.test(await page.innerText('#chk')) && !/✓/.test(await page.innerText('#chk')), `${id}: claims nothing yet`);
        await place(page);
        const f = await save(page, '#save'), g = await read(page, f), kb = f.bytes.length / 1000, mm = g.head * s.h;
        ok(mm > s.head[0] - .3 && mm < s.head[1] + .3, `${id}: head ${mm.toFixed(1)} mm in the file, rule ${s.head}`);
        if (s.px) ok(g.w >= s.px[0][0] && g.w <= s.px[1][0] && g.h >= s.px[0][1] && g.h <= s.px[1][1], `${id}: ${g.w} × ${g.h} px`);
        if (s.kb) ok(kb <= s.kb[1] && (kb >= s.kb[0] || /only/.test(await page.innerText('#stop'))), `${id}: ${kb.toFixed(0)} KB, rule ${s.kb}`);
        ok(f.bytes[13] === 1 && near((f.bytes[14] * 256 + f.bytes[15]) * s.h / 25.4, g.h, g.h * .01), `${id}: the density gives ${s.h} mm`);
        ok(!await page.isVisible('#sheetRow') === (s.print === false), `${id}: a print sheet only where prints are taken`);
        if (id === 'schengen') {
            const p = await save(page, '#print'), q = await read(page, p);
            ok(q.w === 3600 && q.h === 2400 && p.bytes[14] * 256 + p.bytes[15] === 600, `the 4×6 sheet is 6 × 4 in at 600 dpi, got ${q.w} × ${q.h}`);
            await page.selectOption('#paper', 'a4'); const d = await save(page, '#print');
            ok(d.name.endsWith('a4.pdf') && d.bytes.toString('latin1').startsWith('%PDF-1.4') && (d.bytes.toString('latin1').match(/ cm \/P Do/g) || []).length === 8, 'A4: a PDF with eight photos');
            await page.locator('#crown').focus(); const v = () => page.getAttribute('#crown', 'aria-valuenow'), was = +await v();
            await page.keyboard.press('ArrowDown'); await page.waitForTimeout(80); ok(+await v() > was, 'arrow keys move a line');
        }
        if (id === 'us') { await page.reload(); await page.waitForTimeout(400); ok(/Example/.test(await page.innerText('#ex')), 'the photo is not kept'); }
    }));
    // Albrecht Dürer in 1500 (his self-portrait in Munich, public domain, from Wikimedia Commons), opened as somebody's photo: as it is, lying on its side, for a form that wants the original, and without the table of trees
    const durer = readFileSync(new URL('fixtures/passport_photo_face.jpg', import.meta.url));
    const lying = Buffer.from((await maker.evaluate(async b64 => { const b = await createImageBitmap(await (await fetch('data:image/jpeg;base64,' + b64)).blob()), c = document.createElement('canvas'); c.width = b.height; c.height = b.width; const x = c.getContext('2d'); x.translate(0, b.width); x.rotate(-Math.PI / 2); x.drawImage(b, 0, 0); return c.toDataURL('image/jpeg', .95); }, durer.toString('base64'))).split(',')[1], 'base64');
    const lines = page => page.evaluate(() => ['crown', 'chin'].map(i => document.getElementById(i).getAttribute('aria-valuenow') / document.getElementById(i).getAttribute('aria-valuemax')));
    // The drawn head of the page itself stands before an even wall: there the top of the hair is found to within a hundredth of the height
    const drawn = Buffer.from(html.match(/EXAMPLE = 'data:image\/jpeg;base64,([^']+)/)[1], 'base64');
    jobs.push(() => session('us', 1, async page => {
        ok(!await page.isVisible('#stop') && await page.isVisible('#take'), 'an own photo brings the buttons');
        await page.setInputFiles('#file', {name: 'IMG_3.jpg', mimeType: 'image/jpeg', buffer: drawn}); await page.waitForFunction(() => /If the lines are right/.test(document.querySelector('#chk').innerText), null, {timeout: 8000});
        const [hair, chin] = await lines(page); ok(near(hair, .1465, .012) && near(chin, .567, .03), `the drawn head: hair ${hair.toFixed(3)}, chin ${chin.toFixed(3)}`);
        await page.click('#save'); await page.waitForTimeout(700); ok(/by your lines/.test(await page.innerText('#chk')), '"Lines are right, save photo" says whose word it is');
        await page.reload(); await page.waitForTimeout(500); ok(!await page.isVisible('#take') && !/✗/.test(await page.innerText('#chk')), 'the example offers nothing to save and passes its own checks');
    }));
    for (const [name, buffer] of [['upright', durer], ['on its side', lying]]) jobs.push(() => session('us', 1, async page => {
        await page.setInputFiles('#file', {name: 'IMG_2.jpg', mimeType: 'image/jpeg', buffer}); await page.waitForFunction(() => /If the lines are right/.test(document.querySelector('#chk').innerText), null, {timeout: 8000});
        const [crown, chin] = await lines(page); ok(near(crown, .075, .05) && near(chin, .444, .04), `a face ${name}: the lines go to skull and chin, got ${crown.toFixed(3)} and ${chin.toFixed(3)}`);
        const f = await save(page, '#save'); ok(f.bytes.length > 20000 && /Saved as passport-photo-us/.test(await page.innerText('#saved')), `a face ${name}: can be saved, and it says where to`);
        await page.locator('#chin').focus(); await page.keyboard.press('ArrowDown'); await page.waitForTimeout(80); ok(/✓/.test(await page.innerText('#chk li')) && !await page.isVisible('#saved'), 'a line moved by hand is no guess any more, and the note of the old file goes');
    }));
    jobs.push(() => session('uk', 1, async page => {
        await page.setInputFiles('#file', {name: 'IMG_2.jpg', mimeType: 'image/jpeg', buffer: durer}); await page.waitForFunction(() => /Background/.test(document.querySelector('#chk').innerText), null, {timeout: 8000});
        ok(/too dark/.test(await page.innerText('#chk')) && /only you can check/.test(await page.innerText('#chk')), 'UK: the wall is judged too, the face is left to the visitor');
        await page.selectOption('#which', 'us'); await page.waitForTimeout(200); ok(await page.isEnabled('#save') && /If the lines are right/.test(await page.innerText('#chk')), 'and the lines are there for a size that is cut');
    }));
    jobs.push(() => session('us', 0, async page => {
        await page.setInputFiles('#file', {name: 'IMG_2.jpg', mimeType: 'image/jpeg', buffer: durer}); await page.waitForFunction(() => /If the lines are right/.test(document.querySelector('#chk').innerText), null, {timeout: 8000});
        const at = async () => (await lines(page))[0], name = () => page.innerText('#crownT'), hair = await at(); ok(await name() === 'Top of hair', 'US: the line is called after the hair');
        await page.selectOption('#which', 'schengen'); await page.waitForTimeout(100); ok(await name() === 'Crown' && await at() > hair + .005, 'Schengen: the skull, and the line moves down to it');
        await page.locator('#crown').focus(); for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowDown'); await page.waitForTimeout(80); const skull = await at();
        await page.selectOption('#which', 'us'); await page.waitForTimeout(100); ok(await at() < skull - .005 && near(await at(), skull - .02, .02) && /If the lines are right/.test(await page.innerText('#chk')), 'back in the US it is the hair again, a guess that starts from the line set by hand');
        await page.selectOption('#which', 'canada-visa'); await page.waitForTimeout(100); ok(near(await at(), skull, .002) && !/If the lines are right/.test(await page.innerText('#chk')), 'the skull set by hand is remembered');
        await page.locator('#chin').focus(); for (let i = 0; i < 12; i++) await page.keyboard.press('Shift+ArrowDown'); await page.waitForTimeout(80); ok(/far from the face/.test(await page.innerText('#chk')), 'a chin line on the chest is pointed out');
        await page.click('#how .link'); await page.waitForTimeout(80); ok(near((await lines(page))[1], .444, .04), 'and can be put back');
        await page.selectOption('#which', 'other'); await page.fill('#cw', ''); await page.type('#cw', '3'); await page.click('#ch'); await page.type('#ch', '4'); await page.waitForTimeout(80);
        ok(await page.inputValue('#cu') === 'cm' && await page.inputValue('#cw') === '3' && !await page.isVisible('#cerr'), '3 by 4 can only be centimetres'); await page.selectOption('#cu', 'in'); ok(await page.inputValue('#cw') === '3' && await page.inputValue('#ch') === '4', 'another unit keeps the numbers typed');
    }));
    jobs.push(() => session('us', 0, async page => {
        await page.route('**/data/facefinder', q => q.abort()); await page.reload(); await page.waitForTimeout(300); await page.setInputFiles('#file', {name: 'IMG_2.jpg', mimeType: 'image/jpeg', buffer: durer}); await page.waitForTimeout(500);
        let early = false; page.once('download', () => early = true); await page.click('#save'); await page.waitForTimeout(300); ok(!early && /First set the lines/.test(await page.innerText('#stop')), 'without the table of trees the lines wait for the visitor');
        await page.locator('#chin').focus(); await page.keyboard.press('ArrowDown'); await page.click('#save'); await page.waitForTimeout(300); ok(!early && /upper line/.test(await page.innerText('#stop')), 'one line of two is not enough');
    }));
    jobs.push(() => session('uk', 1, async page => { ok(!await page.isVisible('#save') && !await page.isVisible('#crown') && /3000 × 4000/.test(await page.innerText('#chk')) && /Do not crop/.test(await page.innerText('#rule')), 'UK: no cut is offered, the original is checked'); }));
    jobs.push(() => session('france', 1, async page => { ok(!await page.isVisible('#save') && !await page.isVisible('#stage') && /not accepted/.test(await page.innerText('#rule')), 'France: says that a photo from home is not accepted'); await page.click('#rule button'); ok(await page.isVisible('#stage'), 'and leads to the plain size'); }));
    jobs.push(() => session('other', 0, async page => {
        await place(page); await page.fill('#ch', 'abc'); await page.waitForTimeout(80); ok(await page.isDisabled('#save') && await page.isVisible('#cerr'), 'other size: no file while a field cannot be read');
        await page.selectOption('#cu', 'px'); await page.fill('#cw', '300'); await page.fill('#ch', '400'); await page.fill('#ck', '20'); await page.waitForTimeout(80);
        const f = await save(page, '#save'), g = await read(page, f); ok(g.w === 300 && g.h === 400 && f.bytes.length <= 20000, `other size: ${g.w} × ${g.h}, ${f.bytes.length} bytes`);
    }));
    jobs.push(() => session('us', 0, async page => { await page.setInputFiles('#file', {name: 'letter.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('no picture')}); await page.waitForTimeout(400); ok(/could not be opened/.test(await page.innerText('#ex')), 'a broken file is named as one'); }));
    await Promise.all([0, 1, 2, 3].map(async () => { for (let j; j = jobs.shift();) await j(); }));
    ok(!errors.length, 'no script errors: ' + errors.join('; '));
    await browser.close(); server.close();
}
console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
