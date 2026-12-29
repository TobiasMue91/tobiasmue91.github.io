#!/usr/bin/env node
// Test suite for tools/dicom_viewer.html (DICOM Viewer, "Lightbox").
//
// The page promises the picture that is in the file, with the sides of the patient at the right edges. Until December 2026 it showed left as right and front as back on every scan,
// and no compressed file opened. A wrong side or a wrong value looks as good as a right one, so everything here is held to somebody else's answer:
//   pictures  52 small pictures packed by CharLS, libjpeg-turbo and OpenJPEG, in all kinds a scanner may write, sample for sample. After a change to a decoder let it read some 500 more:
//             `python util/dicom_viewer/make_fixtures.py --many 9`, then `DICOM_MANY=/tmp/dicom_many_9 node test/dicom_viewer.mjs pictures`
//   files     files as pydicom writes them: signed numbers in 12 bits, films in pieces with and without a table, enhanced files, a header of 300 KB, palettes, padding, Cyrillic and Japanese names, one that ends early
//   sides     which letter stands at which edge, from the standard's own definition of the axes (PS3.3, C.7.6.2.1.1), and the window formula (C.11.2.1.2)
//   zip       listing and unpacking a ZIP, stored and packed, in folders with the same file names
//   page      (Chromium, own server) the real page: example, letters, the list of series on a phone, order, two fingers, measuring in mm, tags, a ZIP, what is no scan, a worker's error, a saved PNG, nothing sent anywhere
// test/dicom_viewer.fixtures.json is written by util/dicom_viewer/make_fixtures.py, which names the judges.
//
//   npm run test:dicom                          # or: node test/dicom_viewer.mjs
//   node test/dicom_viewer.mjs pictures files   # named parts only; all but `page` run without a browser

