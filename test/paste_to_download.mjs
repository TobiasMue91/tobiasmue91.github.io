#!/usr/bin/env node
// Test suite for tools/paste_to_download.html (Paste to Download).
//
// The page promises that what is pasted lands in the downloads at once, as a file of the type a person would expect, unchanged unless the
// page says so, and that name and type can be corrected without pasting again. `core` runs the DOM-free <script id="core"> block in Node:
// some 250 pasted texts with the ending each should get (test/paste_to_download.samples.mjs, the second list written without sight of the
// detector: at least 95 in 100 of it, and never a plain text taken for something else in more than 3), tables for Excel read back, names, data: links.
// `page` pastes into the real page in Chromium: text, cells beside their picture (as Excel copies them), a picture to JPG and WebP, two files at once, the
// button, a refused clipboard, names, the switch, the list of the old page, and that nothing leaves the browser.
//
//   node test/paste_to_download.mjs            # both
//   node test/paste_to_download.mjs core       # without a browser

import {readFileSync, existsSync, statSync} from 'node:fs';
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {extname, join} from 'node:path';
import vm from 'node:vm';
import * as zlib from 'node:zlib';
import {own, unseen} from './paste_to_download.samples.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url)), only = process.argv.slice(2);
const {crc32} = zlib;            // from Node 22 on
let passed = 0, failed = 0;
const ok = (cond, what) => { if (cond) passed++; else { failed++; console.error('FAIL ' + what); } };
const eq = (got, want, what) => ok(JSON.stringify(got) === JSON.stringify(want), `${what}: got ${JSON.stringify(got)?.slice(0, 300)}, want ${JSON.stringify(want)}`);
const wants = s => !only.length || only.includes(s);

