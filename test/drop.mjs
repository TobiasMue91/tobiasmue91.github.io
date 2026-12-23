// A file let go anywhere on a page that opens files is opened by the page, never by the browser.
//   node test/drop.mjs                     # drop.js itself and every page with a file field (under a minute)
//   node test/drop.mjs image_noise_reducer # drop.js itself and named pages
//   SITE=/path/to/another/checkout node test/drop.mjs
//   node test/drop.mjs --online            # with the pages' libraries from their CDNs (slower)
//
// The browser opens a file nobody took: in a new tab, or in place of the page. Drags real files (DevTools protocol, so
// Chromium does what it does for a visitor) over six spots of each page and wants (1) no tab opened and no page left;
// (2) the file taken: read by the page's own drop handler, or put by drop.js into a field that accepts it; (3) a file the page cannot open
// opened by nobody. For drop.js, on a page of its own: which field gets a file, several files, folders, dialogs, a visible field, the
// page's own drop box first, things dragged within the page, HEIC through heic.js's second drop.
// Not checked: what a page does with the file (its own suite's business), the state after a file is open, frames within
// a page, and fields a page makes by script on a click (it then has no drop.js to find them by). Needs Playwright's Chromium.
import {createServer} from 'node:http';
import {readFileSync, existsSync, statSync, mkdtempSync, writeFileSync, mkdirSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, extname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';

const {chromium} = createRequire(import.meta.url)('playwright');
const ROOT = process.env.SITE || fileURLToPath(new URL('..', import.meta.url));
const args = process.argv.slice(2), online = args.includes('--online'), names = args.filter(a => a[0] !== '-');
let failed = 0;
const ok = (yes, what) => { if (!yes) { failed++; console.log('FAIL ' + what); } };

// Pages that take a file anywhere by themselves, but only once a library has loaded from its CDN: checked with --online.
const LATER = {pdf_editor: 'pdf-lib', virtual_art_gallery: 'three.js'};

const src = u => readFileSync(join(ROOT, u), 'utf8');
const pages = ['games', 'tools'].flatMap(k => JSON.parse(src(`data/${k}.json`))).filter(e => !names.length || names.includes(e.id))
    .filter(e => (online || !LATER[e.id]) && /<input\b[^>]*type=["']?file/.test(src(e.url)));

const dir = mkdtempSync(join(tmpdir(), 'drop-'));
const make = (name, body = 'dropped') => { const p = join(dir, name); if (!existsSync(p)) writeFileSync(p, body); return p; };
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
mkdirSync(join(dir, 'folder.png'));

const FIXTURE = `<!DOCTYPE html><meta name="viewport" content="width=device-width"><script src="/drop.js" defer></script>
<style>body{margin:0;height:800px}#box,#deaf,#pic,#seen{position:absolute;width:100px;height:60px;left:0}#box{top:100px;background:#ddd}#pic{top:300px}#sec{position:absolute;left:800px;top:100px;width:200px;height:60px}#seen{top:400px;width:300px}</style>
<div id="box">own box</div><img id="pic" src="data:image/png;base64,${PNG.toString('base64')}">
<div style="display:none"><input type="file" id="closed" accept="image/*"></div>
<input type="file" id="cam" accept="image/*" capture="environment" hidden><input type="file" id="tree" webkitdirectory hidden>
<input type="file" id="no" data-nodrop hidden>
<input type="file" id="one" accept="image/*" hidden><input type="file" id="many" accept=".txt,.csv" multiple hidden>
<div id="sec">a section<input type="file" id="near" accept="image/*" hidden></div><input type="file" id="seen" accept=".pdf,application/pdf">
<dialog id="d1"><p>nothing here</p></dialog><dialog id="d2"><input type="file" id="inner" accept="image/*" hidden></dialog>
<script>const log=[];addEventListener('change',e=>log.push(e.target.id+':'+[...e.target.files].map(f=>f.name)));
box.ondragover=e=>e.preventDefault();box.ondrop=e=>{e.preventDefault();log.push('box:'+e.dataTransfer.files[0].name)};
// a page's own listener on the window, put there after drop.js ran: it still comes first
addEventListener('load',()=>addEventListener('drop',e=>{if(e.clientX>1000){e.preventDefault();log.push('window')}}));</script>`;

const TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.svg': 'image/svg+xml', '.webp': 'image/webp'};
const server = createServer((q, r) => {
    const path = decodeURIComponent(q.url.split('?')[0]);
    if (path === '/fixture.html') { r.writeHead(200, {'content-type': 'text/html'}); return r.end(FIXTURE); }
    const f = join(ROOT, path);
    if (!existsSync(f) || statSync(f).isDirectory()) { r.writeHead(404); return r.end(); }
    r.writeHead(200, {'content-type': TYPES[extname(f)] || 'application/octet-stream'}); r.end(readFileSync(f));
});
await new Promise(d => server.listen(0, '127.0.0.1', d));
const base = `http://127.0.0.1:${server.address().port}/`;
const browser = await chromium.launch();

async function open(url) {
    const c = await browser.newContext({viewport: {width: 1280, height: 800}, serviceWorkers: 'block'});
    if (!online) await c.route(u => u.hostname !== '127.0.0.1' && /^http/.test(u.href), r => r.abort());
    // Notes which files a field was given and whether the page looked into the drop itself.
    await c.addInitScript(() => {
        window.__got = []; window.__read = 0;
        addEventListener('change', e => { if (e.target.type === 'file') for (const f of e.target.files) __got.push(f.name); }, true);
        for (const k of ['files', 'items']) {
            const d = Object.getOwnPropertyDescriptor(DataTransfer.prototype, k);
            Object.defineProperty(DataTransfer.prototype, k, {...d, get() { if (!/drop\.js/.test(new Error().stack)) __read++; return d.get.call(this); }});
        }
    });
    const p = await c.newPage(), left = [];
    p.on('dialog', d => d.dismiss().catch(() => {}));
    await p.goto(base + url, {waitUntil: 'load', timeout: 20000});
    await p.waitForTimeout(online ? 1500 : 250);
    // From here on, any page that opens or any navigation is the browser opening the file.
    c.on('page', n => left.push(n.url()));
    p.on('framenavigated', f => { if (f === p.mainFrame() && !f.url().startsWith(base)) left.push(f.url()); });
    const s = await c.newCDPSession(p);
    const drag = async (x, y, files, steps = ['dragEnter', 'dragOver', 'dragOver', 'drop']) => {
        // The first dragOver over a new element only tells the page of its `dragenter`; a hand holds still for more than one.
        for (const type of steps) await s.send('Input.dispatchDragEvent', {type, x, y, data: {items: [], files, dragOperationsMask: 1}});
        await p.waitForTimeout(60);
    };
    return {c, p, left, drag};
}

// ---------- drop.js itself ----------
{
    const {c, p, left, drag} = await open('fixture.html');
    const png = make('a.png', PNG), txt = make('b.txt'), csv = make('c.csv'), pdf = make('d.pdf'), zzz = make('e.zzz');
    const after = async (...a) => { await p.evaluate(() => { log.length = 0; }); await drag(...a); return p.evaluate(() => [log.join(' '), document.querySelector('[role=status]')?.textContent || '']); };
    const is = async (what, want, says, ...a) => { const [g, t] = await after(...a); ok(g === want, `${what}: got "${g}", wanted "${want}"`); ok(says ? says.test(t) : true, `${what}: said "${t}"`); };
    await is('a picture goes to the open picture field, not to a closed, camera, folder or data-nodrop one', 'one:a.png', null, 700, 500, [png]);
    await is('a picture let go in a section goes to the field there', 'near:a.png', null, 850, 130, [png]);
    await is('a text goes to the text field', 'many:b.txt', null, 700, 500, [txt]);
    await is('several files', 'many:b.txt,c.csv', null, 700, 500, [txt, csv]);
    await is('one file of two fits', 'many:b.txt', /1 of 2 files/, 700, 500, [txt, zzz]);
    await is('two pictures, room for one', 'one:a.png', /One file at a time: opened a\.png/, 700, 500, [png, make('a2.png', PNG)]);
    await is('a file nobody opens', '', /e\.zzz cannot be opened here\. This page opens pictures, .*\.txt/, 700, 500, [zzz]);
    await is('a folder', '', /folder/, 700, 500, [join(dir, 'folder.png')]);
    await is("the page's own box", 'box:a.png', null, 50, 130, [png]);
    await is("the page's own late window listener", 'window', null, 1100, 500, [png]);
    await is('straight onto a visible field', 'seen:d.pdf', null, 40, 410, [pdf]);
    await p.evaluate(() => d1.showModal());
    await is('behind a dialog', '', /Close this window/, 700, 700, [png]);
    await p.evaluate(() => { d1.close(); d2.showModal(); });
    await is('a dialog with its own field', 'inner:a.png', null, 700, 700, [png]);
    await p.evaluate(() => d2.close());
    const frame = () => p.evaluate(() => [...document.documentElement.children].filter(e => e.getAttribute('aria-hidden') === 'true').length);
    await drag(700, 500, [png], ['dragEnter', 'dragOver']);
    ok(await frame() === 1, 'a frame shows while a file is over the page');
    await drag(50, 130, [png], ['dragOver', 'dragOver']);
    ok(await frame() === 0, "no frame over the page's own box");
    await drag(700, 500, [png], ['dragOver', 'dragCancel']);
    await p.waitForTimeout(800);
    ok(await frame() === 0, 'the frame goes when the file leaves');
    // A picture of the page dragged across it is not a file from outside, and a real file is one again afterwards.
    await p.evaluate(() => { log.length = 0; });
    await p.mouse.move(20, 301); await p.evaluate(() => { pic.style.cssText = 'width:100px;height:60px'; });
    await p.mouse.move(50, 330); await p.mouse.down(); await p.mouse.move(300, 500, {steps: 5}); await p.mouse.move(700, 500, {steps: 3}); await p.mouse.up();
    ok(await p.evaluate(() => log.length) === 0, "the page's own picture is left alone");
    await p.mouse.move(500, 500);
    await is('a file after that', 'one:a.png', null, 700, 500, [png]);
    ok(!left.length, 'the browser opened ' + left);
    await c.close();
}

// ---------- every page ----------
const fileFor = accept => {
    const w = accept.toLowerCase().split(',').map(s => s.trim()).filter(Boolean);
    if (!w.length || w.some(x => x === 'image/*' || x === 'image/png' || x[0] === '*')) return make('t.png', PNG);
    const ext = w.find(x => x[0] === '.');
    return make(ext ? 't' + ext : w[0] === 'audio/*' ? 't.mp3' : w[0] === 'video/*' ? 't.mp4' : w[0] === 'application/pdf' ? 't.pdf' : 't.txt');
};
const SPOTS = [[640, 6], [6, 400], [1270, 300], [640, 400], [320, 790], [1000, 650]];
const count = pages.length;
await Promise.all([1, 2, 3].map(async () => {
    for (let e; (e = pages.shift());) {
        let c;
        try {
            let o = await open(e.url); c = o.c;
            const accept = await o.p.evaluate(() => {
                const all = [...document.querySelectorAll('input[type=file]')].filter(i => !i.webkitdirectory && !i.hasAttribute('data-nodrop'));
                return (all.find(i => i.parentElement.checkVisibility()) || all[0])?.accept ?? null;
            });
            if (accept === null) { ok(false, `${e.id}: no file field in the document as it opens`); continue; }
            const fits = fileFor(accept), alien = make('t.zzz');
            const bad = [], deaf = [];
            for (const [x, y] of SPOTS) {
                const n = o.left.length;
                await o.p.evaluate(() => { __got.length = 0; __read = 0; }).catch(() => {});
                await o.drag(2, 2, [fits], ['dragEnter', 'dragOver']);      // a hand comes in over the edge, not out of nowhere
                await o.drag(x, y, [fits], ['dragOver', 'dragOver', 'dragOver', 'drop']);
                if (o.left.length > n) bad.push(`${x},${y}`);
                else if (!await o.p.waitForFunction(() => __got.length || __read, null, {timeout: 1500}).catch(() => 0)) deaf.push(`${x},${y}`);
            }
            const n = o.left.length;
            await o.drag(...SPOTS[0], [alien]);
            ok(!bad.length, `${e.id}: the browser opens a file dropped at ${bad.join(' ')} (load drop.js)`);
            ok(!deaf.length, `${e.id}: a file dropped at ${deaf.join(' ')} goes nowhere`);
            ok(bad.length || o.left.length === n, `${e.id}: the browser opens a file the page cannot`);
        } catch (err) { ok(false, `${e.id}: ${err.message.split('\n')[0]}`); }
        finally { await c?.close(); }
    }
}));
await browser.close();
server.close();
rmSync(dir, {recursive: true});
console.log(failed ? `${failed} failed` : `drop: ${count} pages, all passed`);
process.exit(failed ? 1 : 0);
