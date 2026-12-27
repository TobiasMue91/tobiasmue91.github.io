#!/usr/bin/env node
// Test suite for tools/barcode_generator.html (Barcode Generator).
//
// The page promises bars that any scanner reads as exactly what was typed, a kind that fits the number, a wrong check digit
// named and never printed, true sizes, and sheets on which every code of a pasted list stands on a label of its own.
//   bars    330 codes of all eleven kinds, bar for bar as another program (zxing-cpp) read them: test/barcode_generator.vectors.json,
//           written by util/barcode_generator/judge.py. After a change to an encoder run that first, it needs three pip packages
//   read    what people type and paste: which kind it becomes, what is added, what is refused and which correction is offered
//   list    spreadsheet columns, headings, CSV, own numbers that look like product numbers, Excel's lost zeros, number series
//   labels  every kind on every label size: inside its label, quiet zones kept, bars a whole number of printer dots
//   files   the PDF's table of contents, the ZIP, the size written into a PNG, file names
//   page    (Chromium, own server) the real page on a phone and a desktop: example, correction, list to sheet, the pixels of a saved
//           PNG, the PDF, undo, a reload, no sideways scrolling, no errors, nothing sent anywhere
//
//   npm run test:barcode                      # or: node test/barcode_generator.mjs
//   node test/barcode_generator.mjs bars read # named parts only; all but `page` run without a browser

