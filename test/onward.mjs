// What one tool saves goes on into the next with a tap (onward.js): the line that offers it, the list, and the tool that takes the file.
//   node test/onward.mjs                 # the script itself, the lists, and every tool in them (about half a minute)
//   node test/onward.mjs image_cropper   # the script itself and named tools
//
// `script`: on a page of its own: every way in which pages save (a link in the page or never in it, clicked by a hand or by script, an address
// taken back in the same breath, a data: address, the share sheet) brings the line; text and ZIP files, a click the page cancelled and an
// abandoned share do not; several files in one go go on together to tools that take several; closed or left alone it stays away; with a dialog of the
// page's open it can be pressed; the file is on the shelf while the list is open and gone when it is closed; what lies there for over an hour is swept away.
// `lists`: every tool in TOOLS is in the catalogue, has a name and an icon, loads onward.js and has a field for such a file, and every page of the
// picture, PDF and video groups that both opens and saves files loads it or stands in WITHOUT with the reason.
// `tools`: a file is saved on one page, the tool picked in the list, and in the new tab the right field gets that file, once, bytes and name unchanged;
// the shelf is empty afterwards and the address clean.
// Not checked: what the tool makes of the file (its own suite's business), and libraries from other hosts, which are blocked here. Needs Playwright's Chromium.
import {createServer} from 'node:http';
import {readFileSync, existsSync, statSync} from 'node:fs';
import {join, extname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';

const {chromium} = createRequire(import.meta.url)('playwright');
const ROOT = fileURLToPath(new URL('..', import.meta.url)), names = process.argv.slice(2).filter(a => a[0] !== '-');
let failed = 0, passed = 0;
const ok = (yes, what) => { if (yes) passed++; else { failed++; console.log('FAIL ' + what); } };
const src = f => readFileSync(join(ROOT, f), 'utf8');

// Open and save pictures, PDFs, sound or video and yet offer nothing: why.
const WITHOUT = {
    ascii_camera: 'saves text pictures', dicom_viewer: 'scans of patients, looked at and not edited', drawing_for_kids: 'for children: nothing slides over their drawing',
    family_tree_builder: 'its file is a family tree', image_color_extractor: 'saves colours', image_to_ascii_converter: 'saves text', invoice_generator: 'opens a logo, saves an invoice',
    latex_editor: 'opens .tex and its pictures', online_business_card_maker: 'opens a logo, saves cards to print', online_pixel_art_editor: 'pixel art, which the photo tools would blur',
    online_qr_code_reader: 'reads text out of a picture', online_signature_maker: 'saves a signature, which belongs into a document', passport_photo: 'any further edit breaks the size an office asks for',
    pixel_art_animator: 'pixel art, which the photo tools would blur', qr_generator: 'opens a logo, saves a code to print', radial_spectrum_visualizer: 'a picture of a sound, a toy',
    subtitle_timing_shifter: 'saves subtitles', sleeve: 'saves songs with their covers, finished', virtual_art_gallery: 'a walk through pictures', online_music_player: 'plays', font_pixel_preview: 'opens fonts'};

const code = src('onward.js'), catalogue = JSON.parse(src('data/tools.json'));
const TOOLS = new Function('return ' + code.match(/const TOOLS = (\{[\s\S]*?\n {4}\});/)[1])(), NAMES = new Function('return ' + code.match(/const NAMES = (\{[\s\S]*?\});/)[1])();

const FIXTURE = `<!DOCTYPE html><meta name="viewport" content="width=device-width"><script src="/onward.js" defer></script><title>x</title>
<body style="margin:0;height:1500px"><a id="here" style="position:absolute;left:10px;top:10px">save</a><button id="low" style="position:fixed;bottom:0;left:0;width:100%;height:60px">Save</button>
<dialog id="dlg"><button id="in">Save</button></dialog>
<script>const PNG='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const bytes=Uint8Array.from(atob(PNG),c=>c.charCodeAt(0));
const link=(name,type='image/png')=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([bytes],{type}));a.download=name;return a};
const save=(name,type)=>{const a=link(name,type);a.click();URL.revokeObjectURL(a.href)};</script>`;

const TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.wasm': 'application/wasm'};
const server = createServer((q, r) => {
    const path = decodeURIComponent(q.url.split('?')[0]);
    if (path === '/tools/fixture.html') { r.writeHead(200, {'content-type': 'text/html'}); return r.end(FIXTURE); }
    const f = join(ROOT, path);
    if (!existsSync(f) || statSync(f).isDirectory()) { r.writeHead(404); return r.end(); }
    r.writeHead(200, {'content-type': TYPES[extname(f)] || 'application/octet-stream'}); r.end(readFileSync(f));
});
await new Promise(d => server.listen(0, '127.0.0.1', d));
const base = `http://127.0.0.1:${server.address().port}/`, browser = await chromium.launch();

async function context(init) {
    const c = await browser.newContext({viewport: {width: 390, height: 664}, isMobile: true, hasTouch: true, serviceWorkers: 'block'});
    await c.route(u => u.hostname !== '127.0.0.1' && /^http/.test(u.href), r => r.abort());
    if (init) await c.addInitScript(init);
    return c;
}
const line = p => p.evaluate(() => document.querySelector('onward-files')?.shadowRoot.querySelector('.pill')?.innerText.replace(/\s+/g, ' ').replace(' ✕', '').trim() || '');
const shelf = p => p.evaluate(() => new Promise(done => { const o = indexedDB.open('onward', 1); o.onupgradeneeded = () => o.result.createObjectStore('files');
    o.onsuccess = () => { const g = o.result.transaction('files').objectStore('files').getAllKeys(); g.onsuccess = () => { o.result.close(); done(g.result.length); }; }; }));

// ---------- the script itself ----------
async function script() {
    const fresh = async (fn, init) => { const c = await context(init), p = await c.newPage(); await p.goto(base + 'tools/fixture.html'); try { await fn(p, c); } catch (e) { ok(false, e.message.split('\n')[0]); } await c.close(); };
    const brings = (what, want, act, init) => fresh(async p => { await act(p); await p.waitForTimeout(1000); const got = await line(p); ok(got === want, `${what}: the line says "${got}", wanted "${want}"`); }, init);
    const PIC = 'Open this picture in another tool', ev = s => p => p.evaluate(s);
    const share = answer => `navigator.share = () => ${answer}`;
    await Promise.all([
        brings('a link never in the page, address taken back at once', PIC, ev(`save('a.png')`)),
        brings('an event sent to such a link', PIC, ev(`link('a.jpg','image/jpeg').dispatchEvent(new MouseEvent('click'))`)),
        brings('a link in the page, tapped', PIC, async p => { await p.evaluate(`(l=>{here.href=l.href;here.download=l.download})(link('a.webp','image/webp'))`); await p.click('#here'); }),
        brings('a data: address', PIC, ev(`(()=>{const a=document.createElement('a');a.download='a.png';a.href='data:image/png;base64,'+PNG;a.click()})()`)),
        brings('a file without an ending', PIC, ev(`save('picture')`)),
        brings('the share sheet', PIC, ev(`navigator.share({files:[new File([bytes],'a.png',{type:'image/png'})]})`), share('Promise.resolve()')),
        brings('a share given up', '', ev(`navigator.share({files:[new File([bytes],'a.png',{type:'image/png'})]}).catch(()=>{})`), share('Promise.reject(new Error("no"))')),
        brings('a shared link', '', ev(`navigator.share({url:'x'})`), share('Promise.resolve()')),
        brings('an SVG', 'Open this SVG in another tool', ev(`save('a.svg','image/svg+xml')`)),
        brings('a PDF', 'Open this PDF in another tool', ev(`save('a.pdf','application/pdf')`)),
        brings('a sound', 'Open this sound in another tool', ev(`save('a.mp3','audio/mpeg')`)),
        brings('a video', 'Open this video in another tool', ev(`save('a.mp4','video/mp4')`)),
        brings('a ZIP', '', ev(`save('a.zip','application/zip')`)),
        brings('a text called a picture by nobody', '', ev(`save('a.txt','text/plain')`)),
        brings('an ordinary link', '', ev(`(()=>{const a=document.createElement('a');a.href='#x';a.click()})()`)),
        brings('a click the page cancelled', '', async p => { await p.evaluate(`(l=>{here.href=l.href;here.download=l.download})(link('a.png'));here.onclick=e=>e.preventDefault()`); await p.click('#here'); }),
        brings('three in one go', 'Open these 3 pictures in another tool', ev(`save('a.png');save('b.png');save('c.png')`)),
        brings('an empty file', '', ev(`(()=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([]));a.download='a.png';a.click()})()`)),
        fresh(async p => {
            await p.evaluate(`save('a.png');save('b.png')`); await p.click('onward-files .go');
            const got = await p.locator('onward-files li a').evaluateAll(l => l.map(a => a.href.match(/(\w+)\.html/)[1]));
            ok(got.join() === TOOLS.image[1].filter(t => t[2]).map(t => t[0]).join(), 'two files go only to tools that take several, got ' + got);
            await p.waitForTimeout(300); ok(await shelf(p) === 1, 'the files are on the shelf while the list is open');
            await p.keyboard.press('Escape'); await p.waitForTimeout(400);
            ok(await shelf(p) === 0, 'and gone once it is closed'); ok(await p.locator('onward-files dialog').count() === 0, 'Escape closes the list');
        }),
        fresh(async p => {
            const [b, l] = await p.evaluate(async () => { save('a.png'); await new Promise(g => setTimeout(g, 1000)); return [low.getBoundingClientRect().top, document.querySelector('onward-files').shadowRoot.querySelector('.pill').getBoundingClientRect().bottom]; });
            ok(l <= b, `the line keeps off a button at the lower edge (${l} above ${b})`);
            await p.click('onward-files .x'); ok(await line(p) === '', 'the cross closes the line');
            await p.evaluate(`save('b.png')`); await p.waitForTimeout(1000); ok(await line(p) === '', 'closed once, it does not come back on this visit');
        }),
        fresh(async p => {
            const [t, l] = await p.evaluate(async () => { document.body.insertAdjacentHTML('beforeend', '<div role="status" id="toast" style="position:fixed;bottom:70px;left:100px;width:190px;height:50px;pointer-events:none">Saved a.png</div>');
                save('a.png'); await new Promise(g => setTimeout(g, 1000)); return [toast, document.querySelector('onward-files').shadowRoot.querySelector('.pill')].map(e => e.getBoundingClientRect().toJSON()); });
            ok(l.bottom <= t.top || l.top >= t.bottom, `the line keeps off the page's own message (${l.top} to ${l.bottom}, message ${t.top} to ${t.bottom})`);
            await p.mouse.click(200, 300); await p.waitForTimeout(4500); ok(await line(p) === '', 'somebody goes on working: the line goes soon');
        }),
        fresh(async p => {
            await p.evaluate(`dlg.showModal();save('a.png')`); await p.waitForTimeout(1000);
            await p.click('onward-files .go', {timeout: 3000}); ok(await p.locator('onward-files li a').count() > 5, 'the line can be pressed over an open dialog');
            await p.keyboard.press('Escape'); await p.evaluate(`save('b.png')`); await p.waitForTimeout(1000); await p.evaluate(`dlg.close()`);
            await p.waitForTimeout(200); ok(await p.locator('onward-files .pill').isVisible(), 'and stays when the dialog closes');
        }),
        fresh(async p => {
            await p.clock.install(); await p.reload();
            for (const n of [1, 2, 3, 4]) {
                await p.evaluate(`save('${n}.png')`); await p.clock.runFor(1000); await p.waitForTimeout(80); await p.clock.runFor(500);
                ok(!!await line(p) === n < 4, `offered the ${n}. time, left alone before: ${n < 4 ? 'the line comes' : 'no more'}`);
                await p.clock.runFor(25000); ok(await line(p) === '', 'left alone, the line goes');
            }
        }),
        fresh(async p => {
            await p.evaluate(() => new Promise(done => { const o = indexedDB.open('onward', 1); o.onupgradeneeded = () => o.result.createObjectStore('files');
                o.onsuccess = () => { const t = o.result.transaction('files', 'readwrite'), s = t.objectStore('files'); s.put([1], (Date.now() - 2 * 36e5).toString(36) + '-old'); s.put([1], Date.now().toString(36) + '-new'); t.oncomplete = () => { o.result.close(); done(); }; }; }));
            await p.reload(); await p.waitForTimeout(3600); ok(await shelf(p) === 1, 'what lay on the shelf for two hours is swept away, what is new stays');
        }),
        // Safari's private windows: "Error preparing Blob/File data to be stored in object store"
        fresh(async (p, c) => {
            await p.evaluate(`save('mine.png')`); await p.click('onward-files .go');
            const [q] = await Promise.all([c.waitForEvent('page'), p.click('onward-files a[href*="image_compressor"]')]);
            await q.waitForFunction(() => document.body?.innerText.includes('mine.png'), null, {timeout: 9000}).catch(() => ok(false, 'a browser that stores no blobs gets the bytes over'));
        }, `const put = IDBObjectStore.prototype.put; IDBObjectStore.prototype.put = function (v) { if (Array.isArray(v) && v[0]?.blob instanceof Blob) throw new Error('no blobs'); return put.apply(this, arguments); }`),
        fresh(async p => {
            await p.goto(base + 'tools/fixture.html?seed=5&onward=nothing#x'); ok(new URL(p.url()).search === '?seed=5' && p.url().endsWith('#x'), 'only its own word leaves the address');
            await p.waitForTimeout(11000); ok(/did not arrive/.test(await line(p)), 'a file that never comes is said');
        }),
    ]);
}

// ---------- the lists ----------
const accepts = (tag, f) => { const m = tag.match(/accept="([^"]*)"/), want = m ? m[1].split(',').map(s => s.trim()) : []; return !want.length || want.some(w => w === f.type || w.endsWith('/*') && f.type.startsWith(w.slice(0, -1)) || w[0] === '.' && f.name.endsWith(w)); };
const FILES = {image: {name: 'a.png', type: 'image/png'}, svg: {name: 'a.svg', type: 'image/svg+xml'}, pdf: {name: 'a.pdf', type: 'application/pdf'}, video: {name: 'a.mp4', type: 'video/mp4'}, audio: {name: 'a.mp3', type: 'audio/mpeg'}};
function lists() {
    for (const [kind, [, list]] of Object.entries(TOOLS)) for (const [id, wish, several] of list) {
        const e = catalogue.find(e => e.id === id), page = e && src(e.url);
        ok(e && e.url === `tools/${id}.html`, `${id} is in the catalogue`);
        if (!e) continue;
        ok(!!wish && !!NAMES[id] && existsSync(join(ROOT, `apps/tools/${id}.png`)), `${id} has a wish, a name and an icon`);
        ok(/<script src="\.\.\/onward\.js" defer>/.test(page), `${id} loads onward.js`);
        const field = (page.match(/<input\b[^>]*type="file"[^>]*>/g) || []).find(t => !/capture=|webkitdirectory/.test(t) && accepts(t, FILES[kind]));
        ok(field, `${id} has a field for ${kind}`);
        if (field && several) ok(/\smultiple\b/.test(field), `${id} takes several files (${kind})`);
    }
    for (const e of catalogue.filter(e => ['photos-images', 'pdf-documents', 'video-audio'].includes(e.category))) {
        const page = src(e.url), both = /type=["']?file/.test(page) && /\.download\b|\bdownload=/.test(page), has = page.includes('onward.js');
        if (both && !has) ok(WITHOUT[e.id], `${e.id} opens and saves files: it loads onward.js, or stands in WITHOUT with the reason`);
        if (has) ok(!WITHOUT[e.id], `${e.id} loads onward.js and stands in WITHOUT`);
    }
}

// ---------- every tool takes the file ----------
async function tools() {
    const jobs = Object.entries(TOOLS).flatMap(([kind, [, list]]) => list.map(t => [kind, t[0]])).filter(j => !names.length || names.includes(j[1]));
    await Promise.all([0, 1, 2, 3].map(async () => {
        for (let j; j = jobs.shift();) {
            const [kind, id] = j, f = FILES[kind], name = 'my ' + f.name;
            const c = await context(() => { window.__got = []; addEventListener('change', e => { if (e.target.type === 'file') for (const f of e.target.files) f.text().then(t => __got.push([f.name, f.type, t.length, e.target.id])); }, true); });
            try {
                const p = await c.newPage(); await p.goto(base + 'tools/fixture.html');
                await p.evaluate(([n, t]) => save(n, t), [name, f.type]); await p.click('onward-files .go');
                const [q] = await Promise.all([c.waitForEvent('page'), p.click(`onward-files a[href*="/${id}.html"]`)]);
                q.on('dialog', d => d.dismiss().catch(() => {}));
                await q.waitForFunction(() => window.__got?.length, null, {timeout: 12000}); await q.waitForTimeout(300);
                const got = await q.evaluate(() => __got);
                ok(got.length === 1 && got[0][0] === name && got[0][1] === f.type && got[0][2] > 50, `${id}: got ${JSON.stringify(got)} for ${name}`);
                ok(!q.url().includes('onward='), `${id}: a clean address, ${q.url()}`);
                ok(await shelf(q) === 0, `${id}: the shelf is empty`);
                ok(!p.isClosed() && await p.locator('onward-files dialog').count() === 0, `${id}: the first page stays, its list closed`);
            } catch (e) { ok(false, `${id} (${kind}): ${e.message.split('\n')[0]}`); }
            await c.close();
        }
    }));
}

lists();
await Promise.all([script(), tools()]);
await browser.close(); server.close();
console.log(failed ? `${failed} failed, ${passed} passed` : `onward: all ${passed} checks passed`);
process.exit(failed ? 1 : 0);