import {readFileSync, existsSync, statSync} from 'node:fs';
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import {extname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {inflateRawSync, deflateRawSync} from 'node:zlib';

const ROOT = fileURLToPath(new URL('..', import.meta.url)), HTML = readFileSync(join(ROOT, 'tools/dicom_viewer.html'), 'utf8');
const C = new Function(HTML.match(/<script id="core">([\s\S]*?)<\/script>/)[1] + ';return {openDicom, decodeFrame, decodeJPEG, decodeJLS, decodeJ2K, frameInfo, summary, tagRows, captions, edges, windowed, autoWindow, listZip, bytesOf, exampleScan, writeDicom, job, T}')();
const FIX = JSON.parse(readFileSync(new URL('dicom_viewer.fixtures.json', import.meta.url)));
let passed = 0, failed = 0;
const eq = (got, want, what) => { if (JSON.stringify(got) === JSON.stringify(want)) return passed++; failed++; console.log(`FAIL ${what}\n     got  ${JSON.stringify(got)}\n     want ${JSON.stringify(want)}`); };
const ok = (yes, what) => eq(!!yes, true, what);
const bytes = b => b.buffer.slice(b.byteOffset, b.byteOffset + b.length), unb = s => Buffer.from(s, 'base64');
const refuses = async (f, re, what) => { try { await f(); ok(false, what + ': went through'); } catch (e) { ok(re.test(e.message), what + ': ' + e.message); } };

function pictures() {
    const read = {jpeg: C.decodeJPEG, jls: C.decodeJLS, j2k: C.decodeJ2K};
    const list = process.env.DICOM_MANY ? JSON.parse(readFileSync(join(process.env.DICOM_MANY, 'pictures.json'))).pictures : FIX.pictures;
    for (const t of list) {
        let why = '';
        try {
            const g = read[t.kind](new Uint8Array(unb(t.data))), want = new Uint16Array(bytes(inflateRawSync(unb(t.want))));
            let most = 0, d = g.data;
            if (g.ycc) { d = Float64Array.from(d); for (let i = 0; i < d.length; i += 3) { const [y, u, v] = [d[i], d[i + 1] - 128, d[i + 2] - 128]; [y + 1.402 * v, y - .344136 * u - .714136 * v, y + 1.772 * u].forEach((x, k) => { d[i + k] = Math.max(0, Math.min(255, x)); }); } }
            for (let i = 0; i < want.length; i++) most = Math.max(most, Math.abs(d[i] - want[i]));
            if (g.w !== t.w || g.h !== t.h || g.n !== t.n) why = `size ${g.w}x${g.h}x${g.n}`; else if (!(most <= t.within)) why = `off by ${most}, ${t.within} allowed`;
        } catch (e) { why = e.stack.split('\n').slice(0, 2).join(' '); }
        eq(why, '', `${t.kind} ${t.note}`);
    }
    if (!process.env.DICOM_MANY) eq(new Set(list.map(t => t.kind)).size, 3, 'all three families are among the pictures');
    // damaged data ends in a sentence or a part of the picture, never in a hang or an error of the script
    let odd = 0;
    for (const t of FIX.pictures) for (const cut of [.3, .8, -1]) {
        const b = new Uint8Array(unb(t.data)), c = cut > 0 ? b.slice(0, b.length * cut) : b.map((v, i) => i > 60 && i % 37 === 5 ? v ^ 85 : v);
        try { read[t.kind](c); } catch (e) { if (!/damaged|JPEG/.test(e.message)) { odd++; console.log('     ', t.kind, t.note, cut, e.stack.split('\n').slice(0, 2).join(' ')); } }
    }
    eq(odd, 0, 'damaged pictures are refused in words');
}

const open = async name => { const t = FIX.files.find(f => f.name === name); return C.openDicom(bytes(inflateRawSync(unb(t.file)))); };
async function files() {
    for (const t of FIX.files) {
        const f = await open(t.name), g = C.decodeFrame(f, C.summary(f).frames - 1), want = new BigInt64Array(bytes(inflateRawSync(unb(t.want)))), px = t.w * t.h;
        let wrong = 0;
        for (let i = 0; i < px; i++) for (let k = 0; k < t.n; k++) if ((t.n > 1 ? g.rgba[i * 4 + k] : g.values[i]) !== Number(want[i * t.n + k])) wrong++;
        eq([g.w, g.h, wrong], [t.w, t.h, 0], t.name + ': size and values');
    }
    const signed = C.decodeFrame(await open('signed'));
    eq([signed.spacing, signed.pixelRatio, signed.unit, signed.centers, signed.units], [[.5, .25], 2, 'mm', [40, 400], 'HU'], 'spacing, window and unit');
    const film = await open('enhanced'), one = C.frameInfo(film, 3), sum = C.summary(film);
    eq([one.position, one.orientation, one.spacing, one.slope, one.intercept, one.centers, one.thickness], [[0, 9, 0], [1, 0, 0, 0, 0, -1], [.5, .4], 2, -1024, [43], 3], 'an enhanced file: what the fourth picture says of itself');
    eq([sum.where.length, sum.where[4].position[1]], [5, 12], 'and its places in the list of slices');
    eq(C.summary(await open('film with a table')).rate, 25, 'a frame time of 40 ms is 25 pictures a second');
    for (const [name, person] of [['signed', 'Müller^Jörg'], ['russian', 'Иванов^Иван'], ['japanese', 'Yamada^Tarou=山田^太郎']]) eq(C.captions(await open(name)).patient, person, 'the name in ' + name);
    const pad = C.decodeFrame(await open('padding, white is low'));
    ok(pad.inverse && pad.min === 0 && pad.low > 0, 'padding does not count for the brightness, and MONOCHROME1 is turned round');
    // whoever reads only the beginning is told that something is missing, and the job reads on
    const big = inflateRawSync(unb(FIX.files.find(f => /300 KB/.test(f.name)).file));
    eq((await C.openDicom(bytes(big.subarray(0, 192 * 1024)), false)).done, false, 'the first 192 KB of a file with a long header are not enough');
    eq((await C.job({op: 'head', file: new File([big], 'a')})).rows, 26, 'and the page then reads all of it');
    const whole = inflateRawSync(unb(FIX.files.find(f => f.name === 'signed').file)), short = C.decodeFrame(await C.openDicom(bytes(whole.subarray(0, whole.length - 400))));
    ok(short.cut && short.values.length === 26 * 34, 'a file that ends early still shows its picture, and says so');
    await refuses(() => C.openDicom(bytes(Buffer.from('%PDF-1.7 '.repeat(40)))), /Not a DICOM/, 'a PDF');
    const rows = C.tagRows(film);
    ok(rows.some(r => r.name === 'Image Position (Patient)' && r.depth === 2 && r.value === '0 \\ 9.0 \\ 0' || r.name === 'Image Position (Patient)' && /9/.test(r.value)), 'tags inside sequences are listed');
}

function sides() {
    // x grows to the patient's left, y to the back, z to the head. An axial slice as every hospital shows it: row (1,0,0), column (0,1,0): the patient's left is at the right edge
    eq(C.edges([1, 0, 0, 0, 1, 0]), {e: 'L', w: 'R', s: 'P', n: 'A'}, 'axial');
    eq(C.edges([1, 0, 0, 0, 0, -1]), {e: 'L', w: 'R', s: 'F', n: 'H'}, 'coronal');
    eq(C.edges([0, 1, 0, 0, 0, -1]), {e: 'P', w: 'A', s: 'F', n: 'H'}, 'sagittal');
    eq(C.edges([-1, 0, 0, 0, -1, 0]), {e: 'R', w: 'L', s: 'A', n: 'P'}, 'axial, lying face down');
    eq(C.edges([1, 0, 0, 0, .9272, -.3746]), {e: 'L', w: 'R', s: 'PF', n: 'AH'}, 'tilted: the nearer side first');
    eq(C.edges(null), {n: '', e: '', s: '', w: ''}, 'nothing known, nothing claimed');
    const f = {w: 5, h: 1, values: Int16Array.of(-100, 0, 40, 79, 200), min: -100, max: 200, slope: 1, intercept: 0, units: 'HU'}, line = (...a) => [...C.windowed(f, ...a)].filter((_, i) => i % 4 === 0);
    eq(line(40, 80, false), [0, 0, 129, 255, 255], 'centre 40, width 80');
    eq(line(40, 80, true), [255, 255, 126, 0, 0], 'inverted');
    eq(line(100, 1, false), [0, 0, 0, 0, 255], 'width 1: black or white');
    f.inverse = true;
    eq(line(40, 80, false), [255, 255, 126, 0, 0], 'MONOCHROME1');
}

const crc = b => { let c = ~0; for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = c >>> 1 ^ (c & 1 ? 0xEDB88320 : 0); } return ~c >>> 0; };
function zipOf(list) {  // [[path, bytes, packed?]]
    const parts = [], dir = [];
    let at = 0;
    for (const [path, raw, pack] of list) {
        const n = Buffer.from(path), d = pack ? deflateRawSync(raw) : raw, h = Buffer.alloc(30), e = Buffer.alloc(46);
        h.writeUInt32LE(0x04034b50); h.writeUInt16LE(2048, 6); h.writeUInt16LE(pack ? 8 : 0, 8); h.writeUInt32LE(crc(raw), 14); h.writeUInt32LE(d.length, 18); h.writeUInt32LE(raw.length, 22); h.writeUInt16LE(n.length, 26);
        e.writeUInt32LE(0x02014b50); h.copy(e, 8, 6, 28); e.writeUInt16LE(n.length, 28); e.writeUInt32LE(at, 42);
        parts.push(h, n, d); dir.push(e, n); at += 30 + n.length + d.length;
    }
    const cd = Buffer.concat(dir), end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50); end.writeUInt16LE(list.length, 8); end.writeUInt16LE(list.length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(at, 16);
    return Buffer.concat([...parts, cd, end]);
}
async function zip() {
    const a = Buffer.from('first '.repeat(300)), b = Buffer.from('second '.repeat(5000)), z = await C.listZip(new Blob([zipOf([['CD/A/IM1', a, false], ['CD/B/IM1', b, true], ['CD/B/', Buffer.alloc(0), false]])]));
    eq(z.map(f => [f.path, f.name, f.size]), [['CD/A/IM1', 'IM1', 1800], ['CD/B/IM1', 'IM1', 35000]], 'the files, without folders');
    eq([Buffer.from(await C.bytesOf(z[0])).equals(a), Buffer.from(await C.bytesOf(z[1])).equals(b)], [true, true], 'stored and packed files come out whole');
    const some = await C.bytesOf(z[1], 100);
    ok(some.byteLength >= 100 && Buffer.from(some).equals(b.subarray(0, some.byteLength)), 'the beginning alone');
    await refuses(() => C.listZip(new Blob([Buffer.alloc(300)])), /damaged/, 'no ZIP');
}

