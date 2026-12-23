// EPUB Reader (tools/epub_reader.html) in Chromium, with the real page and books packed here.
// Promises: the start card and an open book fill the screen at every width (the reader was 0 wide up to 980px for five
// months); the three classics open from this site; theme, type and page width reach the text, and neither they nor a side
// pane lose the reader's place; a phrase is found over line ends and tags, and the hit is the right words; a damaged, empty
// or copy-protected file is told, not waited for; nothing in a book runs, in Safari's looser frame either; swipe and edge
// turn the page, also from right to left; a reload offers the book where it was left, and places and notes kept by the
// version before still open; a page turned does not write the whole book again.
// Needs Chromium and cdnjs / jsdelivr for JSZip and epub.js. Run: npm run test:epub  (names after it pick parts: node test/epub_reader.mjs files)
import {createServer} from 'node:http';
import {readFileSync, existsSync, statSync} from 'node:fs';
import {deflateRawSync, crc32} from 'node:zlib';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {join, extname} from 'node:path';

const {chromium} = createRequire(import.meta.url)('playwright');
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const only = process.argv.slice(2);
const TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.epub': 'application/epub+zip', '.json': 'application/json'};
const server = createServer((q, a) => {
    const f = join(ROOT, decodeURIComponent(new URL(q.url, 'http://x').pathname));
    if (!f.startsWith(ROOT) || !existsSync(f) || !statSync(f).isFile()) return a.writeHead(404).end();
    a.writeHead(200, {'content-type': TYPES[extname(f)] || 'application/octet-stream'}).end(readFileSync(f));
});
await new Promise(go => server.listen(0, '127.0.0.1', go));
const URL_ = `http://127.0.0.1:${server.address().port}/tools/epub_reader.html`;

function zip(files) {
    const parts = [], dir = [];
    let at = 0, count = 0;
    for (const [name, body] of Object.entries(files)) {
        const raw = Buffer.from(body), method = name === 'mimetype' ? 0 : 8, data = method ? deflateRawSync(raw) : raw, n = Buffer.from(name);
        const h = Buffer.alloc(30), c = Buffer.alloc(46), sum = crc32(raw);
        h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(method, 8); h.writeUInt32LE(sum, 14); h.writeUInt32LE(data.length, 18); h.writeUInt32LE(raw.length, 22); h.writeUInt16LE(n.length, 26);
        c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 6); c.writeUInt16LE(method, 10); c.writeUInt32LE(sum, 16); c.writeUInt32LE(data.length, 20); c.writeUInt32LE(raw.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(at, 42);
        parts.push(h, n, data); dir.push(c, n); at += 30 + n.length + data.length; count++;
    }
    const d = Buffer.concat(dir), e = Buffer.alloc(22);
    e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(count, 8); e.writeUInt16LE(count, 10); e.writeUInt32LE(d.length, 12); e.writeUInt32LE(at, 16);
    return Buffer.concat([...parts, d, e]);
}

const CONTAINER = '<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/book.opf" media-type="application/oebps-package+xml"/></rootfiles></container>';
const page = (body, head = '') => `<?xml version="1.0" encoding="utf-8"?><html xmlns="http://www.w3.org/1999/xhtml"><head><title>x</title>${head}</head><body>${body}</body></html>`;
const opf = ({nav = true, rtl = false} = {}) => `<?xml version="1.0"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="i"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="i">x</dc:identifier><dc:title>Harbour &amp; Lamp</dc:title><dc:language>en</dc:language></metadata><manifest>${nav ? '<item id="n" href="nav.xhtml" properties="nav" media-type="application/xhtml+xml"/>' : ''}<item id="a" href="a.xhtml" media-type="application/xhtml+xml"/><item id="b" href="b.xhtml" media-type="application/xhtml+xml"/><item id="c" href="c.xhtml" media-type="application/xhtml+xml"/></manifest><spine${rtl ? ' page-progression-direction="rtl"' : ''}><itemref idref="a"/><itemref idref="b"/><itemref idref="c"/></spine></package>`;
const NAV = page('<nav xmlns:epub="http://www.idpf.org/2007/ops" epub:type="toc"><ol><li><a href="a.xhtml">One</a></li><li><a href="b.xhtml">Two</a></li></ol></nav>');
const lines = n => Array.from({length: n}, (_, i) => `<p>Paragraph ${i + 1}. ${'The lamp in the harbour went out, and nobody could say who had last looked after it. '.repeat(5)}</p>`).join('\n');
const HOSTILE = '<script>parent.__ran = "script"</script><img src="nothing.png" onerror="parent.__ran = \'onerror\'" alt=""/><svg xmlns="http://www.w3.org/2000/svg" onload="parent.__ran = \'onload\'" width="9" height="9"><circle r="4"/></svg><p><a id="js" href="javascript:parent.__ran=\'link\'">j</a></p>';
const A = page(`<h1>One</h1><p id="black"><a id="top"/>Black words. She said “don’t go” to the <i>White\n   Rab</i>bit, twice.</p>${HOSTILE}${lines(30)}`, '<style>#black{color:#000;background:#fff}</style>');
const book = o => zip({mimetype: 'application/epub+zip', 'META-INF/container.xml': CONTAINER, 'OEBPS/book.opf': opf(o), ...(o?.nav === false ? {} : {'OEBPS/nav.xhtml': NAV}), 'OEBPS/a.xhtml': A, 'OEBPS/b.xhtml': page(`<h1>Two</h1>${lines(20)}`), 'OEBPS/c.xhtml': page(`<p>Still chapter two: a zebra.</p>${lines(5)}`), ...o?.extra});
const BOOK = book();