import {readFileSync, existsSync, statSync} from 'node:fs';
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import {extname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import vm from 'node:vm';

const ROOT = fileURLToPath(new URL('..', import.meta.url)), HTML = readFileSync(join(ROOT, 'tools/barcode_generator.html'), 'utf8');
const box = vm.createContext({TextEncoder});
vm.runInContext(HTML.match(/<script id="core">([\s\S]*?)<\/script>/)[1] + ';globalThis.B = Barcode', box);
const B = box.B;
let passed = 0, failed = 0;
const eq = (got, want, what) => { if (JSON.stringify(got) === JSON.stringify(want)) return passed++; failed++; console.log(`FAIL ${what}\n     got  ${JSON.stringify(got)}\n     want ${JSON.stringify(want)}`); };
const ok = (yes, what) => eq(!!yes, true, what);
const runs = m => m.match(/1+|0+/g).map(r => r.length.toString(16)).join('');
const VECTORS = JSON.parse(readFileSync(new URL('barcode_generator.vectors.json', import.meta.url)));

function bars() {
    for (const [type, raw, value, addon, want] of VECTORS) { const r = B.read(raw, type); eq([r.value, r.addon, runs(r.modules)], [value, addon, want], `${type} ${raw}`); }
    eq(new Set(VECTORS.map(v => v[0])).size, 11, 'all eleven kinds are among the vectors');
    // Code 128 in its shortest form: pairs of digits in set C, no needless change of set
    eq(B.c128Codes('12345678').length, 7, 'eight digits: start, four pairs, check, stop');
    eq(B.c128Codes('A1234').length, 7, 'a letter and four digits: a change to set C is worth nothing yet');
    eq(B.c128Codes('AB123456').length, 9, 'six digits after two letters are worth the change to set C');
}

function read() {
    const got = (t, want) => { const r = B.read(t, want); return r.ok ? [r.type, r.value + (r.addon ? '+' + r.addon : '')] : ['no', (r.choices || []).map(c => c.text || c.type).join(' ')]; };
    for (const [t, kind, value] of [
        ['9506000134352', 'ean13', '9506000134352'], [' 9 506000 134352 ', 'ean13', '9506000134352'], ['９５０６０００１３４３５２', 'ean13', '9506000134352'], ['\u200b9506000134352\ufeff', 'ean13', '9506000134352'], ['EAN: 9506000134352', 'ean13', '9506000134352'],
        ['EAN-13: 9506000134352', 'ean13', '9506000134352'], ['9506000134353', 'no', '9506000134352 code128'], ['036000291452', 'upca', '036000291452'], ['0 36000 29145 2', 'upca', '036000291452'], ['03600029145', 'upca', '036000291452'],
        ['36000291452', 'upca', '036000291452'], ['036000291453', 'no', '036000291452 0360002914539 code128'], ['400638133393', 'no', '400638133390 4006381333931 code128'], ['96385074', 'ean8', '96385074'], ['04252614', 'upce', '04252614'],
        ['96385075', 'code128', '96385075'], ['1234567', 'code128', '1234567'], ['09506000134352', 'itf14', '09506000134352'], ['20261227161500', 'code128', '20261227161500'],
        ['978-0-306-40615-7', 'isbn', '9780306406157'], ['0-306-40615-2', 'isbn', '9780306406157'], ['ISBN 0306406152', 'isbn', '9780306406157'], ['0-8044-2957-X', 'isbn', '9780804429573'], ['ISBN 0-306-40615-3', 'no', ''], ['9780306406157 51299', 'isbn', '9780306406157+51299'],
        ['0-306-40615-2 $14.99', 'isbn', '9780306406157+51499'], ['9780306406157 14.99', 'isbn', '9780306406157+51499'], ['978-0-306-40615-7 USD 9', 'isbn', '9780306406157+50900'], ['9780306406157 CAD 19,95', 'isbn', '9780306406157+61995'], ['9780306406157 12,99 €', 'no', '9780306406157 9780306406157 90000'], ['9780306406157 $120.00', 'no', '9780306406157 9780306406157 90000'], ['0306406152', 'code128', '0306406152'], ['ISSN 0317-8471', 'ean13', '9770317847001'], ['ISSN 0317-8472', 'no', ''], ['9770317847001 05', 'ean13', '9770317847001+05'], ['538943088682 55', 'upca', '538943088682+55'],
        ['INV-0042', 'code128', 'INV-0042'], ['a–b', 'code128', 'a-b'], ['abc def', 'code128', 'abc def'], ['Müller', 'no', ''], ['x'.repeat(81), 'no', ''], ['4.00638E+12', 'no', ''], ['4,00638E+12', 'no', ''], ['', 'no', ''], ['   ', 'no', '']]) eq(got(t), [kind, value], `"${t}"`);
    for (const [want, t, kind, value] of [
        ['ean13', '950600013435', 'ean13', '9506000134352'], ['ean13', '036000291452', 'ean13', '0036000291452'], ['ean13', 'ABC', 'no', 'code128'], ['ean13', '12345', 'no', 'code128'], ['ean8', '9638507', 'ean8', '96385074'], ['upce', '425261', 'upce', '04252614'],
        ['upce', '042100005264', 'upce', '04252614'], ['upce', '036000291452', 'no', ''], ['upce', '34252614', 'no', ''], ['isbn', '9506000134352', 'no', ''], ['isbn', '030640615X', 'no', ''], ['itf', '123', 'itf', '0123'], ['itf', 'A1', 'no', 'code128'], ['itf14', '0950600013435', 'itf14', '09506000134352'],
        ['code39', 'ab-1', 'code39', 'AB-1'], ['code39', '*AB*', 'code39', 'AB'], ['code39', 'a_b', 'no', 'code128'], ['codabar', '123', 'codabar', 'A123A'], ['codabar', 'b12-3c', 'codabar', 'B12-3C'], ['codabar', 'hello', 'no', ''], ['code128', '9506000134353', 'code128', '9506000134353']]) eq(got(t, want), [kind, value], `${want}: "${t}"`);
    // GS1's own rules, and a slip in each
    const g = t => B.read(t).error || '';
    eq(B.read('(01)09506000134352(17)271231(10)ABC123').note, 'It says: GTIN 09506000134352, expiry date 31 Dec 2027, batch ABC123.', 'GS1 told back in words');
    ok(/last digit should be 2/.test(g('(01)09506000134353')), 'wrong check digit in a GTIN'); ok(/date/.test(g('(17)271331')), 'month 13'); ok(/date/.test(g('(17)270230')), '30 February'); eq(g('(17)280229'), '', '29 February of a leap year'); eq(g('(17)271200'), '', 'day 00 is the end of the month');
    ok(/up to 20/.test(g('(10)' + 'A'.repeat(21))), 'batch too long'); ok(/digits only/.test(g('(17)27123A')), 'letters in a date'); ok(/does not allow/.test(g('(10)a b')), 'a space'); ok(/not a GS1 number/.test(g('(05)1')), 'unknown part'); ok(/brackets/.test(B.read('x(01)09506000134352', 'gs1').error), 'text in front of the first part'); ok(/48/.test(g('(91)' + 'A'.repeat(60))), 'too long as a whole');
    ok(!/[\u00f1]/.test(B.read('(01)09506000134352(10)A').value), 'the separator is never printed');
    ok(B.read('9780306406157 51299').note.includes('US $12.99'), 'the price behind a book is told');
    // Any digit changed, any two neighbours swapped that differ in weight: noticed
    for (let i = 0; i < 13; i++) { const d = [...'9506000134352']; d[i] = String((+d[i] + 1) % 10); ok(!B.read(d.join('')).ok, `digit ${i + 1} mistyped`); }
}

function list() {
    const rows = (t, ...a) => { const l = B.list(t, ...a); return l.rows.map(r => (r.got.ok ? r.got.type + ':' : 'no:') + r.code); };
    const T = 'Name\tEAN\tPrice\nMug, blue\t9506000134352\t12,90\nBowl\t9506000134369\t8';
    const l = B.list(T); eq([l.column, l.heads, l.rows.map(r => r.line), l.rows[0].text], [1, ['Name', 'EAN', 'Price'], [2, 3], ['Mug, blue', '12,90']], 'a table with headings');
    eq(B.list('Mug\t9506000134352\nBowl\t9506000134369').column, 1, 'without headings the column with check digits is taken'); eq(B.list('Mug\tA1\nBowl\tA2').column, 0, 'else the first'); eq(B.list(T, 'auto', 0).rows[0].code, 'Mug, blue', 'another column by choice');
    eq(rows('SKU;Name\nA-1;"Mug; blue"\nA-2;Bowl'), ['code128:A-1', 'code128:A-2'], 'CSV with quotes'); eq(B.list('SKU;Name\nA-1;"Mug; ""blue"""').rows[0].text, ['Mug; "blue"'], 'quotes in quotes');
    eq(rows('9506000134352\r\n\r\n9506000134369\r\n'), ['ean13:9506000134352', 'ean13:9506000134369'], 'empty lines and Windows line ends'); eq(B.list('a\n\nb').rows.map(r => r.line), [1, 3], 'line numbers as in the field');
    eq(rows('9506000134352\n9506000134369\n9506000134370'), ['ean13:9506000134352', 'ean13:9506000134369', 'no:9506000134370'], 'one typing mistake among product numbers');
    const own = Array.from({length: 20}, (_, i) => String(20260000 + i)); ok(rows(own.join('\n')).every(r => r.startsWith('code128')), 'own eight-digit numbers all become one kind, those that fit by chance too');
    eq(rows('36000291452\n12345678905'), ['upca:36000291452', 'upca:12345678905'], 'zeros lost in a spreadsheet'); eq(rows('9506000134352\n(01)09506000134352(10)A,B'), ['ean13:9506000134352', 'gs1:(01)09506000134352(10)A,B'], 'a comma in one line is no column');
    eq(rows(''), [], 'nothing'); eq(rows('Name\tEAN\nMug\t\nBowl\t9506000134352'), ['no:', 'ean13:9506000134352'], 'a row without a code is named');
    const W = B.list('Honey 9506000134352 6.50\nOat biscuits 9506000134369 3,20 €\n9506000134376 Green tea 500 g $4.80\nMug 9506000134380 9.00');
    eq([W.heads, W.rows.map(r => [r.code, ...r.text]), W.rows.map(r => r.got.ok)], [['number', 'name', 'price'], [['9506000134352', 'Honey', '6.50'], ['9506000134369', 'Oat biscuits', '3,20 €'], ['9506000134376', 'Green tea 500 g', '$4.80'], ['9506000134380', 'Mug', '9.00']], [true, true, true, false]], 'number, name and price with spaces between them');
    eq(B.list('Honey 9506000134352 6,50\nTea 9506000134369 3,20').rows.map(r => r.text), [['Honey', '6,50'], ['Tea', '3,20']], 'decimal commas are no columns'); eq(B.list('Name EAN Price\nHoney - 9506000134352').rows.map(r => [r.line, r.code, ...r.text]), [[2, '9506000134352', 'Honey']], 'headings and a dash');
    eq(rows('Honey 9506000134352 6.50', 'code128'), ['code128:Honey 9506000134352 6.50'], 'all of it in the bars, if asked for'); eq(rows('9780306406157 $14.99\nISBN 978-0-306-40615-7'), ['isbn:9780306406157 $14.99', 'isbn:ISBN 978-0-306-40615-7'], 'the price behind an ISBN goes into its bars'); eq(rows('9506000134352 12'), ['ean13:9506000134352 12'], 'an issue number is no price');
    eq(rows('SHELF 12 ROW 3\nSHELF 12 ROW 4'), ['code128:SHELF 12 ROW 3', 'code128:SHELF 12 ROW 4'], 'words without a product number stay one code');
    eq(B.series('A-0098', 4), ['A-0098', 'A-0099', 'A-0100', 'A-0101'], 'series keeps zeros'); eq(B.series('9'.repeat(20), 2), ['9'.repeat(20), '1' + '0'.repeat(20)], 'series beyond 2^53'); eq(B.series('2-10X', 2, 5), ['2-10X', '2-15X'], 'series: the last number counts'); eq(B.series('abc', 3), null, 'series without a number');
    const big = Array.from({length: 10000}, (_, i) => 'SKU-' + i).join('\n'), t = Date.now(); eq(B.list(big).rows.length, 10000, '10,000 lines'); ok(Date.now() - t < 3000, '10,000 lines are read in under three seconds');
}

function labels() {
    const one = {}; VECTORS.forEach(v => { if (!v[3]) one[v[0]] = one[v[0]] && one[v[0]].modules.length <= B.read(v[1], v[0]).modules.length ? one[v[0]] : B.read(v[1], v[0]); });
    for (const L of [...B.SHEETS, ...B.ROLLS]) for (const dpi of [203, 300, 600]) for (const [type, s] of Object.entries(one)) {
        const r = B.label(s, ['A name', '9.99'], L, B.helv, dpi), rects = r.ops.filter(o => o.r), dots = r.x * dpi / 25.4, what = `${type} on ${L.id} at ${dpi} dpi`;
        ok(Math.abs(dots - Math.round(dots)) < 1e-6 && dots >= .999, what + ': bars are whole dots');
        if (!r.fits) continue; // the page says so and does not print it
        ok(rects.every(o => o.r[0] >= -.01 && o.r[1] >= -.01 && o.r[0] + o.r[2] <= L.w + .01 && o.r[1] + o.r[3] <= L.h + .01), what + ': inside the label');
        const bar = type === 'itf14' ? rects.slice(0, -4) : rects, room = type === 'itf14' ? 0 : s.quiet[0] * r.x; ok(bar[0].r[0] >= room - .02, what + ': quiet zone');
    }
    for (const [id, type] of [['l7160', 'ean13'], ['5160', 'upca'], ['l7651', 'ean13'], ['5167', 'upca'], ['r1', 'ean13'], ['l7160', 'code128']]) for (const dpi of [203, 600]) { const r = B.label(one[type], ['Name', '9.99'], [...B.SHEETS, ...B.ROLLS].find(s => s.id === id), B.helv, dpi); ok(r.fits && !r.fine, `${type} fits ${id} at ${dpi} dpi with bars a till reads`); }
    for (const S of B.SHEETS) { const a = B.place(S, 0), z = B.place(S, S.cols * S.rows - 1); ok(a.x > -.01 && a.y > -.01 && z.x + S.w < S.page[0] + .01 && z.y + S.h < S.page[1] + .01 && z.page === 0 && B.place(S, S.cols * S.rows).page === 1, `${S.id} lies on its paper`); }
    for (const c of ['9506000134352', '9780306406157 51499', 'INV-0042', '95012346']) { const d = B.draw(B.read(c), {x: .33, h: 20, pad: 1}), y = d.ops.flatMap(o => o.r ? [o.r[1], o.r[1] + o.r[3]] : B.glyphPath(o, (k, p) => p.filter((_, i) => i % 2) + ',').split(',').filter(Boolean).map(Number)); ok(Math.min(...y) >= .7 && Math.max(...y) <= d.h - .7, c + ': a file of its own has white above and below, and no digit is cut'); }
    eq([B.read('978-0-306-40615-7').head, B.read('0-306-40615-2').head, B.read('9780306406157').head], ['ISBN 978-0-306-40615-7', 'ISBN 978-0-306-40615-7', 'ISBN 9780306406157'], 'an ISBN keeps the hyphens it was typed with');
    const s = B.SHEETS.find(x => x.id === '5160'); eq([s.left, s.top, s.px, s.w].map(v => +(v / 25.4).toFixed(4)), [.1875, .5, 2.75, 2.625], 'Avery 5160 as Microsoft lists it, in inches');
    const d = B.draw(B.read('9506000134352'), {x: .33, h: 22.85}); eq([+d.w.toFixed(2), +(d.h).toFixed(1)], [37.29, 25.7], 'an EAN-13 at 100 % is 37.29 mm wide');
}

async function files() {
    const d = B.draw(B.read('9506000134352'), {x: .33, h: 22.85}), pdf = await B.pdf(2, () => ({...d, ops: [...d.ops, {t: 'Größe (1) \\ €', at: [10, 10], size: 3, w: 10}]})), s = Buffer.from(pdf).toString('latin1');
    const at = +s.match(/startxref\n(\d+)/)[1], rows = s.slice(at).match(/^\d{10} 00000 n/gm); ok(s.slice(at, at + 4) === 'xref', 'PDF: startxref points at the table'); rows.forEach((r, i) => ok(s.startsWith(`${i + 1} 0 obj`, +r.slice(0, 10)), `PDF: object ${i + 1} lies where the table says`));
    ok(s.includes('(Gr\\366\\337e \\(1\\) \\\\ \\200) Tj'), 'PDF: umlauts, brackets and the euro sign'); ok(/MediaBox\[0 0 105\.7\d+ /.test(s), 'PDF: true size');
    const z = Buffer.from(B.zip([{name: 'ä.txt', bytes: new TextEncoder().encode('hello')}])); eq([z.readUInt32LE(14), z.readUInt32LE(18), z.slice(30, 35).toString()], [0x3610a686, 5, 'ä.tx'], 'ZIP: checksum, length, name');
    const used = new Set(); eq([B.fileName('a/b:c*', 'png', used), B.fileName('A/b:c*', 'png', used), B.fileName('...', 'svg')], ['a-b-c-.png', 'A-b-c- (2).png', 'barcode.svg'], 'file names a disk takes, no two alike');
    ok(!/[^\x00-\x7f]/.test(B.svg(1, 1, [])) && B.svg(10, 5, d.ops).startsWith('<svg xmlns="http://www.w3.org/2000/svg" width="10mm" height="5mm"'), 'SVG says its size in mm');
}

async function page() {
    const {chromium} = createRequire(import.meta.url)('playwright'), TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.webp': 'image/webp'};
    const server = createServer((q, r) => { const f = join(ROOT, decodeURIComponent(new URL(q.url, 'http://x').pathname)); if (!f.startsWith(ROOT) || !existsSync(f) || !statSync(f).isFile()) return r.writeHead(404).end(); r.writeHead(200, {'content-type': TYPES[extname(f)] || 'application/octet-stream'}).end(readFileSync(f)); });
    await new Promise(go => server.listen(0, '127.0.0.1', go));
    const url = `http://127.0.0.1:${server.address().port}/tools/barcode_generator.html`, browser = await chromium.launch(), errors = [], out = [];
    const open = async (o = {}) => { const c = await browser.newContext({locale: 'de-DE', ...o}), p = await c.newPage(); p.on('pageerror', e => errors.push(e.message)); p.on('request', q => { if (/^https?:/.test(q.url()) && !q.url().startsWith('http://127.0.0.1')) out.push(q.url()); }); await p.goto(url); return p; };
    const save = async (p, id) => { const [d] = await Promise.all([p.waitForEvent('download'), p.click('#' + id)]); return {name: d.suggestedFilename(), bytes: readFileSync(await d.path())}; };
    const text = (p, id) => p.innerText('#' + id);
    await Promise.all([(async () => {
        const p = await open({viewport: {width: 390, height: 664}, isMobile: true, hasTouch: true});
        ok(/EAN-13, check digit correct/.test(await text(p, 'say')), 'phone: the example stands there, read'); ok(await p.evaluate(() => document.getElementById('png').getBoundingClientRect().bottom <= innerHeight), 'phone: Download is on the first screen');
        await p.tap('#src'); await p.waitForTimeout(60); await p.keyboard.type('4006381333932'); ok(/should be 1, not 2/.test(await text(p, 'say')), 'phone: typing replaces the example, a wrong digit is named'); ok(await p.isDisabled('#png'), 'phone: nothing wrong can be saved');
        await p.tap('#say .fix button'); eq(await p.inputValue('#src'), '4006381333931', 'phone: one tap corrects it');
        const f = await save(p, 'png'); eq(f.name, '4006381333931.png', 'the file is named after the code');
        const m = B.read('4006381333931').modules, row = await p.evaluate(async b64 => { const b = await createImageBitmap(await (await fetch('data:image/png;base64,' + b64)).blob()), c = document.createElement('canvas'); c.width = b.width; c.height = b.height; const g = c.getContext('2d'); g.drawImage(b, 0, 0); return [...g.getImageData(0, 200, b.width, 1).data].filter((_, i) => i % 4 === 0); }, f.bytes.toString('base64'));
        eq([row.length, row.every(v => v === 0 || v === 255), Array.from({length: 95}, (_, i) => row.slice((i + 11) * 8, (i + 12) * 8).every(v => (v === 0) === (m[i] === '1'))).every(Boolean)], [113 * 8, true, true], 'PNG: every module is 8 clean pixels, quiet zones included');
        eq(f.bytes.readUInt32BE(f.bytes.indexOf('pHYs') + 4), 23622, 'PNG: 600 dpi is written into it');
        for (const t of ['(01)09506000134352(17)271231(10)ABC123', 'Müller', '']) { await p.fill('#src', t); eq(await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 0, `phone: no sideways scrolling with "${t}"`); }
        await p.context().close();
    })(), (async () => {
        const p = await open({viewport: {width: 1280, height: 800}}), T = 'Name\tEAN\tPreis\nBecher\t9506000134352\t5 €\nTasse śniadaniowa\t9506000134369\t6 €\nTeller\t9506000134370\t7 €';
        await p.fill('#src', T); ok(/2 barcodes, all EAN-13. 1 line left out/.test(await text(p, 'say')) && /Line 4/.test(await text(p, 'say')), 'a table: two good, one named'); eq(await p.getAttribute('#t2', 'aria-selected'), 'true', 'a list opens the sheet'); ok(/1 line missing/.test(await text(p, 'cap')), 'the sheet says that a line is missing');
        await p.click('#say .fix button'); ok(/3 barcodes/.test(await text(p, 'say')), 'the line is corrected in place'); ok((await p.inputValue('#src')).includes('Teller\t9506000134376\t7 €'), 'and the rest of it left alone'); await p.click('#say .link'); eq(await p.inputValue('#src'), T, 'Undo brings the text back');
        await p.fill('#copies', '4'); await p.click('#sheet .cell >> nth=5'); eq(await p.inputValue('#first'), '6', 'a tap on a label starts there'); ok(/8 labels on 1 page/.test(await text(p, 'cap')), 'copies are counted'); await p.fill('#copies', '40'); ok(/80 labels on 5 pages/.test(await text(p, 'cap')), 'and run over pages');
        const f = await save(p, 'pdf'); eq([f.bytes.slice(0, 5).toString(), (f.bytes.toString('latin1').match(/\/Type\/Page\//g) || []).length], ['%PDF-', 5], 'PDF: five pages');
        await p.click('#colChecks input >> nth=1'); ok(!(await p.innerHTML('#sheet')).includes('5 €'), 'a column can be left off the label');
        await p.waitForTimeout(700); await p.reload(); await p.waitForTimeout(150); eq([await p.inputValue('#src'), await p.inputValue('#copies'), await p.inputValue('#first'), await p.isChecked('#colChecks input >> nth=1')], [T, '40', '6', false], 'a reload keeps list and settings');
        await p.click('#clear'); await p.click('#ser'); await p.fill('#sFrom', 'LT-001'); await p.fill('#sN', '120'); await p.keyboard.press('Enter'); await p.waitForTimeout(80); ok((await p.inputValue('#src')).endsWith('LT-119\nLT-120'), 'a number series');
        await p.click('#t1'); await p.click('#next'); ok(/2 of 120/.test(await text(p, 'where')), 'one by one'); const z = await save(p, 'zip'); eq(z.bytes.readUInt16LE(z.bytes.length - 12), 120, 'ZIP: 120 pictures');
        await p.evaluate(() => { localStorage.setItem('kept.barcode_generator', '{"broken'); }); await p.context().close();
    })(), (async () => {
        const p = await open({viewport: {width: 1000, height: 800}, locale: 'en-US'}); eq(await p.inputValue('#paper'), '5160', 'American visitors start with American labels');
        await p.click('#t2'); ok(/30 labels on 1 page/.test(await text(p, 'cap')), 'one code fills the sheet'); await p.selectOption('#paper', 'custom'); await p.fill('#cw', '90'); ok(/wider or higher than the paper/.test(await text(p, 'cap')) && await p.isDisabled('#pdf'), 'labels wider than the paper are not printed');
        await p.setInputFiles('#file', {name: 'list.csv', mimeType: 'text/csv', buffer: Buffer.from('SKU;Artikel\nA-1;Gr\xf6\xdfe L\nA-2;Klein', 'latin1')}); await p.waitForTimeout(300); ok(/Größe L/.test(await p.inputValue('#src')) && /2 barcodes/.test(await text(p, 'say')), 'a CSV from Excel is opened, umlauts right'); await p.click('#say .link'); eq(await p.inputValue('#src'), '9506000134352', 'and can be undone');
        await p.context().close();
    })(), (async () => {
        const p = await open({viewport: {width: 700, height: 360}, isMobile: true, hasTouch: true}), tab = () => p.getAttribute('#t2', 'aria-selected');
        ok(await p.evaluate(() => document.getElementById('png').getBoundingClientRect().bottom <= innerHeight), 'phone held sideways: bars and Download side by side with the field');
        await p.fill('#src', 'Honey 9506000134352 6.50\nTea 9506000134369 3.20'); eq(await tab(), 'true', 'a list in words opens the sheet'); ok(/>Honey<.*>6.50<.*>Tea</s.test(await p.innerHTML('#sheet')) && await p.isHidden('#colBox'), 'with name and price on the labels');
        await p.click('#say .link'); eq(await p.inputValue('#type'), 'code128', 'or all of it in the bars'); await p.tap('#t2'); await p.fill('#src', '9506000134352'); await p.selectOption('#type', 'auto'); eq(await tab(), 'false', 'one number after a list is one barcode again');
        await p.context().close();
    })()]);
    eq(errors, [], 'no errors'); eq(out, [], 'no request to another host');
    await browser.close(); server.close();
}

const parts = {bars, read, list, labels, files, page}, asked = process.argv.slice(2);
for (const name of asked.length ? asked : Object.keys(parts)) { const p = passed, f = failed; await parts[name](); console.log(`${name}: ${passed - p} passed${failed - f ? `, ${failed - f} FAILED` : ''}`); }
process.exit(failed ? 1 : 0);