/* a series with a bright square in one corner, row for row as asked */
function slice(series, n, z, {study = '1.2.77', name = 'Series ' + series, orientation = '1\\0\\0\\0\\1\\0', position = '0\\0\\' + z, modality = 'MR'} = {}) {
    const {T} = C, px = new Int16Array(40 * 60).fill(100 + n);
    for (let y = 0; y < 10; y++) px.fill(1000, y * 60, y * 60 + 10);
    return Buffer.concat(C.writeDicom([[T.TransferSyntax, 'UI', '1.2.840.10008.1.2.1'], [T.SOPInstance, 'UI', `9.${series}.${n}`], [T.StudyDate, 'DA', '20250310'], [T.Modality, 'CS', modality], [T.SeriesDescription, 'LO', name], [T.PatientName, 'PN', 'Doe^Jane'], [T.StudyUID, 'UI', study], [T.SeriesUID, 'UI', study + '.' + series],
        [T.SeriesNumber, 'IS', series], [T.InstanceNumber, 'IS', n], [T.Position, 'DS', position], [T.Orientation, 'DS', orientation], [T.Samples, 'US', 1], [T.Photometric, 'CS', 'MONOCHROME2'], [T.Rows, 'US', 40], [T.Columns, 'US', 60], [T.PixelSpacing, 'DS', '2\\1'], [T.BitsAllocated, 'US', 16], [T.BitsStored, 'US', 16], [T.HighBit, 'US', 15], [T.Signed, 'US', 1], [T.WindowCenter, 'DS', '500'], [T.WindowWidth, 'DS', '1000']], px).map(p => Buffer.from(p.buffer, p.byteOffset, p.byteLength)));
}