const browser = await chromium.launch();
let failed = 0, checks = 0;
const eq = (got, want, what) => { checks++; if (JSON.stringify(got) !== JSON.stringify(want)) { failed++; console.error(`FAIL ${what}\n  got  ${JSON.stringify(got)}\n  want ${JSON.stringify(want)}`); } };
const ok = (cond, what, got = '') => { checks++; if (!cond) { failed++; console.error(`FAIL ${what} ${got === '' ? '' : JSON.stringify(got)}`); } };
const PHONE = {viewport: {width: 390, height: 844}, isMobile: true, hasTouch: true};

async function visit(options, act) {
    const context = await browser.newContext({viewport: {width: 1280, height: 800}, colorScheme: 'light', ...options});
    const p = await context.newPage();
    p.setDefaultTimeout(15000);
    p.on('pageerror', e => ok(false, 'no error on the page: ' + e.message));
    await p.goto(URL_, {waitUntil: 'load'});
    await act(p, context);
    await context.close();
}
const put = (p, buffer, name = 'x.epub') => p.setInputFiles('#fileInput', {name, mimeType: 'application/epub+zip', buffer});
const measured = p => p.waitForFunction(() => !document.getElementById('progressRange').disabled);
const open = async (p, buffer = BOOK) => { await put(p, buffer); await measured(p); };
const inBook = (p, fn, arg) => p.frames().at(-1).evaluate(fn, arg);
const pageNo = p => p.evaluate(() => document.getElementById('percentLabel').textContent + document.querySelector('.epub-container').scrollLeft);
const settle = p => p.waitForTimeout(900);
// The first words on the visible page, wherever the text has been laid.
const topWords = p => p.evaluate(() => {
    const view = document.querySelector('.epub-container').getBoundingClientRect();
    for (const frame of document.querySelectorAll('.epub-container iframe')) {
        const at = frame.getBoundingClientRect(), doc = frame.contentDocument, walk = doc.createTreeWalker(doc.body, 4), range = doc.createRange();
        while (walk.nextNode()) for (let i = 0; i < walk.currentNode.length; i += 1) {
            if (!walk.currentNode.data[i].trim()) continue;
            range.setStart(walk.currentNode, i); range.setEnd(walk.currentNode, i + 1);
            const r = range.getBoundingClientRect();
            if (at.left + r.left >= view.left - 1 && at.left + r.right <= view.right + 1 && at.top + r.top >= view.top) return {para: walk.currentNode.parentNode.textContent.slice(0, 14), i};
        }
    }
    return null;
});