function core() {
    const html = readFileSync(join(ROOT, 'tools/paste_to_download.html'), 'utf8'), box = vm.createContext({atob, unescape, encodeURIComponent, Uint8Array, DataView, TextEncoder});
    vm.runInContext(html.match(/<script id="core">([\s\S]*?)<\/script>/)[1] + ';this.Paste = Paste', box);
    const P = box.Paste;

    for (const [want, text] of own) { const got = P.detect(text); ok(want.split('/').includes(got), `${want}, not ${got}: ${JSON.stringify(text.slice(0, 80))}`); }
    const miss = unseen.filter(([want, text]) => !want.split('/').includes(P.detect(text)));
    ok(miss.length <= unseen.length * .05, `unseen texts: ${miss.length} of ${unseen.length} wrong: ${miss.map(([w, t]) => `${w}→${P.detect(t)} ${JSON.stringify(t.slice(0, 40))}`).join('; ')}`);
    ok(miss.filter(([w]) => w.split('/')[0] === 'txt').length <= 3, 'plain texts stay plain');
    for (const [want, text] of [...own, ...unseen].filter(([w]) => w !== 'tsv')) {      // Windows line ends and blanks around it change nothing
        const got = P.detect(text);
        eq(P.detect('\n' + text.replace(/\r?\n/g, '\r\n') + '\r\n\r\n'), got, `with CRLF: ${JSON.stringify(text.slice(0, 60))}`);
    }
    for (const [name, text] of Object.entries({empty: '', blank: ' \n ', emoji: '😀', brace: '{', angle: '<', quote: '"', rtl: 'مرحبا، كيف حالك؟'})) eq(P.detect(text), 'txt', name);

    // a hostile or huge paste is answered at once
    const big = 'a,"b\n'.repeat(200000);
    for (const [name, text] of Object.entries({quotes: big, spaces: ' '.repeat(5e5) + 'x', braces: '{'.repeat(3e5), css: 'a{b:c;}\n'.repeat(60000), words: 'word '.repeat(4e5), dashes: '-'.repeat(3e5), tags: '<a '.repeat(2e5), hashes: '# '.repeat(2e5), keys: 'a: '.repeat(2e5),
        table: 'a\tb\tc\n'.repeat(2e5), select: 'select ' + 'a, '.repeat(3e4), parens: '('.repeat(1e5) + '=>', letters: 'a'.repeat(1e6), commas: ','.repeat(3e5)})) {
        const t = performance.now(); P.detect(text); const ms = performance.now() - t;
        ok(ms < 1500, `${name}: ${Math.round(ms)} ms`);
    }

    eq(P.csv('a\tb\n1\t2'), 'a,b\r\n1,2\r\n', 'cells to CSV');
    eq(P.csv('Name\tPreis\nMüller, Anna\t1,50\n"zwei\nZeilen"\t"sagt ""ja"""\n', ';'), 'Name;Preis\r\nMüller, Anna;1,50\r\n"zwei\nZeilen";"sagt ""ja"""\r\n', 'semicolons, line breaks and quotes');
    eq(P.csv('Größe\t5" Rohr\nx\t', ','), 'Größe,"5"" Rohr"\r\nx,\r\n', 'an inch sign and an empty cell');
    eq(P.csv('a,b\n1,2'), 'a,b\n1,2', 'a CSV stays as it is');
    eq(P.csv('no table here'), 'no table here', 'neither is a text');
    eq(P.content('ä\tb\n1\t2', 'csv', ','), '\ufeffä,b\r\n1,2\r\n', 'the mark Excel needs');
    eq(P.content('a\tb\n1\t2', 'csv', ',')[0], 'a', 'and only where it is needed');
    for (const ext of ['txt', 'tsv', 'md', 'json']) eq(P.content(' ä\tb\r\n\r\n', ext, ','), ' ä\tb\r\n\r\n', ext + ' is saved letter for letter');

    // the workbook, its stored parts read back
    const parts = bytes => { const b = Buffer.from(bytes), out = {}; for (let i = 0; b.readUInt32LE(i) === 0x04034b50;) { const n = b.readUInt16LE(i + 26), size = b.readUInt32LE(i + 18), at = i + 30 + n; out[b.toString('utf8', i + 30, at)] = b.toString('utf8', at, at + size); if (crc32) ok(crc32(b.subarray(at, at + size)) === b.readUInt32LE(i + 14), 'checksum'); i = at + size; } return out; };
    const cells = (text, marks) => [...parts(P.xlsx(text, marks))['xl/worksheets/sheet1.xml'].matchAll(/<c r="([A-Z]+\d+)"[^>]*>(?:<v>(.*?)<\/v>|<is><t[^>]*>([\s\S]*?)<\/t><\/is>)<\/c>/g)].map(m => m[1] + (m[2] !== undefined ? '=' + m[2] : ':' + m[3]));
    eq(cells('Id\tSum\n007\t1,204.50\n1/2\t-3\n\t=A1&"x"\n'), ['A1:Id', 'B1:Sum', 'A2:007', 'B2=1204.50', 'A3:1/2', 'B3=-3', 'B4:=A1&amp;"x"'], 'numbers are numbers, codes, dates and formulas stay text');
    eq(cells('a;b\n1.204,50;7,5', {group: '.', decimal: ','}), ['A1:a', 'B1:b', 'A2=1204.50', 'B2=7.5'], 'numbers as Germans write them');
    eq(['1,2,3', '12,34', '1.2.3', '1234567890123456', '5%', '1e5', '+49', '0.5', '0', '1,234,567'].map(n => P.number(n, {group: ',', decimal: '.'})?.value ?? null), [null, null, null, null, null, null, null, '0.5', '0', '1234567'], 'what is a number');
    ok('[Content_Types].xml' in parts(P.xlsx('a\tb')), 'a workbook has its list of parts');

    eq(P.stamp(new Date(2026, 0, 5, 7, 8, 9)), 'paste_20260105_070809', 'name by the clock');
    eq(P.clean(' a/b\\c:d*e?"<f>|g. '), 'a-b-c-d-e---f--g', 'signs no system takes');
    eq(P.clean('report\u202Efdp.exe'), 'report-fdp.exe', 'a name that reads backwards');
    eq([P.split('a.tar.gz'), P.split('.env'), P.split('x'), P.split('v1.2 final')], [['a.tar', 'gz'], ['.env', ''], ['x', ''], ['v1.2 final', '']], 'endings');
    eq(P.picture(new Uint8Array([0xff, 0xd8, 0xff, 0xe0])), 'jpg', 'JPG by its bytes');
    const link = P.dataUrl('data:image/gif;base64,R0lGODlhAQABAAAAACwAAAAAAQABAAA=');
    eq([link.ext, link.mime, link.bytes.length], ['gif', 'image/gif', 23], 'a data: link is the file in it');
    eq([...P.dataUrl('data:text/plain;charset=utf-8,h%C3%BC').bytes], [104, 0xc3, 0xbc], 'one that is not base64');
    eq([P.dataUrl('data: 5'), P.dataUrl('data:image/png;base64,%%%'), P.dataUrl('Data: see below, thanks')], [null, null, null], 'and what only looks like one');

    const png = {name: 'image.png', type: 'image/png'}, pdf = {name: 'a.pdf', type: 'application/pdf'}, photo = {name: 'IMG_1.jpg', type: 'image/jpeg'};
    eq(P.meant('a\tb\n1\t2', [png]), 'text', 'cells beside their picture');
    eq(P.meant('', [png]), 'files', 'a screenshot');
    eq(P.meant('a.pdf', [pdf]), 'files', 'a copied file and its name');
    eq(P.meant('IMG_1.jpg', [photo]), 'files', 'a copied photo and its name');
    eq(P.meant('https://x.y/cat.png', [png]), 'files', 'a picture and its address');
    eq([P.meant('x', []), P.meant(' ', [])], ['text', ''], 'text alone, nothing at all');
}

