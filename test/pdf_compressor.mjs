// The PDF Compressor makes pictures smaller and leaves everything else in a PDF as it is.
//   node test/pdf_compressor.mjs            # all of it, about 20 s
//   node test/pdf_compressor.mjs core       # sizes, limits, settings, the JPEG and drawing-command readers: Node alone
//
// core     what is typed into the limit, stored settings (those of the page before December 2026, too), sizes never
//          rounded up, JPEG headers, and the reader of drawing commands, which finds how large a picture stands on paper.
// engine   with a stub in place of the picture codec: what is kept (text, bookmarks, links, form fields, page count),
//          copies of one picture kept once, unused objects gone, masks, pictures that must not be touched.
// page     in Chromium, with files made here: the default result, a limit, a limit out of reach, pages as pictures, a
//          picture whose copy went wrong is noticed, broken and locked files say what they are.
// engine and page need `npm i --no-save pdf-lib@1.17.1 pdfjs-dist@4.9.155`; page needs Playwright's Chromium as well.
// Without them those parts are skipped, and say so. Not checked: JPEG 2000, print colours and locked files (compared by hand with Poppler).
import assert from 'node:assert/strict';
import {readFileSync, existsSync} from 'node:fs';
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import {join, extname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {deflateSync} from 'node:zlib';
import vm from 'node:vm';

const need = createRequire(import.meta.url), ROOT = fileURLToPath(new URL('..', import.meta.url));
const optional = name => { try { return need(name); } catch { return null; } };
const html = readFileSync(join(ROOT, 'tools/pdf_compressor.html'), 'utf8');
const part = id => html.match(new RegExp(`<script id="${id}"[^>]*>([\\s\\S]*?)</script>`))[1];
const only = process.argv[2];
// Same realm as the test, so that arrays and byte arrays are of the kind pdf-lib and assert expect
const page = vm.runInThisContext(`(()=>{${part('core')}${part('engine')};return {STEPS,LEVELS,options,oldOptions,parseLimit,fitting,bytes,difference,filename,largeFile,canvasSize,makeEngine,makeAlbum,commands,jpegFacts}})()`);

function core() {
    const {STEPS, LEVELS, options, oldOptions, parseLimit, fitting, bytes, difference, filename, largeFile, canvasSize, commands, jpegFacts} = page;
    for (const [text, unit, want] of [['1', 'MB', 1e6], ['1,5', 'MB', 1.5e6], ['1.5', 'MB', 1.5e6], ['200', 'KB', 2e5], [' 200 kb ', 'MB', 2e5], ['2M', 'KB', 2e6], ['.5', 'MB', 5e5],
        ['', 'MB', null], ['abc', 'MB', null], ['0', 'MB', null], ['-1', 'MB', null], ['0.5', 'KB', null], ['1 GB', 'MB', null], ['1.2.3', 'MB', null]])
        assert.equal(parseLimit(text, unit), want, `limit "${text}" ${unit}`);
    for (const [n, want] of [[0, '0 B'], [999, '999 B'], [1000, '1 KB'], [46285, '46.2 KB'], [199999, '199 KB'], [999999, '999 KB'], [1e6, '1 MB'], [1290000, '1.29 MB'], [10682622, '10.68 MB'], [123456789, '123 MB']])
        assert.equal(bytes(n), want);
    for (const [n, want] of [[1200, '20% larger'], [1001, '<1% larger'], [1000, 'same size'], [999, '<1% smaller'], [1, '>99% smaller'], [250, '75% smaller']]) assert.equal(difference(1000, n), want);
    assert.equal(filename(' résumé.2.PDF'), ' résumé.2_compressed.pdf');
    assert.equal(filename('scan'), 'scan_compressed.pdf');
    assert.equal(largeFile(104857600), false);
    assert.equal(largeFile(104857601), true);
    assert.equal(fitting([9, 5, 3], 5), 1);
    assert.equal(fitting([9, 5, 3], 2), -1);
    STEPS.slice(1).forEach((s, i) => assert(s[0] < STEPS[i][0] && s[1] < STEPS[i][1], 'strengths go down'));
    assert(LEVELS.high < LEVELS.balanced && LEVELS.balanced < LEVELS.small);
    // stored settings
    const plain = options();
    for (const v of [null, ' ', {}, {pick: 'x', dpi: 9, quality: 200, limit: 'lots', unit: 'GB', gray: 1}]) assert.deepEqual(options(v), plain);
    assert.equal(options({pick: 'limit', limit: '200', unit: 'KB'}).unit, 'KB');
    assert.equal(oldOptions({quality: 35, scale: .75, gray: true}).pick, 'small');
    assert.equal(oldOptions({quality: 35, scale: .75, gray: true}).gray, true);
    assert.equal(oldOptions({quality: 80, scale: 1.5}).pick, 'high');
    assert.deepEqual((({pick, dpi, quality}) => [pick, dpi, quality])(oldOptions({quality: 60, scale: 2})), ['own', 144, 60]);
    assert.deepEqual(oldOptions(null), plain);
    // canvases an older iPhone can hold
    assert.deepEqual(canvasSize(612, 792, 1), [612, 792]);
    for (const [w, h] of [canvasSize(10000, 10000, 1), canvasSize(20000, 100, 1), canvasSize(3000, 9000, 1)]) assert(w * h <= 16.7e6 && w <= 8192 && h <= 8192);
    for (const n of [0, -5, NaN, Infinity]) assert.throws(() => canvasSize(n, 10, 1));
    // drawing commands
    const mul = (m, n) => [m[0]*n[0]+m[1]*n[2], m[0]*n[1]+m[1]*n[3], m[2]*n[0]+m[3]*n[2], m[2]*n[1]+m[3]*n[3], m[4]*n[0]+m[5]*n[2]+n[4], m[4]*n[1]+m[5]*n[3]+n[5]];
    const drawn = s => { const out = []; commands(Buffer.from(s, 'latin1'), [1,0,0,1,0,0], mul, (n, m) => out.push(m ? n + ':' + m.join() : 'text')); return out; };
    assert.deepEqual(drawn('q 2 0 0 2 0 0 cm 10 0 0 20 5 5 cm /A Do Q /B Do'), ['A:20,0,0,40,10,10', 'B:1,0,0,1,0,0']);
    assert.deepEqual(drawn('(/X Do \\) (q) ) Tj % /Y Do\n<</K /Z>> [(a) 1] TJ 0 1 -1 0 0 0 cm/A#42 Do'), ['text', 'text', 'AB:0,1,-1,0,0,0']);
    assert.deepEqual(drawn('3 Tr (unseen) Tj 0 Tr (seen) Tj'), ['text']);
    assert.deepEqual(drawn('BI /W 1 /H 1 ID \x01q /N Do EIx\nEI /A Do Q Q /B Do'), ['A:1,0,0,1,0,0', 'B:1,0,0,1,0,0']);
    // JPEG headers: EXIF and profile go, the rest stays
    const seg = (t, ...b) => [0xff, t, 0, b.length + 2, ...b], frame = [0xff, 0xc0, 0, 11, 8, 0, 20, 0, 10, 1, 1, 0x11, 0], scan = [0xff, 0xda, 0, 2, 7, 7];
    const got = jpegFacts(Uint8Array.from([0xff, 0xd8, ...seg(0xe0, 1), ...seg(0xe1, 2, 2), ...seg(0xe2, 3), ...seg(0xee, 4), ...frame, ...scan]));
    assert.deepEqual([got.width, got.height, got.parts], [10, 20, 1]);
    assert.deepEqual([...got.plain], [0xff, 0xd8, ...seg(0xe0, 1), ...seg(0xee, 4), ...frame, ...scan]);
    assert.equal(jpegFacts(Uint8Array.of(1, 2, 3, 4)), null);
    assert.equal(jpegFacts(Uint8Array.from([0xff, 0xd8, ...seg(0xe0, 1)])), null);
}

// A file with every kind of thing a compressor must not lose, and pictures of each kind
const noise = (n, seed = 1) => Uint8Array.from({length: n}, () => (seed = Math.imul(seed, 1103515245) + 12345 >>> 0) >>> 24);
async function sample(L) {
    const {PDFName: N, PDFRawStream, PDFString} = L, doc = await L.PDFDocument.create(), ctx = doc.context, font = await doc.embedFont('Helvetica');
    const image = (w, h, data, more = {}) => ctx.register(PDFRawStream.of(ctx.obj({Type: 'XObject', Subtype: 'Image', Width: w, Height: h, BitsPerComponent: 8, ColorSpace: 'DeviceRGB', Filter: 'FlateDecode', ...more}), deflateSync(data)));
    const mask = image(200, 200, noise(40000, 5), {ColorSpace: 'DeviceGray'});
    const refs = {photo: image(600, 400, noise(720000, 2)), twin: image(600, 400, noise(720000, 2)), masked: image(200, 200, noise(120000, 3), {SMask: mask}),
        key: image(200, 200, noise(120000, 4), {Mask: [1, 1, 1, 1, 1, 1]}), bits: image(800, 800, noise(80000, 6), {BitsPerComponent: 1, ColorSpace: 'DeviceGray'})};
    ctx.register(PDFRawStream.of(ctx.obj({}), noise(50000, 9)));   // nothing refers to it
    for (let p = 0; p < 2; p++) {
        const page = doc.addPage([612, 792]);
        page.drawText(`Page ${p + 1} says hello`, {x: 50, y: 700, font});
        const names = p ? ['twin', 'masked'] : ['photo', 'key', 'bits'];
        for (const n of names) page.node.setXObject(N.of(n), refs[n]);
        page.node.addContentStream(ctx.register(ctx.stream(names.map((n, i) => `q ${i ? 100 : 144} 0 0 ${i ? 100 : 96} ${50 + i * 160} 300 cm /${n} Do Q`).join('\n'))));
        page.node.set(N.of('PieceInfo'), ctx.obj({Private: ctx.register(PDFRawStream.of(ctx.obj({}), noise(9000, 11 + p)))}));
        page.node.set(N.of('Annots'), ctx.obj([ctx.obj({Type: 'Annot', Subtype: 'Link', Rect: [0, 0, 9, 9], A: {S: 'URI', URI: PDFString.of('https://example.com/' + p)}})]));
    }
    const field = doc.getForm().createTextField('name');
    field.setText('Ada');
    field.addToPage(doc.getPage(0), {x: 50, y: 100, width: 200, height: 20});
    const item = ctx.register(ctx.obj({Title: PDFString.of('Chapter'), Dest: [doc.getPage(1).ref, 'Fit']}));
    doc.catalog.set(N.of('Outlines'), ctx.obj({Type: 'Outlines', First: item, Last: item, Count: 1}));
    return doc.save({useObjectStreams: false});
}
async function engine(L) {
    const {PDFName: N, PDFRawStream} = L, asked = [], input = await sample(L);
    const stub = async job => {
        asked.push(job);
        if (job.mask) return {masks: job.jobs.map(j => new Uint8Array(j.width * j.height))};
        return {jpegs: job.jobs.map(j => new Uint8Array(500 + j.quality).fill(job.width & 255)), flat: null};
    };
    const e = page.makeEngine(L, stub), facts = await e.open(input);
    assert.equal(facts.pages, 2);
    assert.equal(facts.signed, false);
    assert.equal(facts.look, 1);
    assert.equal(facts.scan, false);
    const paper = await L.PDFDocument.create(), sheet = paper.addPage([600, 800]), full = paper.context.register(PDFRawStream.of(paper.context.obj({Type: 'XObject', Subtype: 'Image', Width: 60, Height: 80, BitsPerComponent: 8, ColorSpace: 'DeviceGray'}), noise(4800)));
    sheet.node.setXObject(N.of('S'), full);
    sheet.node.set(N.of('Contents'), paper.context.register(paper.context.stream('q 600 0 0 800 0 0 cm /S Do Q BT 3 Tr (read by a machine) Tj ET')));
    assert.equal((await page.makeEngine(L, stub).open(await paper.save())).scan, true, 'a scan with recognised text is a scan');
    const step = [150, 72];
    await e.measure([step, [96, 50]], false, {lanes: 2});
    // 600 x 400 px on 2 x 1.33 in are 300 dpi: half the pixels at 150. The twin is not asked for again.
    const photos = asked.filter(j => j.width === 600);
    assert.equal(photos.length, 1);
    assert.deepEqual(photos[0].jobs, [{width: 300, height: 200, quality: 72}, {width: 192, height: 128, quality: 50}]);
    assert(!asked.some(j => j.width === 800), 'black and white stays');
    assert.equal(asked.filter(j => j.width === 200 && !j.mask).length, 1, 'a picture with a see-through colour stays');
    const out = await e.build(step, false);
    assert.equal(out.changed, 2);
    assert(out.bytes.length < input.length / 4, `${input.length} -> ${out.bytes.length}`);
    assert(Math.abs(out.rest + e.total(step, false) - out.bytes.length) < 1);
    const doc = await L.PDFDocument.load(out.bytes), names = doc.context.enumerateIndirectObjects();
    assert.equal(doc.getPageCount(), 2);
    assert.equal(doc.getForm().getTextField('name').getText(), 'Ada');
    const outline = doc.catalog.lookup(N.of('Outlines')).lookup(N.of('First'));
    assert.equal(outline.lookup(N.of('Title')).asString(), 'Chapter');
    assert.equal(outline.lookup(N.of('Dest')).get(0), doc.getPage(1).ref, 'the bookmark leads to its page');
    assert.match(String(doc.getPage(1).node.Annots().lookup(0)), /example\.com\/1/);
    const x = (p, n) => doc.getPage(p).node.Resources().lookup(N.of('XObject')).get(N.of(n)), at = (p, n) => doc.context.lookup(x(p, n));
    assert.equal(x(0, 'photo'), x(1, 'twin'), 'the same picture is kept once');
    assert.equal(String(at(0, 'photo').dict.get(N.of('Filter'))), '/DCTDecode');
    assert.equal(at(0, 'photo').dict.lookup(N.of('Width')).asNumber(), 300);
    assert.equal(at(0, 'bits').contents.length, deflateSync(noise(80000, 6)).length);
    assert(at(1, 'masked').dict.lookup(N.of('SMask')) instanceof PDFRawStream, 'a mask stays with its picture');
    assert(!names.some(([, o]) => o instanceof PDFRawStream && o.contents.length === 50000), 'what nothing refers to goes');
    assert(!names.some(([, o]) => o instanceof PDFRawStream && o.contents.length === 9000), 'private data goes');
    // Building one strength leaves nothing behind for the next
    const again = await e.build([96, 50], false), back = await e.build(step, false);
    assert.equal(back.bytes.length, out.bytes.length);
    assert.notEqual(again.bytes.length, out.bytes.length);
    // A codec that fails leaves every picture alone, and the file still gets its tidying
    const f = page.makeEngine(L, async () => { throw Error('no'); });
    await f.open(input);
    await f.measure([step], false);
    const kept = await f.build(step, false);
    assert.equal(kept.changed, 0);
    assert.equal((await L.PDFDocument.load(kept.bytes)).getPageCount(), 2);
    // Pages as pictures: two equal JPEGs are one object, a third that only shares their length is not
    const jpeg = Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAAA//EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AR//Z', 'base64');
    const other = Uint8Array.from(jpeg), album = page.makeAlbum(L);
    other[30] ^= 1;
    for (const [d, w] of [[jpeg, 612], [jpeg, 792], [other, 612]]) await album.add({jpeg: Uint8Array.from(d), width: w, height: 800});
    const made = await L.PDFDocument.load(await album.save());
    assert.deepEqual(made.getPages().map(p => p.getWidth()), [612, 792, 612]);
    assert.equal(made.context.enumerateIndirectObjects().filter(([, o]) => o instanceof PDFRawStream && String(o.dict.get(N.of('Subtype'))) === '/Image').length, 2);
}

async function browser(L, chromium) {
    const LIBS = {'pdf-lib.min.js': need.resolve('pdf-lib/dist/pdf-lib.min.js')}, dist = join(need.resolve('pdfjs-dist/package.json'), '..', 'legacy/build');
    const TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json'};
    const server = createServer((q, r) => {
        const f = join(ROOT, q.url.split('?')[0]);
        if (!existsSync(f) || !extname(f)) return r.writeHead(404).end();
        r.writeHead(200, {'content-type': TYPES[extname(f)] || 'application/octet-stream'}).end(readFileSync(f));
    });
    await new Promise(go => server.listen(0, '127.0.0.1', go));
    const b = await chromium.launch(), input = Buffer.from(await sample(L));
    const start = async (settings, change = s => s) => {
        const p = await (await b.newContext({acceptDownloads: true, viewport: {width: 390, height: 664}})).newPage();
        p.setDefaultTimeout(20000);
        p.errors = [];
        p.on('pageerror', e => p.errors.push(e.message));
        await p.route(u => u.hostname !== '127.0.0.1' && /^https?:$/.test(u.protocol), r => {
            const name = r.request().url().split('/').pop(), f = LIBS[name] || join(dist, name);
            return existsSync(f) ? r.fulfill({contentType: 'text/javascript', headers: {'access-control-allow-origin': '*'}, body: readFileSync(f)}) : r.abort();
        });
        await p.route('**/pdf_compressor.html', r => r.fulfill({contentType: 'text/html', body: change(html)}));
        if (settings) await p.addInitScript(([k, v]) => localStorage.setItem(k, v), settings);
        await p.goto(`http://127.0.0.1:${server.address().port}/tools/pdf_compressor.html`);
        return p;
    };
    const settled = p => p.waitForFunction(() => !document.querySelector('#error').hidden || !document.querySelector('#work').hidden && (!document.querySelector('#sum').hidden || !document.querySelector('#failure').hidden));
    const give = async (p, buffer, name = 'sample.pdf') => { await p.setInputFiles('#file', {name, mimeType: 'application/pdf', buffer}); await settled(p); };
    const taken = async p => { const [d] = await Promise.all([p.waitForEvent('download'), p.click('#save')]); assert.match(d.suggestedFilename(), /_compressed\.pdf$/); return readFileSync(await d.path()); };
    const words = async data => {
        const js = await import(join(dist, 'pdf.mjs')), doc = await js.getDocument({data: new Uint8Array(data), verbosity: 0}).promise;
        let s = '';
        for (let i = 1; i <= doc.numPages; i++) s += (await (await doc.getPage(i)).getTextContent()).items.map(t => t.str).join(' ');
        return s;
    };
    const tests = {
        async 'by itself, then under a limit, then out of reach'() {
            const p = await start();
            await give(p, input);
            const first = await taken(p);
            assert(first.length < input.length * .5, `${input.length} -> ${first.length}`);
            assert.equal(await words(first), await words(input));
            assert.match(await p.innerText('#kept'), /Text, links and form fields are untouched/);
            await p.waitForFunction(() => !/…/.test(document.querySelector('.choices').textContent));
            const box = await p.locator('#save').boundingBox();
            assert(box.y + box.height < 664, 'the download is on a phone\'s first screen');
            const limit = Math.round(first.length * .8 / 1000);
            await p.fill('#limit', limit + ' kb');
            await p.waitForTimeout(700);
            await settled(p);
            const second = await taken(p);
            assert(second.length <= limit * 1000, `${second.length} under ${limit} KB`);
            assert.equal(await words(second), await words(input));
            await p.fill('#limit', '2 kb');
            await p.waitForTimeout(700);
            await settled(p);
            assert.match(await p.innerText('#advice'), /2 KB cannot be reached/);
            assert(!await p.isVisible('#failure'));
            assert.deepEqual(p.errors, []);
        },
        async 'pages as pictures only when asked, and not remembered'() {
            const p = await start(['pdf-compressor.settings.v1', '{"quality":35,"scale":0.75,"gray":false}']);
            assert.equal(await p.locator('[name=pick]:checked').getAttribute('value'), 'small');
            await give(p, input);
            await p.click('#more summary');
            await p.check('#flat');
            await p.waitForTimeout(200);
            await settled(p);
            assert.equal(await words(await taken(p)), '');
            assert.match(await p.innerText('#kept'), /Every page is a picture now/);
            await give(p, input);
            assert.equal(await words(await taken(p)), await words(input));
            assert.deepEqual(p.errors, []);
        },
        async 'a number that can only mean KB, and an attempt in vain'() {
            const p = await start(), text = await L.PDFDocument.create(), font = await text.embedFont('Helvetica');
            for (let i = 0; i < 12; i++) text.addPage([612, 792]).drawText(Array.from(noise(2400, i + 1), v => String.fromCharCode(97 + v % 26)).join('').replace(/.{60}/g, '$&\n'), {x: 40, y: 740, size: 11, lineHeight: 13, font});
            await give(p, Buffer.from(await text.save({useObjectStreams: false})));
            await p.focus('#limit');
            await p.waitForTimeout(100);
            await p.keyboard.type('15', {delay: 60});   // over the 1 that stood there
            await p.waitForTimeout(800);
            await settled(p);
            assert.equal(await p.inputValue('#limit') + await p.inputValue('#unit'), '15KB');
            const before = await p.innerText('#size');
            await p.click('#flatten');
            await p.waitForFunction(() => /As pictures the pages would take/.test(document.querySelector('#advice').textContent));
            assert.equal(await p.innerText('#size'), before, 'the copy with its text is back');
            assert.match(await words(await taken(p)), /[a-z]{50}/);
            assert(!await p.isVisible('#flatten'));
            assert.equal(await p.locator('#advice a').getAttribute('href'), 'pdf_splitter.html');
        },
        async 'a picture that came out blank is noticed'() {
            const p = await start(null, s => { const t = s.replace("else out.jpegs.push(await jpegOf(c, job.quality));", "else { open2d(c).fillRect(0, 0, 9999, 9999); out.jpegs.push(await jpegOf(c, job.quality)); }"); assert.notEqual(t, s); return t; });
            await give(p, input);
            assert.match(await p.innerText('#failure'), /did not look like your original/);
            assert(!await p.isVisible('#save'));
        },
        async 'files that are none'() {
            const p = await start();
            await give(p, Buffer.from('hello'), 'letter.pdf');
            assert.match(await p.innerText('#error'), /letter\.pdf: This is not a PDF/);
            await give(p, readFileSync(join(ROOT, 'test/fixtures/pdf_to_image/locked-secret.pdf')), 'locked.pdf');
            assert.match(await p.innerText('#error'), /asks for a password/);
            await give(p, input);
            assert(await p.isVisible('#save'));
        }
    };
    await Promise.all(Object.entries(tests).map(async ([name, run]) => { try { await run(); console.log('ok   ' + name); } catch (e) { process.exitCode = 1; console.log(`FAIL ${name}: ${e.message}`); } }));
    await b.close();
    server.close();
}

core();
console.log('ok   core');
if (only !== 'core') {
    const L = optional('pdf-lib'), chromium = optional('playwright')?.chromium;
    if (!L) console.log('skip engine and page: npm i --no-save pdf-lib@1.17.1 pdfjs-dist@4.9.155');
    else {
        await engine(L);
        console.log('ok   engine');
        if (!chromium || !optional('pdfjs-dist/package.json')) console.log('skip page: needs playwright and pdfjs-dist@4.9.155');
        else await browser(L, chromium);
    }
}
