// QR Code Generator (tools/qr_generator.html): the code holds what was typed, and the page only calls it scannable when it is.
//   node test/qr_generator.mjs              # everything, about half a minute
//   node test/qr_generator.mjs core         # what goes into the code; plain Node
//   node test/qr_generator.mjs page         # the files the real page saves; Chromium, own server
//
// `core` runs the DOM-free <script id="core"> and hands its payloads to the parser of our own QR Code Reader (a separate
// implementation, tested against the published formats) and to expected strings written from the formats: WIFI: (ZXing's
// barcode contents page: a backslash before \ ; , : "), vCard 3.0 (RFC 2426), mailto (RFC 6068), tel (RFC 3966), sms (RFC 5724).
// `page` drives the page, takes the PNG and SVG it saves, and reads both with ZXing, not with the decoder the page uses itself.
// Promises: a separator in a Wi-Fi password never cuts it short; nothing is encoded that differs from the form, even when Save is
// pressed at once; the badge is good only for a code that ZXing reads too; when there is no code, no old one stays on screen.
// Not promised: that a phone reads it off paper, and artwork codes beyond "the badge never claims too much".
// `page` needs `npm i --no-save zxing-wasm@3.1.6` (skipped without it). The page's own two libraries come from jsDelivr, or
// offline after `npm i --no-save qrcode@1.4.4 jsqr@1.4.0`.
import {createServer} from 'node:http';
import {existsSync, readFileSync, statSync} from 'node:fs';
import {extname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import vm from 'node:vm';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const only = process.argv.slice(2);
let failed = 0, passed = 0;
const eq = (got, want, what) => {
    if (JSON.stringify(got) === JSON.stringify(want)) return passed++;
    failed++;
    console.log(`FAIL ${what}\n     got  ${JSON.stringify(got)}\n     want ${JSON.stringify(want)}`);
};
const ok = (yes, what) => eq(!!yes, true, what);
const coreOf = id => {
    const src = readFileSync(join(ROOT, 'tools', id + '.html'), 'utf8').match(/<script id="core">([\s\S]*?)<\/script>/)[1];
    const box = {module: {exports: {}}, URL, TextEncoder, TextDecoder, Uint8Array, console};
    vm.runInNewContext(src, box);
    return box.module.exports;
};
const Q = coreOf('qr_generator'), READER = coreOf('online_qr_code_reader');
const plain = x => JSON.parse(JSON.stringify(x));
const fields = text => Object.fromEntries(READER.parse(text).fields.map(f => [f.label, f.value]));

function core() {
    // Wi-Fi: every printable character in name and password survives, alone and in company
    const wifi = f => Q.make('wifi', {ssid: 'Home', pass: 'password1', type: 'WPA', hidden: false, ...f});
    const awkward = ['pa;ss\\w:o"rd,1', ';;;;;;;;', '\\\\server\\', 'a:b;c,d"e\\f', 'T:WPA;S:x;', 'ends with\\'];
    for (let c = 33; c < 127; c++) awkward.push('ab' + String.fromCharCode(c) + 'cdefg' + String.fromCharCode(c));
    for (const w of awkward) {
        const got = fields(wifi({pass: w}).text), name = fields(wifi({ssid: w}).text);
        eq([got.Network, got.Password], ['Home', w], `Wi-Fi password ${w}`);
        eq([name.Network, name.Password], [w, 'password1'], `Wi-Fi name ${w}`);
    }
    eq(wifi({pass: 'a\\b;c,d:e"f'}).text, 'WIFI:T:WPA;S:Home;P:a\\\\b\\;c\\,d\\:e\\"f;;', 'Wi-Fi payload as the format writes it');
    // not asked of the reader, which strips quotes around a value even where they are escaped
    eq(wifi({pass: '"quoted"'}).text, 'WIFI:T:WPA;S:Home;P:\\"quoted\\";;', 'quotes around a password belong to it');
    eq(wifi({type: 'nopass', pass: 'left over'}).text, 'WIFI:T:nopass;S:Home;;', 'an open network carries no password');
    eq(wifi({hidden: true}).text, 'WIFI:T:WPA;S:Home;P:password1;H:true;;', 'hidden network');
    ok(wifi({pass: ''}).empty, 'WPA without a password makes no code');
    ok(wifi({ssid: '', pass: ''}).empty, 'an empty form asks, it does not complain');
    eq(wifi({ssid: ''}).field, 'ssid', 'a password without a network is an error at the name');
    eq(wifi({ssid: 'ü'.repeat(17)}).field, 'ssid', 'a name over 32 bytes is refused');
    for (const [pass, note] of [['password1', ''], ['short', 'at least 8'], ['password1 ', 'space'], ['it’s-a-pass', '’'], ['a'.repeat(64), ''], ['z'.repeat(64), 'at most 63']])
        note ? ok(wifi({pass}).note.includes(note), `note for ${pass}`) : eq(wifi({pass}).note, '', `no note for ${pass}`);
    ok(fields(wifi({pass: 'password1 '}).text).Password === 'password1 ', 'a space at the end of a password is kept');

    // Links
    const url = s => { const r = Q.make('url', {url: s}); return r.text || (r.error ? 'error' : 'empty'); };
    for (const [typed, want] of [
        ['example.com', 'https://example.com'], ['  www.example.com/a b ', 'https://www.example.com/a%20b'], ['http://example.com', 'http://example.com'],
        ['HTTPS://Example.com/A', 'HTTPS://Example.com/A'], ['//example.com/x', 'https://example.com/x'], ['mailto:a@b.de', 'mailto:a@b.de'],
        ['spotify:track:123', 'spotify:track:123'], ['localhost:3000/x', 'https://localhost:3000/x'], ['http://localhost:3000', 'http://localhost:3000'], ['192.168.0.1:8080', 'https://192.168.0.1:8080'],
        ['example.com:8443/a?b=c:d', 'https://example.com:8443/a?b=c:d'], ['müller.de/ä', 'https://müller.de/ä'], ['https://example.com/a?u=https://b.org', 'https://example.com/a?u=https://b.org'],
        ['https://example.com/long\n  /path', 'https://example.com/long/path'], ['http://[::1]:80/', 'http://[::1]:80/'],
        ['my page', 'error'], ['example', 'error'], ['http://', 'error'], ['https://.com', 'error'], ['my page.com', 'error'], ['', 'empty'], ['  ', 'empty']]) eq(url(typed), want, `link ${JSON.stringify(typed)}`);

    // Phone numbers
    for (const [typed, want] of [['+1 (234) 567-8900', '+12345678900'], ['+49 (0)171 / 123 45', '+4917112345'], ['0049 (0) 30.1234', '0049301234'], ['(0171) 12345', '017112345'], ['(+49) 171 12345', '+4917112345'],
        ['112', '112'], ['*100#', '*100#'], ['tel:+123', '+123'], ['\u202a+49 171 1\u202c', '+491711'], ['12', null], ['abc', null], ['+49 171 x12', null], ['1+2345', null]]) eq(Q.phone(typed), want, `number ${typed}`);
    eq(Q.make('phone', {phone: '*100#'}).text, 'tel:*100%23', '# is escaped in a tel link');
    eq(Q.make('phone', {phone: 'call me'}).field, 'phone', 'not a number');
    eq(Q.make('sms', {phone: '+1 234 5678', message: 'Hi & bye?\nü'}).text, 'sms:+12345678?body=Hi%20%26%20bye%3F%0A%C3%BC', 'text message');

    // Email, checked with the URL parser as well
    const m = Q.make('email', {email: ' mailto:a+b@example.org ', subject: 'Q&A = 50%', body: 'Line 1\nLine 2'}).text;
    eq(m, 'mailto:a+b@example.org?subject=Q%26A%20%3D%2050%25&body=Line%201%0D%0ALine%202', 'email');
    eq([new URL(m).searchParams.get('subject'), new URL(m).searchParams.get('body')], ['Q&A = 50%', 'Line 1\r\nLine 2'], 'email read back');
    eq(Q.make('email', {email: 'a@b'}).field, 'email', 'not an address');

    // Contact
    const contact = f => Q.make('contact', {first: '', last: '', phone: '', email: '', org: '', title: '', url: '', ...f});
    eq(contact({first: 'Ada', last: 'King; Lovelace', phone: '+49 (0)171 234', email: 'ada@example.org', org: 'Engines, Ltd.', title: 'R\\D', url: 'example.org/a,b'}).text.split('\r\n'),
        ['BEGIN:VCARD', 'VERSION:3.0', 'N:King\\; Lovelace;Ada;;;', 'FN:Ada King\\; Lovelace', 'ORG:Engines\\, Ltd.', 'TITLE:R\\\\D', 'TEL;TYPE=CELL:+49171234', 'EMAIL:ada@example.org', 'URL:https://example.org/a,b', 'END:VCARD'], 'vCard');
    const card = READER.parse(contact({first: 'Zoë', last: 'O’Neil', phone: '0171 234', org: 'A; B, C'}).text);
    eq([card.kind, card.title], ['contact', 'Zoë O’Neil'], 'the reader sees the contact');
    ok(plain(card.fields).some(f => f.value === 'A; B, C'), 'company with separators read back');
    ok(contact({org: 'Only Ltd.'}).text.includes('FN:Only Ltd.'), 'a company alone is a contact');
    ok(contact({}).empty, 'empty contact');
    eq([contact({phone: '123'}).field, contact({first: 'A', phone: 'x'}).field, contact({first: 'A', email: 'x'}).field, contact({first: 'A', url: 'x'}).field], ['first', 'phone', 'email', 'url'], 'errors sit at their field');

    // Text
    eq(Q.make('text', {text: ' a\r\nb\n\nc '}).text, 'a\nb\n\nc', 'line breaks are kept');
    ok(Q.make('text', {text: 'example.com'}).note && !Q.make('text', {text: 'Hello. World'}).note, 'a bare domain as text is pointed out, a sentence is not');
    ok(Q.make('text', {text: ' \n '}).empty, 'only white space');
}

async function page() {
    const req = createRequire(join(ROOT, 'package.json'));
    let ZX;
    try { ZX = await import(req.resolve('zxing-wasm/reader')); } catch { return console.log('SKIP page: npm i --no-save zxing-wasm@3.1.6'); }
    ZX.prepareZXingModule({overrides: {wasmBinary: readFileSync(join(ROOT, 'node_modules/zxing-wasm/dist/reader/zxing_reader.wasm'))}});
    const read = async bytes => {
        const r = (await ZX.readBarcodes(new Uint8Array(bytes), {formats: ['QRCode']}))[0];
        return r && r.isValid ? r.text : null;
    };
    const {chromium} = createRequire(import.meta.url)('playwright');
    const TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml'};
    const server = createServer((q, r) => {
        const f = join(ROOT, decodeURIComponent(new URL(q.url, 'http://x').pathname));
        if (!f.startsWith(ROOT) || !existsSync(f) || !statSync(f).isFile()) return r.writeHead(404).end();
        r.writeHead(200, {'content-type': TYPES[extname(f)] || 'application/octet-stream'}).end(readFileSync(f));
    });
    await new Promise(done => server.listen(0, done));
    const base = `http://localhost:${server.address().port}/`;
    const browser = await chromium.launch();
    const LIBS = {'qrcode@1.4.4': 'qrcode/build/qrcode.min.js', 'jsqr@1.4.0': 'jsqr/dist/jsQR.js'};

    async function open({without = '', width = 1000} = {}) {
        const ctx = await browser.newContext({viewport: {width, height: 800}, acceptDownloads: true}), g = await ctx.newPage();
        g.errors = [];
        g.on('pageerror', e => g.errors.push(e.message));
        await g.route(u => !u.href.startsWith(base) && /^http/.test(u.href), route => {
            const url = route.request().url(), lib = Object.keys(LIBS).find(l => url.includes(l));
            if (!lib || (without && lib.startsWith(without))) return route.abort();
            const [name, version] = lib.split('@'), dir = join(ROOT, 'node_modules', name);
            const local = existsSync(join(dir, 'package.json')) && JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')).version === version;
            return local ? route.fulfill({path: join(ROOT, 'node_modules', LIBS[lib]), contentType: 'text/javascript'}) : route.continue();
        });
        await g.goto(base + 'tools/qr_generator.html', {waitUntil: 'domcontentloaded', timeout: 20000});
        const save = async id => {
            const [d] = await Promise.all([g.waitForEvent('download', {timeout: 8000}), g.click(id)]);
            return {name: d.suggestedFilename(), bytes: readFileSync(await d.path())};
        };
        return Object.assign(g, {
            png: () => save('#btnPng'), svg: () => save('#btnSvg'),
            badge: async () => {
                await g.waitForFunction(() => !document.querySelector('#scanBadge').classList.contains('wait') && !document.querySelector('#scanBadge').classList.contains('hidden'), null, {timeout: 15000});
                return g.$eval('#scanBadge', e => [...e.classList].pop());
            },
            // an SVG as a picture, drawn large
            raster: svg => g.evaluate(async s => {
                const i = new Image();
                i.src = 'data:image/svg+xml,' + encodeURIComponent(s);
                await i.decode();
                const c = document.createElement('canvas');
                c.width = c.height = 1000;
                c.getContext('2d').drawImage(i, 0, 0, 1000, 1000);
                return c.toDataURL().split(',')[1];
            }, svg).then(b => Buffer.from(b, 'base64')),
            color: (id, v) => g.$eval(id, (e, v) => { e.value = v; e.dispatchEvent(new Event('input', {bubbles: true})); }, v),
            settle: () => g.waitForTimeout(200), done: () => ctx.close()
        });
    }
    // A busy picture, wide rather than square
    const picture = {name: 'logo.svg', mimeType: 'image/svg+xml', buffer: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200">${Array.from({length: 60}, (_, i) =>
        `<rect x="${i % 10 * 30}" y="${(i / 10 | 0) * 34}" width="30" height="34" fill="hsl(${i * 47},70%,${20 + i * 13 % 60}%)"/>`).join('')}</svg>`)};

    const T = {
        async types() {
            const g = await open(), want = {
                url: [{'#f-url': 'example.com/menu'}, 'https://example.com/menu', 'qr-url-example-com-menu.png'],
                wifi: [{'#f-wifi-ssid': 'Café; 5G', '#f-wifi-pass': 'pa;ss\\w:o"rd,1'}, 'WIFI:T:WPA;S:Café\\; 5G;P:pa\\;ss\\\\w\\:o\\"rd\\,1;;', 'qr-wifi-cafe-5g.png'],
                contact: [{'#f-c-first': 'Ada', '#f-c-phone': '0171 234'}, 'BEGIN:VCARD\r\nVERSION:3.0\r\nN:;Ada;;;\r\nFN:Ada\r\nTEL;TYPE=CELL:0171234\r\nEND:VCARD', 'qr-contact-ada.png'],
                text: [{'#f-text': 'Grüße 👋\n日本'}, 'Grüße 👋\n日本', 'qr-text-gru-e.png'],
                email: [{'#f-email': 'a@b.org', '#f-email-body': 'x\ny'}, 'mailto:a@b.org?body=x%0D%0Ay', 'qr-email-a-b-org.png'],
                phone: [{'#f-phone': '+1 234 567'}, 'tel:+1234567', 'qr-phone-1-234-567.png'],
                sms: [{'#f-sms-phone': '+1 234 567', '#f-sms-message': 'Hi'}, 'sms:+1234567?body=Hi', 'qr-sms-1-234-567.png']
            };
            for (const [type, [form, text, name]] of Object.entries(want)) {
                await g.click(`[data-type=${type}]`);
                for (const [id, v] of Object.entries(form)) await g.fill(id, v);
                const f = await g.png();           // at once, before the preview has caught up
                eq([await read(f.bytes), f.name], [text, name], `${type}: the saved PNG`);
                eq(await read(await g.raster((await g.svg()).bytes.toString())), text, `${type}: the saved SVG`);
                eq(await g.badge(), 'good', `${type}: badge`);
            }
            eq(g.errors, [], 'no errors');
            await g.done();
        },
        async sizes() {
            const g = await open();
            await g.click('[data-type=text]');
            for (const [n, res] of [[1000, '256'], [1000, '512'], [1600, '512'], [2900, '1024'], [2900, '2048']]) {
                const text = 'Lorem ipsum '.repeat(300).slice(0, n - 1) + '.';
                await g.fill('#f-text', text);
                await g.selectOption('#f-export-res', res);
                const f = await g.png();
                eq(f.bytes.readUInt32BE(16), +res, `${n} characters: the PNG is ${res} wide`);
                const zx = await read(f.bytes) === text, kind = await g.badge();
                ok(kind !== 'good' || zx, `${n} characters at ${res}: badge ${kind}, ZXing ${zx}`);
                if (+res >= 512) ok(zx && kind === 'good', `${n} characters at ${res} scan (badge ${kind}, ZXing ${zx})`);
            }
            ok(/used instead/.test(await g.innerText('#ecDesc')), 'a lowered level is said');
            // Too much, then an error, then nothing: never an old code
            for (const [type, id, v, say] of [['text', '#f-text', 'x'.repeat(3000), /3,000 bytes/], ['url', '#f-url', 'my page', /valid URL/], ['text', '#f-text', '', /Enter the text/]]) {
                await g.click(`[data-type=${type}]`);
                await g.fill(id, v);
                await g.settle();
                eq([await g.isVisible('#qrCanvas'), await g.isDisabled('#btnPng'), await g.isDisabled('#btnSvg'), say.test(await g.innerText('#emptyState'))], [false, true, true, true], `no code for ${type} ${v.slice(0, 8)}`);
            }
            await g.done();
        },
        async colors() {
            const g = await open();
            for (const [fg, bg, margin, want] of [['#000000', '#ffffff', 'standard', 'good'], ['#1a4d8f', '#fff7d6', 'wide', 'good'], ['#ffffff', '#000000', 'standard', 'warn'],
                ['#a0a0a0', '#ffffff', 'standard', 'warn'], ['#e8e8e8', '#ffffff', 'standard', 'bad'], ['#000000', '#ffffff', 'none', 'warn']]) {
                await g.color('#f-fg-color', fg);
                await g.color('#f-bg-color', bg);
                await g.click(`[data-margin=${margin}]`);
                await g.settle();
                const kind = await g.badge();
                ok(kind === want || (want === 'warn' && kind === 'bad'), `${fg} on ${bg}, margin ${margin}: badge ${kind}, want ${want}`);
            }
            await g.click('[data-margin=standard]');
            await g.color('#f-fg-color', '#ffff99');
            await g.color('#f-bg-color', '#000040');
            await g.settle();
            await g.badge();
            await g.click('#btnSwap');
            await g.settle();
            eq([await g.badge(), await g.isVisible('#btnSwap'), await g.inputValue('#f-fg-color')], ['good', false, '#000040'], 'the button in the warning swaps the colors');
            await g.color('#f-bg-color', '#000040');
            await g.settle();
            ok(await g.isDisabled('#btnPng'), 'identical colors make no code');
            await g.done();
        },
        async logo() {
            const g = await open();
            await g.setInputFiles('#f-logo', picture);
            await g.waitForSelector('#logoSliderGroup.visible');
            for (const url of ['https://a.de', 'https://example.com', 'https://example.com/menu/2026?table=12&lang=de', 'https://example.com/' + 'path/'.repeat(60)])
                for (const size of ['10', '28']) {
                    await g.fill('#f-url', url);
                    await g.$eval('#f-logo-size', (e, v) => { e.value = v; e.dispatchEvent(new Event('input')); }, size);
                    await g.settle();
                    eq([await read((await g.png()).bytes), await g.badge()], [url, 'good'], `logo ${size}% on ${url.slice(0, 40)}`);
                }
            eq([await g.inputValue('#f-ec-level'), await g.isDisabled('#f-ec-level')], ['H', true], 'the level shown is the one used');
            const svg = (await g.svg()).bytes.toString(), box = svg.match(/<image [^>]*width="([\d.]+)" height="([\d.]+)"/);
            ok(Math.abs(box[1] / box[2] - 1.5) < .01, 'the logo keeps its shape');
            eq(await read(await g.raster(svg)), 'https://example.com/' + 'path/'.repeat(60), 'SVG with a logo');
            await g.click('[data-type=text]');
            await g.fill('#f-text', 'x'.repeat(1400));
            await g.settle();
            ok(/remove the picture/.test(await g.innerText('#emptyState')), 'too much for a code with a logo');
            await g.click('#logoRemove');
            eq(await read((await g.png()).bytes), 'x'.repeat(1400), 'it fits once the logo is gone');
            await g.setInputFiles('#f-logo', {name: 'x.png', mimeType: 'image/png', buffer: Buffer.from('not a picture')});
            await g.waitForSelector('.field-error.visible');
            ok(await g.isVisible('#qrCanvas'), 'a broken picture is said and the code stays');
            await g.done();
        },
        async artwork() {
            const g = await open();
            await g.setInputFiles('#f-art', picture);
            await g.waitForSelector('#artControls.visible');
            ok(await g.isDisabled('#btnSvg'), 'no SVG for artwork');
            for (const v of ['100', '65', '30']) {
                await g.$eval('#f-art-strength', (e, v) => { e.value = v; e.dispatchEvent(new Event('input')); }, v);
                await g.settle();
                const kind = await g.badge(), zx = await read((await g.png()).bytes);
                ok(kind !== 'good' && (kind !== 'warn' || zx === 'https://example.com'), `artwork at ${v}: badge ${kind}, ZXing ${zx}`);
            }
            await g.done();
        },
        async libraries() {
            let g = await open({without: 'jsqr'});
            eq(await g.badge(), 'warn', 'without the test reader it says so');
            eq(await read((await g.png()).bytes), 'https://example.com', 'and still saves');
            await g.done();
            g = await open({without: 'qrcode'});
            ok(/could not be loaded/.test(await g.innerText('#emptyState')), 'without the QR library it says so');
            eq(g.errors, [], 'no errors without the QR library');
            await g.done();
        },
        async phone() {
            const g = await open({width: 390});
            const at = await g.evaluate(() => ['#f-url', '#btnPng'].map(s => document.querySelector(s).getBoundingClientRect().bottom));
            ok(at[0] < 340 && at[1] < 740, `field and Save are on a phone's first screen (${at.map(Math.round)})`);
            await g.done();
        }
    };
    await Promise.all(Object.entries(T).map(([n, f]) => f().catch(e => { failed++; console.log(`FAIL ${n} threw: ${e.message.slice(0, 400)}`); })));
    await browser.close();
    server.close();
}

if (!only.length || only.includes('core')) core();
if (!only.length || only.includes('page')) await page();
console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