const parts = {
    async sizes() {
        await Promise.all([[390, 844], [320, 568], [844, 390], [768, 1024], [980, 700], [981, 700], [1280, 800]].map(([width, height]) => visit({viewport: {width, height}, hasTouch: width < 981, isMobile: width < 981}, async p => {
            const at = await p.evaluate(() => { const b = document.getElementById('welcomeOpenBtn').getBoundingClientRect(), r = document.getElementById('readerShell').getBoundingClientRect(); return {shell: r.width, top: b.top, bottom: b.bottom, left: b.left, right: b.right}; });
            eq(at.shell, width, `${width}: the reader takes the width`);
            ok(at.top >= 0 && at.bottom <= height && at.left >= 0 && at.right <= width, `${width}x${height}: the button for a book is on the first screen`, at);
            await open(p);
            const w = await inBook(p, () => ({column: parseFloat(getComputedStyle(document.body).columnWidth), text: document.getElementById('black').getBoundingClientRect().width}));
            ok(w.text > Math.min(width, 640) * .8 && w.column <= width, `${width}: the text fills the page`, w);
        })));
    },
    async classics() {
        await Promise.all(['Pride', 'Alice', 'Frankenstein'].map(name => visit({}, async p => {
            const other = [];
            p.on('request', q => { if (!/^(http:\/\/127\.0\.0\.1|blob:|data:|about:)/.test(q.url())) other.push(q.url()); });
            await p.locator('.sample-btn', {hasText: name}).click();
            await p.waitForSelector('.epub-container iframe');
            ok((await p.textContent('#bookTitle')).includes(name), name + ' opens');
            eq(other, [], name + ' comes from this site');
            if (name === 'Alice') { // <a id="x"/> of a chapter swallows its text once it is read as HTML
                await p.click('#sidebarBtn');
                await p.locator('.toc-item', {hasText: 'Rabbit-Hole'}).click();
                await p.waitForFunction(() => /RABBIT|Rabbit/.test(document.getElementById('chapterLabel').textContent));
                eq(await inBook(p, () => getComputedStyle([...document.querySelectorAll('p')].find(e => e.textContent.includes('Alice was beginning'))).color), 'rgb(36, 33, 29)', 'the story is not printed in the colour of links');
            }
        })));
    },
    async reading() {
        await visit({}, async p => {
            await open(p);
            const look = () => inBook(p, () => { const s = getComputedStyle(document.body), b = getComputedStyle(document.getElementById('black')); return [s.backgroundColor, b.color, b.backgroundColor]; });
            await p.click('#settingsBtn');
            for (const [theme, bg, ink] of [['dark', 'rgb(23, 24, 29)', 'rgb(236, 233, 226)'], ['midnight', 'rgb(7, 16, 32)', 'rgb(220, 233, 251)']]) {
                await p.click(`[data-theme=${theme}]`);
                eq(await look(), [bg, ink, 'rgba(0, 0, 0, 0)'], theme + ' reaches the page, and black print of the book does not vanish in it');
            }
            await p.click('[data-theme=light]');
            await p.click('#closePanelBtn');
            await settle(p);
            for (let i = 0; i < 4; i++) { await p.keyboard.press('ArrowRight'); await p.waitForTimeout(250); }
            const start = await topWords(p);
            await p.click('#settingsBtn'); await settle(p);
            const fits = await p.evaluate(() => document.querySelector('.epub-container').getBoundingClientRect().right <= document.getElementById('settingsPanel').getBoundingClientRect().left + 1);
            ok(fits, 'an open pane does not cover the lines');
            const width = () => inBook(p, () => document.getElementById('black').getBoundingClientRect().width);
            const wide = await width();
            await p.locator('#pageWidth').fill('92'); await settle(p);
            ok(await width() > wide + 40, 'page width widens the page', [wide, await width()]);
            await p.locator('#pageWidth').fill('72'); await settle(p);
            for (const size of ['26', '14', '18']) { await p.locator('#fontSize').fill(size); await settle(p); eq(await inBook(p, () => getComputedStyle(document.body).fontSize), size + 'px', 'type size reaches the page'); }
            await p.click('#closePanelBtn'); await settle(p);
            await p.click('#sidebarBtn'); await settle(p); await p.click('#closeSidebarBtn'); await settle(p);
            eq(await topWords(p), start, 'panes, width and type size leave the reader where they were');
            await p.click('#settingsBtn'); await p.click('[data-flow=scrolled-doc]'); await settle(p);
            ok(await inBook(p, () => document.body.innerText.length > 500), 'scrolling shows the text');
        });
    },
    async search() {
        await visit({}, async p => {
            await open(p);
            await p.keyboard.press('Control+f');
            const hits = async (words, n) => { await p.fill('#searchInput', ''); await p.waitForFunction(() => !document.querySelector('[data-search-cfi]')); await p.fill('#searchInput', words); await p.waitForFunction(k => document.querySelectorAll('[data-search-cfi]').length === k, n); };
            for (const words of ['white rabbit', "don't GO", '“don’t go” to the white', 'zebra']) { await hits(words, 1); checks++; }
            eq(await p.textContent('.list-card-title >> nth=0'), 'Two', 'a chapter cut into files keeps its name');
            await hits('white rabbit', 1);
            eq(await p.textContent('[data-search-cfi] mark'), 'White Rabbit', 'the words found');
            const cfi = await p.getAttribute('[data-search-cfi]', 'data-search-cfi');
            await p.click('[data-search-cfi]');
            await p.waitForSelector('.search-result-highlight');
            ok(/^epubcfi\(/.test(cfi), 'a hit has a place');
            await hits('nobody could say', 200);
            ok((await p.textContent('#searchResults')).includes('The first 200'), 'a cut list says so');
            await p.fill('#searchInput', 'xylophone');
            await p.waitForFunction(() => /No matches/.test(document.getElementById('searchResults').textContent)); checks++;
        });
    },
    async files() {
        const cases = [
            ['damaged', Buffer.from('PK\x03\x04 not really a book'), /damaged or is not an EPUB/],
            ['cut short', BOOK.subarray(0, BOOK.length / 2), /damaged or is not an EPUB/],
            ['another archive', zip({'readme.txt': 'no'}), /holds no EPUB/],
            ['no list of chapters', zip({mimetype: 'application/epub+zip', 'META-INF/container.xml': CONTAINER}), /damaged/],
            ['copy-protected', book({extra: {'META-INF/encryption.xml': '<encryption><EncryptedData><CipherData><CipherReference URI="OEBPS/a.xhtml"/></CipherData></EncryptedData></encryption>'}}), /DRM/]
        ];
        await Promise.all(cases.map(([name, buffer, says]) => visit({}, async p => {
            await put(p, buffer);
            await p.waitForSelector('.toast.error');
            ok(says.test(await p.textContent('.toast.error')), name + ' is told', await p.textContent('.toast.error'));
            ok(await p.isHidden('#loading') && await p.isVisible('#welcome'), name + ' leaves the start card usable');
            await open(p); checks++;
        })));
        await visit({}, async p => { await open(p, book({nav: false})); checks++; });
        await visit({}, async p => { await open(p, book({extra: {'META-INF/encryption.xml': '<encryption><EncryptedData><CipherData><CipherReference URI="OEBPS/font.otf"/></CipherData></EncryptedData></encryption>'}})); checks++; });
    },
    async scripts() {
        const SAFARI = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
        await Promise.all([undefined, SAFARI].map(userAgent => visit({userAgent}, async p => {
            await open(p);
            eq(await p.getAttribute('.epub-container iframe', 'sandbox'), userAgent ? 'allow-same-origin allow-scripts' : 'allow-same-origin', 'the frame allows scripts in Safari only');
            await p.waitForTimeout(500);
            await inBook(p, () => { document.getElementById('js').click(); const s = document.createElement('script'); s.textContent = 'parent.__ran = "added"'; document.body.append(s); });
            await p.waitForTimeout(300);
            eq(await p.evaluate(() => window.__ran ?? null), null, 'nothing in a book runs' + (userAgent ? ' in Safari' : ''));
        })));
    },
    async phone() {
        const swipe = (p, by) => inBook(p, dx => {
            const fire = (type, x) => { const t = new Touch({identifier: 1, target: document.body, screenX: x, screenY: 300, clientX: x, clientY: 300}); document.body.dispatchEvent(new TouchEvent(type, {bubbles: true, touches: type === 'touchend' ? [] : [t], changedTouches: [t]})); };
            fire('touchstart', 200); fire('touchend', 200 + dx);
        }, by);
        const turns = p => p.textContent('#sessionPages');
        for (const rtl of [false, true]) await visit(PHONE, async p => {
            await open(p, book({rtl}));
            const first = await pageNo(p), onward = rtl ? 120 : -120;
            await swipe(p, 10); await p.waitForTimeout(300);
            eq([await turns(p), await pageNo(p)], ['0', first], 'a tap in the text turns nothing');
            await swipe(p, onward); await p.waitForTimeout(400);
            const second = await pageNo(p);
            ok(second !== first, 'a swipe turns the page' + (rtl ? ' from right to left' : ''));
            await p.touchscreen.tap(rtl ? 385 : 5, 400); await p.waitForTimeout(400);
            eq(await pageNo(p), first, 'the other edge turns back');
        });
    },
    async places() { // pages of a real chapter; many begin right after a space, which used to bring up the page before
        await Promise.all([18, 24].map(fontSize => visit(PHONE, async p => {
            await p.evaluate(size => localStorage.setItem('gptgames.epubReader.settings.v3', JSON.stringify({fontSize: size})), fontSize);
            await p.reload();
            await open(p, readFileSync(join(ROOT, 'data/books/alice_in_wonderland.epub')));
            await p.tap('#sidebarBtn');
            await p.locator('.toc-item', {hasText: 'Caterpillar'}).tap();
            await settle(p);
            const tops = [];
            for (let i = 0; i < 12; i++) {
                await p.touchscreen.tap(385, 400); await p.waitForTimeout(250);
                tops.unshift(await topWords(p));
                await p.tap('#bookmarkBtn'); await p.waitForTimeout(50);
            }
            const back = [];
            for (let i = 0; i < tops.length; i++) { await p.evaluate(k => document.querySelectorAll('#bookmarkList [data-cfi]')[k].click(), i); await p.waitForTimeout(250); back.push(await topWords(p)); }
            // Known: a page that starts inside a row of ornaments cut in two ("*  *  *") opens at the row's beginning.
            const words = tops.map(top => !/^\s*\*/.test(top.para));
            ok(words.filter(Boolean).length >= 11, 'enough pages of text');
            eq(back.filter((_, i) => words[i]), tops.filter((_, i) => words[i]), `${fontSize}px: a bookmark opens its own page`);
            await p.reload();
            await p.tap('#continueBtn'); await measured(p); await settle(p);
            eq(await topWords(p), tops.at(-1), `${fontSize}px: so does the book after a reload`);
        })));
    },
    async kept() {
        await visit(PHONE, async p => {
            ok(await p.isHidden('#continueBtn'), 'a first visit has nothing to go on with');
            await open(p);
            await settle(p);
            await p.evaluate(() => { window.puts = 0; const put = IDBObjectStore.prototype.put; IDBObjectStore.prototype.put = function (...a) { window.puts++; return put.apply(this, a); }; });
            for (let i = 0; i < 6; i++) { await p.touchscreen.tap(385, 400); await p.waitForTimeout(250); }
            eq(await p.evaluate(() => window.puts), 0, 'a page turned does not write the whole book');
            const left = await topWords(p), percent = await p.textContent('#percentLabel');
            await p.reload();
            ok((await p.textContent('#continueBtn')).includes('Harbour & Lamp') && (await p.textContent('#continueBtn')).includes(percent), 'the book is offered after a reload', await p.textContent('#continueBtn'));
            const box = await p.locator('#continueBtn').boundingBox();
            ok(box.y + box.height < 844, 'on the first screen', box);
            await p.tap('#continueBtn'); await measured(p); await p.waitForTimeout(400);
            eq(await topWords(p), left, 'at the page it was left at');
            // as the version before kept it: position and notes in the database, no places in localStorage
            const cfi = await p.evaluate(() => Object.values(JSON.parse(localStorage['gptgames.epubReader.places.v1']))[0].position);
            await p.evaluate(position => new Promise((done, no) => {
                const q = indexedDB.open('gptgames-epub-reader', 1);
                q.onsuccess = () => { const books = q.result.transaction('books', 'readwrite').objectStore('books'), all = books.getAll(); all.onsuccess = () => { const b = all.result[0]; delete b.locations; Object.assign(b, {position, progress: .3, lastOpened: Date.now(), bookmarks: [{id: 'm', cfi: position, chapter: 'One', percent: .3, createdAt: 1}], notes: [{id: 'n', type: 'note', cfi: position, excerpt: 'lamp', text: 'who?', color: 'sun', chapter: 'One', percent: .3, createdAt: 1}]}); books.put(b).onsuccess = done; }; };
                q.onerror = no;
            }), cfi);
            await p.evaluate(() => { addEventListener('pagehide', () => localStorage.removeItem('gptgames.epubReader.places.v1')); });
            await p.reload();
            await p.waitForSelector('#continueBtn:not(.hidden)');
            await p.tap('#continueBtn'); await measured(p); await p.waitForTimeout(400);
            eq(await topWords(p), left, 'a place kept by the version before');
            eq([await p.locator('#bookmarkList [data-cfi]').count(), await p.locator('#noteList [data-note-id]').count()], [1, 1], 'its bookmarks and notes');
        });
        await visit({}, async p => { // no storage at all
            await p.addInitScript(() => { Object.defineProperty(window, 'indexedDB', {value: {open() { throw new Error('blocked'); }}}); Object.defineProperty(window, 'localStorage', {get() { throw new Error('blocked'); }}); });
            await p.reload();
            await open(p);
            ok((await p.textContent('#toastStack')).includes('will not be kept'), 'a browser that keeps nothing still reads, and says so');
        });
    }
};

for (const n of only) if (!parts[n]) throw new Error(`no part ${n}; there are ${Object.keys(parts).join(', ')}`);
const todo = (only.length ? only : Object.keys(parts)).map(n => [n, parts[n]]);
await Promise.all([0, 1].map(async () => { for (let t; t = todo.shift();) try { await t[1](); } catch (e) { failed++; console.error(`FAIL ${t[0]}: ${e.message.split('\n')[0]} ${e.stack.match(/epub_reader\.mjs:\d+/)?.[0]}`); } }));
await browser.close();
server.close();
console.log(failed ? `${failed} failed, ${checks} checks` : `epub_reader: ${checks} checks passed`);
process.exit(failed ? 1 : 0);