async function page() {
    const {chromium} = createRequire(import.meta.url)('playwright');
    const TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png'}, asked = [];
    const server = createServer((q, r) => { const f = join(ROOT, decodeURIComponent(new URL(q.url, 'http://x').pathname)); asked.push(q.method + ' ' + q.url); if (!f.startsWith(ROOT) || !existsSync(f) || !statSync(f).isFile()) return r.writeHead(404).end(); r.writeHead(200, {'content-type': TYPES[extname(f)] || 'application/octet-stream'}).end(readFileSync(f)); });
    await new Promise(go => server.listen(0, '127.0.0.1', go));
    const url = `http://127.0.0.1:${server.address().port}/tools/dicom_viewer.html`, browser = await chromium.launch();
    const visit = async (as, look) => {
        const context = await browser.newContext(as), p = await context.newPage(), errors = [], away = [];
        p.on('pageerror', e => errors.push(e.message));
        await context.route(u => /^https?:$/.test(u.protocol) && u.hostname !== '127.0.0.1', r => { away.push(r.request().url()); r.abort(); });
        await p.goto(url);
        const v = {
            status: () => p.textContent('#stStatus'), shown: (re = /^Picture/) => p.waitForFunction(s => new RegExp(s).test(document.getElementById('stStatus').textContent), re.source, {timeout: 20000}),
            letters: () => p.evaluate(() => ['oN', 'oE', 'oS', 'oW'].map(i => document.getElementById(i).textContent).join(' ')),
            give: list => p.setInputFiles('#fileAny', list.map(([name, buffer]) => ({name, buffer, mimeType: 'application/octet-stream'}))),
            grey: (fx, fy) => p.evaluate(([x, y]) => { const c = document.getElementById('view'); return c.getContext('2d').getImageData(Math.round(c.width * x), Math.round(c.height * y), 1, 1).data[0]; }, [fx, fy])
        };
        await look(p, v);
        eq([errors, away], [[], []], 'no errors, nothing asked of other hosts');
        await context.close();
    };
    const desk = {viewport: {width: 1200, height: 760}}, phone = {viewport: {width: 390, height: 664}, isMobile: true, hasTouch: true};
    await Promise.all([
        visit(desk, async (p, v) => {
            await p.click('#example'); await v.shown();
            // the other series is asked for while every worker is still at the first one: whoever forgets to ask again waits for ever
            for (let k = 0; k < 9; k++) await p.evaluate(i => { selectSeries(0); return selectSeries(i); }, k % 2);
            await p.click('[data-i="0"]'); await v.shown(/of 30/);
            eq([await v.letters(), await p.locator('.serie').count(), await v.status()], ['A L P R', 2, 'Picture 16 of 30'], 'the example opens in its middle, seen from the feet');
            await p.click('[data-i="1"]'); await v.shown(/of 20/);
            eq(await v.letters(), 'H L F R', 'and from the front');
            await p.keyboard.press('ArrowDown'); await v.shown(/^Picture 12 of 20/);
            await p.keyboard.press('Home'); await v.shown(/^Picture 1 of 20/);
            await p.click('#btnMeta'); await p.waitForFunction(() => document.querySelectorAll('.row').length > 20);
            await p.fill('#metaSearch', 'orientation');
            eq(await p.locator('.row').count(), 1, 'the filter over the tags');
            await p.keyboard.press('Tab'); await p.click('#metaClose');
            await p.selectOption('#preset', 'bone');
            ok(/W 1800 {2}C 400/.test(await p.textContent('#hudBL')), 'a CT window by name');
            await p.mouse.move(500, 400); await p.mouse.down(); await p.mouse.move(560, 400, {steps: 4}); await p.mouse.up();
            eq(await p.inputValue('#preset'), 'own', 'dragging makes a window of one’s own');
            const own = await p.textContent('#hudBL');
            await p.keyboard.press('End'); await v.shown(/^Picture 20/);
            eq((await p.textContent('#hudBL')).split('Zoom')[0].replace(/^.* at \d+, \d+/, ''), own.split('Zoom')[0].replace(/^.* at \d+, \d+/, ''), 'which stays from picture to picture');
        }),
        visit(desk, async (p, v) => {
            // two folders of a CD with the same names inside, files in no order, beside things that are no scans
            const inside = [['CD/S1/IM2', slice(1, 9, 30), true], ['CD/S1/IM1', slice(1, 7, 10), true], ['CD/S1b/IM1', slice(1, 8, 20), false], ['CD/S2/IM1', slice(2, 1, 5, {orientation: '0\\1\\0\\0\\0\\-1', name: 'From the side'}), true], ['CD/DICOMDIR', Buffer.alloc(900), true], ['CD/viewer.exe', Buffer.alloc(900), true], ['CD/IHE.HTM', Buffer.alloc(900), true]];
            await v.give([['scan.zip', zipOf(inside)]]); await v.shown();
            eq([await p.locator('.serie .d').allTextContents(), await v.status(), await p.locator('#toast').isVisible()], [['Series 1', 'From the side'], 'Picture 2 of 3', false], 'a ZIP of a whole CD: two series, nothing said about the rest');
            await p.mouse.move(700, 300);
            const at = []; for (const k of ['Home', 'ArrowDown', 'ArrowDown']) { await p.keyboard.press(k); await p.waitForTimeout(150); await p.mouse.move(700 + at.length, 300); at.push((await p.textContent('#hudBL')).split(' ')[0]); }
            eq(at, ['107', '108', '109'], 'the slices follow the body, not the names, and the value under the pointer is the file’s');
            // 60 x 40 pixels of 1 x 2 mm: the picture is taller than its numbers say
            const box = await p.evaluate(() => { const q = place(); return [q.zy / q.zx, q.x, q.y, q.zx, q.zy, document.getElementById('view').getBoundingClientRect().left, document.getElementById('view').getBoundingClientRect().top]; });
            eq(box[0], 2, 'pixels that are not square keep their shape');
            await p.click('#mMeas');
            const to = (x, y) => [box[5] + box[1] + x * box[3], box[6] + box[2] + y * box[4]];
            await p.mouse.move(...to(10, 10)); await p.mouse.down(); await p.mouse.move(...to(40, 30), {steps: 3}); await p.mouse.up();
            eq(await p.evaluate(() => distance(state.measure)), '50.0 mm', '30 mm across and 40 mm down are 50 mm');
            for (const q of [[5, 10], [35, 10]]) { await p.waitForTimeout(400); await p.mouse.click(...to(...q)); }
            eq(await p.evaluate(() => distance(state.measure)), '30.0 mm', 'a click on each end measures as well');
            const [file] = await Promise.all([p.waitForEvent('download'), p.click('#btnPng')]);
            eq(file.suggestedFilename(), 'Series_1_3.png', 'the saved view');
            await p.click('[data-i="1"]'); await v.shown(/of 1$/);
            eq([await v.letters(), await p.isVisible('#film'), await p.isDisabled('#btnPlay')], ['H P F A', false, true], 'one picture from the side: no film strip');
            // a second choice while a scan is open: no scan in it, so the first one stays
            await v.give([['letter.docx', Buffer.alloc(900)]]); await p.waitForSelector('#toast:not([hidden])');
            ok(/not a DICOM file/.test(await p.textContent('#toast')) && await p.locator('.serie').count() === 2, 'a wrong file does not close the scan');
        }),
        visit(desk, async (p, v) => {
            const says = async (list, re, what) => { await v.give(list); await p.waitForSelector('#openNote:not([hidden])'); const t = await p.textContent('#openNote'); ok(re.test(t), what + ': ' + t); await p.evaluate(() => note('')); };
            await says([['DICOMDIR', Buffer.alloc(900)]], /whole folder/, 'the CD’s index alone');
            await says([['photo.dcm', Buffer.from('nothing '.repeat(90))]], /Not a DICOM/, 'a file that only has the name');
            await says([['scan.zip', Buffer.concat([Buffer.from('PK\x03\x04'), Buffer.alloc(500)])]], /ZIP file is damaged/, 'half a ZIP');
            const {T} = C, report = Buffer.concat(C.writeDicom([[T.TransferSyntax, 'UI', '1.2.840.10008.1.2.1'], [T.Modality, 'CS', 'SR']], new Int16Array(40)).map(b => Buffer.from(b)));
            await says([['report', report]], /a written report/, 'a report');
            // browsers, not Node, drop the end of deflated data with filler behind it
            await v.give([['z', Buffer.concat([inflateRawSync(unb(FIX.files.find(f => f.name === 'deflated').file)), Buffer.alloc(8)])]]); await v.shown();
            eq(await v.status(), 'Picture 1 of 1 · Deflate', 'a deflated file with filler at its end is complete');
            // a picture nobody here can unpack: said in the middle of the screen, and the next one still opens
            const video = Buffer.from(slice(1, 1, 0)), good = slice(1, 2, 9);
            const files = FIX.files.find(f => f.name === 'one picture in pieces'), odd = inflateRawSync(unb(files.file)), at = odd.indexOf('1.2.840.10008.1.2.4.80');
            odd.write('1.2.840.10008.1.2.4.99', at); odd.fill(7, odd.indexOf(Buffer.from([255, 216, 255])), odd.length - 16);
            await v.give([['odd', odd]]); await p.waitForSelector('#trouble:not([hidden])');
            ok(/damaged|cannot unpack|missing/.test(await p.textContent('#troubleText')), 'a picture that cannot be shown says why');
            await v.give([['a', video], ['b', good]]); await v.shown(/^Picture \d of 2/);
            eq([await p.isVisible('#trouble'), await v.letters()], [false, 'A L P R'], 'and the next scan opens');
        }),
        visit(phone, async (p, v) => {
            eq(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.getElementById('pickFiles').getBoundingClientRect().bottom < innerHeight), true, 'the button is in sight on a phone');
            await v.give([1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => ['a' + n, slice(1, n, n)]).concat([['b', slice(2, 1, 0, {name: 'Second'})]])); await v.shown();
            ok(await p.isVisible('.serie >> nth=1'), 'with several series the list opens by itself');
            await p.tap('[data-i="0"]'); await v.shown(/of 9/);
            eq([await p.isVisible('.rail'), await p.getAttribute('#mScroll', 'aria-pressed')], [false, 'true'], 'one is picked, the list goes, a finger scrolls');
            const touch = await p.context().newCDPSession(p), T = (type, ...pts) => touch.send('Input.dispatchTouchEvent', {type, touchPoints: pts.map(([x, y], id) => ({x, y, id}))});
            await T('touchStart', [180, 300]); await T('touchMove', [180, 340]); await T('touchMove', [180, 420]); await T('touchEnd'); await v.shown(/^Picture 9/);
            const zoom = () => p.evaluate(() => state.zoom), was = await zoom();
            await T('touchStart', [150, 300]); await T('touchStart', [150, 300], [210, 300]); await T('touchMove', [120, 300], [240, 300]); await T('touchEnd');
            ok(Math.abs(await zoom() / was - 2) < .1 && /^Picture 9/.test(await v.status()), 'two fingers zoom to twice the size and leave the picture');
            const x = () => p.evaluate(() => state.panX), left = await x();
            await T('touchStart', [180, 300]); await T('touchMove', [200, 300]); await T('touchMove', [230, 300]); await T('touchEnd');
            eq([await x() - left, (await v.status()).slice(0, 9)], [50, 'Picture 9'], 'one finger moves an enlarged picture');
            await p.waitForTimeout(800); await p.tap('#btnFit'); await p.tap('#mMeas');
            // the number beside the strip is invisible until the strip is held, and once caught the finger that began to measure there
            const line = await p.evaluate(() => { const r = document.getElementById('filmCursor').getBoundingClientRect(); return [r.left - 12, r.top]; });
            await T('touchStart', line); await T('touchMove', [line[0] - 60, line[1]]); await T('touchMove', [line[0] - 120, line[1]]); await T('touchEnd');
            ok(await p.evaluate(() => !!state.measure?.b), 'measuring can begin right beside the strip');
            await p.waitForTimeout(800);  // Chromium takes a tap right behind a quick drag for the end of the drag
            await p.tap('#btnRail'); await p.tap('[data-i="1"]'); await v.shown(/of 1$/);
            ok(/Second/.test(await p.textContent('#hudTR')), 'the second series is within reach');
            eq(await p.evaluate(() => [...document.querySelectorAll('.tools > *')].filter(e => e.offsetWidth && (e.getBoundingClientRect().right > innerWidth || e.getBoundingClientRect().left < 0)).map(e => e.id)), [], 'every tool is in sight on a phone, none beyond the edge');
            const small = await zoom();
            for (const want of [2.5, 1]) { await p.waitForTimeout(400); for (let k = 0; k < 2; k++) { await T('touchStart', [180, 350]); await T('touchEnd'); } eq(+(await zoom() / small).toFixed(2), want, want > 1 ? 'two taps show one spot larger' : 'two more show the whole picture again'); }
            // an ultrasound picture has its own writing in the corners
            await v.give([['us', slice(1, 1, 0, {modality: 'US', orientation: ''})]]); await v.shown(/of 1$/);
            eq(await p.isVisible('#hudTL'), false, 'nothing is written over an ultrasound picture');
        })
    ]);
    eq(asked.filter(a => !a.startsWith('GET')), [], 'nothing is sent');
    await browser.close(); server.close();
}

const parts = {pictures, files, sides, zip, page}, wanted = process.argv.slice(2);
for (const [name, run] of Object.entries(parts)) if (!wanted.length || wanted.includes(name)) { const a = passed, b = failed; try { await run(); } catch (e) { failed++; console.log('FAIL', name, e.stack.split('\n').slice(0, 4).join('\n')); } console.log(`${name}: ${passed - a} passed${failed > b ? `, ${failed - b} FAILED` : ''}`); }
console.log(failed ? `${failed} FAILED` : `all ${passed} passed`);
process.exit(failed ? 1 : 0);