async function page() {
    const {chromium} = createRequire(import.meta.url)('playwright');
    const TYPE = {'.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.webp': 'image/webp'};
    const server = createServer((q, r) => {
        const f = join(ROOT, decodeURIComponent(new URL(q.url, 'http://x').pathname));
        if (!f.startsWith(ROOT) || !existsSync(f) || !statSync(f).isFile()) return r.writeHead(404).end();
        r.writeHead(200, {'content-type': TYPE[extname(f)] || 'application/octet-stream'}).end(readFileSync(f));
    });
    await new Promise(go => server.listen(0, '127.0.0.1', go));
    const URL_ = `http://localhost:${server.address().port}/tools/paste_to_download.html`, browser = await chromium.launch();
    const visit = async (options = {}, before) => {
        const context = await browser.newContext({viewport: {width: 1280, height: 800}, ...options}), p = await context.newPage();
        p.errors = []; p.sent = []; p.files = [];
        p.on('pageerror', e => p.errors.push(e.message));
        p.on('request', r => { if (r.method() !== 'GET' || !/^(blob|data):|localhost/.test(r.url())) p.sent.push(r.url()); });
        p.on('download', d => p.files.push(d));
        if (before) await p.addInitScript(before);
        await p.goto(URL_); return p;
    };
    // what arrives in the paste event; files as [name, type, base64 or text]
    const paste = (p, {text = '', html = '', files = []}, at = 'body') => p.evaluate(async ({text, html, files, at}) => {
        const d = new DataTransfer();
        if (text) d.setData('text/plain', text);
        if (html) d.setData('text/html', html);
        for (const [name, type, body] of files) {
            let blob = new Blob([body || name], {type});
            if (!body && /^image\/(png|jpeg)/.test(type)) { const c = document.createElement('canvas'); c.width = 40; c.height = 30; const g = c.getContext('2d'); g.fillStyle = '#c33'; g.fillRect(0, 0, 20, 30); blob = await new Promise(go => c.toBlob(go, type)); }
            d.items.add(new File([blob], name, {type}));
        }
        document.querySelector(at).dispatchEvent(new ClipboardEvent('paste', {clipboardData: d, bubbles: true, cancelable: true}));
    }, {text, html, files, at});
    const until = async (cond, ms = 6000) => { for (const end = Date.now() + ms; Date.now() < end;) { if (await cond()) return true; await new Promise(go => setTimeout(go, 40)); } return false; };
    const got = async (p, n, what) => { ok(await until(() => p.files.length >= n), `${what}: ${n} downloads, got ${p.files.length}`); const d = p.files[n - 1]; return d ? {name: d.suggestedFilename(), body: readFileSync(await d.path())} : {name: '', body: Buffer.alloc(0)}; };
    const text = (p, id) => p.locator('#' + id).innerText();
    const jobs = [];
    const job = (name, f) => jobs.push([name, f]);

    job('text', async () => {
        const p = await visit();
        await paste(p, {text: 'Dear Anna,\r\nthank you, it made me happy.\r\n\r\nTom'});
        let f = await got(p, 1, 'a letter');
        ok(/^paste_\d{8}_\d{6}\.txt$/.test(f.name), 'a letter is .txt: ' + f.name);
        eq(f.body.toString(), 'Dear Anna,\r\nthank you, it made me happy.\r\n\r\nTom', 'letter for letter');
        ok(await until(async () => /started/.test(await text(p, 'state'))), 'it says so'); ok(/4 lines/.test(await text(p, 'facts')), 'and how long it is');
        // another name with another ending, without pasting again
        await p.fill('#name', 'to anna.md'); await p.keyboard.press('Enter');
        f = await got(p, 2, 'renamed'); eq(f.name, 'to anna.md', 'the ending typed is the type');
        await p.click('#download'); await p.click('#name'); await p.waitForTimeout(60); await p.keyboard.type('docker-compose.yml'); eq(await p.inputValue('#name'), 'docker-compose.yml', 'the old ending is gone while typing'); await p.keyboard.press('Enter');
        ok(await until(() => p.files.length >= 4), 'typed over'); eq(p.files.slice(2).map(d => d.suggestedFilename()), ['to anna.md', 'docker-compose.yml'], 'typed over the marked part, the ending typed counts, not both'); p.files.splice(2);
        await p.fill('#name', 'plan v1.2'); await p.keyboard.press('Enter');
        f = await got(p, 3, 'no ending'); eq(f.name, 'plan v1.2.yml', 'a number is no ending');
        await p.locator('#types button', {hasText: '.txt'}).click();
        eq(await p.inputValue('#name'), 'plan v1.2.txt', 'the type changes the name');
        ok(/not downloaded/i.test(await text(p, 'state')), 'and is not saved yet'); eq(await text(p, 'download'), 'Download as .txt', 'the button says as what');
        await p.locator('#types select').selectOption('sql'); eq(await p.inputValue('#name'), 'plan v1.2.sql', 'a type from the list');
        await paste(p, {text: 'new name'}, '#name');
        await new Promise(go => setTimeout(go, 300)); eq(p.files.length, 3, 'a text pasted into the name is a name');
        await paste(p, {text: 'https://example.com/v?x=1'}); await got(p, 4, 'a link');
        ok(await until(async () => /link itself/.test(await text(p, 'note'))), 'a link says what it is');
        await paste(p, {text: 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'}); f = await got(p, 5, 'data link'); ok(/\.gif$/.test(f.name) && f.body.subarray(0, 4).toString() === 'GIF8', 'a data: link is saved as its picture');
        eq(p.errors, [], 'no errors'); eq(p.sent, [], 'nothing leaves the browser');
    });
    job('table', async () => {
        for (const [locale, want] of [['en-US', 'Name,Preis\r\nMüller,"1,50"\r\n'], ['de-DE', 'Name;Preis\r\nMüller;1,50\r\n']]) {
            const p = await visit({locale});
            await paste(p, {text: 'Name\tPreis\r\nMüller\t1,50\r\n', html: '<table><tr><td>Name</td><td>Preis</td></tr><tr><td onclick="x()">Müller</td><td>1,50</td></tr></table><script>alert(1)</script>', files: [['image.png', 'image/png']]});
            let f = await got(p, 1, 'cells'); ok(/\.csv$/.test(f.name), 'cells are a table, not their picture: ' + f.name);
            eq(f.body.toString(), '\ufeff' + want, 'as Excel opens it in ' + locale);
            await p.locator('#types button', {hasText: '.html'}).click(); await p.click('#download');
            f = await got(p, 2, 'with formatting'); ok(/\.html$/.test(f.name) && /<table>/.test(f.body) && !/script|onclick/.test(f.body) && /charset="utf-8"/.test(f.body), 'a page without scripts');
            eq(await p.locator('#types button').allInnerTexts(), ['.csv', '.xlsx', '.txt', '.html', '.png'], 'what cells can become'); await p.locator('#types button', {hasText: '.xlsx'}).click(); await p.click('#download');
            f = await got(p, 3, 'a workbook'); ok(/\.xlsx$/.test(f.name) && f.body.includes(locale === 'de-DE' ? '<v>1.50</v>' : '>1,50<'), 'numbers in the language of ' + locale);
            await p.locator('#types button', {hasText: '.png'}).click(); await p.click('#download');
            f = await got(p, 4, 'as a picture'); await p.locator('#list button').last().click(); ok(await p.isVisible('#preview table') && /2 rows × 2 columns/.test(await text(p, 'facts')), 'the first file is shown again, as a table'); ok(/\.png$/.test(f.name) && f.body[1] === 0x50, 'the picture is there too');
            eq(p.errors, [], 'no errors'); await p.context().close();
        }
    });
    job('picture', async () => {
        const p = await visit();
        await paste(p, {html: '<img src="https://x.y/a.png">', files: [['image.png', 'image/png']]});
        let f = await got(p, 1, 'a screenshot'); ok(/^paste_.*\.png$/.test(f.name) && f.body[1] === 0x50, f.name);
        ok(await until(async () => /40 × 30/.test(await text(p, 'facts'))), 'its size');
        await p.locator('#types button', {hasText: '.jpg'}).click(); await p.click('#download');
        f = await got(p, 2, 'JPG'); ok(/\.jpg$/.test(f.name) && f.body[0] === 0xff && f.body[1] === 0xd8, 'a real JPG'); ok(/white/.test(await text(p, 'note')), 'says that see-through parts turn white');
        await p.locator('#types button', {hasText: '.webp'}).click(); await p.click('#download');
        f = await got(p, 3, 'WebP'); ok(f.body.subarray(8, 12).toString() === 'WEBP', 'a real WebP');
        await paste(p, {text: 'a.pdf', files: [['a.pdf', 'application/pdf', '%PDF-1'], ['LICENSE', '', 'MIT'], ['IMG_1.jpeg', 'image/jpeg']]});
        await got(p, 6, 'three files at once'); eq(p.files.slice(3).map(d => d.suggestedFilename()), ['a.pdf', 'LICENSE', 'IMG_1.jpeg'], 'all of them, under their names');
        await p.getByRole('button', {name: 'Show IMG_1.jpeg'}).click(); eq(await p.inputValue('#name'), 'IMG_1.jpeg', 'one from the list is there again');
        await paste(p, {files: [['image.png', 'image/png']]}); f = await got(p, 7, 'the next screenshot'); ok(/\.webp$/.test(f.name) && f.body.subarray(8, 12).toString() === 'WEBP', 'the next screenshot starts with the type chosen last: ' + f.name);
        eq(p.errors, [], 'no errors');
    });
    job('button', async () => {
        const p = await visit({permissions: ['clipboard-read', 'clipboard-write']});
        await p.evaluate(() => navigator.clipboard.writeText('SELECT * FROM t;')); await p.click('#ask');
        const f = await got(p, 1, 'by the button'); ok(/\.sql$/.test(f.name), f.name);
        await p.uncheck('#auto'); await paste(p, {text: 'only a look'}); await new Promise(go => setTimeout(go, 400)); eq(p.files.length, 1, 'switched off, nothing is downloaded');
        eq(await text(p, 'state'), 'Ready to download', 'it waits'); await p.click('#download'); await got(p, 2, 'until asked');
        await p.reload(); ok(!await p.isChecked('#auto'), 'the switch is kept'); ok(/only|paste_/.test(await text(p, 'list')), 'names are kept'); eq(await p.locator('#list button').count(), 0, 'contents are not');
        eq(p.errors, [], 'no errors');
    });
    job('refused', async () => {
        const p = await visit({viewport: {width: 390, height: 664}, isMobile: true, hasTouch: true}, () => { navigator.clipboard.read = () => Promise.reject(new DOMException('no', 'NotAllowedError')); });
        await p.tap('#ask'); ok(await p.isVisible('#field'), 'a field to paste into');
        await p.fill('#field', 'typed by a keyboard that has a clipboard of its own'); await p.tap('#make'); await got(p, 1, 'by hand');
        const box = await p.locator('#download').boundingBox(); ok(box.y + box.height <= 664, `Download is on a phone's first screen: ends at ${Math.round(box.y + box.height)}`);
        eq(await p.evaluate(() => document.documentElement.scrollWidth), 390, 'no sideways scrolling'); eq(p.errors, [], 'no errors');
    });
    job('edit', async () => {
        const p = await visit(); await p.uncheck('#auto');
        await paste(p, {text: 'Here is the file:\nversion: 3\nservices:\n  web:\n    image: nginx\n'});
        ok(await until(async () => /\.txt$/.test(await p.inputValue('#name'))), 'a stray line makes it a text');
        await p.click('#edit'); await p.keyboard.press('Shift+End'); await p.keyboard.press('Delete'); await p.keyboard.press('Delete'); await p.click('#edit');
        ok(/\.yaml$/.test(await p.inputValue('#name')), 'without it, it is what it is: ' + await p.inputValue('#name'));
        await p.click('#download'); eq((await got(p, 1, 'edited')).body.toString(), 'version: 3\nservices:\n  web:\n    image: nginx\n', 'the text as edited');
        await p.click('#edit'); await p.keyboard.type('# mine\n'); ok(/not downloaded/.test(await text(p, 'state')), 'an edit is not saved yet');
        await paste(p, {text: 'something else'}, '#name + div, #types'); ok(/changed, not downloaded yet/.test(await text(p, 'list')), 'an edit is kept when the next thing is pasted'); await p.locator('#list button').first().click();
        await p.click('#download'); ok((await got(p, 2, 'edited again')).body.toString().startsWith('# mine\n'), 'saved out of the open field');
        eq(p.errors, [], 'no errors');
    });
    job('old list', async () => {
        const p = await visit({}, () => localStorage.setItem('pasteHistory', JSON.stringify([{name: 'paste_20260101_120000.png', type: 'png', size: 2048, time: Date.now() - 7200000}, null, {name: '<b>x</b>'}])));
        ok(/paste_20260101_120000\.png/.test(await text(p, 'list')) && /2\.0 KB · 2 hours ago/.test(await text(p, 'list')) && /<b>x<\/b>/.test(await text(p, 'list')), "the old page's list is read");
        await p.selectOption('#first', 'jpg'); await paste(p, {files: [['image.png', 'image/png']]}); const f = await got(p, 1, 'JPG chosen before'); ok(/\.jpg$/.test(f.name) && f.body[0] === 0xff, 'a screenshot can be a JPG at once: ' + f.name);
        await p.reload(); await p.selectOption('#cells', 'xlsx'); await paste(p, {text: 'a\tb\n1\t2'}); ok(/\.xlsx$/.test((await got(p, 2, 'cells')).name), 'cells can be a workbook at once');
        await p.click('#clear'); ok(!await p.isVisible('#recent'), 'and cleared'); eq(p.errors, [], 'no errors');
    });

    await Promise.all(jobs.map(([name, f]) => f().catch(e => ok(false, `${name}: ${e.message.split('\n')[0]}`))));
    await browser.close(); server.close();
}

if (wants('core')) core();
if (wants('page')) await page();
console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
